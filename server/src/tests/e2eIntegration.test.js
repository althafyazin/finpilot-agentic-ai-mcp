const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const mongoose = require('mongoose');
const { AIMessage } = require('@langchain/core/messages');

const app = require('../app');
const { signToken } = require('../utils/jwt');
const User = require('../models/User');
const Category = require('../models/Category');
const Budget = require('../models/Budget');
const ActionProposal = require('../models/ActionProposal');
const ActionAuditLog = require('../models/ActionAuditLog');
const UserPreference = require('../models/UserPreference');
const AIFeedback = require('../models/AIFeedback');
const expenseService = require('../services/expenseService');
const budgetService = require('../services/budgetService');
const aiService = require('../services/aiService');

test('AI Phase 10 (E2E Integration) - Complete Express API & Agentic HITL Journey', async (t) => {
  const userId = new mongoose.Types.ObjectId().toString();
  const categoryId = new mongoose.Types.ObjectId().toString();
  const authToken = signToken({ id: userId });

  // In-memory mock persistence for E2E journey verification without live MongoDB daemon
  const store = {
    preferences: null,
    proposals: new Map(),
    auditLogs: [],
    feedbacks: [],
    budgets: [],
  };

  // Preserve originals
  const originals = {
    userFindById: User.findById,
    prefFindOne: UserPreference.findOne,
    prefUpdate: UserPreference.findOneAndUpdate,
    catFindOne: Category.findOne,
    budgetFindOne: Budget.findOne,
    budgetUpdate: budgetService.createOrUpdateBudget,
    getExpenses: expenseService.getExpenses,
    propCreate: ActionProposal.create,
    propFindById: ActionProposal.findById,
    auditCreate: ActionAuditLog.create,
    auditFind: ActionAuditLog.find,
    auditCount: ActionAuditLog.countDocuments,
    fbCreate: AIFeedback.create,
    getModel: aiService._getModel,
  };

  User.findById = async (id) => ({
    _id: id,
    name: 'E2E Integration User',
    email: 'e2e@financeflow.dev',
    currency: 'USD',
  });

  UserPreference.findOne = async () => store.preferences;
  UserPreference.findOneAndUpdate = async (filter, update) => {
    store.preferences = new UserPreference({ user: filter.user, ...update.$set });
    return store.preferences;
  };

  Category.findOne = async () => ({ _id: categoryId, name: 'Dining Out', type: 'expense' });
  Budget.findOne = async () => ({ _id: 'bud_existing', amountLimit: 300, month: 12, year: 2026 });

  expenseService.getExpenses = async () => ({
    expenses: [{ title: 'Team Lunch', amount: 180, category: { name: 'Dining Out' }, date: new Date('2026-12-05') }],
    pagination: { totalRecords: 1 },
    summary: { totalExpenseAmount: 180 },
  });

  budgetService.createOrUpdateBudget = async (uId, data) => {
    const budgetRecord = { _id: new mongoose.Types.ObjectId().toString(), user: uId, ...data };
    store.budgets.push(budgetRecord);
    return budgetRecord;
  };

  ActionProposal.create = async (doc) => {
    const record = {
      ...doc,
      isExpired: () => Date.now() > new Date(record.expiresAt).getTime(),
      save: async () => record,
    };
    store.proposals.set(String(record._id), record);
    return record;
  };

  ActionProposal.findById = async (id) => store.proposals.get(String(id)) || null;

  ActionAuditLog.create = async (doc) => {
    const entry = { _id: new mongoose.Types.ObjectId().toString(), createdAt: new Date(), ...doc };
    store.auditLogs.push(entry);
    return entry;
  };
  ActionAuditLog.find = () => ({
    sort: () => ({
      skip: () => ({
        limit: () => ({
          populate: async () => store.auditLogs,
        }),
      }),
    }),
  });
  ActionAuditLog.countDocuments = async () => store.auditLogs.length;

  AIFeedback.create = async (doc) => {
    const fb = { _id: new mongoose.Types.ObjectId().toString(), ...doc };
    store.feedbacks.push(fb);
    return fb;
  };

  // Stub LLM client inside aiService with deterministic multi-step reasoning
  let turnCount = 0;
  const deterministicModel = {
    bindTools: () => deterministicModel,
    invoke: async () => {
      turnCount++;
      if (turnCount === 1) {
        return new AIMessage({
          content: 'Checking expenses first.',
          tool_calls: [{ id: 'tc_e2e_1', name: 'get_expenses', args: { month: 12, year: 2026, categoryName: 'Dining Out' } }],
        });
      }
      if (turnCount === 2) {
        return new AIMessage({
          content: 'Preparing budget limit proposal.',
          tool_calls: [{ id: 'tc_e2e_2', name: 'propose_budget_limit', args: { categoryName: 'Dining Out', amountLimit: 400, month: 12, year: 2026 } }],
        });
      }
      return new AIMessage({
        content: 'You spent $180 on Dining Out so far. I prepared a signed proposal to raise your budget limit to $400 — click Approve to confirm.',
      });
    },
  };
  aiService._getModel = () => deterministicModel;

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

  try {
    // 1. Update User Persistent Financial Memory (Phase 17)
    const prefRes = await fetch(`${baseUrl}/user/preferences`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        monthlySavingsGoal: 1000,
        primaryCurrency: 'USD',
        riskTolerance: 'moderate',
      }),
    });
    assert.strictEqual(prefRes.status, 200);
    const prefData = await prefRes.json();
    assert.strictEqual(prefData.data.monthlySavingsGoal, 1000);

    // 2. Query AI Assistant -> Multi-step Analysis + HITL Proposal Generation
    const chatRes = await fetch(`${baseUrl}/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        message: 'Check my Dining Out spending and propose setting the limit to $400 for December 2026.',
      }),
    });
    assert.strictEqual(chatRes.status, 200);
    const chatBody = await chatRes.json();

    assert.ok(chatBody.data.messageId);
    assert.ok(chatBody.data.toolsUsed.includes('get_expenses'));
    assert.ok(chatBody.data.toolsUsed.includes('propose_budget_limit'));
    assert.strictEqual(store.budgets.length, 0, 'Budget must NOT mutate before user approval');

    const proposalEvidence = chatBody.data.evidence.propose_budget_limit;
    assert.strictEqual(proposalEvidence.status, 'proposal_created');
    assert.ok(proposalEvidence.token);

    // 3. Approve & Execute Proposal via Signed Cryptographic Endpoint (Phase 15)
    const execRes = await fetch(`${baseUrl}/ai/action/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        proposalId: proposalEvidence.proposalId,
        token: proposalEvidence.token,
      }),
    });
    assert.strictEqual(execRes.status, 200);
    const execBody = await execRes.json();
    assert.strictEqual(execBody.success, true);
    assert.strictEqual(store.budgets.length, 1, 'Approved action must commit to budget database');
    assert.strictEqual(store.budgets[0].amountLimit, 400);

    // 4. Verify Audit Log Trail (PROPOSED + EXECUTED)
    const auditRes = await fetch(`${baseUrl}/ai/action/audit`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.strictEqual(auditRes.status, 200);
    const auditBody = await auditRes.json();
    const statuses = auditBody.data.logs.map((l) => l.status);
    assert.ok(statuses.includes('PROPOSED'));
    assert.ok(statuses.includes('EXECUTED'));

    // 5. Submit User Feedback on AI Response (Phase 17)
    const fbRes = await fetch(`${baseUrl}/ai/feedback`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        messageId: chatBody.data.messageId,
        rating: 'up',
        comment: 'Seamless budget adjustment workflow!',
      }),
    });
    assert.strictEqual(fbRes.status, 201);
    assert.strictEqual(store.feedbacks.length, 1);

    // 6. Verify Observability Metrics Recorded Trace (Phase 18)
    const metricsRes = await fetch(`${baseUrl}/ai/metrics`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.strictEqual(metricsRes.status, 200);
    const metricsBody = await metricsRes.json();
    assert.ok(metricsBody.data.totalTraces >= 1);
  } finally {
    User.findById = originals.userFindById;
    UserPreference.findOne = originals.prefFindOne;
    UserPreference.findOneAndUpdate = originals.prefUpdate;
    Category.findOne = originals.catFindOne;
    Budget.findOne = originals.budgetFindOne;
    budgetService.createOrUpdateBudget = originals.budgetUpdate;
    expenseService.getExpenses = originals.getExpenses;
    ActionProposal.create = originals.propCreate;
    ActionProposal.findById = originals.propFindById;
    ActionAuditLog.create = originals.auditCreate;
    ActionAuditLog.find = originals.auditFind;
    ActionAuditLog.countDocuments = originals.auditCount;
    AIFeedback.create = originals.fbCreate;
    aiService._getModel = originals.getModel;

    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});
