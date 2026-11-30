import { prisma } from '../../../../db/prisma';
import { CreateHandoverInput, AcknowledgeHandoverInput } from './handover.schemas';

interface RequestActor {
  sub: string;
  hospitalId: string;
  name?: string;
}

export class PharmacyHandoverService {
  static async createHandover(actor: RequestActor, input: CreateHandoverInput) {
    const store = await prisma.location.findFirst({
      where: {
        id: input.storeId,
        hospitalId: actor.hospitalId,
      },
      select: { id: true, name: true },
    });

    if (!store) {
      throw new Error('Pharmacy store not found');
    }

    const toUser = await prisma.user.findFirst({
      where: {
        id: input.toUserId,
        hospitalId: actor.hospitalId,
      },
      select: { id: true, name: true },
    });

    if (!toUser) {
      throw new Error('Target pharmacist user not found');
    }

    const shiftDateStr = input.shiftDate || new Date().toISOString().slice(0, 10);

    const handover = await prisma.handover.create({
      data: {
        hospitalId: actor.hospitalId,
        scope: 'pharmacy_shift',
        fromUserId: actor.sub,
        toUserId: input.toUserId,
        wardIds: [input.storeId],
        shiftDate: new Date(shiftDateStr),
        shiftName: input.shiftName,
        content: {
          storeName: store.name,
          cashDrawer: input.cashDrawer || null,
          controlledDrugs: input.controlledDrugs || [],
          pendingPrescriptionsCount: input.pendingPrescriptionsCount,
          notes: input.notes || null,
        },
        status: 'pending',
      },
      include: {
        fromUser: { select: { id: true, name: true } },
        toUser: { select: { id: true, name: true } },
      },
    });

    // Notify receiving pharmacist
    try {
      await prisma.alert.create({
        data: {
          hospitalId: actor.hospitalId,
          toUserId: input.toUserId,
          level: 2,
          message: `Pharmacy shift handover from ${actor.name || 'colleague'} for store ${store.name}`,
          alertType: 'pharmacy_handover',
          status: 'open',
        },
      });
    } catch {
      // Alert creation non-fatal
    }

    return handover;
  }

  static async acknowledgeHandover(actor: RequestActor, input: AcknowledgeHandoverInput) {
    const handover = await prisma.handover.findFirst({
      where: {
        id: input.handoverId,
        hospitalId: actor.hospitalId,
        scope: 'pharmacy_shift',
      },
    });

    if (!handover) {
      throw new Error('Pharmacy handover record not found');
    }

    if (handover.status !== 'pending') {
      throw new Error('This handover has already been acknowledged');
    }

    const currentContent = typeof handover.content === 'object' && handover.content ? handover.content : {};
    const updatedContent = {
      ...currentContent,
      acknowledgment: {
        acknowledgedBy: actor.sub,
        acknowledgedByName: actor.name,
        acceptedNotes: input.acceptedNotes || null,
        discrepanciesFlagged: input.discrepanciesFlagged || null,
        at: new Date().toISOString(),
      },
    };

    const updated = await prisma.handover.update({
      where: { id: handover.id },
      data: {
        status: 'acknowledged',
        acknowledgedBy: actor.sub,
        acknowledgedAt: new Date(),
        content: updatedContent,
      },
      include: {
        fromUser: { select: { id: true, name: true } },
        toUser: { select: { id: true, name: true } },
        acknowledgedUser: { select: { id: true, name: true } },
      },
    });

    return updated;
  }

  static async listHandovers(actor: RequestActor, query: { storeId?: string; status?: string; shiftDate?: string }) {
    const where: any = {
      hospitalId: actor.hospitalId,
      scope: 'pharmacy_shift',
    };

    if (query.storeId) {
      where.wardIds = { has: query.storeId };
    }

    if (query.status) {
      where.status = query.status;
    }

    if (query.shiftDate) {
      where.shiftDate = new Date(query.shiftDate);
    }

    return prisma.handover.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        fromUser: { select: { id: true, name: true } },
        toUser: { select: { id: true, name: true } },
        acknowledgedUser: { select: { id: true, name: true } },
      },
    });
  }

  static async getHandover(actor: RequestActor, id: string) {
    const handover = await prisma.handover.findFirst({
      where: {
        id,
        hospitalId: actor.hospitalId,
        scope: 'pharmacy_shift',
      },
      include: {
        fromUser: { select: { id: true, name: true } },
        toUser: { select: { id: true, name: true } },
        acknowledgedUser: { select: { id: true, name: true } },
      },
    });

    if (!handover) {
      throw new Error('Pharmacy handover record not found');
    }

    return handover;
  }
}
