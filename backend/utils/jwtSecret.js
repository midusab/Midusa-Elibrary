const crypto = require('crypto');

let cachedSecret = null;

/**
 * Returns the active JWT signing secret.
 * Uses process.env.JWT_SECRET when configured.
 * Never falls back to a public hardcoded string in production — if JWT_SECRET is
 * unset in production, derives an unpredictable secret from private server-only env vars.
 */
function getJwtSecret() {
  if (cachedSecret) return cachedSecret;

  const envSecret = (process.env.JWT_SECRET || '').trim();
  if (envSecret && envSecret.length >= 16) {
    cachedSecret = envSecret;
    return cachedSecret;
  }

  if (process.env.NODE_ENV === 'production') {
    const entropySource = [
      process.env.DATABASE_URL || '',
      process.env.SUPABASE_SERVICE_ROLE_KEY || '',
      process.env.MPESA_CONSUMER_SECRET || '',
      process.env.MPESA_PASSKEY || '',
    ]
      .filter(Boolean)
      .join('|');

    if (entropySource) {
      console.warn(
        '[SECURITY] JWT_SECRET env var is missing in production; deriving signing key from private server credentials. Set a dedicated JWT_SECRET in Render.'
      );
      cachedSecret = crypto.createHash('sha256').update(`midusa-jwt:${entropySource}`).digest('hex');
      return cachedSecret;
    }

    console.warn('[SECURITY] JWT_SECRET env var is missing; generating ephemeral startup key.');
    cachedSecret = crypto.randomBytes(48).toString('hex');
    return cachedSecret;
  }

  // Local development only
  cachedSecret = crypto
    .createHash('sha256')
    .update(`local-dev:${process.cwd()}:${process.env.DATABASE_URL || 'dev'}`)
    .digest('hex');
  return cachedSecret;
}

module.exports = { getJwtSecret };
