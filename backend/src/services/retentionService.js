/**
 * Data retention. A user may set retention_days (1..3650). Anything older is purged:
 *   - resume versions older than N days (their analyses cascade with them)
 *   - analyses older than N days
 *   - resumes left with no versions
 * Each purge is one transaction and leaves an audit event with COUNTS only.
 *
 * Honest limit: DELETE removes rows logically; PostgreSQL reclaims the disk space on
 * VACUUM (autovacuum does this routinely). It is not a forensic wipe; use disk-level
 * encryption if you need that guarantee.
 */
const { withTransaction, query } = require('../config/db');
const auditRepo = require('../repositories/auditRepo');

async function purgeUser(client, userId, days) {
  const cutoff = `now() - make_interval(days => $2)`;
  const versions = await client.query(
    `DELETE FROM resume_versions WHERE user_id = $1 AND created_at < ${cutoff}`, [userId, days]);
  const analyses = await client.query(
    `DELETE FROM analyses WHERE user_id = $1 AND created_at < ${cutoff}`, [userId, days]);
  const resumes = await client.query(
    `DELETE FROM resumes r WHERE r.user_id = $1
        AND NOT EXISTS (SELECT 1 FROM resume_versions v WHERE v.resume_id = r.id)`, [userId]);

  const counts = { versions: versions.rowCount, analyses: analyses.rowCount, emptyResumes: resumes.rowCount };
  if (counts.versions || counts.analyses || counts.emptyResumes) {
    await auditRepo.record(client, {
      userId, eventType: 'retention_purge', entityType: 'user', entityId: userId,
      metadata: { retentionDays: days, ...counts },
    });
  }
  return counts;
}

/** Purge one user now (called when they change their retention setting). Returns the counts. */
async function purgeForUser(userId, days) {
  return withTransaction((client) => purgeUser(client, userId, days));
}

/** Purge everyone who has a retention policy. Used by the periodic sweeper. */
async function purgeAllExpired() {
  const { rows } = await query('SELECT id, retention_days FROM users WHERE retention_days IS NOT NULL');
  const totals = { users: 0, versions: 0, analyses: 0, emptyResumes: 0 };
  for (const u of rows) {
    const c = await purgeForUser(u.id, u.retention_days);
    totals.users += 1;
    totals.versions += c.versions;
    totals.analyses += c.analyses;
    totals.emptyResumes += c.emptyResumes;
  }
  return totals;
}

function startRetentionSweeper(everyMinutes) {
  const run = () =>
    purgeAllExpired()
      .then((t) => (t.versions || t.analyses || t.emptyResumes) && console.log('[retention] purged', t))
      .catch((err) => console.error('[retention] sweep failed:', err.message));
  run();
  const timer = setInterval(run, everyMinutes * 60 * 1000);
  timer.unref(); // never keep the process alive just for the sweeper
  return timer;
}

module.exports = { purgeForUser, purgeAllExpired, startRetentionSweeper };
