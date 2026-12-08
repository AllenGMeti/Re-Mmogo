const jwt = require('jsonwebtoken');

const getSecret = () => {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set in production');
  }
  return 'development-only-secret';
};

const signToken = (userId) =>
  jwt.sign({ userId }, getSecret(), { expiresIn: process.env.JWT_EXPIRE || '7d' });

const verifyToken = (token) => jwt.verify(token, getSecret());

module.exports = { signToken, verifyToken, getSecret };
