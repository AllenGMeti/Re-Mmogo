// Member enrolment and management
const { withTransaction, getDb, audit } = require('../database/database');
const Member = require('../models/Member');
const { HttpError } = require('../utils/http');

exports.addMember = async (req, res) => {
  const { email, full_name, is_signatory } = req.body;

  const { member, temporaryPassword } = await withTransaction(async (db) => {
    const result = await Member.enroll(req.groupId, { email, full_name, is_signatory });
    await audit(db, req.user.id, 'member.enroll', 'group', req.groupId, { email });
    return result;
  });

  res.status(201).json({
    message: 'Member enrolled successfully',
    member,
    // Only present when a brand-new account was created; share it with the member.
    temporary_password: temporaryPassword
  });
};

exports.getGroupMembers = async (req, res) => {
  const includeInactive = req.query.include_inactive === 'true';
  res.json(await Member.getGroupMembers(req.groupId, { includeInactive }));
};

exports.getMemberById = async (req, res) => {
  const memberId = parseInt(req.params.memberId, 10);
  const member = await Member.getMemberById(req.groupId, memberId);
  if (!member) throw new HttpError(404, 'Member not found');

  res.json({ ...member, stats: await Member.getMemberStats(req.groupId, memberId) });
};

exports.updateMember = async (req, res) => {
  const memberId = parseInt(req.params.memberId, 10);
  const { is_signatory, status } = req.body;

  if (status !== undefined && !['active', 'inactive', 'suspended'].includes(status)) {
    throw new HttpError(400, 'Status must be active, inactive or suspended');
  }

  const member = await Member.updateMember(req.groupId, memberId, { is_signatory, status });
  res.json({ message: 'Member updated successfully', member });
};

exports.removeMember = async (req, res) => {
  const memberId = parseInt(req.params.memberId, 10);
  await Member.removeFromGroup(req.groupId, memberId);
  res.json({ message: 'Member removed from the group' });
};

exports.getMemberContributions = async (req, res) => {
  const db = getDb();
  const memberId = parseInt(req.params.memberId, 10);

  const contributions = await db.all(
    `SELECT * FROM contributions WHERE member_id = ? AND group_id = ? ORDER BY [year] DESC, [month] DESC`,
    [memberId, req.groupId]
  );
  const summary = await db.get(
    `SELECT
       COALESCE(SUM(CASE WHEN status = 'approved' THEN amount END), 0) AS total_approved,
       COALESCE(SUM(CASE WHEN status = 'pending' THEN amount END), 0) AS total_pending,
       COUNT(*) AS total_contributions
     FROM contributions WHERE member_id = ? AND group_id = ?`,
    [memberId, req.groupId]
  );

  res.json({ contributions, summary });
};

exports.getMemberLoans = async (req, res) => {
  const memberId = parseInt(req.params.memberId, 10);
  const loans = await getDb().all(
    `SELECT l.*,
       (SELECT COUNT(*) FROM loan_payments lp WHERE lp.loan_id = l.id AND lp.status = 'approved') AS payment_count,
       (SELECT COALESCE(SUM(lp.amount), 0) FROM loan_payments lp WHERE lp.loan_id = l.id AND lp.status = 'approved') AS paid_amount
     FROM loans l
     WHERE l.member_id = ? AND l.group_id = ?
     ORDER BY l.application_date DESC`,
    [memberId, req.groupId]
  );
  res.json(loans);
};
