/**
 * Statutory Clinical Writing Governance (Rule 15):
 * Clinical write actions (create, edit, approve) on clinical modules
 * (opd, ipd, nursing, icu_nicu, ot, emergency) can ONLY be granted to staff
 * possessing an active statutory medical/nursing/pharmacy council
 * registration number.
 */

export const CLINICAL_MODULES = ['opd', 'ipd', 'nursing', 'icu_nicu', 'ot', 'emergency'] as const;
export type ClinicalModule = (typeof CLINICAL_MODULES)[number];

export const CLINICAL_WRITE_ACTIONS = ['create', 'edit', 'approve'] as const;

/**
 * Checks if a given permission dictionary includes any clinical write action.
 */
export function hasClinicalWritingPermissions(permissions: Record<string, string[]>): boolean {
  for (const mod of CLINICAL_MODULES) {
    const actions = permissions[mod] ?? [];
    if (actions.some((a) => (CLINICAL_WRITE_ACTIONS as readonly string[]).includes(a))) {
      return true;
    }
  }
  return false;
}

/**
 * Validates whether the given staff member is eligible for the requested permissions.
 */
export function validateClinicalWritingAccess(
  permissions: Record<string, string[]>,
  hasCouncilRegNo: boolean
): { allowed: boolean; reason?: string } {
  if (hasClinicalWritingPermissions(permissions) && !hasCouncilRegNo) {
    return {
      allowed: false,
      reason: 'Clinical writing permissions (create, edit, approve on OPD, IPD, Nursing, ICU/NICU, OT, Emergency) require a verified statutory council registration number',
    };
  }
  return { allowed: true };
}
