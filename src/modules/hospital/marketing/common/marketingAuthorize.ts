import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import { resolveHospitalPackage } from '../../../../utils/packageEntitlements';

export type MarketingSubRole =
  | 'marketing_manager'
  | 'pro'
  | 'referral_coordinator'
  | 'camp_coordinator';

export interface MarketingAuthUser {
  id: string;
  role: string;
  subRole?: string | null;
  hospitalId: string;
  branchId?: string | null;
}

declare global {
  namespace Express {
    interface Request {
      marketingUser?: MarketingAuthUser;
      marketingSubRole?: MarketingSubRole | 'hospital_admin';
    }
  }
}

/**
 * Access Control Middleware for Marketing Portal (PART T2):
 * Verifies that the authenticated hospital user has the appropriate marketing sub-role
 * or Hospital Admin role.
 */
export function marketingAuthorize(allowedSubRoles?: MarketingSubRole | MarketingSubRole[]) {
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
      const subRole = (user.subRole || '').toLowerCase() as MarketingSubRole;

      // Hospital Admin or Super Admin has unrestricted access to marketing management
      if (roleCode === 'hospital_admin' || roleCode === 'super_admin' || subRole === ('hospital_admin' as any)) {
        req.marketingUser = {
          id: user.id,
          role: user.role,
          subRole: user.subRole,
          hospitalId,
          branchId: user.branchId,
        };
        req.marketingSubRole = 'hospital_admin';
        next();
        return;
      }

      // Must belong to marketing role or recognized marketing sub-role
      const validSubRoles: MarketingSubRole[] = [
        'marketing_manager',
        'pro',
        'referral_coordinator',
        'camp_coordinator',
      ];
      const isMarketingStaff = roleCode === 'marketing' || validSubRoles.includes(subRole);

      if (!isMarketingStaff) {
        res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: 'Access restricted to Marketing personnel',
        });
        return;
      }

      // Default subRole to marketing_manager if not specified on user with marketing role
      const effectiveSubRole: MarketingSubRole = validSubRoles.includes(subRole)
        ? subRole
        : 'marketing_manager';

      // Marketing Manager has global marketing permissions
      if (effectiveSubRole === 'marketing_manager') {
        req.marketingUser = {
          id: user.id,
          role: user.role,
          subRole: effectiveSubRole,
          hospitalId,
          branchId: user.branchId,
        };
        req.marketingSubRole = effectiveSubRole;
        next();
        return;
      }

      // Check specific sub-role restrictions
      if (allowed && allowed.length > 0 && !allowed.includes(effectiveSubRole)) {
        res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: `Operation requires one of the following sub-roles: ${allowed.join(', ')} (your sub-role: ${effectiveSubRole})`,
        });
        return;
      }

      req.marketingUser = {
        id: user.id,
        role: user.role,
        subRole: effectiveSubRole,
        hospitalId,
        branchId: user.branchId,
      };
      req.marketingSubRole = effectiveSubRole;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Entitlement check for Live Tracking (PART T2):
 * Requires module 'live_tracking' AND package feature 'live_tracking' — else 403 FEATURE_NOT_IN_PACKAGE.
 */
export async function requireLiveTrackingEntitlement(req: Request, res: Response, next: NextFunction): Promise<void> {
  const hospitalId = req.hospitalId ?? req.user?.hospitalId;

  if (!hospitalId) {
    res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Hospital context required' });
    return;
  }

  try {
    const hospital = await prisma.hospital.findUnique({
      where: { id: hospitalId },
      include: { plan: true },
    });

    if (!hospital) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Hospital not found' });
      return;
    }

    const pkg = resolveHospitalPackage(hospital.limits, hospital.plan);
    const hasModule = (hospital.enabledModules ?? []).includes('live_tracking');
    const hasFeature = (pkg.accessFeatures ?? []).includes('live_tracking');

    if (!hasModule || !hasFeature) {
      res.status(403).json({
        success: false,
        code: 'FEATURE_NOT_IN_PACKAGE',
        message: 'Live tracking requires the live_tracking module and package feature to be enabled for this hospital',
      });
      return;
    }

    next();
  } catch (err) {
    next(err);
  }
}
