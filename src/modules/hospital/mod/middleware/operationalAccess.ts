import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { writeModLog } from '../../core/mod-log.service';

/**
 * Strips clinical details from a patient record, returning only operational fields.
 */
export function sanitizePatientForMod(patient: any) {
  if (!patient) return null;

  let age: number | null = null;
  if (patient.dob) {
    const diffMs = Date.now() - new Date(patient.dob).getTime();
    const ageDate = new Date(diffMs);
    age = Math.abs(ageDate.getUTCFullYear() - 1970);
  }

  return {
    id: patient.id,
    patientNo: patient.patientNo,
    fullName: patient.fullName,
    gender: patient.gender,
    dob: patient.dob,
    age,
    mobile: patient.mobile,
    bloodGroup: patient.bloodGroup,
    emergencyContact: patient.emergencyContact ?? null,
    flags: Array.isArray(patient.flags) ? patient.flags : [],
  };
}

/**
 * Strips clinical notes, prescriptions, and results from an encounter record,
 * returning strictly operational fields (bed, location, consultant, discharge tracker, MLC).
 */
export function sanitizeEncounterForMod(encounter: any) {
  if (!encounter) return null;

  return {
    id: encounter.id,
    encounterNo: encounter.encounterNo,
    encounterType: encounter.encounterType,
    status: encounter.status,
    priority: encounter.priority,
    queueStatus: encounter.queueStatus,
    triageLevel: encounter.triageLevel,
    mlc: encounter.mlc,
    mlcNo: encounter.mlcNo,
    mlcDetails: encounter.mlcDetails ?? {},
    currentBed: encounter.currentBed
      ? {
          id: encounter.currentBed.id,
          code: encounter.currentBed.code,
          name: encounter.currentBed.name,
          bedStatus: encounter.currentBed.bedStatus,
          attributes: encounter.currentBed.attributes,
        }
      : null,
    doctorUser: encounter.doctorUser
      ? {
          id: encounter.doctorUser.id,
          name: encounter.doctorUser.name,
          mobile: encounter.doctorUser.mobile,
          role: encounter.doctorUser.role,
        }
      : null,
    admittedAt: encounter.admittedAt,
    dischargedAt: encounter.dischargedAt,
    discharge: encounter.discharge ?? {},
    payerType: encounter.payerType,
    payerStatus: encounter.payerStatus,
    patient: encounter.patient ? sanitizePatientForMod(encounter.patient) : undefined,
    createdAt: encounter.createdAt,
  };
}

/**
 * Checks if a patient is restricted (VIP, MLC, or restricted flag)
 * and whether the requesting user has an active break-glass access grant.
 */
export async function checkRestrictedAccess(
  hospitalId: string,
  userId: string,
  patient: { id: string; flags?: any; encounters?: Array<{ mlc?: boolean }> },
): Promise<{ isRestricted: boolean; hasAccess: boolean }> {
  const flags = patient.flags;
  const isVip = Array.isArray(flags) ? flags.includes('vip') : Boolean(flags?.vip);
  const isRestrictedFlag = Array.isArray(flags) ? flags.includes('restricted') : Boolean(flags?.restricted);
  const isMlc =
    (Array.isArray(flags) ? flags.includes('mlc') : Boolean(flags?.mlc)) ||
    (Array.isArray(patient.encounters) && patient.encounters.some((e) => e.mlc));

  const isRestricted = isVip || isRestrictedFlag || isMlc;
  if (!isRestricted) {
    return { isRestricted: false, hasAccess: true };
  }

  const now = new Date();
  const grant = await prisma.accessGrant.findFirst({
    where: {
      hospitalId,
      toUserId: userId,
      patientId: patient.id,
      grantType: 'break_glass',
      status: 'active',
      validFrom: { lte: now },
      validTo: { gte: now },
    },
  });

  return { isRestricted: true, hasAccess: Boolean(grant) };
}

/**
 * Grants 4-hour break-glass access to view full operational details of a restricted patient.
 */
export async function openRestrictedPatient(
  hospitalId: string,
  userId: string,
  patientId: string,
  reason: string,
  modShiftId?: string | null,
) {
  if (!reason || reason.trim().length < 5) {
    throw Object.assign(new Error('A valid operational reason (minimum 5 characters) is required to access restricted patient records'), {
      status: 400,
      code: 'RESTRICTED_REASON_REQUIRED',
    });
  }

  const patient = await prisma.patient.findFirstOrThrow({
    where: { id: patientId, hospitalId },
    select: { id: true, patientNo: true, fullName: true, flags: true },
  });

  const now = new Date();
  const validTo = new Date(now.getTime() + 4 * 60 * 60 * 1000); // 4 hours

  return prisma.$transaction(async (tx) => {
    const grant = await tx.accessGrant.create({
      data: {
        hospitalId,
        grantType: 'break_glass',
        fromUserId: null,
        toUserId: userId,
        patientId: patient.id,
        scope: { fullOperationalAccess: true, grantedBy: 'mod_portal' },
        reason: reason.trim(),
        validFrom: now,
        validTo,
        status: 'active',
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'mod.patient.restricted_open',
      module: 'mod',
      entityId: patient.id,
      newValues: {
        grantId: grant.id,
        patientNo: patient.patientNo,
        patientName: patient.fullName,
        reason: reason.trim(),
        validTo,
      },
    });

    await writeModLog(
      {
        hospitalId,
        modShiftId,
        entryType: 'special_patient',
        patientId: patient.id,
        linkedType: 'access_grant',
        linkedId: grant.id,
        title: `Break-glass operational access opened for restricted patient ${patient.fullName}`,
        description: `Reason: ${reason.trim()}`,
        outcome: 'Access granted for 4 hours',
        createdBy: userId,
      },
      tx,
    );

    return {
      success: true,
      grantId: grant.id,
      patientId: patient.id,
      patientNo: patient.patientNo,
      validTo: validTo.toISOString(),
    };
  });
}
