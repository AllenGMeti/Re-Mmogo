// Loans: apply -> two signatories approve -> disburse -> member repays -> signatory approves payment
const { getDb, withTransaction, audit } = require('../database/database');
const { HttpError } = require('../utils/http');
const { saveProof, sendProof } = require('../utils/proofs');
const { roundMoney, monthlyInterest, todayISO } = require('../utils/helpers');

const LOAN_SELECT = `
  SELECT l.*, u.full_name AS member_name, gm.member_number,
         s1.full_name AS signatory1_name, s2.full_name AS signatory2_name,
         (CASE WHEN l.approved_by_signatory1 IS NOT NULL THEN 1 ELSE 0 END
          + CASE WHEN l.approved_by_signatory2 IS NOT NULL THEN 1 ELSE 0 END) AS approvals
  FROM loans l
  JOIN users u ON l.member_id = u.id
  JOIN group_members gm ON gm.user_id = u.id AND gm.group_id = l.group_id
  LEFT JOIN users s1 ON l.approved_by_signatory1 = s1.id
  LEFT JOIN users s2 ON l.approved_by_signatory2 = s2.id`;

const withDue = (loan) => ({
  ...loan,
  interest_due: loan.status === 'active' ? monthlyInterest(loan.balance, loan.interest_rate) : 0
});

exports.applyForLoan = async (req, res) => {
  const { principal_amount, notes } = req.body;
  const db = getDb();

  const signatories = await db.get(
    `SELECT COUNT(*) AS count FROM group_members WHERE group_id = ? AND is_signatory = 1 AND status = 'active'`,
    [req.groupId]
  );
  if (signatories.count < 2) {
    throw new HttpError(400, 'The group needs two signatories before loans can be requested');
  }

  const result = await db.run(
    `INSERT INTO loans (group_id, member_id, principal_amount, balance, interest_rate, notes, status)
     VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
    [req.groupId, req.user.id, principal_amount, principal_amount, req.group.interest_rate, notes || null]
  );

  res.status(201).json({
    message: 'Loan application submitted, waiting for both signatories',
    loan_id: result.lastID
  });
};

exports.getGroupLoans = async (req, res) => {
  const params = [req.groupId];
  let query = `${LOAN_SELECT} WHERE l.group_id = ?`;
  if (req.query.status) {
    query += ' AND l.status = ?';
    params.push(req.query.status);
  }
  query += ' ORDER BY l.created_at DESC, l.id DESC';
  const loans = await getDb().all(query, params);
  res.json(loans.map(withDue));
};

exports.getPendingLoans = async (req, res) => {
  res.json(
    await getDb().all(
      `${LOAN_SELECT} WHERE l.group_id = ? AND l.status IN ('pending', 'approved') ORDER BY l.created_at ASC`,
      [req.groupId]
    )
  );
};

exports.approveLoan = async (req, res) => {
  const loanId = parseInt(req.params.loanId, 10);

  const message = await withTransaction(async (db) => {
    const loan = await db.get('SELECT * FROM loans WHERE id = ? AND group_id = ?', [loanId, req.groupId]);
    if (!loan) throw new HttpError(404, 'Loan not found');
    if (loan.status !== 'pending') throw new HttpError(400, 'Loan is not awaiting approval');

    if (loan.approved_by_signatory1 === req.user.id || loan.approved_by_signatory2 === req.user.id) {
      throw new HttpError(400, 'You have already approved this loan - the other signatory must approve it');
    }

    if (!loan.approved_by_signatory1) {
      const first = await db.run(
        `UPDATE loans SET approved_by_signatory1 = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND status = 'pending' AND approved_by_signatory1 IS NULL`,
        [req.user.id, loanId]
      );
      if (first.changes !== 1) throw new HttpError(409, 'Loan was just updated by someone else - refresh and try again');
      await audit(db, req.user.id, 'loan.approve.1', 'loan', loanId);
      return 'First approval recorded. Waiting for the second signatory.';
    }

    const second = await db.run(
      `UPDATE loans SET approved_by_signatory2 = ?, approval_date = CAST(GETDATE() AS DATE), status = 'approved', updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND status = 'pending' AND approved_by_signatory1 IS NOT NULL AND approved_by_signatory2 IS NULL`,
      [req.user.id, loanId]
    );
    if (second.changes !== 1) throw new HttpError(409, 'Loan was just updated by someone else - refresh and try again');
    await audit(db, req.user.id, 'loan.approve.2', 'loan', loanId);
    return 'Loan fully approved and ready for disbursement.';
  });

  res.json({ message });
};

exports.rejectLoan = async (req, res) => {
  const loanId = parseInt(req.params.loanId, 10);
  const reason = req.body.reason || 'Rejected by signatory';

  await withTransaction(async (db) => {
    const loan = await db.get('SELECT * FROM loans WHERE id = ? AND group_id = ?', [loanId, req.groupId]);
    if (!loan) throw new HttpError(404, 'Loan not found');
    if (!['pending', 'approved'].includes(loan.status)) throw new HttpError(400, 'Loan can no longer be rejected');

    const updated = await db.run(
      `UPDATE loans SET status = 'rejected', notes = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND status IN ('pending', 'approved')`,
      [[loan.notes, `Rejected: ${reason}`].filter(Boolean).join(' | '), loanId]
    );
    if (updated.changes !== 1) throw new HttpError(409, 'Loan was just updated by someone else - refresh and try again');
    await audit(db, req.user.id, 'loan.reject', 'loan', loanId, { reason });
  });

  res.json({ message: 'Loan rejected' });
};

// Funds on hand = approved contributions + approved repayments - money already lent out
const availableFunds = async (db, groupId) => {
  const row = await db.get(
    `SELECT
       (SELECT COALESCE(SUM(amount), 0) FROM contributions WHERE group_id = ? AND status = 'approved') +
       (SELECT COALESCE(SUM(lp.amount), 0) FROM loan_payments lp JOIN loans l ON l.id = lp.loan_id
          WHERE l.group_id = ? AND lp.status = 'approved') -
       (SELECT COALESCE(SUM(principal_amount), 0) FROM loans WHERE group_id = ? AND status IN ('active', 'completed'))
       AS funds`,
    [groupId, groupId, groupId]
  );
  return roundMoney(row.funds);
};

exports.disburseLoan = async (req, res) => {
  const loanId = parseInt(req.params.loanId, 10);

  await withTransaction(async (db) => {
    const loan = await db.get('SELECT * FROM loans WHERE id = ? AND group_id = ?', [loanId, req.groupId]);
    if (!loan) throw new HttpError(404, 'Loan not found');
    if (loan.status !== 'approved') throw new HttpError(400, 'Only loans approved by both signatories can be disbursed');

    const funds = await availableFunds(db, req.groupId);
    if (funds < loan.principal_amount) {
      throw new HttpError(400, `Not enough funds in the group (available: P${funds.toFixed(2)})`);
    }

    const updated = await db.run(
      `UPDATE loans SET status = 'active', disbursement_date = CAST(GETDATE() AS DATE), monthly_interest = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND status = 'approved'`,
      [monthlyInterest(loan.balance, loan.interest_rate), loanId]
    );
    if (updated.changes !== 1) throw new HttpError(409, 'Loan was just updated by someone else - refresh and try again');
    await audit(db, req.user.id, 'loan.disburse', 'loan', loanId, { amount: loan.principal_amount });
  });

  res.json({ message: 'Loan disbursed' });
};

exports.makeLoanPayment = async (req, res) => {
  const loanId = parseInt(req.params.loanId, 10);
  const amount = roundMoney(req.body.amount);
  const db = getDb();

  const loan = await db.get('SELECT * FROM loans WHERE id = ? AND group_id = ? AND member_id = ?', [
    loanId,
    req.groupId,
    req.user.id
  ]);
  if (!loan) throw new HttpError(404, 'Loan not found - you can only pay your own loans');
  if (loan.status !== 'active') throw new HttpError(400, 'Only active loans can be repaid');

  const interestDue = monthlyInterest(loan.balance, loan.interest_rate);
  const maxPayable = roundMoney(loan.balance + interestDue);
  if (amount > maxPayable) {
    throw new HttpError(400, `Payment exceeds what is owed (maximum P${maxPayable.toFixed(2)})`);
  }

  const paymentId = await withTransaction(async (tx) => {
    const result = await tx.run(
      `INSERT INTO loan_payments (loan_id, member_id, amount, payment_date, proof_of_payment, notes, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
      [loanId, req.user.id, amount, req.body.payment_date || todayISO(), null, req.body.notes || null]
    );
    if (req.file) {
      const fileName = await saveProof(tx, { kind: 'loan_payment', refId: result.lastID, groupId: req.groupId, file: req.file });
      await tx.run('UPDATE loan_payments SET proof_of_payment = ? WHERE id = ?', [fileName, result.lastID]);
    }
    return result.lastID;
  });

  res.status(201).json({
    message: 'Payment submitted, pending signatory approval',
    payment_id: paymentId,
    interest_due: interestDue
  });
};

exports.getLoanPayments = async (req, res) => {
  const loanId = parseInt(req.params.loanId, 10);
  const db = getDb();

  const loan = await db.get('SELECT id FROM loans WHERE id = ? AND group_id = ?', [loanId, req.groupId]);
  if (!loan) throw new HttpError(404, 'Loan not found');

  const payments = await db.all(
    `SELECT lp.*, u.full_name AS approved_by_name
     FROM loan_payments lp LEFT JOIN users u ON lp.approved_by = u.id
     WHERE lp.loan_id = ? ORDER BY lp.created_at DESC, lp.id DESC`,
    [loanId]
  );
  const summary = await db.get(
    `SELECT
       COALESCE(SUM(CASE WHEN status = 'approved' THEN amount END), 0) AS total_paid,
       COALESCE(SUM(CASE WHEN status = 'approved' THEN interest_paid END), 0) AS total_interest_paid,
       COALESCE(SUM(CASE WHEN status = 'approved' THEN principal_paid END), 0) AS total_principal_paid,
       COUNT(CASE WHEN status = 'pending' THEN 1 END) AS pending_payments
     FROM loan_payments WHERE loan_id = ?`,
    [loanId]
  );

  res.json({ payments, summary });
};

exports.getPendingPayments = async (req, res) => {
  res.json(
    await getDb().all(
      `SELECT lp.*, u.full_name AS member_name, l.balance AS loan_balance, l.interest_rate
       FROM loan_payments lp
       JOIN loans l ON l.id = lp.loan_id
       JOIN users u ON u.id = lp.member_id
       WHERE l.group_id = ? AND lp.status = 'pending'
       ORDER BY lp.created_at ASC`,
      [req.groupId]
    )
  );
};

exports.approveLoanPayment = async (req, res) => {
  const paymentId = parseInt(req.params.paymentId, 10);

  const result = await withTransaction(async (db) => {
    const payment = await db.get(
      `SELECT lp.*, l.balance AS loan_balance, l.interest_rate, l.status AS loan_status
       FROM loan_payments lp JOIN loans l ON lp.loan_id = l.id
       WHERE lp.id = ? AND l.group_id = ?`,
      [paymentId, req.groupId]
    );
    if (!payment) throw new HttpError(404, 'Payment not found');
    if (payment.status !== 'pending') throw new HttpError(400, 'Payment already processed');
    if (payment.member_id === req.user.id) {
      throw new HttpError(403, 'You cannot approve your own payment - the other signatory must');
    }
    if (payment.loan_status !== 'active') throw new HttpError(400, 'Loan is no longer active');

    // Split is worked out now, against the balance as it stands: interest first, then principal.
    const interestDue = monthlyInterest(payment.loan_balance, payment.interest_rate);
    if (payment.amount > roundMoney(payment.loan_balance + interestDue)) {
      throw new HttpError(409, 'Payment is more than is now owed on this loan - reject it and ask the member to resubmit');
    }
    const interestPaid = roundMoney(Math.min(payment.amount, interestDue));
    const principalPaid = roundMoney(payment.amount - interestPaid);
    const newBalance = roundMoney(payment.loan_balance - principalPaid);

    const marked = await db.run(
      `UPDATE loan_payments SET status = 'approved', interest_paid = ?, principal_paid = ?,
         approved_by = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending'`,
      [interestPaid, principalPaid, req.user.id, paymentId]
    );
    if (marked.changes !== 1) throw new HttpError(409, 'Payment was already processed');

    // Only applies if the balance is still what we calculated against
    const loanUpdate = await db.run(
      `UPDATE loans SET balance = ?, total_paid = total_paid + ?, monthly_interest = ?, status = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND balance = ?`,
      [
        newBalance,
        payment.amount,
        monthlyInterest(newBalance, payment.interest_rate),
        newBalance <= 0 ? 'completed' : 'active',
        payment.loan_id,
        payment.loan_balance
      ]
    );
    if (loanUpdate.changes !== 1) throw new HttpError(409, 'Loan balance changed - please try again');
    if (interestPaid > 0) {
      await db.run(
        `UPDATE group_members SET total_interest_earned = total_interest_earned + ? WHERE user_id = ? AND group_id = ?`,
        [interestPaid, payment.member_id, req.groupId]
      );
    }
    await audit(db, req.user.id, 'loan.payment.approve', 'loan_payment', paymentId, { interestPaid, principalPaid });
    return { interest_paid: interestPaid, principal_paid: principalPaid, balance: newBalance };
  });

  res.json({ message: 'Payment approved', ...result });
};

exports.rejectLoanPayment = async (req, res) => {
  const paymentId = parseInt(req.params.paymentId, 10);
  const reason = req.body.reason || 'Rejected by signatory';

  await withTransaction(async (db) => {
    const payment = await db.get(
      `SELECT lp.* FROM loan_payments lp JOIN loans l ON lp.loan_id = l.id WHERE lp.id = ? AND l.group_id = ?`,
      [paymentId, req.groupId]
    );
    if (!payment) throw new HttpError(404, 'Payment not found');
    if (payment.status !== 'pending') throw new HttpError(400, 'Payment already processed');
    if (payment.member_id === req.user.id) throw new HttpError(403, 'You cannot reject your own payment');

    const updated = await db.run(
      `UPDATE loan_payments SET status = 'rejected', approved_by = ?, approved_at = CURRENT_TIMESTAMP, notes = ?
       WHERE id = ? AND status = 'pending'`,
      [req.user.id, reason, paymentId]
    );
    if (updated.changes !== 1) throw new HttpError(409, 'Payment was already processed');
    await audit(db, req.user.id, 'loan.payment.reject', 'loan_payment', paymentId, { reason });
  });

  res.json({ message: 'Payment rejected' });
};

exports.getPaymentProof = async (req, res) => {
  const paymentId = parseInt(req.params.paymentId, 10);
  const payment = await getDb().get(
    `SELECT lp.id FROM loan_payments lp JOIN loans l ON l.id = lp.loan_id WHERE lp.id = ? AND l.group_id = ?`,
    [paymentId, req.groupId]
  );
  if (!payment) throw new HttpError(404, 'Payment not found');
  await sendProof(res, { kind: 'loan_payment', refId: paymentId, groupId: req.groupId });
};
