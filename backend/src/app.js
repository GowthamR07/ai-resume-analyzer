const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const authRoutes = require('./routes/authRoutes');
const resumeRoutes = require('./routes/resumeRoutes');
const resumesRoutes = require('./routes/resumesRoutes');
const analysesRoutes = require('./routes/analysesRoutes');
const jobDescriptionsRoutes = require('./routes/jobDescriptionsRoutes');
const errorHandler = require('./middleware/errorHandler');

/** Builds the Express app without starting a listener, so tests can drive it directly. */
function createApp() {
  const app = express();

  const uploadsDir = path.join(__dirname, '..', 'uploads');
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

  app.disable('x-powered-by');
  app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true }));

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', service: 'lumina-ai-backend' });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/resume', resumeRoutes);            // POST /analyze
  app.use('/api/resumes', resumesRoutes);          // stored resumes, versions, compare
  app.use('/api/analyses', analysesRoutes);        // history
  app.use('/api/job-descriptions', jobDescriptionsRoutes);

  app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
