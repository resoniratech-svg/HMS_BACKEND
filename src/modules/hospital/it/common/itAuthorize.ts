import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';

export type ItSubRole = 'it_admin' | 'it_helpdesk';

export interface ItScopeOptions {
  allowedSubRoles?: ItSubRole[];
}

/**
 * Access Control Middleware for IT Portal (PART T2):
 * Verifies that the authenticated hospital user has the appropriate IT sub-role
 * or Hospital Admin role.
 */
export function itAuthorize(allowedSubRoles?: ItSubRole | ItSubRole[]) {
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
      });

      if (!user || user.status !== 'active') {
        res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'User is not active' });
        return;
      }

      const roleCode = user.role;
      const subRole = (user.subRole || '').toLowerCase() as ItSubRole;

      // Hospital Admin or Super Admin has unrestricted IT portal access
      if (roleCode === 'hospital_admin' || roleCode === 'super_admin' || subRole === ('hospital_admin' as any)) {
        (req as any).itUser = user;
        (req as any).itSubRole = 'it_admin';
        next();
        return;
      }

      // Must belong to it role or have it sub-role
      const isItStaff = roleCode === 'it' || ['it_admin', 'it_helpdesk'].includes(subRole);

      if (!isItStaff) {
        res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: 'Access restricted to IT personnel',
        });
        return;
      }

      // Check specific sub-role constraint if defined
      const effectiveSubRole: ItSubRole = subRole === 'it_helpdesk' ? 'it_helpdesk' : 'it_admin';

      if (allowed && allowed.length > 0 && !allowed.includes(effectiveSubRole)) {
        res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: `Action requires one of the following IT sub-roles: ${allowed.join(', ')}`,
        });
        return;
      }

      (req as any).itUser = user;
      (req as any).itSubRole = effectiveSubRole;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export const requireItAdmin = () => itAuthorize('it_admin');
export const requireItHelpdesk = () => itAuthorize(['it_admin', 'it_helpdesk']);
