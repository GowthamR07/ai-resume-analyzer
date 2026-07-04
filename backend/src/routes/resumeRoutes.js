const express = require('express');
const upload = require('../middleware/upload');
const requireFile = require('../middleware/requireFile');
const { analyzeResume } = require('../controllers/resumeController');

const router = express.Router();

router.post(
  '/analyze',
  upload.single('resume'),
  requireFile,
  analyzeResume
);

module.exports = router;
