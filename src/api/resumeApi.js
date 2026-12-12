// src/api/resumeApi.js
import apiClient, { toUserError } from "./client";

/**
 * Uploads a resume PDF and runs the full pipeline on the server:
 * text extraction -> ATS scoring + skill gap -> Gemini AI -> saved to the database.
 *
 * @param {File} file - The PDF selected/dropped by the user.
 * @param {string} [jobDescription] - Pasted JD text (ignored when options.jobDescriptionId is set).
 * @param {object} [options]
 * @param {string} [options.jobDescriptionId] - Score against a saved job description.
 * @param {string} [options.resumeId] - Save this upload as a NEW VERSION of an existing resume.
 * @param {string} [options.resumeTitle] - Title for a brand-new resume.
 * @param {boolean} [options.saveFile=true] - Keep the original PDF (otherwise only the extracted text is kept).
 * @returns {Promise<object>} { success, analysisId, resume, version, algorithmVersion, ats, skillGap, ai, aiError }
 * @throws {Error} with a user-readable message.
 */
export const analyzeResume = async (file, jobDescription = "", options = {}) => {
  const formData = new FormData();
  formData.append("resume", file);
  if (options.jobDescriptionId) {
    formData.append("jobDescriptionId", options.jobDescriptionId);
  } else if (jobDescription && jobDescription.trim()) {
    formData.append("jobDescription", jobDescription.trim());
  }
  if (options.resumeId) formData.append("resumeId", options.resumeId);
  if (options.resumeTitle && options.resumeTitle.trim()) formData.append("resumeTitle", options.resumeTitle.trim());
  formData.append("saveFile", options.saveFile === false ? "false" : "true");

  try {
    const response = await apiClient.post("/resume/analyze", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    if (!response.data || response.data.success !== true) {
      throw new Error(response.data?.error || "Resume analysis failed");
    }
    return response.data;
  } catch (err) {
    throw toUserError(err, "Unexpected error analyzing resume");
  }
};

export default apiClient;
