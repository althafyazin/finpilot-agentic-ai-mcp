import axiosInstance from './axiosInstance';

const aiApi = {
  /**
   * Send a natural-language message to the AI assistant.
   * @param {String} message - User's question
   * @param {Array<{role: string, content: string}>} [history=[]] - Recent conversation turns
   * @returns {Object} { messageId, traceId, response, toolsUsed, stepsTaken, evidence }
   */
  chat: (message, history = []) => axiosInstance.post('/ai/chat', { message, history }),

  /**
   * Submit thumbs-up / thumbs-down feedback on an assistant response.
   * @param {Object} payload - { messageId, rating: 'up' | 'down', userPrompt, aiResponse, toolsUsed, comment }
   */
  submitFeedback: (payload) => axiosInstance.post('/ai/feedback', payload),

  /**
   * Fetch feedback summary and history for current user.
   */
  getFeedbackHistory: () => axiosInstance.get('/ai/feedback'),
};

export default aiApi;
