import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';
import { parsePagination, paginatedResponse } from '../../utils/pagination';
import { MODULE_CATALOGUE } from '../../config/constants';
import { resolveUnlockedRoles, autoRepairModuleDependencies } from '../../utils/moduleDependencies';
import { assertValidPackage, resolveHospitalPackage } from '../../utils/packageEntitlements';
import type { CreatePlanInput, UpdatePlanInput, PlanFilterInput } from './plans.schemas';

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((m) => b.includes(m));

/**
 * Section 4: a plan's new modules reach only hospitals still on the plan defaults (enabled modules
 * equal the old plan modules). Hospitals with per-hospital overrides keep theirs. One audit row each.
 */
export async function applyPlanModulesToDefaultHospitals(
  planId: string, oldModules: string[], newModules: string[], actorId: string | null,
): Promise<number> {
  const oldDefault = autoRepairModuleDependencies(oldModules);
  const next = autoRepairModuleDependencies(newModules);
  if (sameSet(oldDefault, next)) return 0;
  const hospitals = await prisma.hospital.findMany({
    where: { planId, status: { not: 'terminated' } }, select: { id: true, enabledModules: true },
  });
  let updated = 0;
  for (const h of hospitals) {
    if (!sameSet(h.enabledModules, oldModules) && !sameSet(h.enabledModules, oldDefault)) continue;
    await prisma.hospital.update({ where: { id: h.id }, data: { enabledModules: next, ...(actorId && { updatedBy: actorId }) } });
    await audit({
      userId: actorId, hospitalId: h.id, action: 'hospital.modules_from_plan', module: 'hospitals', entityId: h.id,
      ...(!actorId && { userRole: 'system' }),
      oldValues: { enabledModules: h.enabledModules }, newValues: { enabledModules: next, planId },
    });
    updated++;
  }
  return updated;
}

export function getModuleCatalogue() {
  return MODULE_CATALOGUE;
}

function formatPlan<T extends { modules: string[]; _count?: { hospitals: number }; roleUserCaps?: unknown; accessFeatures?: unknown; unlimitedUsers?: unknown }>(
  plan: T,
  hospitalCount?: number
) {
  const { _count, ...rest } = plan;
  const roleUserCaps = (plan.roleUserCaps && typeof plan.roleUserCaps === 'object' && !Array.isArray(plan.roleUserCaps))
    ? (plan.roleUserCaps as Record<string, number>)
    : {};
  const roleCapsSummary = Object.entries(roleUserCaps).map(([role, cap]) => `${role}: ${cap}`).join(', ') || 'None';
  const accessFeatures = Array.isArray(plan.accessFeatures) ? (plan.accessFeatures as string[]) : ['web_portal'];
  const unlimitedUsers = Boolean(plan.unlimitedUsers);

  return {
    ...rest,
    roleUserCaps,
    roleCapsSummary,
    accessFeatures,
    unlimitedUsers,
    modulesCount: plan.modules.length,
    rolesIncluded: resolveUnlockedRoles(plan.modules),
    ...(hospitalCount !== undefined
      ? { hospitalCount }
      : _count !== undefined
      ? { hospitalCount: _count.hospitals }
      : {}),
  };
}

export async function listPlans(query: PlanFilterInput) {
  const { skip, take, page, limit } = parsePagination(query);
  const where: Record<string, unknown> = {};

  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { code: { contains: query.search, mode: 'insensitive' } },
    ];
  }
  if (query.status) where.status = query.status;

  const sortField = ['name', 'code', 'priceMonthly', 'priceYearly', 'createdAt', 'status'].includes(query.sort ?? '')
    ? query.sort
    : 'createdAt';
  const orderBy = { [sortField as string]: query.order ?? 'desc' };

  const [plans, total] = await Promise.all([
    prisma.plan.findMany({
      where,
      skip,
      take,
      orderBy,
      include: {
        _count: { select: { hospitals: { where: { status: { not: 'terminated' } } } } },
      },
    }),
    prisma.plan.count({ where }),
  ]);

  const data = plans.map((p) => formatPlan(p));

  return paginatedResponse(data, total, page, limit);
}

export async function getPlan(id: string) {
  const plan = await prisma.plan.findUnique({
    where: { id },
    include: {
      _count: { select: { hospitals: { where: { status: { not: 'terminated' } } } } },
    },
  });
  if (!plan) throw Object.assign(new Error('Plan not found'), { status: 404, code: 'NOT_FOUND' });
  return formatPlan(plan);
}

export async function createPlan(data: CreatePlanInput, actorId: string) {
  const existing = await prisma.plan.findFirst({
    where: { OR: [{ name: data.name }, { code: data.code }] },
  });
  if (existing) {
    throw Object.assign(new Error('A plan with this name or code already exists'), { status: 409, code: 'CONFLICT' });
  }

  const plan = await prisma.plan.create({
    data: {
      name: data.name,
      code: data.code.toUpperCase(),
      description: data.description,
      priceMonthly: data.priceMonthly,
      priceYearly: data.priceYearly,
      trialDays: data.trialDays,
      modules: data.modules,
      maxUsers: data.maxUsers,
      maxBeds: data.maxBeds,
      maxBranches: data.maxBranches,
      storageGb: data.storageGb,
      smsCredits: data.smsCredits,
      roleUserCaps: data.roleUserCaps ?? {},
      accessFeatures: data.accessFeatures ?? ['web_portal'],
      unlimitedUsers: data.unlimitedUsers ?? false,
      status: data.status,
      createdBy: actorId,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    action: 'plan.create', module: 'plans',
    entityId: plan.id, newValues: { name: plan.name, code: plan.code },
  });

  return formatPlan(plan, 0);
}

export async function updatePlan(id: string, data: UpdatePlanInput, actorId: string) {
  const plan = await prisma.plan.findUnique({ where: { id } });
  if (!plan) throw Object.assign(new Error('Plan not found'), { status: 404, code: 'NOT_FOUND' });

  if (data.name || data.code) {
    const conflict = await prisma.plan.findFirst({
      where: {
        AND: [
          { id: { not: id } },
          { OR: [...(data.name ? [{ name: data.name }] : []), ...(data.code ? [{ code: data.code }] : [])] },
        ],
      },
    });
    if (conflict) throw Object.assign(new Error('Plan name or code already in use'), { status: 409, code: 'CONFLICT' });
  }

  // V2: a PATCH may carry only some package fields, so check the plan as it will be after the update
  const current = resolveHospitalPackage({}, plan);
  assertValidPackage({
    modules: data.modules ?? plan.modules,
    accessFeatures: data.accessFeatures ?? current.accessFeatures,
    roleUserCaps: data.roleUserCaps ?? current.roleUserCaps,
    maxUsers: data.maxUsers ?? plan.maxUsers,
    unlimitedUsers: data.unlimitedUsers ?? current.unlimitedUsers,
  });

  // Price changes apply to the next invoice; issued invoices keep their amounts (spec 6.3)
  const oldValues = Object.fromEntries(Object.keys(data).map((k) => [k, (plan as Record<string, unknown>)[k]]));

  const updated = await prisma.plan.update({
    where: { id },
    data: {
      ...(data.name && { name: data.name }),
      ...(data.code && { code: data.code.toUpperCase() }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.priceMonthly !== undefined && { priceMonthly: data.priceMonthly }),
      ...(data.priceYearly !== undefined && { priceYearly: data.priceYearly }),
      ...(data.trialDays !== undefined && { trialDays: data.trialDays }),
      ...(data.modules && { modules: data.modules }),
      ...(data.maxUsers !== undefined && { maxUsers: data.maxUsers }),
      ...(data.maxBeds !== undefined && { maxBeds: data.maxBeds }),
      ...(data.maxBranches !== undefined && { maxBranches: data.maxBranches }),
      ...(data.storageGb !== undefined && { storageGb: data.storageGb }),
      ...(data.smsCredits !== undefined && { smsCredits: data.smsCredits }),
      ...(data.roleUserCaps !== undefined && { roleUserCaps: data.roleUserCaps }),
      ...(data.accessFeatures !== undefined && { accessFeatures: data.accessFeatures }),
      ...(data.unlimitedUsers !== undefined && { unlimitedUsers: data.unlimitedUsers }),
      ...(data.status && { status: data.status }),
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    action: 'plan.update', module: 'plans',
    entityId: id, oldValues, newValues: data,
  });

  const hospitalsUpdated = data.modules ? await applyPlanModulesToDefaultHospitals(id, plan.modules, data.modules, actorId) : 0;
  const hospitalsUsing = await prisma.hospital.count({ where: { planId: id, status: { not: 'terminated' } } });
  return { ...formatPlan(updated, hospitalsUsing), hospitalsUpdated };
}

export async function duplicatePlan(id: string, actorId: string) {
  const plan = await prisma.plan.findUnique({ where: { id } });
  if (!plan) throw Object.assign(new Error('Plan not found'), { status: 404, code: 'NOT_FOUND' });

  // Unique name and code for the copy: "Copy of X", "Copy of X (2)", …; code X_C1, X_C2, …
  let n = 1;
  let name = `Copy of ${plan.name}`.slice(0, 80);
  let newCode = `${plan.code.slice(0, 15)}_C1`;
  while (await prisma.plan.findFirst({ where: { OR: [{ name }, { code: newCode }] }, select: { id: true } })) {
    n++;
    const suffix = ` (${n})`;
    name = `Copy of ${plan.name}`.slice(0, 80 - suffix.length) + suffix;
    newCode = `${plan.code.slice(0, 15)}_C${n}`;
  }

  const newPlan = await prisma.plan.create({
    data: {
      name,
      code: newCode,
      description: plan.description,
      priceMonthly: plan.priceMonthly,
      priceYearly: plan.priceYearly,
      trialDays: plan.trialDays,
      modules: plan.modules,
      maxUsers: plan.maxUsers,
      maxBeds: plan.maxBeds,
      maxBranches: plan.maxBranches,
      storageGb: plan.storageGb,
      smsCredits: plan.smsCredits,
      roleUserCaps: plan.roleUserCaps ?? {},
      accessFeatures: plan.accessFeatures ?? ['web_portal'],
      unlimitedUsers: plan.unlimitedUsers ?? false,
      status: 'inactive',
      createdBy: actorId,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    action: 'plan.duplicate', module: 'plans',
    entityId: newPlan.id, newValues: { sourcePlanId: id, name: newPlan.name },
  });

  return formatPlan(newPlan, 0);
}

export async function updatePlanStatus(id: string, status: 'active' | 'inactive', actorId: string) {
  const plan = await prisma.plan.findUnique({ where: { id } });
  if (!plan) throw Object.assign(new Error('Plan not found'), { status: 404, code: 'NOT_FOUND' });

  // Deactivating hides the plan from new hospitals; hospitals already on it are unchanged (spec 6.3).
  // There is no delete endpoint, so a plan in use can never be deleted.
  const hospitalsUsing = await prisma.hospital.count({ where: { planId: id, status: { not: 'terminated' } } });

  await prisma.plan.update({ where: { id }, data: { status, updatedBy: actorId } });

  await audit({
    userId: actorId,
    action: `plan.${status}`, module: 'plans',
    entityId: id, oldValues: { status: plan.status }, newValues: { status, hospitalsUsing },
  });
  return { id, status, hospitalsUsing };
}
