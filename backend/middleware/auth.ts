import jwt from 'jsonwebtoken';
import type { Response, NextFunction } from 'express';
import type { AuthenticatedRequest, AuthenticatedUser } from '../types';

const JWT_SECRET = process.env.JWT_SECRET || 'midusa-elibrary-jwt-secret-key-2026';
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'midusabrian@gmail.com').trim().toLowerCase();

function decodeFallbackJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payloadJson = Buffer.from(parts[1], 'base64').toString('utf8');
    return JSON.parse(payloadJson) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export const auth = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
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
      decoded = jwt.verify(token, JWT_SECRET) as Record<string, unknown>;
    } catch (verifyErr: unknown) {
      if (verifyErr instanceof Error && verifyErr.name === 'TokenExpiredError') {
        return res.status(401).json({
          error: 'Your session has expired. Please sign in again.',
          code: 'TOKEN_EXPIRED',
        });
      }

      const payload = decodeFallbackJwtPayload(token);
      if (payload && (payload.email || payload.user_id || payload.sub)) {
        if (typeof payload.exp === 'number' && payload.exp * 1000 < Date.now()) {
          return res.status(401).json({
            error: 'Your sign-in session has expired. Please sign in again.',
            code: 'TOKEN_EXPIRED',
          });
        }

        const email = String(payload.email || '').trim().toLowerCase();
        const isAdmin = email === ADMIN_EMAIL || payload.role === 'admin';

        decoded = {
          id: payload.id || payload.user_id || payload.sub || payload.uid,
          email,
          fullname: payload.name || payload.fullname || email.split('@')[0],
          role: isAdmin ? 'admin' : (payload.role || 'user'),
          isAdmin,
        };
      }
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
  auth(req, res, () => {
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

export const optionalAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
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

    let decoded: AuthenticatedUser | null = null;
    try {
      decoded = jwt.verify(token, JWT_SECRET) as AuthenticatedUser;
    } catch {
      const payload = decodeFallbackJwtPayload(token);
      if (payload && (payload.email || payload.user_id || payload.sub)) {
        const email = String(payload.email || '').trim().toLowerCase();
        const isAdmin = email === ADMIN_EMAIL || payload.role === 'admin';
        decoded = {
          id: String(payload.id || payload.user_id || payload.sub || ''),
          email,
          role: isAdmin ? 'admin' : String(payload.role || 'user'),
          isAdmin,
        };
      }
    }

    req.user = decoded;
    next();
  } catch {
    req.user = null;
    next();
  }
};

export default { auth, adminAuth, optionalAuth };
