const { HttpError } = require('./httpError');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const isUuid = (v) => typeof v === 'string' && UUID_RE.test(v);

/** Route params that are not UUIDs can never match a row: answer 404, not a database error. */
function requireUuid(value, what = 'Resource') {
  if (!isUuid(value)) throw new HttpError(404, `${what} not found`);
  return value;
}

function normalizeEmail(raw) {
  const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    throw new HttpError(400, 'Please enter a valid email address');
  }
  return email;
}

function validatePassword(raw) {
  if (typeof raw !== 'string' || raw.length < 8) {
    throw new HttpError(400, 'Password must be at least 8 characters');
  }
  // bcrypt only uses the first 72 BYTES; reject longer input instead of silently truncating.
  if (Buffer.byteLength(raw, 'utf8') > 72) {
    throw new HttpError(400, 'Password must be at most 72 bytes');
  }
  return raw;
}

function cleanText(raw, { field, min = 1, max }) {
  const v = typeof raw === 'string' ? raw.trim() : '';
  if (v.length < min || v.length > max) {
    throw new HttpError(400, `${field} must be between ${min} and ${max} characters`);
  }
  return v;
}

module.exports = { isUuid, requireUuid, normalizeEmail, validatePassword, cleanText };
