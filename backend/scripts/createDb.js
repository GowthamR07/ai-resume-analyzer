/**
 * Creates the database named in DATABASE_URL if it does not exist yet.
 * Connects to the maintenance database "postgres" on the same server.
 * Usage: npm run db:create            (uses DATABASE_URL)
 *        npm run db:create:test       (uses TEST_DATABASE_URL, for the integration tests)
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { Client } = require('pg');

async function main() {
  const useTest = process.argv.includes('--test');
  const url = useTest ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL;
  if (!url) throw new Error(`${useTest ? 'TEST_DATABASE_URL' : 'DATABASE_URL'} is not set (see backend/.env.example)`);

  const target = new URL(url);
  const dbName = decodeURIComponent(target.pathname.replace(/^\//, ''));
  if (!/^[A-Za-z0-9_]+$/.test(dbName)) {
    throw new Error('Database name may only contain letters, digits and underscores');
  }

  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new Client({
    connectionString: admin.toString(),
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();
  try {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (rowCount) {
      console.log(`[db:create] database "${dbName}" already exists`);
    } else {
      await client.query(`CREATE DATABASE "${dbName}"`); // name validated above; identifiers cannot be parameterised
      console.log(`[db:create] created database "${dbName}"`);
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('[db:create] FAILED:', err.message);
  process.exitCode = 1;
});
