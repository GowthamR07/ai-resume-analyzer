/**
 * AI reliability tests: real Express app + real PostgreSQL + real @google/genai SDK talking HTTP to a
 * local fake Gemini server (tests/helpers/fakeGemini.js). Nothing is mocked inside the application.
 * Run: npm run test:db
 */
const { test, before, after, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { startServer, client, resumeForm, query } = require('./helpers/testEnv');
const { startFakeGemini, steps, GOOD } = require('./helpers/fakeGemini');
const { extractTextFromPdf } = require('../src/services/pdfService');

const SECRET_KEY = 'AIzaSyTESTKEYNOTREAL1234567890abcdef';
const PRIMARY = 'primary-model';
const FALLBACK = 'fallback-model';
const JD = 'Backend Developer. Required: Node.js, PostgreSQL, Docker experience.';

let srv; let api; let fake; let token; let userId;
const runId = Date.now();

function configureGemini(overrides = {}) {
  Object.assign(process.env, {
    GEMINI_API_KEY: SECRET_KEY,
    GEMINI_BASE_URL: fake.baseUrl,
    GEMINI_MODEL: PRIMARY,
    GEMINI_FALLBACK_MODELS: '',
    GEMINI_MAX_ATTEMPTS: '3',
    GEMINI_RETRY_BASE_MS: '10',
    GEMINI_RETRY_MAX_MS: '40',
    GEMINI_TIMEOUT_MS: '2000',
    GEMINI_TOTAL_BUDGET_MS: '10000',
    ...overrides,
  });
}

before(async () => {
  srv = await startServer();
  api = client(srv.base);
  fake = await startFakeGemini();
  const r = await api.post('/api/auth/register', { json: { email: `ai.${runId}@example.com`, name: 'AI Tester', password: 'correct-horse-9' } });
  token = r.body.token; userId = r.body.user.id;
});
after(async () => {
  await fake.stop();
  await srv.stop();
});
beforeEach(() => { fake.reset(); configureGemini(); });

const upload = (fields = {}) => api.post('/api/resume/analyze', { token, form: resumeForm('resume_v1.pdf', { jobDescription: JD, ...fields }) });
const counts = async () => ({
  analyses: Number((await query('SELECT count(*) FROM analyses WHERE user_id=$1', [userId])).rows[0].count),
  versions: Number((await query('SELECT count(*) FROM resume_versions WHERE user_id=$1', [userId])).rows[0].count),
});
const row = async (id) => (await query('SELECT * FROM analyses WHERE id=$1', [id])).rows[0];

describe('1. successful Gemini response', () => {
  test('returns validated AI fields, passes resume text + JD to the model, persists to PostgreSQL', async () => {
    fake.script(steps.ok());
    const r = await upload();
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.aiError, null);
    assert.equal(r.body.aiModel, PRIMARY);
    for (const f of ['strengths', 'weaknesses', 'suggestions', 'recommendedRoles', 'skillsToLearn', 'projectImprovements']) {
      assert.ok(r.body.ai[f].length > 0, f);
    }
    assert.equal(r.body.ai.overallImpression, GOOD.overallImpression);

    // the model really received the extracted resume text and the job description
    assert.equal(fake.state.requests.length, 1);
    const sent = fake.state.requests[0];
    assert.equal(sent.model, PRIMARY);
    assert.equal(sent.headers['x-goog-api-key'], SECRET_KEY); // key travels only in the header
    const { text } = await extractTextFromPdf(path.join(__dirname, 'fixtures', 'resume_v1.pdf'));
    const probe = text.split(/\s+/).filter((w) => w.length > 5).slice(0, 3);
    for (const w of probe) assert.ok(sent.promptText.includes(w), `resume word "${w}" missing from prompt`);
    assert.ok(sent.promptText.includes('Backend Developer'), 'JD missing from prompt');

    // persisted, and readable through the authorised history API
    const db = await row(r.body.analysisId);
    assert.deepEqual(db.ai_result.strengths, GOOD.strengths);
    assert.equal(db.ai_error, null);
    assert.equal(db.ai_model, PRIMARY);
    assert.equal(db.ai_attempts, 1);
    const g = await api.get(`/api/analyses/${r.body.analysisId}`, { token });
    assert.equal(g.body.analysis.ai_result.overallImpression, GOOD.overallImpression);
  });

  test('markdown-fenced JSON from the model is still accepted', async () => {
    fake.script(steps.okText('```json\n' + JSON.stringify(GOOD) + '\n```'));
    const r = await upload();
    assert.ok(r.body.ai, JSON.stringify(r.body));
  });
});

describe('2. temporary 503', () => {
  test('503, 503, then success: retried with backoff and succeeds on attempt 3', async () => {
    fake.script(steps.overloaded(), steps.overloaded(), steps.ok());
    const t0 = Date.now();
    const r = await upload();
    assert.ok(r.body.ai);
    assert.equal(fake.state.requests.length, 3);
    assert.ok(Date.now() - t0 >= 10, 'expected some backoff delay');
    assert.equal((await row(r.body.analysisId)).ai_attempts, 3);
  });

  test('persistent 503 stops after exactly GEMINI_MAX_ATTEMPTS and stores an honest failure', async () => {
    fake.setDefault(steps.overloaded());
    const before = await counts();
    const r = await upload();
    assert.equal(r.status, 201); // the analysis is created; only its AI part failed
    assert.equal(r.body.ai, null);
    assert.equal(r.body.aiErrorCode, 'AI_OVERLOADED');
    assert.match(r.body.aiError, /overloaded/i);
    assert.equal(fake.state.requests.length, 3, 'must not retry forever');
    assert.ok(r.body.ats.totalScore >= 0, 'the real ATS result is still delivered');
    const after = await counts();
    assert.equal(after.analyses, before.analyses + 1);
  });
});

describe('3. 429 rate limit', () => {
  test('plain 429 is retried and then succeeds', async () => {
    fake.script(steps.rateLimited(), steps.ok());
    const r = await upload();
    assert.ok(r.body.ai);
    assert.equal(fake.state.requests.length, 2);
  });
  test('429 asking for a longer wait than GEMINI_RETRY_MAX_MS is not retried', async () => {
    fake.setDefault(steps.rateLimited('30s'));
    const r = await upload();
    assert.equal(r.body.aiErrorCode, 'AI_RATE_LIMITED');
    assert.equal(fake.state.requests.length, 1);
  });
});

describe('4. invalid API key', () => {
  test('400 API_KEY_INVALID fails fast (1 request), clear message, no key leaked in the response', async () => {
    fake.setDefault(steps.invalidKey());
    const r = await upload();
    assert.equal(r.body.aiErrorCode, 'AI_INVALID_KEY');
    assert.equal(fake.state.requests.length, 1);
    assert.match(r.body.aiError, /GEMINI_API_KEY/);
    assert.ok(!JSON.stringify(r.body).includes(SECRET_KEY));
  });
  test('403 PERMISSION_DENIED is also permanent', async () => {
    fake.setDefault(steps.forbidden());
    const r = await upload();
    assert.equal(r.body.aiErrorCode, 'AI_INVALID_KEY');
    assert.equal(fake.state.requests.length, 1);
  });
  test('missing key: no network call at all', async () => {
    configureGemini({ GEMINI_API_KEY: '' });
    const r = await upload();
    assert.equal(r.body.aiErrorCode, 'AI_NOT_CONFIGURED');
    assert.equal(fake.state.requests.length, 0);
  });
});

describe('5. quota exhaustion', () => {
  test('429 with a per-day quota is permanent: 1 request, clear message', async () => {
    fake.setDefault(steps.quotaPerDay());
    const r = await upload();
    assert.equal(r.body.aiErrorCode, 'AI_QUOTA_EXHAUSTED');
    assert.match(r.body.aiError, /quota/i);
    assert.equal(fake.state.requests.length, 1);
  });
});

describe('6. empty AI response', () => {
  test('empty text on every attempt: retried, then reported as a failure (never as success)', async () => {
    fake.setDefault(steps.okText(''));
    const r = await upload();
    assert.equal(r.body.ai, null);
    assert.equal(r.body.aiErrorCode, 'AI_EMPTY_RESPONSE');
    assert.equal(fake.state.requests.length, 3);
  });
  test('valid JSON that contains no analysis ({}) is rejected, not shown as an empty success', async () => {
    fake.setDefault(steps.okText('{}'));
    const r = await upload();
    assert.equal(r.body.ai, null);
    assert.equal(r.body.aiErrorCode, 'AI_INVALID_RESPONSE');
  });
  test('empty first, good second: recovers', async () => {
    fake.script(steps.okText('   '), steps.ok());
    assert.ok((await upload()).body.ai);
  });
});

describe('7. malformed AI response', () => {
  test('non-JSON text is retried then reported as AI_INVALID_RESPONSE', async () => {
    fake.setDefault(steps.okText('Sorry, here is some prose { not json'));
    const r = await upload();
    assert.equal(r.body.ai, null);
    assert.equal(r.body.aiErrorCode, 'AI_INVALID_RESPONSE');
    assert.equal(fake.state.requests.length, 3);
  });
  test('malformed then good: recovers', async () => {
    fake.script(steps.okText('{"overallImpression": '), steps.ok());
    assert.ok((await upload()).body.ai);
  });
});

describe('network and timeout failures', () => {
  test('dropped connection is retried', async () => {
    fake.script(steps.destroy(), steps.ok());
    const r = await upload();
    assert.ok(r.body.ai);
    assert.equal(fake.state.requests.length, 2);
  });
  test('slow responses hit the per-attempt timeout and stop after max attempts', async () => {
    configureGemini({ GEMINI_TIMEOUT_MS: '150', GEMINI_MAX_ATTEMPTS: '2' });
    fake.setDefault(steps.slow(1000));
    const r = await upload();
    assert.equal(r.body.aiErrorCode, 'AI_TIMEOUT');
    assert.equal(fake.state.requests.length, 2);
  });
  test('the overall time budget caps total waiting', async () => {
    configureGemini({ GEMINI_TIMEOUT_MS: '5000', GEMINI_TOTAL_BUDGET_MS: '300', GEMINI_MAX_ATTEMPTS: '6' });
    fake.setDefault(steps.slow(2000));
    const t0 = Date.now();
    const r = await upload();
    assert.equal(r.body.ai, null);
    assert.ok(Date.now() - t0 < 1500, `took ${Date.now() - t0}ms`);
  });
});

describe('model configuration and fallback', () => {
  test('GEMINI_MODEL is what is actually requested', async () => {
    configureGemini({ GEMINI_MODEL: 'my-custom-model' });
    fake.script(steps.ok());
    const r = await upload();
    assert.equal(fake.state.requests[0].model, 'my-custom-model');
    assert.equal(r.body.aiModel, 'my-custom-model');
  });
  test('fallback model is used only after the primary exhausts retries, and the answering model is recorded', async () => {
    configureGemini({ GEMINI_FALLBACK_MODELS: FALLBACK });
    fake.script(steps.overloaded(), steps.overloaded(), steps.overloaded(), steps.ok());
    const r = await upload();
    assert.deepEqual(fake.state.requests.map((q) => q.model), [PRIMARY, PRIMARY, PRIMARY, FALLBACK]);
    assert.equal(r.body.aiModel, FALLBACK);
    assert.equal((await row(r.body.analysisId)).ai_model, FALLBACK);
  });
  test('unknown primary model (404) goes straight to the fallback', async () => {
    configureGemini({ GEMINI_FALLBACK_MODELS: FALLBACK });
    fake.script(steps.notFound(), steps.ok());
    const r = await upload();
    assert.deepEqual(fake.state.requests.map((q) => q.model), [PRIMARY, FALLBACK]);
    assert.ok(r.body.ai);
  });
  test('an invalid key never triggers fallback models', async () => {
    configureGemini({ GEMINI_FALLBACK_MODELS: FALLBACK });
    fake.setDefault(steps.invalidKey());
    await upload();
    assert.equal(fake.state.requests.length, 1);
  });
});

describe('8/9. database state after success and failure', () => {
  test('failed AI: exactly one analysis row, honest failure columns, no fabricated AI content', async () => {
    fake.setDefault(steps.overloaded());
    const before = await counts();
    const r = await upload({ resumeTitle: 'Failure case' });
    const db = await row(r.body.analysisId);
    assert.equal(db.ai_result, null);
    assert.equal(db.ai_error_code, 'AI_OVERLOADED');
    assert.ok(db.ai_error);
    assert.equal(db.ai_attempts, 3);
    assert.ok(db.ats_result.totalScore >= 0);
    const after = await counts();
    assert.equal(after.analyses, before.analyses + 1);
    assert.equal(after.versions, before.versions + 1);
    const audit = (await query("SELECT metadata FROM audit_events WHERE entity_id=$1 AND event_type='analysis_created'", [r.body.analysisId])).rows[0].metadata;
    assert.equal(audit.aiAvailable, false);
    assert.equal(audit.aiErrorCode, 'AI_OVERLOADED');
  });

  test('database refuses a row that has both an AI result and an AI error', async () => {
    fake.script(steps.ok());
    const r = await upload();
    await assert.rejects(query("UPDATE analyses SET ai_error = 'x' WHERE id = $1", [r.body.analysisId]), /analyses_ai_result_xor_error/);
  });

  test('failed AI is visible in history (has_ai=false) and the analysis is user-scoped', async () => {
    fake.setDefault(steps.overloaded());
    const r = await upload();
    const list = await api.get('/api/analyses?limit=50', { token });
    const item = list.body.analyses.find((a) => a.id === r.body.analysisId);
    assert.equal(item.has_ai, false);
  });
});

describe('10. retry functionality', () => {
  async function failedAnalysis() {
    fake.setDefault(steps.overloaded());
    const r = await upload({ resumeTitle: `Retry ${Math.random()}` });
    fake.reset();
    return r.body;
  }

  test('retry fills the SAME analysis row: no new analysis/version rows, ATS score unchanged', async () => {
    const failed = await failedAnalysis();
    const before = await counts();
    const scoreBefore = (await row(failed.analysisId)).total_score;
    fake.script(steps.ok());
    const r = await api.post(`/api/analyses/${failed.analysisId}/retry-ai`, { token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.analysisId, failed.analysisId);
    assert.equal(r.body.retried, true);
    assert.ok(r.body.ai);
    assert.equal(r.body.aiError, null);
    assert.deepEqual(await counts(), before);
    const db = await row(failed.analysisId);
    assert.equal(db.total_score, scoreBefore);
    assert.equal(db.ai_error, null);
    assert.equal(db.ai_error_code, null);
    assert.deepEqual(db.ai_result.strengths, GOOD.strengths);
    // it re-sent the stored resume text and the stored JD snapshot
    assert.ok(fake.state.requests[0].promptText.includes('Backend Developer'));
    const ev = (await query("SELECT metadata FROM audit_events WHERE entity_id=$1 AND event_type='ai_retry'", [failed.analysisId])).rows;
    assert.equal(ev.length, 1);
    assert.equal(ev[0].metadata.success, true);
  });

  test('retrying an analysis that already has AI does not call Gemini and changes nothing', async () => {
    const failed = await failedAnalysis();
    fake.script(steps.ok());
    await api.post(`/api/analyses/${failed.analysisId}/retry-ai`, { token });
    const calls = fake.state.requests.length;
    const again = await api.post(`/api/analyses/${failed.analysisId}/retry-ai`, { token });
    assert.equal(again.status, 200);
    assert.equal(again.body.retried, false);
    assert.ok(again.body.ai);
    assert.equal(fake.state.requests.length, calls);
  });

  test('a retry that fails again keeps the failure honest and creates nothing', async () => {
    const failed = await failedAnalysis();
    const before = await counts();
    fake.setDefault(steps.invalidKey());
    const r = await api.post(`/api/analyses/${failed.analysisId}/retry-ai`, { token });
    assert.equal(r.status, 200);
    assert.equal(r.body.ai, null);
    assert.equal(r.body.aiErrorCode, 'AI_INVALID_KEY');
    assert.deepEqual(await counts(), before);
    // and a later retry (after the key is fixed) can still succeed
    fake.reset(); fake.script(steps.ok());
    const ok = await api.post(`/api/analyses/${failed.analysisId}/retry-ai`, { token });
    assert.ok(ok.body.ai);
  });

  test('two simultaneous retries call Gemini once and both get the result', async () => {
    const failed = await failedAnalysis();
    fake.script(steps.slow(200, steps.ok()));
    const [a, b] = await Promise.all([
      api.post(`/api/analyses/${failed.analysisId}/retry-ai`, { token }),
      api.post(`/api/analyses/${failed.analysisId}/retry-ai`, { token }),
    ]);
    assert.ok(a.body.ai && b.body.ai);
    assert.equal(fake.state.requests.length, 1);
  });

  test('authorization: another user gets 404, unauthenticated gets 401, bad id gets 4xx', async () => {
    const failed = await failedAnalysis();
    const other = await api.post('/api/auth/register', { json: { email: `other.${runId}@example.com`, name: 'Other', password: 'correct-horse-9' } });
    const calls = fake.state.requests.length;
    const x = await api.post(`/api/analyses/${failed.analysisId}/retry-ai`, { token: other.body.token });
    assert.equal(x.status, 404);
    assert.equal(fake.state.requests.length, calls, 'must not spend Gemini quota for someone else’s analysis');
    assert.equal((await api.post(`/api/analyses/${failed.analysisId}/retry-ai`)).status, 401);
    assert.ok([400, 404].includes((await api.post('/api/analyses/not-a-uuid/retry-ai', { token })).status));
  });

  test('deleting the analysis while the AI call is running yields 404 and no orphan', async () => {
    const failed = await failedAnalysis();
    fake.script(steps.slow(250, steps.ok()));
    const pending = api.post(`/api/analyses/${failed.analysisId}/retry-ai`, { token });
    await new Promise((r) => setTimeout(r, 60));
    await api.del(`/api/analyses/${failed.analysisId}`, { token });
    const r = await pending;
    assert.equal(r.status, 404);
    assert.equal(await row(failed.analysisId), undefined);
  });
});

describe('idempotent AI update (cross-process safety)', () => {
  test('updateAi never overwrites an existing result, and is scoped to the owner', async () => {
    const analysisRepo = require('../src/repositories/analysisRepo');
    const { query: q } = require('../src/config/db');
    fake.setDefault(steps.overloaded());
    const failed = (await upload()).body;
    const first = { aiResult: GOOD, aiError: null, aiErrorCode: null, aiModel: 'm1', aiAttempts: 1 };
    assert.ok(await analysisRepo.updateAi({ query: q }, userId, failed.analysisId, first));
    const second = { ...first, aiResult: { ...GOOD, overallImpression: 'OVERWRITE' }, aiModel: 'm2' };
    assert.equal(await analysisRepo.updateAi({ query: q }, userId, failed.analysisId, second), null);
    const db = await row(failed.analysisId);
    assert.equal(db.ai_result.overallImpression, GOOD.overallImpression);
    assert.equal(db.ai_model, 'm1');
    // a different user id cannot update it either
    const other = (await query("SELECT id FROM users WHERE id <> $1 LIMIT 1", [userId])).rows[0];
    if (other) assert.equal(await analysisRepo.updateAi({ query: q }, other.id, failed.analysisId, second), null);
  });
});

describe('logging hygiene', () => {
  test('logs never contain the API key or resume text', async () => {
    const captured = [];
    const orig = { log: console.log, info: console.info, warn: console.warn, error: console.error };
    for (const k of Object.keys(orig)) console[k] = (...a) => captured.push(a.join(' '));
    let text;
    try {
      ({ text } = await extractTextFromPdf(path.join(__dirname, 'fixtures', 'resume_v1.pdf')));
      fake.setDefault(steps.overloaded());
      await upload();
      fake.reset(); fake.setDefault(steps.invalidKey());
      await upload();
    } finally {
      Object.assign(console, orig);
    }
    const all = captured.join('\n');
    assert.ok(all.includes('[gemini]'), 'expected gemini log lines');
    assert.ok(!all.includes(SECRET_KEY), 'API key leaked into logs');
    for (const w of text.split(/\s+/).filter((x) => x.length > 7).slice(0, 5)) assert.ok(!all.includes(w), `resume text "${w}" leaked into logs`);
  });
});
