// User model: all user-table database operations
const bcrypt = require('bcryptjs');
const { getDb } = require('../database/database');
const { signToken } = require('../config/jwt');

class User {
  // Public registration always creates a plain 'member' account.
  static async create({ email, password, full_name, group_id = null }) {
    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await getDb().run(
      `INSERT INTO users (email, password, full_name, role, group_id) VALUES (?, ?, ?, 'member', ?)`,
      [email, hashedPassword, full_name, group_id]
    );
    return { id: result.lastID, email, full_name, role: 'member', group_id };
  }

  static async findByEmail(email) {
    return getDb().get('SELECT * FROM users WHERE email = ?', [email]);
  }

  static async findById(id) {
    return getDb().get(
      `SELECT u.id, u.email, u.full_name, u.role, u.group_id, u.created_at, g.name AS group_name
       FROM users u
       LEFT JOIN groups g ON u.group_id = g.id
       WHERE u.id = ?`,
      [id]
    );
  }

  static async updatePassword(id, newPassword) {
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await getDb().run(
      'UPDATE users SET password = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [hashedPassword, id]
    );
  }

  static validatePassword(user, password) {
    return bcrypt.compare(password, user.password);
  }

  static generateToken(userId) {
    return signToken(userId);
  }
}

module.exports = User;
