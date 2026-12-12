/**
 * Minimal forward-only migration runner.
 *  - Applies src/db/migrations/*.sql in filename order.
 *  - Each file runs in its own transaction and is recorded in schema_migrations.
 *  - A Postgres advisory lock stops two server instances migrating at the same time.
 *
 * Usage: `npm run migrate`, or called automatically on server start.
 */
const fs = require('fs');
const path = require('path');
const { getPool, closePool } = require('../config/db');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');
const ADVISORY_LOCK_KEY = 727001; // arbitrary constant for this app

async function runMigrations() {
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const client = await getPool().connect();
  const applied = [];
  try {
    await client.query('SELECT pg_advisory_lock($1)', [ADVISORY_LOCK_KEY]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version    TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
    const { rows } = await client.query('SELECT version FROM schema_migrations');
    const done = new Set(rows.map((r) => r.version));

    for (const file of files) {
      if (done.has(file)) continue;
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
        await client.query('COMMIT');
        applied.push(file);
        console.log(`[migrate] applied ${file}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${file} failed: ${err.message}`);
      }
    }
  } finally {
    try {
      await client.query('SELECT pg_advisory_unlock($1)', [ADVISORY_LOCK_KEY]);
    } catch {
      /* connection may already be broken */
    }
    client.release();
  }
  return applied;
}

module.exports = { runMigrations };

if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
  runMigrations()
    .then((applied) => {
      console.log(applied.length ? `[migrate] done (${applied.length} applied)` : '[migrate] already up to date');
    })
    .catch((err) => {
      console.error('[migrate] FAILED:', err.message);
      process.exitCode = 1;
    })
    .finally(closePool);
}
