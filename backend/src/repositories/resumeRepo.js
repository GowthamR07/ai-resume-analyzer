/**
 * Resumes (logical document) and resume_versions (each uploaded file).
 * EVERY query filters by user_id: another user's id yields "not found", never their data.
 */
const VERSION_META = `
  v.id, v.resume_id, v.version_number, v.original_filename, v.file_size, v.word_count,
  v.content_hash, (v.file_data IS NOT NULL) AS has_file, v.created_at`;

async function listByUser(db, userId) {
  const { rows } = await db.query(
    `SELECT r.id, r.title, r.created_at, r.updated_at,
            (SELECT count(*) FROM resume_versions v WHERE v.resume_id = r.id)::int AS version_count,
            la.total_score AS latest_score, la.created_at AS latest_analysis_at
       FROM resumes r
       LEFT JOIN LATERAL (
         SELECT a.total_score, a.created_at
           FROM analyses a JOIN resume_versions v ON v.id = a.resume_version_id
          WHERE v.resume_id = r.id AND a.user_id = $1
          ORDER BY a.created_at DESC LIMIT 1
       ) la ON true
      WHERE r.user_id = $1
      ORDER BY r.updated_at DESC`,
    [userId]
  );
  return rows;
}

async function getById(db, userId, id) {
  const { rows } = await db.query(
    'SELECT id, title, created_at, updated_at FROM resumes WHERE id = $1 AND user_id = $2',
    [id, userId]
  );
  return rows[0] || null;
}

/** Row lock: serialises concurrent uploads to the same resume so version numbers never collide. */
async function lockById(db, userId, id) {
  const { rows } = await db.query(
    'SELECT id, title FROM resumes WHERE id = $1 AND user_id = $2 FOR UPDATE',
    [id, userId]
  );
  return rows[0] || null;
}

async function create(db, { userId, title }) {
  const { rows } = await db.query(
    'INSERT INTO resumes (user_id, title) VALUES ($1, $2) RETURNING id, title, created_at, updated_at',
    [userId, title]
  );
  return rows[0];
}

async function rename(db, userId, id, title) {
  const { rows } = await db.query(
    `UPDATE resumes SET title = $3, updated_at = now() WHERE id = $1 AND user_id = $2
     RETURNING id, title, created_at, updated_at`,
    [id, userId, title]
  );
  return rows[0] || null;
}

async function touch(db, id) {
  await db.query('UPDATE resumes SET updated_at = now() WHERE id = $1', [id]);
}

async function remove(db, userId, id) {
  const { rowCount } = await db.query('DELETE FROM resumes WHERE id = $1 AND user_id = $2', [id, userId]);
  return rowCount > 0;
}

async function listVersions(db, userId, resumeId) {
  const { rows } = await db.query(
    `SELECT ${VERSION_META},
            (SELECT count(*) FROM analyses a WHERE a.resume_version_id = v.id)::int AS analysis_count,
            la.total_score AS latest_score
       FROM resume_versions v
       LEFT JOIN LATERAL (
         SELECT a.total_score FROM analyses a
          WHERE a.resume_version_id = v.id ORDER BY a.created_at DESC LIMIT 1
       ) la ON true
      WHERE v.resume_id = $1 AND v.user_id = $2
      ORDER BY v.version_number DESC`,
    [resumeId, userId]
  );
  return rows;
}

async function getVersion(db, userId, resumeId, versionId, { withText = false, withFile = false } = {}) {
  const extra = `${withText ? ', v.extracted_text' : ''}${withFile ? ', v.file_data' : ''}`;
  const { rows } = await db.query(
    `SELECT ${VERSION_META}${extra} FROM resume_versions v
      WHERE v.id = $1 AND v.resume_id = $2 AND v.user_id = $3`,
    [versionId, resumeId, userId]
  );
  return rows[0] || null;
}

async function latestVersion(db, resumeId) {
  const { rows } = await db.query(
    `SELECT id, version_number, content_hash FROM resume_versions
      WHERE resume_id = $1 ORDER BY version_number DESC LIMIT 1`,
    [resumeId]
  );
  return rows[0] || null;
}

async function insertVersion(db, v) {
  const { rows } = await db.query(
    `INSERT INTO resume_versions
       (resume_id, user_id, version_number, original_filename, file_size, content_hash, word_count, extracted_text, file_data)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING id, resume_id, version_number, original_filename, file_size, word_count, created_at`,
    [v.resumeId, v.userId, v.versionNumber, v.originalFilename, v.fileSize, v.contentHash, v.wordCount, v.extractedText, v.fileData]
  );
  return rows[0];
}

async function removeVersion(db, userId, resumeId, versionId) {
  const { rowCount } = await db.query(
    'DELETE FROM resume_versions WHERE id = $1 AND resume_id = $2 AND user_id = $3',
    [versionId, resumeId, userId]
  );
  return rowCount > 0;
}

async function countVersions(db, resumeId) {
  const { rows } = await db.query('SELECT count(*)::int AS n FROM resume_versions WHERE resume_id = $1', [resumeId]);
  return rows[0].n;
}

module.exports = {
  listByUser, getById, lockById, create, rename, touch, remove,
  listVersions, getVersion, latestVersion, insertVersion, removeVersion, countVersions,
};
