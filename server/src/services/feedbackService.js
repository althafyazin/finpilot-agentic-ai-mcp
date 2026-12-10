const AIFeedback = require('../models/AIFeedback');
const AppError = require('../utils/AppError');

class FeedbackService {
  /**
   * Persists user feedback (thumbs-up / thumbs-down + optional comment) for an AI message.
   *
   * @param {string} userId
   * @param {Object} payload
   * @returns {Promise<Object>}
   */
  async submitFeedback(userId, payload = {}) {
    if (!userId) {
      throw new AppError('Authenticated user ID is required to submit feedback.', 400);
    }

    const { messageId, rating, userPrompt = '', aiResponse = '', toolsUsed = [], comment = '' } = payload;

    if (!messageId || typeof messageId !== 'string' || !messageId.trim()) {
      throw new AppError('messageId is required.', 400);
    }

    if (!['up', 'down'].includes(rating)) {
      throw new AppError('rating must be either "up" or "down".', 400);
    }

    const feedback = await AIFeedback.create({
      user: userId,
      messageId: messageId.trim(),
      rating,
      userPrompt: String(userPrompt).slice(0, 2000),
      aiResponse: String(aiResponse).slice(0, 4000),
      toolsUsed: Array.isArray(toolsUsed) ? toolsUsed.map(String) : [],
      comment: String(comment || '').trim().slice(0, 500),
    });

    return feedback;
  }

  /**
   * Retrieves aggregated feedback stats and recent feedback items for the authenticated user.
   *
   * @param {string} userId
   * @returns {Promise<Object>}
   */
  async getFeedbackHistory(userId) {
    if (!userId) {
      throw new AppError('Authenticated user ID is required.', 400);
    }

    const entries = await AIFeedback.find({ user: userId }).sort({ createdAt: -1 }).limit(50);
    const positiveCount = entries.filter((e) => e.rating === 'up').length;
    const negativeCount = entries.filter((e) => e.rating === 'down').length;

    return {
      summary: {
        total: entries.length,
        positiveCount,
        negativeCount,
        satisfactionRate: entries.length > 0 ? Number(((positiveCount / entries.length) * 100).toFixed(1)) : 100,
      },
      entries,
    };
  }
}

module.exports = new FeedbackService();
