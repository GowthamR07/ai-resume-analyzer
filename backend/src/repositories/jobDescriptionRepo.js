const COLUMNS = 'id, title, company, content, created_at, updated_at';

async function list(db, userId) {
  const { rows } = await db.query(
    `SELECT ${COLUMNS} FROM job_descriptions WHERE user_id = $1 ORDER BY updated_at DESC`,
    [userId]
  );
  return rows;
}

async function get(db, userId, id) {
  const { rows } = await db.query(
    `SELECT ${COLUMNS} FROM job_descriptions WHERE id = $1 AND user_id = $2`,
    [id, userId]
  );
  return rows[0] || null;
}

async function create(db, userId, { title, company, content }) {
  const { rows } = await db.query(
    `INSERT INTO job_descriptions (user_id, title, company, content) VALUES ($1, $2, $3, $4) RETURNING ${COLUMNS}`,
    [userId, title, company, content]
  );
  return rows[0];
}

async function update(db, userId, id, { title, company, content }) {
  const { rows } = await db.query(
    `UPDATE job_descriptions SET title = $3, company = $4, content = $5, updated_at = now()
      WHERE id = $1 AND user_id = $2 RETURNING ${COLUMNS}`,
    [id, userId, title, company, content]
  );
  return rows[0] || null;
}

async function remove(db, userId, id) {
  const { rowCount } = await db.query('DELETE FROM job_descriptions WHERE id = $1 AND user_id = $2', [id, userId]);
  return rowCount > 0;
}

module.exports = { list, get, create, update, remove };
