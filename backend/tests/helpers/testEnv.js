/**
 * Shared setup for database integration tests.
 * Requires TEST_DATABASE_URL pointing at a DISPOSABLE database whose name contains "test"
 * (tables are truncated). Never reads backend/.env, so a real Gemini key can never be used.
 */
const fs = require('fs');
const path = require('path');

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  console.error('\nTEST_DATABASE_URL is not set. These tests need a real PostgreSQL database.');
  console.error('Example (PowerShell):');
  console.error('  $env:TEST_DATABASE_URL="postgresql://postgres:PASSWORD@localhost:5432/lumina_test"');
  console.error('  npm run db:create:test ; npm run test:db\n');
  process.exit(1);
}
if (!/test/i.test(new URL(url).pathname)) {
  console.error('Refusing to run: the TEST_DATABASE_URL database name must contain "test" (tables get truncated).');
  process.exit(1);
}

process.env.DATABASE_URL = url;
process.env.JWT_SECRET = 'integration-test-secret-integration-test-secret';
process.env.BCRYPT_ROUNDS = '4';                       // fast hashing for tests only
process.env.AUTH_RATE_LIMIT_MAX = process.env.AUTH_RATE_LIMIT_MAX || '1000';
delete process.env.GEMINI_API_KEY;                      // tests exercise the graceful "AI unavailable" path

const { createApp } = require('../../src/app');
const { runMigrations } = require('../../src/db/migrate');
const { query, closePool } = require('../../src/config/db');

const FIXTURES = path.join(__dirname, '..', 'fixtures');
const readFixture = (name) => fs.readFileSync(path.join(FIXTURES, name));

async function startServer() {
  await runMigrations();
  await query('TRUNCATE users CASCADE');
  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    async stop() {
      await new Promise((r) => server.close(r));
      await closePool();
    },
  };
}

/** Small fetch wrapper: returns { status, body, headers, raw }. */
function client(base) {
  async function call(method, route, { token, json, form } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    let body;
    if (json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(json);
    } else if (form) {
      body = form;
    }
    const res = await fetch(base + route, { method, headers, body });
    const buf = Buffer.from(await res.arrayBuffer());
    let parsed = null;
    try {
      parsed = JSON.parse(buf.toString('utf8'));
    } catch {
      /* binary body */
    }
    return { status: res.status, body: parsed, headers: res.headers, raw: buf };
  }
  return {
    get: (r, o) => call('GET', r, o),
    post: (r, o) => call('POST', r, o),
    put: (r, o) => call('PUT', r, o),
    patch: (r, o) => call('PATCH', r, o),
    del: (r, o) => call('DELETE', r, o),
  };
}

function resumeForm(fixtureName, fields = {}) {
  const fd = new FormData();
  fd.append('resume', new Blob([readFixture(fixtureName)], { type: 'application/pdf' }), fixtureName);
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return fd;
}

module.exports = { startServer, client, resumeForm, readFixture, query };
