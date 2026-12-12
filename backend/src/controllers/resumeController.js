const { analyzeUpload } = require('../services/analysisService');
const { cleanupUploadedFile } = require('../services/cleanupService');

/**
 * POST /api/resume/analyze   (authenticated, multipart/form-data)
 * Fields: resume (PDF, required) | jobDescription (text) OR jobDescriptionId (saved JD)
 *         resumeId (add a new version to an existing resume) | resumeTitle | saveFile ("false" to not keep the PDF)
 * Pipeline: extract text -> ATS + skill gap -> Gemini -> persist (one transaction) -> response.
 * Gemini failures never block the ATS result.
 */
async function analyzeResume(req, res, next) {
  const filePath = req.file.path;
  try {
    const body = req.body || {};
    const result = await analyzeUpload({
      userId: req.user.id,
      file: req.file,
      jobDescription: body.jobDescription,
      jobDescriptionId: body.jobDescriptionId || null,
      resumeId: body.resumeId || null,
      resumeTitle: body.resumeTitle,
      saveFile: String(body.saveFile).toLowerCase() !== 'false',
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  } finally {
    // Always remove the temp upload, whether the pipeline succeeded or failed.
    await cleanupUploadedFile(filePath);
  }
}

module.exports = { analyzeResume };
