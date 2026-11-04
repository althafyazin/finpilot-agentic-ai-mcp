const crypto = require('crypto');
const config = require('../config/env');

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;
const SALT = 'financeflow_token_encryption_salt';

/**
 * Derives a 32-byte encryption key from a master secret using scrypt.
 * @param {string} [customSecret] - Optional override secret (defaults to config.jwtSecret)
 * @returns {Buffer} 32-byte encryption key
 */
function deriveKey(customSecret) {
  const secret = customSecret || config.jwtSecret || 'financeflow_default_secure_secret';
  return crypto.scryptSync(secret, SALT, 32);
}

/**
 * Encrypts a plaintext string using AES-256-GCM.
 *
 * @param {string} text - Plaintext to encrypt
 * @param {string} [customSecret] - Optional override secret
 * @returns {{ encryptedData: string, iv: string, authTag: string }}
 */
function encrypt(text, customSecret) {
  if (text === null || text === undefined) {
    throw new Error('Encryption error: Text cannot be null or undefined');
  }

  const key = deriveKey(customSecret);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(String(text), 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');

  return {
    encryptedData: encrypted,
    iv: iv.toString('hex'),
    authTag,
  };
}

/**
 * Decrypts an AES-256-GCM encrypted payload.
 *
 * @param {string} encryptedData - Hex encoded encrypted ciphertext
 * @param {string} ivHex - Hex encoded initialization vector
 * @param {string} authTagHex - Hex encoded authentication tag
 * @param {string} [customSecret] - Optional override secret
 * @returns {string} Decrypted plaintext string
 */
function decrypt(encryptedData, ivHex, authTagHex, customSecret) {
  if (!encryptedData || !ivHex || !authTagHex) {
    throw new Error('Decryption error: encryptedData, iv, and authTag are all required');
  }

  const key = deriveKey(customSecret);
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);

  decipher.setAuthTag(authTag);
  let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
  decrypted += decipher.final('utf8');

  return decrypted;
}

module.exports = {
  encrypt,
  decrypt,
  deriveKey,
};

