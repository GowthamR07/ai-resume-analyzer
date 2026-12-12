const express = require('express');
const upload = require('../middleware/upload');
const requireFile = require('../middleware/requireFile');
const { requireAuth } = require('../middleware/auth');
const { analyzeResume } = require('../controllers/resumeController');

const router = express.Router();

// requireAuth runs BEFORE multer so an unauthenticated request never writes a file to disk.
router.post('/analyze', requireAuth, upload.single('resume'), requireFile, analyzeResume);

module.exports = router;
