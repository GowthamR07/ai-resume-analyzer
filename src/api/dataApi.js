import apiClient, { call } from "./client";

// ── Job descriptions ──────────────────────────────────────────────────────────
export const listJobDescriptions = async () => (await call(apiClient.get("/job-descriptions"))).jobDescriptions;
export const createJobDescription = async (jd) => (await call(apiClient.post("/job-descriptions", jd))).jobDescription;
export const updateJobDescription = async (id, jd) => (await call(apiClient.put(`/job-descriptions/${id}`, jd))).jobDescription;
export const deleteJobDescription = (id) => call(apiClient.delete(`/job-descriptions/${id}`));

// ── Resumes and versions ──────────────────────────────────────────────────────
export const listResumes = async () => (await call(apiClient.get("/resumes"))).resumes;
export const getResume = (id) => call(apiClient.get(`/resumes/${id}`)); // { resume, versions }
export const renameResume = async (id, title) => (await call(apiClient.patch(`/resumes/${id}`, { title }))).resume;
export const deleteResume = (id) => call(apiClient.delete(`/resumes/${id}`));
export const deleteVersion = (resumeId, versionId) => call(apiClient.delete(`/resumes/${resumeId}/versions/${versionId}`));

export const compareVersions = (resumeId, fromId, toId, jobDescriptionId) =>
  call(apiClient.get(`/resumes/${resumeId}/compare`, { params: { from: fromId, to: toId, jobDescriptionId } }));

/** Re-scores a stored version against another JD (saved id or pasted text) without re-uploading. */
export const reanalyzeVersion = (resumeId, versionId, { jobDescriptionId, jobDescription } = {}) =>
  call(apiClient.post(`/resumes/${resumeId}/versions/${versionId}/analyze`, { jobDescriptionId, jobDescription }));

/** Downloads the stored PDF (needs the auth header, so a plain <a href> cannot be used). */
export const downloadVersionFile = async (resumeId, versionId, filename) => {
  let res;
  try {
    res = await apiClient.get(`/resumes/${resumeId}/versions/${versionId}/file`, { responseType: "blob" });
  } catch (err) {
    const text = err.response?.data instanceof Blob ? await err.response.data.text() : "";
    let message = "Could not download this file.";
    try { message = JSON.parse(text).error || message; } catch { /* keep default */ }
    throw new Error(message, { cause: err });
  }
  const url = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename || "resume.pdf";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

// ── Analyses (history) ────────────────────────────────────────────────────────
export const listAnalyses = (params = {}) => call(apiClient.get("/analyses", { params }));
export const getAnalysis = async (id) => (await call(apiClient.get(`/analyses/${id}`))).analysis;
export const deleteAnalysis = (id) => call(apiClient.delete(`/analyses/${id}`));

/** Re-runs only the AI part of an existing analysis (same record; never creates a new one). */
export const retryAiAnalysis = (analysisId) => call(apiClient.post(`/analyses/${analysisId}/retry-ai`));
