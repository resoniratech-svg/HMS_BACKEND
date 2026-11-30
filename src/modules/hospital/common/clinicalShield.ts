/**
 * Statutory Clinical Shield Utility (Rule 2)
 *
 * The receptionist is strictly an administrative and front-desk financial actor.
 * Under no circumstances does the receptionist access diagnoses, clinical notes,
 * doctor observations, laboratory test values/results, radiology imaging findings,
 * or prescriptions.
 */

export const RECEPTIONIST_ROLES = [
  'receptionist',
  'registration_clerk',
  'call_centre_agent',
  'admission_desk',
] as const;

export function isReceptionistRole(role?: string | null, subRole?: string | null): boolean {
  if (role && RECEPTIONIST_ROLES.includes(role as (typeof RECEPTIONIST_ROLES)[number])) {
    return true;
  }
  if (subRole && RECEPTIONIST_ROLES.includes(subRole as (typeof RECEPTIONIST_ROLES)[number])) {
    return true;
  }
  return false;
}

/**
 * Sanitizes a service_order record for receptionists:
 * Strips the entire `clinical` payload (indications, clinical questions, results, doctor notes).
 * Retains only administrative and billing data: id, orderNo, orderType, serviceCode, serviceName,
 * priority, paymentStatus, status, releasedAt, chargeId.
 */
export function sanitizeOrderForReceptionist<T extends Record<string, any>>(order: T): Omit<T, 'clinical'> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { clinical, ...safeOrder } = order;
  return safeOrder as Omit<T, 'clinical'>;
}

/**
 * Sanitizes an array of service orders for receptionists.
 */
export function sanitizeOrdersForReceptionist<T extends Record<string, any>>(orders: T[]): Array<Omit<T, 'clinical'>> {
  return orders.map((o) => sanitizeOrderForReceptionist(o));
}

/**
 * Sanitizes encounter data for receptionists:
 * Removes any clinical notes or diagnoses while preserving administrative admission and discharge trackers.
 */
export function sanitizeEncounterForReceptionist<T extends Record<string, any>>(encounter: T): T {
  const safe = { ...encounter };

  // Remove potential clinical fields if populated on encounter
  if ('clinicalNotes' in safe) delete safe.clinicalNotes;
  if ('diagnosis' in safe) delete safe.diagnosis;
  if ('prescriptions' in safe) delete safe.prescriptions;

  return safe;
}
