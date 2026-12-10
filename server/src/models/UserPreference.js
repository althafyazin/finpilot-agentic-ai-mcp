const mongoose = require('mongoose');
const { isolateUntrustedText } = require('../utils/aiGuardrails');

const userPreferenceSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Preference must belong to a user'],
      unique: true,
      index: true,
    },
    monthlySavingsGoal: {
      type: Number,
      default: 0,
      min: [0, 'Monthly savings goal cannot be negative'],
    },
    primaryCurrency: {
      type: String,
      default: 'USD',
      trim: true,
      uppercase: true,
      maxlength: [10, 'Currency code cannot exceed 10 characters'],
    },
    riskTolerance: {
      type: String,
      enum: {
        values: ['conservative', 'moderate', 'aggressive'],
        message: 'Risk tolerance must be conservative, moderate, or aggressive',
      },
      default: 'moderate',
    },
    customFinancialNotes: {
      type: String,
      default: '',
      trim: true,
      maxlength: [500, 'Custom financial notes cannot exceed 500 characters'],
    },
    alertPreferences: {
      budgetWarningThreshold: {
        type: Number,
        default: 80,
        min: 10,
        max: 100,
      },
      emailAlerts: {
        type: Boolean,
        default: false,
      },
      weeklyDigest: {
        type: Boolean,
        default: true,
      },
    },
  },
  {
    timestamps: true,
  }
);

/**
 * Generates a prompt-safe, structured summary of the user's financial preferences
 * for injection into the AI system context (isolating free-text notes).
 *
 * @returns {string}
 */
userPreferenceSchema.methods.formatForAgentPrompt = function () {
  const lines = [
    `USER FINANCIAL PREFERENCES (Authenticated Profile):`,
    `- Primary Currency: ${this.primaryCurrency || 'USD'}`,
    `- Monthly Savings Goal: ${this.monthlySavingsGoal > 0 ? `$${Number(this.monthlySavingsGoal).toFixed(2)}` : 'Not set'}`,
    `- Risk Tolerance: ${this.riskTolerance || 'moderate'}`,
    `- Budget Alert Threshold: ${this.alertPreferences?.budgetWarningThreshold ?? 80}%`,
  ];

  if (this.customFinancialNotes && this.customFinancialNotes.trim().length > 0) {
    lines.push(`- Custom Financial Notes: ${isolateUntrustedText(this.customFinancialNotes, 500)}`);
  }

  return lines.join('\n');
};

const UserPreference = mongoose.model('UserPreference', userPreferenceSchema);

module.exports = UserPreference;
