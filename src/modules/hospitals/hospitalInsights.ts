import { prisma } from '../../db/prisma';
import { resolveUnlockedRoles } from '../../utils/moduleDependencies';
import { resolveHospitalPackage } from '../../utils/packageEntitlements';
import { readImportedRows } from '../imports/imports.service';

// Section 5e/5f and section 10: usage and onboarding computed from what the platform holds —
// platform users, completed data imports and invoices. Departments, beds, prices, rosters and print
// reviews live in the hospital backend; until it reports them (HospitalSideSummary) those figures
// come from the imports, and anything only the hospital side knows is marked notConnected.
// Aggregated counts only: never patient-identifiable data (rule 9).

export const NEAR_LIMIT_PERCENT = 90;

/** Counts the hospital backend would report. Not connected yet: always null. */
export interface HospitalSideSummary {
  usersByRole: Record<string, number>;
  bedsByType: Record<string, number>;
  branches: number;
  storageUsedGb: number;
  departments: number;
  rosterPublished: boolean;
  printTemplatesReviewed: boolean;
  moduleAccessReviewed?: boolean;
  counterCashLedgerSetup?: boolean;
  pharmacyStockEntered?: boolean;
  inspectionsEntered?: boolean;
}
export async function getHospitalSideSummary(_hospitalId: string): Promise<HospitalSideSummary | null> {
  return null;
}

type HospitalRow = {
  id: string; status: string; enabledModules: string[]; limits: unknown;
  plan: {
    maxUsers: number;
    maxBeds: number;
    maxBranches: number;
    storageGb: number;
    roleUserCaps?: unknown;
    accessFeatures?: unknown;
    unlimitedUsers?: unknown;
  };
};

const countBy = (rows: Array<Record<string, unknown>>, key: string) => {
  const out: Record<string, number> = {};
  for (const r of rows) {
    const k = String(r[key] ?? 'unknown');
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
};

function meter(used: number, limit: number) {
  const percent = limit > 0 ? Math.round((used / limit) * 100) : 0;
  return { used, limit, percent, nearLimit: limit > 0 && percent >= NEAR_LIMIT_PERCENT };
}

export async function computeUsage(h: HospitalRow) {
  const side = await getHospitalSideSummary(h.id);
  const pkg = resolveHospitalPackage(h.limits, h.plan);
  const max = { users: pkg.maxUsers, beds: pkg.maxBeds, branches: pkg.maxBranches, storageGb: pkg.storageGb };
  const roleUserCaps = pkg.roleUserCaps;

  let usersByRole: Record<string, number>;
  let bedsByType: Record<string, number>;
  if (side) {
    ({ usersByRole, bedsByType } = side);
  } else {
    const [admins, staff, beds] = await Promise.all([
      prisma.user.count({ where: { hospitalId: h.id, role: 'hospital_admin', status: 'active' } }),
      readImportedRows(h.id, 'staff'),
      readImportedRows(h.id, 'wards_beds'),
    ]);
    usersByRole = countBy(staff, 'role_code');
    usersByRole.hospital_admin = (usersByRole.hospital_admin ?? 0) + admins;
    bedsByType = countBy(beds, 'bed_type_code');
  }
  const totalUsers = Object.values(usersByRole).reduce((a, b) => a + b, 0);
  const totalBeds = Object.values(bedsByType).reduce((a, b) => a + b, 0);
  const branches = side?.branches ?? 0;
  const storageUsedGb = side?.storageUsedGb ?? 0;

  const isUnlimitedUsers = pkg.unlimitedUsers;

  const roleCapsUtilisation: Record<string, ReturnType<typeof meter>> = {};
  for (const [role, cap] of Object.entries(roleUserCaps)) {
    if (typeof cap === 'number' && cap > 0) {
      roleCapsUtilisation[role] = meter(usersByRole[role] ?? 0, cap);
    }
  }

  const utilisation = {
    users: isUnlimitedUsers ? { used: totalUsers, limit: 0, percent: 0, nearLimit: false } : meter(totalUsers, max.users),
    beds: meter(totalBeds, max.beds),
    branches: meter(branches, max.branches),
    storage: meter(storageUsedGb, max.storageGb),
    roleCaps: roleCapsUtilisation,
  };

  const nearLimitMetrics = Object.entries(utilisation)
    .filter(([k, m]) => k !== 'roleCaps' && (m as { nearLimit?: boolean }).nearLimit)
    .map(([k]) => k);

  const nearLimitRoleCaps = Object.entries(roleCapsUtilisation)
    .filter(([, m]) => m.nearLimit)
    .map(([role]) => `role_cap:${role}`);

  const nearLimit = [...nearLimitMetrics, ...nearLimitRoleCaps];

  return {
    usersByRole, totalUsers, bedsByType, totalBeds, branches, storageUsedGb, utilisation,
    roleUserCaps,
    nearLimit,
    notConnected: !side,
    source: side ? 'hospital_backend' : 'platform_users_and_imports',
  };
}

export interface OnboardingItem {
  key: string;
  label: string;
  required: boolean;
  done: boolean;
  // Done only once the hospital backend reports it
  notConnected?: boolean;
  detail?: string;
}

export async function computeOnboarding(h: { id: string; enabledModules: string[] }) {
  const modules = new Set(h.enabledModules);
  const side = await getHospitalSideSummary(h.id);
  const [admins, staff, beds, prices, paidInvoices, drugStock, inspectionsImport] = await Promise.all([
    prisma.user.findMany({ where: { hospitalId: h.id, role: 'hospital_admin' }, select: { mustChangePassword: true, lastLoginAt: true } }),
    readImportedRows(h.id, 'staff'),
    readImportedRows(h.id, 'wards_beds'),
    readImportedRows(h.id, 'price_list'),
    prisma.invoice.count({ where: { hospitalId: h.id, status: 'paid' } }),
    readImportedRows(h.id, 'drug_stock'),
    readImportedRows(h.id, 'inspections_history'),
  ]);

  const priceTypes = new Set(prices.map((p) => String(p.price_type)));
  const neededPrices = [
    'consultation_per_doctor',
    ...(modules.has('ipd') ? ['bed_charge'] : []),
    ...(modules.has('lab') ? ['lab_test'] : []),
    ...(modules.has('radiology') ? ['radiology'] : []),
  ];
  const missingPrices = neededPrices.filter((p) => !priceTypes.has(p));

  const roles = resolveUnlockedRoles(h.enabledModules);
  const staffRoles = new Set(staff.map((s) => String(s.role_code)));
  if (admins.length) staffRoles.add('hospital_admin');
  const missingRoles = roles.filter((r) => !staffRoles.has(r));

  const departments = side ? side.departments > 0 : staff.some((s) => s.department) || beds.length > 0;

  const items: OnboardingItem[] = [
    { key: 'admin_logged_in', label: 'Hospital Admin logged in and changed password', required: true,
      done: admins.some((a) => !a.mustChangePassword && a.lastLoginAt !== null) },
    { key: 'departments_created', label: 'Departments created', required: true, done: departments },
    { key: 'wards_beds_created', label: 'Wards, rooms and beds created', required: modules.has('ipd'),
      done: !modules.has('ipd') || (side ? Object.keys(side.bedsByType).length > 0 : beds.length > 0) },
    { key: 'prices_set', label: 'Prices set (consultation fees, bed charges, lab, radiology)', required: true,
      done: missingPrices.length === 0, ...(missingPrices.length && { detail: `Missing: ${missingPrices.join(', ')}` }) },
    { key: 'users_for_each_role', label: 'Users created for each available role', required: true,
      done: missingRoles.length === 0, ...(missingRoles.length && { detail: `No users yet for: ${missingRoles.join(', ')}` }) },
    { key: 'duty_roster_published', label: 'Duty roster published', required: modules.has('nursing'),
      done: !modules.has('nursing') || !!side?.rosterPublished, ...(!side && modules.has('nursing') && { notConnected: true }) },
    { key: 'print_templates_reviewed', label: 'Print templates reviewed', required: true,
      done: !!side?.printTemplatesReviewed, ...(!side && { notConnected: true }) },
    { key: 'first_invoice_paid', label: 'First invoice paid', required: true, done: paidInvoices > 0 },
    // [V2] 4 new onboarding checklist items:
    { key: 'module_access_reviewed', label: 'Hospital Admin reviewed module access', required: true,
      done: !!side?.moduleAccessReviewed, ...(!side && { notConnected: true }) },
    { key: 'counter_cash_ledger_setup', label: 'Counter cash ledger setup (opening float)', required: modules.has('billing'),
      done: !modules.has('billing') || !!side?.counterCashLedgerSetup, ...(!side && modules.has('billing') && { notConnected: true }) },
    { key: 'pharmacy_opening_stock', label: 'Pharmacy opening stock entered', required: modules.has('pharmacy'),
      done: !modules.has('pharmacy') || (side ? !!side.pharmacyStockEntered : drugStock.length > 0),
      ...(!side && modules.has('pharmacy') && drugStock.length === 0 && { notConnected: true }) },
    { key: 'inspection_licences_entered', label: 'Inspections and licences/certificates entered', required: modules.has('inspections'),
      done: !modules.has('inspections') || (side ? !!side.inspectionsEntered : inspectionsImport.length > 0),
      ...(!side && modules.has('inspections') && inspectionsImport.length === 0 && { notConnected: true }) },
  ];
  const completedCount = items.filter((i) => i.done).length;
  return {
    completedCount,
    totalCount: items.length,
    percentage: Math.round((completedCount / items.length) * 100),
    overallStatus: completedCount === items.length ? 'completed' : 'in_progress',
    notConnected: !side,
    items,
  };
}
