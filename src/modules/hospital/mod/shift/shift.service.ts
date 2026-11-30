import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { getModOnDuty, invalidateModOnDutyCache } from '../../core/mod-on-duty.service';
import { writeModLog } from '../../core/mod-log.service';

export async function getCurrentShift(hospitalId: string, branchId?: string | null, userId?: string) {
  const modOnDuty = await getModOnDuty(hospitalId, branchId);

  // Find the active shift
  let shift = await prisma.modShift.findFirst({
    where: {
      hospitalId,
      ...(branchId ? { branchId } : {}),
      status: { in: ['open', 'acknowledged'] },
      startsAt: { lte: new Date() },
      endsAt: { gte: new Date() },
    },
    include: {
      modUser: { select: { id: true, name: true, mobile: true, role: true, subRole: true } },
      incomingHandover: true,
      outgoingHandover: true,
    },
    orderBy: { startsAt: 'desc' },
  });

  // If none opened yet but a user is rostered as MOD and this user is on duty, open it
  if (!shift && modOnDuty.rosterId && modOnDuty.userId === userId) {
    const roster = await prisma.dutyRoster.findFirst({
      where: { id: modOnDuty.rosterId, hospitalId },
    });
    if (roster) {
      const shiftNo = await getNextSequenceNumber(hospitalId, 'mod_shift');
      // Look for the most recent unacknowledged outgoing handover to link as incoming handover
      const latestHandover = await prisma.handover.findFirst({
        where: { hospitalId, scope: 'mod_shift', status: 'pending' },
        orderBy: { createdAt: 'desc' },
      });

      shift = await prisma.modShift.create({
        data: {
          hospitalId,
          branchId: branchId || (roster.areaIds && roster.areaIds.length > 0 ? roster.areaIds[0] : null),
          shiftNo,
          shiftDate: roster.dutyDate,
          shiftName: roster.shiftName,
          modUserId: roster.userId!,
          rosterId: roster.id,
          startsAt: roster.startsAt,
          endsAt: roster.endsAt,
          status: 'open',
          incomingHandoverId: latestHandover?.id ?? null,
        },
        include: {
          modUser: { select: { id: true, name: true, mobile: true, role: true, subRole: true } },
          incomingHandover: true,
          outgoingHandover: true,
        },
      });
    }
  }

  // Incoming handover details
  let incomingHandoverStatus: {
    handoverId: string | null;
    isAcknowledged: boolean;
    handedOverBy?: string | null;
    handedOverAt?: string | null;
  } = {
    handoverId: null,
    isAcknowledged: true,
  };

  if (shift?.incomingHandover) {
    incomingHandoverStatus = {
      handoverId: shift.incomingHandover.id,
      isAcknowledged: shift.incomingHandover.status === 'acknowledged',
      handedOverBy: shift.incomingHandover.fromUserId,
      handedOverAt: shift.incomingHandover.createdAt.toISOString(),
    };
  }

  return {
    onDuty: Boolean(modOnDuty.userId),
    isCurrentUserMod: Boolean(userId && modOnDuty.userId === userId),
    modOnDuty,
    shift: shift
      ? {
          id: shift.id,
          shiftNo: shift.shiftNo,
          shiftDate: shift.shiftDate,
          shiftName: shift.shiftName,
          startsAt: shift.startsAt,
          endsAt: shift.endsAt,
          startedAt: shift.startedAt,
          status: shift.status,
          acting: shift.acting,
          modUser: shift.modUser,
          rounds: shift.rounds,
          summary: shift.summary,
        }
      : null,
    incomingHandover: incomingHandoverStatus,
  };
}

export async function startShift(
  hospitalId: string,
  userId: string,
  input?: { handoverAckComment?: string },
) {
  const now = new Date();

  // Find active open shift for this user
  const shift = await prisma.modShift.findFirst({
    where: {
      hospitalId,
      modUserId: userId,
      status: { in: ['open', 'acknowledged'] },
      startsAt: { lte: now },
      endsAt: { gte: now },
    },
    include: { incomingHandover: true },
  });

  if (!shift) {
    throw Object.assign(new Error('No active open shift found for the current user'), {
      status: 404,
      code: 'SHIFT_NOT_FOUND',
    });
  }

  return prisma.$transaction(async (tx) => {
    // 1. Acknowledge incoming handover if present
    if (shift.incomingHandoverId && shift.incomingHandover && shift.incomingHandover.status !== 'acknowledged') {
      await tx.handover.update({
        where: { id: shift.incomingHandoverId },
        data: {
          status: 'acknowledged',
          acknowledgedBy: userId,
          acknowledgedAt: now,
        },
      });

      // Mark the previous shift as acknowledged and closed with summary snapshot
      const previousShift = await tx.modShift.findFirst({
        where: {
          hospitalId,
          outgoingHandoverId: shift.incomingHandoverId,
        },
      });

      if (previousShift && previousShift.status !== 'closed') {
        await tx.modShift.update({
          where: { id: previousShift.id },
          data: { status: 'closed' },
        });
      }
    }

    // 2. Mark current shift as started
    const updatedShift = await tx.modShift.update({
      where: { id: shift.id },
      data: {
        startedAt: shift.startedAt || now,
        status: 'open',
      },
    });

    // 3. Log to mod_log_entries
    await writeModLog(
      {
        hospitalId,
        modShiftId: updatedShift.id,
        branchId: updatedShift.branchId,
        entryType: 'handover',
        title: `MOD Shift ${updatedShift.shiftNo} started`,
        description: input?.handoverAckComment
          ? `Incoming handover acknowledged. Comment: ${input.handoverAckComment}`
          : 'Shift started and incoming handover acknowledged.',
        outcome: 'Shift active',
        createdBy: userId,
      },
      tx,
    );

    await audit({
      userId,
      hospitalId,
      action: 'mod.shift.started',
      module: 'mod',
      entityId: updatedShift.id,
      newValues: {
        shiftNo: updatedShift.shiftNo,
        startedAt: updatedShift.startedAt,
        incomingHandoverId: updatedShift.incomingHandoverId,
      },
    });

    return updatedShift;
  });
}

export async function appointActingMod(
  hospitalId: string,
  actorId: string,
  input: {
    modUserId: string;
    reason: string;
    startsAt: string;
    endsAt: string;
    shiftName: string;
    branchId?: string;
  },
) {
  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);

  if (isNaN(startsAt.getTime()) || isNaN(endsAt.getTime()) || endsAt <= startsAt) {
    throw Object.assign(new Error('Invalid shift time window: endsAt must be strictly after startsAt'), {
      status: 400,
      code: 'INVALID_SHIFT_WINDOW',
    });
  }

  const appointee = await prisma.user.findFirst({
    where: { id: input.modUserId, hospitalId, status: 'active' },
    select: { id: true, name: true, role: true, subRole: true },
  });

  if (!appointee) {
    throw Object.assign(new Error('Appointed user not found or inactive'), {
      status: 404,
      code: 'USER_NOT_FOUND',
    });
  }

  const shiftNo = await getNextSequenceNumber(hospitalId, 'mod_shift');
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const shift = await tx.modShift.create({
      data: {
        hospitalId,
        branchId: input.branchId || null,
        shiftNo,
        shiftDate: startsAt,
        shiftName: input.shiftName || 'Acting MOD Shift',
        modUserId: input.modUserId,
        startsAt,
        endsAt,
        startedAt: now,
        status: 'open',
        acting: {
          appointed_by: actorId,
          reason: input.reason,
          at: now.toISOString(),
        },
      },
    });

    await writeModLog(
      {
        hospitalId,
        modShiftId: shift.id,
        branchId: shift.branchId,
        entryType: 'staffing',
        title: `Acting MOD appointed: ${appointee.name}`,
        description: `Appointed by ${actorId}. Reason: ${input.reason}`,
        outcome: `Acting shift active from ${startsAt.toISOString()} to ${endsAt.toISOString()}`,
        createdBy: actorId,
      },
      tx,
    );

    await audit({
      userId: actorId,
      hospitalId,
      action: 'mod.shift.acting_appointed',
      module: 'mod',
      entityId: shift.id,
      newValues: {
        shiftNo,
        modUserId: input.modUserId,
        appointeeName: appointee.name,
        reason: input.reason,
        startsAt,
        endsAt,
      },
    });

    invalidateModOnDutyCache(hospitalId);

    return shift;
  });
}

export async function listShifts(
  hospitalId: string,
  query: {
    from?: string;
    to?: string;
    status?: string;
    modUserId?: string;
    branchId?: string;
    page: number;
    limit: number;
  },
) {
  const where: any = { hospitalId };

  if (query.status && query.status !== 'all') {
    where.status = query.status;
  }
  if (query.modUserId) {
    where.modUserId = query.modUserId;
  }
  if (query.branchId) {
    where.branchId = query.branchId;
  }
  if (query.from || query.to) {
    where.startsAt = {};
    if (query.from) where.startsAt.gte = new Date(query.from);
    if (query.to) where.startsAt.lte = new Date(query.to);
  }

  const skip = (query.page - 1) * query.limit;

  const [total, items] = await Promise.all([
    prisma.modShift.count({ where }),
    prisma.modShift.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { startsAt: 'desc' },
      include: {
        modUser: { select: { id: true, name: true, mobile: true, role: true, subRole: true } },
      },
    }),
  ]);

  return {
    items,
    pagination: {
      total,
      page: query.page,
      limit: query.limit,
      pages: Math.ceil(total / query.limit),
    },
  };
}

export async function getShiftById(hospitalId: string, shiftId: string) {
  const shift = await prisma.modShift.findFirst({
    where: { id: shiftId, hospitalId },
    include: {
      modUser: { select: { id: true, name: true, mobile: true, role: true, subRole: true } },
      branch: { select: { id: true, name: true, code: true } },
      incomingHandover: true,
      outgoingHandover: true,
      logEntries: {
        take: 50,
        orderBy: { startedAt: 'desc' },
      },
    },
  });

  if (!shift) {
    throw Object.assign(new Error('MOD Shift not found'), { status: 404, code: 'NOT_FOUND' });
  }

  return shift;
}
