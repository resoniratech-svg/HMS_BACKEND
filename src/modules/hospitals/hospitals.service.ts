import { portalUrl, supportContact, getSecuritySettings } from '../../utils/platformSettings';
import { allocateNumber } from '../../utils/numbering';
import fs from 'fs/promises';
import { toDateOnly } from '../../utils/dates';
import path from 'path';
import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';
import { hashPassword, generateTempPassword } from '../../utils/crypto';
import { sendTemplatedEmail, isSmtpConfigured } from '../../utils/mailer';
import { buildExcelBuffer } from '../../utils/excel';
import { parsePagination, paginatedResponse } from '../../utils/pagination';
import { ALL_MODULE_KEYS, CORE_MODULE_KEYS, HOSPITAL_ROLES, HOSPITAL_TYPE_CONFIG, HospitalType, hospitalAccessPolicy } from '../../config/constants';
import { autoRepairModuleDependencies, validateModuleDependencies, resolveUnlockedRoles } from '../../utils/moduleDependencies';
import { rolesForModules } from '../role-templates/role-templates.service';
import { assertValidPackage, resolveHospitalPackage, withWebPortal, type HospitalPackage } from '../../utils/packageEntitlements';
import { validateClinicalWritingAccess } from '../../utils/clinicalWriting';
import { computeUsage, computeOnboarding } from './hospitalInsights';
import { FACTORY_HOSPITAL_DEFAULTS, deepMerge } from '../../config/hospitalDefaults';
import { getHospitalDefaults } from '../settings/settings.service';
import { HospitalConfigSchema, type HospitalConfigValue } from './hospitals.schemas';
import type {
  CreateHospitalInput, UpdateHospitalInput, ChangePlanInput,
  UpdateModulesInput, ChangeStatusInput, AddAdminInput, AdminStatusInput, HospitalFilterInput,
  CheckEntitlementInput,
} from './hospitals.schemas';

// ─── Status transition validation ────────────────────────────────────────────
const VALID_TRANSITIONS: Record<string, string[]> = {
  trial: ['active', 'suspended'],
  active: ['suspended'],
  grace: ['active', 'suspended'],
  suspended: ['active', 'terminated'],
};

function isValidTransition(from: string, to: string): boolean {
  return (VALID_TRANSITIONS[from] ?? []).includes(to);
}

// Throws 400 for unknown keys, missing core modules or missing dependencies (sections 3, 5c)
function assertValidModules(modules: string[]) {
  const invalid = modules.filter((m) => !ALL_MODULE_KEYS.includes(m));
  if (invalid.length > 0) {
    throw Object.assign(new Error(`Invalid modules: ${invalid.join(', ')}`), { status: 400, code: 'INVALID_MODULES' });
  }
  const missingCore = CORE_MODULE_KEYS.filter((c) => !modules.includes(c));
  if (missingCore.length > 0) {
    throw Object.assign(new Error(`Core modules cannot be disabled: ${missingCore.join(', ')}`),
      { status: 400, code: 'CORE_MODULE_REQUIRED', missing: missingCore });
  }
  const depCheck = validateModuleDependencies(modules);
  if (!depCheck.valid) {
    const details = depCheck.errors.map((e) => `${e.module} requires ${e.missing.join(', ')}`).join('; ');
    throw Object.assign(new Error(`Missing module dependencies: ${details}`),
      { status: 400, code: 'MODULE_DEPENDENCY_ERROR', errors: depCheck.errors });
  }
}

// Validates a full hospitals.config; 400 VALIDATION_ERROR with field details otherwise
function parseHospitalConfig(value: unknown): HospitalConfigValue {
  const parsed = HospitalConfigSchema.safeParse(value);
  if (!parsed.success) {
    throw Object.assign(new Error('Invalid hospital configuration'), {
      status: 400, code: 'VALIDATION_ERROR', details: parsed.error.flatten(),
    });
  }
  return parsed.data;
}

type LimitOverrides = {
  maxUsers?: number; maxBeds?: number; maxBranches?: number; storageGb?: number; smsCredits?: number;
  roleUserCaps?: Record<string, number>; accessFeatures?: string[]; unlimitedUsers?: boolean;
};

// hospitals.limits (section 5h): the package values with the Super Admin's per-hospital overrides
function buildLimits(base: HospitalPackage, o: LimitOverrides) {
  return {
    max_users: o.maxUsers ?? base.maxUsers,
    max_beds: o.maxBeds ?? base.maxBeds,
    max_branches: o.maxBranches ?? base.maxBranches,
    storage_gb: o.storageGb ?? base.storageGb,
    sms_credits: o.smsCredits ?? base.smsCredits,
    role_user_caps: o.roleUserCaps ?? base.roleUserCaps,
    access_features: withWebPortal(o.accessFeatures ?? base.accessFeatures),
    unlimited_users: o.unlimitedUsers ?? base.unlimitedUsers,
  };
}

// Same rules as a plan: known features and roles, caps within max users, live_tracking needs its module
function assertLimitsFitModules(limits: ReturnType<typeof buildLimits>, modules: string[]) {
  assertValidPackage({
    modules, accessFeatures: limits.access_features, roleUserCaps: limits.role_user_caps,
    maxUsers: limits.max_users, unlimitedUsers: limits.unlimited_users,
  });
}

// For the audit row: upgrade if nothing shrank, downgrade if nothing grew
function planDirection(before: HospitalPackage, after: HospitalPackage, oldModules: string[], newModules: string[]) {
  const usersUp = after.unlimitedUsers && !before.unlimitedUsers;
  const usersDown = before.unlimitedUsers && !after.unlimitedUsers;
  const nums: Array<[number, number]> = [
    ...(after.unlimitedUsers || before.unlimitedUsers ? [] : [[before.maxUsers, after.maxUsers] as [number, number]]),
    [before.maxBeds, after.maxBeds], [before.maxBranches, after.maxBranches], [before.storageGb, after.storageGb], [before.smsCredits, after.smsCredits],
  ];
  const grew = usersUp || nums.some(([a, b]) => b > a) || newModules.some((m) => !oldModules.includes(m))
    || after.accessFeatures.some((f) => !before.accessFeatures.includes(f));
  const shrank = usersDown || nums.some(([a, b]) => b < a) || oldModules.some((m) => !newModules.includes(m))
    || before.accessFeatures.some((f) => !after.accessFeatures.includes(f));
  if (grew && !shrank) return 'upgrade';
  if (shrank && !grew) return 'downgrade';
  return grew ? 'mixed' : 'unchanged';
}

// ─── Type defaults (section 5a) ──────────────────────────────────────────────
// Pre-selected modules and limits for the type, plus the cheapest active plan that contains
// those modules. Only a suggestion: the create form can change any of it.
export async function getTypeDefaults(hospitalType: string) {
  const preset = HOSPITAL_TYPE_CONFIG[hospitalType as HospitalType];
  if (!preset) {
    throw Object.assign(new Error('hospitalType must be one of clinic, single_speciality, multi_speciality, diagnostic_centre'),
      { status: 400, code: 'VALIDATION_ERROR' });
  }
  const modules = autoRepairModuleDependencies(preset.defaultModules);
  const plans = await prisma.plan.findMany({
    where: { status: 'active' }, orderBy: { priceMonthly: 'asc' },
    select: {
      id: true, code: true, name: true, priceMonthly: true, modules: true,
      maxUsers: true, maxBeds: true, maxBranches: true, storageGb: true, smsCredits: true,
      roleUserCaps: true, accessFeatures: true, unlimitedUsers: true,
    },
  });
  const suggested = plans.find((p) => modules.every((m) => p.modules.includes(m))) ?? plans[plans.length - 1] ?? null;
  return {
    hospitalType,
    suggestedPlan: suggested && {
      id: suggested.id,
      code: suggested.code,
      name: suggested.name,
      priceMonthly: suggested.priceMonthly,
      maxUsers: suggested.maxUsers,
      maxBeds: suggested.maxBeds,
      maxBranches: suggested.maxBranches,
      storageGb: suggested.storageGb,
      smsCredits: suggested.smsCredits,
      roleUserCaps: suggested.roleUserCaps,
      accessFeatures: suggested.accessFeatures,
      unlimitedUsers: suggested.unlimitedUsers,
    },
    packagePreview: suggested ? {
      modules: suggested.modules,
      maxUsers: suggested.maxUsers,
      unlimitedUsers: suggested.unlimitedUsers,
      roleUserCaps: suggested.roleUserCaps,
      maxBeds: suggested.maxBeds,
      maxBranches: suggested.maxBranches,
      storageGb: suggested.storageGb,
      smsCredits: suggested.smsCredits,
      accessFeatures: suggested.accessFeatures,
    } : null,
    modules,
    rolesAvailable: resolveUnlockedRoles(modules),
    limits: preset.defaultLimits,
    config: deepMerge(await getHospitalDefaults(), preset.defaultConfig),
  };
}

// ─── Create hospital ──────────────────────────────────────────────────────────
export async function createHospital(data: CreateHospitalInput, actorId: string, ip?: string) {
  const smtpReady = await isSmtpConfigured();
  if (!smtpReady) {
    throw Object.assign(
      new Error('SMTP must be configured and tested before creating a hospital'),
      { status: 422, code: 'SMTP_NOT_CONFIGURED' }
    );
  }

  // Validate subdomain uniqueness
  const subdomainExists = await prisma.hospital.findUnique({ where: { subdomain: data.subdomain } });
  if (subdomainExists) {
    throw Object.assign(new Error('Subdomain already in use'), { status: 409, code: 'CONFLICT' });
  }

  // Validate email uniqueness
  const emailExists = await prisma.hospital.findFirst({ where: { email: { equals: data.email, mode: 'insensitive' } } });
  if (emailExists) {
    throw Object.assign(new Error('Hospital email already in use'), { status: 409, code: 'CONFLICT' });
  }

  // Validate admin email unique across users
  const adminEmailExists = await prisma.user.findFirst({ where: { email: { equals: data.adminEmail, mode: 'insensitive' } } });
  if (adminEmailExists) {
    throw Object.assign(new Error('Admin email already in use'), { status: 409, code: 'CONFLICT' });
  }
  if (await prisma.user.findFirst({ where: { mobile: data.adminMobile } })) {
    throw Object.assign(new Error('Admin mobile already in use'), { status: 409, code: 'CONFLICT' });
  }

  const plan = await prisma.plan.findUnique({ where: { id: data.planId } });
  if (!plan || plan.status !== 'active') {
    throw Object.assign(new Error('Invalid or inactive plan'), { status: 400, code: 'INVALID_PLAN' });
  }

  const tempPassword = generateTempPassword();
  const tempHash = await hashPassword(tempPassword);
  const now = new Date();

  // Determine hospital status and dates
  const isTrial = data.startAsTrial;
  const trialDays = data.trialDays ?? plan.trialDays;
  const hospitalStatus = isTrial ? 'trial' : 'active';
  const trialEndsAt = isTrial ? new Date(now.getTime() + trialDays * 86400000) : null;
  const subStartDate = data.subscriptionStartDate ? new Date(data.subscriptionStartDate) : (isTrial ? null : now);

  const limits = buildLimits(resolveHospitalPackage({}, plan), data.limits ?? {});

  // Section 5b: config starts as a copy of the current hospital_defaults (plus the type's flags and any
  // overrides from the form). Later changes to hospital_defaults do not touch this copy (rule 8).
  const preset = HOSPITAL_TYPE_CONFIG[data.hospitalType as HospitalType] ?? HOSPITAL_TYPE_CONFIG.clinic;
  const initialConfig = parseHospitalConfig(deepMerge(await getHospitalDefaults(), preset.defaultConfig, data.config ?? {}));
  // Modules picked on the form are checked like the Modules tab; otherwise the plan's modules
  let initialModules: string[];
  if (data.enabledModules) {
    initialModules = [...new Set(data.enabledModules)];
    assertValidModules(initialModules);
  } else {
    initialModules = autoRepairModuleDependencies(plan.modules);
  }
  assertLimitsFitModules(limits, initialModules);

  let hospitalId: string;
  let hospitalCode: string;

  await prisma.$transaction(async (tx) => {
    // Hospital code from the counters row, inside this transaction (spec 14.2)
    hospitalCode = await allocateNumber(tx, 'hospital');

    const hospital = await tx.hospital.create({
      data: {
        code: hospitalCode,
        name: data.name,
        legalName: data.legalName,
        hospitalType: data.hospitalType,
        registrationNo: data.registrationNo,
        gstin: data.gstin,
        pan: data.pan,
        email: data.email,
        phone: data.phone,
        addressLine1: data.addressLine1,
        addressLine2: data.addressLine2,
        city: data.city,
        district: data.district,
        state: data.state,
        pincode: data.pincode,
        subdomain: data.subdomain,
        planId: plan.id,
        billingCycle: data.billingCycle,
        enabledModules: initialModules,
        config: initialConfig as unknown as import('@prisma/client').Prisma.InputJsonValue,
        limits,
        status: hospitalStatus,
        trialEndsAt: trialEndsAt ? toDateOnly(trialEndsAt) : null,
        subscriptionStartsAt: subStartDate ? toDateOnly(subStartDate) : null,
        createdBy: actorId,
        updatedBy: actorId,
      },
    });

    hospitalId = hospital.id;

    // Create first admin
    await tx.user.create({
      data: {
        hospitalId: hospital.id,
        name: data.adminName,
        email: data.adminEmail,
        mobile: data.adminMobile,
        role: 'hospital_admin',
        passwordHash: tempHash,
        mustChangePassword: true,
        status: 'active',
        createdBy: actorId,
        updatedBy: actorId,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: actorId,
        action: 'hospital.create',
        module: 'hospitals',
        entityId: hospital.id,
        newValues: { code: hospitalCode, name: data.name, adminEmail: data.adminEmail },
        ip: ip ?? null,
      },
    });
  });

  // After commit, send welcome email
  const welcomePortalUrl = await portalUrl(data.subdomain);
  await sendTemplatedEmail('HOSPITAL_ADMIN_WELCOME', data.adminEmail, {
    admin_name: data.adminName,
    hospital_name: data.name,
    portal_url: welcomePortalUrl,
    email: data.adminEmail,
    temp_password: tempPassword,
  });

  return prisma.hospital.findUniqueOrThrow({ where: { id: hospitalId! }, include: { plan: true } });
}

// ─── List hospitals ───────────────────────────────────────────────────────────
function buildHospitalWhere(query: Partial<HospitalFilterInput>): Record<string, unknown> {
  const where: Record<string, unknown> = {};
  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { code: { contains: query.search, mode: 'insensitive' } },
      { email: { contains: query.search, mode: 'insensitive' } },
      { phone: { contains: query.search } },
      { subdomain: { contains: query.search } },
    ];
  }
  if (query.status) where.status = query.status;
  if (query.planId) where.planId = query.planId;
  if (query.state) where.state = { equals: query.state, mode: 'insensitive' };
  if (query.city) where.city = { equals: query.city, mode: 'insensitive' };
  if (query.dateFrom || query.dateTo) {
    where.createdAt = {
      ...(query.dateFrom && { gte: new Date(query.dateFrom) }),
      ...(query.dateTo && { lte: new Date(query.dateTo) }),
    };
  }
  return where;
}

// The first active hospital admin's email, for the "Admin email" column (spec 5.1)
const firstAdmin = {
  users: { where: { role: 'hospital_admin' }, orderBy: { createdAt: 'asc' as const }, take: 1, select: { email: true } },
};

export async function listHospitals(query: HospitalFilterInput) {
  const { skip, take, page, limit } = parsePagination(query);
  const where = buildHospitalWhere(query);

  const sortField = ['name', 'code', 'createdAt', 'status', 'city', 'state'].includes(query.sort ?? '') ? query.sort : 'createdAt';
  const orderBy = { [sortField as string]: query.order ?? 'desc' };

  const [hospitals, total] = await Promise.all([
    prisma.hospital.findMany({ where, skip, take, orderBy, include: { plan: { select: { name: true, code: true } }, ...firstAdmin } }),
    prisma.hospital.count({ where }),
  ]);

  return paginatedResponse(
    hospitals.map(({ users, ...h }) => ({ ...h, adminEmail: users[0]?.email ?? null })),
    total, page, limit,
  );
}

// ─── Get hospital detail ──────────────────────────────────────────────────────
export async function getHospital(id: string) {
  const hospital = await prisma.hospital.findUnique({
    where: { id },
    include: {
      plan: true,
      _count: { select: { users: { where: { role: 'hospital_admin', status: 'active' } } } },
    },
  });
  if (!hospital) throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });

  // Usage vs limits (spec 5.3). Beds and branches live in the hospital backend, so only
  // the user count is known here; the others are returned as null until that backend reports them.
  const limits = (hospital.limits ?? {}) as Record<string, number>;
  const activeUsers = await prisma.user.count({ where: { hospitalId: id, status: 'active' } });
  const usage = {
    users: { used: activeUsers, limit: limits.max_users ?? null },
    beds: { used: null, limit: limits.max_beds ?? null },
    branches: { used: null, limit: limits.max_branches ?? null },
    storageGb: { used: null, limit: limits.storage_gb ?? null },
    smsCredits: { used: null, limit: limits.sms_credits ?? null },
  };
  const planModules = hospital.plan.modules;
  // Section 5c/5f/5g on the detail page: roles the modules unlock, checklist progress, access by status
  const onboarding = await computeOnboarding(hospital);
  return {
    ...hospital, usage, planModules,
    rolesAvailable: resolveUnlockedRoles(hospital.enabledModules),
    onboarding: { completedCount: onboarding.completedCount, totalCount: onboarding.totalCount, percentage: onboarding.percentage, overallStatus: onboarding.overallStatus },
    accessPolicy: hospitalAccessPolicy(hospital.status),
  };
}

// ─── Update hospital ──────────────────────────────────────────────────────────
export async function updateHospital(id: string, data: UpdateHospitalInput, actorId: string) {
  const hospital = await prisma.hospital.findUnique({ where: { id } });
  if (!hospital) throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });

  if (data.email && data.email.toLowerCase() !== hospital.email.toLowerCase()) {
    const taken = await prisma.hospital.findFirst({ where: { email: { equals: data.email, mode: 'insensitive' }, id: { not: id } } });
    if (taken) throw Object.assign(new Error('Hospital email already in use'), { status: 409, code: 'CONFLICT' });
  }

  const old = Object.fromEntries(Object.keys(data).map((k) => [k, (hospital as Record<string, unknown>)[k]]));

  const updated = await prisma.hospital.update({
    where: { id },
    data: { ...data, updatedBy: actorId },
  });

  await audit({
    userId: actorId, hospitalId: id, action: 'hospital.update', module: 'hospitals',
    entityId: id, oldValues: old, newValues: data,
  });

  return updated;
}

// ─── Upload logo ──────────────────────────────────────────────────────────────
export async function uploadLogo(id: string, file: Express.Multer.File, actorId: string) {
  const hospital = await prisma.hospital.findUnique({ where: { id }, select: { id: true } });
  if (!hospital) {
    await fs.rm(file.path, { force: true });
    throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });
  }
  const logoUrl = `/uploads/logos/${path.basename(file.path)}`;
  await prisma.hospital.update({ where: { id }, data: { logoUrl, updatedBy: actorId } });
  await audit({ userId: actorId, hospitalId: id, action: 'hospital.logo_upload', module: 'hospitals', entityId: id, newValues: { logoUrl } });
  return { logoUrl };
}

// ─── Change plan ──────────────────────────────────────────────────────────────
export async function changePlan(id: string, data: ChangePlanInput, actorId: string) {
  const hospital = await prisma.hospital.findUnique({ where: { id } });
  if (!hospital) throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });

  const plan = await prisma.plan.findUnique({ where: { id: data.planId } });
  // A deactivated plan stays valid for hospitals already on it (spec 6.3), e.g. to save limit overrides
  if (!plan || (plan.status !== 'active' && plan.id !== hospital.planId)) {
    throw Object.assign(new Error('Invalid or inactive plan'), { status: 400, code: 'INVALID_PLAN' });
  }
  const planChanged = plan.id !== hospital.planId;
  const oldPlan = await prisma.plan.findUniqueOrThrow({ where: { id: hospital.planId } });
  const before = resolveHospitalPackage(hospital.limits, oldPlan);

  // Section 5j: a new plan applies its modules, limits and features at once. Saving the same plan
  // ("Plan & limits" tab) keeps earlier overrides and changes only the fields sent.
  const base = planChanged ? resolveHospitalPackage({}, plan) : before;
  const modules = planChanged ? autoRepairModuleDependencies(plan.modules) : hospital.enabledModules;

  // Modules taken away by the change become read-only (data kept, no new writes or assignments);
  // modules that come back are writable again
  const removed = hospital.enabledModules.filter((m) => !modules.includes(m));
  const readOnlyModules = [...new Set([...before.readOnlyModules, ...removed])].filter((m) => !modules.includes(m));

  const limits = { ...buildLimits(base, data.overrides ?? {}), read_only_modules: readOnlyModules };
  assertLimitsFitModules(limits, modules);

  const direction = planDirection(before, resolveHospitalPackage(limits, plan), hospital.enabledModules, modules);

  const updated = await prisma.hospital.update({
    where: { id },
    data: {
      planId: data.planId, billingCycle: data.billingCycle, limits, updatedBy: actorId,
      ...(planChanged && { enabledModules: modules }),
    },
  });

  await audit({
    userId: actorId, hospitalId: id, action: 'hospital.plan_change', module: 'hospitals',
    entityId: id,
    oldValues: { planId: hospital.planId, billingCycle: hospital.billingCycle, limits: hospital.limits as Record<string, unknown> },
    newValues: { planId: data.planId, billingCycle: data.billingCycle, limits, direction, modulesMadeReadOnly: removed },
  });

  return updated;
}

// ─── Update modules ───────────────────────────────────────────────────────────
export async function updateModules(id: string, data: UpdateModulesInput, actorId: string) {
  const hospital = await prisma.hospital.findUnique({ where: { id } });
  if (!hospital) throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });

  let modules: string[];
  if (data.resetToPlan) {
    const plan = await prisma.plan.findUniqueOrThrow({ where: { id: hospital.planId }, select: { modules: true } });
    modules = autoRepairModuleDependencies(plan.modules);
  } else {
    modules = [...new Set(data.enabledModules ?? [])];
    if (data.autoRepair && modules.every((m) => ALL_MODULE_KEYS.includes(m))) modules = autoRepairModuleDependencies(modules);
    assertValidModules(modules);
  }

  const plan = await prisma.plan.findUniqueOrThrow({ where: { id: hospital.planId } });
  const pkg = resolveHospitalPackage(hospital.limits, plan);
  if (pkg.accessFeatures.includes('live_tracking') && !modules.includes('live_tracking')) {
    throw Object.assign(new Error('live_tracking module cannot be removed while the live_tracking access feature is on; remove the feature in Plan & limits first'),
      { status: 400, code: 'VALIDATION_ERROR' });
  }
  // A module switched back on is no longer read-only
  const limitsJson = (hospital.limits && typeof hospital.limits === 'object' ? hospital.limits : {}) as Record<string, unknown>;
  const readOnly = pkg.readOnlyModules.filter((m) => !modules.includes(m));
  const limitsUpdate = readOnly.length !== pkg.readOnlyModules.length ? { limits: { ...limitsJson, read_only_modules: readOnly } } : {};

  await prisma.hospital.update({ where: { id }, data: { enabledModules: modules, ...limitsUpdate, updatedBy: actorId } });
  await audit({
    userId: actorId, hospitalId: id, action: 'hospital.modules_update', module: 'hospitals', entityId: id,
    oldValues: { enabledModules: hospital.enabledModules }, newValues: { enabledModules: modules, resetToPlan: !!data.resetToPlan },
  });
  // Section 5c: the roles these modules make available
  return { enabledModules: modules, rolesAvailable: resolveUnlockedRoles(modules) };
}

// ─── Change status ────────────────────────────────────────────────────────────
export async function changeStatus(id: string, data: ChangeStatusInput, actorId: string, ip?: string) {
  const hospital = await prisma.hospital.findUnique({ where: { id } });
  if (!hospital) throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });

  // Map 'reactivated' -> 'active'
  const targetStatus = data.status === 'reactivated' ? 'active' : data.status;

  if (!isValidTransition(hospital.status, targetStatus)) {
    throw Object.assign(
      new Error(`Cannot transition from ${hospital.status} to ${targetStatus}`),
      { status: 422, code: 'INVALID_TRANSITION' }
    );
  }

  // Confirm code check for termination
  if (data.status === 'terminated' && data.confirmCode !== hospital.code) {
    throw Object.assign(new Error('Hospital code does not match'), { status: 400, code: 'CONFIRM_CODE_MISMATCH' });
  }

  const updateData: Record<string, unknown> = {
    status: targetStatus,
    statusReason: data.reason ?? null,
    updatedBy: actorId,
  };
  if (targetStatus === 'suspended') updateData.suspendedAt = new Date();
  if (targetStatus === 'terminated') updateData.terminatedAt = new Date();

  await prisma.hospital.update({ where: { id }, data: updateData });

  if (targetStatus === 'suspended') {
    await sendTemplatedEmail('HOSPITAL_SUSPENDED', hospital.email, {
      hospital_name: hospital.name,
      reason: data.reason ?? 'Administrative action',
      contact: await supportContact(),
    });
  }

  await audit({
    userId: actorId, hospitalId: id,
    action: `hospital.${targetStatus}`, module: 'hospitals',
    entityId: id, ip,
    oldValues: { status: hospital.status },
    newValues: { status: targetStatus, reason: data.reason },
  });
}

// ─── Hospital admins ──────────────────────────────────────────────────────────
export async function getHospitalAdmins(id: string) {
  const hospital = await prisma.hospital.findUnique({ where: { id } });
  if (!hospital) throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });

  return prisma.user.findMany({
    where: { hospitalId: id, role: 'hospital_admin' },
    select: { id: true, name: true, email: true, mobile: true, status: true, lastLoginAt: true, createdAt: true },
  });
}

export async function addHospitalAdmin(id: string, data: AddAdminInput, actorId: string) {
  const hospital = await prisma.hospital.findUnique({ where: { id } });
  if (!hospital) throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });

  const smtpReady = await isSmtpConfigured();
  if (!smtpReady) throw Object.assign(new Error('SMTP not configured'), { status: 422, code: 'SMTP_NOT_CONFIGURED' });

  const emailExists = await prisma.user.findFirst({ where: { email: { equals: data.email, mode: 'insensitive' } } });
  if (emailExists) throw Object.assign(new Error('Email already in use'), { status: 409, code: 'CONFLICT' });
  if (await prisma.user.findFirst({ where: { mobile: data.mobile } })) {
    throw Object.assign(new Error('Mobile number already in use'), { status: 409, code: 'CONFLICT' });
  }
  if (hospital.status === 'terminated') throw Object.assign(new Error('Hospital is terminated'), { status: 409, code: 'INVALID_STATUS' });

  const tempPassword = generateTempPassword();
  const tempHash = await hashPassword(tempPassword);

  const user = await prisma.user.create({
    data: {
      hospitalId: id,
      name: data.name,
      email: data.email,
      mobile: data.mobile,
      role: 'hospital_admin',
      passwordHash: tempHash,
      mustChangePassword: true,
      status: 'active',
      createdBy: actorId,
      updatedBy: actorId,
    },
  });

  await sendTemplatedEmail('HOSPITAL_ADMIN_WELCOME', data.email, {
    admin_name: data.name,
    hospital_name: hospital.name,
    portal_url: await portalUrl(hospital.subdomain),
    email: data.email,
    temp_password: tempPassword,
  });

  await audit({ userId: actorId, hospitalId: id, action: 'hospital.admin_add', module: 'hospitals', entityId: user.id, newValues: { adminEmail: data.email } });

  const { passwordHash: _ph, tempPasswordHash: _th, ...safe } = user;
  return safe;
}

export async function resendAdminLogin(hospitalId: string, userId: string, actorId: string) {
  const user = await prisma.user.findFirst({ where: { id: userId, hospitalId, role: 'hospital_admin' } });
  if (!user) throw Object.assign(new Error('Admin user not found'), { status: 404, code: 'NOT_FOUND' });
  if (user.status !== 'active') throw Object.assign(new Error('Activate this admin before resending the login'), { status: 409, code: 'INVALID_STATUS' });
  if (!(await isSmtpConfigured())) throw Object.assign(new Error('SMTP not configured'), { status: 422, code: 'SMTP_NOT_CONFIGURED' });

  const hospital = await prisma.hospital.findUniqueOrThrow({ where: { id: hospitalId } });
  const tempPassword = generateTempPassword();
  const tempHash = await hashPassword(tempPassword);
  const expiry = new Date(Date.now() + (await getSecuritySettings()).temp_password_expiry_minutes * 60 * 1000);

  await prisma.user.update({
    where: { id: userId },
    data: { tempPasswordHash: tempHash, tempPasswordExpiresAt: expiry, mustChangePassword: true, updatedBy: actorId },
  });

  await sendTemplatedEmail('HOSPITAL_ADMIN_WELCOME', user.email, {
    admin_name: user.name,
    hospital_name: hospital.name,
    portal_url: await portalUrl(hospital.subdomain),
    email: user.email,
    temp_password: tempPassword,
  });

  await audit({ userId: actorId, hospitalId, action: 'hospital.admin_resend_login', module: 'hospitals', entityId: userId });
}

// "Deactivate" on the Admin users tab (spec 5.3). The last active admin cannot be deactivated,
// so the hospital is never left without someone who can sign in.
export async function setHospitalAdminStatus(hospitalId: string, userId: string, data: AdminStatusInput, actorId: string) {
  const user = await prisma.user.findFirst({ where: { id: userId, hospitalId, role: 'hospital_admin' } });
  if (!user) throw Object.assign(new Error('Admin user not found'), { status: 404, code: 'NOT_FOUND' });
  if (user.status === data.status) return { id: userId, status: data.status };

  if (data.status === 'inactive') {
    const others = await prisma.user.count({ where: { hospitalId, role: 'hospital_admin', status: 'active', id: { not: userId } } });
    if (others === 0) throw Object.assign(new Error('Cannot deactivate the last active admin of this hospital'), { status: 422, code: 'LAST_HOSPITAL_ADMIN' });
  }

  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { status: data.status, updatedBy: actorId } }),
    ...(data.status === 'inactive'
      ? [prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } })]
      : []),
  ]);
  await audit({
    userId: actorId, hospitalId, action: data.status === 'inactive' ? 'hospital.admin_deactivate' : 'hospital.admin_activate',
    module: 'hospitals', entityId: userId, oldValues: { status: user.status }, newValues: { status: data.status },
  });
  return { id: userId, status: data.status };
}

// ─── Check subdomain ──────────────────────────────────────────────────────────
export async function checkSubdomain(value: string): Promise<{ available: boolean }> {
  const exists = await prisma.hospital.findUnique({ where: { subdomain: value } });
  return { available: !exists };
}

// ─── Export ───────────────────────────────────────────────────────────────────
export async function exportHospitals(query: Partial<HospitalFilterInput>): Promise<Buffer> {
  const hospitals = await prisma.hospital.findMany({
    where: buildHospitalWhere(query),
    include: { plan: { select: { name: true } }, ...firstAdmin },
    orderBy: { createdAt: 'desc' },
  });

  const rows = hospitals.map((h) => ({
    code: h.code, name: h.name, legal_name: h.legalName,
    type: h.hospitalType, email: h.email, phone: h.phone,
    city: h.city, state: h.state, pincode: h.pincode,
    subdomain: h.subdomain, plan: h.plan.name,
    billing_cycle: h.billingCycle, status: h.status,
    ends_on: (h.status === 'trial' ? h.trialEndsAt : h.subscriptionEndsAt)?.toISOString().slice(0, 10) ?? '',
    admin_email: h.users[0]?.email ?? '',
    created_at: h.createdAt.toISOString(),
  }));

  return buildExcelBuffer('Hospitals', [
    { header: 'Code', key: 'code', width: 12 },
    { header: 'Hospital Name', key: 'name', width: 30 },
    { header: 'Legal Name', key: 'legal_name', width: 30 },
    { header: 'Type', key: 'type', width: 20 },
    { header: 'Email', key: 'email', width: 30 },
    { header: 'Phone', key: 'phone', width: 15 },
    { header: 'City', key: 'city', width: 20 },
    { header: 'State', key: 'state', width: 20 },
    { header: 'Pincode', key: 'pincode', width: 10 },
    { header: 'Subdomain', key: 'subdomain', width: 20 },
    { header: 'Plan', key: 'plan', width: 20 },
    { header: 'Billing Cycle', key: 'billing_cycle', width: 15 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Trial / subscription ends', key: 'ends_on', width: 16 },
    { header: 'Admin email', key: 'admin_email', width: 30 },
    { header: 'Created At', key: 'created_at', width: 20 },
  ], rows);
}

// ─── Hospital Config (section 5b) ────────────────────────────────────────────
// Stored config over the factory values, so hospitals created before section 8 still show every
// section. The type flags come from the hospital-type preset when not stored.
function effectiveConfig(hospital: { hospitalType: string; config: unknown }): Record<string, unknown> {
  const preset = HOSPITAL_TYPE_CONFIG[hospital.hospitalType as HospitalType] ?? HOSPITAL_TYPE_CONFIG.clinic;
  return deepMerge<Record<string, unknown>>({ ...FACTORY_HOSPITAL_DEFAULTS }, preset.defaultConfig, hospital.config ?? {});
}

export async function getHospitalConfig(id: string) {
  const hospital = await prisma.hospital.findUnique({ where: { id }, select: { id: true, hospitalType: true, config: true } });
  if (!hospital) {
    throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });
  }
  return effectiveConfig(hospital);
}

// PUT and PATCH: the body (any subset, nested objects merge, arrays replace) is merged into the
// current config and the result must pass HospitalConfigSchema
export async function updateHospitalConfig(id: string, data: Record<string, unknown>, actorId: string) {
  const hospital = await prisma.hospital.findUnique({ where: { id }, select: { id: true, hospitalType: true, config: true } });
  if (!hospital) {
    throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });
  }
  const before = effectiveConfig(hospital);
  const merged = parseHospitalConfig(deepMerge(before, data));

  await prisma.hospital.update({
    where: { id },
    data: { config: merged as unknown as import('@prisma/client').Prisma.InputJsonValue, updatedBy: actorId },
  });
  await audit({
    userId: actorId, hospitalId: id, action: 'hospital.config_update', module: 'hospitals', entityId: id,
    oldValues: (hospital.config ?? {}) as Record<string, unknown>, newValues: data,
  });
  return merged;
}

// ─── Active Roles for Hospital ───────────────────────────────────────────────
export async function getHospitalRoles(id: string) {
  const hospital = await prisma.hospital.findUnique({
    where: { id },
    select: { id: true, name: true, enabledModules: true, config: true },
  });
  if (!hospital) {
    throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });
  }

  // Section 5d: roles and sub-roles available from the enabled modules, with their template version
  const roleTemplates = await rolesForModules(hospital.enabledModules, resolveUnlockedRoles(hospital.enabledModules));
  const activeRoles = roleTemplates.map((r) => r.roleCode);

  // [V2] Also shows tenant's custom roles and active module-to-role mappings reported by the hospital
  // Flags any mapping assigned to a module outside the active package with a prominent warning flag
  const hospitalConfig = (hospital.config && typeof hospital.config === 'object') ? (hospital.config as Record<string, unknown>) : {};
  const customRoles = Array.isArray(hospitalConfig.custom_roles) ? hospitalConfig.custom_roles : [];
  const moduleRoleMappings = (hospitalConfig.module_role_mappings && typeof hospitalConfig.module_role_mappings === 'object')
    ? (hospitalConfig.module_role_mappings as Record<string, string[]>)
    : {};

  const enabledSet = new Set(hospital.enabledModules);
  const auditedMappings = Object.entries(moduleRoleMappings).map(([role, mods]) => {
    const modulesList = Array.isArray(mods) ? mods : [];
    const outOfPackageModules = modulesList.filter((m) => !enabledSet.has(m));
    return {
      role,
      modules: modulesList,
      outOfPackageModules,
      hasOutOfPackage: outOfPackageModules.length > 0,
    };
  });

  return {
    hospitalId: hospital.id,
    hospitalName: hospital.name,
    enabledModules: hospital.enabledModules,
    activeRoles,
    roleTemplates,
    customRoles,
    moduleRoleMappings: auditedMappings,
  };
}

// ─── Aggregated Platform Usage Metrics ───────────────────────────────────────
export async function getHospitalUsage(id: string) {
  const hospital = await prisma.hospital.findUnique({
    where: { id },
    include: { plan: true },
  });
  if (!hospital) {
    throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const pkg = resolveHospitalPackage(hospital.limits, hospital.plan);

  const [activeUsersCount, hospitalAdminsCount, totalUsersCount] = await Promise.all([
    prisma.user.count({ where: { hospitalId: id, status: 'active' } }),
    prisma.user.count({ where: { hospitalId: id, role: 'hospital_admin' } }),
    prisma.user.count({ where: { hospitalId: id } }),
  ]);

  const isOnline = hospital.status === 'active' || hospital.status === 'trial';
  // Section 5e: users by role, beds by bed type, branches and storage against the limits
  const usage = await computeUsage(hospital);

  return {
    ...usage,
    hospitalId: hospital.id,
    hospitalCode: hospital.code,
    hospitalName: hospital.name,
    status: hospital.status,
    limits: {
      maxUsers: pkg.maxUsers,
      maxBeds: pkg.maxBeds,
      maxBranches: pkg.maxBranches,
      storageGb: pkg.storageGb,
      smsCredits: pkg.smsCredits,
      roleUserCaps: pkg.roleUserCaps,
      accessFeatures: pkg.accessFeatures,
      unlimitedUsers: pkg.unlimitedUsers,
      readOnlyModules: pkg.readOnlyModules,
    },
    usage: {
      activeUsers: activeUsersCount,
      adminUsers: hospitalAdminsCount,
      totalUsers: totalUsersCount,
      storageUsedGb: 0,
      smsCreditsUsed: 0,
    },
    connection: {
      isOnline,
      notConnected: usage.notConnected,
      lastSyncAt: hospital.updatedAt,
      retentionPolicyYears: 7,
    },
  };
}

// ─── Onboarding Checklist (section 5f) ───────────────────────────────────────
export async function getHospitalOnboarding(id: string) {
  const hospital = await prisma.hospital.findUnique({
    where: { id }, select: { id: true, name: true, code: true, status: true, enabledModules: true },
  });
  if (!hospital) {
    throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });
  }
  const result = await computeOnboarding(hospital);
  return {
    hospitalId: hospital.id,
    hospitalName: hospital.name,
    hospitalCode: hospital.code,
    status: hospital.status,
    ...result,
    // Same items in the { key, label, completed } shape the first version of this endpoint returned
    checklist: result.items.map((i) => ({ key: i.key, label: i.label, completed: i.done })),
  };
}

// ─── Package Entitlements (Section 5i) ─────────────────────────────────────────
export async function getHospitalEntitlements(id: string) {
  const hospital = await prisma.hospital.findUnique({ where: { id }, include: { plan: true } });
  if (!hospital) {
    throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const pkg = resolveHospitalPackage(hospital.limits, hospital.plan);
  const maxUsers = pkg.unlimitedUsers ? UNLIMITED_USERS : pkg.maxUsers;
  const usage = await computeUsage(hospital);

  return {
    hospitalId: hospital.id,
    hospitalCode: hospital.code,
    hospitalName: hospital.name,
    enabledModules: hospital.enabledModules,
    // Section 5j: removed by a downgrade; data stays readable, no new writes or role assignments
    readOnlyModules: pkg.readOnlyModules,
    rolesAvailable: resolveUnlockedRoles(hospital.enabledModules),
    limits: {
      maxUsers,
      maxBeds: pkg.maxBeds,
      maxBranches: pkg.maxBranches,
      storageGb: pkg.storageGb,
      smsCredits: pkg.smsCredits,
      roleUserCaps: pkg.roleUserCaps,
      accessFeatures: pkg.accessFeatures,
      unlimitedUsers: pkg.unlimitedUsers,
    },
    roleUserCaps: pkg.roleUserCaps,
    accessFeatures: pkg.accessFeatures,
    unlimitedUsers: pkg.unlimitedUsers,
    currentUsage: {
      totalUsers: usage.totalUsers,
      maxUsers,
      usersByRole: usage.usersByRole,
      totalBeds: usage.totalBeds,
      maxBeds: pkg.maxBeds,
      branches: usage.branches,
      storageUsedGb: usage.storageUsedGb,
      nearLimit: usage.nearLimit,
    },
  };
}

const UNLIMITED_USERS = 999999;
const NEAR_LIMIT_EMAIL_INTERVAL_MS = 24 * 3600 * 1000;
const NEAR_LIMIT_PERCENT_EMAIL = 90;

type EntitlementHospital = { id: string; name: string; code: string; plan: { name: string } };

async function refuse(hospitalId: string, actorId: string | undefined, details: Record<string, unknown>, result: Record<string, unknown>) {
  await audit({
    userId: actorId ?? null, hospitalId, action: 'ENTITLEMENT_REFUSED', module: 'entitlements', entityId: hospitalId,
    newValues: { ...details, reason: result.reason },
  });
  return { allowed: false, ...result };
}

/**
 * Rule 12: email HOSPITAL_NEAR_LIMIT to active Super Admins when a limit reaches 90 percent.
 * At most once a day per hospital and limit (tracked through the audit log), never blocking the check.
 */
async function notifyNearLimit(h: EntitlementHospital, limitType: string, used: number, limit: number) {
  const percent = Math.round((used / limit) * 100);
  if (percent < NEAR_LIMIT_PERCENT_EMAIL) return;
  const recent = await prisma.auditLog.findFirst({
    where: {
      hospitalId: h.id, action: 'hospital.near_limit_notified',
      createdAt: { gte: new Date(Date.now() - NEAR_LIMIT_EMAIL_INTERVAL_MS) },
      newValues: { path: ['limitType'], equals: limitType },
    },
    select: { id: true },
  });
  if (recent) return;
  const admins = await prisma.user.findMany({ where: { role: 'super_admin', status: 'active' }, select: { email: true } });
  await audit({
    userId: null, hospitalId: h.id, action: 'hospital.near_limit_notified', module: 'entitlements', entityId: h.id,
    newValues: { limitType, used, limit, percent, recipients: admins.length },
  });
  for (const admin of admins) {
    sendTemplatedEmail('HOSPITAL_NEAR_LIMIT', admin.email, {
      hospital_name: h.name, hospital_code: h.code, usage_percent: String(percent), limit_type: limitType,
      plan_name: h.plan.name, current_usage: String(used), max_limit: String(limit),
    }).catch(() => {});
  }
}
export async function checkHospitalEntitlement(id: string, data: CheckEntitlementInput, actorId?: string) {
  const hospital = await prisma.hospital.findUnique({ where: { id }, include: { plan: true } });
  if (!hospital) {
    throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const pkg = resolveHospitalPackage(hospital.limits, hospital.plan);
  const maxUsers = pkg.unlimitedUsers ? UNLIMITED_USERS : pkg.maxUsers;
  const isStandardRole = (r: string) => (HOSPITAL_ROLES as readonly string[]).includes(r);
  // Standard roles need their modules (rule 4); custom roles are the hospital's own and pass
  const roleUnavailable = (r: string) => isStandardRole(r) && !resolveUnlockedRoles(hospital.enabledModules).includes(r);

  if (data.action === 'create_user') {
    if (data.role && roleUnavailable(data.role)) {
      return refuse(id, actorId, { action: 'create_user', role: data.role }, {
        reason: 'ROLE_NOT_AVAILABLE', message: `Role ${data.role} is not available: its modules are not in the package`,
      });
    }

    const usage = await computeUsage(hospital);
    if (!pkg.unlimitedUsers && usage.totalUsers >= maxUsers) {
      return refuse(id, actorId, { action: 'create_user', role: data.role, totalUsers: usage.totalUsers, limit: maxUsers }, {
        reason: 'TOTAL_USER_LIMIT_EXCEEDED', message: 'Total user limit reached for this package',
        currentUsage: usage.totalUsers, limit: maxUsers,
      });
    }

    const cap = data.role ? pkg.roleUserCaps[data.role] : undefined;
    const roleCount = data.role ? (usage.usersByRole[data.role] ?? 0) : 0;
    if (typeof cap === 'number' && roleCount >= cap) {
      return refuse(id, actorId, { action: 'create_user', role: data.role, currentRoleCount: roleCount, cap }, {
        reason: 'ROLE_CAP_EXCEEDED', message: `User cap reached for role ${data.role}`, currentUsage: roleCount, limit: cap,
      });
    }

    // Usage once this user is created
    if (!pkg.unlimitedUsers && maxUsers > 0) await notifyNearLimit(hospital, 'users', usage.totalUsers + 1, maxUsers);
    if (data.role && typeof cap === 'number' && cap > 0) await notifyNearLimit(hospital, `role_cap:${data.role}`, roleCount + 1, cap);

    return { allowed: true, currentUsage: usage.totalUsers, limit: maxUsers };
  }

  if (data.action === 'assign_module') {
    const details = { action: 'assign_module', module: data.module, role: data.role, userId: data.userId };
    if (data.module && pkg.readOnlyModules.includes(data.module)) {
      return refuse(id, actorId, details, {
        reason: 'MODULE_READ_ONLY', message: `Module "${data.module}" was removed by a downgrade: its data is read-only and it cannot be assigned`,
      });
    }
    if (!data.module || !hospital.enabledModules.includes(data.module)) {
      return refuse(id, actorId, details, {
        reason: 'MODULE_NOT_IN_PACKAGE', message: `Module "${data.module}" is not included in the active package`,
      });
    }
    if (data.role && roleUnavailable(data.role)) {
      return refuse(id, actorId, details, {
        reason: 'ROLE_NOT_AVAILABLE', message: `Role ${data.role} is not available: its modules are not in the package`,
      });
    }
    return { allowed: true, module: data.module, ...(data.role && { role: data.role }) };
  }

  if (data.action === 'enable_feature') {
    if (!data.feature || !pkg.accessFeatures.includes(data.feature)) {
      return refuse(id, actorId, { action: 'enable_feature', feature: data.feature }, {
        reason: 'FEATURE_NOT_IN_PACKAGE', message: `Feature "${data.feature}" is not included in the active package`,
      });
    }
    return { allowed: true, feature: data.feature };
  }

  if (data.action === 'grant_user_access') {
    // Per-user extra access (section 2): only package modules, none read-only, and clinical
    // writing only for users with a council registration number (rule 15)
    const permissions = data.permissions ?? {};
    const details = { action: 'grant_user_access', userId: data.userId, role: data.role, modules: Object.keys(permissions) };
    // Read-only (downgraded) modules: their data may still be viewed, exported and printed
    const readActions = ['view', 'export', 'print'];
    const readOnly = Object.entries(permissions)
      .filter(([m, actions]) => pkg.readOnlyModules.includes(m) && actions.some((a) => !readActions.includes(a)))
      .map(([m]) => m);
    if (readOnly.length) {
      return refuse(id, actorId, details, {
        reason: 'MODULE_READ_ONLY', message: `Modules removed by a downgrade are read-only: ${readOnly.join(', ')}`, modules: readOnly,
      });
    }
    const outside = Object.keys(permissions).filter((m) => !hospital.enabledModules.includes(m) && !pkg.readOnlyModules.includes(m));
    if (outside.length) {
      return refuse(id, actorId, details, {
        reason: 'MODULE_NOT_IN_PACKAGE', message: `Modules not in the active package: ${outside.join(', ')}`, modules: outside,
      });
    }
    const clinical = validateClinicalWritingAccess(permissions, !!data.councilRegistrationNumber?.trim());
    if (!clinical.allowed) {
      return refuse(id, actorId, details, { reason: 'COUNCIL_REGISTRATION_REQUIRED', message: clinical.reason });
    }
    return { allowed: true };
  }

  throw Object.assign(new Error('Invalid entitlement action'), { status: 400, code: 'INVALID_ACTION' });
}
