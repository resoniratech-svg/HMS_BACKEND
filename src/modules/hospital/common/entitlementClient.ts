import { prisma } from '../../../db/prisma';
import { resolveHospitalPackage } from '../../../utils/packageEntitlements';

export type EntitlementCheckParam =
  | { action: 'create_user'; roleCode: string }
  | { action: 'assign_module'; moduleKey: string }
  | { action: 'enable_feature'; feature: string }
  | { action: 'add_bed'; count: number }
  | { action: 'add_branch'; count: number };

export interface PackageLimitErrorDetails {
  limit: number | string;
  used: number | string;
  upgradeHint: string;
}

export class PackageLimitError extends Error {
  status = 409;
  statusCode = 409;
  code = 'PACKAGE_LIMIT';
  details: PackageLimitErrorDetails;

  constructor(message: string, details: PackageLimitErrorDetails) {
    super(message);
    this.name = 'PackageLimitError';
    this.details = details;
  }
}

/**
 * Entitlement check (PART T2):
 * Checks package limits directly in-process via packageEntitlements helper.
 */
export async function checkEntitlement(
  hospitalId: string,
  param: EntitlementCheckParam,
): Promise<{ allowed: boolean; details?: PackageLimitErrorDetails }> {
  const hospital = await prisma.hospital.findUnique({
    where: { id: hospitalId },
    include: { plan: true },
  });

  if (!hospital) {
    throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const pkg = resolveHospitalPackage(hospital.limits, hospital.plan);

  switch (param.action) {
    case 'create_user': {
      if (!pkg.unlimitedUsers) {
        const activeUsersCount = await prisma.user.count({
          where: { hospitalId, status: 'active' },
        });
        if (activeUsersCount >= pkg.maxUsers) {
          const details: PackageLimitErrorDetails = {
            limit: pkg.maxUsers,
            used: activeUsersCount,
            upgradeHint: `Your current plan allows maximum ${pkg.maxUsers} users. Upgrade your subscription package to add more users.`,
          };
          throw new PackageLimitError(`Maximum user limit of ${pkg.maxUsers} reached for this package`, details);
        }
      }

      // Check role user caps if defined
      const roleCap = pkg.roleUserCaps[param.roleCode];
      if (roleCap !== undefined && roleCap > 0) {
        const roleUsersCount = await prisma.user.count({
          where: { hospitalId, role: param.roleCode, status: 'active' },
        });
        if (roleUsersCount >= roleCap) {
          const details: PackageLimitErrorDetails = {
            limit: roleCap,
            used: roleUsersCount,
            upgradeHint: `Your plan cap for role "${param.roleCode}" is ${roleCap}. Upgrade your subscription package to increase role caps.`,
          };
          throw new PackageLimitError(`Maximum user cap of ${roleCap} for role "${param.roleCode}" reached`, details);
        }
      }
      return { allowed: true };
    }

    case 'assign_module': {
      const allowedModules = hospital.enabledModules ?? hospital.plan.modules ?? [];
      if (!allowedModules.includes(param.moduleKey)) {
        const details: PackageLimitErrorDetails = {
          limit: allowedModules.join(', '),
          used: param.moduleKey,
          upgradeHint: `Module "${param.moduleKey}" is not enabled in your hospital plan. Upgrade your package to enable this module.`,
        };
        throw new PackageLimitError(`Module "${param.moduleKey}" is not enabled in your package`, details);
      }
      return { allowed: true };
    }

    case 'enable_feature': {
      if (!pkg.accessFeatures.includes(param.feature)) {
        const details: PackageLimitErrorDetails = {
          limit: pkg.accessFeatures.join(', '),
          used: param.feature,
          upgradeHint: `Access feature "${param.feature}" is not included in your package. Upgrade your subscription to enable this feature.`,
        };
        throw new PackageLimitError(`Access feature "${param.feature}" is not included in your package`, details);
      }
      return { allowed: true };
    }

    case 'add_bed': {
      const currentBedsCount = await prisma.location.count({
        where: { hospitalId, locationType: 'bed', status: 'active' },
      });
      if (currentBedsCount + param.count > pkg.maxBeds) {
        const details: PackageLimitErrorDetails = {
          limit: pkg.maxBeds,
          used: currentBedsCount,
          upgradeHint: `Your current plan allows up to ${pkg.maxBeds} beds. You currently have ${currentBedsCount}. Upgrade your package to add more beds.`,
        };
        throw new PackageLimitError(`Adding ${param.count} beds exceeds package limit of ${pkg.maxBeds} beds`, details);
      }
      return { allowed: true };
    }

    case 'add_branch': {
      const currentBranchesCount = await prisma.location.count({
        where: { hospitalId, locationType: 'branch', status: 'active' },
      });
      if (currentBranchesCount + param.count > pkg.maxBranches) {
        const details: PackageLimitErrorDetails = {
          limit: pkg.maxBranches,
          used: currentBranchesCount,
          upgradeHint: `Your current plan allows up to ${pkg.maxBranches} branches. You currently have ${currentBranchesCount}. Upgrade your package to add more branches.`,
        };
        throw new PackageLimitError(`Adding ${param.count} branches exceeds package limit of ${pkg.maxBranches} branches`, details);
      }
      return { allowed: true };
    }

    default:
      return { allowed: true };
  }
}
