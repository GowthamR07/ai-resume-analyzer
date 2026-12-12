const fs = require('fs/promises');
const path = require('path');

const uploadsDir = path.join(__dirname, '..', '..', 'uploads');

/**
 * Deletes a file if it exists, swallowing ENOENT so cleanup
 * is idempotent and never throws for an already-removed file.
 * Also verifies the resolved path stays within the uploads
 * directory as a defense-in-depth measure.
 */
async function safeDeleteFile(filePath) {
  if (!filePath) return;

  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(uploadsDir)) {
    console.warn(`[fileUtils] Refused to delete path outside uploads dir: ${resolved}`);
    return;
  }

  try {
    await fs.unlink(resolved);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error(`[fileUtils] Failed to delete file ${resolved}:`, err);
    }
  }
}

module.exports = {
  uploadsDir,
  safeDeleteFile,
};
