import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { EmergencyDispositionInput } from './emergency.schemas';

export function parseTriage(val?: string | null): { rank: number; color: string } {
  if (!val) return { rank: 3, color: 'Yellow' };
  const v = val.toLowerCase().trim();
  if (v === '1' || v.includes('red')) return { rank: 1, color: 'Red' };
  if (v === '2' || v.includes('orange')) return { rank: 2, color: 'Orange' };
  if (v === '3' || v.includes('yellow')) return { rank: 3, color: 'Yellow' };
  if (v === '4' || v.includes('green')) return { rank: 4, color: 'Green' };
  if (v === '5' || v.includes('blue')) return { rank: 5, color: 'Blue' };
  return { rank: 3, color: 'Yellow' };
}

/**
 * Lists emergency tracking board sorted strictly by triage acuity (Red first).
 */
export async function getEmergencyBoard(hospitalId: string) {
  const encounters = await prisma.encounter.findMany({
    where: {
      hospitalId,
      encounterType: 'emergency',
      status: 'open',
    },
    include: {
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
          bloodGroup: true,
          flags: true,
        },
      },
      doctorUser: {
        select: {
          id: true,
          name: true,
        },
      },
      currentBed: {
        select: {
          id: true,
          name: true,
          code: true,
        },
      },
      serviceOrders: {
        where: { status: { not: 'cancelled' } },
        select: {
          id: true,
          isCritical: true,
          resultStatus: true,
          orderType: true,
        },
      },
      observations: {
        where: { status: 'valid' },
        orderBy: { recordedAt: 'desc' },
        take: 10,
        select: {
          obsType: true,
          valueNum: true,
          valueText: true,
          unit: true,
          abnormal: true,
        },
      },
    },
  });

  const now = Date.now();

  const board = encounters.map((enc) => {
    const arrivalTime = new Date(enc.arrivedAt || enc.createdAt).getTime();
    const elapsedMinutes = Math.max(0, Math.floor((now - arrivalTime) / (60 * 1000)));
    const triage = parseTriage(enc.triageLevel);
    const triageLevel = triage.rank;
    const triageColor = triage.color;

    const patientFlags = enc.patient.flags || [];
    const isMlc = Boolean(enc.mlc || patientFlags.includes('mlc'));
    const isUnknown = Boolean(patientFlags.includes('unknown') || patientFlags.includes('unidentified'));

    const pendingOrders = enc.serviceOrders.filter((o) => o.resultStatus === 'none' || o.resultStatus === 'pending');
    const criticalOrders = enc.serviceOrders.filter((o) => o.isCritical);

    // Map latest vitals
    const vitalsMap: Record<string, string> = {};
    for (const obs of enc.observations) {
      if (!vitalsMap[obs.obsType]) {
        vitalsMap[obs.obsType] = `${obs.valueNum ?? obs.valueText} ${obs.unit || ''}`.trim();
      }
    }

    return {
      encounterId: enc.id,
      encounterNo: enc.encounterNo,
      triageLevel,
      triageColor,
      elapsedMinutes,
      arrivedAt: enc.arrivedAt || enc.createdAt,
      patient: {
        id: enc.patient.id,
        patientNo: enc.patient.patientNo,
        fullName: enc.patient.fullName,
        gender: enc.patient.gender,
        dob: enc.patient.dob,
        bloodGroup: enc.patient.bloodGroup,
        isMlc,
        isUnknown,
      },
      assignedDoctor: enc.doctorUser ? { id: enc.doctorUser.id, name: enc.doctorUser.name } : null,
      bed: enc.currentBed ? { id: enc.currentBed.id, name: enc.currentBed.name } : null,
      vitals: vitalsMap,
      pendingOrdersCount: pendingOrders.length,
      criticalOrdersCount: criticalOrders.length,
    };
  });

  // Strict sorting: Red (1) -> Orange (2) -> Yellow (3) -> Green (4) -> Blue (5), then elapsed minutes DESC
  return board.sort((a, b) => {
    if (a.triageLevel !== b.triageLevel) {
      return a.triageLevel - b.triageLevel;
    }
    return b.elapsedMinutes - a.elapsedMinutes;
  });
}

/**
 * Emergency Doctor takes assignment of a patient.
 */
export async function takeEmergencyPatient(
  hospitalId: string,
  encounterId: string,
  doctorUserId: string,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId, encounterType: 'emergency' },
  });

  if (!encounter) throw new Error('ENCOUNTER_NOT_FOUND');

  const now = new Date();
  const existingCareTeam = Array.isArray(encounter.careTeam) ? (encounter.careTeam as any[]) : [];

  // Add emergency doctor to care team if not already present
  const updatedCareTeam = [
    ...existingCareTeam,
    {
      user_id: doctorUserId,
      care_role: 'emergency_doctor',
      from: now.toISOString(),
      added_by: doctorUserId,
    },
  ];

  const updated = await prisma.encounter.update({
    where: { id: encounterId },
    data: {
      doctorUserId,
      careTeam: updatedCareTeam,
    },
    include: {
      doctorUser: { select: { id: true, name: true } },
      patient: { select: { id: true, fullName: true, patientNo: true } },
    },
  });

  await audit({
    userId: doctorUserId,
    hospitalId,
    action: 'emergency.patient_taken',
    module: 'emergency',
    entityId: encounterId,
    newValues: { doctorUserId },
  });

  return updated;
}

/**
 * Records emergency disposition (Discharge Home, Admit, OT, Refer Out).
 */
export async function recordEmergencyDisposition(
  hospitalId: string,
  encounterId: string,
  doctorUserId: string,
  doctorRole: string,
  input: EmergencyDispositionInput,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });

  if (!encounter) throw new Error('ENCOUNTER_NOT_FOUND');

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    let createdNote = null;
    let surgery = null;

    if (input.action === 'discharge_home') {
      createdNote = await tx.clinicalNote.create({
        data: {
          hospitalId,
          patientId: encounter.patientId,
          encounterId,
          noteType: 'emergency',
          content: {
            disposition: 'discharge_home',
            summary: input.dischargeSummary || 'Patient treated in emergency and discharged in stable condition.',
            clinicalNotes: input.clinicalNotes,
          },
          freeText: input.clinicalNotes ?? null,
          authorId: doctorUserId,
          authorRole: doctorRole,
          writtenAt: now,
          appliesAt: now,
          status: 'signed',
          signedAt: now,
        },
      });

      await tx.encounter.update({
        where: { id: encounterId },
        data: {
          status: 'completed',
        },
      });
    } else if (input.action === 'admit') {
      createdNote = await tx.clinicalNote.create({
        data: {
          hospitalId,
          patientId: encounter.patientId,
          encounterId,
          noteType: 'admission',
          content: {
            disposition: 'admit_to_ward',
            targetWardId: input.admissionWardId,
            speciality: input.admissionSpeciality,
            clinicalNotes: input.clinicalNotes,
          },
          freeText: input.clinicalNotes ?? null,
          authorId: doctorUserId,
          authorRole: doctorRole,
          writtenAt: now,
          appliesAt: now,
          status: 'signed',
          signedAt: now,
        },
      });

      // Update encounter type to IPD
      await tx.encounter.update({
        where: { id: encounterId },
        data: {
          encounterType: 'ipd',
        },
      });
    } else if (input.action === 'ot') {
      const surgeryNo = `SURG-EM-${Date.now().toString().slice(-6)}`;
      surgery = await tx.surgery.create({
        data: {
          hospitalId,
          patientId: encounter.patientId,
          encounterId,
          surgeryNo,
          procedureCode: 'EMERGENCY-PROC',
          procedureName: input.otSurgeryName || 'Emergency Laparotomy / Surgical Exploration',
          team: [{ userId: doctorUserId, role: 'primary_surgeon' }],
          priority: input.otPriority ?? 'emergency',
          status: 'requested',
          plannedStart: now,
          createdBy: doctorUserId,
        },
      });

      createdNote = await tx.clinicalNote.create({
        data: {
          hospitalId,
          patientId: encounter.patientId,
          encounterId,
          surgeryId: surgery.id,
          noteType: 'pre_anaesthesia',
          content: {
            disposition: 'stat_ot',
            surgeryName: input.otSurgeryName || 'Emergency Laparotomy / Surgical Exploration',
            priority: input.otPriority ?? 'emergency',
            clinicalNotes: input.clinicalNotes,
          },
          authorId: doctorUserId,
          authorRole: doctorRole,
          writtenAt: now,
          appliesAt: now,
          status: 'signed',
          signedAt: now,
        },
      });
    } else if (input.action === 'refer_out') {
      createdNote = await tx.clinicalNote.create({
        data: {
          hospitalId,
          patientId: encounter.patientId,
          encounterId,
          noteType: 'referral_out',
          content: {
            disposition: 'referral_out',
            receivingFacility: input.referralFacility,
            reason: input.referralReason,
            clinicalNotes: input.clinicalNotes,
          },
          freeText: input.clinicalNotes ?? null,
          authorId: doctorUserId,
          authorRole: doctorRole,
          writtenAt: now,
          appliesAt: now,
          status: 'signed',
          signedAt: now,
        },
      });

      await tx.encounter.update({
        where: { id: encounterId },
        data: {
          status: 'discharged',
        },
      });
    }

    await audit({
      userId: doctorUserId,
      hospitalId,
      action: `emergency.disposition_${input.action}`,
      module: 'emergency',
      entityId: encounterId,
      newValues: { action: input.action, noteId: createdNote?.id, surgeryId: surgery?.id },
    });

    return {
      action: input.action,
      encounterId,
      note: createdNote,
      surgery,
    };
  });
}
