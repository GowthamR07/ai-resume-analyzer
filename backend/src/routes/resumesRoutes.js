const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const { requireAuth } = require('../middleware/auth');
const c = require('../controllers/resumesController');

const router = express.Router();
router.use(requireAuth);

router.get('/', asyncHandler(c.list));
router.get('/:id', asyncHandler(c.get));
router.patch('/:id', asyncHandler(c.rename));
router.delete('/:id', asyncHandler(c.remove));
router.get('/:id/compare', asyncHandler(c.compare));
router.delete('/:id/versions/:versionId', asyncHandler(c.removeVersion));
router.get('/:id/versions/:versionId/file', asyncHandler(c.downloadFile));
router.post('/:id/versions/:versionId/analyze', asyncHandler(c.reanalyze));

module.exports = router;
