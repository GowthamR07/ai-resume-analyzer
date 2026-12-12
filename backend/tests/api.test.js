/**
 * Integration tests: real Express app + real PostgreSQL + real PDF parsing.
 * Run: npm run test:db   (needs TEST_DATABASE_URL, see tests/helpers/testEnv.js)
 */
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { startServer, client, resumeForm, readFixture, query } = require('./helpers/testEnv');
const { withTransaction } = require('../src/config/db');

let srv;
let api;
const runId = Date.now();
const A = { email: `alice.${runId}@example.com`, name: 'Alice', password: 'correct-horse-9' };
const B = { email: `bob.${runId}@example.com`, name: 'Bob', password: 'battery-staple-7' };

const JD = `Software Developer (Fresher)

Responsibilities:
- Build web applications using React and Node.js
- Work with PostgreSQL databases

Required Skills:
- Hands-on experience with Java, JavaScript and SQL
- Experience with React and Node.js

Good to Have:
- Knowledge of Docker and AWS`;

before(async () => {
  srv = await startServer();
  api = client(srv.base);
});
after(async () => {
  await srv.stop();
});

async function register(user) {
  const r = await api.post('/api/auth/register', { json: user });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.token;
}

describe('authentication', () => {
  test('register returns a token and never exposes the password hash', async () => {
    const r = await api.post('/api/auth/register', { json: A });
    assert.equal(r.status, 201);
    assert.ok(r.body.token);
    assert.equal(r.body.user.email, A.email);
    assert.equal(r.body.user.password_hash, undefined);
    assert.equal(r.body.user.passwordHash, undefined);
    A.token = r.body.token;
    A.id = r.body.user.id;
  });

  test('password is stored as a bcrypt hash, not plaintext', async () => {
    const { rows } = await query('SELECT password_hash FROM users WHERE email = $1', [A.email]);
    assert.match(rows[0].password_hash, /^\$2[aby]\$\d{2}\$/);
    assert.notEqual(rows[0].password_hash, A.password);
  });

  test('duplicate email is rejected with 409 (case-insensitive)', async () => {
    const r = await api.post('/api/auth/register', { json: { ...A, email: A.email.toUpperCase() } });
    assert.equal(r.status, 409);
  });

  test('invalid email, short password and missing name are rejected with 400', async () => {
    assert.equal((await api.post('/api/auth/register', { json: { ...B, email: 'not-an-email' } })).status, 400);
    assert.equal((await api.post('/api/auth/register', { json: { ...B, password: 'short' } })).status, 400);
    assert.equal((await api.post('/api/auth/register', { json: { ...B, name: '  ' } })).status, 400);
  });

  test('login succeeds with the right password and fails identically for wrong password / unknown email', async () => {
    const ok = await api.post('/api/auth/login', { json: { email: A.email, password: A.password } });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.token);
    const wrong = await api.post('/api/auth/login', { json: { email: A.email, password: 'nope-nope-nope' } });
    const unknown = await api.post('/api/auth/login', { json: { email: 'ghost@example.com', password: 'nope-nope-nope' } });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.body.error, unknown.body.error); // no user enumeration
  });

  test('protected routes reject missing, malformed and forged tokens', async () => {
    for (const route of ['/api/resumes', '/api/analyses', '/api/job-descriptions', '/api/auth/me', '/api/auth/audit']) {
      assert.equal((await api.get(route)).status, 401, route);
      assert.equal((await api.get(route, { token: 'garbage' })).status, 401, route);
    }
    const jwt = require('jsonwebtoken');
    const forged = jwt.sign({}, 'a-different-secret-a-different-secret-aa', { subject: A.id });
    assert.equal((await api.get('/api/auth/me', { token: forged })).status, 401);
    const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url') + '.' +
      Buffer.from(JSON.stringify({ sub: A.id })).toString('base64url') + '.';
    assert.equal((await api.get('/api/auth/me', { token: none })).status, 401); // alg:none must not work
  });

  test('unauthenticated upload is rejected and writes nothing to disk', async () => {
    const uploads = path.join(__dirname, '..', 'uploads');
    const before = fs.readdirSync(uploads).length;
    const r = await api.post('/api/resume/analyze', { form: resumeForm('resume_v1.pdf') });
    assert.equal(r.status, 401);
    assert.equal(fs.readdirSync(uploads).length, before);
  });

  test('GET /me returns the logged-in user', async () => {
    const r = await api.get('/api/auth/me', { token: A.token });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.email, A.email);
  });
});

describe('profile persistence', () => {
  test('register can store a title; profile fields default to empty', async () => {
    const t = `carol.${runId}@example.com`;
    const r = await api.post('/api/auth/register', { json: { email: t, name: 'Carol', password: 'carol-pass-12', title: 'Data Scientist' } });
    assert.equal(r.status, 201);
    assert.equal(r.body.user.title, 'Data Scientist');
    assert.equal(r.body.user.location, '');
    assert.deepEqual(r.body.user.preferences, []);
    await api.del('/api/auth/me', { token: r.body.token, json: { password: 'carol-pass-12' } });
  });

  test('PATCH /me persists name, title, location and preferences across a fresh login', async () => {
    const r = await api.patch('/api/auth/me', { token: A.token, json: { name: 'Alice K', title: 'Backend Dev', location: 'Chennai', preferences: ['Java Developer', 'SDE', 'Java Developer'] } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body.user.preferences, ['Java Developer', 'SDE']); // de-duplicated
    const login = await api.post('/api/auth/login', { json: { email: A.email, password: A.password } });
    assert.equal(login.body.user.name, 'Alice K');
    assert.equal(login.body.user.title, 'Backend Dev');
    assert.equal(login.body.user.location, 'Chennai');
    assert.deepEqual(login.body.user.preferences, ['Java Developer', 'SDE']);
  });

  test('PATCH /me validates input and cannot change email, password or retention', async () => {
    assert.equal((await api.patch('/api/auth/me', { token: A.token, json: { name: '   ' } })).status, 400);
    assert.equal((await api.patch('/api/auth/me', { token: A.token, json: { preferences: 'nope' } })).status, 400);
    assert.equal((await api.patch('/api/auth/me', { token: A.token, json: { preferences: Array(21).fill('x') } })).status, 400);
    const before = await query('SELECT email, password_hash, retention_days FROM users WHERE id = $1', [A.id]);
    await api.patch('/api/auth/me', { token: A.token, json: { email: 'evil@example.com', password_hash: 'x', password: 'x', retention_days: 1 } });
    const after = await query('SELECT email, password_hash, retention_days FROM users WHERE id = $1', [A.id]);
    assert.deepEqual(after.rows[0], before.rows[0]);
  });
});

describe('analysis persistence, versions and history', () => {
  test('analyzing a PDF stores resume, version 1 and an analysis with the algorithm version', async () => {
    const r = await api.post('/api/resume/analyze', { token: A.token, form: resumeForm('resume_v1.pdf', { resumeTitle: 'My Resume' }) });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.success, true);
    assert.equal(r.body.resume.title, 'My Resume');
    assert.equal(r.body.version.versionNumber, 1);
    assert.equal(r.body.version.isNew, true);
    assert.match(r.body.algorithmVersion, /^\d+\.\d+\.\d+$/);
    assert.equal(r.body.ats.algorithmVersion, r.body.algorithmVersion);
    assert.equal(r.body.ats.breakdown.length, 7);
    assert.equal(r.body.ai, null);                       // no Gemini key in tests
    assert.ok(r.body.aiError);                           // ...and the reason is reported, not swallowed
    A.resumeId = r.body.resume.id;
    A.v1 = r.body.version.id;
    A.analysis1 = r.body.analysisId;
    A.score1 = r.body.ats.totalScore;

    const { rows } = await query('SELECT algorithm_version, total_score FROM analyses WHERE id = $1', [A.analysis1]);
    assert.equal(rows[0].algorithm_version, r.body.algorithmVersion);
    assert.equal(Number(rows[0].total_score), A.score1);
  });

  test('the score breakdown is explainable: weights sum to 100 and earned points sum to the total', async () => {
    const r = await api.get(`/api/analyses/${A.analysis1}`, { token: A.token });
    const { breakdown, totalScore } = r.body.analysis.ats_result;
    assert.equal(breakdown.reduce((s, b) => s + b.weight, 0), 100);
    const earned = breakdown.reduce((s, b) => s + b.score, 0);
    assert.ok(Math.abs(earned - totalScore) < 0.2, `${earned} vs ${totalScore}`);
    for (const b of breakdown) {
      assert.equal(b.pointsLost, Math.round((b.weight - b.score) * 10) / 10);
      assert.ok(Array.isArray(b.reasons) && b.reasons.length > 0, `${b.key} has reasons`);
    }
  });

  test('re-uploading identical content does not create a duplicate version but records a new analysis', async () => {
    const r = await api.post('/api/resume/analyze', { token: A.token, form: resumeForm('resume_v1.pdf', { resumeId: A.resumeId }) });
    assert.equal(r.status, 201);
    assert.equal(r.body.version.isNew, false);
    assert.equal(r.body.version.versionNumber, 1);
    assert.notEqual(r.body.analysisId, A.analysis1);
    const { rows } = await query('SELECT count(*)::int AS n FROM resume_versions WHERE resume_id = $1', [A.resumeId]);
    assert.equal(rows[0].n, 1);
  });

  test('changed content under the same resume becomes version 2', async () => {
    const r = await api.post('/api/resume/analyze', { token: A.token, form: resumeForm('resume_v2.pdf', { resumeId: A.resumeId }) });
    assert.equal(r.status, 201);
    assert.equal(r.body.version.versionNumber, 2);
    assert.equal(r.body.version.isNew, true);
    A.v2 = r.body.version.id;
    A.score2 = r.body.ats.totalScore;
  });

  test('version history lists both versions with their latest scores', async () => {
    const r = await api.get(`/api/resumes/${A.resumeId}`, { token: A.token });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.versions.map((v) => v.version_number), [2, 1]);
    assert.equal(Number(r.body.versions[0].latest_score), A.score2);
    assert.equal(r.body.versions[0].has_file, true);
    assert.equal(r.body.versions[1].analysis_count, 2);
    assert.equal(r.body.versions[0].extracted_text, undefined); // text not leaked in list responses
  });

  test('history lists analyses newest first and can filter by resume', async () => {
    const r = await api.get('/api/analyses', { token: A.token });
    assert.equal(r.body.analyses.length, 3);
    const times = r.body.analyses.map((a) => new Date(a.created_at).getTime());
    assert.deepEqual([...times].sort((x, y) => y - x), times);
    const filtered = await api.get(`/api/analyses?resumeId=${A.resumeId}`, { token: A.token });
    assert.equal(filtered.body.analyses.length, 3);
    const none = await api.get('/api/analyses?resumeId=00000000-0000-4000-8000-000000000000', { token: A.token });
    assert.equal(none.body.analyses.length, 0);
  });

  test('history ?full=1 returns complete results for dashboard bootstrap, summary mode does not', async () => {
    const summary = await api.get('/api/analyses', { token: A.token });
    assert.equal(summary.body.analyses[0].ats_result, undefined);
    const full = await api.get('/api/analyses?full=1&limit=500', { token: A.token });
    assert.ok(full.body.limit <= 30);
    assert.ok(full.body.analyses[0].ats_result.breakdown.length === 7);
    assert.equal(full.body.analyses[0].ai_result, null);
  });

  test('stored PDF can be downloaded byte-for-byte; saveFile=false stores no PDF', async () => {
    const dl = await api.get(`/api/resumes/${A.resumeId}/versions/${A.v1}/file`, { token: A.token });
    assert.equal(dl.status, 200);
    assert.equal(dl.headers.get('content-type'), 'application/pdf');
    assert.ok(dl.raw.equals(readFixture('resume_v1.pdf')));

    const r = await api.post('/api/resume/analyze', { token: A.token, form: resumeForm('resume_v2.pdf', { saveFile: 'false', resumeTitle: 'Text only' }) });
    assert.equal(r.status, 201);
    const miss = await api.get(`/api/resumes/${r.body.resume.id}/versions/${r.body.version.id}/file`, { token: A.token });
    assert.equal(miss.status, 404);
    const { rows } = await query('SELECT file_data IS NULL AS no_file FROM resume_versions WHERE id = $1', [r.body.version.id]);
    assert.equal(rows[0].no_file, true);
    A.textOnlyResume = r.body.resume.id;
  });

  test('non-PDF upload and corrupt PDF are rejected cleanly (4xx, not 500)', async () => {
    const fd = new FormData();
    fd.append('resume', new Blob(['hello'], { type: 'text/plain' }), 'x.txt');
    assert.equal((await api.post('/api/resume/analyze', { token: A.token, form: fd })).status, 400);
    const bad = new FormData();
    bad.append('resume', new Blob(['%PDF-1.4 not really a pdf'], { type: 'application/pdf' }), 'bad.pdf');
    const r = await api.post('/api/resume/analyze', { token: A.token, form: bad });
    assert.equal(r.status, 422);
    assert.equal((await api.post('/api/resume/analyze', { token: A.token, form: new FormData() })).status, 400);
  });

  test('a failed analysis leaves no half-written rows (nothing persisted for the rejected upload)', async () => {
    const { rows: before } = await query('SELECT (SELECT count(*) FROM resumes WHERE user_id=$1)::int AS r, (SELECT count(*) FROM analyses WHERE user_id=$1)::int AS a', [A.id]);
    const bad = new FormData();
    bad.append('resume', new Blob(['%PDF-1.4 broken'], { type: 'application/pdf' }), 'bad.pdf');
    await api.post('/api/resume/analyze', { token: A.token, form: bad });
    const { rows: after } = await query('SELECT (SELECT count(*) FROM resumes WHERE user_id=$1)::int AS r, (SELECT count(*) FROM analyses WHERE user_id=$1)::int AS a', [A.id]);
    assert.deepEqual(after[0], before[0]);
  });

  test('temp upload files are removed after analysis', async () => {
    const uploads = path.join(__dirname, '..', 'uploads');
    const left = fs.readdirSync(uploads).filter((f) => f.endsWith('.pdf'));
    assert.deepEqual(left, []);
  });
});

describe('job descriptions and skill gap', () => {
  test('JD CRUD with validation', async () => {
    assert.equal((await api.post('/api/job-descriptions', { token: A.token, json: { title: 'x', content: 'too short' } })).status, 400);
    const c = await api.post('/api/job-descriptions', { token: A.token, json: { title: 'Fresher Dev', company: 'Acme', content: JD } });
    assert.equal(c.status, 201);
    A.jd = c.body.jobDescription.id;
    const l = await api.get('/api/job-descriptions', { token: A.token });
    assert.equal(l.body.jobDescriptions.length, 1);
    const u = await api.put(`/api/job-descriptions/${A.jd}`, { token: A.token, json: { title: 'Fresher Dev v2', company: null, content: JD } });
    assert.equal(u.body.jobDescription.title, 'Fresher Dev v2');
  });

  test('analysis with a saved JD returns essential / preferred / optional tiers', async () => {
    const r = await api.post(`/api/resumes/${A.resumeId}/versions/${A.v2}/analyze`, { token: A.token, json: { jobDescriptionId: A.jd } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.ats.jdProvided, true);
    const { tiers, coverage } = r.body.skillGap;
    assert.ok(tiers.essential.matched.includes('java'));
    assert.ok(tiers.essential.matched.includes('react'));
    assert.ok(tiers.preferred.matched.includes('docker'));      // resume v2 lists Docker
    assert.ok(tiers.preferred.missing.includes('aws'));
    assert.equal(coverage.essential, 100);
    A.jdAnalysis = r.body.analysisId;
  });

  test('analysis records the JD snapshot; deleting the JD keeps the old result explainable', async () => {
    const del = await api.del(`/api/job-descriptions/${A.jd}`, { token: A.token });
    assert.equal(del.status, 200);
    const r = await api.get(`/api/analyses/${A.jdAnalysis}`, { token: A.token });
    assert.equal(r.body.analysis.job_description_id, null);
    assert.ok(r.body.analysis.jd_snapshot.includes('Required Skills'));
  });

  test('ad-hoc JD text works without saving a JD', async () => {
    const r = await api.post(`/api/resumes/${A.resumeId}/versions/${A.v2}/analyze`, { token: A.token, json: { jobDescription: 'Looking for a Java developer with Kubernetes experience required.' } });
    assert.equal(r.status, 201);
    assert.ok(r.body.skillGap.tiers.essential.missing.includes('kubernetes'));
  });
});

describe('version comparison', () => {
  test('compares two versions: score deltas per category, skills added, line changes', async () => {
    const r = await api.get(`/api/resumes/${A.resumeId}/compare?from=${A.v1}&to=${A.v2}`, { token: A.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const c = r.body.comparison;
    assert.equal(c.categories.length, 7);
    assert.equal(c.totalScore.delta, Math.round((c.totalScore.after - c.totalScore.before) * 10) / 10);
    assert.ok(['improved', 'declined', 'unchanged'].includes(c.verdict));
    assert.ok(c.skills.added.includes('docker'));
    assert.ok(c.skills.added.includes('postgresql'));
    assert.deepEqual(c.skills.removed, []);
    assert.ok(c.textChanges.addedCount >= 1);
    assert.ok(c.wordCount.after > c.wordCount.before);
    assert.equal(r.body.from.versionNumber, 1);
    assert.equal(r.body.to.versionNumber, 2);
  });

  test('comparing against a JD reports gained keywords', async () => {
    const jd = await api.post('/api/job-descriptions', { token: A.token, json: { title: 'Docker role', content: 'Required:\n- Docker and PostgreSQL experience\n- Java programming skills' } });
    const r = await api.get(`/api/resumes/${A.resumeId}/compare?from=${A.v1}&to=${A.v2}&jobDescriptionId=${jd.body.jobDescription.id}`, { token: A.token });
    assert.equal(r.status, 200);
    assert.ok(r.body.comparison.jdKeywords.gained.includes('docker'));
    assert.ok(r.body.comparison.jdKeywords.gained.includes('postgresql'));
  });

  test('invalid / unknown version ids give 404', async () => {
    assert.equal((await api.get(`/api/resumes/${A.resumeId}/compare?from=bad&to=${A.v2}`, { token: A.token })).status, 404);
    assert.equal((await api.get(`/api/resumes/${A.resumeId}/compare?from=${A.v1}&to=00000000-0000-4000-8000-000000000000`, { token: A.token })).status, 404);
  });
});

describe('user data isolation and authorization', () => {
  test('user B sees none of user A\'s data', async () => {
    B.token = await register(B);
    for (const route of ['/api/resumes', '/api/analyses', '/api/job-descriptions']) {
      const r = await api.get(route, { token: B.token });
      assert.equal(r.status, 200);
      const list = r.body.resumes || r.body.analyses || r.body.jobDescriptions;
      assert.deepEqual(list, [], route);
    }
  });

  test('user B gets 404 (not 403, not data) for every route touching A\'s resources', async () => {
    const t = { token: B.token };
    const checks = [
      api.get(`/api/resumes/${A.resumeId}`, t),
      api.patch(`/api/resumes/${A.resumeId}`, { ...t, json: { title: 'hacked' } }),
      api.del(`/api/resumes/${A.resumeId}`, t),
      api.get(`/api/resumes/${A.resumeId}/versions/${A.v1}/file`, t),
      api.del(`/api/resumes/${A.resumeId}/versions/${A.v1}`, t),
      api.post(`/api/resumes/${A.resumeId}/versions/${A.v1}/analyze`, { ...t, json: { jobDescription: 'Java developer required with strong skills' } }),
      api.get(`/api/resumes/${A.resumeId}/compare?from=${A.v1}&to=${A.v2}`, t),
      api.get(`/api/analyses/${A.analysis1}`, t),
      api.del(`/api/analyses/${A.analysis1}`, t),
    ];
    for (const r of await Promise.all(checks)) {
      assert.equal(r.status, 404);
      assert.ok(!JSON.stringify(r.body).includes('Gowtham'));
    }
  });

  test('B cannot attach a new version to A\'s resume or score against A\'s JD', async () => {
    const r1 = await api.post('/api/resume/analyze', { token: B.token, form: resumeForm('resume_v2.pdf', { resumeId: A.resumeId }) });
    assert.equal(r1.status, 404);
    const jd = await api.post('/api/job-descriptions', { token: A.token, json: { title: 'Private', content: JD } });
    const r2 = await api.post('/api/resume/analyze', { token: B.token, form: resumeForm('resume_v1.pdf', { jobDescriptionId: jd.body.jobDescription.id }) });
    assert.equal(r2.status, 404);
    assert.equal((await api.get(`/api/job-descriptions/${jd.body.jobDescription.id}`, { token: B.token })).status, 404);
    assert.equal((await api.put(`/api/job-descriptions/${jd.body.jobDescription.id}`, { token: B.token, json: { title: 'x', content: JD } })).status, 404);
    assert.equal((await api.del(`/api/job-descriptions/${jd.body.jobDescription.id}`, { token: B.token })).status, 404);
    // ...and nothing of A's was changed by those attempts
    const a = await api.get(`/api/resumes/${A.resumeId}`, { token: A.token });
    assert.equal(a.body.versions.length, 2);
  });

  test('the database itself refuses cross-user rows (composite foreign keys)', async () => {
    const { rows: bu } = await query('SELECT id FROM users WHERE email = $1', [B.email]);
    await assert.rejects(
      query(
        `INSERT INTO resume_versions (resume_id, user_id, version_number, original_filename, file_size, content_hash, word_count, extracted_text)
         VALUES ($1, $2, 99, 'x.pdf', 1, repeat('a',64), 1, 'x')`,
        [A.resumeId, bu[0].id]
      ),
      (err) => err.code === '23503'
    );
    await assert.rejects(
      query(
        `INSERT INTO analyses (user_id, resume_version_id, algorithm_version, total_score, ats_result)
         VALUES ($1, $2, '2.1.0', 50, '{}')`,
        [bu[0].id, A.v1]
      ),
      (err) => err.code === '23503'
    );
  });
});

describe('database integrity: constraints, transactions and indexes', () => {
  test('CHECK constraints reject impossible data', async () => {
    await assert.rejects(query(`INSERT INTO users (email,name,password_hash) VALUES ('UPPER@x.com','n','h')`), (e) => e.code === '23514');
    await assert.rejects(query(`UPDATE users SET retention_days = 0 WHERE id = $1`, [A.id]), (e) => e.code === '23514');
    await assert.rejects(query(`UPDATE analyses SET total_score = 150 WHERE id = $1`, [A.analysis1]), (e) => e.code === '23514');
  });

  test('withTransaction rolls back everything when a step fails', async () => {
    const email = `rollback.${runId}@example.com`;
    await assert.rejects(
      withTransaction(async (client) => {
        await client.query(`INSERT INTO users (email,name,password_hash) VALUES ($1,'R','h')`, [email]);
        throw new Error('boom');
      }),
      /boom/
    );
    const { rowCount } = await query('SELECT 1 FROM users WHERE email = $1', [email]);
    assert.equal(rowCount, 0);
  });

  test('withTransaction commits when all steps succeed', async () => {
    const email = `commit.${runId}@example.com`;
    await withTransaction(async (client) => {
      await client.query(`INSERT INTO users (email,name,password_hash) VALUES ($1,'C','h')`, [email]);
    });
    assert.equal((await query('SELECT 1 FROM users WHERE email = $1', [email])).rowCount, 1);
  });

  test('concurrent identical uploads end with exactly one new version and no errors', async () => {
    const first = await api.post('/api/resume/analyze', { token: B.token, form: resumeForm('resume_v1.pdf', { resumeTitle: 'Race' }) });
    const rid = first.body.resume.id;
    // v2 content uploaded twice concurrently: exactly one new version, never a duplicate or an error
    const [x, y] = await Promise.all([
      api.post('/api/resume/analyze', { token: B.token, form: resumeForm('resume_v2.pdf', { resumeId: rid }) }),
      api.post('/api/resume/analyze', { token: B.token, form: resumeForm('resume_v2.pdf', { resumeId: rid }) }),
    ]);
    assert.equal(x.status, 201);
    assert.equal(y.status, 201);
    const { rows } = await query('SELECT version_number FROM resume_versions WHERE resume_id = $1 ORDER BY 1', [rid]);
    assert.deepEqual(rows.map((r) => r.version_number), [1, 2]);
    assert.equal([x, y].filter((r) => r.body.version.isNew).length, 1);
  });

  test('resume row lock serialises writers: a second locker blocks until the first commits', async () => {
    const up = await api.post('/api/resume/analyze', { token: B.token, form: resumeForm('resume_v1.pdf', { resumeTitle: 'Lock test' }) });
    const rid = up.body.resume.id;
    const { rows: ur } = await query('SELECT id FROM users WHERE email = $1', [B.email]);
    const resumeRepo = require('../src/repositories/resumeRepo');
    const pool = require('../src/config/db').getPool();
    const c1 = await pool.connect();
    const c2 = await pool.connect();
    try {
      await c1.query('BEGIN');
      await resumeRepo.lockById(c1, ur[0].id, rid);
      await c2.query('BEGIN');
      let secondAcquired = false;
      const second = resumeRepo.lockById(c2, ur[0].id, rid).then(() => { secondAcquired = true; });
      await new Promise((r) => setTimeout(r, 300));
      assert.equal(secondAcquired, false, 'second transaction must wait while the first holds the row lock');
      await c1.query('COMMIT');
      await second;
      assert.equal(secondAcquired, true, 'second transaction proceeds once the first commits');
      await c2.query('COMMIT');
    } finally {
      for (const c of [c1, c2]) {
        try { await c.query('ROLLBACK'); } catch { /* already committed */ }
        c.release();
      }
    }
  });

  test('expected indexes exist', async () => {
    const { rows } = await query(`SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`);
    const names = new Set(rows.map((r) => r.indexname));
    for (const idx of [
      'users_email_uq', 'resumes_user_updated_idx', 'resume_versions_user_created_idx', 'resume_versions_number_uq',
      'resume_versions_resume_hash_idx', 'job_descriptions_user_updated_idx', 'analyses_user_created_idx',
      'analyses_version_created_idx', 'audit_events_user_created_idx',
    ]) assert.ok(names.has(idx), `missing index ${idx}`);
  });

  test('the history query is served by the (user_id, created_at) index', async () => {
    const client = await require('../src/config/db').getPool().connect();
    try {
      await client.query('SET enable_seqscan = off'); // tiny test tables would otherwise seq-scan; this proves the index is usable
      const { rows } = await client.query(
        'EXPLAIN SELECT id FROM analyses WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20', [A.id]);
      assert.match(rows.map((r) => r['QUERY PLAN']).join('\n'), /analyses_user_created_idx/);
    } finally {
      client.release();
    }
  });
});

describe('deletion, retention and audit trail', () => {
  test('audit trail records events with timestamps and the algorithm version', async () => {
    const r = await api.get('/api/auth/audit', { token: A.token });
    assert.equal(r.status, 200);
    const types = r.body.events.map((e) => e.event_type);
    assert.ok(types.includes('user_registered'));
    assert.ok(types.includes('user_login'));
    assert.ok(types.includes('resume_version_created'));
    const created = r.body.events.find((e) => e.event_type === 'analysis_created');
    assert.match(created.algorithm_version, /^\d+\.\d+\.\d+$/);
    assert.ok(created.created_at);
    assert.ok(created.metadata.totalScore >= 0);
    const times = r.body.events.map((e) => new Date(e.created_at).getTime());
    assert.deepEqual([...times].sort((p, q) => q - p), times);
    // the audit trail holds ids and counts only, never resume text
    assert.ok(!JSON.stringify(r.body).includes('gowtham@example.com'));
  });

  test('B\'s audit trail never contains A\'s events', async () => {
    const r = await api.get('/api/auth/audit', { token: B.token });
    assert.ok(r.body.events.every((e) => e.entity_id !== A.resumeId));
    assert.ok(!r.body.events.some((e) => e.metadata && e.metadata.resumeId === A.resumeId));
  });

  test('deleting one analysis removes only that analysis', async () => {
    const del = await api.del(`/api/analyses/${A.analysis1}`, { token: A.token });
    assert.equal(del.status, 200);
    assert.equal((await api.get(`/api/analyses/${A.analysis1}`, { token: A.token })).status, 404);
    assert.equal((await api.get(`/api/resumes/${A.resumeId}`, { token: A.token })).status, 200);
  });

  test('deleting a version keeps the resume; deleting the last version removes the resume too', async () => {
    const d1 = await api.del(`/api/resumes/${A.resumeId}/versions/${A.v1}`, { token: A.token });
    assert.equal(d1.status, 200);
    assert.equal(d1.body.resumeDeleted, false);
    const d2 = await api.del(`/api/resumes/${A.resumeId}/versions/${A.v2}`, { token: A.token });
    assert.equal(d2.body.resumeDeleted, true);
    assert.equal((await api.get(`/api/resumes/${A.resumeId}`, { token: A.token })).status, 404);
  });

  test('deleting a resume cascades to versions, stored PDFs and analyses, and is audited', async () => {
    const up = await api.post('/api/resume/analyze', { token: A.token, form: resumeForm('resume_v2.pdf', { resumeTitle: 'To delete' }) });
    const rid = up.body.resume.id;
    const del = await api.del(`/api/resumes/${rid}`, { token: A.token });
    assert.equal(del.status, 200);
    const left = await query(
      `SELECT (SELECT count(*) FROM resume_versions WHERE resume_id=$1)::int AS v,
              (SELECT count(*) FROM analyses WHERE id=$2)::int AS a`, [rid, up.body.analysisId]);
    assert.deepEqual(left.rows[0], { v: 0, a: 0 });
    const audit = await api.get('/api/auth/audit', { token: A.token });
    assert.ok(audit.body.events.some((e) => e.event_type === 'resume_deleted' && e.entity_id === rid));
  });

  test('retention: rejects invalid values; purges expired data when set; keeps recent data', async () => {
    assert.equal((await api.patch('/api/auth/me/retention', { token: B.token, json: { days: 0 } })).status, 400);
    assert.equal((await api.patch('/api/auth/me/retention', { token: B.token, json: { days: 'abc' } })).status, 400);

    const old = await api.post('/api/resume/analyze', { token: B.token, form: resumeForm('resume_v1.pdf', { resumeTitle: 'Old one' }) });
    const fresh = await api.post('/api/resume/analyze', { token: B.token, form: resumeForm('resume_v2.pdf', { resumeTitle: 'Fresh one' }) });
    await query(`UPDATE resume_versions SET created_at = now() - interval '40 days' WHERE id = $1`, [old.body.version.id]);
    await query(`UPDATE analyses SET created_at = now() - interval '40 days' WHERE id = $1`, [old.body.analysisId]);

    const r = await api.patch('/api/auth/me/retention', { token: B.token, json: { days: 30 } });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.retentionDays, 30);
    assert.ok(r.body.purged.versions >= 1);

    assert.equal((await api.get(`/api/resumes/${old.body.resume.id}`, { token: B.token })).status, 404); // emptied resume removed
    assert.equal((await api.get(`/api/resumes/${fresh.body.resume.id}`, { token: B.token })).status, 200);
    const audit = await api.get('/api/auth/audit', { token: B.token });
    const purge = audit.body.events.find((e) => e.event_type === 'retention_purge');
    assert.ok(purge && purge.metadata.retentionDays === 30);

    const clear = await api.patch('/api/auth/me/retention', { token: B.token, json: { days: null } });
    assert.equal(clear.body.user.retentionDays, null);
  });

  test('periodic sweeper purges expired data for users with a policy', async () => {
    const { purgeAllExpired } = require('../src/services/retentionService');
    await api.patch('/api/auth/me/retention', { token: B.token, json: { days: 10 } });
    const up = await api.post('/api/resume/analyze', { token: B.token, form: resumeForm('resume_v1.pdf', { resumeTitle: 'Sweep me' }) });
    await query(`UPDATE resume_versions SET created_at = now() - interval '11 days' WHERE id = $1`, [up.body.version.id]);
    const totals = await purgeAllExpired();
    assert.ok(totals.versions >= 1);
    assert.equal((await api.get(`/api/resumes/${up.body.resume.id}`, { token: B.token })).status, 404);
    await api.patch('/api/auth/me/retention', { token: B.token, json: { days: null } });
  });

  test('account deletion needs the correct password, then removes every row and invalidates the token', async () => {
    const wrong = await api.del('/api/auth/me', { token: B.token, json: { password: 'wrong-password' } });
    assert.equal(wrong.status, 401);
    assert.equal((await api.get('/api/auth/me', { token: B.token })).status, 200); // still alive

    const { rows: u } = await query('SELECT id FROM users WHERE email = $1', [B.email]);
    const bid = u[0].id;
    await api.post('/api/job-descriptions', { token: B.token, json: { title: 'B JD', content: JD } });
    const ok = await api.del('/api/auth/me', { token: B.token, json: { password: B.password } });
    assert.equal(ok.status, 200);

    const left = await query(
      `SELECT (SELECT count(*) FROM users WHERE id=$1)::int u, (SELECT count(*) FROM resumes WHERE user_id=$1)::int r,
              (SELECT count(*) FROM resume_versions WHERE user_id=$1)::int v, (SELECT count(*) FROM analyses WHERE user_id=$1)::int a,
              (SELECT count(*) FROM job_descriptions WHERE user_id=$1)::int j, (SELECT count(*) FROM audit_events WHERE user_id=$1)::int e`, [bid]);
    assert.deepEqual(left.rows[0], { u: 0, r: 0, v: 0, a: 0, j: 0, e: 0 });
    assert.equal((await api.get('/api/auth/me', { token: B.token })).status, 401); // old token is dead
    assert.equal((await api.post('/api/auth/login', { json: { email: B.email, password: B.password } })).status, 401);
  });

  test('deleting B did not touch A', async () => {
    assert.equal((await api.get('/api/auth/me', { token: A.token })).status, 200);
  });
});
