const jdRepo = require('../repositories/jobDescriptionRepo');
const auditRepo = require('../repositories/auditRepo');
const { query, withTransaction } = require('../config/db');
const { HttpError } = require('../utils/httpError');
const { requireUuid, cleanText } = require('../utils/validate');

function parse(body = {}) {
  const company = typeof body.company === 'string' && body.company.trim() ? body.company.trim() : null;
  if (company && company.length > 120) throw new HttpError(400, 'Company must be at most 120 characters');
  return {
    title: cleanText(body.title, { field: 'Title', min: 1, max: 120 }),
    company,
    content: cleanText(body.content, { field: 'Job description', min: 30, max: 5000 }),
  };
}

async function list(req, res) {
  res.json({ success: true, jobDescriptions: await jdRepo.list({ query }, req.user.id) });
}

async function get(req, res) {
  const jd = await jdRepo.get({ query }, req.user.id, requireUuid(req.params.id, 'Job description'));
  if (!jd) throw new HttpError(404, 'Job description not found');
  res.json({ success: true, jobDescription: jd });
}

async function create(req, res) {
  const data = parse(req.body);
  const jd = await withTransaction(async (client) => {
    const created = await jdRepo.create(client, req.user.id, data);
    await auditRepo.record(client, { userId: req.user.id, eventType: 'job_description_created', entityType: 'job_description', entityId: created.id });
    return created;
  });
  res.status(201).json({ success: true, jobDescription: jd });
}

async function update(req, res) {
  const id = requireUuid(req.params.id, 'Job description');
  const jd = await jdRepo.update({ query }, req.user.id, id, parse(req.body));
  if (!jd) throw new HttpError(404, 'Job description not found');
  res.json({ success: true, jobDescription: jd });
}

async function remove(req, res) {
  const id = requireUuid(req.params.id, 'Job description');
  await withTransaction(async (client) => {
    const ok = await jdRepo.remove(client, req.user.id, id);
    if (!ok) throw new HttpError(404, 'Job description not found');
    await auditRepo.record(client, { userId: req.user.id, eventType: 'job_description_deleted', entityType: 'job_description', entityId: id });
  });
  res.json({ success: true });
}

module.exports = { list, get, create, update, remove };
