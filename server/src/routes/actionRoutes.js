const express = require('express');
const {
  executeAction,
  rejectAction,
  getPendingProposals,
  getAuditLogs,
} = require('../controllers/actionController');
const { protect } = require('../middlewares/authMiddleware');

const router = express.Router();

// All action routes require JWT authentication
router.use(protect);

/**
 * @route   POST /api/v1/ai/action/execute
 * @desc    Execute a cryptographically verified and approved action proposal
 * @body    { proposalId: string, token: string }
 * @access  Private
 */
router.post('/execute', executeAction);

/**
 * @route   POST /api/v1/ai/action/reject
 * @desc    Reject a pending action proposal
 * @body    { proposalId: string, token: string, reason?: string }
 * @access  Private
 */
router.post('/reject', rejectAction);

/**
 * @route   GET /api/v1/ai/action/pending
 * @desc    List active unexpired proposals for the authenticated user
 * @access  Private
 */
router.get('/pending', getPendingProposals);

/**
 * @route   GET /api/v1/ai/action/audit
 * @desc    List action audit log history for the authenticated user
 * @access  Private
 */
router.get('/audit', getAuditLogs);

module.exports = router;

