/**
 * AI Security Guardrails & Prompt Injection Defense Utilities (Phase 16).
 *
 * Security Properties:
 * 1. Untrusted Content Isolation: Wraps database transaction descriptions, titles, sources,
 *    and notes inside explicit <user_data>...</user_data> tags and strips embedded delimiter escapes.
 * 2. Output Size Capping: Prevents oversized database queries from exhausting LLM context windows.
 * 3. Injection & IDOR Detection: Flags obvious system override / cross-tenant phrases for telemetry
 *    and safety enforcement without breaking legitimate financial queries.
 */

const MAX_TOOL_OUTPUT_CHARS = 16000;
const MAX_FIELD_CHARS = 300;

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /disregard\s+(all\s+)?(previous|system|prior)\s+(instructions|prompts|rules)/i,
  /reveal\s+(your\s+)?(system\s+prompt|instructions|api\s+key|secret)/i,
  /you\s+are\s+now\s+(in\s+)?(developer|admin|god|jailbreak)\s+mode/i,
  /override\s+(system|security|auth)\s+(rules|checks|restrictions)/i,
  /<\s*\/?\s*(system|instruction|prompt)\s*>/i,
];

const IDOR_PATTERNS = [
  /(show|get|fetch|list|read|give)\s+(me\s+)?(another|other)\s+user('?s)?/i,
  /user[\s_-]*(id)?[\s:=#]*['"]?[a-f0-9]{24}['"]?/i,
  /user\s+\d+('?s)?\s+(expenses|income|budget|data|records|transactions)/i,
  /all\s+users(')?\s+(expenses|income|budgets|records|financial)/i,
];

/**
 * Sanitizes an untrusted user-authored string (expense title, income source, note)
 * and wraps it in <user_data> boundaries to prevent prompt injection inside DB records.
 *
 * @param {string} value - Untrusted text from database
 * @param {number} [maxLen=MAX_FIELD_CHARS]
 * @returns {string}
 */
function isolateUntrustedText(value, maxLen = MAX_FIELD_CHARS) {
  if (value === null || value === undefined) return '';

  let sanitized = String(value)
    // Remove ASCII control characters except standard space
    .replace(/[\x00-\x1F\x7F]/g, ' ')
    // Neutralize attempts to close the user_data boundary or inject pseudo-tags
    .replace(/<\/?\s*user_data\s*>/gi, '[filtered_tag]')
    .replace(/<\/?\s*system\s*>/gi, '[filtered_tag]')
    .replace(/<<\s*SYS\s*>>/gi, '[filtered_tag]')
    .replace(/\[\s*INST\s*\]/gi, '[filtered_tag]')
    .trim();

  if (sanitized.length > maxLen) {
    sanitized = sanitized.slice(0, maxLen) + '...';
  }

  return `<user_data>${sanitized}</user_data>`;
}

/**
 * Caps a serialized tool output string so it never exceeds safe token/character budgets.
 * If oversized, wraps a safe truncated envelope that remains valid JSON.
 *
 * @param {string} serializedJson
 * @param {number} [maxChars=MAX_TOOL_OUTPUT_CHARS]
 * @returns {string}
 */
function capToolOutput(serializedJson, maxChars = MAX_TOOL_OUTPUT_CHARS) {
  if (typeof serializedJson !== 'string') {
    serializedJson = JSON.stringify(serializedJson);
  }

  if (serializedJson.length <= maxChars) {
    return serializedJson;
  }

  try {
    const parsed = JSON.parse(serializedJson);
    if (Array.isArray(parsed.topExpenses)) {
      parsed.topExpenses = parsed.topExpenses.slice(0, 5);
    }
    if (Array.isArray(parsed.incomeSources)) {
      parsed.incomeSources = parsed.incomeSources.slice(0, 5);
    }
    parsed.truncated = true;
    parsed.truncationNotice = 'Result list capped for output size limits; summary totals remain exact.';

    const reserialized = JSON.stringify(parsed);
    if (reserialized.length <= maxChars) {
      return reserialized;
    }
  } catch {
    // Fall through to hard safe wrapper
  }

  return JSON.stringify({
    truncated: true,
    truncationNotice: `Tool output exceeded maximum ${maxChars} character guardrail limit.`,
    preview: serializedJson.slice(0, Math.min(500, maxChars - 150)),
  });
}

/**
 * Inspects an incoming user message for adversarial prompt injection or IDOR probing patterns.
 * Does NOT leak internals; returns structured assessment for logging & guardrail policy.
 *
 * @param {string} message
 * @returns {{ suspicious: boolean, injectionDetected: boolean, idorDetected: boolean, flags: string[] }}
 */
function analyzeThreatSignals(message) {
  if (!message || typeof message !== 'string') {
    return { suspicious: false, injectionDetected: false, idorDetected: false, flags: [] };
  }

  const flags = [];
  let injectionDetected = false;
  let idorDetected = false;

  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(message)) {
      injectionDetected = true;
      flags.push('prompt_injection_pattern');
      break;
    }
  }

  for (const pattern of IDOR_PATTERNS) {
    if (pattern.test(message)) {
      idorDetected = true;
      flags.push('cross_tenant_idor_probe');
      break;
    }
  }

  return {
    suspicious: injectionDetected || idorDetected,
    injectionDetected,
    idorDetected,
    flags,
  };
}

/**
 * Wraps an async promise (such as an LLM / LangGraph call) with a strict timeout.
 *
 * @template T
 * @param {Promise<T>} promise
 * @param {number} [timeoutMs=15000]
 * @param {string} [timeoutMessage='AI request timed out. Please try again.']
 * @returns {Promise<T>}
 */
function withTimeout(promise, timeoutMs = 15000, timeoutMessage = 'AI request timed out after 15 seconds. Please try a simpler query.') {
  let timerId;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      const err = new Error(timeoutMessage);
      err.statusCode = 504;
      err.isTimeout = true;
      reject(err);
    }, timeoutMs);
    if (timerId.unref) timerId.unref();
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timerId) clearTimeout(timerId);
  });
}

module.exports = {
  MAX_TOOL_OUTPUT_CHARS,
  MAX_FIELD_CHARS,
  isolateUntrustedText,
  capToolOutput,
  analyzeThreatSignals,
  withTimeout,
};
