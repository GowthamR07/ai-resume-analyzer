const { extractTextFromPdf } = require('../services/pdfService');
const { calculateAtsScore } = require('../services/atsService');
const { analyzeResumeWithGemini } = require('../services/geminiService');
const { cleanupUploadedFile } = require('../services/cleanupService');

/**
 * POST /api/resume/analyze
 * Pipeline: upload (multer) -> extract text -> ATS scoring -> Gemini AI
 * analysis -> cleanup temp file -> combined { ats, ai, aiError } response.
 * Gemini failures never block the ATS result.
 */
async function analyzeResume(req, res, next) {
  const filePath = req.file.path;
  const jobDescription = req.body.jobDescription || '';

  try {
    const { text } = await extractTextFromPdf(filePath);

    const ats = calculateAtsScore(text, jobDescription);
    const { ai, aiError } = await analyzeResumeWithGemini(text, jobDescription);

    res.json({
      success: true,
      ats,
      ai,
      aiError,
    });
  } catch (err) {
    next(err);
  } finally {
    // Always attempt cleanup, whether the pipeline succeeded or failed.
    await cleanupUploadedFile(filePath);
  }
}

module.exports = {
  analyzeResume,
};
