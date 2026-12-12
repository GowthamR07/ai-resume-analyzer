const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const { requireAuth } = require('../middleware/auth');
const c = require('../controllers/jobDescriptionsController');

const router = express.Router();
router.use(requireAuth);
router.get('/', asyncHandler(c.list));
router.post('/', asyncHandler(c.create));
router.get('/:id', asyncHandler(c.get));
router.put('/:id', asyncHandler(c.update));
router.delete('/:id', asyncHandler(c.remove));
module.exports = router;
