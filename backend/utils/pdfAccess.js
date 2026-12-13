const crypto = require('crypto');
const { supabase } = require('../config/database');
const { getJwtSecret } = require('./jwtSecret');

const SIGNED_URL_TTL_SECONDS = 15 * 60; // 15 minutes

function signFileDownloadToken(fileId, expiresAtUnix) {
  return crypto
    .createHmac('sha256', getJwtSecret())
    .update(`pdf-download:${fileId}:${expiresAtUnix}`)
    .digest('hex');
}

function verifyFileDownloadToken(fileId, expRaw, sigRaw) {
  if (!fileId || !expRaw || !sigRaw) return false;
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const expected = signFileDownloadToken(fileId, exp);
  try {
    const a = Buffer.from(String(sigRaw), 'utf8');
    const b = Buffer.from(expected, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

const GUEST_ORDER_TOKEN_TTL_SECONDS = 24 * 60 * 60; // 24 hours

/**
 * Issues a 24-hour HMAC-signed guest access token bound strictly to a single order ID.
 * Enables secure Guest M-Pesa Express polling, instant PDF download, and optional post-purchase claim.
 */
function signGuestOrderToken(orderId, ttlSeconds = GUEST_ORDER_TOKEN_TTL_SECONDS) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = crypto
    .createHmac('sha256', getJwtSecret())
    .update(`guest-order:${orderId}:${exp}`)
    .digest('hex');
  return `${exp}.${sig}`;
}

function verifyGuestOrderToken(orderId, rawToken) {
  if (!orderId || !rawToken || typeof rawToken !== 'string') return false;
  const parts = rawToken.trim().split('.');
  if (parts.length !== 2) return false;
  const exp = Number(parts[0]);
  const sigRaw = parts[1];
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000) || !sigRaw) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', getJwtSecret())
    .update(`guest-order:${orderId}:${exp}`)
    .digest('hex');
  try {
    const a = Buffer.from(sigRaw, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/**
 * Converts a stored PDF URL (Supabase Storage or /api/upload/file/:id) into a
 * short-lived (15-minute) cryptographically signed download URL so links cannot
 * be permanently shared with non-buyers.
 */
async function resolveSignedPdfUrl(rawPdfUrl, ttlSeconds = SIGNED_URL_TTL_SECONDS) {
  if (!rawPdfUrl || typeof rawPdfUrl !== 'string') return '';
  const trimmed = rawPdfUrl.trim();
  if (!trimmed) return '';

  // 1. Supabase Storage URL -> issue short-lived signed URL (works for both public & private buckets)
  const supaMatch = trimmed.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/?#]+)\/([^?#]+)/i);
  if (supaMatch && supabase?.storage) {
    const bucket = decodeURIComponent(supaMatch[1]);
    const objectPath = decodeURIComponent(supaMatch[2]);
    try {
      const { data, error } = await supabase.storage
        .from(bucket)
        .createSignedUrl(objectPath, ttlSeconds);
      if (!error && data?.signedUrl) {
        return data.signedUrl;
      }
    } catch (err) {
      console.warn('[PDF Access] Supabase signed URL fallback:', err.message);
    }
    return trimmed;
  }

  // 2. Database-stored PDF (/api/upload/file/:uuid) -> append short-lived HMAC expiry signature
  const dbFileMatch = trimmed.match(/\/api\/upload\/file\/([0-9a-f-]{36})/i);
  if (dbFileMatch) {
    const fileId = dbFileMatch[1];
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const sig = signFileDownloadToken(fileId, exp);
    const separator = trimmed.includes('?') ? '&' : '?';
    return `${trimmed}${separator}exp=${exp}&sig=${sig}`;
  }

  return trimmed;
}

module.exports = {
  resolveSignedPdfUrl,
  signFileDownloadToken,
  verifyFileDownloadToken,
  signGuestOrderToken,
  verifyGuestOrderToken,
};
