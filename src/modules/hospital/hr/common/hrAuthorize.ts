import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';

export type HrSubRole = 'hr_executive' | 'roster_manager' | 'payroll_officer';

export interface HrScopeOptions {
  allowedSubRoles?: HrSubRole[];
  allowRosterScopeDelegation?: boolean;
  allowMarketing?: boolean;
}

/**
 * Access Control Middleware for HR Portal (PART T2):
 * Verifies that the authenticated hospital user has the appropriate HR sub-role
 * or Hospital Admin role.
 */
export function hrAuthorize(allowedSubRoles?: HrSubRole | HrSubRole[], options?: HrScopeOptions) {
  const allowed = allowedSubRoles
    ? Array.isArray(allowedSubRoles)
      ? allowedSubRoles
      : [allowedSubRoles]
    : undefined;

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;

    if (!userId || !hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    try {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        include: { roleRel: true },
      });

      if (!user || user.status !== 'active') {
        res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'User is not active' });
        return;
      }

      const roleCode = user.role;
      const subRole = (user.subRole || '').toLowerCase() as HrSubRole;

      // Hospital Admin or Super Admin has unrestricted HR access
      if (roleCode === 'hospital_admin' || roleCode === 'super_admin' || subRole === ('hospital_admin' as any)) {
        next();
        return;
      }

      // Marketing role or PRO sub-role permitted for employee referral tracking
      const isMarketingStaff = roleCode === 'marketing' || (subRole as string) === 'pro' || (subRole as string) === 'marketing_manager';
      if ((options?.allowMarketing || req.originalUrl?.includes('/referrals')) && isMarketingStaff) {
        next();
        return;
      }

      // Nursing superintendent or department heads granted roster manager scope
      const isSuperintendent = user.subRole === 'nursing_superintendent' || user.subRole === 'superintendent';
      const isHod = !!(user.profile as any)?.is_hod || !!(user.profile as any)?.department_head;
      const hasRosterScope = !!(user.profile as any)?.hr_scope;

      if (allowed && allowed.includes('roster_manager') && (isSuperintendent || isHod || hasRosterScope)) {
        next();
        return;
      }

      // Must belong to hr role or have hr sub-role
      const isHrStaff = roleCode === 'hr' || ['hr_executive', 'roster_manager', 'payroll_officer'].includes(subRole);

      if (!isHrStaff) {
        res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: 'Access restricted to HR staff',
        });
        return;
      }

      // Check specific sub-role constraint if defined
      if (allowed && allowed.length > 0 && !allowed.includes(subRole)) {
        res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: `Operation restricted to HR sub-roles: ${allowed.join(', ')} (your sub-role: ${subRole || 'none'})`,
        });
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
