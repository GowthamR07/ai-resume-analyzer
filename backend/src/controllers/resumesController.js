const resumeRepo = require('../repositories/resumeRepo');
const jdRepo = require('../repositories/jobDescriptionRepo');
const auditRepo = require('../repositories/auditRepo');
const { query, withTransaction } = require('../config/db');
const { reanalyzeVersion } = require('../services/analysisService');
const { compareResumeVersions } = require('../services/versionCompareService');
const { HttpError } = require('../utils/httpError');
const { requireUuid, cleanText } = require('../utils/validate');

async function list(req, res) {
  res.json({ success: true, resumes: await resumeRepo.listByUser({ query }, req.user.id) });
}

async function get(req, res) {
  const id = requireUuid(req.params.id, 'Resume');
  const resume = await resumeRepo.getById({ query }, req.user.id, id);
  if (!resume) throw new HttpError(404, 'Resume not found');
  const versions = await resumeRepo.listVersions({ query }, req.user.id, id);
  res.json({ success: true, resume, versions });
}

async function rename(req, res) {
  const id = requireUuid(req.params.id, 'Resume');
  const title = cleanText((req.body || {}).title, { field: 'Title', min: 1, max: 120 });
  const resume = await resumeRepo.rename({ query }, req.user.id, id, title);
  if (!resume) throw new HttpError(404, 'Resume not found');
  res.json({ success: true, resume });
}

/** Deletes the resume with all its versions, stored files and analyses (FK cascade), plus an audit event, atomically. */
async function remove(req, res) {
  const id = requireUuid(req.params.id, 'Resume');
  await withTransaction(async (client) => {
    const ok = await resumeRepo.remove(client, req.user.id, id);
    if (!ok) throw new HttpError(404, 'Resume not found');
    await auditRepo.record(client, { userId: req.user.id, eventType: 'resume_deleted', entityType: 'resume', entityId: id });
  });
  res.json({ success: true });
}

/** Deletes one version; if it was the last one the now-empty resume is deleted too. */
async function removeVersion(req, res) {
  const resumeId = requireUuid(req.params.id, 'Resume');
  const versionId = requireUuid(req.params.versionId, 'Version');
  const out = await withTransaction(async (client) => {
    const ok = await resumeRepo.removeVersion(client, req.user.id, resumeId, versionId);
    if (!ok) throw new HttpError(404, 'Resume version not found');
    let resumeDeleted = false;
    if ((await resumeRepo.countVersions(client, resumeId)) === 0) {
      await resumeRepo.remove(client, req.user.id, resumeId);
      resumeDeleted = true;
    }
    await auditRepo.record(client, {
      userId: req.user.id, eventType: 'resume_version_deleted', entityType: 'resume_version', entityId: versionId,
      metadata: { resumeId, resumeDeleted },
    });
    return { resumeDeleted };
  });
  res.json({ success: true, ...out });
}

async function downloadFile(req, res) {
  const resumeId = requireUuid(req.params.id, 'Resume');
  const versionId = requireUuid(req.params.versionId, 'Version');
  const v = await resumeRepo.getVersion({ query }, req.user.id, resumeId, versionId, { withFile: true });
  if (!v) throw new HttpError(404, 'Resume version not found');
  if (!v.file_data) throw new HttpError(404, 'The original PDF was not stored for this version');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${v.original_filename.replace(/"/g, '')}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(v.file_data);
}

async function reanalyze(req, res) {
  const resumeId = requireUuid(req.params.id, 'Resume');
  const versionId = requireUuid(req.params.versionId, 'Version');
  const body = req.body || {};
  const result = await reanalyzeVersion({
    userId: req.user.id, resumeId, versionId,
    jobDescription: body.jobDescription, jobDescriptionId: body.jobDescriptionId || null,
  });
  res.status(201).json(result);
}

/** GET /api/resumes/:id/compare?from=<versionId>&to=<versionId>[&jobDescriptionId=<id>] */
async function compare(req, res) {
  const resumeId = requireUuid(req.params.id, 'Resume');
  const fromId = requireUuid(req.query.from, 'Version');
  const toId = requireUuid(req.query.to, 'Version');

  const [from, to] = await Promise.all([
    resumeRepo.getVersion({ query }, req.user.id, resumeId, fromId, { withText: true }),
    resumeRepo.getVersion({ query }, req.user.id, resumeId, toId, { withText: true }),
  ]);
  if (!from || !to) throw new HttpError(404, 'Resume version not found');

  let jdText = '';
  if (req.query.jobDescriptionId) {
    const jd = await jdRepo.get({ query }, req.user.id, requireUuid(req.query.jobDescriptionId, 'Job description'));
    if (!jd) throw new HttpError(404, 'Job description not found');
    jdText = jd.content;
  }

  const result = compareResumeVersions(from.extracted_text, to.extracted_text, jdText);
  res.json({
    success: true,
    from: { id: from.id, versionNumber: from.version_number, createdAt: from.created_at },
    to: { id: to.id, versionNumber: to.version_number, createdAt: to.created_at },
    comparison: result,
  });
}

module.exports = { list, get, rename, remove, removeVersion, downloadFile, reanalyze, compare };
