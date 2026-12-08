// Group (motshelo) registration and overview
const { getDb, withTransaction, audit, isUniqueViolation } = require('../database/database');
const Member = require('../models/Member');
const { HttpError } = require('../utils/http');
const { roundMoney } = require('../utils/helpers');

exports.createGroup = async (req, res) => {
  const {
    name,
    registration_number,
    description,
    monthly_contribution,
    interest_rate,
    target_interest,
    second_signatory_email,
    second_signatory_name
  } = req.body;

  if (second_signatory_email && second_signatory_email === req.user.email) {
    throw new HttpError(400, 'The second signatory must be a different person');
  }

  let temporaryPassword = null;
  const groupId = await withTransaction(async (db) => {
    let result;
    try {
      result = await db.run(
        `INSERT INTO groups (name, registration_number, description, monthly_contribution, interest_rate, target_interest, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          name,
          registration_number || null,
          description || null,
          monthly_contribution ?? 1000,
          interest_rate ?? 20,
          target_interest ?? 5000,
          req.user.id
        ]
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new HttpError(409, 'A group with this registration number already exists');
      }
      throw error;
    }

    // The creator becomes the first signatory
    await db.run(
      `INSERT INTO group_members (group_id, user_id, member_number, is_signatory, status)
       VALUES (?, ?, ?, 1, 'active')`,
      [result.lastID, req.user.id, `MEM${result.lastID}001`]
    );
    await db.run('UPDATE users SET group_id = COALESCE(group_id, ?) WHERE id = ?', [result.lastID, req.user.id]);

    if (second_signatory_email) {
      const enrolled = await Member.enroll(result.lastID, {
        email: second_signatory_email,
        full_name: second_signatory_name || second_signatory_email.split('@')[0],
        is_signatory: true
      });
      temporaryPassword = enrolled.temporaryPassword;
    }

    await audit(db, req.user.id, 'group.create', 'group', result.lastID, { name });
    return result.lastID;
  });

  const group = await getDb().get('SELECT * FROM groups WHERE id = ?', [groupId]);
  res.status(201).json({
    message: 'Group registered successfully',
    group,
    second_signatory_temporary_password: temporaryPassword
  });
};

// Groups the caller belongs to (admins see every group)
exports.getUserGroups = async (req, res) => {
  const db = getDb();
  const groups =
    req.user.role === 'admin'
      ? await db.all(
          `SELECT g.*, COALESCE(gm.is_signatory, 0) AS is_signatory, gm.member_number
           FROM groups g
           LEFT JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = ? AND gm.status = 'active'
           ORDER BY g.created_at DESC`,
          [req.user.id]
        )
      : await db.all(
          `SELECT g.*, gm.is_signatory, gm.member_number
           FROM groups g
           INNER JOIN group_members gm ON g.id = gm.group_id
           WHERE gm.user_id = ? AND gm.status = 'active'
           ORDER BY g.created_at DESC`,
          [req.user.id]
        );

  res.json(groups.map((g) => ({ ...g, is_signatory: Boolean(g.is_signatory) })));
};

exports.getGroupById = async (req, res) => {
  res.json(req.group);
};

exports.updateGroup = async (req, res) => {
  const allowed = ['name', 'description', 'monthly_contribution', 'interest_rate', 'target_interest'];
  const updates = [];
  const values = [];

  for (const field of allowed) {
    if (req.body[field] !== undefined) {
      updates.push(`${field} = ?`);
      values.push(req.body[field]);
    }
  }

  if (updates.length === 0) {
    throw new HttpError(400, 'No fields to update');
  }

  updates.push('updated_at = CURRENT_TIMESTAMP');
  values.push(req.groupId);

  const db = getDb();
  await db.run(`UPDATE groups SET ${updates.join(', ')} WHERE id = ?`, values);
  res.json({
    message: 'Group updated successfully',
    group: await db.get('SELECT * FROM groups WHERE id = ?', [req.groupId])
  });
};

exports.deleteGroup = async (req, res) => {
  if (req.group.created_by !== req.user.id && req.user.role !== 'admin') {
    throw new HttpError(403, 'Only the group creator or an administrator can delete a group');
  }
  const db = getDb();
  await db.run('UPDATE users SET group_id = NULL WHERE group_id = ?', [req.groupId]);
  await db.run('DELETE FROM groups WHERE id = ?', [req.groupId]);
  res.json({ message: 'Group deleted successfully' });
};

exports.getGroupSummary = async (req, res) => {
  const db = getDb();
  const groupId = req.groupId;

  const [members, signatories, contributions, activeLoans, pendingContributions, pendingLoans, pendingPayments, interest, disbursed, repaid] =
    await Promise.all([
      db.get(`SELECT COUNT(*) AS count FROM group_members WHERE group_id = ? AND status = 'active'`, [groupId]),
      db.get(`SELECT COUNT(*) AS count FROM group_members WHERE group_id = ? AND status = 'active' AND is_signatory = 1`, [groupId]),
      db.get(`SELECT COALESCE(SUM(amount), 0) AS total FROM contributions WHERE group_id = ? AND status = 'approved'`, [groupId]),
      db.get(`SELECT COUNT(*) AS count, COALESCE(SUM(balance), 0) AS total_balance FROM loans WHERE group_id = ? AND status = 'active'`, [groupId]),
      db.get(`SELECT COUNT(*) AS count FROM contributions WHERE group_id = ? AND status = 'pending'`, [groupId]),
      db.get(`SELECT COUNT(*) AS count FROM loans WHERE group_id = ? AND status IN ('pending', 'approved')`, [groupId]),
      db.get(
        `SELECT COUNT(*) AS count FROM loan_payments lp JOIN loans l ON l.id = lp.loan_id
         WHERE l.group_id = ? AND lp.status = 'pending'`,
        [groupId]
      ),
      db.get(
        `SELECT COALESCE(SUM(lp.interest_paid), 0) AS total FROM loan_payments lp JOIN loans l ON l.id = lp.loan_id
         WHERE l.group_id = ? AND lp.status = 'approved'`,
        [groupId]
      ),
      db.get(`SELECT COALESCE(SUM(principal_amount), 0) AS total FROM loans WHERE group_id = ? AND status IN ('active', 'completed')`, [groupId]),
      db.get(
        `SELECT COALESCE(SUM(lp.amount), 0) AS total FROM loan_payments lp JOIN loans l ON l.id = lp.loan_id
         WHERE l.group_id = ? AND lp.status = 'approved'`,
        [groupId]
      )
    ]);

  res.json({
    total_members: members.count,
    signatory_count: signatories.count,
    total_contributions: roundMoney(contributions.total),
    active_loans: activeLoans.count,
    total_loan_balance: roundMoney(activeLoans.total_balance),
    pending_approvals: {
      contributions: pendingContributions.count,
      loans: pendingLoans.count,
      loan_payments: pendingPayments.count
    },
    total_interest_earned: roundMoney(interest.total),
    available_funds: roundMoney(contributions.total + repaid.total - disbursed.total)
  });
};
