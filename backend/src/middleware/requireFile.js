/**
 * Guards routes that require a file to have been uploaded by Multer.
 * Extracted from duplicated inline checks in the controller.
 */
function requireFile(req, res, next) {
  if (!req.file) {
    return res.status(400).json({ error: 'No resume file was uploaded' });
  }
  next();
}

module.exports = requireFile;
