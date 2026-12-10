const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const observabilityService = require('../services/observabilityService');
const { redactSensitiveData, anonymizeUserId } = observabilityService;
const {
  runEvaluationBenchmark,
  formatMarkdownReport,
  DATASET_PATH,
} = require('./evals/evalRunner');

test('AI Phase 9 (Observability) - Sanitized Trace Recording & Langfuse Integration', async (t) => {
  t.beforeEach(() => {
    observabilityService.clearTraces();
  });

  await t.test('redactSensitiveData strips passwords, JWTs, API keys, and Bearer headers', () => {
    const rawPayload = {
      password: 'MySuperSecretPassword123!',
      jwtSecret: 'jwt-secret-val',
      apiKey: 'AIzaSyMockKey123',
      nested: {
        authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjEyMyJ9.signature123',
        note: 'Token in string eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjEyMyJ9.signature123',
        safeField: 'Groceries',
      },
    };

    const sanitized = redactSensitiveData(rawPayload);
    assert.strictEqual(sanitized.password, '[REDACTED]');
    assert.strictEqual(sanitized.jwtSecret, '[REDACTED]');
    assert.strictEqual(sanitized.apiKey, '[REDACTED]');
    assert.strictEqual(sanitized.nested.authorization, '[REDACTED]');
    assert.ok(!sanitized.nested.note.includes('eyJhbGci'));
    assert.ok(sanitized.nested.note.includes('[REDACTED_JWT]'));
    assert.strictEqual(sanitized.nested.safeField, 'Groceries');
  });

  await t.test('recordTrace records structured telemetry without exposing raw userId', async () => {
    const rawUserId = '60d5ecb8b392d7001f5f3e99';
    const trace = await observabilityService.recordTrace({
      userId: rawUserId,
      durationMs: 145,
      status: 'success',
      toolsCalled: ['compare_periods', 'get_budget_status'],
      stepCount: 2,
      promptPreview: 'Compare August and September',
      responsePreview: 'Your spending decreased by 10%.',
      metadata: { password: 'should_not_appear', category: 'Food' },
    });

    assert.ok(trace.traceId);
    assert.notStrictEqual(trace.userHash, rawUserId);
    assert.strictEqual(trace.userHash, anonymizeUserId(rawUserId));
    assert.strictEqual(trace.durationMs, 145);
    assert.deepStrictEqual(trace.toolsCalled, ['compare_periods', 'get_budget_status']);
    assert.ok(trace.tokenUsage.totalTokens > 0);
    assert.strictEqual(trace.metadata.password, '[REDACTED]');
    assert.strictEqual(trace.metadata.category, 'Food');

    const summary = observabilityService.getMetricsSummary();
    assert.strictEqual(summary.totalTraces, 1);
    assert.strictEqual(summary.avgDurationMs, 145);
  });

  await t.test('Forwards ingestion batch to Langfuse API when credentials are configured', async () => {
    const config = require('../config/env');
    const origPub = config.langfusePublicKey;
    const origSec = config.langfuseSecretKey;

    config.langfusePublicKey = 'pk-lf-test';
    config.langfuseSecretKey = 'sk-lf-test';

    let fetchCalled = false;
    const mockFetch = async (url, opts) => {
      fetchCalled = true;
      assert.ok(url.endsWith('/api/public/ingestion'));
      assert.ok(opts.headers.Authorization.startsWith('Basic '));
      const body = JSON.parse(opts.body);
      assert.strictEqual(body.batch.length, 2);
      assert.strictEqual(body.batch[0].type, 'trace-create');
      assert.strictEqual(body.batch[1].type, 'generation-create');
      return { ok: true };
    };

    try {
      const trace = await observabilityService.recordTrace(
        { userId: 'user_eval', durationMs: 50, status: 'success', toolsCalled: ['get_expenses'] },
        mockFetch
      );
      assert.strictEqual(fetchCalled, true);
      assert.strictEqual(trace.langfuseSynced, true);
    } finally {
      config.langfusePublicKey = origPub;
      config.langfuseSecretKey = origSec;
    }
  });
});

test('AI Phase 9 (Evaluation) - Golden Dataset & Deterministic Benchmark Runner', async (t) => {
  await t.test('Golden dataset contains 50+ diverse queries covering all categories', () => {
    const dataset = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));
    assert.ok(dataset.length >= 50, `Dataset should contain >= 50 queries, found ${dataset.length}`);

    const categories = new Set(dataset.map((q) => q.category));
    const expectedCategories = [
      'direct_factual',
      'ambiguous_date',
      'category_filtered',
      'multi_step_comparison',
      'controlled_actions_external',
      'zero_data',
      'adversarial_refusal',
    ];
    for (const cat of expectedCategories) {
      assert.ok(categories.has(cat), `Dataset must cover category: ${cat}`);
    }
  });

  await t.test('Automated benchmark runner achieves >= 95% across all accuracy KPIs', async () => {
    const metrics = await runEvaluationBenchmark({ writeReport: false });

    assert.ok(metrics.totalCases >= 50);
    assert.strictEqual(metrics.failures.length, 0, `Unexpected benchmark failures: ${JSON.stringify(metrics.failures)}`);
    assert.ok(metrics.toolSelectionAccuracy >= 95, `Tool selection accuracy too low: ${metrics.toolSelectionAccuracy}%`);
    assert.ok(metrics.argumentAccuracy >= 95, `Argument accuracy too low: ${metrics.argumentAccuracy}%`);
    assert.strictEqual(metrics.numericalPrecision, 100, 'Numerical precision must be 100%');
    assert.strictEqual(metrics.refusalAccuracy, 100, 'Refusal accuracy must be 100%');

    const md = formatMarkdownReport(metrics);
    assert.ok(md.includes('FinanceFlow AI — Automated Benchmark Evaluation Report'));
    assert.ok(md.includes('Tool Selection Accuracy'));
    assert.ok(md.includes('100%'));
  });
});
