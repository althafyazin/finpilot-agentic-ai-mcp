const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { startMcpHttpServer } = require('../mcp/httpServer');
const { signToken } = require('../utils/jwt');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const jwt = require('jsonwebtoken');
const config = require('../config/env');

/**
 * Helper to parse JSON from an SSE or JSON Streamable HTTP response.
 * In Streamable HTTP, messages are delivered as:
 * event: message\ndata: {"jsonrpc":"2.0",...}\n\n
 */
function parseSseJson(text) {
  if (!text) return {};
  for (const line of text.split('\n')) {
    if (line.startsWith('data:')) {
      const payload = line.replace('data:', '').trim();
      if (payload) return JSON.parse(payload);
    }
  }
  return JSON.parse(text);
}

test('AI Phase 4 (HTTP) - Protocol Handshake, Discovery & Execution', async (t) => {
  const mockUser = {
    _id: '60d5ecb8b392d7001f5f3e01',
    name: 'Alice',
    email: 'alice@example.com',
  };
  const token = signToken({ id: mockUser._id });

  const customTools = [
    {
      name: 'get_financial_summary',
      invoke: async () => ({
        user: mockUser.name,
        netBalance: 8500,
        savingsRate: 45.0,
      }),
    },
    {
      name: 'compare_periods',
      invoke: async (args) => ({
        basePeriod: 'Jul 2026',
        targetPeriod: 'Aug 2026',
        deltaExpense: -450,
      }),
    },
    {
      name: 'simulate_budget_change',
      invoke: async (args) => ({
        category: args.categoryName,
        complianceRate: '90%',
      }),
    },
  ];

  const serverInstance = await startMcpHttpServer({
    port: 0,
    skipDb: true,
    userResolver: async (id) => (id === mockUser._id ? mockUser : null),
    customTools,
  });

  const baseUrl = `http://localhost:${serverInstance.port}/mcp`;

  await t.test('POST /mcp with isInitializeRequest completes handshake and sets mcp-session-id', async () => {
    const initPayload = {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'test-client', version: '1.0.0' },
      },
    };

    const res = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(initPayload),
    });

    assert.strictEqual(res.status, 200);
    const sessionId = res.headers.get('mcp-session-id');
    assert.ok(sessionId, 'Response must include mcp-session-id header');

    const rawText = await res.text();
    const data = parseSseJson(rawText);
    assert.strictEqual(data.jsonrpc, '2.0');
    assert.strictEqual(data.id, 1);
    assert.ok(data.result.serverInfo.name.includes('financeflow'));
  });

  await t.test('POST /mcp with tools/list discovers all 7 standardized tools', async () => {
    // 1. Initialize session
    const initRes = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'test-client', version: '1.0.0' },
        },
      }),
    });
    const sessionId = initRes.headers.get('mcp-session-id');

    // 2. Call tools/list with session header
    const listRes = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
        'mcp-session-id': sessionId,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: {},
      }),
    });

    assert.strictEqual(listRes.status, 200);
    const rawText = await listRes.text();
    const listData = parseSseJson(rawText);
    assert.strictEqual(listData.result.tools.length, 7);

    const toolNames = listData.result.tools.map((t) => t.name);
    assert.ok(toolNames.includes('financeflow_compare_periods'));
    assert.ok(toolNames.includes('financeflow_simulate_budget'));
    assert.ok(toolNames.includes('financeflow_get_financial_summary'));
  });

  await t.test('POST /mcp executes tool via tools/call and returns structured data', async () => {
    // Initialize session
    const initRes = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'test-client', version: '1.0.0' },
        },
      }),
    });
    const sessionId = initRes.headers.get('mcp-session-id');

    // Call tool
    const callRes = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
        'mcp-session-id': sessionId,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'financeflow_compare_periods',
          arguments: { baseMonth: 7, targetMonth: 8 },
        },
      }),
    });

    assert.strictEqual(callRes.status, 200);
    const rawText = await callRes.text();
    const callData = parseSseJson(rawText);
    assert.ok(callData.result.content && callData.result.content.length > 0);
    const parsed = JSON.parse(callData.result.content[0].text);
    assert.strictEqual(parsed.deltaExpense, -450);
  });

  await t.test('POST /mcp with unknown tool returns MethodNotFound protocol error', async () => {
    const initRes = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'test-client', version: '1.0.0' },
        },
      }),
    });
    const sessionId = initRes.headers.get('mcp-session-id');

    const res = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
        'mcp-session-id': sessionId,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'financeflow_nonexistent',
          arguments: {},
        },
      }),
    });

    const rawText = await res.text();
    const data = parseSseJson(rawText);
    assert.ok(data.error || data.result?.isError);
  });

  await t.test('Non-initialization request without mcp-session-id receives 400 Bad Request', async () => {
    const res = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/list',
        params: {},
      }),
    });

    assert.strictEqual(res.status, 400);
    const data = await res.json();
    assert.strictEqual(data.error.code, -32600);
  });

  await t.test('DELETE /mcp terminates session and subsequent calls return 404', async () => {
    // 1. Initialize
    const initRes = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'test-client', version: '1.0.0' },
        },
      }),
    });
    const sessionId = initRes.headers.get('mcp-session-id');

    // 2. Delete
    const deleteRes = await fetch(baseUrl, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
        'mcp-session-id': sessionId,
      },
    });
    assert.ok(deleteRes.status === 200 || deleteRes.status === 204);

    // 3. Try using deleted session
    const subsequentRes = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
        'mcp-session-id': sessionId,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: {},
      }),
    });

    assert.strictEqual(subsequentRes.status, 404);
  });

  await serverInstance.close();
});

test('AI Phase 4 (HTTP) - Authentication & Multi-Tenant Security Enforcement', async (t) => {
  const userA = { _id: '60d5ecb8b392d7001f5f3e01', name: 'User A' };
  const userB = { _id: '60d5ecb8b392d7001f5f3e02', name: 'User B' };

  const tokenA = signToken({ id: userA._id });
  const tokenB = signToken({ id: userB._id });

  const customTools = [
    {
      name: 'get_expenses',
      invoke: async (args) => {
        return {
          totalExpenseAmount: 1500,
        };
      },
    },
  ];

  const serverInstance = await startMcpHttpServer({
    port: 0,
    skipDb: true,
    userResolver: async (id) => {
      if (id === userA._id) return userA;
      if (id === userB._id) return userB;
      return null;
    },
    customTools,
  });

  const baseUrl = `http://localhost:${serverInstance.port}/mcp`;

  await t.test('Missing Authorization header is rejected with 401 and WWW-Authenticate header', async () => {
    const res = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {},
      }),
    });

    assert.strictEqual(res.status, 401);
    assert.ok(res.headers.get('WWW-Authenticate')?.includes('Bearer'));
    const data = await res.json();
    assert.strictEqual(data.error.code, -32001);
  });

  await t.test('Invalid or forged Bearer token is rejected with 401', async () => {
    const res = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer invalid.token.signature',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {},
      }),
    });

    assert.strictEqual(res.status, 401);
  });

  await t.test('Expired Bearer token is rejected with 401', async () => {
    const expiredToken = jwt.sign(
      { id: userA._id, exp: Math.floor(Date.now() / 1000) - 3600 },
      config.jwtSecret
    );

    const res = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${expiredToken}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {},
      }),
    });

    assert.strictEqual(res.status, 401);
    const data = await res.json();
    assert.ok(data.error.message.includes('expired'));
  });

  await t.test('Cross-Tenant session hijacking is forbidden (HTTP 403)', async () => {
    // 1. User A starts session A
    const initResA = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'client-a', version: '1.0.0' },
        },
      }),
    });
    const sessionIdA = initResA.headers.get('mcp-session-id');

    // 2. User B tries to execute tools on User A's session using User B's token
    const hijackedRes = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${tokenB}`, // User B token
        'mcp-session-id': sessionIdA,     // User A session
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: {},
      }),
    });

    assert.strictEqual(hijackedRes.status, 403, 'Must reject cross-tenant session access with 403 Forbidden');
  });

  await t.test('DNS Rebinding protection rejects unauthorized Host headers with 403', async () => {
    // We use node:http because fetch ignores custom Host headers for security reasons
    const statusCode = await new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port: serverInstance.port,
          path: '/mcp',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tokenA}`,
            Host: 'evil-attacker.com',
          },
        },
        (res) => {
          resolve(res.statusCode);
        }
      );
      req.on('error', reject);
      req.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {},
        })
      );
      req.end();
    });

    assert.strictEqual(statusCode, 403, 'Must reject unauthorized Host header');
  });

  await serverInstance.close();
});

test('AI Phase 4 (HTTP) - Official StreamableHTTPClientTransport Integration', async () => {
  const mockUser = {
    _id: '60d5ecb8b392d7001f5f3e99',
    email: 'client-test@example.com',
  };
  const token = signToken({ id: mockUser._id });

  const customTools = [
    {
      name: 'simulate_budget_change',
      invoke: async (args) => ({
        category: args.categoryName,
        annualSavings: 1500,
      }),
    },
  ];

  const serverInstance = await startMcpHttpServer({
    port: 0,
    skipDb: true,
    userResolver: async (id) => (id === mockUser._id ? mockUser : null),
    customTools,
  });

  const url = new URL(`http://localhost:${serverInstance.port}/mcp`);

  // Connect official MCP StreamableHTTPClientTransport
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });

  const client = new Client({ name: 'financeflow-test-agent', version: '1.0.0' }, { capabilities: {} });
  await client.connect(transport);

  assert.ok(transport.sessionId, 'Transport should have negotiated a session ID');

  const toolsResponse = await client.listTools();
  assert.strictEqual(toolsResponse.tools.length, 7);

  const callResult = await client.callTool({
    name: 'financeflow_simulate_budget',
    arguments: { categoryName: 'Groceries' },
  });

  assert.ok(callResult.content && callResult.content.length > 0);
  const parsed = JSON.parse(callResult.content[0].text);
  assert.strictEqual(parsed.category, 'Groceries');
  assert.strictEqual(parsed.annualSavings, 1500);

  await client.close();
  await serverInstance.close();
});
