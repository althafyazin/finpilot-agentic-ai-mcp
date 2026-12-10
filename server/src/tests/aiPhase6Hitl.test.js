const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');
const {
  generateProposalToken,
  verifyProposalToken,
  hashParameters,
  DEFAULT_TTL_MS,
} = require('../utils/proposalToken');
const ActionProposal = require('../models/ActionProposal');
const ActionAuditLog = require('../models/ActionAuditLog');
const Category = require('../models/Category');
const Budget = require('../models/Budget');
const proposalService = require('../services/proposalService');
const budgetService = require('../services/budgetService');
const categoryService = require('../services/categoryService');
const { createToolsForUser } = require('../services/aiTools');
const { MCP_TOOL_DEFINITIONS, normalizeToolName } = require('../mcp');
const { createFinanceAgentGraph } = require('../agent/financeGraph');
const { AIMessage, HumanMessage } = require('@langchain/core/messages');

test('AI Phase 6 (HITL) - Cryptographic Proposal Token Security', async (t) => {
  const proposalId = new mongoose.Types.ObjectId().toString();
  const userId = '60d5ecb8b392d7001f5f3e99';
  const actionType = 'UPDATE_BUDGET_LIMIT';
  const parameters = { categoryName: 'Dining Out', amountLimit: 400, month: 11, year: 2026 };

  await t.test('Generates authentic token and verifies cryptographic signature', () => {
    const token = generateProposalToken(proposalId, userId, actionType, parameters);
    assert.ok(typeof token === 'string', 'Token must be a string');
    assert.strictEqual(token.split('.').length, 2, 'Token must contain payload and signature separated by dot');

    const result = verifyProposalToken(token, proposalId, userId);
    assert.strictEqual(result.valid, true, 'Verification should succeed for authentic token');
    assert.strictEqual(result.payload.proposalId, proposalId);
    assert.strictEqual(result.payload.userId, userId);
    assert.strictEqual(result.payload.actionType, actionType);
    assert.strictEqual(result.payload.paramsHash, hashParameters(parameters));
  });

  await t.test('Rejects tampered payload or signature', () => {
    const token = generateProposalToken(proposalId, userId, actionType, parameters);
    const [payload, signature] = token.split('.');

    // Tamper with payload
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    decoded.actionType = 'DELETE_ALL_RECORDS'; // adversarial tampering
    const tamperedPayload = Buffer.from(JSON.stringify(decoded)).toString('base64url');
    const tamperedToken = `${tamperedPayload}.${signature}`;

    const res1 = verifyProposalToken(tamperedToken, proposalId, userId);
    assert.strictEqual(res1.valid, false);
    assert.ok(res1.error.includes('tampered with'));

    // Tamper with signature
    const tamperedSig = signature.slice(0, -2) + (signature.endsWith('a') ? 'b' : 'a');
    const res2 = verifyProposalToken(`${payload}.${tamperedSig}`, proposalId, userId);
    assert.strictEqual(res2.valid, false);
    assert.ok(res2.error.includes('tampered with'));
  });

  await t.test('Rejects expired token (5-minute TTL boundary enforcement)', () => {
    const expiredTimestamp = Date.now() - 1000; // 1 second in the past
    const token = generateProposalToken(proposalId, userId, actionType, parameters, expiredTimestamp);

    const result = verifyProposalToken(token, proposalId, userId);
    assert.strictEqual(result.valid, false);
    assert.ok(result.error.includes('expired'));
  });

  await t.test('Rejects token with cross-user IDOR attempt', () => {
    const victimUserId = '60d5ecb8b392d7001f5f3e99';
    const attackerUserId = '60d5ecb8b392d7001f5f3e88';

    const token = generateProposalToken(proposalId, victimUserId, actionType, parameters);
    const result = verifyProposalToken(token, proposalId, attackerUserId);

    assert.strictEqual(result.valid, false);
    assert.ok(result.error.includes('user ownership mismatch'));
  });
});

test('AI Phase 6 (HITL) - ActionProposal & ActionAuditLog Models', async (t) => {
  const userId = '60d5ecb8b392d7001f5f3e99';

  await t.test('ActionProposal document instantiation and isExpired helper', () => {
    const proposal = new ActionProposal({
      user: userId,
      actionType: 'CREATE_BUDGET',
      title: 'Set Groceries Budget to $500',
      description: 'Establish a new monthly budget limit of $500 for Groceries.',
      parameters: { categoryName: 'Groceries', amountLimit: 500, month: 11, year: 2026 },
      diff: { before: { exists: false }, after: { exists: true, amountLimit: 500 } },
      proposalToken: 'mock.token',
      expiresAt: new Date(Date.now() + 300000),
    });

    assert.strictEqual(proposal.status, 'pending');
    assert.strictEqual(proposal.isExpired(), false);

    // Past expiry
    proposal.expiresAt = new Date(Date.now() - 1000);
    assert.strictEqual(proposal.isExpired(), true);
  });

  await t.test('ActionAuditLog document instantiation', () => {
    const log = new ActionAuditLog({
      user: userId,
      actionType: 'UPDATE_BUDGET_LIMIT',
      status: 'PROPOSED',
      parameters: { categoryName: 'Dining Out', amountLimit: 400 },
      diff: { before: { amountLimit: 300 }, after: { amountLimit: 400 } },
      ipAddress: '192.168.1.10',
      userAgent: 'Mozilla/5.0 FinanceFlow Test',
    });

    assert.strictEqual(log.status, 'PROPOSED');
    assert.strictEqual(log.actionType, 'UPDATE_BUDGET_LIMIT');
    assert.strictEqual(log.ipAddress, '192.168.1.10');
  });
});

test('AI Phase 6 (HITL) - ProposalService Workflow & State Transition Guarantees', async (t) => {
  const userId = '60d5ecb8b392d7001f5f3e99';
  const categoryId = new mongoose.Types.ObjectId().toString();

  await t.test('proposeBudgetLimit creates structured proposal with signed token without writing to budget', async () => {
    // Stub Category.findOne, Budget.findOne, ActionProposal.create, ActionAuditLog.create
    const origCatFind = Category.findOne;
    const origBudgetFind = Budget.findOne;
    const origPropCreate = ActionProposal.create;
    const origAuditCreate = ActionAuditLog.create;

    Category.findOne = async () => ({ _id: categoryId, name: 'Dining Out' });
    Budget.findOne = async () => ({
      _id: new mongoose.Types.ObjectId(),
      amountLimit: 300,
      month: 11,
      year: 2026,
    });

    let createdProposalDoc = null;
    ActionProposal.create = async (doc) => {
      createdProposalDoc = {
        ...doc,
        _id: doc._id || new mongoose.Types.ObjectId(),
        save: async () => createdProposalDoc,
      };
      return createdProposalDoc;
    };
    ActionAuditLog.create = async (doc) => ({ _id: new mongoose.Types.ObjectId(), ...doc });

    try {
      const result = await proposalService.proposeBudgetLimit(userId, {
        categoryName: 'Dining Out',
        amountLimit: 400,
        month: 11,
        year: 2026,
      });

      assert.strictEqual(result.status, 'proposal_created');
      assert.strictEqual(result.actionType, 'UPDATE_BUDGET_LIMIT');
      assert.strictEqual(result.requiresUserApproval, true);
      assert.ok(result.token, 'Must return signed token');
      assert.strictEqual(result.diff.before.amountLimit, 300);
      assert.strictEqual(result.diff.after.amountLimit, 400);
      assert.ok(result.financialImpact.includes('+$100.00/mo'));
      assert.ok(result.message.includes('Explicit user approval is required'));
    } finally {
      Category.findOne = origCatFind;
      Budget.findOne = origBudgetFind;
      ActionProposal.create = origPropCreate;
      ActionAuditLog.create = origAuditCreate;
    }
  });

  await t.test('executeProposal enforces replay prevention: cannot execute already executed proposal', async () => {
    const proposalId = new mongoose.Types.ObjectId().toString();
    const token = generateProposalToken(proposalId, userId, 'UPDATE_BUDGET_LIMIT', {});

    const origFindById = ActionProposal.findById;
    ActionProposal.findById = async () => ({
      _id: proposalId,
      user: userId,
      status: 'executed', // Already executed
      isExpired: () => false,
    });

    try {
      await assert.rejects(
        async () => {
          await proposalService.executeProposal(userId, { proposalId, token });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.ok(err.message.includes('already been executed'));
          return true;
        }
      );
    } finally {
      ActionProposal.findById = origFindById;
    }
  });

  await t.test('executeProposal enforces IDOR prevention: User B cannot execute User A proposal', async () => {
    const victimUserId = '60d5ecb8b392d7001f5f3e99';
    const attackerUserId = '60d5ecb8b392d7001f5f3e88';
    const proposalId = new mongoose.Types.ObjectId().toString();
    const token = generateProposalToken(proposalId, victimUserId, 'UPDATE_BUDGET_LIMIT', {});

    const origAuditCreate = ActionAuditLog.create;
    ActionAuditLog.create = async () => ({});

    try {
      await assert.rejects(
        async () => {
          await proposalService.executeProposal(attackerUserId, { proposalId, token });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.ok(err.message.includes('user ownership mismatch'));
          return true;
        }
      );
    } finally {
      ActionAuditLog.create = origAuditCreate;
    }
  });

  await t.test('executeProposal executes budget service and writes immutable audit record', async () => {
    const proposalId = new mongoose.Types.ObjectId().toString();
    const token = generateProposalToken(proposalId, userId, 'UPDATE_BUDGET_LIMIT', {});

    let budgetServiceCalled = false;
    let auditLogCreated = false;

    const mockProposal = {
      _id: proposalId,
      user: userId,
      actionType: 'UPDATE_BUDGET_LIMIT',
      status: 'pending',
      parameters: { categoryId, amountLimit: 450, month: 11, year: 2026 },
      diff: { before: { amountLimit: 300 }, after: { amountLimit: 450 } },
      isExpired: () => false,
      save: async () => mockProposal,
    };

    const origFindById = ActionProposal.findById;
    const origBudgetExec = budgetService.createOrUpdateBudget;
    const origAuditCreate = ActionAuditLog.create;

    ActionProposal.findById = async () => mockProposal;
    budgetService.createOrUpdateBudget = async (uId, params) => {
      budgetServiceCalled = true;
      assert.strictEqual(uId, userId);
      assert.strictEqual(params.amountLimit, 450);
      return { _id: new mongoose.Types.ObjectId(), ...params };
    };
    ActionAuditLog.create = async (doc) => {
      auditLogCreated = true;
      assert.strictEqual(doc.status, 'EXECUTED');
      assert.strictEqual(doc.actionType, 'UPDATE_BUDGET_LIMIT');
      return { _id: new mongoose.Types.ObjectId(), ...doc };
    };

    try {
      const res = await proposalService.executeProposal(userId, { proposalId, token });
      assert.strictEqual(res.success, true);
      assert.strictEqual(budgetServiceCalled, true, 'Must call budgetService');
      assert.strictEqual(auditLogCreated, true, 'Must write EXECUTED audit record');
      assert.strictEqual(mockProposal.status, 'executed', 'Proposal state must transition to executed');
      assert.ok(mockProposal.executedAt, 'Must set executedAt timestamp');
    } finally {
      ActionProposal.findById = origFindById;
      budgetService.createOrUpdateBudget = origBudgetExec;
      ActionAuditLog.create = origAuditCreate;
    }
  });

  await t.test('rejectProposal transitions proposal to rejected and records audit log', async () => {
    const proposalId = new mongoose.Types.ObjectId().toString();
    const token = generateProposalToken(proposalId, userId, 'CREATE_CATEGORY', {});

    const mockProposal = {
      _id: proposalId,
      user: userId,
      actionType: 'CREATE_CATEGORY',
      status: 'pending',
      parameters: { name: 'Gym', type: 'expense' },
      diff: { before: { exists: false }, after: { exists: true, name: 'Gym' } },
      save: async () => mockProposal,
    };

    let auditRejected = false;
    const origFindById = ActionProposal.findById;
    const origAuditCreate = ActionAuditLog.create;

    ActionProposal.findById = async () => mockProposal;
    ActionAuditLog.create = async (doc) => {
      auditRejected = true;
      assert.strictEqual(doc.status, 'REJECTED');
      return { _id: new mongoose.Types.ObjectId(), ...doc };
    };

    try {
      const res = await proposalService.rejectProposal(userId, {
        proposalId,
        token,
        reason: 'Changed my mind',
      });

      assert.strictEqual(res.success, true);
      assert.strictEqual(res.status, 'rejected');
      assert.strictEqual(mockProposal.status, 'rejected');
      assert.strictEqual(mockProposal.rejectionReason, 'Changed my mind');
      assert.strictEqual(auditRejected, true);
    } finally {
      ActionProposal.findById = origFindById;
      ActionAuditLog.create = origAuditCreate;
    }
  });
});

test('AI Phase 6 (HITL) - Tool Factory, Schemas & MCP Registration', async (t) => {
  const userId = '60d5ecb8b392d7001f5f3e99';
  const tools = createToolsForUser(userId);

  await t.test('createToolsForUser exports all 23 tools including full HITL CRUD proposals', () => {
    assert.strictEqual(tools.length, 23, 'Should export exactly 23 tools');
    const toolNames = tools.map((t) => t.name);
    for (const expected of [
      'propose_budget_limit',
      'propose_budget_deletion',
      'propose_category_creation',
      'propose_category_deletion',
      'get_recurring_transactions',
      'propose_expense_creation',
      'propose_expense_update',
      'propose_expense_deletion',
      'propose_income_creation',
      'propose_income_update',
      'propose_income_deletion',
      'propose_recurring_creation',
      'propose_recurring_deletion',
      'propose_preferences_update',
    ]) {
      assert.ok(toolNames.includes(expected), `Should include ${expected}`);
    }
  });

  await t.test('propose_budget_limit schema validation', () => {
    const budgetTool = tools.find((t) => t.name === 'propose_budget_limit');
    assert.ok(budgetTool);

    // Valid inputs
    assert.strictEqual(
      budgetTool.schema.safeParse({ categoryName: 'Dining Out', amountLimit: 400 }).success,
      true
    );
    assert.strictEqual(
      budgetTool.schema.safeParse({
        categoryName: 'Groceries',
        amountLimit: 600,
        month: 11,
        year: 2026,
      }).success,
      true
    );

    // Negative limit invalid
    assert.strictEqual(
      budgetTool.schema.safeParse({ categoryName: 'Dining Out', amountLimit: -50 }).success,
      false
    );
    // Missing required categoryName
    assert.strictEqual(budgetTool.schema.safeParse({ amountLimit: 500 }).success, false);
  });

  await t.test('propose_category_creation schema validation', () => {
    const catTool = tools.find((t) => t.name === 'propose_category_creation');
    assert.ok(catTool);

    // Valid inputs
    assert.strictEqual(
      catTool.schema.safeParse({ name: 'Pet Care', type: 'expense' }).success,
      true
    );
    assert.strictEqual(
      catTool.schema.safeParse({
        name: 'Dividends',
        type: 'income',
        color: '#10B981',
        icon: 'dollar-sign',
      }).success,
      true
    );

    // Invalid category type
    assert.strictEqual(
      catTool.schema.safeParse({ name: 'Invalid Type', type: 'crypto' }).success,
      false
    );
    // Missing required name
    assert.strictEqual(catTool.schema.safeParse({ type: 'expense' }).success, false);
  });

  await t.test('MCP_TOOL_DEFINITIONS registers proposed tools with JSON Schema compliance', () => {
    const names = MCP_TOOL_DEFINITIONS.map((t) => t.name);
    assert.ok(names.includes('financeflow_propose_budget_limit'));
    assert.ok(names.includes('financeflow_propose_category_creation'));

    assert.strictEqual(
      normalizeToolName('financeflow_propose_budget_limit'),
      'propose_budget_limit'
    );
    assert.strictEqual(
      normalizeToolName('financeflow_propose_category_creation'),
      'propose_category_creation'
    );
    assert.strictEqual(normalizeToolName('propose_budget'), 'propose_budget_limit');
    assert.strictEqual(normalizeToolName('propose_category'), 'propose_category_creation');
  });
});

test('AI Phase 6 (HITL) - LangGraph Agent State Machine Execution', async (t) => {
  const userId = '60d5ecb8b392d7001f5f3e99';

  // Mock proposal generation
  const origPropose = proposalService.proposeBudgetLimit;
  proposalService.proposeBudgetLimit = async () => ({
    status: 'proposal_created',
    proposalId: 'prop_mock_12345',
    token: 'token_mock_12345',
    actionType: 'UPDATE_BUDGET_LIMIT',
    title: 'Update Dining Out Budget to $400',
    description: 'Adjust monthly limit from $300 to $400',
    diff: { before: { amountLimit: 300 }, after: { amountLimit: 400 } },
    financialImpact: '+$100.00/mo',
    requiresUserApproval: true,
  });

  let invocationCount = 0;
  const mockModel = {
    bindTools: () => mockModel,
    invoke: async () => {
      invocationCount++;
      if (invocationCount === 1) {
        return new AIMessage({
          content: 'Let me prepare a budget proposal for Dining Out.',
          tool_calls: [
            {
              id: 'call_prop_1',
              name: 'propose_budget_limit',
              args: { categoryName: 'Dining Out', amountLimit: 400 },
            },
          ],
        });
      }
      return new AIMessage({
        content:
          'I have prepared a proposal to adjust your Dining Out budget to $400. Please review the proposal card and click Approve to commit this change.',
      });
    },
  };

  try {
    const tools = createToolsForUser(userId);
    const graph = createFinanceAgentGraph(mockModel, tools);

    const result = await graph.invoke({
      messages: [new HumanMessage('Increase my Dining Out budget to 400')],
      userId,
    });

    assert.strictEqual(invocationCount, 2);
    assert.ok(result.stepsTaken.some((s) => s.includes('budget limit proposal')));
    assert.ok(result.evidence.propose_budget_limit, 'Must capture proposal evidence');
    assert.strictEqual(result.evidence.propose_budget_limit.proposalId, 'prop_mock_12345');
    assert.strictEqual(result.evidence.propose_budget_limit.requiresUserApproval, true);

    const aiMessages = result.messages.filter(
      (m) => m instanceof AIMessage || m._getType?.() === 'ai'
    );
    const finalMessage = aiMessages[aiMessages.length - 1];
    assert.ok(finalMessage.content.includes('$400'));
    assert.ok(finalMessage.content.includes('Approve'));
  } finally {
    proposalService.proposeBudgetLimit = origPropose;
  }
});

test('AI Phase 6 (HITL) - Expense, Income, Recurring & Deletion Proposals', async (t) => {
  const mongoose = require('mongoose');
  const Category = require('../models/Category');
  const Expense = require('../models/Expense');
  const Income = require('../models/Income');
  const ActionProposal = require('../models/ActionProposal');
  const ActionAuditLog = require('../models/ActionAuditLog');
  const expenseService = require('../services/expenseService');
  const incomeService = require('../services/incomeService');
  const recurringService = require('../services/recurringService');

  const userId = '60d5ecb8b392d7001f5f3e99';

  await t.test('proposeExpenseCreation & executeProposal dispatch to expenseService.createExpense', async () => {
    const origCatFindOne = Category.findOne;
    const origPropCreate = ActionProposal.create;
    const origPropFindById = ActionProposal.findById;
    const origAuditCreate = ActionAuditLog.create;
    const origCreateExpense = expenseService.createExpense;

    const catId = new mongoose.Types.ObjectId();
    let createdDoc = null;
    let expenseCalledWith = null;

    Category.findOne = async () => ({ _id: catId, name: 'Food & Dining', type: 'expense' });
    ActionProposal.create = async (data) => {
      createdDoc = {
        ...data,
        isExpired: () => false,
        save: async () => createdDoc,
      };
      return createdDoc;
    };
    ActionAuditLog.create = async (data) => ({ _id: new mongoose.Types.ObjectId(), ...data });
    ActionProposal.findById = async () => createdDoc;
    expenseService.createExpense = async (uid, payload) => {
      expenseCalledWith = { uid, payload };
      return { _id: 'exp_1', ...payload };
    };

    try {
      const proposal = await proposalService.proposeExpenseCreation(userId, {
        title: 'Eggs',
        amount: 400,
        categoryName: 'Food & Dining',
      });

      assert.strictEqual(proposal.status, 'proposal_created');
      assert.strictEqual(proposal.actionType, 'CREATE_EXPENSE');
      assert.strictEqual(proposal.diff.after.summary, 'Eggs · $400.00 (Food & Dining)');

      const execRes = await proposalService.executeProposal(userId, {
        proposalId: proposal.proposalId,
        token: proposal.token,
      });

      assert.strictEqual(execRes.success, true);
      assert.strictEqual(expenseCalledWith.uid, userId);
      assert.strictEqual(expenseCalledWith.payload.title, 'Eggs');
      assert.strictEqual(expenseCalledWith.payload.amount, 400);
    } finally {
      Category.findOne = origCatFindOne;
      ActionProposal.create = origPropCreate;
      ActionProposal.findById = origPropFindById;
      ActionAuditLog.create = origAuditCreate;
      expenseService.createExpense = origCreateExpense;
    }
  });

  await t.test('proposeIncomeCreation & executeProposal dispatch to incomeService.createIncome', async () => {
    const origCatFindOne = Category.findOne;
    const origPropCreate = ActionProposal.create;
    const origPropFindById = ActionProposal.findById;
    const origAuditCreate = ActionAuditLog.create;
    const origCreateIncome = incomeService.createIncome;

    const catId = new mongoose.Types.ObjectId();
    let createdDoc = null;
    let incomeCalledWith = null;

    Category.findOne = async () => ({ _id: catId, name: 'Salary', type: 'income' });
    ActionProposal.create = async (data) => {
      createdDoc = { ...data, isExpired: () => false, save: async () => createdDoc };
      return createdDoc;
    };
    ActionAuditLog.create = async (data) => ({ _id: new mongoose.Types.ObjectId(), ...data });
    ActionProposal.findById = async () => createdDoc;
    incomeService.createIncome = async (uid, payload) => {
      incomeCalledWith = { uid, payload };
      return { _id: 'inc_1', ...payload };
    };

    try {
      const proposal = await proposalService.proposeIncomeCreation(userId, {
        source: 'Acme Corp',
        amount: 2500,
        categoryName: 'Salary',
      });

      assert.strictEqual(proposal.actionType, 'CREATE_INCOME');
      const execRes = await proposalService.executeProposal(userId, {
        proposalId: proposal.proposalId,
        token: proposal.token,
      });

      assert.strictEqual(execRes.success, true);
      assert.strictEqual(incomeCalledWith.payload.source, 'Acme Corp');
      assert.strictEqual(incomeCalledWith.payload.amount, 2500);
    } finally {
      Category.findOne = origCatFindOne;
      ActionProposal.create = origPropCreate;
      ActionProposal.findById = origPropFindById;
      ActionAuditLog.create = origAuditCreate;
      incomeService.createIncome = origCreateIncome;
    }
  });

  await t.test('proposeExpenseDeletion & executeProposal delete matched expense', async () => {
    const origExpFind = Expense.find;
    const origPropCreate = ActionProposal.create;
    const origPropFindById = ActionProposal.findById;
    const origAuditCreate = ActionAuditLog.create;
    const origDeleteExpense = expenseService.deleteExpense;

    const expId = new mongoose.Types.ObjectId();
    let createdDoc = null;
    let deletedId = null;

    Expense.find = () => ({
      populate: () => ({
        sort: () => ({
          limit: async () => [
            { _id: expId, title: 'Eggs', amount: 400, date: new Date('2026-12-10'), category: { name: 'Food & Dining' } },
          ],
        }),
      }),
    });
    ActionProposal.create = async (data) => {
      createdDoc = { ...data, isExpired: () => false, save: async () => createdDoc };
      return createdDoc;
    };
    ActionAuditLog.create = async (data) => ({ _id: new mongoose.Types.ObjectId(), ...data });
    ActionProposal.findById = async () => createdDoc;
    expenseService.deleteExpense = async (_uid, id) => {
      deletedId = id;
    };

    try {
      const proposal = await proposalService.proposeExpenseDeletion(userId, { title: 'Eggs' });
      assert.strictEqual(proposal.actionType, 'DELETE_EXPENSE');
      const execRes = await proposalService.executeProposal(userId, {
        proposalId: proposal.proposalId,
        token: proposal.token,
      });
      assert.strictEqual(execRes.success, true);
      assert.strictEqual(deletedId, expId.toString());
    } finally {
      Expense.find = origExpFind;
      ActionProposal.create = origPropCreate;
      ActionProposal.findById = origPropFindById;
      ActionAuditLog.create = origAuditCreate;
      expenseService.deleteExpense = origDeleteExpense;
    }
  });

  await t.test('proposeRecurringCreation & executeProposal create recurring template', async () => {
    const origCatFindOne = Category.findOne;
    const origPropCreate = ActionProposal.create;
    const origPropFindById = ActionProposal.findById;
    const origAuditCreate = ActionAuditLog.create;
    const origCreateRecurring = recurringService.createRecurring;

    const catId = new mongoose.Types.ObjectId();
    let createdDoc = null;
    let recurringCalledWith = null;

    Category.findOne = async () => ({ _id: catId, name: 'Entertainment', type: 'expense' });
    ActionProposal.create = async (data) => {
      createdDoc = { ...data, isExpired: () => false, save: async () => createdDoc };
      return createdDoc;
    };
    ActionAuditLog.create = async (data) => ({ _id: new mongoose.Types.ObjectId(), ...data });
    ActionProposal.findById = async () => createdDoc;
    recurringService.createRecurring = async (uid, payload) => {
      recurringCalledWith = { uid, payload };
      return { _id: 'rec_1', ...payload };
    };

    try {
      const proposal = await proposalService.proposeRecurringCreation(userId, {
        title: 'Netflix',
        amount: 15,
        type: 'expense',
        categoryName: 'Entertainment',
        frequency: 'monthly',
      });
      assert.strictEqual(proposal.actionType, 'CREATE_RECURRING');
      const execRes = await proposalService.executeProposal(userId, {
        proposalId: proposal.proposalId,
        token: proposal.token,
      });
      assert.strictEqual(execRes.success, true);
      assert.strictEqual(recurringCalledWith.payload.title, 'Netflix');
      assert.strictEqual(recurringCalledWith.payload.frequency, 'monthly');
    } finally {
      Category.findOne = origCatFindOne;
      ActionProposal.create = origPropCreate;
      ActionProposal.findById = origPropFindById;
      ActionAuditLog.create = origAuditCreate;
      recurringService.createRecurring = origCreateRecurring;
    }
  });
});
