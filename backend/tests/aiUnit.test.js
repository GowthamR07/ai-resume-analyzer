/** Pure unit tests (no DB, no network): error classification and result validation. */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { classifyError, redact, AiError } = require('../src/services/geminiErrors');
const { validateAiResult } = require('../src/services/geminiService');

const apiErr = (status, bodyError) => Object.assign(new Error(JSON.stringify({ error: bodyError })), { name: 'ApiError', status });

describe('classifyError', () => {
  test('503 UNAVAILABLE is retryable overload', () => {
    const c = classifyError(apiErr(503, { code: 503, status: 'UNAVAILABLE', message: 'high demand' }));
    assert.deepEqual([c.code, c.retryable], ['AI_OVERLOADED', true]);
  });
  test('500/502/504 are retryable', () => {
    for (const s of [500, 502, 504]) assert.equal(classifyError(apiErr(s, { code: s, message: 'x' })).retryable, true);
  });
  test('plain 429 is a retryable rate limit and parses retryDelay', () => {
    const c = classifyError(apiErr(429, { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'x', details: [{ retryDelay: '12s' }] }));
    assert.deepEqual([c.code, c.retryable, c.retryAfterMs], ['AI_RATE_LIMITED', true, 12000]);
  });
  test('429 with a per-day quota is permanent', () => {
    const c = classifyError(apiErr(429, { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'x', details: [{ violations: [{ quotaId: 'RequestsPerDayPerProject' }] }] }));
    assert.deepEqual([c.code, c.retryable], ['AI_QUOTA_EXHAUSTED', false]);
  });
  test('invalid key (400 API_KEY_INVALID, 401, 403) is permanent', () => {
    assert.equal(classifyError(apiErr(400, { code: 400, message: 'API key not valid. Please pass a valid API key.' })).code, 'AI_INVALID_KEY');
    assert.equal(classifyError(apiErr(401, { code: 401, message: 'x' })).code, 'AI_INVALID_KEY');
    assert.equal(classifyError(apiErr(403, { code: 403, status: 'PERMISSION_DENIED', message: 'x' })).retryable, false);
  });
  test('404 is model-not-found, other 400 is bad request, both permanent', () => {
    assert.equal(classifyError(apiErr(404, { code: 404, message: 'x' })).code, 'AI_MODEL_NOT_FOUND');
    const c = classifyError(apiErr(400, { code: 400, message: 'bad' }));
    assert.deepEqual([c.code, c.retryable], ['AI_BAD_REQUEST', false]);
  });
  test('abort and socket errors are retryable; unknown errors are NOT retried', () => {
    assert.equal(classifyError(Object.assign(new Error('x'), { name: 'AbortError' })).code, 'AI_TIMEOUT');
    assert.equal(classifyError(Object.assign(new Error('fetch failed'), { cause: { code: 'ECONNRESET' } })).code, 'AI_NETWORK');
    const u = classifyError(new Error('something weird'));
    assert.deepEqual([u.code, u.retryable], ['AI_UNKNOWN', false]);
  });
  test('AiError codes pass through', () => {
    assert.equal(classifyError(new AiError('AI_EMPTY_RESPONSE')).retryable, true);
    assert.equal(classifyError(new AiError('AI_BLOCKED')).retryable, false);
  });
});

describe('redact', () => {
  test('removes API-key-shaped strings', () => {
    const out = redact('boom https://x/y?key=AIzaSyA1234567890abcdefghijklmnop&a=1 AIzaSyA1234567890abcdefghijklmnop');
    assert.doesNotMatch(out, /AIza/);
  });
});

describe('validateAiResult', () => {
  const good = { overallImpression: 's', strengths: ['a'], weaknesses: ['b'], suggestions: ['c'], recommendedRoles: ['d'], skillsToLearn: [], projectImprovements: [] };
  test('accepts a complete answer and trims/cleans lists', () => {
    const v = validateAiResult({ ...good, strengths: ['  a  ', 5, '', null] });
    assert.deepEqual(v.strengths, ['a']);
  });
  test('rejects empty/partial/non-object answers instead of calling them success', () => {
    for (const bad of [null, [], 'x', {}, { ...good, overallImpression: '' }, { ...good, strengths: [] }, { ...good, recommendedRoles: [] }, { ...good, suggestions: 'x'.repeat(0) }]) {
      assert.equal(validateAiResult(bad), null);
    }
  });
});
