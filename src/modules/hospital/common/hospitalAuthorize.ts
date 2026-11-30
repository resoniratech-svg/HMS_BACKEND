import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../db/prisma';
import { CLINICAL_MODULES, CLINICAL_WRITE_ACTIONS } from '../../../utils/clinicalWriting';

export type HospitalAction = 'view' | 'create' | 'edit' | 'approve' | 'delete' | 'export' | 'print';

interface ClinicalProfile {
  registration_no?: string;
  registration_expiry?: string;
}

interface UserProfile {
  clinical?: ClinicalProfile;
}

/**
 * Checks if the action on the given module requires valid statutory clinical credentials.
 */
export function isClinicalWritingAction(moduleKey: string, action: string): boolean {
  return (
    CLINICAL_MODULES.includes(moduleKey as (typeof CLINICAL_MODULES)[number]) &&
    CLINICAL_WRITE_ACTIONS.includes(action as (typeof CLINICAL_WRITE_ACTIONS)[number])
  );
}

/**
 * Validates that clinical staff has active statutory council registration with a future expiry date.
 */
export function hasValidClinicalRegistration(profile: UserProfile | null | undefined): boolean {
  if (!profile?.clinical?.registration_no) return false;
  if (!profile.clinical.registration_expiry) return false;
  const expiry = new Date(profile.clinical.registration_expiry);
  return expiry.getTime() > Date.now();
}

/**
 * Hospital Authorization Middleware (PART T2):
 * Effective permissions = roles.permissions of role_id + users.extra_access ∩ hospitals.enabled_modules.
 */
export function hospitalAuthorize(moduleKey: string | string[], action: HospitalAction) {
  const moduleKeys = Array.isArray(moduleKey) ? moduleKey : [moduleKey];

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;

    if (!userId || !hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    try {
      const [user, hospital] = await Promise.all([
        prisma.user.findUnique({
          where: { id: userId },
          include: { roleRel: true },
        }),
        prisma.hospital.findUnique({
          where: { id: hospitalId },
          select: { enabledModules: true },
        }),
      ]);

      if (!user || user.status !== 'active') {
        res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'User is not active' });
        return;
      }

      if (!hospital) {
        res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Hospital not found' });
        return;
      }

      // 1. Lockout Protection: hospital_admin always keeps Users & Roles, Module Access, and Audit Log
      const isHospitalAdmin = user.role === 'hospital_admin' || user.subRole === 'hospital_admin';
      const adminProtectedModules = [
        'users',
        'access',
        'audit',
        'setup',
        'settings',
        'dashboard',
        'subscription',
        'support',
        'notifications',
        'pricing',
        'approvals',
        'coupons',
        'inspections',
        'housekeeping',
        'medical_records',
        'mrd',
        'store',
        'purchase',
        'reports',
        'pharmacy',
        'accounts',
        'it_management',
        'it',
        'mod_operations',
        'mod',
      ];
      if (isHospitalAdmin && moduleKeys.some((k) => adminProtectedModules.includes(k))) {
        next();
        return;
      }

      // 2. Package Check: Module must be enabled in the hospital's package
      const coreModules = [
        'registration',
        'opd',
        'billing',
        'reports',
        'setup',
        'settings',
        'dashboard',
        'users',
        'access',
        'audit',
        'subscription',
        'support',
        'notifications',
        'pricing',
        'approvals',
        'coupons',
        'inspections',
        'housekeeping',
        'medical_records',
        'mrd',
        'store',
        'purchase',
        'pharmacy',
        'accounts',
        'marketing',
        'live_tracking',
      ];
      const isEnabledInPackage = moduleKeys.some(
        (k) => coreModules.includes(k) || hospital.enabledModules.includes(k)
      );

      if (!isEnabledInPackage) {
        res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: `Module "${moduleKeys.join(', ')}" is not included in the hospital package subscription`,
        });
        return;
      }

      // 3. Clinical writing safeguard:
      if (moduleKeys.some((k) => isClinicalWritingAction(k, action))) {
        const userProfile = user.profile as UserProfile;
        if (!hasValidClinicalRegistration(userProfile)) {
          res.status(403).json({
            success: false,
            code: 'CREDENTIAL_INVALID',
            message: 'Statutory medical/nursing council registration number and valid future expiration date required for clinical write actions',
          });
          return;
        }
      }

      // 4. Effective permissions check: roles.permissions + extra_access
      const rolePerms = (user.roleRel?.permissions as Record<string, string[]>) ?? {};
      const extraPerms = (user.extraAccess as Record<string, string[]>) ?? {};

      const hasAction =
        moduleKeys.some((k) => {
          const allowedRoleActions = rolePerms[k] ?? [];
          const allowedExtraActions = extraPerms[k] ?? [];
          return allowedRoleActions.includes(action) || allowedExtraActions.includes(action);
        }) ||
        ((user.role === 'marketing' || user.subRole === 'pro' || user.subRole === 'marketing_manager') &&
          moduleKeys.some((k) => ['approvals', 'marketing'].includes(k)));

      // Support 'delete' matching 'deactivate' for backward compatibility
      const hasDeactivateAlias = action === 'delete' && moduleKeys.some((k) => {
        const allowedRoleActions = rolePerms[k] ?? [];
        const allowedExtraActions = extraPerms[k] ?? [];
        return allowedRoleActions.includes('deactivate') || allowedExtraActions.includes('deactivate');
      });

      // Support 'print' matching 'export' or 'view' for reporting
      const hasPrintAlias = action === 'print' && moduleKeys.some((k) => {
        const allowedRoleActions = rolePerms[k] ?? [];
        const allowedExtraActions = extraPerms[k] ?? [];
        return allowedRoleActions.includes('export') || allowedRoleActions.includes('view') || allowedExtraActions.includes('export') || allowedExtraActions.includes('view');
      });

      if (!hasAction && !hasDeactivateAlias && !hasPrintAlias && !isHospitalAdmin) {
        res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: `Permission denied: action "${action}" on module "${moduleKeys[0]}" is not permitted for your role`,
        });
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
