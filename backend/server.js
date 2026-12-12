require('dotenv').config();

const { createApp } = require('./src/app');
const { getConfig } = require('./src/config/env');
const { runMigrations } = require('./src/db/migrate');
const { startRetentionSweeper } = require('./src/services/retentionService');
const { closePool } = require('./src/config/db');

const PORT = process.env.PORT || 5000;

async function main() {
  const cfg = getConfig(); // fails fast with a clear message if DATABASE_URL / JWT_SECRET are missing
  await runMigrations();   // idempotent; guarded by an advisory lock

  const server = createApp().listen(PORT, () => {
    console.log(`Lumina AI backend running on port ${PORT}`);
  });
  startRetentionSweeper(cfg.retentionSweepMinutes);

  const shutdown = () => server.close(() => closePool().finally(() => process.exit(0)));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[startup] FAILED:', err.message);
  process.exit(1);
});
