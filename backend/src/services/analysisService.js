/**
 * Orchestrates one analysis: score (ATS + skill gap) -> Gemini -> persist, atomically.
 *
 * Transaction boundary: the slow Gemini call happens BEFORE the transaction so a database
 * connection is never held open for ~20 seconds. Persisting (resume + version + analysis +
 * audit) then happens in ONE transaction: it all commits or none of it does.
 */
const crypto = require('crypto');
const path = require('path');
const fs = require('fs/promises');
const { withTransaction, query } = require('../config/db');
const { extractTextFromPdf } = require('./pdfService');
const { calculateAtsScore, ATS_ALGORITHM_VERSION } = require('./atsService');
const { analyzeSkillGap } = require('./skillGapService');
const { analyzeResumeWithGemini } = require('./geminiService');
const resumeRepo = require('../repositories/resumeRepo');
const analysisRepo = require('../repositories/analysisRepo');
const jdRepo = require('../repositories/jobDescriptionRepo');
const auditRepo = require('../repositories/auditRepo');
const { HttpError } = require('../utils/httpError');
const { isUuid } = require('../utils/validate');

const JD_MAX_LENGTH = 5000;

function sanitizeFilename(name) {
  const base = path.basename(String(name || 'resume.pdf')).replace(/[^A-Za-z0-9._ -]/g, '_').slice(0, 200);
  return base || 'resume.pdf';
}

function defaultTitle(filename) {
  return filename.replace(/\.pdf$/i, '').trim().slice(0, 120) || 'Resume';
}

/** Resolves the JD to score against: a saved one (by id, ownership-checked) or ad-hoc text. */
async function resolveJobDescription(userId, { jobDescription, jobDescriptionId }) {
  if (jobDescriptionId) {
    if (!isUuid(jobDescriptionId)) throw new HttpError(404, 'Job description not found');
    const jd = await jdRepo.get({ query }, userId, jobDescriptionId);
    if (!jd) throw new HttpError(404, 'Job description not found');
    return { text: jd.content, id: jd.id };
  }
  const text = typeof jobDescription === 'string' ? jobDescription.trim().slice(0, JD_MAX_LENGTH) : '';
  return { text, id: null };
}

/** Pure computation shared by upload and re-analysis. Gemini failures never block the ATS result. */
async function computeAnalysis(resumeText, jdText) {
  const ats = calculateAtsScore(resumeText, jdText);
  const skillGap = analyzeSkillGap(resumeText, jdText);
  const { ai, aiError, aiErrorCode, aiModel, aiAttempts } = await analyzeResumeWithGemini(resumeText, jdText);
  return { ats, skillGap, ai, aiError, aiErrorCode, aiModel, aiAttempts };
}

function buildResponse({ analysis, resume, version, isNewVersion, jdId, computed }) {
  return {
    success: true,
    analysisId: analysis.id,
    createdAt: analysis.created_at,
    algorithmVersion: ATS_ALGORITHM_VERSION,
    resume: { id: resume.id, title: resume.title },
    version: { id: version.id, versionNumber: version.version_number, isNew: isNewVersion },
    jobDescriptionId: jdId,
    ats: computed.ats,
    skillGap: computed.skillGap,
    ai: computed.ai,
    aiError: computed.aiError,
    aiErrorCode: computed.aiErrorCode || null,
    aiModel: computed.aiModel || null,
  };
}

async function persistAnalysis(client, { userId, resume, version, isNewVersion, jd, computed }) {
  const analysis = await analysisRepo.insert(client, {
    userId,
    resumeVersionId: version.id,
    jobDescriptionId: jd.id,
    jdSnapshot: jd.text || null,
    algorithmVersion: ATS_ALGORITHM_VERSION,
    totalScore: computed.ats.totalScore,
    atsResult: computed.ats,
    skillGap: computed.skillGap,
    aiResult: computed.ai,
    aiError: computed.aiError || null,
    aiErrorCode: computed.aiErrorCode || null,
    aiModel: computed.aiModel || null,
    aiAttempts: computed.aiAttempts ?? null,
  });
  await resumeRepo.touch(client, resume.id);
  await auditRepo.record(client, {
    userId,
    eventType: 'analysis_created',
    entityType: 'analysis',
    entityId: analysis.id,
    algorithmVersion: ATS_ALGORITHM_VERSION,
    metadata: {
      resumeId: resume.id,
      versionNumber: version.version_number,
      newVersion: isNewVersion,
      totalScore: computed.ats.totalScore,
      jdMode: Boolean(jd.text),
      aiAvailable: Boolean(computed.ai),
      aiErrorCode: computed.aiErrorCode || null,
      aiModel: computed.aiModel || null,
    },
  });
  return analysis;
}

/** Upload path: new resume, or a new version of an existing resume (resumeId). */
async function analyzeUpload({ userId, file, jobDescription, jobDescriptionId, resumeId, resumeTitle, saveFile }) {
  // Fail fast on bad references before doing expensive work.
  if (resumeId) {
    if (!isUuid(resumeId) || !(await resumeRepo.getById({ query }, userId, resumeId))) {
      throw new HttpError(404, 'Resume not found');
    }
  }
  const jd = await resolveJobDescription(userId, { jobDescription, jobDescriptionId });

  const { text } = await extractTextFromPdf(file.path);
  const computed = await computeAnalysis(text, jd.text);

  const buffer = saveFile ? await fs.readFile(file.path) : null;
  const filename = sanitizeFilename(file.originalname);
  const contentHash = crypto.createHash('sha256').update(text).digest('hex');
  const title = (typeof resumeTitle === 'string' && resumeTitle.trim().slice(0, 120)) || defaultTitle(filename);

  return withTransaction(async (client) => {
    let resume;
    if (resumeId) {
      resume = await resumeRepo.lockById(client, userId, resumeId);
      if (!resume) throw new HttpError(404, 'Resume not found');
    } else {
      resume = await resumeRepo.create(client, { userId, title });
    }

    const latest = await resumeRepo.latestVersion(client, resume.id);
    let version;
    let isNewVersion;
    if (latest && latest.content_hash === contentHash) {
      // Identical text to the newest version: do not create a duplicate version.
      version = { id: latest.id, version_number: latest.version_number };
      isNewVersion = false;
    } else {
      version = await resumeRepo.insertVersion(client, {
        resumeId: resume.id,
        userId,
        versionNumber: (latest ? latest.version_number : 0) + 1,
        originalFilename: filename,
        fileSize: file.size,
        contentHash,
        wordCount: text.split(/\s+/).filter(Boolean).length,
        extractedText: text,
        fileData: buffer,
      });
      isNewVersion = true;
      await auditRepo.record(client, {
        userId,
        eventType: 'resume_version_created',
        entityType: 'resume_version',
        entityId: version.id,
        metadata: { resumeId: resume.id, versionNumber: version.version_number, fileStored: Boolean(buffer) },
      });
    }

    const analysis = await persistAnalysis(client, { userId, resume, version, isNewVersion, jd, computed });
    return buildResponse({ analysis, resume, version, isNewVersion, jdId: jd.id, computed });
  });
}

/** Re-scores an already-stored version (e.g. against a different saved JD) without re-uploading. */
async function reanalyzeVersion({ userId, resumeId, versionId, jobDescription, jobDescriptionId }) {
  const resume = await resumeRepo.getById({ query }, userId, resumeId);
  const version = resume && (await resumeRepo.getVersion({ query }, userId, resumeId, versionId, { withText: true }));
  if (!resume || !version) throw new HttpError(404, 'Resume version not found');

  const jd = await resolveJobDescription(userId, { jobDescription, jobDescriptionId });
  const computed = await computeAnalysis(version.extracted_text, jd.text);

  return withTransaction(async (client) => {
    const locked = await resumeRepo.lockById(client, userId, resumeId);
    const stillThere = locked && (await resumeRepo.getVersion(client, userId, resumeId, versionId));
    if (!stillThere) throw new HttpError(404, 'Resume version not found'); // deleted while Gemini was running
    const analysis = await persistAnalysis(client, {
      userId, resume, version: { id: version.id, version_number: version.version_number }, isNewVersion: false, jd, computed,
    });
    return buildResponse({
      analysis, resume, version: { id: version.id, version_number: version.version_number },
      isNewVersion: false, jdId: jd.id, computed,
    });
  });
}

const aiInFlight = new Map(); // analysisId -> Promise, so a double click does not call Gemini twice

function storedResponse(a) {
  return {
    success: true,
    analysisId: a.id,
    createdAt: a.created_at,
    algorithmVersion: a.algorithm_version,
    resume: { id: a.resume_id, title: a.resume_title },
    version: { id: a.version_id, versionNumber: a.version_number },
    jobDescriptionId: a.job_description_id || null,
    ats: a.ats_result,
    skillGap: a.skill_gap || null,
    ai: a.ai_result || null,
    aiError: a.ai_error || null,
    aiErrorCode: a.ai_error_code || null,
    aiModel: a.ai_model || null,
  };
}

/**
 * Retries ONLY the AI part of an existing analysis (same row, same ATS score, same version).
 * No new analysis or version row is ever created; if the analysis already has an AI result nothing is called.
 */
async function retryAi({ userId, analysisId }) {
  const existing = await analysisRepo.getById({ query }, userId, analysisId);
  if (!existing) throw new HttpError(404, 'Analysis not found');
  if (existing.ai_result) return { ...storedResponse(existing), retried: false };

  const key = `${userId}:${analysisId}`;
  if (!aiInFlight.has(key)) {
    const job = (async () => {
      const version = await resumeRepo.getVersion({ query }, userId, existing.resume_id, existing.version_id, { withText: true });
      if (!version) throw new HttpError(404, 'Resume version not found');
      // Same inputs as the original analysis: the stored text and the JD snapshot used at the time.
      const result = await analyzeResumeWithGemini(version.extracted_text, existing.jd_snapshot || '');
      return withTransaction(async (client) => {
        const updated = await analysisRepo.updateAi(client, userId, analysisId, {
          aiResult: result.ai, aiError: result.aiError, aiErrorCode: result.aiErrorCode,
          aiModel: result.aiModel, aiAttempts: result.aiAttempts,
        });
        if (updated) {
          await auditRepo.record(client, {
            userId, eventType: 'ai_retry', entityType: 'analysis', entityId: analysisId,
            metadata: { success: Boolean(result.ai), aiErrorCode: result.aiErrorCode, aiModel: result.aiModel, attempts: result.aiAttempts },
          });
        }
      });
    })().finally(() => aiInFlight.delete(key));
    aiInFlight.set(key, job);
  }
  await aiInFlight.get(key);

  const fresh = await analysisRepo.getById({ query }, userId, analysisId);
  if (!fresh) throw new HttpError(404, 'Analysis not found'); // deleted while the AI call was running
  return { ...storedResponse(fresh), retried: true };
}

module.exports = { analyzeUpload, reanalyzeVersion, retryAi, resolveJobDescription, computeAnalysis, JD_MAX_LENGTH };
