const aiService = require('../services/aiService');
const feedbackService = require('../services/feedbackService');
const observabilityService = require('../services/observabilityService');
const { sendSuccess } = require('../utils/response');

/**
 * AI Chat, Feedback & Telemetry Controller
 * Thin controller — delegates all logic to domain services.
 */
const chat = async (req, res, next) => {
  try {
    const { message, history } = req.body;
    const result = await aiService.chat(req.user._id, message, { history });
    return sendSuccess(res, 200, 'AI response generated successfully', result);
  } catch (error) {
    next(error);
  }
};

const submitFeedback = async (req, res, next) => {
  try {
    const feedback = await feedbackService.submitFeedback(req.user._id, req.body);
    return sendSuccess(res, 201, 'Feedback recorded successfully', feedback);
  } catch (error) {
    next(error);
  }
};

const getFeedbackHistory = async (req, res, next) => {
  try {
    const result = await feedbackService.getFeedbackHistory(req.user._id);
    return sendSuccess(res, 200, 'Feedback history retrieved successfully', result);
  } catch (error) {
    next(error);
  }
};

const getObservabilityMetrics = async (req, res, next) => {
  try {
    const summary = observabilityService.getMetricsSummary();
    return sendSuccess(res, 200, 'AI observability metrics retrieved successfully', summary);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  chat,
  submitFeedback,
  getFeedbackHistory,
  getObservabilityMetrics,
};
