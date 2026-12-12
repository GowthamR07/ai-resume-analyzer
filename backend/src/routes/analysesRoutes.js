const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const { requireAuth } = require('../middleware/auth');
const c = require('../controllers/analysesController');

const router = express.Router();
router.use(requireAuth);
router.get('/', asyncHandler(c.list));
router.get('/:id', asyncHandler(c.get));
router.post('/:id/retry-ai', asyncHandler(c.retryAi));
router.delete('/:id', asyncHandler(c.remove));
module.exports = router;
