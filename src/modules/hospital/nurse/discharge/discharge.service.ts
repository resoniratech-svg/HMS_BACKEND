import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { verifyAndConsumeSecondPersonToken } from '../common/secondPersonToken';
import {
  DischargeEducationInput,
  NursingReadyDischargeInput,
  LastOfficesInput,
  BelongingsHandoverInput,
  BodyHandoverInput,
} from './discharge.schemas';

/**
 * Record Patient Discharge Education Checklist
 */
export async function recordDischargeEducation(
  hospitalId: string,
  encounterId: string,
  nurseUserId: string,
  userRole: string,
  input: DischargeEducationInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const note = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        noteType: 'discharge_education',
        freeText: `Discharge Education & Medication Counseling for ${encounter.patient.fullName}`,
        authorId: nurseUserId,
        authorRole: userRole,
        content: {
          medicationsExplained: input.medicationsExplained,
          woundCareExplained: input.woundCareExplained,
          dietaryAdviceGiven: input.dietaryAdviceGiven,
          activityRestrictionsExplained: input.activityRestrictionsExplained,
          emergencyContactGiven: input.emergencyContactGiven,
          followUpDateConfirmed: input.followUpDateConfirmed ?? null,
          summaryHandedToPatient: input.summaryHandedToPatient,
          notes: input.notes ?? null,
        },
        status: 'signed',
        signedAt: now,
      },
    });

    await audit({
      hospitalId,
      userId: nurseUserId,
      module: 'nurse',
      action: 'nurse.discharge_education_recorded',
      entityId: encounter.id,
      newValues: {
        summaryHanded: input.summaryHandedToPatient,
        followUpDate: input.followUpDateConfirmed ?? null,
      },
    });

    return {
      success: true,
      educationNoteId: note.id,
    };
  });
}

// Lines, drains and tubes must be removed (or kept with a reason) before discharge; wounds and pressure sores are
// documented on the device register, never bulk-removed
const LINE_TYPES = ['iv_cannula', 'central_line', 'urinary_catheter', 'ng_tube', 'drain', 'tracheostomy', 'other'];

function checklistError(missing: string[]) {
  return Object.assign(new Error(`Nursing discharge checklist incomplete: ${missing.join(', ')}`), {
    status: 409,
    code: 'CHECKLIST_INCOMPLETE',
    details: { missing },
  });
}

/**
 * Mark Nursing Discharge Ready (PART T3.1 / T5: encounters.discharge.tracker.nursing_ready). Requires a discharge
 * education note, a decision for every active line / drain / tube, and a returns document or noReturns.
 */
export async function markNursingReadyForDischarge(
  hospitalId: string,
  encounterId: string,
  nurseUserId: string,
  userRole: string,
  input: NursingReadyDischargeInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });
  const currentDischarge = (encounter.discharge as Record<string, any>) || {};
  if (currentDischarge.tracker?.nursing_ready?.done_at) {
    throw Object.assign(new Error('Nursing discharge clearance is already recorded'), { status: 409, code: 'ALREADY_DONE' });
  }

  const missing: string[] = [];
  const education = await prisma.clinicalNote.findFirst({
    where: { hospitalId, encounterId: encounter.id, noteType: 'discharge_education' },
    select: { id: true },
  });
  if (!education) missing.push('discharge_education');

  const activeLines = await prisma.patientDevice.findMany({
    where: { hospitalId, encounterId: encounter.id, status: 'active', deviceType: { in: LINE_TYPES } },
  });
  const decisions = new Map((input.devices ?? []).map((d) => [d.deviceId, d]));
  for (const d of input.devices ?? []) {
    if (!activeLines.some((l) => l.id === d.deviceId)) {
      throw Object.assign(new Error(`Device ${d.deviceId} is not an active line / drain of this patient`), {
        status: 400,
        code: 'VALIDATION_ERROR',
      });
    }
  }
  for (const line of activeLines) {
    if (!decisions.has(line.id)) missing.push(`device:${line.deviceType}:${line.id}`);
  }

  let returnsDocumentId: string | null = null;
  if (input.returnsDocumentId) {
    const doc = await prisma.stockDocument.findFirst({
      where: { id: input.returnsDocumentId, hospitalId, docType: 'return_to_store' },
    });
    if (!doc || (doc.totals as any)?.encounterId !== encounter.id) {
      throw Object.assign(new Error('Returns document does not belong to this encounter'), { status: 400, code: 'VALIDATION_ERROR' });
    }
    returnsDocumentId = doc.id;
  } else if (input.noReturns !== true) {
    missing.push('returns');
  }
  if (missing.length > 0) throw checklistError(missing);

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    for (const line of activeLines) {
      const decision = decisions.get(line.id)!;
      if (decision.action === 'removed') {
        await tx.patientDevice.update({
          where: { id: line.id },
          data: { status: 'removed', removedAt: now, removedBy: nurseUserId, removalReason: decision.reason ?? 'Removed before discharge', updatedAt: now },
        });
      } else {
        await tx.patientDevice.update({
          where: { id: line.id },
          data: { details: { ...((line.details as object) ?? {}), retained_at_discharge: { reason: decision.reason, by: nurseUserId, at: now.toISOString() } }, updatedAt: now },
        });
      }
    }

    const currentTracker = currentDischarge.tracker || {};
    const updatedDischarge = {
      ...currentDischarge,
      nursing_status: 'ready',
      tracker: {
        ...currentTracker,
        nursing_ready: {
          done_at: now.toISOString(),
          by: nurseUserId,
          education_note_id: education!.id,
          devices: (input.devices ?? []).map((d) => ({ device_id: d.deviceId, action: d.action, reason: d.reason ?? null })),
          returns_document_id: returnsDocumentId,
          no_returns: returnsDocumentId ? false : true,
          discharge_vitals_stable: input.dischargeVitalsStable ?? null,
          belongings_returned: input.belongingsReturned ?? null,
        },
      },
    };

    const updatedEncounter = await tx.encounter.update({
      where: { id: encounter.id },
      data: { discharge: updatedDischarge },
    });

    // Reception releases the bed / settles the bill next
    await tx.alert.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        alertType: 'patient_nursing_discharge_ready',
        level: 1,
        message: `${encounter.patient.fullName} has completed nursing discharge clearance. Ready for final billing and departure.`,
        sourceType: 'encounter',
        sourceId: encounter.id,
        toRoleCode: 'receptionist',
        status: 'open',
      },
    });

    await audit({
      hospitalId,
      userId: nurseUserId,
      module: 'nurse',
      action: 'nurse.nursing_discharge_ready',
      entityId: encounter.id,
      newValues: { nursingReady: true, devices: input.devices ?? [], returnsDocumentId, noReturns: !returnsDocumentId },
    });

    return { success: true, encounter: updatedEncounter };
  });
}

/** Last offices and body handover follow the doctor's death transaction (PART T5 "Death"). */
function assertDeathRecorded(encounter: { status: string; expiredAt: Date | null }) {
  if (encounter.status !== 'expired' || !encounter.expiredAt) {
    throw Object.assign(new Error('Death has not been recorded by the doctor for this encounter'), {
      status: 409,
      code: 'DEATH_NOT_RECORDED',
    });
  }
}

/**
 * Record Death Protocol & Last Offices
 */
export async function recordLastOffices(
  hospitalId: string,
  encounterId: string,
  nurseUserId: string,
  userRole: string,
  input: LastOfficesInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });

  assertDeathRecorded(encounter);

  const now = new Date();
  const deathTime = new Date(input.deathConfirmedAt);

  return prisma.$transaction(async (tx) => {
    // 1. Remove invasive devices
    if (input.linesRemoved) {
      await tx.patientDevice.updateMany({
        where: {
          hospitalId,
          encounterId: encounter.id,
          status: 'active',
          deviceType: { in: LINE_TYPES },
        },
        data: {
          status: 'removed',
          removedAt: now,
          removedBy: nurseUserId,
          removalReason: 'Patient expired - Last offices line removal',
        },
      });
    }

    // 2. Create Last Offices Clinical Note
    const note = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        noteType: 'last_offices',
        freeText: `Last Offices Nursing Protocol for deceased patient ${encounter.patient.fullName}`,
        authorId: nurseUserId,
        authorRole: userRole,
        content: {
          deathConfirmedAt: deathTime.toISOString(),
          certifyingDoctorId: input.certifyingDoctorId,
          linesRemoved: input.linesRemoved,
          bodyCleansedAndOrificesPacked: input.bodyCleansedAndOrificesPacked,
          identificationTagsApplied: input.identificationTagsApplied,
          shroudApplied: input.shroudApplied,
          notes: input.notes ?? null,
        },
        status: 'signed',
        signedAt: now,
      },
    });

    // The encounter was closed as expired by the doctor's death transaction; the nurse only records last offices

    await audit({
      hospitalId,
      userId: nurseUserId,
      module: 'nurse',
      action: 'nurse.last_offices_recorded',
      entityId: encounter.id,
      newValues: {
        deathTime: deathTime.toISOString(),
        certifyingDoctorId: input.certifyingDoctorId,
      },
    });

    return {
      success: true,
      lastOfficesNoteId: note.id,
    };
  });
}

/**
 * Record Patient Belongings Handover Register
 */
export async function recordBelongingsHandover(
  hospitalId: string,
  encounterId: string,
  nurseUserId: string,
  userRole: string,
  input: BelongingsHandoverInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });

  let witnessNurseId: string | null = null;
  if (input.witnessNurseConfirmationToken) {
    const tokenResult = verifyAndConsumeSecondPersonToken(
      input.witnessNurseConfirmationToken,
      hospitalId,
      nurseUserId,
    );
    witnessNurseId = tokenResult.secondUserId;
  }

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const note = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        noteType: 'belongings',
        freeText: `Personal Belongings Handover Receipt: ${encounter.patient.fullName} to ${input.recipientName}`,
        authorId: nurseUserId,
        authorRole: userRole,
        content: {
          recipientName: input.recipientName,
          relationship: input.relationship,
          idProofType: input.idProofType,
          idProofNumber: input.idProofNumber,
          items: input.items,
          witnessNurseId,
          notes: input.notes ?? null,
        },
        status: 'signed',
        signedAt: now,
      },
    });

    await audit({
      hospitalId,
      userId: nurseUserId,
      module: 'nurse',
      action: 'nurse.belongings_handover_recorded',
      entityId: encounter.id,
      newValues: {
        recipientName: input.recipientName,
        itemsCount: input.items.length,
        witnessNurseId,
      },
    });

    return {
      success: true,
      belongingsNoteId: note.id,
      witnessNurseId,
    };
  });
}

/**
 * Record Body Handover to Mortuary / Family / Authorities
 */
export async function recordBodyHandover(
  hospitalId: string,
  encounterId: string,
  nurseUserId: string,
  userRole: string,
  input: BodyHandoverInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });
  assertDeathRecorded(encounter);

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const note = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        noteType: 'body_handover',
        freeText: `Body Handover Protocol: ${encounter.patient.fullName} transferred to ${input.destination.toUpperCase()}`,
        authorId: nurseUserId,
        authorRole: userRole,
        content: {
          destination: input.destination,
          releasedTo: input.releasedTo,
          relationshipOrRole: input.relationshipOrRole,
          vehicleNo: input.vehicleNo ?? null,
          deathCertificateHanded: input.deathCertificateHanded,
          mortuaryColdRoomSlot: input.mortuaryColdRoomSlot ?? null,
          notes: input.notes ?? null,
        },
        status: 'signed',
        signedAt: now,
      },
    });

    await audit({
      hospitalId,
      userId: nurseUserId,
      module: 'nurse',
      action: 'nurse.body_handover_recorded',
      entityId: encounter.id,
      newValues: {
        destination: input.destination,
        releasedTo: input.releasedTo,
      },
    });

    return {
      success: true,
      bodyHandoverNoteId: note.id,
      destination: input.destination,
    };
  });
}
