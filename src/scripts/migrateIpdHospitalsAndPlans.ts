import { prisma } from '../db/prisma';
import { audit } from '../utils/audit';
import { autoRepairModuleDependencies } from '../utils/moduleDependencies';

const sameModules = (a: string[], b: string[]) => a.length === b.length && a.every((m) => b.includes(m));

/**
 * Section 3 & V2 data migration:
 * 1. Every plan and hospital gets core modules and dependencies (ipd -> nursing + housekeeping, live_tracking -> marketing).
 * 2. Every plan gets valid V2 defaults (role_user_caps: {}, access_features: ['web_portal'], unlimited_users: false).
 * 3. Every hospital gets valid V2 defaults in limits (role_user_caps: {}, access_features: ['web_portal']).
 * One audit row per change. Re-runnable: rows that are already valid are left alone.
 */
export async function migrateIpdHospitalsAndPlans(): Promise<{ updatedPlans: number; updatedHospitals: number }> {
  let updatedPlans = 0;
  let updatedHospitals = 0;

  for (const plan of await prisma.plan.findMany({
    select: { id: true, code: true, modules: true, roleUserCaps: true, accessFeatures: true, unlimitedUsers: true },
  })) {
    const repaired = autoRepairModuleDependencies(plan.modules);
    const modulesChanged = !sameModules(repaired, plan.modules);
    const currentCaps = plan.roleUserCaps && typeof plan.roleUserCaps === 'object' ? plan.roleUserCaps : null;
    const currentFeatures = Array.isArray(plan.accessFeatures) ? plan.accessFeatures : null;
    const capsNeeded = currentCaps === null;
    const featuresNeeded = currentFeatures === null;
    const unlimitedNeeded = plan.unlimitedUsers === null || plan.unlimitedUsers === undefined;

    if (modulesChanged || capsNeeded || featuresNeeded || unlimitedNeeded) {
      const updateData: Record<string, unknown> = {};
      if (modulesChanged) updateData.modules = repaired;
      if (capsNeeded) updateData.roleUserCaps = {};
      if (featuresNeeded) updateData.accessFeatures = ['web_portal'];
      if (unlimitedNeeded) updateData.unlimitedUsers = false;

      await prisma.plan.update({ where: { id: plan.id }, data: updateData });
      await audit({
        action: 'plan.auto_repair_modules',
        module: 'plans',
        entityId: plan.id,
        userRole: 'system',
        oldValues: { modules: plan.modules, roleUserCaps: plan.roleUserCaps, accessFeatures: plan.accessFeatures },
        newValues: { ...updateData, migration: 'v2_package_entitlements' },
      });
      updatedPlans++;
      console.log(`  ✅ Plan ${plan.code}: updated (modules=${modulesChanged}, caps=${capsNeeded}, features=${featuresNeeded})`);
    }
  }

  for (const h of await prisma.hospital.findMany({ select: { id: true, code: true, enabledModules: true, limits: true } })) {
    const repaired = autoRepairModuleDependencies(h.enabledModules);
    const modulesChanged = !sameModules(repaired, h.enabledModules);
    const limits = (h.limits && typeof h.limits === 'object' ? h.limits : {}) as Record<string, unknown>;
    const limitsNeedCaps = !('role_user_caps' in limits);
    const limitsNeedFeatures = !('access_features' in limits);

    if (modulesChanged || limitsNeedCaps || limitsNeedFeatures) {
      const newLimits = {
        ...limits,
        ...(!('role_user_caps' in limits) && { role_user_caps: {} }),
        ...(!('access_features' in limits) && { access_features: ['web_portal'] }),
      };
      await prisma.hospital.update({
        where: { id: h.id },
        data: {
          ...(modulesChanged && { enabledModules: repaired }),
          ...((limitsNeedCaps || limitsNeedFeatures) && { limits: newLimits }),
        },
      });
      await audit({
        action: 'hospital.auto_repair_modules',
        module: 'hospitals',
        entityId: h.id,
        hospitalId: h.id,
        userRole: 'system',
        oldValues: { enabledModules: h.enabledModules, limits: h.limits },
        newValues: { enabledModules: repaired, limits: newLimits, migration: 'v2_package_entitlements' },
      });
      updatedHospitals++;
      console.log(`  ✅ Hospital ${h.code}: updated (modules=${modulesChanged}, limits=${limitsNeedCaps || limitsNeedFeatures})`);
    }
  }

  console.log(`✅ Module & V2 entitlement migration: ${updatedPlans} plan(s) and ${updatedHospitals} hospital(s) updated`);
  return { updatedPlans, updatedHospitals };
}

if (require.main === module) {
  migrateIpdHospitalsAndPlans()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
