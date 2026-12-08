// Group routes: /api/groups (+ nested member, contribution, loan and report routes)
const express = require('express');
const { body } = require('express-validator');
const groupController = require('../controllers/groupController');
const { authenticateToken, requireGroupAccess, requireSignatory } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

const createGroupValidation = [
  body('name').trim().notEmpty().withMessage('Group name is required'),
  body('registration_number').optional({ values: 'falsy' }).trim(),
  body('description').optional({ values: 'falsy' }).trim(),
  body('monthly_contribution').optional().isFloat({ gt: 0 }).withMessage('Monthly contribution must be greater than 0'),
  body('interest_rate').optional().isFloat({ min: 0, max: 100 }).withMessage('Interest rate must be between 0 and 100'),
  body('target_interest').optional().isFloat({ min: 0 }).withMessage('Interest target cannot be negative'),
  body('second_signatory_email')
    .optional({ values: 'falsy' })
    .isEmail()
    .withMessage('Second signatory email is not valid')
    .normalizeEmail({ gmail_remove_dots: false })
];

const updateGroupValidation = [
  body('name').optional().trim().notEmpty().withMessage('Group name cannot be empty'),
  body('description').optional().trim(),
  body('monthly_contribution').optional().isFloat({ gt: 0 }),
  body('interest_rate').optional().isFloat({ min: 0, max: 100 }),
  body('target_interest').optional().isFloat({ min: 0 })
];

router.use(authenticateToken);

router.post('/', createGroupValidation, validate, asyncHandler(groupController.createGroup));
router.get('/', asyncHandler(groupController.getUserGroups));

// Nested resources (each router reads :groupId through mergeParams)
router.use('/:groupId/members', require('./members'));
router.use('/:groupId/contributions', require('./contributions'));
router.use('/:groupId/loans', require('./loans'));
router.use('/:groupId/reports', require('./reports'));

router.get('/:groupId', requireGroupAccess, asyncHandler(groupController.getGroupById));
router.put('/:groupId', requireSignatory, updateGroupValidation, validate, asyncHandler(groupController.updateGroup));
router.delete('/:groupId', requireGroupAccess, asyncHandler(groupController.deleteGroup));
router.get('/:groupId/summary', requireGroupAccess, asyncHandler(groupController.getGroupSummary));

module.exports = router;
