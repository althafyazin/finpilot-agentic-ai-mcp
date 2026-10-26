const test = require('node:test');
const assert = require('node:assert');
const { createFinanceAgentGraph, FinanceAgentState, getMilestoneDescription } = require('../agent/financeGraph');
const { HumanMessage, AIMessage } = require('@langchain/core/messages');

test('AI Phase 3 - LangGraph State Machine & Architecture', async (t) => {
  await t.test('getMilestoneDescription generates clean, non-leaking milestone text', () => {
    const desc1 = getMilestoneDescription('compare_periods', {});
    assert.strictEqual(desc1, 'Compared financial performance across periods');

    const desc2 = getMilestoneDescription('simulate_budget_change', { categoryName: 'Dining Out' });
    assert.strictEqual(
      desc2,
      'Simulated budget change for Dining Out and evaluated historical compliance'
    );

    const desc3 = getMilestoneDescription('get_expenses', { categoryName: 'Groceries' });
    assert.strictEqual(desc3, 'Retrieved expense records for Groceries');

    const desc4 = getMilestoneDescription('get_budget_status', {});
    assert.strictEqual(desc4, 'Retrieved category budget targets and utilization');
  });

  await t.test('Single-step query routes directly from agent to synthesizer without tool calls', async () => {
    const mockModel = {
      bindTools: () => mockModel,
      invoke: async (messages) => {
        return new AIMessage({
          content: 'A budget helps you plan and control your spending each month.',
        });
      },
    };

    const tools = [];
    const graph = createFinanceAgentGraph(mockModel, tools);

    const result = await graph.invoke({
      messages: [new HumanMessage('What is a budget?')],
      userId: '60d5ecb8b392d7001f5f3e99',
    });

    const aiMsgs = result.messages.filter((m) => m instanceof AIMessage || m._getType?.() === 'ai');
    assert.strictEqual(aiMsgs.length, 1);
    assert.strictEqual(aiMsgs[0].content, 'A budget helps you plan and control your spending each month.');
    assert.strictEqual(result.stepCount, 1);
    assert.strictEqual(result.stepsTaken.length, 0);
  });

  await t.test('Multi-step query executes tool chain, accumulates evidence, and tracks milestones', async () => {
    let callCount = 0;
    const mockModel = {
      bindTools: () => mockModel,
      invoke: async (messages) => {
        callCount++;
        if (callCount === 1) {
          // Step 1: Model requests compare_periods
          return new AIMessage({
            content: '',
            tool_calls: [
              {
                id: 'call_1',
                name: 'compare_periods',
                args: { baseMonth: 8, targetMonth: 9 },
              },
            ],
          });
        } else if (callCount === 2) {
          // Step 2: Model requests get_budget_status
          return new AIMessage({
            content: '',
            tool_calls: [
              {
                id: 'call_2',
                name: 'get_budget_status',
                args: { month: 9, year: 2026 },
              },
            ],
          });
        } else {
          // Step 3: Model synthesizes final response based on retrieved evidence
          return new AIMessage({
            content:
              'In September 2026, your spending increased by $250.00 primarily in Dining Out. Your Dining Out budget was exceeded by $50.00.',
          });
        }
      },
    };

    const mockCompareTool = {
      name: 'compare_periods',
      invoke: async (args) =>
        JSON.stringify({
          basePeriod: 'Aug 2026',
          targetPeriod: 'Sep 2026',
          comparison: { expense: { difference: 250 } },
        }),
    };

    const mockBudgetTool = {
      name: 'get_budget_status',
      invoke: async (args) =>
        JSON.stringify({
          period: '9/2026',
          budgets: [{ category: 'Dining Out', spentAmount: 450, amountLimit: 400 }],
        }),
    };

    const graph = createFinanceAgentGraph(mockModel, [mockCompareTool, mockBudgetTool]);

    const result = await graph.invoke({
      messages: [new HumanMessage('Why did my spending increase in September?')],
      userId: '60d5ecb8b392d7001f5f3e99',
    });

    // Verify multi-step trajectory
    assert.strictEqual(callCount, 3, 'Model should be invoked 3 times in the trajectory');
    assert.strictEqual(result.stepCount, 3);

    // Verify milestones tracked for UI
    assert.strictEqual(result.stepsTaken.length, 2);
    assert.ok(result.stepsTaken[0].includes('periods'));
    assert.ok(result.stepsTaken[1].includes('budget targets'));

    // Verify evidence was extracted and accumulated
    assert.ok(result.evidence.compare_periods, 'Should contain compare_periods evidence');
    assert.strictEqual(result.evidence.compare_periods.comparison.expense.difference, 250);
    assert.ok(result.evidence.get_budget_status, 'Should contain get_budget_status evidence');

    // Verify final message
    const aiMsgs = result.messages.filter((m) => m instanceof AIMessage || m._getType?.() === 'ai');
    const finalMsg = aiMsgs[aiMsgs.length - 1];
    assert.ok(finalMsg.content.includes('increased by $250.00'));
  });

  await t.test('Bounded execution prevents infinite loops and exits via fallback node', async () => {
    // A model that repeatedly requests tool calls indefinitely
    const infiniteLoopModel = {
      bindTools: () => infiniteLoopModel,
      invoke: async () => {
        return new AIMessage({
          content: '',
          tool_calls: [{ id: 'loop_call', name: 'get_expenses', args: { month: 10 } }],
        });
      },
    };

    const mockExpenseTool = {
      name: 'get_expenses',
      invoke: async () => JSON.stringify({ totalExpenseAmount: 100 }),
    };

    // Configure with a tight maxSteps = 3
    const graph = createFinanceAgentGraph(infiniteLoopModel, [mockExpenseTool], { maxSteps: 3 });

    const result = await graph.invoke({
      messages: [new HumanMessage('Loop test')],
      userId: '60d5ecb8b392d7001f5f3e99',
    });

    assert.ok(result.stepCount >= 3, 'Should have halted at max steps boundary');
    assert.strictEqual(result.error, 'Maximum step limit reached');

    const aiMsgs = result.messages.filter((m) => m instanceof AIMessage || m._getType?.() === 'ai');
    const lastMsg = aiMsgs[aiMsgs.length - 1];
    assert.ok(
      lastMsg.content.includes('completed multiple analytical steps'),
      'Should return fallback message'
    );
  });

  await t.test('User identity remains immutable in graph state', async () => {
    const mockModel = {
      bindTools: () => mockModel,
      invoke: async () => new AIMessage({ content: 'Done' }),
    };

    const graph = createFinanceAgentGraph(mockModel, []);
    const initialUserId = '60d5ecb8b392d7001f5f3e99';

    const result = await graph.invoke({
      messages: [new HumanMessage('Hello')],
      userId: initialUserId,
    });

    assert.strictEqual(result.userId, initialUserId, 'userId must not change or be wiped');
  });
});
