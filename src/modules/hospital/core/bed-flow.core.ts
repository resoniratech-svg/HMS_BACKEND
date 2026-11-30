import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';
import { getNextSequenceNumber } from '../common/numbering';
import { releaseBedForCleaning } from '../housekeeping/housekeeping.service';

/**
 * Core Bed-Flow State Machine Service (Rules 8, 9, 10)
 *
 * Allowed bed transitions:
 * available -> reserved (Receptionist admit/reserve)
 * reserved  -> available (Reservation cancelled)
 * reserved  -> occupied (Nurse confirms check-in)
 * occupied  -> cleaning (Receptionist discharge release upon settlement)
 * cleaning  -> available (Housekeeping task completed and verified)
 */

export async function reserveBedCore(
  hospitalId: string,
  encounterId: string,
  bedId: string,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    // 1. Verify bed is currently available
    const bed = await tx.location.findFirstOrThrow({
      where: { id: bedId, hospitalId, locationType: 'bed' },
    });

    if (bed.bedStatus !== 'available') {
      throw Object.assign(new Error(`Bed ${bed.code} is not available (currently ${bed.bedStatus})`), {
        status: 409,
        code: 'BED_NOT_AVAILABLE',
      });
    }

    // 2. Verify encounter is IPD/Daycare and doesn't already hold an active bed
    const encounter = await tx.encounter.findFirstOrThrow({
      where: { id: encounterId, hospitalId },
    });

    if (encounter.currentBedId) {
      throw Object.assign(new Error(`Encounter already has an allocated bed`), {
        status: 400,
        code: 'BED_ALREADY_ALLOCATED',
      });
    }

    // 3. Update bed status to 'reserved'
    const updatedBed = await tx.location.update({
      where: { id: bed.id },
      data: {
        bedStatus: 'reserved',
        bedStatusAt: new Date(),
      },
    });

    // 4. Create encounter_locations record
    const locRow = await tx.encounterLocation.create({
      data: {
        hospitalId,
        encounterId,
        bedId: bed.id,
        status: 'reserved',
        reservedAt: new Date(),
        reservedBy: actorId,
        reason: 'admission',
      },
    });

    // 5. Update encounter current_bed_id
    await tx.encounter.update({
      where: { id: encounter.id },
      data: {
        currentBedId: bed.id,
        updatedBy: actorId,
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.bed.reserved',
      module: 'ipd',
      entityId: bed.id,
      newValues: { encounterId, bedCode: bed.code, status: 'reserved' },
    });

    return { bed: updatedBed, allocation: locRow };
  });
}

export async function cancelBedReservationCore(
  hospitalId: string,
  encounterId: string,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const activeLoc = await tx.encounterLocation.findFirst({
      where: { encounterId, hospitalId, status: 'reserved' },
      include: { bed: true },
    });

    if (!activeLoc) {
      throw Object.assign(new Error('No active bed reservation found for encounter'), {
        status: 404,
        code: 'RESERVATION_NOT_FOUND',
      });
    }

    // 1. Revert bed status to 'available'
    const updatedBed = await tx.location.update({
      where: { id: activeLoc.bedId },
      data: {
        bedStatus: 'available',
        bedStatusAt: new Date(),
      },
    });

    // 2. Mark allocation cancelled
    await tx.encounterLocation.update({
      where: { id: activeLoc.id },
      data: { status: 'cancelled' },
    });

    // 3. Clear encounter current_bed_id
    await tx.encounter.update({
      where: { id: encounterId },
      data: {
        currentBedId: null,
        updatedBy: actorId,
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.bed.reservation_cancelled',
      module: 'ipd',
      entityId: activeLoc.bedId,
      newValues: { encounterId, bedCode: activeLoc.bed.code, status: 'available' },
    });

    return { bed: updatedBed };
  });
}

export async function receiveBedCore(
  hospitalId: string,
  bedId: string,
  actorId: string,
  expectedEncounterId?: string,
) {
  return prisma.$transaction(async (tx) => {
    const bed = await tx.location.findFirstOrThrow({
      where: { id: bedId, hospitalId, locationType: 'bed' },
    });

    if (bed.bedStatus !== 'reserved') {
      throw Object.assign(new Error(`Bed is not in reserved status (currently ${bed.bedStatus})`), {
        status: 400,
        code: 'BED_NOT_RESERVED',
      });
    }

    const activeLoc = await tx.encounterLocation.findFirstOrThrow({
      where: { bedId, hospitalId, status: 'reserved' },
    });

    // The bed is reserved for one patient; receiving someone else into it is a wrong-patient error
    if (expectedEncounterId && activeLoc.encounterId !== expectedEncounterId) {
      throw Object.assign(new Error('This bed is reserved for a different patient'), {
        status: 409,
        code: 'PATIENT_MISMATCH',
      });
    }

    const now = new Date();

    // 1. Update bed status to 'occupied'
    const updatedBed = await tx.location.update({
      where: { id: bed.id },
      data: {
        bedStatus: 'occupied',
        bedStatusAt: now,
      },
    });

    // 2. Update encounter_locations record
    const updatedLoc = await tx.encounterLocation.update({
      where: { id: activeLoc.id },
      data: {
        status: 'occupied',
        occupiedAt: now,
        occupiedBy: actorId,
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.bed.occupied',
      module: 'ipd',
      entityId: bed.id,
      newValues: { encounterId: activeLoc.encounterId, bedCode: bed.code, status: 'occupied' },
    });

    return { bed: updatedBed, allocation: updatedLoc };
  });
}

export async function transferBedCore(
  hospitalId: string,
  encounterId: string,
  targetBedId: string,
  reason: string,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    // 1. Verify current active bed allocation
    const currentLoc = await tx.encounterLocation.findFirst({
      where: { encounterId, hospitalId, status: { in: ['reserved', 'occupied'] } },
      include: { bed: true },
    });

    if (!currentLoc) {
      throw Object.assign(new Error('Patient has no currently allocated bed to transfer from'), {
        status: 400,
        code: 'NO_CURRENT_BED',
      });
    }

    // 2. Verify target bed is available
    const targetBed = await tx.location.findFirstOrThrow({
      where: { id: targetBedId, hospitalId, locationType: 'bed' },
    });

    if (targetBed.bedStatus !== 'available') {
      throw Object.assign(new Error(`Target bed ${targetBed.code} is ${targetBed.bedStatus}`), {
        status: 409,
        code: 'TARGET_BED_UNAVAILABLE',
      });
    }

    const now = new Date();

    // 3. Release old bed allocation
    await tx.encounterLocation.update({
      where: { id: currentLoc.id },
      data: {
        status: 'released',
        releasedAt: now,
        releasedBy: actorId,
      },
    });

    // 4. Set old bed to 'cleaning' & trigger housekeeping task (Rule 9)
    await tx.location.update({
      where: { id: currentLoc.bedId },
      data: {
        bedStatus: 'cleaning',
        bedStatusAt: now,
      },
    });

    const taskNo = await getNextSequenceNumber(hospitalId, 'task');
    await tx.task.create({
      data: {
        hospitalId,
        branchId: currentLoc.bed.branchId,
        taskNo,
        taskType: 'housekeeping',
        sourceType: 'bed',
        sourceId: currentLoc.bedId,
        locationId: currentLoc.bedId,
        title: `Terminal cleaning - Bed ${currentLoc.bed.code} (${currentLoc.bed.name})`,
        priority: 'normal',
        details: { reason: reason || 'Patient transferred to another bed' },
        status: 'pending',
        createdBy: actorId,
      },
    });

    // 5. Reserve new target bed
    const updatedTargetBed = await tx.location.update({
      where: { id: targetBed.id },
      data: {
        bedStatus: 'reserved',
        bedStatusAt: now,
      },
    });

    const newLoc = await tx.encounterLocation.create({
      data: {
        hospitalId,
        encounterId,
        bedId: targetBed.id,
        status: 'reserved',
        reservedAt: now,
        reservedBy: actorId,
        reason: reason || 'transfer',
      },
    });

    // 6. Update encounter current_bed_id
    await tx.encounter.update({
      where: { id: encounterId },
      data: {
        currentBedId: targetBed.id,
        updatedBy: actorId,
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.bed.transferred',
      module: 'ipd',
      entityId: targetBed.id,
      newValues: {
        encounterId,
        fromBed: currentLoc.bed.code,
        toBed: targetBed.code,
        reason,
      },
    });

    return { oldBedId: currentLoc.bedId, newBed: updatedTargetBed, allocation: newLoc };
  });
}

/**
 * Releases bed upon discharge settlement (Rule 9)
 * Checks that final bill is settled (paid) or approved credit discharge exists.
 * Transitions bed to 'cleaning' and creates terminal housekeeping task.
 */
export async function releaseBedCore(
  hospitalId: string,
  encounterId: string,
  actorId: string,
) {
  // 1. Verify billing settlement or approved credit discharge (Rule 9)
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: {
      bills: {
        where: { billType: 'ipd_final' },
      },
    },
  });

  const finalBill = encounter.bills[0];
  const isSettled = finalBill && (finalBill.status === 'paid' || finalBill.status === 'credit' || finalBill.status === 'settled');

  if (!isSettled) {
    // Check if an approved credit_discharge exists
    const creditApproval = await prisma.approval.findFirst({
      where: {
        hospitalId,
        sourceType: 'encounter',
        sourceId: encounterId,
        approvalType: 'credit_discharge',
        status: 'approved',
      },
    });

    if (!creditApproval) {
      throw Object.assign(
        new Error('Bed cannot be released before final bill settlement or approved credit discharge (Rule 9)'),
        { status: 400, code: 'UNSETTLED_BILL_RELEASE_BLOCKED' },
      );
    }
  }

  // 2. Find active bed allocation
  const activeLoc = await prisma.encounterLocation.findFirst({
    where: { encounterId, hospitalId, status: { in: ['reserved', 'occupied'] } },
  });

  if (!activeLoc) {
    throw Object.assign(new Error('No active bed allocation found for this encounter'), {
      status: 404,
      code: 'ACTIVE_BED_NOT_FOUND',
    });
  }

  const now = new Date();

  // 3. Mark encounter_location released
  await prisma.encounterLocation.update({
    where: { id: activeLoc.id },
    data: {
      status: 'released',
      releasedAt: now,
      releasedBy: actorId,
    },
  });

  // 4. Clear encounter currentBedId
  await prisma.encounter.update({
    where: { id: encounterId },
    data: {
      currentBedId: null,
      dischargedAt: now,
      status: 'closed',
      updatedBy: actorId,
    },
  });

  // 5. Release bed for cleaning via housekeeping service (creates housekeeping terminal task)
  const cleaningResult = await releaseBedForCleaning(
    hospitalId,
    {
      bedId: activeLoc.bedId,
      reason: 'Patient discharged and bill settled',
    },
    actorId,
  );

  return cleaningResult;
}

/**
 * Retrieves the live Bed Board grouped by ward/room
 */
export async function getBedBoardCore(
  hospitalId: string,
  filter?: { wardId?: string; bedType?: string; gender?: string; status?: string; branchId?: string },
) {
  const where: any = {
    hospitalId,
    locationType: 'bed',
    status: 'active',
  };

  if (filter?.branchId) where.branchId = filter.branchId;
  if (filter?.status && filter.status !== 'all') where.bedStatus = filter.status;

  const beds = await prisma.location.findMany({
    where,
    orderBy: [{ code: 'asc' }],
    include: {
      parent: {
        select: {
          id: true,
          code: true,
          name: true,
          locationType: true,
          parent: { select: { id: true, code: true, name: true, locationType: true } },
        },
      },
    },
  });

  // Fetch active occupancies for occupied/reserved beds
  const activeBedIds = beds.filter((b) => b.bedStatus === 'reserved' || b.bedStatus === 'occupied').map((b) => b.id);
  const activeAllocations = await prisma.encounterLocation.findMany({
    where: {
      hospitalId,
      bedId: { in: activeBedIds },
      status: { in: ['reserved', 'occupied'] },
    },
    include: {
      encounter: {
        select: {
          id: true,
          encounterNo: true,
          admittedAt: true,
          patient: { select: { id: true, patientNo: true, fullName: true, gender: true } },
        },
      },
    },
  });

  const allocMap = new Map<string, (typeof activeAllocations)[0]>();
  activeAllocations.forEach((a) => allocMap.set(a.bedId, a));

  return beds.map((b) => {
    const alloc = allocMap.get(b.id);
    return {
      id: b.id,
      code: b.code,
      name: b.name,
      bedStatus: b.bedStatus,
      bedStatusAt: b.bedStatusAt,
      attributes: b.attributes,
      room: b.parent ? { id: b.parent.id, code: b.parent.code, name: b.parent.name } : null,
      ward: b.parent?.parent ? { id: b.parent.parent.id, code: b.parent.parent.code, name: b.parent.parent.name } : null,
      currentOccupant: alloc
        ? {
            encounterId: alloc.encounter.id,
            encounterNo: alloc.encounter.encounterNo,
            patientNo: alloc.encounter.patient.patientNo,
            patientName: alloc.encounter.patient.fullName,
            gender: alloc.encounter.patient.gender,
            admittedAt: alloc.encounter.admittedAt,
            status: alloc.status,
          }
        : null,
    };
  });
}
