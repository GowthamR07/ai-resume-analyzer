/** Brute-force protection on the auth endpoints. Separate file = separate process = its own low limit. */
process.env.AUTH_RATE_LIMIT_MAX = '3';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, client } = require('./helpers/testEnv');

let srv;
let api;
before(async () => { srv = await startServer(); api = client(srv.base); });
after(async () => { await srv.stop(); });

test('login is rate limited after too many attempts from one IP', async () => {
  const statuses = [];
  for (let i = 0; i < 5; i++) {
    const r = await api.post('/api/auth/login', { json: { email: 'nobody@example.com', password: 'whatever-1' } });
    statuses.push(r.status);
  }
  assert.deepEqual(statuses.slice(0, 3), [401, 401, 401]);
  assert.deepEqual(statuses.slice(3), [429, 429]);
});
