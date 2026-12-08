// Loan routes: /api/groups/:groupId/loans
const express = require('express');
const { body } = require('express-validator');
const controller = require('../controllers/loanController');
const { requireGroupAccess, requireMember, requireSignatory } = require('../middleware/auth');
const upload = require('../middleware/upload');
const validate = require('../middleware/validate');
const { asyncHandler } = require('../utils/http');

const router = express.Router({ mergeParams: true });

const createLoanValidation = [
  body('principal_amount').isFloat({ gt: 0 }).withMessage('Loan amount must be greater than 0'),
  body('notes').optional({ values: 'falsy' }).trim()
];

const paymentValidation = [
  body('amount').isFloat({ gt: 0 }).withMessage('Payment amount must be greater than 0'),
  body('payment_date').optional({ values: 'falsy' }).isISO8601().withMessage('Payment date is not valid')
];

router.get('/', requireGroupAccess, asyncHandler(controller.getGroupLoans));
router.post('/', requireMember, createLoanValidation, validate, asyncHandler(controller.applyForLoan));

// Static paths before /:loanId routes
router.get('/pending', requireSignatory, asyncHandler(controller.getPendingLoans));
router.get('/payments/pending', requireSignatory, asyncHandler(controller.getPendingPayments));
router.get('/payments/:paymentId/proof', requireGroupAccess, asyncHandler(controller.getPaymentProof));
router.put('/payments/:paymentId/approve', requireSignatory, asyncHandler(controller.approveLoanPayment));
router.put('/payments/:paymentId/reject', requireSignatory, asyncHandler(controller.rejectLoanPayment));

router.put('/:loanId/approve', requireSignatory, asyncHandler(controller.approveLoan));
router.put('/:loanId/reject', requireSignatory, asyncHandler(controller.rejectLoan));
router.put('/:loanId/disburse', requireSignatory, asyncHandler(controller.disburseLoan));
router.get('/:loanId/payments', requireGroupAccess, asyncHandler(controller.getLoanPayments));
router.post('/:loanId/payments', requireMember, upload.single('proof'), paymentValidation, validate, asyncHandler(controller.makeLoanPayment));

module.exports = router;
