/**
 * Gemini configuration. Everything is read from the environment on each call
 * (never hardcoded, never cached across env changes) so tests and operators can
 * change it without code edits. The API key is only ever read from GEMINI_API_KEY.
 */
const { GoogleGenAI } = require('@google/genai');

// Documented default. Google lists gemini-3.8-flash as a recommended model for new projects and
// says access to the Gemini 2.5 models is limited to accounts that used them before
// (https://ai.google.dev/gemini-api/docs/deprecations). Override with GEMINI_MODEL.
const DEFAULT_MODEL = 'gemini-3.8-flash';
const DEFAULT_FALLBACK_MODELS = 'gemini-3.5-flash-lite';

function intEnv(name, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const n = parseInt(process.env[name], 10);
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

function listEnv(name, fallback) {
  const raw = process.env[name] === undefined ? fallback : process.env[name];
  return String(raw).split(',').map((s) => s.trim()).filter(Boolean);
}

function getGeminiConfig() {
  const model = (process.env.GEMINI_MODEL || '').trim() || DEFAULT_MODEL;
  return {
    apiKey: (process.env.GEMINI_API_KEY || '').trim(),
    // Optional override of the API endpoint (corporate proxy, or a local fake server in tests).
    baseUrl: (process.env.GEMINI_BASE_URL || '').trim() || null,
    model,
    // Tried in order only after the primary model has failed with a retryable error or is not found.
    // Set GEMINI_FALLBACK_MODELS= (empty) to disable. The model that actually answered is stored per analysis.
    fallbackModels: listEnv('GEMINI_FALLBACK_MODELS', DEFAULT_FALLBACK_MODELS).filter((m) => m !== model),
    timeoutMs: intEnv('GEMINI_TIMEOUT_MS', 20000, { min: 100 }),         // per attempt
    maxAttempts: intEnv('GEMINI_MAX_ATTEMPTS', 3, { min: 1, max: 6 }),   // per model
    retryBaseMs: intEnv('GEMINI_RETRY_BASE_MS', 1000, { min: 1 }),
    retryMaxMs: intEnv('GEMINI_RETRY_MAX_MS', 8000, { min: 1 }),
    totalBudgetMs: intEnv('GEMINI_TOTAL_BUDGET_MS', 60000, { min: 100 }), // whole call incl. retries/fallbacks
    promptCharLimit: intEnv('GEMINI_PROMPT_CHAR_LIMIT', 12000, { min: 500 }),
  };
}

let cached = { key: null, client: null };
function getClient(cfg) {
  const key = `${cfg.apiKey}|${cfg.baseUrl || ''}`;
  if (cached.key !== key) {
    const options = { apiKey: cfg.apiKey };
    if (cfg.baseUrl) options.httpOptions = { baseUrl: cfg.baseUrl };
    cached = { key, client: new GoogleGenAI(options) };
  }
  return cached.client;
}

module.exports = { getGeminiConfig, getClient, DEFAULT_MODEL };
