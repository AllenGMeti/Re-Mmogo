// Monthly contributions: members submit, signatories approve/reject
const { getDb, withTransaction, audit } = require('../database/database');
const { HttpError } = require('../utils/http');
const { saveProof, sendProof } = require('../utils/proofs');
const { roundMoney, todayISO } = require('../utils/helpers');

exports.createContribution = async (req, res) => {
  const { amount, month, year, payment_date, notes } = req.body;
  const now = new Date();

  const contributionMonth = month ? parseInt(month, 10) : now.getMonth() + 1;
  const contributionYear = year ? parseInt(year, 10) : now.getFullYear();

  const duplicate = await getDb().get(
    `SELECT id, status FROM contributions
     WHERE group_id = ? AND member_id = ? AND [month] = ? AND [year] = ? AND status <> 'rejected'`,
    [req.groupId, req.user.id, contributionMonth, contributionYear]
  );
  if (duplicate) {
    throw new HttpError(409, `A contribution for ${contributionMonth}/${contributionYear} already exists (${duplicate.status})`);
  }

  const contributionId = await withTransaction(async (db) => {
    const result = await db.run(
      `INSERT INTO contributions (group_id, member_id, amount, [month], [year], payment_date, proof_of_payment, notes, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [req.groupId, req.user.id, Number(amount), contributionMonth, contributionYear, payment_date || todayISO(), null, notes || null]
    );
    if (req.file) {
      const fileName = await saveProof(db, { kind: 'contribution', refId: result.lastID, groupId: req.groupId, file: req.file });
      await db.run('UPDATE contributions SET proof_of_payment = ? WHERE id = ?', [fileName, result.lastID]);
    }
    return result.lastID;
  });

  res.status(201).json({
    message: 'Contribution submitted, pending signatory approval',
    contribution_id: contributionId
  });
};

exports.getGroupContributions = async (req, res) => {
  const { month, year, status } = req.query;
  let query = `
    SELECT c.*, u.full_name AS member_name, gm.member_number, a.full_name AS approved_by_name
    FROM contributions c
    JOIN users u ON c.member_id = u.id
    JOIN group_members gm ON gm.user_id = u.id AND gm.group_id = c.group_id
    LEFT JOIN users a ON c.approved_by = a.id
    WHERE c.group_id = ?`;
  const params = [req.groupId];

  if (month) { query += ' AND c.[month] = ?'; params.push(month); }
  if (year) { query += ' AND c.[year] = ?'; params.push(year); }
  if (status) { query += ' AND c.status = ?'; params.push(status); }

  query += ' ORDER BY c.created_at DESC, c.id DESC';
  res.json(await getDb().all(query, params));
};

exports.getPendingContributions = async (req, res) => {
  res.json(
    await getDb().all(
      `SELECT c.*, u.full_name AS member_name, gm.member_number
       FROM contributions c
       JOIN users u ON c.member_id = u.id
       JOIN group_members gm ON gm.user_id = u.id AND gm.group_id = c.group_id
       WHERE c.group_id = ? AND c.status = 'pending'
       ORDER BY c.created_at ASC`,
      [req.groupId]
    )
  );
};

exports.approveContribution = async (req, res) => {
  const contributionId = parseInt(req.params.contributionId, 10);

  await withTransaction(async (db) => {
    const contribution = await db.get('SELECT * FROM contributions WHERE id = ? AND group_id = ?', [
      contributionId,
      req.groupId
    ]);
    if (!contribution) throw new HttpError(404, 'Contribution not found');
    if (contribution.status !== 'pending') throw new HttpError(400, 'Contribution already processed');
    if (contribution.member_id === req.user.id) {
      throw new HttpError(403, 'You cannot approve your own contribution - the other signatory must');
    }

    const updated = await db.run(
      `UPDATE contributions SET status = 'approved', approved_by = ?, approved_at = CURRENT_TIMESTAMP
       WHERE id = ? AND status = 'pending'`,
      [req.user.id, contributionId]
    );
    if (updated.changes !== 1) throw new HttpError(409, 'Contribution was already processed');
    await db.run(
      `UPDATE group_members SET total_contributions = total_contributions + ? WHERE group_id = ? AND user_id = ?`,
      [contribution.amount, req.groupId, contribution.member_id]
    );
    await audit(db, req.user.id, 'contribution.approve', 'contribution', contributionId, { amount: contribution.amount });
  });

  res.json({ message: 'Contribution approved' });
};

exports.rejectContribution = async (req, res) => {
  const contributionId = parseInt(req.params.contributionId, 10);
  const reason = req.body.reason || 'Rejected by signatory';

  await withTransaction(async (db) => {
    const contribution = await db.get('SELECT * FROM contributions WHERE id = ? AND group_id = ?', [
      contributionId,
      req.groupId
    ]);
    if (!contribution) throw new HttpError(404, 'Contribution not found');
    if (contribution.status !== 'pending') throw new HttpError(400, 'Contribution already processed');
    if (contribution.member_id === req.user.id) {
      throw new HttpError(403, 'You cannot reject your own contribution');
    }

    const updated = await db.run(
      `UPDATE contributions SET status = 'rejected', approved_by = ?, approved_at = CURRENT_TIMESTAMP, notes = ?
       WHERE id = ? AND status = 'pending'`,
      [req.user.id, reason, contributionId]
    );
    if (updated.changes !== 1) throw new HttpError(409, 'Contribution was already processed');
    await audit(db, req.user.id, 'contribution.reject', 'contribution', contributionId, { reason });
  });

  res.json({ message: 'Contribution rejected' });
};

exports.getContributionSummary = async (req, res) => {
  const year = req.query.year ? parseInt(req.query.year, 10) : null;
  const yearCondition = year ? 'AND c.[year] = ?' : '';
  const params = year ? [req.groupId, year, req.groupId] : [req.groupId, req.groupId];

  const members = await getDb().all(
    `SELECT u.id AS member_id, u.full_name, gm.member_number,
            COUNT(c.id) AS total_contributions,
            COALESCE(SUM(CASE WHEN c.status = 'approved' THEN c.amount END), 0) AS total_approved,
            COALESCE(SUM(CASE WHEN c.status = 'pending' THEN c.amount END), 0) AS total_pending,
            COALESCE(SUM(CASE WHEN c.status = 'rejected' THEN c.amount END), 0) AS total_rejected
     FROM users u
     JOIN group_members gm ON u.id = gm.user_id
     LEFT JOIN contributions c ON u.id = c.member_id AND c.group_id = ? ${yearCondition}
     WHERE gm.group_id = ? AND gm.status = 'active'
     GROUP BY u.id, u.full_name, gm.member_number
     ORDER BY total_approved DESC`,
    params
  );

  res.json({
    members,
    totals: {
      total_approved: roundMoney(members.reduce((s, m) => s + m.total_approved, 0)),
      total_pending: roundMoney(members.reduce((s, m) => s + m.total_pending, 0)),
      total_members: members.length
    }
  });
};

// Per-member payment balances: what was due this year vs what has been approved,
// plus outstanding loan balance.
exports.getBalances = async (req, res) => {
  const now = new Date();
  const year = req.query.year ? parseInt(req.query.year, 10) : now.getFullYear();
  const monthsDue = year < now.getFullYear() ? 12 : year > now.getFullYear() ? 0 : now.getMonth() + 1;
  const expected = roundMoney(monthsDue * req.group.monthly_contribution);

  const rows = await getDb().all(
    `SELECT u.id AS member_id, u.full_name AS member_name, gm.member_number,
       COALESCE((SELECT SUM(amount) FROM contributions c
                 WHERE c.group_id = gm.group_id AND c.member_id = u.id AND c.[year] = ? AND c.status = 'approved'), 0) AS total_paid,
       COALESCE((SELECT SUM(amount) FROM contributions c
                 WHERE c.group_id = gm.group_id AND c.member_id = u.id AND c.[year] = ? AND c.status = 'pending'), 0) AS pending_amount,
       COALESCE((SELECT SUM(balance) FROM loans l
                 WHERE l.group_id = gm.group_id AND l.member_id = u.id AND l.status = 'active'), 0) AS loan_balance
     FROM group_members gm JOIN users u ON u.id = gm.user_id
     WHERE gm.group_id = ? AND gm.status = 'active'
     ORDER BY u.full_name`,
    [year, year, req.groupId]
  );

  res.json(
    rows.map((r) => ({
      ...r,
      year,
      expected_to_date: expected,
      balance: roundMoney(Math.max(expected - r.total_paid, 0))
    }))
  );
};

exports.getContributionProof = async (req, res) => {
  const contributionId = parseInt(req.params.contributionId, 10);
  const contribution = await getDb().get('SELECT id FROM contributions WHERE id = ? AND group_id = ?', [
    contributionId,
    req.groupId
  ]);
  if (!contribution) throw new HttpError(404, 'Contribution not found');
  await sendProof(res, { kind: 'contribution', refId: contributionId, groupId: req.groupId });
};
