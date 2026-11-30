import { ACCESS_FEATURES, HOSPITAL_ROLES } from '../config/constants';

// V2 package rules shared by plans (section 4) and per-hospital limits (section 5h).
// A "package" is the plan's values, or the hospital's copy of them in hospitals.limits.

export interface PackageShape {
  modules: string[];
  accessFeatures: string[];
  roleUserCaps: Record<string, number>;
  maxUsers: number;
  unlimitedUsers: boolean;
}

/** Problems with a package as a list of messages; empty when valid. */
export function packageProblems(p: PackageShape): string[] {
  const problems: string[] = [];
  const unknownFeatures = p.accessFeatures.filter((f) => !(ACCESS_FEATURES as readonly string[]).includes(f));
  if (unknownFeatures.length) problems.push(`Unknown access features: ${unknownFeatures.join(', ')}`);
  if (p.accessFeatures.includes('live_tracking') && !p.modules.includes('live_tracking')) {
    problems.push('live_tracking access feature requires the live_tracking module to be enabled');
  }
  const unknownRoles = Object.keys(p.roleUserCaps).filter((r) => !(HOSPITAL_ROLES as readonly string[]).includes(r));
  if (unknownRoles.length) problems.push(`Invalid hospital role codes in role caps: ${unknownRoles.join(', ')}`);
  if (!p.unlimitedUsers) {
    const sum = Object.values(p.roleUserCaps).reduce((a, b) => a + b, 0);
    if (sum > p.maxUsers) problems.push(`Sum of role user caps (${sum}) cannot exceed total max users (${p.maxUsers})`);
  }
  return problems;
}

/** Throws 400 VALIDATION_ERROR listing every problem (the error format only carries a message). */
export function assertValidPackage(p: PackageShape) {
  const problems = packageProblems(p);
  if (problems.length) {
    throw Object.assign(new Error(problems.join('; ')), { status: 400, code: 'VALIDATION_ERROR', problems });
  }
}

/** web_portal is always on (section 3). */
export function withWebPortal(features: string[]): string[] {
  return Array.from(new Set(['web_portal', ...features]));
}

type PlanLike = {
  maxUsers: number; maxBeds: number; maxBranches: number; storageGb: number; smsCredits?: number;
  roleUserCaps?: unknown; accessFeatures?: unknown; unlimitedUsers?: unknown;
};

const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** The hospital's effective package: hospitals.limits, falling back to the plan for missing keys. */
export function resolveHospitalPackage(limitsJson: unknown, plan: PlanLike) {
  const limits = asRecord(limitsJson);
  const caps = limits.role_user_caps !== undefined ? limits.role_user_caps : plan.roleUserCaps;
  const features = Array.isArray(limits.access_features) ? limits.access_features : plan.accessFeatures;
  const unlimitedUsers = Boolean(limits.unlimited_users ?? plan.unlimitedUsers);
  return {
    maxUsers: Number(limits.max_users ?? plan.maxUsers),
    maxBeds: Number(limits.max_beds ?? plan.maxBeds),
    maxBranches: Number(limits.max_branches ?? plan.maxBranches),
    storageGb: Number(limits.storage_gb ?? plan.storageGb),
    smsCredits: Number(limits.sms_credits ?? plan.smsCredits ?? 0),
    roleUserCaps: asRecord(caps) as Record<string, number>,
    accessFeatures: withWebPortal(Array.isArray(features) ? (features as string[]) : []),
    unlimitedUsers,
    // Section 5j: modules removed by a downgrade stay readable but cannot be written or assigned
    readOnlyModules: Array.isArray(limits.read_only_modules) ? (limits.read_only_modules as string[]) : [],
  };
}

export type HospitalPackage = ReturnType<typeof resolveHospitalPackage>;
