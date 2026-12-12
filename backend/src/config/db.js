const { Pool } = require('pg');
const { getConfig } = require('./env');

let pool = null;

function getPool() {
  if (!pool) {
    const cfg = getConfig();
    pool = new Pool({
      connectionString: cfg.databaseUrl,
      ssl: cfg.databaseSsl ? { rejectUnauthorized: false } : undefined,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });
    // An idle client erroring must not crash the process.
    pool.on('error', (err) => console.error('[db] Unexpected idle client error:', err.message));
  }
  return pool;
}

/** Runs a single parameterised query on the pool. */
function query(text, params) {
  return getPool().query(text, params);
}

/**
 * Runs `fn(client)` inside one transaction: COMMIT if it resolves,
 * ROLLBACK (and rethrow) if it throws. The client is always released.
 */
async function withTransaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      console.error('[db] Rollback failed:', rollbackErr.message);
    }
    throw err;
  } finally {
    client.release();
  }
}

async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

module.exports = { getPool, query, withTransaction, closePool };
