// Report routes: /api/groups/:groupId/reports
const express = require('express');
const controller = require('../controllers/reportController');
const { requireGroupAccess } = require('../middleware/auth');
const { asyncHandler } = require('../utils/http');

const router = express.Router({ mergeParams: true });

router.get('/year-end', requireGroupAccess, asyncHandler(controller.getYearEndReport));
router.get('/member-ranking', requireGroupAccess, asyncHandler(controller.getMemberRanking));
router.get('/interest-report', requireGroupAccess, asyncHandler(controller.getInterestReport));
router.get('/contribution-report', requireGroupAccess, asyncHandler(controller.getContributionReport));
router.get('/loan-report', requireGroupAccess, asyncHandler(controller.getLoanReport));

module.exports = router;
