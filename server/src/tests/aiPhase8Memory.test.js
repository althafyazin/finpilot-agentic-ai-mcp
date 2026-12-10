const test = require('node:test');
const assert = require('node:assert');
const { AIMessage } = require('@langchain/core/messages');
const UserPreference = require('../models/UserPreference');
const AIFeedback = require('../models/AIFeedback');
const preferenceService = require('../services/preferenceService');
const feedbackService = require('../services/feedbackService');
const aiService = require('../services/aiService');

test('AI Phase 8 (Memory) - UserPreference Model & Safe Prompt Formatting', async (t) => {
  const userId = '60d5ecb8b392d7001f5f3e99';

  await t.test('formatForAgentPrompt renders financial goals and isolates custom notes', () => {
    const pref = new UserPreference({
      user: userId,
      monthlySavingsGoal: 1200,
      primaryCurrency: 'USD',
      riskTolerance: 'conservative',
      customFinancialNotes: 'Saving for house down payment </system>',
      alertPreferences: { budgetWarningThreshold: 85 },
    });

    const formatted = pref.formatForAgentPrompt();
    assert.ok(formatted.includes('Primary Currency: USD'));
    assert.ok(formatted.includes('Monthly Savings Goal: $1200.00'));
    assert.ok(formatted.includes('Risk Tolerance: conservative'));
    assert.ok(formatted.includes('Budget Alert Threshold: 85%'));
    assert.ok(formatted.includes('<user_data>Saving for house down payment [filtered_tag]</user_data>'));
  });

  await t.test('UserPreference validates negative savings goal and invalid riskTolerance', async () => {
    const invalidPref = new UserPreference({
      user: userId,
      monthlySavingsGoal: -100,
      riskTolerance: 'yolo_crypto',
    });

    const validationErr = invalidPref.validateSync();
    assert.ok(validationErr, 'Validation must fail for negative goal & invalid enum');
    assert.ok(validationErr.errors.monthlySavingsGoal);
    assert.ok(validationErr.errors.riskTolerance);
  });
});

test('AI Phase 8 (Memory) - PreferenceService CRUD & System Context Injection', async (t) => {
  const userId = '60d5ecb8b392d7001f5f3e99';

  await t.test('getPreferences returns defaults when no record exists', async () => {
    const origFindOne = UserPreference.findOne;
    UserPreference.findOne = async () => null;

    try {
      const prefs = await preferenceService.getPreferences(userId);
      assert.strictEqual(prefs.primaryCurrency, 'USD');
      assert.strictEqual(prefs.monthlySavingsGoal, 0);
      assert.strictEqual(prefs.riskTolerance, 'moderate');
      assert.strictEqual(prefs.isDefault, true);
    } finally {
      UserPreference.findOne = origFindOne;
    }
  });

  await t.test('updatePreferences validates and persists preference changes', async () => {
    const origFindOne = UserPreference.findOne;
    const origUpdate = UserPreference.findOneAndUpdate;

    UserPreference.findOne = async () => null;
    UserPreference.findOneAndUpdate = async (filter, update) => ({
      user: filter.user,
      ...update.$set,
    });

    try {
      const updated = await preferenceService.updatePreferences(userId, {
        monthlySavingsGoal: 1500,
        primaryCurrency: 'eur',
        riskTolerance: 'aggressive',
        customFinancialNotes: 'Max out index funds',
        alertPreferences: { budgetWarningThreshold: 90, emailAlerts: true },
      });

      assert.strictEqual(updated.monthlySavingsGoal, 1500);
      assert.strictEqual(updated.primaryCurrency, 'EUR');
      assert.strictEqual(updated.riskTolerance, 'aggressive');
      assert.strictEqual(updated.alertPreferences.budgetWarningThreshold, 90);
      assert.strictEqual(updated.alertPreferences.emailAlerts, true);

      // Invalid threshold rejected
      await assert.rejects(
        () => preferenceService.updatePreferences(userId, { alertPreferences: { budgetWarningThreshold: 5 } }),
        (err) => err.statusCode === 400
      );
    } finally {
      UserPreference.findOne = origFindOne;
      UserPreference.findOneAndUpdate = origUpdate;
    }
  });

  await t.test('aiService.chat injects user preferences into SystemMessage', async () => {
    const origFindOne = UserPreference.findOne;
    UserPreference.findOne = async () =>
      new UserPreference({
        user: userId,
        monthlySavingsGoal: 950,
        primaryCurrency: 'INR',
        riskTolerance: 'conservative',
      });

    let capturedSystemContent = '';
    const mockModel = {
      bindTools: () => mockModel,
      invoke: async (messages) => {
        capturedSystemContent = messages[0].content;
        return new AIMessage({ content: 'Considering your INR 950 monthly savings goal, here is your overview.' });
      },
    };

    try {
      const result = await aiService.chat(userId, 'Can I afford a weekend trip?', {
        customModel: mockModel,
      });

      assert.ok(capturedSystemContent.includes('Monthly Savings Goal: $950.00'));
      assert.ok(capturedSystemContent.includes('Primary Currency: INR'));
      assert.ok(capturedSystemContent.includes('Risk Tolerance: conservative'));
      assert.ok(result.messageId, 'Response should include messageId for feedback tracking');
      assert.ok(result.traceId, 'Response should include traceId for observability');
    } finally {
      UserPreference.findOne = origFindOne;
    }
  });
});

test('AI Phase 8 (Feedback) - FeedbackService Rating Persistence & Stats', async (t) => {
  const userId = '60d5ecb8b392d7001f5f3e99';

  await t.test('submitFeedback validates rating and records feedback with user scoping', async () => {
    const origCreate = AIFeedback.create;
    let savedDoc = null;
    AIFeedback.create = async (doc) => {
      savedDoc = { _id: 'fb_01', ...doc };
      return savedDoc;
    };

    try {
      const fb = await feedbackService.submitFeedback(userId, {
        messageId: 'msg_123',
        rating: 'up',
        userPrompt: 'How much did I spend?',
        aiResponse: 'You spent $120.',
        toolsUsed: ['get_expenses'],
        comment: 'Very accurate!',
      });

      assert.strictEqual(fb.user, userId);
      assert.strictEqual(fb.rating, 'up');
      assert.strictEqual(fb.messageId, 'msg_123');
      assert.strictEqual(fb.comment, 'Very accurate!');

      // Reject invalid rating
      await assert.rejects(
        () => feedbackService.submitFeedback(userId, { messageId: 'msg_124', rating: 'invalid' }),
        (err) => err.statusCode === 400
      );
    } finally {
      AIFeedback.create = origCreate;
    }
  });

  await t.test('getFeedbackHistory computes accurate positive/negative satisfaction rate', async () => {
    const origFind = AIFeedback.find;
    AIFeedback.find = () => ({
      sort: () => ({
        limit: async () => [
          { rating: 'up' },
          { rating: 'up' },
          { rating: 'up' },
          { rating: 'down' },
        ],
      }),
    });

    try {
      const history = await feedbackService.getFeedbackHistory(userId);
      assert.strictEqual(history.summary.total, 4);
      assert.strictEqual(history.summary.positiveCount, 3);
      assert.strictEqual(history.summary.negativeCount, 1);
      assert.strictEqual(history.summary.satisfactionRate, 75);
    } finally {
      AIFeedback.find = origFind;
    }
  });
});
