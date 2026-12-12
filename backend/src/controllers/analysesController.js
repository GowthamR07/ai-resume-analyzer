const analysisRepo = require('../repositories/analysisRepo');
const auditRepo = require('../repositories/auditRepo');
const { query, withTransaction } = require('../config/db');
const { HttpError } = require('../utils/httpError');
const { requireUuid, isUuid } = require('../utils/validate');

async function list(req, res) {
  const full = req.query.full === '1' || req.query.full === 'true';
  // "full" returns the complete JSON of each analysis (used to bootstrap the dashboard), so it is capped lower.
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), full ? 30 : 100);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
  const resumeId = isUuid(req.query.resumeId) ? req.query.resumeId : null;
  const analyses = await analysisRepo.listByUser({ query }, req.user.id, { limit, offset, resumeId, full });
  res.json({ success: true, analyses, limit, offset });
}

async function get(req, res) {
  const id = requireUuid(req.params.id, 'Analysis');
  const a = await analysisRepo.getById({ query }, req.user.id, id);
  if (!a) throw new HttpError(404, 'Analysis not found');
  res.json({ success: true, analysis: a });
}

async function retryAi(req, res) {
  const id = requireUuid(req.params.id, 'Analysis');
  const result = await require('../services/analysisService').retryAi({ userId: req.user.id, analysisId: id });
  res.json(result);
}

async function remove(req, res) {
  const id = requireUuid(req.params.id, 'Analysis');
  await withTransaction(async (client) => {
    const ok = await analysisRepo.remove(client, req.user.id, id);
    if (!ok) throw new HttpError(404, 'Analysis not found');
    await auditRepo.record(client, { userId: req.user.id, eventType: 'analysis_deleted', entityType: 'analysis', entityId: id });
  });
  res.json({ success: true });
}

module.exports = { list, get, retryAi, remove };
