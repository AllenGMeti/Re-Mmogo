// Registration, login, current user and password change
const User = require('../models/User');
const { HttpError } = require('../utils/http');

const publicUser = (user) => ({
  id: user.id,
  email: user.email,
  full_name: user.full_name,
  role: user.role,
  group_id: user.group_id ?? null
});

exports.register = async (req, res) => {
  const { email, password, full_name } = req.body;

  if (await User.findByEmail(email)) {
    throw new HttpError(409, 'An account with this email already exists');
  }

  // Role is never taken from the request: public sign-ups are always members.
  const user = await User.create({ email, password, full_name });

  res.status(201).json({
    message: 'User registered successfully',
    token: User.generateToken(user.id),
    user: publicUser(user)
  });
};

exports.login = async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findByEmail(email);
  if (!user || !(await User.validatePassword(user, password))) {
    throw new HttpError(401, 'Invalid email or password');
  }

  res.json({
    message: 'Login successful',
    token: User.generateToken(user.id),
    user: publicUser(user)
  });
};

exports.getCurrentUser = async (req, res) => {
  const user = await User.findById(req.user.id);
  res.json(user);
};

exports.changePassword = async (req, res) => {
  const { current_password, new_password } = req.body;

  const user = await User.findByEmail(req.user.email);
  if (!(await User.validatePassword(user, current_password))) {
    throw new HttpError(400, 'Current password is incorrect');
  }

  await User.updatePassword(req.user.id, new_password);
  res.json({ message: 'Password updated successfully' });
};
