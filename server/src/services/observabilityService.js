const crypto = require('crypto');
const config = require('../config/env');

/**
 * Observability & Tracing Service (Phase 18).
 *
 * Responsibilities:
 * - Captures structured request-level execution traces (traceId, durationMs, toolsCalled,
 *   stepCount, estimated token usage, guardrail threat flags, status).
 * - Redacts sensitive fields (passwords, JWTs, API keys, refresh tokens, auth headers).
 * - Optionally forwards trace batches to Langfuse's Ingestion API when LANGFUSE_PUBLIC_KEY
 *   and LANGFUSE_SECRET_KEY are configured; otherwise keeps safe local in-memory ring buffer.
 */

const SENSITIVE_KEY_PATTERN = /(password|token|secret|apikey|api_key|authorization|jwt|accessToken|refreshToken)/i;
const MAX_RECENT_TRACES = 100;

/**
 * Deeply redacts sensitive keys from telemetry metadata objects.
 *
 * @param {any} input
 * @returns {any}
 */
function redactSensitiveData(input) {
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') {
    // Redact Bearer tokens or JWT-like triples in raw strings
    return input
      .replace(/Bearer\s+[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/gi, 'Bearer [REDACTED]')
      .replace(/eyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/g, '[REDACTED_JWT]');
  }
  if (Array.isArray(input)) {
    return input.map((item) => redactSensitiveData(item));
  }
  if (typeof input === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(input)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitiveData(v);
      }
    }
    return out;
  }
  return input;
}

/**
 * Computes deterministic non-reversible hash of userId for external trace grouping.
 *
 * @param {string} userId
 * @returns {string}
 */
function anonymizeUserId(userId) {
  if (!userId) return 'anonymous';
  return crypto.createHash('sha256').update(String(userId)).digest('hex').slice(0, 16);
}

/**
 * Lightweight token estimator (~4 chars per token) when provider usage metadata is unavailable.
 */
function estimateTokens(text) {
  if (!text) return 0;
  return Math.max(1, Math.ceil(String(text).length / 4));
}

class ObservabilityService {
  constructor() {
    this.recentTraces = [];
  }

  /**
   * Returns true if Langfuse credentials are configured.
   */
  isLangfuseConfigured() {
    return Boolean(config.langfusePublicKey && config.langfuseSecretKey);
  }

  /**
   * Records a trace for a completed or failed AI chat interaction.
   *
   * @param {Object} traceData
   * @param {Function} [customFetch] - Optional fetch override for tests
   * @returns {Promise<Object>} Recorded trace object
   */
  async recordTrace(traceData = {}, customFetch) {
    const traceId = traceData.traceId || crypto.randomUUID();
    const nowIso = new Date().toISOString();

    const promptTokens =
      typeof traceData.promptTokens === 'number'
        ? traceData.promptTokens
        : estimateTokens(traceData.promptPreview || '');
    const completionTokens =
      typeof traceData.completionTokens === 'number'
        ? traceData.completionTokens
        : estimateTokens(traceData.responsePreview || '');

    const sanitizedTrace = {
      traceId,
      timestamp: nowIso,
      name: traceData.name || 'financeflow_ai_chat',
      userHash: anonymizeUserId(traceData.userId),
      durationMs: Number(traceData.durationMs || 0),
      status: traceData.status || 'success',
      toolsCalled: Array.isArray(traceData.toolsCalled) ? traceData.toolsCalled : [],
      stepCount: Number(traceData.stepCount || 0),
      tokenUsage: {
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
      },
      threatFlags: Array.isArray(traceData.threatFlags) ? traceData.threatFlags : [],
      metadata: redactSensitiveData(traceData.metadata || {}),
      langfuseSynced: false,
    };

    if (traceData.error) {
      sanitizedTrace.error = redactSensitiveData(String(traceData.error));
    }

    // Store in local bounded ring buffer
    this.recentTraces.unshift(sanitizedTrace);
    if (this.recentTraces.length > MAX_RECENT_TRACES) {
      this.recentTraces.length = MAX_RECENT_TRACES;
    }

    // Structured non-sensitive console telemetry in non-test environments
    if (process.env.NODE_ENV !== 'test') {
      console.log(
        `[Observability] trace=${traceId} status=${sanitizedTrace.status} durationMs=${sanitizedTrace.durationMs} tools=${sanitizedTrace.toolsCalled.join(',') || 'none'} totalTokens=${sanitizedTrace.tokenUsage.totalTokens}`
      );
    }

    // Forward to Langfuse Ingestion API if configured
    if (this.isLangfuseConfigured()) {
      const fetchFn = customFetch || global.fetch;
      if (typeof fetchFn === 'function') {
        try {
          const authHeader = Buffer.from(
            `${config.langfusePublicKey}:${config.langfuseSecretKey}`
          ).toString('base64');

          const response = await fetchFn(`${config.langfuseBaseUrl}/api/public/ingestion`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Basic ${authHeader}`,
            },
            body: JSON.stringify({
              batch: [
                {
                  id: crypto.randomUUID(),
                  timestamp: nowIso,
                  type: 'trace-create',
                  body: {
                    id: traceId,
                    name: sanitizedTrace.name,
                    userId: sanitizedTrace.userHash,
                    metadata: sanitizedTrace.metadata,
                    tags: ['financeflow', sanitizedTrace.status],
                  },
                },
                {
                  id: crypto.randomUUID(),
                  timestamp: nowIso,
                  type: 'generation-create',
                  body: {
                    traceId,
                    name: 'financeflow-langgraph-run',
                    model: 'gemini-3.5-flash-lite',
                    usage: {
                      input: promptTokens,
                      output: completionTokens,
                      total: promptTokens + completionTokens,
                    },
                    metadata: {
                      durationMs: sanitizedTrace.durationMs,
                      toolsCalled: sanitizedTrace.toolsCalled,
                      stepCount: sanitizedTrace.stepCount,
                    },
                  },
                },
              ],
            }),
          });

          if (response && response.ok) {
            sanitizedTrace.langfuseSynced = true;
          }
        } catch (err) {
          console.warn('[Observability] Langfuse ingestion skipped:', err.message);
        }
      }
    }

    return sanitizedTrace;
  }

  /**
   * Returns summary telemetry stats and recent traces (for diagnostics / monitoring).
   */
  getMetricsSummary() {
    const total = this.recentTraces.length;
    const errors = this.recentTraces.filter((t) => t.status === 'error').length;
    const avgDurationMs =
      total > 0
        ? Math.round(this.recentTraces.reduce((acc, t) => acc + t.durationMs, 0) / total)
        : 0;
    const totalTokens = this.recentTraces.reduce((acc, t) => acc + (t.tokenUsage?.totalTokens || 0), 0);

    return {
      totalTraces: total,
      errorCount: errors,
      avgDurationMs,
      totalTokens,
      langfuseConfigured: this.isLangfuseConfigured(),
      recentTraces: this.recentTraces.slice(0, 20),
    };
  }

  clearTraces() {
    this.recentTraces = [];
  }
}

module.exports = new ObservabilityService();
module.exports.redactSensitiveData = redactSensitiveData;
module.exports.anonymizeUserId = anonymizeUserId;
module.exports.estimateTokens = estimateTokens;
