import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { receiveBedCore } from '../../core/bed-flow.core';
import { verifyPatientIdentity } from '../common/identityConfirmation';
import { resolveBedWardId, NURSE_ROSTER_GROUPS } from '../common/nurseAccess';
import { createNotification } from '../../notifications/notifications.service';
import { ReceiveBedInput, TransferHandoverInput, AcceptTransferInput } from './admissions.schemas';

/**
 * Returns incoming reserved beds awaiting arrival.
 */
export async function getIncomingAdmissions(hospitalId: string, wardId?: string) {
  const bedWhere: any = { hospitalId, locationType: 'bed', bedStatus: 'reserved' };

  if (wardId) {
    // Find rooms in this ward
    const rooms = await prisma.location.findMany({
      where: { hospitalId, locationType: 'room', parentId: wardId },
      select: { id: true },
    });
    bedWhere.parentId = { in: rooms.map((r) => r.id) };
  }

  const reservedBeds = await prisma.location.findMany({
    where: bedWhere,
    include: {
      parent: {
        include: { parent: true },
      },
      encounterLocations: {
        where: { status: 'reserved' },
        include: {
          encounter: {
            include: {
              patient: {
                select: { id: true, patientNo: true, fullName: true, gender: true, dob: true, mobile: true },
              },
              doctorUser: {
                select: { id: true, name: true },
              },
            },
          },
        },
      },
    },
  });

  return reservedBeds.map((b) => {
    const loc = b.encounterLocations[0];
    const enc = loc?.encounter;
    const p = enc?.patient;
    const room = b.parent;
    const ward = room?.parent;

    return {
      bedId: b.id,
      bedCode: b.code,
      roomCode: room?.code,
      wardCode: ward?.code,
      wardName: ward?.name,
      reservedAt: loc?.reservedAt,
      reason: loc?.reason,
      encounterId: enc?.id,
      encounterNo: enc?.encounterNo,
      encounterType: enc?.encounterType,
      consultant: enc?.doctorUser?.name,
      patient: p,
    };
  });
}

/**
 * Receives a patient in bed: identity confirmed -> bed status 'occupied' -> tasks scheduled.
 */
export async function receivePatientInBed(
  hospitalId: string,
  bedId: string,
  userId: string,
  input: ReceiveBedInput,
) {
  // 1. Fetch encounter and patient
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: input.encounterId, hospitalId },
    include: { patient: true },
  });

  // 2. Verify patient identity (scan or manual)
  await verifyPatientIdentity(
    hospitalId,
    encounter.patientId,
    userId,
    input.identity,
    'receive_in_bed',
  );

  // 3. Invoke bed-flow state machine: transitions bed status to 'occupied'
  // and starts bed charges from this timestamp
  const bedFlowResult = await receiveBedCore(hospitalId, bedId, userId, encounter.id);

  const now = new Date();

  // 4. Automatically create admission assessment task
  const taskNo1 = await getNextSequenceNumber(hospitalId, 'task');
  await prisma.task.create({
    data: {
      hospitalId,
      taskNo: taskNo1,
      taskType: 'nursing',
      title: 'Complete Nursing Admission Assessment',
      priority: 'high',
      patientId: encounter.patientId,
      encounterId: encounter.id,
      assignedUserId: userId,
      dueAt: new Date(now.getTime() + 2 * 3600000), // 2 hours window
      status: 'pending',
    },
  });

  // 5. Automatically create first vitals recording task
  const taskNo2 = await getNextSequenceNumber(hospitalId, 'task');
  await prisma.task.create({
    data: {
      hospitalId,
      taskNo: taskNo2,
      taskType: 'nursing',
      title: 'Record First Vitals Set on Admission',
      priority: 'high',
      patientId: encounter.patientId,
      encounterId: encounter.id,
      assignedUserId: userId,
      dueAt: new Date(now.getTime() + 15 * 60000), // 15 minutes window
      status: 'pending',
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.patient.received_in_bed',
    module: 'nurse',
    entityId: bedId,
    newValues: {
      encounterId: encounter.id,
      patientNo: encounter.patient.patientNo,
      patientName: encounter.patient.fullName,
      bedCode: bedFlowResult.bed.code,
      occupiedAt: now,
    },
  });

  return {
    success: true,
    message: `Patient ${encounter.patient.fullName} received in bed ${bedFlowResult.bed.code}. Bed charges started.`,
    bed: bedFlowResult.bed,
    allocation: bedFlowResult.allocation,
  };
}

/**
 * Creates transfer handover note when transferring a patient out.
 */
export async function createTransferHandover(
  hospitalId: string,
  encounterId: string,
  userId: string,
  input: TransferHandoverInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: { patient: true, currentBed: true },
  });

  const now = new Date();

  const note = await prisma.clinicalNote.create({
    data: {
      hospitalId,
      patientId: encounter.patientId,
      encounterId: encounter.id,
      noteType: 'transfer_handover',
      content: {
        sbar: input.sbar,
        dripsAndRates: input.dripsAndRates,
        lastDoses: input.lastDoses,
        linesDrains: input.linesDrains,
        pendingResults: input.pendingResults,
        belongings: input.belongings,
        whatToWatch: input.whatToWatch,
        targetWardId: input.targetWardId,
        targetBedId: input.targetBedId,
      },
      authorId: userId,
      authorRole: 'staff_nurse',
      writtenAt: now,
      status: 'signed',
      signedAt: now,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.transfer.handover_created',
    module: 'nurse',
    entityId: note.id,
    newValues: {
      encounterId: encounter.id,
      patientNo: encounter.patient.patientNo,
      fromBedCode: encounter.currentBed?.code,
      targetWardId: input.targetWardId,
    },
  });

  // Notify receiving ward charge nurses
  const targetWardRosters = await prisma.dutyRoster.findMany({
    where: {
      hospitalId,
      roleGroup: 'charge_nurse',
      wardIds: { has: input.targetWardId },
      status: { in: ['published', 'active'] },
      absent: false,
    },
    select: { userId: true },
  });

  for (const r of targetWardRosters) {
    if (!r.userId) continue;
    await createNotification(hospitalId, r.userId, {
      type: 'INCOMING_TRANSFER_ALERT',
      title: 'Incoming Patient Transfer Handover',
      body: `Transfer handover received for patient ${encounter.patient.fullName} (${encounter.patient.patientNo}) to your ward.`,
      data: {
        encounterId: encounter.id,
        handoverNoteId: note.id,
      },
    }).catch(() => {});
  }

  return note;
}

const TRANSFER_ACCEPTED = 'transfer_accepted';

/** Transfer handover notes that the receiving nurse has accepted (an acceptance addendum points at them) */
export async function acceptedTransferNoteIds(hospitalId: string, noteIds: string[]): Promise<Set<string>> {
  if (noteIds.length === 0) return new Set();
  const addenda = await prisma.clinicalNote.findMany({
    where: { hospitalId, noteType: 'addendum', previousVersionId: { in: noteIds }, content: { path: ['kind'], equals: TRANSFER_ACCEPTED } },
    select: { previousVersionId: true },
  });
  return new Set(addenda.map((a) => a.previousVersionId!));
}

/**
 * Returns incoming pending transfers for this nurse's ward.
 */
export async function getIncomingTransfers(hospitalId: string, wardId?: string) {
  const handoverNotes = await prisma.clinicalNote.findMany({
    where: {
      hospitalId,
      noteType: 'transfer_handover',
      status: 'signed',
    },
    include: {
      patient: {
        select: { id: true, patientNo: true, fullName: true, gender: true, dob: true },
      },
      encounter: {
        include: {
          currentBed: {
            include: { parent: { include: { parent: true } } },
          },
        },
      },
      author: {
        select: { id: true, name: true, role: true },
      },
    },
    orderBy: { writtenAt: 'desc' },
  });

  const accepted = await acceptedTransferNoteIds(hospitalId, handoverNotes.map((n) => n.id));
  // Pending only (not yet accepted, patient still in care), for the ward asked
  const filtered = handoverNotes.filter((n) => {
    const c = (n.content ?? {}) as any;
    if (accepted.has(n.id)) return false;
    if (!['admitted', 'open', 'discharge_advised'].includes(n.encounter.status)) return false;
    if (wardId) return c.targetWardId === wardId;
    return true;
  });

  return filtered.map((n) => ({
    handoverId: n.id,
    writtenAt: n.writtenAt,
    author: n.author.name,
    patient: n.patient,
    encounterId: n.encounterId,
    encounterNo: n.encounter.encounterNo,
    currentBed: n.encounter.currentBed?.code,
    handoverDetails: n.content,
  }));
}

/**
 * Accepts an incoming transfer. The receptionist's transfer (bed-flow core) has already released the old bed
 * to 'cleaning' and reserved the new one; the receiving nurse occupies that reserved bed (PART C6).
 */
export async function acceptTransfer(
  hospitalId: string,
  encounterId: string,
  userId: string,
  input: AcceptTransferInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: { patient: true, currentBed: true },
  });

  const reserved = await prisma.encounterLocation.findFirst({
    where: { hospitalId, encounterId, status: 'reserved' },
    include: { bed: { select: { code: true } } },
  });
  if (!reserved) {
    throw Object.assign(new Error('No bed is reserved for this transfer; reception must allocate the new bed first'), {
      status: 409,
      code: 'BED_NOT_RESERVED',
    });
  }
  if (input.targetBedId && input.targetBedId !== reserved.bedId) {
    throw Object.assign(new Error(`The transfer bed reserved for this patient is ${reserved.bed.code}`), {
      status: 409,
      code: 'PATIENT_MISMATCH',
    });
  }

  // Only a nurse working on the receiving ward now (assigned there, or rostered for it) may accept
  const now = new Date();
  const targetWardId = await resolveBedWardId(hospitalId, reserved.bedId);
  const [assignedThere, rosteredThere] = await Promise.all([
    prisma.nurseAssignment.count({
      where: { hospitalId, nurseUserId: userId, wardId: targetWardId ?? undefined, status: 'active', validFrom: { lte: now }, validTo: { gte: now } },
    }),
    prisma.dutyRoster.count({
      where: {
        hospitalId,
        userId,
        status: 'published',
        absent: false,
        startsAt: { lte: now },
        endsAt: { gte: now },
        OR: [{ wardIds: { has: targetWardId ?? '' } }, { roleGroup: { in: [...NURSE_ROSTER_GROUPS.superintendent] } }],
      },
    }),
  ]);
  if (!targetWardId || (assignedThere === 0 && rosteredThere === 0)) {
    throw Object.assign(new Error('Only a nurse working on the receiving ward can accept this transfer'), {
      status: 403,
      code: 'NO_PATIENT_ACCESS',
    });
  }

  const receiveResult = await receiveBedCore(hospitalId, reserved.bedId, userId, encounterId);

  // The transfer handover note(s) for this move are accepted: signed notes are immutable, so the acceptance is
  // a signed addendum pointing at the note (previous_version_id)
  const notes = await prisma.clinicalNote.findMany({
    where: { hospitalId, encounterId, noteType: 'transfer_handover', status: 'signed' },
    select: { id: true },
  });
  const alreadyAccepted = await acceptedTransferNoteIds(hospitalId, notes.map((n) => n.id));
  for (const n of notes.filter((x) => !alreadyAccepted.has(x.id))) {
    await prisma.clinicalNote.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId,
        noteType: 'addendum',
        previousVersionId: n.id,
        content: { kind: TRANSFER_ACCEPTED, accepted_at: now.toISOString(), accepted_by: userId, accepted_bed_id: reserved.bedId },
        freeText: `Transfer accepted into bed ${reserved.bed.code}`,
        authorId: userId,
        authorRole: 'nurse',
        writtenAt: now,
        status: 'signed',
        signedAt: now,
      },
    });
  }

  await audit({
    userId,
    hospitalId,
    action: 'nurse.transfer.accepted',
    module: 'nurse',
    entityId: encounter.id,
    newValues: {
      encounterId: encounter.id,
      targetBedId: reserved.bedId,
      handoverNoteIds: notes.map((n) => n.id),
      patientNo: encounter.patient.patientNo,
      previousBedCode: encounter.currentBed?.code,
      targetBedCode: receiveResult.bed.code,
    },
  });

  return {
    success: true,
    message: `Transfer accepted for patient ${encounter.patient.fullName} into bed ${receiveResult.bed.code}. Old bed released to cleaning.`,
    targetBed: receiveResult.bed,
    newAllocation: receiveResult.allocation,
  };
}
