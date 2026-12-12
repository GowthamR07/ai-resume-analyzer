/**
 * Central, validated access to environment configuration.
 * Secrets are read from the environment only; nothing is hardcoded.
 */

function requireEnv(name) {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable: ${name}. See backend/.env.example.`);
  }
  return value.trim();
}

function getDatabaseUrl() {
  return requireEnv('DATABASE_URL');
}

function getJwtSecret() {
  const secret = requireEnv('JWT_SECRET');
  if (secret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters. Generate one with: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"');
  }
  return secret;
}

function getConfig() {
  return {
    databaseUrl: getDatabaseUrl(),
    databaseSsl: process.env.DATABASE_SSL === 'true',
    jwtSecret: getJwtSecret(),
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
    bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS, 10) || 12,
    authRateLimitMax: parseInt(process.env.AUTH_RATE_LIMIT_MAX, 10) || 20,
    retentionSweepMinutes: parseInt(process.env.RETENTION_SWEEP_MINUTES, 10) || 360,
  };
}

module.exports = { getConfig, getDatabaseUrl, getJwtSecret, requireEnv };
