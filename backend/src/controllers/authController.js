const authService = require('../services/authService');
const retentionService = require('../services/retentionService');
const auditRepo = require('../repositories/auditRepo');
const userRepo = require('../repositories/userRepo');
const { query } = require('../config/db');
const { HttpError } = require('../utils/httpError');
const { cleanText } = require('../utils/validate');

async function register(req, res) {
  const { user, token } = await authService.register(req.body || {});
  res.status(201).json({ success: true, user, token });
}

async function login(req, res) {
  const { user, token } = await authService.login(req.body || {});
  res.json({ success: true, user, token });
}

async function me(req, res) {
  res.json({ success: true, user: authService.publicUser(req.user) });
}

async function updateProfile(req, res) {
  const b = req.body || {};
  const prefs = b.preferences === undefined ? req.user.preferences : b.preferences;
  if (!Array.isArray(prefs) || prefs.length > 20 || prefs.some((t) => typeof t !== 'string' || !t.trim() || t.trim().length > 40)) {
    throw new HttpError(400, 'Preferences must be a list of up to 20 short labels (max 40 characters each)');
  }
  const user = await userRepo.updateProfile({ query }, req.user.id, {
    name: cleanText(b.name === undefined ? req.user.name : b.name, { field: 'Name', min: 1, max: 80 }),
    title: authService.parseOptional(b.title === undefined ? req.user.title : b.title, 'Title', 80),
    location: authService.parseOptional(b.location === undefined ? req.user.location : b.location, 'Location', 80),
    preferences: [...new Set(prefs.map((t) => t.trim()))],
  });
  res.json({ success: true, user: authService.publicUser(user) });
}

async function setRetention(req, res) {
  const raw = (req.body || {}).days;
  let days = null;
  if (raw !== null && raw !== undefined) {
    days = Number(raw);
    if (!Number.isInteger(days) || days < 1 || days > 3650) {
      throw new HttpError(400, 'Retention must be a whole number of days between 1 and 3650, or null to keep data until you delete it');
    }
  }
  const user = await userRepo.setRetention({ query }, req.user.id, days);
  await auditRepo.record({ query }, {
    userId: req.user.id, eventType: 'retention_changed', entityType: 'user', entityId: req.user.id, metadata: { retentionDays: days },
  });
  const purged = days ? await retentionService.purgeForUser(req.user.id, days) : null;
  res.json({ success: true, user: authService.publicUser(user), purged });
}

async function deleteAccount(req, res) {
  await authService.deleteAccount(req.user.id, (req.body || {}).password);
  res.json({ success: true });
}

async function auditTrail(req, res) {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
  const events = await auditRepo.listByUser({ query }, req.user.id, { limit, offset });
  res.json({ success: true, events });
}

module.exports = { register, login, me, updateProfile, setRetention, deleteAccount, auditTrail };
