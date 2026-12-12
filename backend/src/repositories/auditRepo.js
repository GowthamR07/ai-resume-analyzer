/** Append-only audit trail. Stores ids, counts and the algorithm version, never resume content. */
async function record(db, { userId, eventType, entityType = null, entityId = null, algorithmVersion = null, metadata = {} }) {
  await db.query(
    `INSERT INTO audit_events (user_id, event_type, entity_type, entity_id, algorithm_version, metadata)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [userId, eventType, entityType, entityId, algorithmVersion, JSON.stringify(metadata)]
  );
}

async function listByUser(db, userId, { limit = 50, offset = 0 } = {}) {
  const { rows } = await db.query(
    `SELECT id, event_type, entity_type, entity_id, algorithm_version, metadata, created_at
       FROM audit_events WHERE user_id = $1
      ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
    [userId, limit, offset]
  );
  return rows;
}

module.exports = { record, listByUser };
