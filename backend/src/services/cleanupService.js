const { safeDeleteFile } = require('../utils/fileUtils');

/**
 * Ensures the uploaded temp file is removed exactly once,
 * regardless of whether the analysis pipeline succeeded or
 * threw partway through. Safe to call multiple times.
 */
async function cleanupUploadedFile(filePath) {
  await safeDeleteFile(filePath);
}

module.exports = {
  cleanupUploadedFile,
};
