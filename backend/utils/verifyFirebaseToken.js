const jwt = require('jsonwebtoken');

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const FIREBASE_PROJECT_ID = (
  process.env.PROJECT_ID ||
  process.env.FIREBASE_PROJECT_ID ||
  'midusaelibrary'
).trim();

let cachedCerts = null;
let certsExpiresAt = 0;

async function getGooglePublicCerts() {
  if (cachedCerts && Date.now() < certsExpiresAt) {
    return cachedCerts;
  }

  const response = await fetch(GOOGLE_CERTS_URL);
  if (!response.ok) {
    throw new Error(`Failed to fetch Google public certificates (${response.status})`);
  }

  const certs = await response.json();
  const cacheControl = response.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, parseInt(maxAgeMatch[1], 10)) : 3600;

  cachedCerts = certs;
  certsExpiresAt = Date.now() + maxAgeSec * 1000;
  return certs;
}

let _firebaseAdmin = null;
function tryGetFirebaseAdmin() {
  if (_firebaseAdmin) return _firebaseAdmin;

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  const projectId = process.env.PROJECT_ID || process.env.FIREBASE_PROJECT_ID;

  if (!clientEmail || !privateKey || !projectId) {
    return null;
  }

  const admin = require('firebase-admin');
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert({ projectId, clientEmail, privateKey }),
    });
  }
  _firebaseAdmin = admin;
  return _firebaseAdmin;
}

/**
 * Cryptographically verifies a Firebase ID token.
 * Uses Firebase Admin SDK when configured, and otherwise verifies RS256 signature,
 * audience, issuer, and expiry directly against Google's official public X.509 certs.
 * NEVER falls back to unverified base64 decoding.
 */
async function verifyFirebaseIdToken(idToken) {
  if (!idToken || typeof idToken !== 'string') {
    throw new Error('Missing Firebase ID token');
  }

  const admin = tryGetFirebaseAdmin();
  if (admin) {
    return admin.auth().verifyIdToken(idToken);
  }

  const decodedComplete = jwt.decode(idToken, { complete: true });
  if (!decodedComplete || typeof decodedComplete !== 'object') {
    throw new Error('Malformed Firebase ID token');
  }

  const { header } = decodedComplete;
  if (!header || header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid Firebase token header');
  }

  const certs = await getGooglePublicCerts();
  const publicKey = certs[header.kid];
  if (!publicKey) {
    // Force refresh once in case Google rotated signing keys
    cachedCerts = null;
    certsExpiresAt = 0;
    const freshCerts = await getGooglePublicCerts();
    if (!freshCerts[header.kid]) {
      throw new Error('Unknown Firebase signing key');
    }
    return verifyWithCert(idToken, freshCerts[header.kid]);
  }

  return verifyWithCert(idToken, publicKey);
}

function verifyWithCert(idToken, publicKey) {
  const verified = jwt.verify(idToken, publicKey, {
    algorithms: ['RS256'],
    audience: FIREBASE_PROJECT_ID,
    issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
  });

  if (!verified || typeof verified !== 'object' || !verified.sub) {
    throw new Error('Invalid Firebase token claims');
  }

  return verified;
}

module.exports = { verifyFirebaseIdToken };
