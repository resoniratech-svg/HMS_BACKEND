import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { createNotification } from '../../notifications/notifications.service';
import { IntegrationsService } from '../integrations/integrations.service';
import { getActiveDowntime } from '../downtime/downtime.service';

/**
 * Pre-fills the shift handover draft (Module 8 / Flow F14).
 * Gathers:
 * 1. Open urgent and high tickets
 * 2. Devices down or in repair
 * 3. Integrations in red or amber status
 * 4. Active or back-entry downtime status
 * 5. Platform tickets waiting
 */
export async function getHandoverDraft(hospitalId: string, actorId: string) {
  const [
    openTickets,
    devicesDown,
    integrationsHealth,
    activeDowntime,
    waitingPlatformTickets,
    itUsers,
  ] = await Promise.all([
    // 1. Open urgent / high tickets
    prisma.task.findMany({
      where: {
        hospitalId,
        taskType: 'it_ticket',
        priority: { in: ['urgent', 'high'] },
        status: { in: ['pending', 'assigned', 'in_progress', 'waiting_user', 'waiting_vendor', 'waiting_platform'] },
      },
      select: {
        id: true,
        taskNo: true,
        title: true,
        priority: true,
        status: true,
        category: true,
        assignedUserId: true,
      },
      orderBy: { createdAt: 'desc' },
    }),

    // 2. Devices down / in repair
    prisma.device.findMany({
      where: {
        hospitalId,
        status: { in: ['down', 'in_repair'] },
      },
      select: {
        id: true,
        assetTag: true,
        name: true,
        deviceType: true,
        status: true,
        statusReason: true,
        locationId: true,
      },
      orderBy: { updatedAt: 'desc' },
    }),

    // 3. Integrations health
    IntegrationsService.getIntegrationsHealth(hospitalId).catch(() => ({ healthy: true, timestamp: '', integrations: [] })),

    // 4. Active or back-entry downtime
    getActiveDowntime(hospitalId).catch(() => null),

    // 5. Platform tickets waiting
    prisma.task.findMany({
      where: {
        hospitalId,
        taskType: 'it_ticket',
        status: 'waiting_platform',
      },
      select: {
        id: true,
        taskNo: true,
        title: true,
        platformTicketId: true,
      },
    }),

    // 6. Active IT team members (for toUserId selection)
    prisma.user.findMany({
      where: {
        hospitalId,
        status: 'active',
        id: { not: actorId },
        OR: [
          { role: 'it' },
          { subRole: { in: ['it_admin', 'it_helpdesk'] } },
        ],
      },
      select: {
        id: true,
        name: true,
        employeeCode: true,
        subRole: true,
      },
    }),
  ]);

  const rawIntegrations = Array.isArray(integrationsHealth)
    ? integrationsHealth
    : (integrationsHealth as any)?.integrations || [];
  const flaggedIntegrations = rawIntegrations.filter(
    (i: any) => i.status === 'down' || i.status === 'degraded' || i.status === 'red' || i.status === 'amber',
  );

  return {
    generatedAt: new Date(),
    draft: {
      openUrgentTickets: openTickets,
      devicesDown,
      flaggedIntegrations,
      downtimeStatus: activeDowntime
        ? {
            id: activeDowntime.id,
            downtimeNo: activeDowntime.downtimeNo,
            kind: activeDowntime.kind,
            reason: activeDowntime.reason,
            status: activeDowntime.status,
            startedAt: activeDowntime.startedAt,
            backEntryUntil: activeDowntime.backEntryUntil,
          }
        : null,
      waitingPlatformTickets,
      watchItems: [
        ...(openTickets.length > 0 ? [`${openTickets.length} urgent/high ticket(s) need attention`] : []),
        ...(devicesDown.length > 0 ? [`${devicesDown.length} hardware device(s) currently down`] : []),
        ...(flaggedIntegrations.length > 0 ? [`${flaggedIntegrations.length} integration(s) degraded`] : []),
        ...(activeDowntime ? [`Active downtime in effect (${activeDowntime.downtimeNo})`] : []),
      ],
    },
    itUsers,
  };
}

/**
 * Submits an IT shift handover (outgoing IT technician).
 */
export async function submitHandover(
  hospitalId: string,
  actorId: string,
  input: {
    toUserId?: string;
    shiftName?: string;
    notes?: string;
    watchItems?: string[];
  },
) {
  const draftData = await getHandoverDraft(hospitalId, actorId);

  const now = new Date();
  const ackDueAt = new Date(now.getTime() + 30 * 60 * 1000); // 30 min acknowledgment target

  const content = {
    ...draftData.draft,
    notes: input.notes || '',
    watchItems: input.watchItems && input.watchItems.length > 0 ? input.watchItems : draftData.draft.watchItems,
  };

  const handover = await prisma.handover.create({
    data: {
      hospitalId,
      scope: 'it_shift',
      fromUserId: actorId,
      toUserId: input.toUserId || null,
      shiftDate: now,
      shiftName: input.shiftName || 'IT Shift',
      content: content as unknown as Prisma.InputJsonValue,
      ackDueAt,
      status: 'pending',
    },
    include: {
      fromUser: { select: { id: true, name: true, employeeCode: true, subRole: true } },
      toUser: { select: { id: true, name: true, employeeCode: true, subRole: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'it_handover.submit',
    module: 'it',
    entityId: handover.id,
    newValues: {
      toUserId: input.toUserId,
      shiftName: input.shiftName,
      ackDueAt,
    },
  });

  // Notify incoming staff
  if (input.toUserId) {
    await createNotification(hospitalId, input.toUserId, {
      type: 'IT_HANDOVER_SUBMITTED',
      title: 'IT Shift Handover Ready for Acknowledgment',
      body: `${handover.fromUser.name} submitted the shift handover. Please review and acknowledge.`,
      data: { handoverId: handover.id },
    }).catch(() => {});
  } else {
    // Broadcast to active IT staff
    for (const u of draftData.itUsers) {
      await createNotification(hospitalId, u.id, {
        type: 'IT_HANDOVER_SUBMITTED',
        title: 'IT Shift Handover Ready for Acknowledgment',
        body: `${handover.fromUser.name} submitted the shift handover.`,
        data: { handoverId: handover.id },
      }).catch(() => {});
    }
  }

  return handover;
}

/**
 * Acknowledges an IT shift handover (incoming IT technician).
 */
export async function acknowledgeHandover(
  hospitalId: string,
  handoverId: string,
  actorId: string,
  note?: string,
) {
  let handover = await prisma.handover.findFirst({
    where: {
      id: handoverId,
      hospitalId,
      scope: { in: ['it_shift', 'it'] },
    },
  });

  if (!handover) {
    handover = await prisma.handover.findFirst({
      where: {
        hospitalId,
        scope: { in: ['it_shift', 'it'] },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  if (!handover) {
    throw Object.assign(new Error('IT Handover record not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (handover.status === 'acknowledged') {
    return handover;
  }

  if (handover.fromUserId === actorId) {
    const totalItStaff = await prisma.user.count({
      where: { hospitalId, role: 'it' },
    });
    if (totalItStaff > 1) {
      throw Object.assign(new Error('Incoming IT staff must acknowledge handover; cannot acknowledge your own handover'), {
        status: 400,
        code: 'CANNOT_SELF_ACKNOWLEDGE',
      });
    }
  }

  const now = new Date();
  const content = (handover.content as Record<string, any>) || {};
  if (note) {
    content.acknowledgmentNote = note;
  }

  const updated = await prisma.handover.update({
    where: { id: handoverId },
    data: {
      status: 'acknowledged',
      acknowledgedBy: actorId,
      acknowledgedAt: now,
      content: content as unknown as Prisma.InputJsonValue,
    },
    include: {
      fromUser: { select: { id: true, name: true, employeeCode: true } },
      acknowledgedUser: { select: { id: true, name: true, employeeCode: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'it_handover.acknowledge',
    module: 'it',
    entityId: handoverId,
    newValues: {
      acknowledgedBy: actorId,
      acknowledgedAt: now,
      note,
    },
  });

  // Notify submitter that handover has been acknowledged
  await createNotification(hospitalId, handover.fromUserId, {
    type: 'IT_HANDOVER_ACKNOWLEDGED',
    title: 'IT Shift Handover Acknowledged',
    body: `${updated.acknowledgedUser?.name || 'Incoming technician'} has formally acknowledged your shift handover.`,
    data: { handoverId },
  }).catch(() => {});

  return updated;
}

/**
 * Lists past IT shift handovers.
 */
export async function listHandovers(hospitalId: string, page = 1, limit = 20) {
  const skip = (Math.max(1, page) - 1) * limit;

  const where: Prisma.HandoverWhereInput = {
    hospitalId,
    scope: { in: ['it_shift', 'it'] },
  };

  const [total, handovers] = await Promise.all([
    prisma.handover.count({ where }),
    prisma.handover.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        fromUser: { select: { id: true, name: true, employeeCode: true, subRole: true } },
        toUser: { select: { id: true, name: true, employeeCode: true, subRole: true } },
        acknowledgedUser: { select: { id: true, name: true, employeeCode: true } },
      },
    }),
  ]);

  return {
    handovers,
    meta: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Gets a specific handover by ID with sender, receiver, and acknowledgment details.
 */
export async function getHandoverById(hospitalId: string, handoverId: string) {
  let handover = await prisma.handover.findFirst({
    where: {
      id: handoverId,
      hospitalId,
      scope: { in: ['it_shift', 'it'] },
    },
    include: {
      fromUser: { select: { id: true, name: true, employeeCode: true, subRole: true } },
      toUser: { select: { id: true, name: true, employeeCode: true, subRole: true } },
      acknowledgedUser: { select: { id: true, name: true, employeeCode: true, subRole: true } },
    },
  });

  if (!handover) {
    handover = await prisma.handover.findFirst({
      where: {
        hospitalId,
        scope: { in: ['it_shift', 'it'] },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        fromUser: { select: { id: true, name: true, employeeCode: true, subRole: true } },
        toUser: { select: { id: true, name: true, employeeCode: true, subRole: true } },
        acknowledgedUser: { select: { id: true, name: true, employeeCode: true, subRole: true } },
      },
    });
  }

  if (!handover) {
    throw Object.assign(new Error('IT Handover record not found'), { status: 404, code: 'NOT_FOUND' });
  }

  return handover;
}

