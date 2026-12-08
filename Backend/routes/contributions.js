// Contribution routes: /api/groups/:groupId/contributions
const express = require('express');
const { body } = require('express-validator');
const controller = require('../controllers/contributionController');
const { requireGroupAccess, requireMember, requireSignatory } = require('../middleware/auth');
const upload = require('../middleware/upload');
const validate = require('../middleware/validate');
const { asyncHandler } = require('../utils/http');

const router = express.Router({ mergeParams: true });

const createValidation = [
  body('amount').isFloat({ gt: 0 }).withMessage('Amount must be greater than 0'),
  body('month').optional({ values: 'falsy' }).isInt({ min: 1, max: 12 }).withMessage('Month must be between 1 and 12'),
  body('year').optional({ values: 'falsy' }).isInt({ min: 2020, max: 2100 }).withMessage('Year is not valid'),
  body('payment_date').optional({ values: 'falsy' }).isISO8601().withMessage('Payment date is not valid')
];

router.get('/', requireGroupAccess, asyncHandler(controller.getGroupContributions));
// Static paths first so they are not read as :contributionId
router.get('/pending', requireSignatory, asyncHandler(controller.getPendingContributions));
router.get('/summary', requireGroupAccess, asyncHandler(controller.getContributionSummary));
router.get('/balances', requireGroupAccess, asyncHandler(controller.getBalances));
router.get('/:contributionId/proof', requireGroupAccess, asyncHandler(controller.getContributionProof));

router.post('/', requireMember, upload.single('proof'), createValidation, validate, asyncHandler(controller.createContribution));
router.put('/:contributionId/approve', requireSignatory, asyncHandler(controller.approveContribution));
router.put('/:contributionId/reject', requireSignatory, asyncHandler(controller.rejectContribution));

module.exports = router;
