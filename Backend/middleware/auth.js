// Authentication and authorization middleware
const { verifyToken } = require('../config/jwt');
const { getDb } = require('../database/database');
const { HttpError, asyncHandler } = require('../utils/http');

const authenticateToken = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  try {
    const decoded = verifyToken(token);
    const user = await getDb().get(
      'SELECT id, email, full_name, role, group_id FROM users WHERE id = ?',
      [decoded.userId]
    );

    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired' });
    }
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ error: 'Invalid token' });
    }
    next(error);
  }
};

const loadGroupContext = async (req) => {
  const groupId = parseInt(req.params.groupId, 10);
  if (!Number.isInteger(groupId) || groupId < 1) {
    throw new HttpError(400, 'A valid group id is required');
  }

  const db = getDb();
  const group = await db.get('SELECT * FROM groups WHERE id = ?', [groupId]);
  if (!group) {
    throw new HttpError(404, 'Group not found');
  }

  const membership = await db.get(
    `SELECT id, is_signatory, status FROM group_members WHERE group_id = ? AND user_id = ?`,
    [groupId, req.user.id]
  );

  req.groupId = groupId;
  req.group = group;
  req.membership = membership && membership.status === 'active' ? membership : null;
};

// The caller must be an active member of the group (system admins may read).
const requireGroupAccess = asyncHandler(async (req, res, next) => {
  await loadGroupContext(req);
  if (!req.membership && req.user.role !== 'admin') {
    throw new HttpError(403, 'Access denied to this group');
  }
  next();
});

// The caller must be an active member (admins who are not members cannot transact).
const requireMember = asyncHandler(async (req, res, next) => {
  await loadGroupContext(req);
  if (!req.membership) {
    throw new HttpError(403, 'Only active members of this group can do this');
  }
  next();
});

// The caller must be one of the group's signatories.
const requireSignatory = asyncHandler(async (req, res, next) => {
  await loadGroupContext(req);
  if (!req.membership || !req.membership.is_signatory) {
    throw new HttpError(403, 'Signatory access required for this group');
  }
  next();
});

const requireAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
};

module.exports = {
  authenticateToken,
  requireGroupAccess,
  requireMember,
  requireSignatory,
  requireAdmin
};
