const express = require('express');
const { rateLimit } = require('express-rate-limit');
const asyncHandler = require('../utils/asyncHandler');
const { requireAuth } = require('../middleware/auth');
const c = require('../controllers/authController');
const { getConfig } = require('../config/env');

const router = express.Router();

// Brute-force protection on credential endpoints (per IP, 15-minute window).
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: getConfig().authRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
});

router.post('/register', authLimiter, asyncHandler(c.register));
router.post('/login', authLimiter, asyncHandler(c.login));
router.get('/me', requireAuth, asyncHandler(c.me));
router.patch('/me', requireAuth, asyncHandler(c.updateProfile));
router.patch('/me/retention', requireAuth, asyncHandler(c.setRetention));
router.delete('/me', requireAuth, authLimiter, asyncHandler(c.deleteAccount));
router.get('/audit', requireAuth, asyncHandler(c.auditTrail));

module.exports = router;
