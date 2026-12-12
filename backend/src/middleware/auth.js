const { verifyToken } = require('../services/authService');
const userRepo = require('../repositories/userRepo');
const { query } = require('../config/db');
const { HttpError } = require('../utils/httpError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * Requires "Authorization: Bearer <jwt>". On success sets req.user = { id, email, name, retention_days }.
 * The user row is re-read so a deleted account's still-unexpired token stops working immediately.
 */
const requireAuth = asyncHandler(async (req, res, next) => {
  const header = req.get('authorization') || '';
  const match = /^Bearer (.+)$/i.exec(header);
  if (!match) throw new HttpError(401, 'Authentication required');

  let payload;
  try {
    payload = verifyToken(match[1]);
  } catch {
    throw new HttpError(401, 'Session expired or invalid. Please log in again.');
  }

  const user = await userRepo.findById({ query }, payload.sub);
  if (!user) throw new HttpError(401, 'Session expired or invalid. Please log in again.');
  req.user = user;
  next();
});

module.exports = { requireAuth };
