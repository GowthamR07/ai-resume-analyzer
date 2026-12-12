/**
 * A real HTTP server that speaks the Gemini generateContent wire format, used ONLY by tests.
 * The application is pointed at it with GEMINI_BASE_URL, so the real @google/genai SDK, real retry
 * logic and real error classification run against genuine HTTP responses (status codes, JSON error
 * bodies, dropped sockets, slow responses). Error bodies follow Google's documented error format.
 * The canned "AI" text below exists in tests only; it is never used by the application.
 */
const http = require('http');

const GOOD = {
  overallImpression: 'TEST-FIXTURE summary of the candidate.',
  strengths: ['TEST-FIXTURE strength one', 'TEST-FIXTURE strength two'],
  weaknesses: ['TEST-FIXTURE weakness one'],
  suggestions: ['TEST-FIXTURE suggestion one', 'TEST-FIXTURE suggestion two'],
  recommendedRoles: ['TEST-FIXTURE Role A', 'TEST-FIXTURE Role B'],
  skillsToLearn: ['TEST-FIXTURE skill'],
  projectImprovements: ['TEST-FIXTURE project tip'],
};

const ok = (obj = GOOD) => ({ status: 200, body: { candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(obj) }] }, finishReason: 'STOP' }] } });
const okText = (text) => ({ status: 200, body: { candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }] } });
const error = (code, status, message, details) => ({ status: code, body: { error: { code, message, status, ...(details ? { details } : {}) } } });

const steps = {
  ok,
  okText,
  overloaded: () => error(503, 'UNAVAILABLE', 'This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.'),
  rateLimited: (retryDelay) => error(429, 'RESOURCE_EXHAUSTED', 'Resource has been exhausted (e.g. check quota).', retryDelay ? [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay }] : undefined),
  quotaPerDay: () => error(429, 'RESOURCE_EXHAUSTED', 'You exceeded your current quota, please check your plan and billing details.', [
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '0' }] },
  ]),
  invalidKey: () => error(400, 'INVALID_ARGUMENT', 'API key not valid. Please pass a valid API key.', [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }]),
  forbidden: () => error(403, 'PERMISSION_DENIED', 'The caller does not have permission'),
  notFound: () => error(404, 'NOT_FOUND', 'models/does-not-exist is not found for API version v1beta, or is not supported for generateContent.'),
  badRequest: () => error(400, 'INVALID_ARGUMENT', 'Request contains an invalid argument.'),
  destroy: () => ({ destroy: true }),
  slow: (ms, then = ok()) => ({ delayMs: ms, ...then }),
};

async function startFakeGemini() {
  const state = { script: [], requests: [], defaultStep: null };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      let json = null;
      try { json = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* ignore */ }
      const m = /\/models\/([^:/]+):generateContent/.exec(req.url);
      state.requests.push({ model: m && m[1], url: req.url, headers: req.headers, json, promptText: JSON.stringify(json) });
      const step = state.script.length ? state.script.shift() : (state.defaultStep || ok());
      const respond = () => {
        if (step.destroy) return req.socket.destroy();
        res.writeHead(step.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(step.body));
      };
      if (step.delayMs) setTimeout(respond, step.delayMs); else respond();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    state,
    /** Queue responses for the next requests, in order. After the queue is empty, defaultStep (or ok) is used. */
    script(...s) { state.script.push(...s); },
    setDefault(step) { state.defaultStep = step; },
    reset() { state.script.length = 0; state.requests.length = 0; state.defaultStep = null; },
    stop: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }),
  };
}

module.exports = { startFakeGemini, steps, GOOD };
