async function insert(db, a) {
  const { rows } = await db.query(
    `INSERT INTO analyses
       (user_id, resume_version_id, job_description_id, jd_snapshot, algorithm_version,
        total_score, ats_result, skill_gap, ai_result, ai_error, ai_error_code, ai_model, ai_attempts)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     RETURNING id, created_at`,
    [
      a.userId, a.resumeVersionId, a.jobDescriptionId, a.jdSnapshot, a.algorithmVersion,
      a.totalScore, JSON.stringify(a.atsResult),
      a.skillGap ? JSON.stringify(a.skillGap) : null,
      a.aiResult ? JSON.stringify(a.aiResult) : null,
      a.aiError, a.aiErrorCode || null, a.aiModel || null, a.aiAttempts ?? null,
    ]
  );
  return rows[0];
}

/** History list: summary columns only (the large JSON stays out of list responses). */
async function listByUser(db, userId, { limit = 20, offset = 0, resumeId = null, full = false } = {}) {
  const { rows } = await db.query(
    `SELECT a.id, a.total_score, a.algorithm_version, a.created_at,
            (a.jd_snapshot IS NOT NULL) AS has_jd,
            a.job_description_id, jd.title AS job_description_title,
            r.id AS resume_id, r.title AS resume_title, v.id AS version_id, v.version_number,
            (a.ai_result IS NOT NULL) AS has_ai${full ? ', a.ats_result, a.skill_gap, a.ai_result, a.ai_error, a.ai_error_code, a.ai_model' : ''}
       FROM analyses a
       JOIN resume_versions v ON v.id = a.resume_version_id AND v.user_id = a.user_id
       JOIN resumes r         ON r.id = v.resume_id AND r.user_id = a.user_id
       LEFT JOIN job_descriptions jd ON jd.id = a.job_description_id
      WHERE a.user_id = $1 AND ($4::uuid IS NULL OR r.id = $4::uuid)
      ORDER BY a.created_at DESC
      LIMIT $2 OFFSET $3`,
    [userId, limit, offset, resumeId]
  );
  return rows;
}

async function getById(db, userId, id) {
  const { rows } = await db.query(
    `SELECT a.id, a.total_score, a.algorithm_version, a.created_at, a.jd_snapshot, a.job_description_id,
            a.ats_result, a.skill_gap, a.ai_result, a.ai_error, a.ai_error_code, a.ai_model, a.ai_attempts,
            r.id AS resume_id, r.title AS resume_title, v.id AS version_id, v.version_number,
            v.original_filename
       FROM analyses a
       JOIN resume_versions v ON v.id = a.resume_version_id AND v.user_id = a.user_id
       JOIN resumes r         ON r.id = v.resume_id AND r.user_id = a.user_id
      WHERE a.id = $1 AND a.user_id = $2`,
    [id, userId]
  );
  return rows[0] || null;
}

/**
 * Stores the outcome of an AI retry on the EXISTING analysis row. The ai_result IS NULL guard makes it
 * idempotent: if a concurrent retry already stored a result, this updates nothing (returns null).
 */
async function updateAi(db, userId, id, { aiResult, aiError, aiErrorCode, aiModel, aiAttempts }) {
  const { rows } = await db.query(
    `UPDATE analyses
        SET ai_result = $3, ai_error = $4, ai_error_code = $5, ai_model = $6, ai_attempts = $7
      WHERE id = $1 AND user_id = $2 AND ai_result IS NULL
      RETURNING id`,
    [id, userId, aiResult ? JSON.stringify(aiResult) : null, aiError || null, aiErrorCode || null, aiModel || null, aiAttempts ?? null]
  );
  return rows[0] || null;
}

async function remove(db, userId, id) {
  const { rowCount } = await db.query('DELETE FROM analyses WHERE id = $1 AND user_id = $2', [id, userId]);
  return rowCount > 0;
}

module.exports = { insert, listByUser, getById, updateAi, remove };
