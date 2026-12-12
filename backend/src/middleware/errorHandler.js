const multer = require('multer');

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'File is too large' });
    return res.status(400).json({ error: err.message });
  }

  if (err && err.message === 'Only PDF files are allowed') {
    return res.status(400).json({ error: err.message });
  }

  // PostgreSQL constraint violations that slipped past validation: client error, not a crash.
  if (err && err.code === '23505') return res.status(409).json({ error: 'That record already exists' });
  if (err && (err.code === '22P02' || err.code === '23514')) return res.status(400).json({ error: 'Invalid input' });

  const status = err.status || err.statusCode || 500;
  if (status >= 500) {
    // Log details server-side; never leak internal/DB error text to the client.
    console.error('[errorHandler]', err);
    return res.status(status).json({ error: 'Internal server error' });
  }
  res.status(status).json({ error: err.message || 'Request failed' });
}

module.exports = errorHandler;
