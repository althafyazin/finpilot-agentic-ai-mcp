const googleOAuthService = require('../services/googleOAuthService');
const { sendResponse } = require('../utils/response');

const integrationController = {
  /**
   * Get connection status for Google integration
   * GET /api/v1/integrations/google/status
   */
  async getGoogleStatus(req, res, next) {
    try {
      const status = await googleOAuthService.getStatus(req.user._id);
      return sendResponse(res, 200, 'Integration status retrieved successfully', status);
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get Google OAuth consent URL
   * GET /api/v1/integrations/google/auth-url
   */
  async getGoogleAuthUrl(req, res, next) {
    try {
      const state = req.query.state || req.user._id.toString();
      const authUrl = googleOAuthService.getAuthUrl(state);
      return sendResponse(res, 200, 'Auth URL generated successfully', { authUrl });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Exchange authorization code from OAuth callback
   * POST /api/v1/integrations/google/callback
   */
  async handleGoogleCallback(req, res, next) {
    try {
      const { code } = req.body;
      if (!code) {
        return sendResponse(res, 400, 'Authorization code is required', null);
      }

      const result = await googleOAuthService.exchangeCode(req.user._id, code);
      return sendResponse(res, 200, 'Google integration connected successfully', result);
    } catch (error) {
      next(error);
    }
  },

  /**
   * Disconnect Google integration
   * POST /api/v1/integrations/google/disconnect
   */
  async disconnectGoogle(req, res, next) {
    try {
      const result = await googleOAuthService.disconnect(req.user._id);
      return sendResponse(res, 200, 'Google integration disconnected successfully', result);
    } catch (error) {
      next(error);
    }
  },
};

module.exports = integrationController;

