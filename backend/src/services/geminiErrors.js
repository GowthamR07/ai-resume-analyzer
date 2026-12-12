/**
 * Classifies a failure from the Gemini SDK / network into a stable code, a retry decision and a
 * message that is safe to show to the user. Messages never include the API key or resume content.
 *
 * Retry policy:
 *   retryable   -> 500/502/503/504, per-minute 429, timeouts, network resets, empty/malformed output
 *   permanent   -> invalid key (400/401/403), exhausted quota (429 per-day / limit 0), unknown model (404),
 *                  other 400s, safety blocks, anything unrecognised (we never loop on the unknown)
 */

const USER_MESSAGES = {
  AI_NOT_CONFIGURED: 'AI analysis is not configured on the server (GEMINI_API_KEY is missing).',
  AI_INVALID_KEY: 'The server’s Gemini API key was rejected. The administrator must set a valid GEMINI_API_KEY.',
  AI_QUOTA_EXHAUSTED: 'The Gemini API quota for this project is exhausted. Try again after the quota resets, or use a key with a higher quota.',
  AI_RATE_LIMITED: 'The Gemini API is rate limiting requests right now. Please retry in a minute.',
  AI_OVERLOADED: 'The Gemini model is overloaded right now (Google-side). Please retry in a moment.',
  AI_MODEL_NOT_FOUND: 'The configured Gemini model is not available to this API key. Check GEMINI_MODEL.',
  AI_TIMEOUT: 'The AI request timed out. Please retry.',
  AI_NETWORK: 'The server could not reach the Gemini API. Please retry.',
  AI_EMPTY_RESPONSE: 'The AI returned an empty response. Please retry.',
  AI_INVALID_RESPONSE: 'The AI returned a response that could not be used. Please retry.',
  AI_BLOCKED: 'The AI declined to analyse this content.',
  AI_BAD_REQUEST: 'The AI request was rejected as invalid.',
  AI_TOO_SHORT: 'The resume text is too short for AI analysis.',
  AI_UNKNOWN: 'AI analysis failed for an unexpected reason.',
};

const RETRYABLE = new Set([
  'AI_RATE_LIMITED', 'AI_OVERLOADED', 'AI_TIMEOUT', 'AI_NETWORK', 'AI_EMPTY_RESPONSE', 'AI_INVALID_RESPONSE',
]);

function messageFor(code) {
  return USER_MESSAGES[code] || USER_MESSAGES.AI_UNKNOWN;
}

/** Google error bodies are JSON: {"error":{"code","message","status","details":[...]}}. The SDK puts that in err.message. */
function parseBody(err) {
  const candidates = [err && err.message, err && err.error && JSON.stringify(err.error)];
  for (const c of candidates) {
    if (typeof c !== 'string') continue;
    const start = c.indexOf('{');
    if (start === -1) continue;
    try {
      const parsed = JSON.parse(c.slice(start));
      if (parsed && parsed.error) return parsed.error;
      if (parsed && (parsed.code || parsed.status)) return parsed;
    } catch { /* not JSON */ }
  }
  return null;
}

function retryDelayMs(body) {
  const details = (body && body.details) || [];
  for (const d of details) {
    if (d && typeof d.retryDelay === 'string') {
      const m = /^(\d+(?:\.\d+)?)s$/.exec(d.retryDelay);
      if (m) return Math.round(parseFloat(m[1]) * 1000);
    }
  }
  return null;
}

function isDailyOrZeroQuota(body, rawText) {
  const text = `${rawText} ${JSON.stringify((body && body.details) || [])}`;
  return /PerDay|per day|limit:\s*0\b|billing/i.test(text);
}

const NETWORK_CODES = new Set(['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'EPIPE', 'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT']);

function classifyError(err) {
  if (err && err.aiCode) return { code: err.aiCode, retryable: RETRYABLE.has(err.aiCode), status: null, retryAfterMs: null };

  const name = err && err.name;
  const cause = err && err.cause;
  if (name === 'AbortError' || (cause && cause.name === 'AbortError')) {
    return { code: 'AI_TIMEOUT', retryable: true, status: null, retryAfterMs: null };
  }

  const status = Number(err && (err.status || err.code && Number.isInteger(err.code) && err.code)) || null;
  const body = parseBody(err);
  const bodyStatus = body && body.status;
  const raw = String((err && err.message) || '');
  const effective = status || (body && Number(body.code)) || null;
  const retryAfterMs = retryDelayMs(body);

  if (effective === 400 && (/API_KEY_INVALID|API key not valid|API key expired/i.test(raw) || JSON.stringify((body && body.details) || []).includes('API_KEY_INVALID'))) {
    return { code: 'AI_INVALID_KEY', retryable: false, status: effective, retryAfterMs: null };
  }
  if (effective === 401 || effective === 403 || bodyStatus === 'UNAUTHENTICATED' || bodyStatus === 'PERMISSION_DENIED') {
    return { code: 'AI_INVALID_KEY', retryable: false, status: effective, retryAfterMs: null };
  }
  if (effective === 429 || bodyStatus === 'RESOURCE_EXHAUSTED') {
    if (isDailyOrZeroQuota(body, raw)) return { code: 'AI_QUOTA_EXHAUSTED', retryable: false, status: 429, retryAfterMs: null };
    return { code: 'AI_RATE_LIMITED', retryable: true, status: 429, retryAfterMs };
  }
  if (effective === 404 || bodyStatus === 'NOT_FOUND') {
    return { code: 'AI_MODEL_NOT_FOUND', retryable: false, status: 404, retryAfterMs: null };
  }
  if (effective === 500 || effective === 502 || effective === 503 || effective === 504 || ['UNAVAILABLE', 'INTERNAL', 'DEADLINE_EXCEEDED'].includes(bodyStatus)) {
    return { code: 'AI_OVERLOADED', retryable: true, status: effective, retryAfterMs };
  }
  if (effective === 400) {
    return { code: 'AI_BAD_REQUEST', retryable: false, status: 400, retryAfterMs: null };
  }
  const netCode = (err && err.code) || (cause && cause.code);
  if (NETWORK_CODES.has(netCode) || /fetch failed|network|socket hang up|ECONNRESET/i.test(raw)) {
    return { code: 'AI_NETWORK', retryable: true, status: null, retryAfterMs: null };
  }
  return { code: 'AI_UNKNOWN', retryable: false, status: effective, retryAfterMs: null };
}

/** Removes anything key-shaped before text reaches a log line. */
function redact(text) {
  return String(text || '').replace(/AIza[0-9A-Za-z_\-]{20,}/g, '[redacted-key]').replace(/key=[^&\s]+/gi, 'key=[redacted]').slice(0, 200);
}

class AiError extends Error {
  constructor(code, detail) {
    super(detail || messageFor(code));
    this.aiCode = code;
  }
}

module.exports = { classifyError, messageFor, redact, AiError, RETRYABLE };
