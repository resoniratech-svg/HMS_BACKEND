import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { FACTORY_HOSPITAL_DEFAULTS } from '../../../../config/hospitalDefaults';
import { writeModLog } from '../../core/mod-log.service';
import { ListApprovalsQuery, DecideApprovalInput, ForwardApprovalInput } from './approvals.schemas';

export const MOD_DECIDABLE_TYPES = [
  'discount',
  'refund',
  'credit_discharge',
  'write_off',
  'emergency_purchase',
  'bed_release',
  'roster_override',
  'cash_difference',
] as const;

export async function getModApprovalLimits(hospitalId: string) {
  const setting = await prisma.hospitalSetting.findFirst({
    where: { hospitalId, section: 'mod' },
  });

  const defaultLimits = (FACTORY_HOSPITAL_DEFAULTS as any).mod?.limits || {
    discount: 5000,
    refund: 10000,
    credit_discharge: 50000,
    write_off: 15000,
    emergency_purchase: 25000,
    roster_override: 0,
    cash_difference: 2000,
    bed_release: 0,
  };

  const val = (setting?.value as any) || {};
  return { ...defaultLimits, ...(val.limits || {}) };
}

export async function listApprovals(
  hospitalId: string,
  query: ListApprovalsQuery,
  branchId?: string | null,
  currentUserId?: string,
) {
  const limits = await getModApprovalLimits(hospitalId);

  const where: any = {
    hospitalId,
  };

  if (branchId) {
    where.OR = [{ branchId }, { branchId: null }];
  }

  if (query.status && query.status !== 'all') {
    where.status = query.status;
  }

  if (query.approvalType) {
    where.approvalType = query.approvalType;
  }

  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const [total, items] = await Promise.all([
    prisma.approval.count({ where }),
    prisma.approval.findMany({
      where,
      skip,
      take: limit,
      orderBy: { requestedAt: 'desc' },
      include: {
        requester: { select: { id: true, name: true, role: true, email: true } },
        decider: { select: { id: true, name: true, role: true } },
        forwarder: { select: { id: true, name: true, role: true } },
        branch: { select: { id: true, name: true, code: true } },
      },
    }),
  ]);

  const enriched = items.map((app: any) => {
    const type = app.approvalType;
    const isModDecidableType = MOD_DECIDABLE_TYPES.includes(type as any);
    const limitForType = (limits as Record<string, any>)[type];
    const amountNum = app.amount ? Number(app.amount) : 0;

    let withinLimit = false;
    if (isModDecidableType) {
      if (typeof limitForType === 'number') {
        withinLimit = limitForType === 0 ? true : amountNum <= limitForType;
      } else if (typeof limitForType === 'boolean') {
        withinLimit = limitForType;
      } else {
        withinLimit = true;
      }
    }

    const isSelf = currentUserId ? app.requestedBy === currentUserId : false;
    const canDecide = isModDecidableType && withinLimit && !isSelf && app.status === 'pending';
    const canForward = app.status === 'pending';

    return {
      ...app,
      amount: app.amount ? Number(app.amount) : null,
      is_mod_decidable_type: isModDecidableType,
      mod_limit: limitForType ?? null,
      within_mod_limit: withinLimit,
      can_decide: canDecide,
      can_forward: canForward,
    };
  });

  return {
    items: enriched,
    total,
    page,
    limit,
    total_pages: Math.ceil(total / limit),
    mod_limits: limits,
  };
}

export async function getApprovalById(
  hospitalId: string,
  approvalId: string,
  currentUserId?: string,
) {
  const approval = await prisma.approval.findFirstOrThrow({
    where: { id: approvalId, hospitalId },
    include: {
      requester: { select: { id: true, name: true, role: true, email: true } },
      decider: { select: { id: true, name: true, role: true } },
      forwarder: { select: { id: true, name: true, role: true } },
      branch: { select: { id: true, name: true, code: true } },
    },
  });

  const limits = await getModApprovalLimits(hospitalId);
  const type = approval.approvalType;
  const isModDecidableType = MOD_DECIDABLE_TYPES.includes(type as any);
  const limitForType = (limits as Record<string, any>)[type];
  const amountNum = approval.amount ? Number(approval.amount) : 0;

  let withinLimit = false;
  if (isModDecidableType) {
    if (typeof limitForType === 'number') {
      withinLimit = limitForType === 0 ? true : amountNum <= limitForType;
    } else if (typeof limitForType === 'boolean') {
      withinLimit = limitForType;
    } else {
      withinLimit = true;
    }
  }

  const isSelf = currentUserId ? approval.requestedBy === currentUserId : false;

  return {
    ...approval,
    amount: approval.amount ? Number(approval.amount) : null,
    is_mod_decidable_type: isModDecidableType,
    mod_limit: limitForType ?? null,
    within_mod_limit: withinLimit,
    can_decide: isModDecidableType && withinLimit && !isSelf && approval.status === 'pending',
    can_forward: approval.status === 'pending',
  };
}

export async function decideModApproval(
  hospitalId: string,
  approvalId: string,
  input: DecideApprovalInput,
  actor: { userId: string; modShiftId?: string | null; role?: string },
) {
  return await prisma.$transaction(async (tx: any) => {
    const approval = await tx.approval.findFirstOrThrow({
      where: { id: approvalId, hospitalId },
    });

    if (approval.status !== 'pending') {
      throw Object.assign(
        new Error(`Approval "${approval.approvalNo}" is already ${approval.status}`),
        { status: 409, code: 'ALREADY_DECIDED' },
      );
    }

    // Rule: decided_by <> requested_by (separation of duties)
    if (approval.requestedBy === actor.userId) {
      throw Object.assign(
        new Error('Separation of duties: You cannot approve or decide your own request'),
        { status: 400, code: 'CANNOT_SELF_APPROVE' },
      );
    }

    const decisionNormalized = input.decision === 'approved' ? 'approved' : 'rejected';

    if (decisionNormalized === 'approved') {
      // Must be a MOD decidable type
      if (!MOD_DECIDABLE_TYPES.includes(approval.approvalType as any)) {
        throw Object.assign(
          new Error(`Approval type "${approval.approvalType}" is not delegable to Manager on Duty. Please forward to Hospital Admin.`),
          { status: 403, code: 'APPROVAL_TYPE_NOT_MOD_DECIDABLE' },
        );
      }

      // Check delegated limit
      const limits = await getModApprovalLimits(hospitalId);
      const limitForType = (limits as Record<string, any>)[approval.approvalType];
      const amountNum = approval.amount ? Number(approval.amount) : 0;

      if (typeof limitForType === 'number' && limitForType > 0 && amountNum > limitForType) {
        throw Object.assign(
          new Error(
            `Approval amount ${amountNum} exceeds the Manager on Duty limit of ${limitForType} for ${approval.approvalType}. Must be forwarded to Hospital Admin.`,
          ),
          { status: 403, code: 'APPROVAL_AMOUNT_EXCEEDS_MOD_LIMIT' },
        );
      }
    }

    const updated = await tx.approval.update({
      where: { id: approvalId },
      data: {
        status: decisionNormalized,
        decidedBy: actor.userId,
        decidedRole: 'manager_on_duty',
        decidedAt: new Date(),
        decisionComment: input.comment,
        decidedOutOfHours: true,
      },
      include: {
        requester: { select: { id: true, name: true, role: true } },
        decider: { select: { id: true, name: true, role: true } },
      },
    });

    // Write to MOD log
    await writeModLog(
      {
        hospitalId,
        branchId: approval.branchId,
        modShiftId: actor.modShiftId ?? null,
        entryType: 'approval',
        linkedType: 'approval',
        linkedId: approval.id,
        title: `MOD ${decisionNormalized} approval #${approval.approvalNo}`,
        description: `MOD ${decisionNormalized} approval #${approval.approvalNo} (${approval.approvalType}). Reason: ${approval.reason}`,
        outcome: decisionNormalized,
        details: {
          approvalNo: approval.approvalNo,
          approvalType: approval.approvalType,
          amount: approval.amount ? Number(approval.amount) : null,
          decision: decisionNormalized,
          comment: input.comment,
        },
        createdBy: actor.userId,
      },
      tx,
    );

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: `hospital.mod.approval_${decisionNormalized}`,
      module: 'mod',
      entityId: approval.id,
      oldValues: { status: 'pending' },
      newValues: { status: decisionNormalized, comment: input.comment },
    });

    return updated;
  });
}

export async function forwardModApproval(
  hospitalId: string,
  approvalId: string,
  input: ForwardApprovalInput,
  actor: { userId: string; modShiftId?: string | null; role?: string },
) {
  return await prisma.$transaction(async (tx: any) => {
    const approval = await tx.approval.findFirstOrThrow({
      where: { id: approvalId, hospitalId },
    });

    if (approval.status !== 'pending') {
      throw Object.assign(
        new Error(`Cannot forward approval "${approval.approvalNo}" with status "${approval.status}"`),
        { status: 409, code: 'INVALID_STATUS' },
      );
    }

    const updated = await tx.approval.update({
      where: { id: approvalId },
      data: {
        status: 'forwarded',
        forwardedById: actor.userId,
        forwardedAt: new Date(),
        forwardReason: input.reason,
      },
      include: {
        requester: { select: { id: true, name: true, role: true } },
        forwarder: { select: { id: true, name: true, role: true } },
      },
    });

    // Write to MOD log
    await writeModLog(
      {
        hospitalId,
        branchId: approval.branchId,
        modShiftId: actor.modShiftId ?? null,
        entryType: 'approval',
        linkedType: 'approval',
        linkedId: approval.id,
        title: `MOD forwarded approval #${approval.approvalNo}`,
        description: `MOD forwarded approval #${approval.approvalNo} (${approval.approvalType}) to Hospital Admin. Forward reason: ${input.reason}`,
        outcome: 'forwarded',
        details: {
          approvalNo: approval.approvalNo,
          approvalType: approval.approvalType,
          amount: approval.amount ? Number(approval.amount) : null,
          reason: input.reason,
          targetRole: input.targetRole || 'hospital_admin',
        },
        createdBy: actor.userId,
      },
      tx,
    );

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: 'hospital.mod.approval_forwarded',
      module: 'mod',
      entityId: approval.id,
      oldValues: { status: 'pending' },
      newValues: { status: 'forwarded', reason: input.reason },
    });

    return updated;
  });
}
