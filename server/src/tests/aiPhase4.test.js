const test = require('node:test');
const assert = require('node:assert');
const {
  createFinanceflowMcpServer,
  MCP_TOOL_DEFINITIONS,
  FinanceflowMcpClient,
  adaptMcpToolsToLangChain,
} = require('../mcp');
const { createFinanceAgentGraph } = require('../agent/financeGraph');
const { AIMessage, HumanMessage } = require('@langchain/core/messages');

test('AI Phase 4 - MCP Server Tool Discovery & Schema Compliance', async (t) => {
  await t.test('Registers all 7 standardized FinanceFlow tools in MCP_TOOL_DEFINITIONS', () => {
    assert.strictEqual(MCP_TOOL_DEFINITIONS.length, 7);

    const expectedTools = [
      'financeflow_get_expenses',
      'financeflow_get_income',
      'financeflow_get_financial_summary',
      'financeflow_get_budget_status',
      'financeflow_get_category_breakdown',
      'financeflow_compare_periods',
      'financeflow_simulate_budget',
    ];

    const registeredNames = MCP_TOOL_DEFINITIONS.map((t) => t.name);
    for (const expected of expectedTools) {
      assert.ok(
        registeredNames.includes(expected),
        `MCP tools must include ${expected}`
      );
    }
  });

  await t.test('All tool definitions conform to JSON Schema specifications', () => {
    for (const tool of MCP_TOOL_DEFINITIONS) {
      assert.ok(tool.name, 'Tool must have a name');
      assert.ok(tool.description, 'Tool must have a description');
      assert.strictEqual(tool.inputSchema.type, 'object', 'Schema type must be object');
      assert.ok(tool.inputSchema.properties, 'Schema must define properties');
    }

    const simTool = MCP_TOOL_DEFINITIONS.find((t) => t.name === 'financeflow_simulate_budget');
    assert.deepStrictEqual(simTool.inputSchema.required, ['categoryName'], 'simulate_budget requires categoryName');
  });
});

test('AI Phase 4 - Protocol Handshake & Security Enforcement', async (t) => {
  await t.test('Rejects unauthenticated tool calls with standard MCP error', async () => {
    const unauthenticatedServer = createFinanceflowMcpServer({ userId: null });
    const client = await FinanceflowMcpClient.createConnectedClient(unauthenticatedServer);

    try {
      await client.callTool({
        name: 'financeflow_get_financial_summary',
        arguments: {},
      });
      assert.fail('Should have thrown an error for unauthenticated call');
    } catch (err) {
      assert.ok(
        err.message.includes('Unauthorized') || err.message.includes('Valid userId'),
        `Expected authentication error message, got: ${err.message}`
      );
    } finally {
      await client.close();
    }
  });

  await t.test('Unknown tool name returns MethodNotFound protocol error', async () => {
    const server = createFinanceflowMcpServer({ userId: '60d5ecb8b392d7001f5f3e99' });
    const client = await FinanceflowMcpClient.createConnectedClient(server);

    try {
      await client.callTool({
        name: 'financeflow_nonexistent_tool',
        arguments: {},
      });
      assert.fail('Should have rejected unknown tool');
    } catch (err) {
      assert.ok(
        err.message.includes('Unknown tool') || err.code === -32601,
        `Expected unknown tool error, got: ${err.message}`
      );
    } finally {
      await client.close();
    }
  });
});

test('AI Phase 4 - Dynamic Client Discovery & Tool Execution over InMemoryTransport', async (t) => {
  const mockUserId = '60d5ecb8b392d7001f5f3e99';

  // Mock tools for isolated protocol testing
  const mockTools = [
    {
      name: 'get_financial_summary',
      invoke: async () => ({
        netBalance: 12500,
        totalIncome: 20000,
        totalExpenses: 7500,
        savingsRate: 62.5,
      }),
    },
    {
      name: 'compare_periods',
      invoke: async (args) => ({
        basePeriod: 'Jul 2026',
        targetPeriod: 'Aug 2026',
        deltaExpense: -350,
        expensePercentageChange: -12.5,
        deltaSavings: 350,
      }),
    },
    {
      name: 'simulate_budget_change',
      invoke: async (args) => ({
        category: args.categoryName,
        currentLimit: 500,
        proposedLimit: 400,
        complianceRate: '83.3%',
        projectedAnnualSavings: 1200,
      }),
    },
  ];

  const server = createFinanceflowMcpServer({
    userId: mockUserId,
    customTools: mockTools,
  });

  const client = await FinanceflowMcpClient.createConnectedClient(server);

  await t.test('Client dynamically discovers tools from server via tools/list', async () => {
    const tools = await client.listTools();
    assert.strictEqual(tools.length, 7, 'Should discover all 7 published tools');
    const names = tools.map((t) => t.name);
    assert.ok(names.includes('financeflow_compare_periods'));
    assert.ok(names.includes('financeflow_simulate_budget'));
  });

  await t.test('Client executes financeflow_get_financial_summary via tools/call', async () => {
    const response = await client.callTool({
      name: 'financeflow_get_financial_summary',
      arguments: {},
    });

    assert.ok(response.content && response.content.length > 0);
    const parsed = JSON.parse(response.content[0].text);
    assert.strictEqual(parsed.netBalance, 12500);
    assert.strictEqual(parsed.savingsRate, 62.5);
  });

  await t.test('Client executes financeflow_compare_periods with parameters', async () => {
    const response = await client.callTool({
      name: 'financeflow_compare_periods',
      arguments: { baseMonth: 7, baseYear: 2026, targetMonth: 8, targetYear: 2026 },
    });

    const parsed = JSON.parse(response.content[0].text);
    assert.strictEqual(parsed.deltaExpense, -350);
    assert.strictEqual(parsed.deltaSavings, 350);
  });

  await t.test('Client executes financeflow_simulate_budget with parameters', async () => {
    const response = await client.callTool({
      name: 'financeflow_simulate_budget',
      arguments: { categoryName: 'Dining Out', proposedAmountLimit: 400 },
    });

    const parsed = JSON.parse(response.content[0].text);
    assert.strictEqual(parsed.category, 'Dining Out');
    assert.strictEqual(parsed.projectedAnnualSavings, 1200);
  });

  await client.close();
});

test('AI Phase 4 - LangGraph State Machine Integration with MCP Tools', async (t) => {
  const mockUserId = '60d5ecb8b392d7001f5f3e99';

  const mockTools = [
    {
      name: 'compare_periods',
      invoke: async () => ({
        basePeriod: 'Jul 2026',
        targetPeriod: 'Aug 2026',
        deltaExpense: -500,
        savingsChange: '+15%',
      }),
    },
  ];

  const server = createFinanceflowMcpServer({
    userId: mockUserId,
    customTools: mockTools,
  });

  const client = await FinanceflowMcpClient.createConnectedClient(server);

  // Adapt MCP tools to LangChain DynamicStructuredTools
  const langchainTools = await adaptMcpToolsToLangChain(client);
  assert.strictEqual(langchainTools.length, 7, 'Adapter should produce 7 LangChain tools');

  const compareTool = langchainTools.find((t) => t.name === 'compare_periods');
  assert.ok(compareTool, 'compare_periods tool must exist in adapted tools');

  // Verify direct invoke on the adapted tool
  const directResult = await compareTool.invoke({ baseMonth: 7, baseYear: 2026 });
  const parsedDirect = JSON.parse(directResult);
  assert.strictEqual(parsedDirect.deltaExpense, -500);

  // Mock model that triggers a tool call on step 1, then synthesizes on step 2
  let callCount = 0;
  const mockModel = {
    bindTools: () => mockModel,
    invoke: async (messages) => {
      callCount++;
      if (callCount === 1) {
        return new AIMessage({
          content: 'Comparing periods now...',
          tool_calls: [
            {
              id: 'call_mcp_1',
              name: 'compare_periods',
              args: { baseMonth: 7, baseYear: 2026 },
            },
          ],
        });
      }
      return new AIMessage({
        content: 'Your spending decreased by $500 in August compared to July.',
      });
    },
  };

  const graph = createFinanceAgentGraph(mockModel, langchainTools);

  const result = await graph.invoke({
    messages: [new HumanMessage('Compare my spending between July and August')],
    userId: mockUserId,
  });

  // Verify graph executed tool node through MCP client and accumulated evidence
  assert.strictEqual(callCount, 2);
  assert.ok(result.stepsTaken.length >= 1);
  assert.ok(result.evidence.compare_periods, 'Evidence should capture MCP tool results');
  assert.strictEqual(result.evidence.compare_periods.deltaExpense, -500);

  const aiMessages = result.messages.filter((m) => m instanceof AIMessage || m._getType?.() === 'ai');
  const finalMsg = aiMessages[aiMessages.length - 1];
  assert.ok(finalMsg.content.includes('decreased by $500'));

  await client.close();
});
