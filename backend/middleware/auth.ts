import jwt from 'jsonwebtoken';
import type { Response, NextFunction } from 'express';
import type { AuthenticatedRequest, AuthenticatedUser } from '../types';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { verifyFirebaseIdToken } = require('../utils/verifyFirebaseToken');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { getJwtSecret } = require('../utils/jwtSecret');

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'midusabrian@gmail.com').trim().toLowerCase();

async function verifyBearerToken(token: string): Promise<Record<string, unknown> | null> {
  try {
    const verified = jwt.verify(token, getJwtSecret()) as Record<string, unknown>;
    // Prevent password-reset tokens from being accepted as session Bearer tokens
    if (verified.purpose === 'password_reset') {
      return null;
    }
    return verified;
  } catch (verifyErr: unknown) {
    if (verifyErr instanceof Error && verifyErr.name === 'TokenExpiredError') {
      throw verifyErr;
    }

    // Only allow cryptographically verified Firebase ID tokens (RS256 via Google public certs / Admin SDK)
    try {
      const fbPayload = await verifyFirebaseIdToken(token);
      if (fbPayload && (fbPayload.email || fbPayload.sub)) {
        const email = String(fbPayload.email || '').trim().toLowerCase();
        const isAdmin = email === ADMIN_EMAIL;
        return {
          id: fbPayload.uid || fbPayload.sub,
          email,
          fullname: fbPayload.name || email.split('@')[0],
          role: isAdmin ? 'admin' : 'user',
          isAdmin,
        };
      }
    } catch {
      return null;
    }
  }
  return null;
}

export const auth = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const authHeader = req.header('Authorization');
    if (!authHeader) {
      return res.status(401).json({
        error: 'Please sign in to continue.',
        code: 'NO_TOKEN',
      });
    }

    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return res.status(401).json({
        error: 'Authentication session not found. Please sign in.',
        code: 'INVALID_TOKEN',
      });
    }

    let decoded: Record<string, unknown> | null = null;
    try {
      decoded = await verifyBearerToken(token);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'TokenExpiredError') {
        return res.status(401).json({
          error: 'Your session has expired. Please sign in again.',
          code: 'TOKEN_EXPIRED',
        });
      }
      decoded = null;
    }

    if (!decoded) {
      return res.status(401).json({
        error: 'Your sign-in session is invalid or has expired. Please sign in again.',
        code: 'INVALID_TOKEN',
      });
    }

    const normalizedEmail = String(decoded.email || '').trim().toLowerCase();
    const isAdmin = normalizedEmail === ADMIN_EMAIL || decoded.role === 'admin';

    req.user = {
      ...decoded,
      email: normalizedEmail,
      role: isAdmin ? 'admin' : String(decoded.role || 'user'),
      isAdmin,
    } as AuthenticatedUser;

    next();
  } catch {
    return res.status(401).json({
      error: 'Authentication could not be completed. Please sign in again.',
      code: 'AUTH_ERROR',
    });
  }
};

export const adminAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  void auth(req, res, () => {
    const isUserAdmin =
      req.user &&
      (req.user.role === 'admin' ||
        req.user.isAdmin === true ||
        (req.user.email && req.user.email.trim().toLowerCase() === ADMIN_EMAIL));

    if (!isUserAdmin) {
      return res.status(403).json({
        error: 'Administrator access required. Please sign in with an administrator account.',
        code: 'FORBIDDEN_NOT_ADMIN',
      });
    }
    next();
  });
};

export const optionalAuth = async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
  try {
    const authHeader = req.header('Authorization');
    if (!authHeader) {
      req.user = null;
      return next();
    }
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      req.user = null;
      return next();
    }

    let decoded: Record<string, unknown> | null = null;
    try {
      decoded = await verifyBearerToken(token);
    } catch {
      decoded = null;
    }

    if (decoded) {
      const normalizedEmail = String(decoded.email || '').trim().toLowerCase();
      const isAdmin = normalizedEmail === ADMIN_EMAIL || decoded.role === 'admin';
      req.user = {
        ...decoded,
        email: normalizedEmail,
        role: isAdmin ? 'admin' : String(decoded.role || 'user'),
        isAdmin,
      } as AuthenticatedUser;
    } else {
      req.user = null;
    }
    next();
  } catch {
    req.user = null;
    next();
  }
};

export default { auth, adminAuth, optionalAuth };
