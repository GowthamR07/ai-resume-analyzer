const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getConfig } = require('../config/env');
const { withTransaction, query } = require('../config/db');
const userRepo = require('../repositories/userRepo');
const auditRepo = require('../repositories/auditRepo');
const { HttpError } = require('../utils/httpError');
const { normalizeEmail, validatePassword, cleanText } = require('../utils/validate');

// Compared against when the email is unknown so login takes about the same time either way
// (prevents learning which emails are registered from response timing).
let dummyHash = null;
async function getDummyHash() {
  if (!dummyHash) dummyHash = await bcrypt.hash('not-a-real-password', getConfig().bcryptRounds);
  return dummyHash;
}

/** Optional short text field: empty -> null, otherwise trimmed and length-limited. */
function parseOptional(raw, field, max) {
  if (raw === undefined || raw === null || (typeof raw === 'string' && !raw.trim())) return null;
  return cleanText(raw, { field, min: 1, max });
}

function signToken(userId) {
  const { jwtSecret, jwtExpiresIn } = getConfig();
  return jwt.sign({}, jwtSecret, { subject: userId, expiresIn: jwtExpiresIn, algorithm: 'HS256' });
}

function verifyToken(token) {
  const { jwtSecret } = getConfig();
  return jwt.verify(token, jwtSecret, { algorithms: ['HS256'] }); // pin the algorithm: no "alg: none" tricks
}

function publicUser(u) {
  return {
    id: u.id, email: u.email, name: u.name,
    title: u.title || '', location: u.location || '', preferences: u.preferences || [],
    retentionDays: u.retention_days, createdAt: u.created_at,
  };
}

async function register({ email, name, password, title }) {
  const cleanEmail = normalizeEmail(email);
  const cleanName = cleanText(name, { field: 'Name', min: 1, max: 80 });
  validatePassword(password);
  const cleanTitle = parseOptional(title, 'Title', 80);
  const passwordHash = await bcrypt.hash(password, getConfig().bcryptRounds);

  try {
    const user = await withTransaction(async (client) => {
      const created = await userRepo.create(client, { email: cleanEmail, name: cleanName, title: cleanTitle, passwordHash });
      await auditRepo.record(client, { userId: created.id, eventType: 'user_registered', entityType: 'user', entityId: created.id });
      return created;
    });
    return { user: publicUser(user), token: signToken(user.id) };
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'An account with this email already exists');
    throw err;
  }
}

async function login({ email, password }) {
  const cleanEmail = normalizeEmail(email);
  if (typeof password !== 'string' || !password) throw new HttpError(400, 'Password is required');

  const user = await userRepo.findByEmailWithHash({ query }, cleanEmail);
  const ok = await bcrypt.compare(password, user ? user.password_hash : await getDummyHash());
  if (!user || !ok) throw new HttpError(401, 'Invalid email or password');

  await auditRepo.record({ query }, { userId: user.id, eventType: 'user_login', entityType: 'user', entityId: user.id });
  return { user: publicUser(user), token: signToken(user.id) };
}

/** Permanently deletes the account and (by FK cascade) every resume, analysis, JD and audit row. */
async function deleteAccount(userId, password) {
  const user = await userRepo.findByIdWithHash({ query }, userId);
  if (!user) throw new HttpError(404, 'Account not found');
  if (typeof password !== 'string' || !(await bcrypt.compare(password, user.password_hash))) {
    throw new HttpError(401, 'Password is incorrect');
  }
  await userRepo.deleteById({ query }, userId);
}

module.exports = { register, login, deleteAccount, parseOptional, signToken, verifyToken, publicUser };
