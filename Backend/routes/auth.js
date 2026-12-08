// Authentication routes: /api/auth
const express = require('express');
const { body } = require('express-validator');
const authController = require('../controllers/authController');
const { authenticateToken } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

const emailRule = body('email').isEmail().withMessage('A valid email is required').normalizeEmail({ gmail_remove_dots: false });

const registerValidation = [
  body('full_name').trim().notEmpty().withMessage('Full name is required'),
  emailRule,
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters')
];

const loginValidation = [
  emailRule,
  body('password').notEmpty().withMessage('Password is required')
];

const passwordValidation = [
  body('current_password').notEmpty().withMessage('Current password is required'),
  body('new_password').isLength({ min: 6 }).withMessage('New password must be at least 6 characters')
];

router.post('/register', registerValidation, validate, asyncHandler(authController.register));
router.post('/login', loginValidation, validate, asyncHandler(authController.login));
router.get('/me', authenticateToken, asyncHandler(authController.getCurrentUser));
router.put('/password', authenticateToken, passwordValidation, validate, asyncHandler(authController.changePassword));

module.exports = router;
