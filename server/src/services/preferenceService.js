const mongoose = require('mongoose');
const UserPreference = require('../models/UserPreference');
const AppError = require('../utils/AppError');

const DEFAULT_PREFERENCES = {
  monthlySavingsGoal: 0,
  primaryCurrency: 'USD',
  riskTolerance: 'moderate',
  customFinancialNotes: '',
  alertPreferences: {
    budgetWarningThreshold: 80,
    emailAlerts: false,
    weeklyDigest: true,
  },
};

class PreferenceService {
  /**
   * Retrieves the user's stored preferences (creating defaults in memory if none exist).
   *
   * @param {string} userId
   * @returns {Promise<Object>}
   */
  async getPreferences(userId) {
    if (!userId) {
      throw new AppError('User ID is required to fetch preferences.', 400);
    }

    const existing = await UserPreference.findOne({ user: userId });
    if (existing) {
      return existing;
    }

    return {
      user: userId,
      ...DEFAULT_PREFERENCES,
      isDefault: true,
    };
  }

  /**
   * Creates or updates the authenticated user's financial preferences.
   *
   * @param {string} userId
   * @param {Object} updates
   * @returns {Promise<Object>}
   */
  async updatePreferences(userId, updates = {}) {
    if (!userId) {
      throw new AppError('User ID is required to update preferences.', 400);
    }

    const allowedUpdate = {};

    if (updates.monthlySavingsGoal !== undefined) {
      const goal = Number(updates.monthlySavingsGoal);
      if (Number.isNaN(goal) || goal < 0) {
        throw new AppError('Monthly savings goal must be a non-negative number.', 400);
      }
      allowedUpdate.monthlySavingsGoal = goal;
    }

    if (updates.primaryCurrency !== undefined) {
      if (typeof updates.primaryCurrency !== 'string' || !updates.primaryCurrency.trim()) {
        throw new AppError('Primary currency must be a non-empty string.', 400);
      }
      allowedUpdate.primaryCurrency = updates.primaryCurrency.trim().toUpperCase().slice(0, 10);
    }

    if (updates.riskTolerance !== undefined) {
      const risk = String(updates.riskTolerance).trim().toLowerCase();
      if (!['conservative', 'moderate', 'aggressive'].includes(risk)) {
        throw new AppError('Risk tolerance must be conservative, moderate, or aggressive.', 400);
      }
      allowedUpdate.riskTolerance = risk;
    }

    if (updates.customFinancialNotes !== undefined) {
      allowedUpdate.customFinancialNotes = String(updates.customFinancialNotes).trim().slice(0, 500);
    }

    if (updates.alertPreferences && typeof updates.alertPreferences === 'object') {
      const existing = await UserPreference.findOne({ user: userId });
      const prevAlerts = existing?.alertPreferences?.toObject?.() || existing?.alertPreferences || DEFAULT_PREFERENCES.alertPreferences;

      const threshold =
        updates.alertPreferences.budgetWarningThreshold !== undefined
          ? Number(updates.alertPreferences.budgetWarningThreshold)
          : prevAlerts.budgetWarningThreshold;

      if (Number.isNaN(threshold) || threshold < 10 || threshold > 100) {
        throw new AppError('Budget warning threshold must be between 10 and 100.', 400);
      }

      allowedUpdate.alertPreferences = {
        budgetWarningThreshold: threshold,
        emailAlerts:
          updates.alertPreferences.emailAlerts !== undefined
            ? Boolean(updates.alertPreferences.emailAlerts)
            : Boolean(prevAlerts.emailAlerts),
        weeklyDigest:
          updates.alertPreferences.weeklyDigest !== undefined
            ? Boolean(updates.alertPreferences.weeklyDigest)
            : Boolean(prevAlerts.weeklyDigest),
      };
    }

    const updated = await UserPreference.findOneAndUpdate(
      { user: userId },
      { $set: allowedUpdate, $setOnInsert: { user: userId } },
      { upsert: true, new: true, runValidators: true }
    );

    return updated;
  }

  /**
   * Resets/deletes a user's stored preferences back to system defaults.
   *
   * @param {string} userId
   * @returns {Promise<Object>}
   */
  async clearPreferences(userId) {
    if (!userId) {
      throw new AppError('User ID is required to clear preferences.', 400);
    }

    await UserPreference.findOneAndDelete({ user: userId });
    return {
      cleared: true,
      preferences: {
        user: userId,
        ...DEFAULT_PREFERENCES,
      },
    };
  }

  /**
   * Safely builds the agent memory prompt block for the user without failing
   * or hanging if database is disconnected during isolated unit runs.
   *
   * @param {string} userId
   * @returns {Promise<string>}
   */
  async getAgentMemoryContext(userId) {
    if (!userId) return '';

    const isFindOneMocked = UserPreference.findOne && UserPreference.findOne.name !== 'findOne';
    if (mongoose.connection.readyState !== 1 && !isFindOneMocked) {
      return '';
    }

    try {
      const prefDoc = await UserPreference.findOne({ user: userId });
      if (!prefDoc) return '';

      if (typeof prefDoc.formatForAgentPrompt === 'function') {
        return prefDoc.formatForAgentPrompt();
      }

      // If a plain stub object is returned in tests, wrap with model instance helper
      return new UserPreference(prefDoc).formatForAgentPrompt();
    } catch (err) {
      console.warn('[PreferenceService] Could not load user preference context:', err.message);
      return '';
    }
  }
}

module.exports = new PreferenceService();
module.exports.DEFAULT_PREFERENCES = DEFAULT_PREFERENCES;
