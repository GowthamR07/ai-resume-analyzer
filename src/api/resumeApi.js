// src/api/resumeApi.js
import axios from "axios";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api";

const apiClient = axios.create({
  baseURL: API_BASE_URL,
});

/**
 * Uploads a resume PDF and runs the full analysis pipeline
 * (text extraction -> rule-based ATS scoring -> Gemini AI analysis).
 *
 * @param {File} file - The PDF file selected/dropped by the user.
 * @returns {Promise<{
 *   success: boolean,
 *   ats: object,
 *   ai: object | null,
 *   aiError?: string
 * }>}
 * @throws {Error} A normalized Error with a user-readable `.message`,
 *   thrown for network failures, non-2xx responses, or unexpected
 *   payload shapes. Callers should catch this and show err.message.
 */
export const analyzeResume = async (file) => {
  const formData = new FormData();
  formData.append("resume", file);

  try {
    const response = await apiClient.post("/resume/analyze", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });

    if (!response.data || response.data.success !== true) {
      throw new Error(response.data?.error || "Resume analysis failed");
    }

    return response.data;
  } catch (err) {
    // Axios error with a response from the server (4xx/5xx) - the backend
    // already sends a JSON `error` field we can surface directly.
    if (err.response) {
      const serverMessage = err.response.data?.error;
      throw new Error(serverMessage || `Request failed with status ${err.response.status}`);
    }

    // Request was made but no response received (server down, CORS, etc.)
    if (err.request) {
      throw new Error("Could not reach the server. Please check your connection and try again.");
    }

    // Something else went wrong (e.g. our own success-check threw above)
    throw new Error(err.message || "Unexpected error analyzing resume");
  }
};

export default apiClient;
