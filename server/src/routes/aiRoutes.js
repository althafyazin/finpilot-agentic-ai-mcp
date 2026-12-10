const express = require('express');
const {
  chat,
  submitFeedback,
  getFeedbackHistory,
  getObservabilityMetrics,
} = require('../controllers/aiController');
const actionRoutes = require('./actionRoutes');
const { protect } = require('../middlewares/authMiddleware');
const { aiRateLimiter } = require('../middlewares/aiRateLimiter');

const router = express.Router();

// All AI endpoints require JWT authentication and per-user/IP rate limiting
router.use(protect);
router.use(aiRateLimiter);

/**
 * @route   POST /api/v1/ai/chat
 * @desc    Send a natural-language message to the AI financial assistant
 * @body    { message: string }
 * @returns { messageId, traceId, response, toolsUsed, stepsTaken, evidence }
 * @access  Private (Protected)
 */
router.post('/chat', chat);

/**
 * @route   POST /api/v1/ai/feedback
 * @desc    Submit thumbs-up / thumbs-down feedback on an AI response
 * @access  Private
 */
router.post('/feedback', submitFeedback);

/**
 * @route   GET /api/v1/ai/feedback
 * @desc    Get feedback history and satisfaction score for current user
 * @access  Private
 */
router.get('/feedback', getFeedbackHistory);

/**
 * @route   GET /api/v1/ai/metrics
 * @desc    Retrieve sanitized AI observability & trace summary
 * @access  Private
 */
router.get('/metrics', getObservabilityMetrics);

// Human-in-the-Loop (HITL) Action execution & proposal endpoints
router.use('/action', actionRoutes);

module.exports = router;
