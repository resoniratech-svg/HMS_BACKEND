import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';

export interface ReferralOutcomeRaw {
  id: string;
  encounterNo: string;
  encounterType: string;
  visitKind?: string | null;
  scheduledAt?: Date | null;
  arrivedAt?: Date | null;
  admittedAt?: Date | null;
  dischargedAt?: Date | null;
  status: string;
  patient?: {
    id: string;
    patientNo?: string;
    uhid?: string;
    fullName?: string;
    name?: string;
  } | null;
  referral?: any;
  department?: {
    id: string;
    name: string;
  } | null;
  surgeries?: Array<{
    id: string;
    status: string;
    procedureName?: string | null;
  }>;
  bills?: Array<{
    id: string;
    net?: any;
    totals?: any;
    status: string;
  }>;
  parentEncounterId?: string | null;
}

export interface MaskedReferralOutcome {
  encounterId: string;
  encounterNo: string;
  patientInitials: string;
  patientNoMasked: string;
  visitDate: Date | string | null;
  visitType: string;
  department: string | null;
  referralType: string | null;
  partnerCode: string | null;
  partnerName: string | null;
  admitted: boolean;
  surgeryDone: boolean;
  procedureName?: string | null;
  dischargeDate: Date | string | null;
  billTotal?: number | null;
}

/**
 * Extracts patient initials from full name (e.g. "Suresh Kumar" -> "S. K.")
 */
export function getPatientInitials(fullName?: string | null): string {
  if (!fullName) return 'N. A.';
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'N. A.';
  return parts.map((p) => `${p[0].toUpperCase()}.`).join(' ');
}

/**
 * Masks patient number (e.g. "UHID-000452" -> "UHID-****52")
 */
export function maskPatientNo(patientNo?: string | null): string {
  if (!patientNo) return 'UHID-****';
  const trimmed = patientNo.trim();
  if (trimmed.length <= 4) return 'UHID-****';
  const prefix = trimmed.slice(0, trimmed.indexOf('-') + 1 || 4);
  const suffix = trimmed.slice(-2);
  return `${prefix}****${suffix}`;
}

/**
 * Serializer Whitelist for Referral Outcomes (PART T2):
 * Returns ONLY non-clinical operational fields.
 * Never diagnoses, clinical notes, lab/radiology findings, prescriptions, or bill lines!
 */
export function serializeReferralOutcome(
  raw: ReferralOutcomeRaw,
  settings?: { showBillTotal?: boolean; showProcedureName?: boolean },
): MaskedReferralOutcome {
  const referral = (raw.referral as Record<string, any>) || {};
  const completedSurgery = (raw.surgeries ?? []).find(
    (s) => s.status === 'completed' || s.status === 'done',
  );
  const isAdmitted =
    raw.encounterType === 'ipd' ||
    Boolean(raw.admittedAt) ||
    Boolean(raw.parentEncounterId);

  const out: MaskedReferralOutcome = {
    encounterId: raw.id,
    encounterNo: raw.encounterNo,
    patientInitials: getPatientInitials(raw.patient?.fullName ?? raw.patient?.name),
    patientNoMasked: maskPatientNo(raw.patient?.patientNo ?? raw.patient?.uhid),
    visitDate: raw.arrivedAt ?? raw.scheduledAt ?? null,
    visitType: raw.encounterType,
    department: raw.department?.name ?? null,
    referralType: referral.type ?? null,
    partnerCode: referral.code ?? null,
    partnerName: referral.name ?? null,
    admitted: isAdmitted,
    surgeryDone: Boolean(completedSurgery),
    dischargeDate: raw.dischargedAt ?? null,
  };

  // Procedure name is included only when settings explicitly enable it (default off)
  if (settings?.showProcedureName && completedSurgery) {
    out.procedureName = completedSurgery.procedureName ?? 'Surgical Procedure';
  }

  // Bill total is included only when settings explicitly enable it (default off)
  if (settings?.showBillTotal) {
    const validBills = (raw.bills ?? []).filter((b) => b.status !== 'cancelled');
    const total = validBills.reduce((acc, b) => {
      const netVal = b.totals ? (b.totals as any).net : b.net;
      return acc + Number(netVal ?? 0);
    }, 0);
    out.billTotal = total;
  }

  return out;
}

/**
 * Partner Serializer:
 * Never exposes plaintext bank account, UPI, IFSC, or PAN.
 * Only returns masked paymentLast4.
 */
export function serializePartner(party: any) {
  const attrs = (party.attributes as Record<string, any>) || {};
  return {
    id: party.id,
    code: party.code,
    name: party.name,
    partnerType: attrs.partner_type ?? 'rmp',
    qualification: attrs.qualification ?? null,
    registrationNo: attrs.registration_no ?? null,
    clinicName: attrs.clinic_name ?? null,
    village: attrs.village ?? null,
    mandal: attrs.mandal ?? null,
    district: attrs.district ?? null,
    address: attrs.address ?? null,
    geo: attrs.geo ?? null,
    mobile: attrs.mobile ?? party.contact?.phone ?? null,
    altMobile: attrs.alt_mobile ?? null,
    email: attrs.email ?? party.contact?.email ?? null,
    assignedExecutiveUserId: attrs.assigned_executive_user_id ?? null,
    documents: attrs.documents ?? [],
    lastVisitAt: attrs.last_visit_at ?? null,
    lastReferralAt: attrs.last_referral_at ?? null,
    paymentConfigured: Boolean(party.paymentEnc),
    paymentLast4: party.paymentLast4 ?? null,
    status: party.status,
    createdAt: party.createdAt,
    updatedAt: party.updatedAt,
  };
}

/**
 * Audits every live map or route view (PART T2):
 * Records who viewed, which executive was inspected, and when.
 */
export async function auditTrackingView(params: {
  userId: string;
  hospitalId: string;
  targetExecutiveUserId?: string;
  viewType: 'live_map' | 'route_history' | 'own_route';
  date?: string;
}): Promise<void> {
  await audit({
    userId: params.userId,
    hospitalId: params.hospitalId,
    action: `marketing.tracking.${params.viewType}`,
    module: 'live_tracking',
    entityId: params.targetExecutiveUserId ?? params.userId,
    newValues: {
      viewType: params.viewType,
      targetExecutiveUserId: params.targetExecutiveUserId ?? params.userId,
      date: params.date ?? new Date().toISOString().slice(0, 10),
      timestamp: new Date().toISOString(),
    },
  });
}
