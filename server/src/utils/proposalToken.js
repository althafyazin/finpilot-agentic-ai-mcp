const crypto = require('crypto');
const config = require('../config/env');

/**
 * Utility for generating and cryptographically verifying Human-in-the-Loop (HITL) Action Proposal Tokens.
 *
 * Architecture Principles:
 * 1. Tamper-Proof: Payload is cryptographically bound to proposalId, userId, actionType, parameters hash, and TTL.
 * 2. Timing-Safe: Signature verification uses crypto.timingSafeEqual to prevent side-channel timing attacks.
 * 3. Identity Invariant: Token strictly binds to the authenticated user's ID, preventing cross-user approvals.
 * 4. Bound Lifespan: Expiration is enforced cryptographically to prevent stale execution.
 */

const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Returns the HMAC signing key.
 * @param {string} [customSecret]
 * @returns {string}
 */
function getSigningSecret(customSecret) {
  return customSecret || config.jwtSecret || 'financeflow_default_action_proposal_secret';
}

/**
 * Hashes an arbitrary parameter object into a deterministic SHA-256 hex string.
 * @param {Object} parameters
 * @returns {string} SHA-256 hex digest
 */
function hashParameters(parameters) {
  const jsonStr = JSON.stringify(parameters || {});
  return crypto.createHash('sha256').update(jsonStr).digest('hex');
}

/**
 * Generates a signed proposal token for an ActionProposal.
 *
 * @param {string} proposalId - MongoDB ObjectId string of the proposal
 * @param {string} userId - Authenticated user's MongoDB ObjectId string
 * @param {string} actionType - 'CREATE_BUDGET' | 'UPDATE_BUDGET_LIMIT' | 'CREATE_CATEGORY'
 * @param {Object} [parameters={}] - Action parameters
 * @param {number} [expiresAtMs] - Expiration timestamp in ms (defaults to now + 5 minutes)
 * @param {string} [customSecret] - Optional override secret
 * @returns {string} Base64url encoded payload + HMAC signature
 */
function generateProposalToken(proposalId, userId, actionType, parameters = {}, expiresAtMs, customSecret) {
  if (!proposalId || !userId || !actionType) {
    throw new Error('generateProposalToken requires proposalId, userId, and actionType');
  }

  const expiresAt = typeof expiresAtMs === 'number' ? expiresAtMs : Date.now() + DEFAULT_TTL_MS;
  const paramsHash = hashParameters(parameters);

  const payload = {
    proposalId: String(proposalId),
    userId: String(userId),
    actionType: String(actionType),
    paramsHash,
    expiresAt,
  };

  const serializedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const secret = getSigningSecret(customSecret);
  const signature = crypto.createHmac('sha256', secret).update(serializedPayload).digest('base64url');

  return `${serializedPayload}.${signature}`;
}

/**
 * Verifies a proposal token's cryptographic signature, expiration, and user ownership.
 *
 * @param {string} token - The raw proposal token string (payload.signature)
 * @param {string} [expectedProposalId] - Expected proposal ObjectId string
 * @param {string} [expectedUserId] - Expected user ObjectId string
 * @param {string} [customSecret] - Optional override secret
 * @returns {{ valid: boolean, payload?: Object, error?: string }}
 */
function verifyProposalToken(token, expectedProposalId, expectedUserId, customSecret) {
  if (!token || typeof token !== 'string') {
    return { valid: false, error: 'Proposal token is missing or malformed' };
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return { valid: false, error: 'Invalid token structure' };
  }

  const [serializedPayload, providedSignature] = parts;
  const secret = getSigningSecret(customSecret);
  const expectedSignature = crypto.createHmac('sha256', secret).update(serializedPayload).digest('base64url');

  const providedBuf = Buffer.from(providedSignature);
  const expectedBuf = Buffer.from(expectedSignature);

  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return { valid: false, error: 'Cryptographic signature mismatch: token has been tampered with' };
  }

  let payload;
  try {
    const jsonStr = Buffer.from(serializedPayload, 'base64url').toString('utf8');
    payload = JSON.parse(jsonStr);
  } catch {
    return { valid: false, error: 'Failed to parse token payload' };
  }

  if (expectedProposalId && payload.proposalId !== String(expectedProposalId)) {
    return { valid: false, error: 'Token proposalId does not match requested proposal' };
  }

  if (expectedUserId && payload.userId !== String(expectedUserId)) {
    return { valid: false, error: 'Token user ownership mismatch: cannot approve another user\'s proposal' };
  }

  if (typeof payload.expiresAt === 'number' && Date.now() > payload.expiresAt) {
    return { valid: false, error: 'Proposal token has expired (5-minute TTL)' };
  }

  return { valid: true, payload };
}

module.exports = {
  DEFAULT_TTL_MS,
  generateProposalToken,
  verifyProposalToken,
  hashParameters,
};

