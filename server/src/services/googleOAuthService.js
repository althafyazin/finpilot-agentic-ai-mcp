const config = require('../config/env');
const OAuthIntegration = require('../models/OAuthIntegration');
const AppError = require('../utils/AppError');

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';

const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/userinfo.email',
];

const googleOAuthService = {
  /**
   * Checks if Google OAuth credentials are configured in server environment.
   * @returns {boolean}
   */
  isConfigured() {
    return Boolean(config.googleClientId && config.googleClientSecret);
  },

  /**
   * Generates the Google OAuth 2.0 authorization URL.
   *
   * @param {string} [state] - CSRF protection state token
   * @returns {string} Consent URL
   */
  getAuthUrl(state = '') {
    if (!this.isConfigured()) {
      throw new AppError('Google OAuth is not configured on this server.', 503);
    }

    const params = new URLSearchParams({
      client_id: config.googleClientId,
      redirect_uri: config.googleRedirectUri,
      response_type: 'code',
      scope: SCOPES.join(' '),
      access_type: 'offline',
      prompt: 'consent', // Ensures a refresh_token is returned
    });

    if (state) {
      params.append('state', state);
    }

    return `${GOOGLE_AUTH_URL}?${params.toString()}`;
  },

  /**
   * Exchanges an authorization code for access and refresh tokens,
   * encrypts them, and persists them into the user's OAuthIntegration record.
   *
   * @param {string} userId - User's MongoDB ObjectId string
   * @param {string} code - Authorization code from callback
   * @returns {Promise<Object>} Integration status
   */
  async exchangeCode(userId, code) {
    if (!this.isConfigured()) {
      throw new AppError('Google OAuth is not configured on this server.', 503);
    }

    const response = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: config.googleClientId,
        client_secret: config.googleClientSecret,
        redirect_uri: config.googleRedirectUri,
        grant_type: 'authorization_code',
      }),
    });

    const tokenData = await response.json();
    if (!response.ok || tokenData.error) {
      throw new AppError(tokenData.error_description || tokenData.error || 'Failed to exchange authorization code', 400);
    }

    // Attempt to fetch user's Google account email
    let accountEmail = '';
    try {
      const infoRes = await fetch(GOOGLE_USERINFO_URL, {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (infoRes.ok) {
        const info = await infoRes.json();
        accountEmail = info.email || '';
      }
    } catch {
      // Non-critical, continue
    }

    const expiryDate = tokenData.expires_in
      ? new Date(Date.now() + tokenData.expires_in * 1000)
      : null;

    let integration = await OAuthIntegration.findOne({ user: userId, provider: 'google' });
    if (!integration) {
      integration = new OAuthIntegration({ user: userId, provider: 'google' });
    }

    integration.setTokens({
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token || undefined,
      expiryDate,
      scopes: tokenData.scope ? tokenData.scope.split(' ') : SCOPES,
      accountEmail,
    });

    await integration.save();

    return {
      connected: true,
      accountEmail,
      scopes: integration.scopes,
      tokenExpiry: integration.tokenExpiry,
    };
  },

  /**
   * Retrieves a valid, decrypted access token for the given user,
   * automatically refreshing it using the encrypted refresh token if expired.
   *
   * @param {string} userId - Authenticated user's ID
   * @returns {Promise<string|null>} Decrypted active access token, or null if not connected/expired without refresh
   */
  async getValidAccessToken(userId) {
    const integration = await OAuthIntegration.findOne({ user: userId, provider: 'google' });
    if (!integration || !integration.isConnected) {
      return null;
    }

    const { accessToken, refreshToken, isExpired } = integration.getDecryptedTokens();

    if (!isExpired && accessToken) {
      return accessToken;
    }

    // Token is expired: attempt refresh
    if (!refreshToken) {
      console.warn(`[GoogleOAuth] Access token expired for user ${userId} and no refresh token available.`);
      integration.isConnected = false;
      await integration.save();
      return null;
    }

    if (!this.isConfigured()) {
      return null;
    }

    try {
      const response = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: config.googleClientId,
          client_secret: config.googleClientSecret,
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
      });

      const refreshData = await response.json();
      if (!response.ok || refreshData.error) {
        console.error(`[GoogleOAuth] Token refresh failed: ${refreshData.error_description || refreshData.error}`);
        integration.isConnected = false;
        await integration.save();
        return null;
      }

      const expiryDate = refreshData.expires_in
        ? new Date(Date.now() + refreshData.expires_in * 1000)
        : null;

      integration.setTokens({
        accessToken: refreshData.access_token,
        expiryDate,
      });

      await integration.save();
      return refreshData.access_token;
    } catch (err) {
      console.error(`[GoogleOAuth] Exception refreshing token: ${err.message}`);
      return null;
    }
  },

  /**
   * Disconnects the user's Google integration and revokes stored tokens.
   *
   * @param {string} userId - Authenticated user's ID
   * @returns {Promise<{ disconnected: boolean }>}
   */
  async disconnect(userId) {
    const integration = await OAuthIntegration.findOne({ user: userId, provider: 'google' });
    if (!integration) {
      return { disconnected: true };
    }

    const { accessToken } = integration.getDecryptedTokens();
    if (accessToken) {
      try {
        await fetch(`${GOOGLE_REVOKE_URL}?token=${encodeURIComponent(accessToken)}`, {
          method: 'POST',
        });
      } catch {
        // Ignore revocation errors on provider side
      }
    }

    await OAuthIntegration.deleteOne({ _id: integration._id });
    return { disconnected: true };
  },

  /**
   * Returns the current integration status for a user.
   *
   * @param {string} userId - Authenticated user's ID
   * @returns {Promise<Object>}
   */
  async getStatus(userId) {
    const isConfigured = this.isConfigured();
    const integration = await OAuthIntegration.findOne({ user: userId, provider: 'google' });

    if (!integration || !integration.isConnected) {
      return {
        provider: 'google',
        isConfigured,
        isConnected: false,
        accountEmail: null,
        scopes: [],
        tokenExpiry: null,
      };
    }

    return {
      provider: 'google',
      isConfigured,
      isConnected: true,
      accountEmail: integration.accountEmail || null,
      scopes: integration.scopes || [],
      tokenExpiry: integration.tokenExpiry || null,
    };
  },
};

module.exports = googleOAuthService;

