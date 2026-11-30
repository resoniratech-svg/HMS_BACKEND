import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../../../config/env';
import { prisma } from '../../../db/prisma';

export interface HospitalJwtPayload {
  sub: string;
  hospitalId: string;
  role: string;
  roleId?: string;
  branchId?: string | null;
  subRole?: string | null;
  iat?: number;
  exp?: number;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      hospitalUser?: HospitalJwtPayload;
      hospitalId?: string;
      branchId?: string | null;
    }
  }
}

/**
 * Tenant Context Middleware (PART T2):
 * - Verifies Bearer JWT access token containing hospitalId
 * - Ensures request is authenticated and belongs to a hospital
 * - Sets req.hospitalId and req.hospitalUser
 * - Injects app.hospital_id and app.user_id into request context for DB session queries
 */
export async function tenantContext(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
    return;
  }

  const token = authHeader.slice(7);
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as HospitalJwtPayload;
    if (!payload.hospitalId) {
      res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Hospital tenant context required' });
      return;
    }

    req.user = {
      sub: payload.sub,
      role: payload.role,
      subRole: payload.subRole,
      roleId: payload.roleId,
      hospitalId: payload.hospitalId,
    } as any;
    req.hospitalUser = payload;
    req.hospitalId = payload.hospitalId;
    req.branchId = payload.branchId ?? null;

    if (req.context) {
      req.context.userId = payload.sub;
      req.context.userRole = payload.role;
      req.context.hospitalId = payload.hospitalId;
    }

    next();
  } catch {
    res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Token expired or invalid' });
  }
}

/**
 * Runs a callback with PostgreSQL app.hospital_id and app.user_id set on the database session
 * to enforce Row-Level Security (RLS).
 */
export async function withTenantSession<T>(
  hospitalId: string,
  userId: string | undefined,
  fn: (tx: typeof prisma) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    try {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE hms_app_user;`);
    } catch {
      // Ignore if role is not provisioned
    }
    await tx.$executeRawUnsafe(
      `SELECT set_config('app.hospital_id', $1, true), set_config('app.user_id', $2, true);`,
      hospitalId,
      userId ?? '',
    );
    return fn(tx as unknown as typeof prisma);
  });
}
