import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';
import { DecimalHelper } from '../common/decimalHelper';
import { getNextSequenceNumber } from '../../common/numbering';
import {
  CreateHandoverInput,
  AcknowledgeHandoverInput,
  ListHandoversQueryInput,
} from './handover.schemas';

export class HandoverService {
  /**
   * Records a cashier shift handover with physical denomination counts
   */
  static async createHandover(hospitalId: string, input: CreateHandoverInput, actorId: string) {
    const difference = DecimalHelper.sub(input.countedAmount, input.expectedAmount).toNumber();

    if (Math.abs(difference) > 0 && !input.differenceReason) {
      throw Object.assign(
        new Error('A difference reason is mandatory whenever counted cash differs from expected amount.'),
        {
          statusCode: 400,
          code: 'DIFFERENCE_REASON_REQUIRED',
        }
      );
    }

    let approvalId: string | null = null;
    // If difference exceeds standard tolerance (e.g. ₹100), log approval request for cashier shortage/excess
    if (Math.abs(difference) > 100) {
      const approvalNo = await getNextSequenceNumber(hospitalId, 'approval');
      const approval = await prisma.approval.create({
        data: {
          hospitalId,
          approvalNo,
          approvalType: 'cash_difference',
          sourceType: 'shift_handover',
          amount: new Prisma.Decimal(Math.abs(difference)),
          reason: `Shift Cash Difference of ₹${difference}: ${input.differenceReason}`,
          payload: {
            difference,
            countedAmount: input.countedAmount,
            expectedAmount: input.expectedAmount,
            shiftName: input.shiftName,
            shiftDate: input.shiftDate,
            denominations: input.denominations,
          },
          requestedBy: actorId,
          requestedRole: 'cashier',
          status: 'pending',
        },
      });
      approvalId = approval.id;
    }

    const handover = await prisma.handover.create({
      data: {
        hospitalId,
        scope: 'accounts',
        fromUserId: actorId,
        toUserId: input.toUserId || null,
        shiftDate: new Date(input.shiftDate),
        shiftName: input.shiftName,
        content: {
          expectedAmount: input.expectedAmount,
          countedAmount: input.countedAmount,
          difference,
          differenceReason: input.differenceReason || null,
          denominations: input.denominations,
          notes: input.notes || null,
          cashLedgerId: input.cashLedgerId || null,
          approvalId,
        },
        status: 'pending',
      },
      include: {
        fromUser: { select: { id: true, name: true, email: true } },
        toUser: { select: { id: true, name: true, email: true } },
      },
    });

    return handover;
  }

  /**
   * Incoming cashier acknowledges and accepts the handover
   */
  static async acknowledgeHandover(
    hospitalId: string,
    handoverId: string,
    actorId: string,
    input: AcknowledgeHandoverInput
  ) {
    const handover = await prisma.handover.findFirst({
      where: { id: handoverId, hospitalId, scope: 'accounts' },
    });

    if (!handover) {
      throw Object.assign(new Error('Shift handover not found'), {
        statusCode: 404,
        code: 'NOT_FOUND',
      });
    }

    if (handover.status === 'acknowledged') {
      throw Object.assign(new Error('This shift handover is already acknowledged.'), {
        statusCode: 400,
        code: 'ALREADY_ACKNOWLEDGED',
      });
    }

    const updatedContent = {
      ...((handover.content as any) || {}),
      acknowledgementNotes: input.notes || null,
      acceptedAt: new Date().toISOString(),
    };

    const updated = await prisma.handover.update({
      where: { id: handoverId },
      data: {
        status: 'acknowledged',
        acknowledgedBy: actorId,
        acknowledgedAt: new Date(),
        content: updatedContent,
      },
      include: {
        fromUser: { select: { id: true, name: true, email: true } },
        toUser: { select: { id: true, name: true, email: true } },
        acknowledgedUser: { select: { id: true, name: true, email: true } },
      },
    });

    return updated;
  }

  /**
   * Lists handovers with filters and pagination
   */
  static async listHandovers(hospitalId: string, query: ListHandoversQueryInput) {
    const where: Prisma.HandoverWhereInput = {
      hospitalId,
      scope: 'accounts',
    };

    if (query.status) where.status = query.status;
    if (query.fromDate || query.toDate) {
      where.shiftDate = {};
      if (query.fromDate) where.shiftDate.gte = new Date(query.fromDate);
      if (query.toDate) where.shiftDate.lte = new Date(query.toDate);
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      prisma.handover.findMany({
        where,
        include: {
          fromUser: { select: { id: true, name: true, email: true } },
          toUser: { select: { id: true, name: true, email: true } },
          acknowledgedUser: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.handover.count({ where }),
    ]);

    return {
      items,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Retrieves single handover by id
   */
  static async getHandover(hospitalId: string, handoverId: string) {
    const handover = await prisma.handover.findFirst({
      where: { id: handoverId, hospitalId, scope: 'accounts' },
      include: {
        fromUser: { select: { id: true, name: true, email: true } },
        toUser: { select: { id: true, name: true, email: true } },
        acknowledgedUser: { select: { id: true, name: true, email: true } },
      },
    });

    if (!handover) {
      throw Object.assign(new Error('Shift handover not found'), {
        statusCode: 404,
        code: 'NOT_FOUND',
      });
    }

    return handover;
  }
}
