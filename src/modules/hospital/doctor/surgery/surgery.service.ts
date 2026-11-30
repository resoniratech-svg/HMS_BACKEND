import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import {
  CreateSurgeryBookingInput,
  UpdateSurgeryStatusInput,
  CreatePacNoteInput,
  RecordChecklistStepInput,
  CreateOperationNoteInput,
  CreateAnaesthesiaRecordInput,
} from './surgery.schemas';

/**
 * Books / schedules a surgery for an admitted or emergency encounter.
 */
export async function bookSurgery(
  hospitalId: string,
  doctorUserId: string,
  input: CreateSurgeryBookingInput,
) {
  const encounter = await prisma.encounter.findFirst({
    where: {
      id: input.encounterId,
      hospitalId,
    },
    include: {
      patient: true,
    },
  });

  if (!encounter) {
    throw new Error('Encounter not found or does not belong to hospital');
  }

  const surgeryNo = `SURG-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(
    1000 + Math.random() * 9000,
  )}`;

  const surgery = await prisma.$transaction(async (tx) => {
    const created = await tx.surgery.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        surgeryNo,
        procedureCode: input.procedureCode,
        procedureName: input.procedureName,
        sideSite: input.sideSite ?? null,
        anaesthesiaType: input.anaesthesiaType ?? null,
        otRoomId: input.otRoomId ?? null,
        plannedStart: new Date(input.plannedStart),
        plannedMinutes: input.plannedMinutes ?? 60,
        team: input.team,
        priority: input.priority ?? 'elective',
        status: 'scheduled',
        packagePriceItemId: input.packagePriceItemId ?? null,
        bloodRequired: input.bloodRequired ? (input.bloodRequired as any) : null,
        implants: input.implants ?? [],
        readiness: {
          pac: { status: 'pending' },
          checklist: {},
        },
        createdBy: doctorUserId,
      },
    });

    // Ensure surgeons & anaesthetists are recorded on encounter care_team
    const currentCareTeam = Array.isArray(encounter.careTeam) ? [...encounter.careTeam] : [];
    let careTeamModified = false;

    for (const member of input.team) {
      const exists = currentCareTeam.some((m: any) => m.user_id === member.userId);
      if (!exists) {
        currentCareTeam.push({
          user_id: member.userId,
          care_role: member.role,
          from: new Date().toISOString(),
          to: null,
          added_by: doctorUserId,
        });
        careTeamModified = true;
      }
    }

    if (careTeamModified) {
      await tx.encounter.update({
        where: { id: encounter.id },
        data: { careTeam: currentCareTeam },
      });
    }

    return created;
  });

  await audit({
    userId: doctorUserId,
    hospitalId,
    action: 'surgery.booked',
    module: 'surgery',
    entityId: surgery.id,
    newValues: { surgeryNo, procedureName: input.procedureName, priority: input.priority },
  });

  return surgery;
}

/**
 * Lists surgeries with date, OT room, status, and patient filtering.
 */
export async function listSurgeries(
  hospitalId: string,
  filters: {
    date?: string;
    otRoomId?: string;
    status?: string;
    patientId?: string;
  },
) {
  const where: any = { hospitalId };

  if (filters.status) {
    where.status = filters.status;
  }
  if (filters.otRoomId) {
    where.otRoomId = filters.otRoomId;
  }
  if (filters.patientId) {
    where.patientId = filters.patientId;
  }
  if (filters.date) {
    const startOfDay = new Date(`${filters.date}T00:00:00.000Z`);
    const endOfDay = new Date(`${filters.date}T23:59:59.999Z`);
    where.plannedStart = {
      gte: startOfDay,
      lte: endOfDay,
    };
  }

  return prisma.surgery.findMany({
    where,
    orderBy: { plannedStart: 'asc' },
    include: {
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
          bloodGroup: true,
        },
      },
      otRoom: {
        select: {
          id: true,
          code: true,
          name: true,
        },
      },
      creator: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });
}

/**
 * Retrieves surgery details including attached PAC, Operation, and Anaesthesia notes.
 */
export async function getSurgeryDetails(hospitalId: string, surgeryId: string) {
  const surgery = await prisma.surgery.findFirst({
    where: { id: surgeryId, hospitalId },
    include: {
      patient: true,
      encounter: true,
      otRoom: true,
      clinicalNotes: {
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!surgery) {
    throw new Error('Surgery not found');
  }

  return surgery;
}

/**
 * Updates status of a surgery (e.g. in_preop, in_ot, in_recovery, completed, cancelled).
 */
export async function updateSurgeryStatus(
  hospitalId: string,
  surgeryId: string,
  doctorUserId: string,
  input: UpdateSurgeryStatusInput,
) {
  const existing = await prisma.surgery.findFirst({
    where: { id: surgeryId, hospitalId },
  });

  if (!existing) {
    throw new Error('Surgery not found');
  }

  const now = new Date();
  const currentActual = (existing.actual as any) || {};

  if (input.status === 'in_ot' && !currentActual.startTime) {
    currentActual.startTime = input.actualStart ? new Date(input.actualStart) : now;
  }
  if (input.status === 'completed' && !currentActual.endTime) {
    currentActual.endTime = input.actualEnd ? new Date(input.actualEnd) : now;
  }

  const updated = await prisma.surgery.update({
    where: { id: surgeryId },
    data: {
      status: input.status,
      cancelReason: input.cancelReason ?? existing.cancelReason,
      actual: currentActual,
    },
  });

  await audit({
    userId: doctorUserId,
    hospitalId,
    action: `surgery.status_${input.status}`,
    module: 'surgery',
    entityId: surgeryId,
    oldValues: { status: existing.status },
    newValues: { status: input.status },
  });

  return updated;
}

/**
 * Records and signs a Pre-Anaesthesia Checkup (PAC) note for a scheduled surgery.
 */
export async function recordPacNote(
  hospitalId: string,
  surgeryId: string,
  doctorUserId: string,
  doctorRole: string,
  input: CreatePacNoteInput,
) {
  const surgery = await prisma.surgery.findFirst({
    where: { id: surgeryId, hospitalId },
    include: { encounter: true },
  });

  if (!surgery) {
    throw new Error('Surgery not found');
  }

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    // 1. Create and sign PAC note
    const pacNote = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: surgery.patientId,
        encounterId: surgery.encounterId,
        surgeryId: surgery.id,
        noteType: 'pre_anaesthesia',
        content: {
          asaGrade: input.asaGrade,
          airwayMallampati: input.airwayMallampati,
          npoStatusHours: input.npoStatusHours,
          fitness: input.fitness,
          preopMedications: input.preopMedications ?? [],
          investigationsReview: input.investigationsReview ?? null,
          clinicalNotes: input.clinicalNotes ?? null,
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

    // 2. Update readiness.pac on surgery record
    const currentReadiness = (surgery.readiness as any) || {};
    currentReadiness.pac = {
      status: input.fitness,
      asaGrade: input.asaGrade,
      airwayMallampati: input.airwayMallampati,
      evaluatedAt: now.toISOString(),
      evaluatorId: doctorUserId,
      noteId: pacNote.id,
    };

    const updatedSurgery = await tx.surgery.update({
      where: { id: surgery.id },
      data: { readiness: currentReadiness },
    });

    await audit({
      userId: doctorUserId,
      hospitalId,
      action: 'surgery.pac_cleared',
      module: 'surgery',
      entityId: surgery.id,
      newValues: { fitness: input.fitness, asaGrade: input.asaGrade, noteId: pacNote.id },
    });

    return { surgery: updatedSurgery, note: pacNote };
  });
}

/**
 * Records WHO Safe Surgery checklist steps: sign_in, time_out, or sign_out.
 */
export async function recordChecklistStep(
  hospitalId: string,
  surgeryId: string,
  userId: string,
  userRole: string,
  input: RecordChecklistStepInput,
) {
  const surgery = await prisma.surgery.findFirst({
    where: { id: surgeryId, hospitalId },
  });

  if (!surgery) {
    throw new Error('Surgery not found');
  }

  const now = new Date();
  const currentReadiness = (surgery.readiness as any) || {};
  const currentChecklist = currentReadiness.checklist || {};

  currentChecklist[input.phase] = {
    checks: input.checks,
    completedAt: now.toISOString(),
    completedBy: userId,
    completedRole: userRole,
  };

  currentReadiness.checklist = currentChecklist;

  const updatedSurgery = await prisma.surgery.update({
    where: { id: surgery.id },
    data: { readiness: currentReadiness },
  });

  await audit({
    userId,
    hospitalId,
    action: `surgery.checklist_${input.phase}`,
    module: 'surgery',
    entityId: surgery.id,
    newValues: { phase: input.phase, checks: input.checks },
  });

  return updatedSurgery;
}

/**
 * Records and signs an Operation Note and optionally posts surgical fee charges.
 */
export async function recordOperationNote(
  hospitalId: string,
  surgeryId: string,
  doctorUserId: string,
  doctorRole: string,
  input: CreateOperationNoteInput,
) {
  const surgery = await prisma.surgery.findFirst({
    where: { id: surgeryId, hospitalId },
    include: { encounter: true },
  });

  if (!surgery) {
    throw new Error('Surgery not found');
  }

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    // 1. Create Operation Note
    const opNote = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: surgery.patientId,
        encounterId: surgery.encounterId,
        surgeryId: surgery.id,
        noteType: 'operation',
        content: {
          preopDiagnosis: input.preopDiagnosis,
          postopDiagnosis: input.postopDiagnosis,
          procedureDescription: input.procedureDescription,
          findings: input.findings ?? null,
          bloodLossMl: input.bloodLossMl ?? null,
          drains: input.drains ?? [],
          implantsUsed: input.implantsUsed ?? [],
          specimenSent: input.specimenSent ?? [],
          postopOrders: input.postopOrders ?? null,
        },
        freeText: input.procedureDescription,
        authorId: doctorUserId,
        authorRole: doctorRole,
        writtenAt: now,
        appliesAt: now,
        status: 'signed',
        signedAt: now,
      },
    });

    // 2. Update surgery status and implants
    const currentActual = (surgery.actual as any) || {};
    if (!currentActual.endTime) {
      currentActual.endTime = now;
    }

    const updatedSurgery = await tx.surgery.update({
      where: { id: surgery.id },
      data: {
        status: surgery.status === 'in_ot' ? 'in_recovery' : surgery.status,
        actual: currentActual,
        implants: input.implantsUsed ? (input.implantsUsed as any) : surgery.implants,
      },
    });

    // 3. Post surgeon fee charge if requested
    let postedCharge = null;
    if (input.postCharges && input.surgeonFee && input.surgeonFee > 0) {
      postedCharge = await tx.charge.create({
        data: {
          hospitalId,
          encounterId: surgery.encounterId,
          patientId: surgery.patientId,
          sourceType: 'surgery',
          sourceId: surgery.id,
          serviceCode: surgery.procedureCode,
          serviceName: `${surgery.procedureName} - Surgeon Fee`,
          serviceDate: now,
          qty: 1,
          rate: input.surgeonFee,
          gross: input.surgeonFee,
          net: input.surgeonFee,
          patientShare: input.surgeonFee,
          doctorUserId,
          postedBy: doctorUserId,
          status: 'unbilled',
        },
      });
    }

    await audit({
      userId: doctorUserId,
      hospitalId,
      action: 'surgery.operation_note_signed',
      module: 'surgery',
      entityId: surgery.id,
      newValues: { opNoteId: opNote.id, chargeId: postedCharge?.id },
    });

    return { surgery: updatedSurgery, note: opNote, charge: postedCharge };
  });
}

/**
 * Records and signs an Anaesthesia Record with intraop monitoring and Aldrete recovery score.
 */
export async function recordAnaesthesiaRecord(
  hospitalId: string,
  surgeryId: string,
  doctorUserId: string,
  doctorRole: string,
  input: CreateAnaesthesiaRecordInput,
) {
  const surgery = await prisma.surgery.findFirst({
    where: { id: surgeryId, hospitalId },
  });

  if (!surgery) {
    throw new Error('Surgery not found');
  }

  const now = new Date();

  const anaesthesiaNote = await prisma.clinicalNote.create({
    data: {
      hospitalId,
      patientId: surgery.patientId,
      encounterId: surgery.encounterId,
      surgeryId: surgery.id,
      noteType: 'anaesthesia_record',
      content: {
        anaesthesiaType: input.anaesthesiaType,
        airwayDevice: input.airwayDevice ?? null,
        agentsAdministered: input.agentsAdministered ?? [],
        fluidsGivenMl: input.fluidsGivenMl ?? null,
        intraopEvents: input.intraopEvents ?? null,
        aldreteRecoveryScore: input.aldreteRecoveryScore ?? null,
        postopCareInstructions: input.postopCareInstructions ?? null,
      },
      freeText: input.intraopEvents ?? null,
      authorId: doctorUserId,
      authorRole: doctorRole,
      writtenAt: now,
      appliesAt: now,
      status: 'signed',
      signedAt: now,
    },
  });

  // Update surgery anaesthesia type if changed
  await prisma.surgery.update({
    where: { id: surgery.id },
    data: { anaesthesiaType: input.anaesthesiaType },
  });

  await audit({
    userId: doctorUserId,
    hospitalId,
    action: 'surgery.anaesthesia_record_signed',
    module: 'surgery',
    entityId: surgery.id,
    newValues: {
      anaesthesiaType: input.anaesthesiaType,
      aldreteScore: input.aldreteRecoveryScore,
      noteId: anaesthesiaNote.id,
    },
  });

  return { surgeryId, note: anaesthesiaNote };
}
