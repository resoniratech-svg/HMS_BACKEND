import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../db/prisma';

export interface JwtPayload {
  sub: string;
  role: string;
  hospitalId: string | null;
  iat?: number;
  exp?: number;
}

// Extend Express Request
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: JwtPayload;
      ip: string;
    }
  }
}

export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Authentication required' });
    return;
  }

  const token = authHeader.slice(7);
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as JwtPayload;
    (payload as any).id = payload.sub;
    req.user = payload;
    (req as any).hospitalUser = payload;
    if (payload.hospitalId && !(req as any).hospitalId) {
      (req as any).hospitalId = payload.hospitalId;
    }
    if (req.context) {
      req.context.userId = payload.sub;
      req.context.userRole = payload.role;
      req.context.hospitalId = payload.hospitalId;
    }
    next();
  } catch {
    res.status(401).json({ success: false, code: 'TOKEN_EXPIRED', message: 'Token expired or invalid' });
  }
}

// Spec 15.3 middleware order: authenticate → requirePasswordChanged → authorize → validate.
// While must_change_password is true, every endpoint except /auth/change-password,
// /auth/me (GET) and /auth/logout returns 403 PASSWORD_CHANGE_REQUIRED.
export async function requirePasswordChanged(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!req.user) { next(); return; }
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.sub },
      select: { mustChangePassword: true, status: true },
    });
    if (!user || user.status !== 'active') {
      res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Account is not active' });
      return;
    }
    if (user.mustChangePassword) {
      res.status(403).json({
        success: false,
        code: 'PASSWORD_CHANGE_REQUIRED',
        message: 'You must change your password before continuing',
      });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
}
