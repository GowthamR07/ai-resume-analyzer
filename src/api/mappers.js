// Maps a stored analysis row (GET /analyses/:id or ?full=1) to the shape the result screens
// already consume ({ ats, ai, aiError, skillGap, ... } — same as a fresh POST /resume/analyze response).
export const analysisToResumeData = (a) => ({
  success: true,
  analysisId: a.id,
  createdAt: a.created_at,
  algorithmVersion: a.algorithm_version,
  resume: a.resume_id ? { id: a.resume_id, title: a.resume_title } : undefined,
  version: a.version_id ? { id: a.version_id, versionNumber: a.version_number } : undefined,
  jobDescriptionId: a.job_description_id || null,
  ats: a.ats_result,
  skillGap: a.skill_gap || null,
  ai: a.ai_result || null,
  aiError: a.ai_error || null,
  aiErrorCode: a.ai_error_code || null,
  aiModel: a.ai_model || null,
});
