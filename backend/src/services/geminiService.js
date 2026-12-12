/**
 * geminiService.js
 * Structured resume analysis with Google Gemini.
 *
 * Reliability design:
 *  - every call is classified (geminiErrors.js): temporary errors (503/500/502/504, per-minute 429,
 *    timeouts, network resets, empty or malformed output) are retried with capped exponential
 *    backoff + jitter; permanent errors (invalid key, exhausted quota, unknown model, bad request,
 *    safety block) fail immediately and are never retried
 *  - a per-attempt timeout and an overall time budget bound the worst case
 *  - optional fallback models (GEMINI_FALLBACK_MODELS) are tried only after the primary model fails
 *    with a retryable error or is not found; the model that actually answered is returned and stored
 *  - the result is validated; an empty or structurally useless answer is a failure, never "success"
 *  - the function never throws and never returns fabricated content: on failure ai is null and an
 *    error code + safe message are returned so the caller can store/show an honest failure state
 *  - logs contain model, attempt, status and error code only: no API key and no resume/JD text
 */

const { getGeminiConfig, getClient } = require('../config/gemini');
const { classifyError, messageFor, redact, AiError } = require('./geminiErrors');

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    overallImpression: { type: 'string' },
    strengths: {
      type: 'array',
      items: { type: 'string' },
    },
    weaknesses: {
      type: 'array',
      items: { type: 'string' },
    },
    suggestions: {
      type: 'array',
      items: { type: 'string' },
    },
    recommendedRoles: {
      type: 'array',
      items: { type: 'string' },
    },
    skillsToLearn: {
      type: 'array',
      items: { type: 'string' },
    },
    projectImprovements: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: [
    'overallImpression',
    'strengths',
    'weaknesses',
    'suggestions',
    'recommendedRoles',
    'skillsToLearn',
    'projectImprovements',
  ],
};

// ─── Prompt builder ───────────────────────────────────────────────────────────
function buildPrompt(resumeText, jobDescription, promptCharLimit) {
  const truncatedResume = resumeText.slice(0, promptCharLimit);
  const hasJD = Boolean(jobDescription && jobDescription.trim());
  const truncatedJD = hasJD ? jobDescription.trim().slice(0, 3000) : '';

  let prompt;

  if (hasJD) {
    prompt = `You are an expert technical recruiter and career coach evaluating a candidate specifically for the role described below.

Job Description:
"""
${truncatedJD}
"""

Candidate Resume:
"""
${truncatedResume}
"""

Evaluate the resume against the job description. Every field must be tailored to this specific role.

Instructions:
- overallImpression: 2-3 sentences on how well this candidate fits the specific role. Explicitly name the role or key requirements.
- strengths: Up to 6 concrete strengths directly relevant to this job description. For each, cite what in the resume demonstrates it.
- weaknesses: Up to 6 specific gaps between the resume and the job requirements. Be direct about what is missing or insufficient for THIS role.
- suggestions: Up to 6 actionable improvements to better target THIS role (e.g. "Add Kubernetes experience — the JD requires container orchestration", "Quantify the impact of your Node.js work with metrics").
- recommendedRoles: 3-5 specific job titles (not departments) this candidate should target based on their background and this JD. Include the applied role if they are a strong fit.
- skillsToLearn: 3-6 specific technical skills or tools the candidate should learn to become a stronger fit for this role and similar roles.
- projectImprovements: 2-4 concrete suggestions to make existing projects more impressive or relevant to this role (e.g. "Add a CI/CD pipeline to your Node.js project", "Deploy your ML model and add an API endpoint to demonstrate production readiness").`;
  } else {
    prompt = `You are an expert resume reviewer and career coach. Analyze the following resume and provide structured, actionable feedback.

Resume:
"""
${truncatedResume}
"""

Instructions:
- overallImpression: 2-3 sentences on the resume's overall quality, presentation, and market readiness.
- strengths: Up to 6 genuine strengths — specific skills, clear structure, strong achievements, notable projects.
- weaknesses: Up to 6 concrete areas for improvement — what is missing, unclear, or weak.
- suggestions: Up to 6 specific, actionable changes (e.g. "Add quantifiable metrics to your experience bullets", "Include a skills section with technologies used", "Add a GitHub link or portfolio URL").
- recommendedRoles: Based solely on the resume content, 3-5 specific job titles this candidate is best positioned to apply for right now.
- skillsToLearn: 3-6 specific technical skills or tools the candidate should learn based on their current background and target roles.
- projectImprovements: 2-4 concrete suggestions to make existing projects more impressive to recruiters (e.g. "Add a live demo link", "Include performance metrics", "Write a clear README with setup instructions").`;
  }

  prompt += `

IMPORTANT: Respond only with a valid JSON object — no markdown fences, no preamble, no trailing text.
{
  "overallImpression": "string",
  "strengths": ["string"],
  "weaknesses": ["string"],
  "suggestions": ["string"],
  "recommendedRoles": ["string"],
  "skillsToLearn": ["string"],
  "projectImprovements": ["string"]
}`;

  return prompt;
}

// ─── Validation ───────────────────────────────────────────────────────────────
const LIST_FIELDS = ['strengths', 'weaknesses', 'suggestions', 'recommendedRoles', 'skillsToLearn', 'projectImprovements'];
const MAX_ITEMS = 12;
const MAX_ITEM_CHARS = 1000;

function cleanList(value) {
  const items = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
  return items
    .filter((x) => typeof x === 'string')
    .map((x) => x.trim().slice(0, MAX_ITEM_CHARS))
    .filter(Boolean)
    .slice(0, MAX_ITEMS);
}

/** Returns the normalised result, or null if it is not a usable analysis. */
function validateAiResult(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const out = {
    overallImpression: typeof parsed.overallImpression === 'string' ? parsed.overallImpression.trim().slice(0, 3000) : '',
  };
  for (const f of LIST_FIELDS) out[f] = cleanList(parsed[f]);
  // A usable analysis needs a summary and at least strengths, weaknesses, suggestions and roles.
  const usable = out.overallImpression && out.strengths.length && out.weaknesses.length
    && out.suggestions.length && out.recommendedRoles.length;
  return usable ? out : null;
}

function parseModelText(rawText) {
  const clean = rawText.replace(/^\s*```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  return JSON.parse(clean);
}

// ─── One attempt ──────────────────────────────────────────────────────────────
async function attemptOnce(client, cfg, model, prompt, deadlineAt) {
  const controller = new AbortController();
  const remaining = Math.max(deadlineAt - Date.now(), 1);
  const timer = setTimeout(() => controller.abort(), Math.min(cfg.timeoutMs, remaining));
  try {
    const response = await client.models.generateContent({
      model,
      contents: prompt,
      config: { responseMimeType: 'application/json', responseSchema: RESPONSE_SCHEMA, abortSignal: controller.signal },
    });
    if (response && response.promptFeedback && response.promptFeedback.blockReason) throw new AiError('AI_BLOCKED');
    const rawText = (response && response.text) || '';
    if (!rawText.trim()) throw new AiError('AI_EMPTY_RESPONSE');
    let parsed;
    try {
      parsed = parseModelText(rawText);
    } catch {
      throw new AiError('AI_INVALID_RESPONSE');
    }
    const valid = validateAiResult(parsed);
    if (!valid) throw new AiError('AI_INVALID_RESPONSE');
    return valid;
  } finally {
    clearTimeout(timer);
  }
}

function backoffMs(cfg, attempt, retryAfterMs) {
  const exp = Math.min(cfg.retryMaxMs, cfg.retryBaseMs * 2 ** (attempt - 1));
  const jittered = Math.round(exp * (0.5 + Math.random() * 0.5));
  return retryAfterMs ? Math.max(jittered, retryAfterMs) : jittered;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (level, msg) => console[level](`[gemini] ${msg}`);

// ─── Public API ───────────────────────────────────────────────────────────────
/**
 * @returns {Promise<{ ai: object|null, aiError: string|null, aiErrorCode: string|null,
 *                     aiModel: string|null, aiAttempts: number }>}
 */
async function analyzeResumeWithGemini(resumeText, jobDescription = '') {
  const cfg = getGeminiConfig();
  const fail = (code, attempts = 0, model = null) => ({ ai: null, aiError: messageFor(code), aiErrorCode: code, aiModel: model, aiAttempts: attempts });

  if (!cfg.apiKey) {
    log('warn', 'GEMINI_API_KEY is not set; skipping AI analysis');
    return fail('AI_NOT_CONFIGURED');
  }
  if (!resumeText || resumeText.trim().length < 50) return fail('AI_TOO_SHORT');

  const client = getClient(cfg);
  const prompt = buildPrompt(resumeText, jobDescription, cfg.promptCharLimit);
  const models = [cfg.model, ...cfg.fallbackModels];
  const deadlineAt = Date.now() + cfg.totalBudgetMs;
  let attempts = 0;
  let last = { code: 'AI_UNKNOWN' };

  for (let m = 0; m < models.length; m += 1) {
    const model = models[m];
    for (let attempt = 1; attempt <= cfg.maxAttempts; attempt += 1) {
      attempts += 1;
      try {
        const ai = await attemptOnce(client, cfg, model, prompt, deadlineAt);
        if (m > 0) log('warn', `primary model ${models[0]} failed (${last.code}); answered by fallback model ${model}`);
        log('info', `ok model=${model} attempts=${attempts}`);
        return { ai, aiError: null, aiErrorCode: null, aiModel: model, aiAttempts: attempts };
      } catch (err) {
        const c = classifyError(err);
        last = { ...c, model };
        log('warn', `attempt=${attempt}/${cfg.maxAttempts} model=${model} code=${c.code} status=${c.status || '-'} detail="${redact(err && err.message)}"`);

        if (!c.retryable) break;                       // permanent for this model: stop retrying it
        if (attempt === cfg.maxAttempts) break;        // out of attempts for this model
        const wait = backoffMs(cfg, attempt, c.retryAfterMs);
        if (c.retryAfterMs && c.retryAfterMs > cfg.retryMaxMs) break; // server asked for a longer wait than we allow
        if (Date.now() + wait >= deadlineAt) break;    // no time left in the overall budget
        await sleep(wait);
      }
    }
    // Move to the next model only when this one failed temporarily or does not exist.
    const tryNext = last.retryable || last.code === 'AI_MODEL_NOT_FOUND';
    if (!tryNext || Date.now() >= deadlineAt) break;
  }

  log('error', `giving up after ${attempts} attempt(s): code=${last.code}`);
  return fail(last.code, attempts, last.model || null);
}

module.exports = { analyzeResumeWithGemini, validateAiResult, buildPrompt };
