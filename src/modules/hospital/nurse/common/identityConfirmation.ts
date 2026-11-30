import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';

export interface IdentityConfirmationInput {
  identityMethod: 'scan' | 'manual';
  scannedValue?: string;
  /** Manual identification: the nurse confirms name + ID on screen match the patient (Part D) */
  confirmed?: boolean;
}

export interface IdentityOptions {
  /** Encounter the action belongs to; its number is accepted when the wristband carries the IPD number */
  encounterId?: string;
  /** Manual identification must carry `confirmed: true` (dose, sample and blood actions) */
  requireManualConfirmation?: boolean;
}

function identityError(message: string, status: number, code: string) {
  return Object.assign(new Error(message), { status, code });
}

/**
 * Values a wristband scan may carry: hospital_settings 'clinical'.wristband_code decides
 * 'patient_no' (default), 'encounter_no' or 'either'.
 */
async function acceptedWristbandValues(hospitalId: string, patientNo: string, encounterId?: string): Promise<string[]> {
  const setting = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'clinical' } },
  });
  const mode = ((setting?.value ?? {}) as Record<string, unknown>).wristband_code ?? 'patient_no';
  const values: string[] = mode === 'encounter_no' ? [] : [patientNo];
  if ((mode === 'encounter_no' || mode === 'either') && encounterId) {
    const encounter = await prisma.encounter.findFirst({ where: { id: encounterId, hospitalId }, select: { encounterNo: true } });
    if (encounter) values.push(encounter.encounterNo);
  }
  return values;
}

/**
 * Validates patient wristband barcode or on-screen verification (PART T2).
 * Throws HTTP 409 PATIENT_MISMATCH if the scan does not match; the expected value is never disclosed.
 */
export async function verifyPatientIdentity(
  hospitalId: string,
  patientId: string,
  userId: string,
  identity: IdentityConfirmationInput | undefined,
  contextAction: string = 'dose_administration',
  options: IdentityOptions = {},
): Promise<void> {
  if (!identity || (identity.identityMethod !== 'scan' && identity.identityMethod !== 'manual')) {
    throw identityError('Patient identity must be confirmed (scan the wristband or confirm name and ID)', 400, 'IDENTITY_REQUIRED');
  }

  const patient = await prisma.patient.findFirst({
    where: { id: patientId, hospitalId },
    select: { id: true, patientNo: true, fullName: true },
  });

  if (!patient) {
    throw Object.assign(new Error('Patient not found'), { status: 404, code: 'PATIENT_NOT_FOUND' });
  }

  if (identity.identityMethod === 'scan') {
    const scanned = (identity.scannedValue || '').trim();
    const accepted = await acceptedWristbandValues(hospitalId, patient.patientNo, options.encounterId);
    if (!scanned || !accepted.includes(scanned)) {
      // Audit identity mismatch
      await audit({
        userId,
        hospitalId,
        action: 'nurse.patient_mismatch',
        module: 'nurse',
        entityId: patient.id,
        newValues: {
          expectedPatientNo: patient.patientNo,
          scannedValue: identity.scannedValue,
          action: contextAction,
        },
      });

      throw identityError('Wristband does not match this patient. Stop and re-identify the patient.', 409, 'PATIENT_MISMATCH');
    }
  } else if (options.requireManualConfirmation && identity.confirmed !== true) {
    throw identityError('Manual identification needs confirmation that name and ID on screen match the patient', 400, 'IDENTITY_REQUIRED');
  }

  // Audit successful confirmation
  await audit({
    userId,
    hospitalId,
    action: 'nurse.identity_confirmed',
    module: 'nurse',
    entityId: patient.id,
    newValues: {
      method: identity.identityMethod,
      action: contextAction,
    },
  });
}
