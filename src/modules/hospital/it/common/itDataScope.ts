import { Request, Response, NextFunction } from 'express';

/**
 * IT Data Scoping & Shielding Helpers (PART T2, Rule 1)
 *
 * IT personnel strictly support hardware, mapping, connectivity, access credentials,
 * and integration health. They NEVER see patient demographics, clinical notes,
 * diagnoses, prescriptions, lab values, imaging findings, bills, cash ledgers,
 * salaries, bank accounts, or statutory personal data.
 */

export const IT_USER_SELECT = {
  id: true,
  name: true,
  employeeCode: true,
  role: true,
  subRole: true,
  status: true,
  lastLoginAt: true,
  failedLoginCount: true,
  lockedUntil: true,
  branchId: true,
  departmentId: true,
  branch: {
    select: { id: true, name: true, code: true },
  },
  department: {
    select: { id: true, name: true, code: true },
  },
  _count: {
    select: {
      refreshTokens: {
        where: {
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
      },
    },
  },
};

export interface SanitizedItUser {
  id: string;
  name: string;
  employeeCode: string | null;
  role: string;
  subRole: string | null;
  department: { id: string; name: string } | null;
  branch: { id: string; name: string } | null;
  status: string;
  lastLoginAt: Date | null;
  locked: boolean;
  activeSessionsCount: number;
}

export function sanitizeUserForIt(user: any): SanitizedItUser {
  const isLocked = !!(user.lockedUntil && new Date(user.lockedUntil) > new Date());
  return {
    id: user.id,
    name: user.name,
    employeeCode: user.employeeCode ?? null,
    role: user.role,
    subRole: user.subRole ?? null,
    department: user.department ? { id: user.department.id, name: user.department.name } : null,
    branch: user.branch ? { id: user.branch.id, name: user.branch.name } : null,
    status: user.status,
    lastLoginAt: user.lastLoginAt ?? null,
    locked: isLocked,
    activeSessionsCount: user._count?.refreshTokens ?? 0,
  };
}

/**
 * Route-level barrier: Enforces that IT staff cannot access clinical, billing,
 * payroll, or role management tables.
 */
export function forbidItAccess(req: Request, res: Response, next: NextFunction): void {
  const role = req.hospitalUser?.role || (req as any).user?.role;
  const subRole = req.hospitalUser?.subRole || (req as any).user?.subRole;

  if (role === 'it' || subRole === 'it_admin' || subRole === 'it_helpdesk') {
    res.status(403).json({
      success: false,
      code: 'FORBIDDEN_FOR_IT',
      message: 'IT personnel are strictly prohibited from accessing clinical, billing, payroll, or role configurations.',
    });
    return;
  }
  next();
}
