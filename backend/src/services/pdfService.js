const fs = require('fs/promises');
const pdfParse = require('pdf-parse');

/**
 * Extracts raw text from a PDF file on disk.
 * Uses async fs.readFile instead of readFileSync to avoid
 * blocking the event loop inside an async request handler.
 */
async function extractTextFromPdf(filePath) {
  const buffer = await fs.readFile(filePath);
  let data;
  try {
    data = await pdfParse(buffer);
  } catch (parseErr) {
    // A corrupt/encrypted PDF is the user's problem (422), not a server fault (500).
    const error = new Error('Could not read this PDF. It may be corrupted or password-protected.');
    error.status = 422;
    throw error;
  }

  const text = (data.text || '').trim();

  if (!text) {
    const error = new Error('Could not extract any text from the uploaded PDF');
    error.status = 422;
    throw error;
  }

  return {
    text,
    numPages: data.numpages,
    info: data.info || {},
  };
}

module.exports = {
  extractTextFromPdf,
};
