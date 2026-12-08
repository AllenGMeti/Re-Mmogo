// Member model: group membership operations (the group_members table).
// A "member id" in the API is the user's id.
const bcrypt = require('bcryptjs');
const { getDb } = require('../database/database');
const { HttpError } = require('../utils/http');
const { generateTempPassword } = require('../utils/helpers');

const MAX_SIGNATORIES = 2;

const MEMBER_COLUMNS = `
  u.id, u.email, u.full_name, u.role,
  gm.is_signatory, gm.member_number, gm.join_date, gm.status,
  gm.total_contributions, gm.total_interest_earned`;

class Member {
  static async countSignatories(groupId, excludeUserId = null) {
    const row = await getDb().get(
      `SELECT COUNT(*) AS count FROM group_members
       WHERE group_id = ? AND is_signatory = 1 AND status = 'active' AND user_id <> ?`,
      [groupId, excludeUserId || 0]
    );
    return row.count;
  }

  // Creates the user if needed (with a temporary password) and adds them to the group.
  static async enroll(groupId, { email, full_name, is_signatory = false }) {
    const db = getDb();
    const wantsSignatory = Boolean(is_signatory);

    let user = await db.get('SELECT id FROM users WHERE email = ?', [email]);
    let temporaryPassword = null;

    if (wantsSignatory && (await Member.countSignatories(groupId, user && user.id)) >= MAX_SIGNATORIES) {
      throw new HttpError(400, `A group can only have ${MAX_SIGNATORIES} signatories`);
    }

    if (!user) {
      temporaryPassword = generateTempPassword();
      const hashed = await bcrypt.hash(temporaryPassword, 10);
      const result = await db.run(
        `INSERT INTO users (email, password, full_name, role, group_id) VALUES (?, ?, ?, 'member', ?)`,
        [email, hashed, full_name, groupId]
      );
      user = { id: result.lastID };
    }

    const existing = await db.get(
      'SELECT id, status FROM group_members WHERE group_id = ? AND user_id = ?',
      [groupId, user.id]
    );

    if (existing && existing.status === 'active') {
      throw new HttpError(409, 'User is already a member of this group');
    }

    if (existing) {
      // Re-enrol a previously removed member
      await db.run(
        `UPDATE group_members SET status = 'active', is_signatory = ? WHERE id = ?`,
        [wantsSignatory ? 1 : 0, existing.id]
      );
    } else {
      const count = await db.get('SELECT COUNT(*) AS count FROM group_members WHERE group_id = ?', [groupId]);
      const memberNumber = `MEM${groupId}${String(count.count + 1).padStart(3, '0')}`;
      await db.run(
        `INSERT INTO group_members (group_id, user_id, member_number, is_signatory, status)
         VALUES (?, ?, ?, ?, 'active')`,
        [groupId, user.id, memberNumber, wantsSignatory ? 1 : 0]
      );
    }

    await db.run('UPDATE users SET group_id = COALESCE(group_id, ?) WHERE id = ?', [groupId, user.id]);

    return {
      member: await Member.getMemberById(groupId, user.id),
      temporaryPassword
    };
  }

  static async getGroupMembers(groupId, { includeInactive = false } = {}) {
    return getDb().all(
      `SELECT ${MEMBER_COLUMNS}
       FROM users u
       INNER JOIN group_members gm ON u.id = gm.user_id
       WHERE gm.group_id = ? ${includeInactive ? '' : "AND gm.status = 'active'"}
       ORDER BY gm.is_signatory DESC, gm.join_date ASC, u.full_name ASC`,
      [groupId]
    );
  }

  static async getMemberById(groupId, userId) {
    return getDb().get(
      `SELECT ${MEMBER_COLUMNS}
       FROM users u
       INNER JOIN group_members gm ON u.id = gm.user_id
       WHERE gm.group_id = ? AND u.id = ?`,
      [groupId, userId]
    );
  }

  static async updateMember(groupId, userId, { is_signatory, status }) {
    const db = getDb();
    const current = await db.get(
      'SELECT id, status FROM group_members WHERE group_id = ? AND user_id = ?',
      [groupId, userId]
    );
    if (!current) throw new HttpError(404, 'Member not found in this group');

    if (is_signatory !== undefined) {
      const makeSignatory = is_signatory === true || is_signatory === 'true' || is_signatory === 1;
      if (makeSignatory && (await Member.countSignatories(groupId, userId)) >= MAX_SIGNATORIES) {
        throw new HttpError(400, `A group can only have ${MAX_SIGNATORIES} signatories`);
      }
      await db.run('UPDATE group_members SET is_signatory = ? WHERE group_id = ? AND user_id = ?', [
        makeSignatory ? 1 : 0,
        groupId,
        userId
      ]);
    }

    if (status !== undefined) {
      if (status !== 'active') {
        await Member.assertNoOpenLoans(groupId, userId);
      }
      await db.run('UPDATE group_members SET status = ? WHERE group_id = ? AND user_id = ?', [
        status,
        groupId,
        userId
      ]);
      if (status !== 'active') {
        await db.run('UPDATE group_members SET is_signatory = 0 WHERE group_id = ? AND user_id = ?', [
          groupId,
          userId
        ]);
      }
    }

    return Member.getMemberById(groupId, userId);
  }

  static async assertNoOpenLoans(groupId, userId) {
    const open = await getDb().get(
      `SELECT COUNT(*) AS count FROM loans
       WHERE group_id = ? AND member_id = ? AND status IN ('pending', 'approved', 'active')`,
      [groupId, userId]
    );
    if (open.count > 0) {
      throw new HttpError(400, 'Cannot deactivate a member who has open loans');
    }
  }

  // Soft-removes: keeps history (contributions, loans) for the year-end reports.
  static async removeFromGroup(groupId, userId) {
    return Member.updateMember(groupId, userId, { status: 'inactive' });
  }

  static async getMemberStats(groupId, userId) {
    return getDb().get(
      `SELECT
         (SELECT COUNT(*) FROM contributions WHERE group_id = ? AND member_id = ? AND status = 'approved') AS contribution_count,
         (SELECT COALESCE(SUM(amount), 0) FROM contributions WHERE group_id = ? AND member_id = ? AND status = 'approved') AS total_contributed,
         (SELECT COUNT(*) FROM loans WHERE group_id = ? AND member_id = ? AND status = 'active') AS active_loans,
         (SELECT COALESCE(SUM(balance), 0) FROM loans WHERE group_id = ? AND member_id = ? AND status = 'active') AS loan_balance`,
      [groupId, userId, groupId, userId, groupId, userId, groupId, userId]
    );
  }
}

Member.MAX_SIGNATORIES = MAX_SIGNATORIES;

module.exports = Member;
