import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';

export interface ConsentRecord {
  kind: string;
  consented: boolean;
  at: string;
  source?: string;
  templateVersion?: string;
}

/**
 * Single source of truth for Marketing Consent reading and writing (PART T1, T3.1, T5).
 */
export async function getMarketingConsentStatus(hospitalId: string, patientId: string) {
  const patient = await prisma.patient.findUniqueOrThrow({
    where: { id: patientId },
    select: {
      id: true,
      patientNo: true,
      fullName: true,
      mobile: true,
      marketingConsent: true,
      marketingOptOutAt: true,
      consents: true,
    },
  });

  return {
    patientId: patient.id,
    patientNo: patient.patientNo,
    marketingConsent: patient.marketingConsent,
    marketingOptOutAt: patient.marketingOptOutAt,
    consents: Array.isArray(patient.consents) ? (patient.consents as unknown as ConsentRecord[]) : [],
  };
}

/**
 * Updates marketing consent on a patient record, keeping the top-level boolean
 * and the consents array strictly synchronized.
 */
export async function setMarketingConsent(
  hospitalId: string,
  patientId: string,
  consented: boolean,
  source: 'reception' | 'opt_out' | 'public_form' | 'sms_webhook' | 'system' = 'reception',
  actorId?: string,
) {
  const patient = await prisma.patient.findFirstOrThrow({
    where: { id: patientId, hospitalId },
  });

  const existingConsents = Array.isArray(patient.consents)
    ? (patient.consents as unknown as ConsentRecord[])
    : [];

  const nowIso = new Date().toISOString();
  const updatedConsents = [
    ...existingConsents.filter((c) => c.kind !== 'marketing'),
    {
      kind: 'marketing',
      consented,
      at: nowIso,
      source,
    },
  ];

  const updatedPatient = await prisma.patient.update({
    where: { id: patientId },
    data: {
      marketingConsent: consented,
      marketingOptOutAt: consented ? null : new Date(),
      consents: updatedConsents as any,
      updatedBy: actorId ?? null,
    },
  });

  // If patient opted out, also propagate to matching leads and camp participants by mobile
  if (!consented && patient.mobile) {
    await clearExternalMessageConsents(hospitalId, patient.mobile);
  }

  await audit({
    userId: actorId ?? 'system',
    hospitalId,
    action: consented ? 'marketing.consent.granted' : 'marketing.consent.opt_out',
    module: 'marketing',
    entityId: patientId,
    oldValues: { marketingConsent: patient.marketingConsent },
    newValues: { marketingConsent: consented, source, at: nowIso },
  });

  return updatedPatient;
}

/**
 * Executes patient marketing opt-out immediately.
 */
export async function optOutPatient(
  hospitalId: string,
  patientId: string,
  source: 'opt_out' | 'public_form' | 'sms_webhook' = 'opt_out',
  actorId?: string,
) {
  return setMarketingConsent(hospitalId, patientId, false, source, actorId);
}

/**
 * Executes marketing opt-out by phone number (e.g. STOP webhook or public opt-out form).
 * Clears marketing consent across all patients, open leads, and camp participants matching this mobile.
 */
export async function optOutByMobile(
  hospitalId: string,
  mobile: string,
  source: 'opt_out' | 'sms_webhook' = 'opt_out',
  actorId?: string,
) {
  const cleanMobile = mobile.trim();
  if (!cleanMobile) return { updatedPatientsCount: 0 };

  // 1. Find all matching patients
  const matchingPatients = await prisma.patient.findMany({
    where: {
      hospitalId,
      OR: [{ mobile: cleanMobile }, { altMobile: cleanMobile }],
    },
    select: { id: true },
  });

  for (const p of matchingPatients) {
    await setMarketingConsent(hospitalId, p.id, false, source, actorId);
  }

  // 2. Clear message consent on open leads and camp participants
  await clearExternalMessageConsents(hospitalId, cleanMobile);

  return { updatedPatientsCount: matchingPatients.length };
}

/**
 * Clears message consent flags on open leads and recent camp participant records matching the given phone number.
 */
async function clearExternalMessageConsents(hospitalId: string, mobile: string): Promise<void> {
  const cleanMobile = mobile.trim();

  // Clear open leads consent
  await prisma.lead.updateMany({
    where: {
      hospitalId,
      mobile: cleanMobile,
      consentMessages: true,
    },
    data: {
      consentMessages: false,
    },
  });

  // Clear camp participants consent inside JSON arrays
  const recentCamps = await prisma.healthCamp.findMany({
    where: {
      hospitalId,
      status: { in: ['planned', 'approved', 'done'] },
    },
    select: { id: true, participants: true },
  });

  for (const camp of recentCamps) {
    const participants = Array.isArray(camp.participants) ? (camp.participants as any[]) : [];
    let modified = false;

    const updatedParticipants = participants.map((p) => {
      if (p.mobile && p.mobile.trim() === cleanMobile && p.consent?.messages) {
        modified = true;
        return {
          ...p,
          consent: {
            ...p.consent,
            messages: false,
          },
        };
      }
      return p;
    });

    if (modified) {
      await prisma.healthCamp.update({
        where: { id: camp.id },
        data: { participants: updatedParticipants },
      });
    }
  }
}

/**
 * Filters a list of patient IDs, returning only those who currently have marketing_consent = true
 * and no opt-out recorded. Used immediately before campaign dispatch.
 */
export async function filterConsentedPatients(
  hospitalId: string,
  patientIds: string[],
): Promise<string[]> {
  if (patientIds.length === 0) return [];

  const consented = await prisma.patient.findMany({
    where: {
      hospitalId,
      id: { in: patientIds },
      marketingConsent: true,
      marketingOptOutAt: null,
      status: 'active',
    },
    select: { id: true },
  });

  return consented.map((c) => c.id);
}
