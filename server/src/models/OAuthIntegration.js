const mongoose = require('mongoose');
const { encrypt, decrypt } = require('../utils/encryption');

const oAuthIntegrationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      index: true,
    },
    provider: {
      type: String,
      required: [true, 'Provider name is required'],
      enum: ['google', 'microsoft', 'other'],
      default: 'google',
    },
    accountEmail: {
      type: String,
      trim: true,
      default: '',
    },
    encryptedAccessToken: {
      type: String,
      required: true,
    },
    accessTokenIv: {
      type: String,
      required: true,
    },
    accessTokenAuthTag: {
      type: String,
      required: true,
    },
    encryptedRefreshToken: {
      type: String,
      default: null,
    },
    refreshTokenIv: {
      type: String,
      default: null,
    },
    refreshTokenAuthTag: {
      type: String,
      default: null,
    },
    scopes: {
      type: [String],
      default: [],
    },
    tokenExpiry: {
      type: Date,
      default: null,
    },
    isConnected: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

// Ensure one provider integration record per user
oAuthIntegrationSchema.index({ user: 1, provider: 1 }, { unique: true });

/**
 * Sets encrypted tokens on the document.
 * @param {Object} tokens - { accessToken, refreshToken, expiryDate, scopes, accountEmail }
 */
oAuthIntegrationSchema.methods.setTokens = function (tokens) {
  if (tokens.accessToken) {
    const encAccess = encrypt(tokens.accessToken);
    this.encryptedAccessToken = encAccess.encryptedData;
    this.accessTokenIv = encAccess.iv;
    this.accessTokenAuthTag = encAccess.authTag;
  }

  if (tokens.refreshToken) {
    const encRefresh = encrypt(tokens.refreshToken);
    this.encryptedRefreshToken = encRefresh.encryptedData;
    this.refreshTokenIv = encRefresh.iv;
    this.refreshTokenAuthTag = encRefresh.authTag;
  }

  if (tokens.expiryDate) {
    this.tokenExpiry = new Date(tokens.expiryDate);
  }

  if (tokens.scopes && Array.isArray(tokens.scopes)) {
    this.scopes = tokens.scopes;
  }

  if (tokens.accountEmail) {
    this.accountEmail = tokens.accountEmail;
  }

  this.isConnected = true;
};

/**
 * Retrieves decrypted access and refresh tokens.
 * @returns {{ accessToken: string, refreshToken: string|null, isExpired: boolean, scopes: string[] }}
 */
oAuthIntegrationSchema.methods.getDecryptedTokens = function () {
  let accessToken = null;
  let refreshToken = null;

  if (this.encryptedAccessToken && this.accessTokenIv && this.accessTokenAuthTag) {
    accessToken = decrypt(this.encryptedAccessToken, this.accessTokenIv, this.accessTokenAuthTag);
  }

  if (this.encryptedRefreshToken && this.refreshTokenIv && this.refreshTokenAuthTag) {
    refreshToken = decrypt(this.encryptedRefreshToken, this.refreshTokenIv, this.refreshTokenAuthTag);
  }

  const isExpired = this.tokenExpiry ? new Date() >= new Date(this.tokenExpiry) : false;

  return {
    accessToken,
    refreshToken,
    isExpired,
    scopes: this.scopes || [],
    accountEmail: this.accountEmail || '',
  };
};

const OAuthIntegration = mongoose.model('OAuthIntegration', oAuthIntegrationSchema);

module.exports = OAuthIntegration;

