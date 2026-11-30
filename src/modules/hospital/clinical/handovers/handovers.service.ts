import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { CreateHandoverInput, AcknowledgeHandoverInput } from './handovers.schemas';

/**
 * Creates a structured SBAR shift or transfer handover.
 */
export async function createHandover(
  hospitalId: string,
  fromUserId: string,
  input: CreateHandoverInput,
) {
  const ackDueMinutes = input.ackDueMinutes ?? 30;
  const ackDueAt = new Date(Date.now() + ackDueMinutes * 60 * 1000);
  const shiftDate = input.shiftDate ? new Date(input.shiftDate) : new Date();

  return prisma.$transaction(async (tx) => {
    const scope = input.scope ?? 'doctor_shift';
    const handover = await tx.handover.create({
      data: {
        hospitalId,
        scope,
        fromUserId,
        toUserId: input.toUserId ?? null,
        wardIds: input.wardIds ?? [],
        encounterId: input.encounterId ?? null,
        shiftDate,
        shiftName: input.shiftName ?? 'Standard Shift',
        content: input.content as any,
        ackDueAt,
        status: 'pending',
      },
      include: {
        fromUser: { select: { id: true, name: true, role: true } },
        toUser: { select: { id: true, name: true, role: true } },
      },
    });

    // If assigned to a specific user, create high-priority pending handover alert
    if (input.toUserId) {
      await tx.alert.create({
        data: {
          hospitalId,
          alertType: 'handover_pending',
          level: 2,
          message: `Pending ${scope.replace('_', ' ').toUpperCase()} Handover from Dr. ${handover.fromUser.name}. Acknowledgement required within ${ackDueMinutes} mins.`,
          sourceType: 'handover',
          sourceId: handover.id,
          toUserId: input.toUserId,
          ackDueAt,
          status: 'open',
        },
      });
    }

    await audit({
      userId: fromUserId,
      hospitalId,
      action: 'handover.created',
      module: 'clinical_handover',
      entityId: handover.id,
      newValues: { scope: handover.scope, toUserId: handover.toUserId, ackDueAt },
    });

    return handover;
  });
}

/**
 * Acknowledges an incoming shift handover with audit and alert resolution.
 */
export async function acknowledgeHandover(
  hospitalId: string,
  handoverId: string,
  userId: string,
  input?: AcknowledgeHandoverInput,
) {
  const handover = await prisma.handover.findFirst({
    where: { id: handoverId, hospitalId },
  });

  if (!handover) throw new Error('HANDOVER_NOT_FOUND');
  if (handover.status === 'acknowledged') throw new Error('HANDOVER_ALREADY_ACKNOWLEDGED');

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const updated = await tx.handover.update({
      where: { id: handoverId },
      data: {
        status: 'acknowledged',
        acknowledgedBy: userId,
        acknowledgedAt: now,
      },
      include: {
        fromUser: { select: { id: true, name: true } },
        acknowledgedUser: { select: { id: true, name: true } },
      },
    });

    // Close any associated alerts
    await tx.alert.updateMany({
      where: {
        hospitalId,
        sourceType: 'handover',
        sourceId: handoverId,
        status: 'open',
      },
      data: {
        status: 'acknowledged',
        acknowledgedBy: userId,
        acknowledgedAt: now,
        actionNote: input?.note ?? 'Shift handover acknowledged',
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'handover.acknowledged',
      module: 'clinical_handover',
      entityId: handoverId,
      newValues: { acknowledgedAt: now, note: input?.note },
    });

    return updated;
  });
}

/**
 * Lists incoming handovers waiting for doctor/staff review and acknowledgement.
 */
export async function listIncomingHandovers(
  hospitalId: string,
  userId: string,
  wardIds?: string[],
) {
  const conditions: any[] = [{ toUserId: userId }, { toUserId: null }];

  if (wardIds && wardIds.length > 0) {
    conditions.push({ wardIds: { hasSome: wardIds } });
  }

  return prisma.handover.findMany({
    where: {
      hospitalId,
      status: { in: ['pending', 'escalated'] },
      OR: conditions,
    },
    orderBy: [{ status: 'desc' }, { createdAt: 'desc' }],
    include: {
      fromUser: { select: { id: true, name: true, role: true } },
      toUser: { select: { id: true, name: true, role: true } },
      encounter: { select: { id: true, encounterNo: true, encounterType: true } },
    },
  });
}

/**
 * Automatically escalates overdue unacknowledged handovers past the 30-minute threshold.
 */
export async function escalateOverdueHandovers(hospitalId: string) {
  const now = new Date();

  const overdueHandovers = await prisma.handover.findMany({
    where: {
      hospitalId,
      status: 'pending',
      ackDueAt: { lt: now },
    },
    include: {
      fromUser: { select: { id: true, name: true } },
    },
  });

  const escalated = [];

  for (const ho of overdueHandovers) {
    await prisma.$transaction(async (tx) => {
      await tx.handover.update({
        where: { id: ho.id },
        data: { status: 'escalated' },
      });

      // Raise Level 3 Escalation Alert for MOD / Nursing Superintendent
      await tx.alert.create({
        data: {
          hospitalId,
          alertType: 'handover_escalated',
          level: 3,
          message: `OVERDUE HANDOVER ESCALATION: Shift handover from Dr. ${ho.fromUser.name} unacknowledged after statutory deadline. Immediate administrative intervention required.`,
          sourceType: 'handover',
          sourceId: ho.id,
          status: 'open',
        },
      });
    });

    escalated.push(ho.id);
  }

  return { escalatedCount: escalated.length, escalatedIds: escalated };
}
