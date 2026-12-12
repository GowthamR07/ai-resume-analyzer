const COLUMNS = 'id, email, name, title, location, preferences, retention_days, created_at';

async function create(db, { email, name, title = null, passwordHash }) {
  const { rows } = await db.query(
    `INSERT INTO users (email, name, title, password_hash) VALUES ($1, $2, $3, $4) RETURNING ${COLUMNS}`,
    [email, name, title, passwordHash]
  );
  return rows[0];
}

async function findByEmailWithHash(db, email) {
  const { rows } = await db.query(`SELECT ${COLUMNS}, password_hash FROM users WHERE email = $1`, [email]);
  return rows[0] || null;
}

async function findByIdWithHash(db, id) {
  const { rows } = await db.query(`SELECT ${COLUMNS}, password_hash FROM users WHERE id = $1`, [id]);
  return rows[0] || null;
}

async function findById(db, id) {
  const { rows } = await db.query(`SELECT ${COLUMNS} FROM users WHERE id = $1`, [id]);
  return rows[0] || null;
}

async function updateProfile(db, id, { name, title, location, preferences }) {
  const { rows } = await db.query(
    `UPDATE users SET name = $2, title = $3, location = $4, preferences = $5, updated_at = now()
      WHERE id = $1 RETURNING ${COLUMNS}`,
    [id, name, title, location, preferences]
  );
  return rows[0] || null;
}

async function setRetention(db, id, days) {
  const { rows } = await db.query(
    `UPDATE users SET retention_days = $2, updated_at = now() WHERE id = $1 RETURNING ${COLUMNS}`,
    [id, days]
  );
  return rows[0] || null;
}

async function deleteById(db, id) {
  const { rowCount } = await db.query('DELETE FROM users WHERE id = $1', [id]);
  return rowCount > 0;
}

module.exports = { create, updateProfile, findByEmailWithHash, findByIdWithHash, findById, setRetention, deleteById };
