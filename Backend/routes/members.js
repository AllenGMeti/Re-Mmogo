// Member routes: /api/groups/:groupId/members
const express = require('express');
const { body } = require('express-validator');
const memberController = require('../controllers/memberController');
const { requireSignatory, requireGroupAccess } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { asyncHandler } = require('../utils/http');

const router = express.Router({ mergeParams: true });

const addMemberValidation = [
  body('email').isEmail().withMessage('A valid email is required').normalizeEmail({ gmail_remove_dots: false }),
  body('full_name').trim().notEmpty().withMessage('Full name is required'),
  body('is_signatory').optional().isBoolean().withMessage('is_signatory must be true or false')
];

router.get('/', requireGroupAccess, asyncHandler(memberController.getGroupMembers));
router.post('/', requireSignatory, addMemberValidation, validate, asyncHandler(memberController.addMember));
router.get('/:memberId', requireGroupAccess, asyncHandler(memberController.getMemberById));
router.put('/:memberId', requireSignatory, asyncHandler(memberController.updateMember));
router.delete('/:memberId', requireSignatory, asyncHandler(memberController.removeMember));
router.get('/:memberId/contributions', requireGroupAccess, asyncHandler(memberController.getMemberContributions));
router.get('/:memberId/loans', requireGroupAccess, asyncHandler(memberController.getMemberLoans));

module.exports = router;
