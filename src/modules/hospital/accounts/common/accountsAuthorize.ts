import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';

export type AccountsSubRole =
  | 'cashier'
  | 'billing_executive'
  | 'insurance_desk'
  | 'aarogyasri_desk'
  | 'finance_manager';

export interface AccountsScopeOptions {
  allowedSubRoles?: AccountsSubRole[];
  allowAdmin?: boolean;
}

/**
 * Access Control Middleware for Accounts Portal (PART T2):
 * Verifies that the authenticated hospital user has the appropriate accounts sub-role
 * or Hospital Admin role.
 */
export function accountsAuthorize(allowedSubRoles?: AccountsSubRole | AccountsSubRole[]) {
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
      const subRole = (user.subRole || '').toLowerCase() as AccountsSubRole;

      // Hospital Admin or Super Admin has unrestricted accounts access
      if (roleCode === 'hospital_admin' || roleCode === 'super_admin' || subRole === ('hospital_admin' as any)) {
        next();
        return;
      }

      // Must belong to accounts role or have accounts sub-role
      const isAccountsStaff =
        roleCode === 'accounts' ||
        ['cashier', 'billing_executive', 'insurance_desk', 'aarogyasri_desk', 'finance_manager'].includes(subRole);

      if (!isAccountsStaff) {
        res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: 'Access restricted to Accounts staff',
        });
        return;
      }

      // Finance manager has access to all accounts operations
      if (subRole === 'finance_manager') {
        next();
        return;
      }

      // Check specific sub-role constraint if defined
      if (allowed && allowed.length > 0 && !allowed.includes(subRole)) {
        res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: `Operation restricted to accounts sub-roles: ${allowed.join(', ')} (your sub-role: ${subRole || 'none'})`,
        });
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
