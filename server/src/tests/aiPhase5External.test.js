const test = require('node:test');
const assert = require('node:assert');
const { encrypt, decrypt } = require('../utils/encryption');
const OAuthIntegration = require('../models/OAuthIntegration');
const googleOAuthService = require('../services/googleOAuthService');
const calendarService = require('../services/calendarService');
const driveService = require('../services/driveService');
const exportService = require('../services/exportService');
const { createToolsForUser } = require('../services/aiTools');
const { MCP_TOOL_DEFINITIONS, normalizeToolName } = require('../mcp');
const { createFinanceAgentGraph } = require('../agent/financeGraph');
const { AIMessage, HumanMessage } = require('@langchain/core/messages');

test('AI Phase 5 (External Integrations) - AES-256-GCM Token Encryption', async (t) => {
  await t.test('Encrypts plaintext token and successfully decrypts back to original', () => {
    const rawToken = 'ya29.a0AfH6SMD_mock_google_oauth_access_token_12345';
    const encrypted = encrypt(rawToken);

    assert.ok(encrypted.encryptedData, 'Ciphertext must be generated');
    assert.ok(encrypted.iv, 'IV must be generated');
    assert.ok(encrypted.authTag, 'Auth tag must be generated');
    assert.notStrictEqual(encrypted.encryptedData, rawToken, 'Ciphertext must not match raw token');

    const decrypted = decrypt(encrypted.encryptedData, encrypted.iv, encrypted.authTag);
    assert.strictEqual(decrypted, rawToken, 'Decrypted text must match original plaintext token');
  });

  await t.test('Fails decryption if ciphertext or authentication tag is tampered with', () => {
    const rawToken = 'secret_refresh_token_xyz_987';
    const encrypted = encrypt(rawToken);

    // Tampered ciphertext
    const tamperedData = encrypted.encryptedData.slice(0, -2) + (encrypted.encryptedData.endsWith('a') ? 'b' : 'a');
    assert.throws(() => {
      decrypt(tamperedData, encrypted.iv, encrypted.authTag);
    }, 'Tampered ciphertext must fail authentication check');

    // Tampered authTag
    const tamperedTag = encrypted.authTag.slice(0, -2) + '00';
    assert.throws(() => {
      decrypt(encrypted.encryptedData, encrypted.iv, tamperedTag);
    }, 'Tampered auth tag must fail authentication check');
  });

  await t.test('Handles empty and invalid encryption inputs safely', () => {
    assert.throws(() => encrypt(null));
    assert.throws(() => decrypt('', '', ''));
  });
});

test('AI Phase 5 (External Integrations) - OAuthIntegration Model & Token Decryption', async (t) => {
  await t.test('Document methods setTokens and getDecryptedTokens handle encryption and expiry check', () => {
    const mockUserId = '60d5ecb8b392d7001f5f3e99';
    const doc = new OAuthIntegration({
      user: mockUserId,
      provider: 'google',
    });

    const mockAccessToken = 'mock_access_token_abc';
    const mockRefreshToken = 'mock_refresh_token_def';
    const futureExpiry = new Date(Date.now() + 3600 * 1000);

    doc.setTokens({
      accessToken: mockAccessToken,
      refreshToken: mockRefreshToken,
      expiryDate: futureExpiry,
      scopes: ['https://www.googleapis.com/auth/calendar.events'],
      accountEmail: 'user@example.com',
    });

    assert.ok(doc.encryptedAccessToken);
    assert.ok(doc.accessTokenIv);
    assert.ok(doc.accessTokenAuthTag);
    assert.ok(doc.encryptedRefreshToken);
    assert.strictEqual(doc.accountEmail, 'user@example.com');

    const decryptedInfo = doc.getDecryptedTokens();
    assert.strictEqual(decryptedInfo.accessToken, mockAccessToken);
    assert.strictEqual(decryptedInfo.refreshToken, mockRefreshToken);
    assert.strictEqual(decryptedInfo.isExpired, false);
    assert.strictEqual(decryptedInfo.accountEmail, 'user@example.com');
  });

  await t.test('Correctly reports isExpired when tokenExpiry is in the past', () => {
    const doc = new OAuthIntegration({
      user: '60d5ecb8b392d7001f5f3e99',
      provider: 'google',
    });

    const pastExpiry = new Date(Date.now() - 3600 * 1000);
    doc.setTokens({
      accessToken: 'expired_access_token',
      expiryDate: pastExpiry,
    });

    const decrypted = doc.getDecryptedTokens();
    assert.strictEqual(decrypted.isExpired, true, 'Must flag expired token');
  });
});

test('AI Phase 5 (External Integrations) - Google Calendar Workflow & Decoupled Fallback', async (t) => {
  const userId = '60d5ecb8b392d7001f5f3e99';

  await t.test('Unconnected user receives graceful fallback message without error', async () => {
    const originalGetToken = googleOAuthService.getValidAccessToken;
    googleOAuthService.getValidAccessToken = async () => null;

    try {
      const result = await calendarService.scheduleFinancialReview(userId, {
        confirmed: true,
        reviewDate: '2026-11-05',
      });

      assert.strictEqual(result.status, 'unconnected');
      assert.ok(result.message.includes('Google Calendar integration is not connected'));
      assert.ok(result.proposedEvent);
    } finally {
      googleOAuthService.getValidAccessToken = originalGetToken;
    }
  });

  await t.test('Unconfirmed request returns a structured draft proposal for user confirmation', async () => {
    const result = await calendarService.scheduleFinancialReview(userId, {
      confirmed: false,
      reviewDate: '2026-11-05',
      title: 'Q4 Budget & Savings Review',
      durationMinutes: 45,
    });

    assert.strictEqual(result.status, 'proposal');
    assert.strictEqual(result.requiresConfirmation, true);
    assert.strictEqual(result.proposedEvent.title, 'Q4 Budget & Savings Review');
    assert.strictEqual(result.proposedEvent.durationMinutes, 45);
    assert.ok(result.message.includes('Please confirm'));
  });

  await t.test('Confirmed request calls Google Calendar API and returns scheduled event details', async () => {
    const mockGoogleApiResponse = {
      id: 'cal_event_123456789',
      htmlLink: 'https://calendar.google.com/calendar/event?eid=123456789',
      summary: 'Monthly Financial Review - FinanceFlow',
      start: { dateTime: '2026-11-05T10:00:00.000Z' },
      end: { dateTime: '2026-11-05T10:30:00.000Z' },
    };

    const mockFetch = async (url, opts) => {
      assert.ok(url.includes('googleapis.com/calendar'));
      assert.strictEqual(opts.method, 'POST');
      const body = JSON.parse(opts.body);
      assert.strictEqual(body.summary, 'Monthly Financial Review - FinanceFlow');

      return {
        ok: true,
        json: async () => mockGoogleApiResponse,
      };
    };

    // Temporarily stub getValidAccessToken
    const originalGetToken = googleOAuthService.getValidAccessToken;
    googleOAuthService.getValidAccessToken = async () => 'mock_google_valid_access_token';

    try {
      const result = await calendarService.scheduleFinancialReview(userId, {
        confirmed: true,
        reviewDate: '2026-11-05T10:00:00.000Z',
        customFetch: mockFetch,
      });

      assert.strictEqual(result.status, 'scheduled');
      assert.strictEqual(result.eventId, 'cal_event_123456789');
      assert.ok(result.htmlLink.includes('calendar.google.com'));
      assert.ok(result.message.includes('Successfully scheduled'));
    } finally {
      googleOAuthService.getValidAccessToken = originalGetToken;
    }
  });
});

test('AI Phase 5 (External Integrations) - Google Drive Export & Upload Workflow', async (t) => {
  const userId = '60d5ecb8b392d7001f5f3e99';

  await t.test('Unconnected user receives graceful fallback message', async () => {
    const originalGetToken = googleOAuthService.getValidAccessToken;
    googleOAuthService.getValidAccessToken = async () => null;

    try {
      const result = await driveService.exportReportToDrive(userId, {
        month: 10,
        year: 2026,
      });

      assert.strictEqual(result.status, 'unconnected');
      assert.ok(result.message.includes('Google Drive integration is not connected'));
    } finally {
      googleOAuthService.getValidAccessToken = originalGetToken;
    }
  });

  await t.test('Connected user generates CSV and uploads to Google Drive', async () => {
    const mockUploadResponse = {
      id: 'drive_file_987654321',
      name: 'FinanceFlow_Report_October_2026.csv',
      mimeType: 'text/csv',
    };

    const mockFetch = async (url, opts) => {
      assert.ok(url.includes('upload/drive/v3/files'));
      assert.strictEqual(opts.method, 'POST');
      assert.ok(opts.headers['Content-Type'].includes('multipart/related'));
      assert.ok(opts.body.includes('FinanceFlow_Report_October_2026.csv'));

      return {
        ok: true,
        json: async () => mockUploadResponse,
      };
    };

    const originalGetToken = googleOAuthService.getValidAccessToken;
    const originalExport = exportService.generateFinancialCsv;
    googleOAuthService.getValidAccessToken = async () => 'mock_google_valid_access_token';
    exportService.generateFinancialCsv = async () => 'Transaction Type,Title,Amount ($)\nExpense,Groceries,120.00';

    try {
      const result = await driveService.exportReportToDrive(userId, {
        month: 10,
        year: 2026,
        customFetch: mockFetch,
      });

      assert.strictEqual(result.status, 'uploaded');
      assert.strictEqual(result.fileId, 'drive_file_987654321');
      assert.ok(result.webViewLink.includes('drive.google.com'));
      assert.ok(result.message.includes('Successfully generated and uploaded'));
    } finally {
      googleOAuthService.getValidAccessToken = originalGetToken;
      exportService.generateFinancialCsv = originalExport;
    }
  });
});

test('AI Phase 5 (External Integrations) - Tool Factory, Schemas & MCP Registration', async (t) => {
  const userId = '60d5ecb8b392d7001f5f3e99';
  const tools = createToolsForUser(userId);

  await t.test('createToolsForUser exports 9 tools including schedule_financial_review and export_report_to_drive', () => {
    assert.strictEqual(tools.length, 9, 'Should export exactly 9 tools');

    const toolNames = tools.map((t) => t.name);
    assert.ok(toolNames.includes('schedule_financial_review'));
    assert.ok(toolNames.includes('export_report_to_drive'));
  });

  await t.test('schedule_financial_review schema validates inputs', () => {
    const reviewTool = tools.find((t) => t.name === 'schedule_financial_review');
    assert.ok(reviewTool);

    // Default empty input is valid
    assert.strictEqual(reviewTool.schema.safeParse({}).success, true);
    // Valid input with parameters
    assert.strictEqual(
      reviewTool.schema.safeParse({
        reviewDate: '2026-11-01',
        title: 'Monthly Review',
        durationMinutes: 45,
        confirmed: true,
      }).success,
      true
    );
    // Invalid duration
    assert.strictEqual(reviewTool.schema.safeParse({ durationMinutes: -10 }).success, false);
  });

  await t.test('export_report_to_drive schema validates inputs', () => {
    const driveTool = tools.find((t) => t.name === 'export_report_to_drive');
    assert.ok(driveTool);

    // Valid inputs
    assert.strictEqual(driveTool.schema.safeParse({}).success, true);
    assert.strictEqual(driveTool.schema.safeParse({ month: 8, year: 2026, fileFormat: 'csv' }).success, true);

    // Invalid month
    assert.strictEqual(driveTool.schema.safeParse({ month: 13 }).success, false);
    // Invalid year
    assert.strictEqual(driveTool.schema.safeParse({ year: 1990 }).success, false);
  });

  await t.test('MCP_TOOL_DEFINITIONS registers the external tools with JSON Schema compliance', () => {
    const names = MCP_TOOL_DEFINITIONS.map((t) => t.name);
    assert.ok(names.includes('financeflow_schedule_financial_review'));
    assert.ok(names.includes('financeflow_export_report_to_drive'));

    assert.strictEqual(normalizeToolName('financeflow_schedule_financial_review'), 'schedule_financial_review');
    assert.strictEqual(normalizeToolName('financeflow_export_report_to_drive'), 'export_report_to_drive');
    assert.strictEqual(normalizeToolName('schedule_review'), 'schedule_financial_review');
    assert.strictEqual(normalizeToolName('export_to_drive'), 'export_report_to_drive');
  });
});

test('AI Phase 5 (External Integrations) - LangGraph Agent State Machine Execution', async (t) => {
  const userId = '60d5ecb8b392d7001f5f3e99';

  // Mock model that triggers schedule_financial_review proposal on step 1, then synthesizes on step 2
  let invocationCount = 0;
  const mockModel = {
    bindTools: () => mockModel,
    invoke: async (messages) => {
      invocationCount++;
      if (invocationCount === 1) {
        return new AIMessage({
          content: 'Let me propose a financial review schedule on your calendar.',
          tool_calls: [
            {
              id: 'call_cal_1',
              name: 'schedule_financial_review',
              args: { reviewDate: '2026-11-01', confirmed: false },
            },
          ],
        });
      }
      return new AIMessage({
        content: 'I have prepared a draft financial review reminder for November 1st. Would you like me to schedule it on your Google Calendar?',
      });
    },
  };

  const tools = createToolsForUser(userId);
  const graph = createFinanceAgentGraph(mockModel, tools);

  const result = await graph.invoke({
    messages: [new HumanMessage('Schedule my monthly financial review')],
    userId,
  });

  assert.strictEqual(invocationCount, 2, 'Graph should execute agent, tool, and synthesizer');
  assert.ok(result.stepsTaken.length >= 1, 'Should record milestone step');
  assert.ok(
    result.stepsTaken.some((s) => s.includes('financial review on Google Calendar')),
    'Milestone should describe review scheduling'
  );
  assert.ok(result.evidence.schedule_financial_review, 'Evidence should capture review proposal');
  assert.strictEqual(result.evidence.schedule_financial_review.status, 'proposal');

  const aiMessages = result.messages.filter((m) => m instanceof AIMessage || m._getType?.() === 'ai');
  const finalMessage = aiMessages[aiMessages.length - 1];
  assert.ok(finalMessage.content.includes('November 1st'));
});
