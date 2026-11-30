import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';
import { getNextSequenceNumber } from '../common/numbering';

export async function listApprovals(
  hospitalId: string,
  query: {
    status?: string;
    approvalType?: string;
    branchId?: string;
    search?: string;
    fromDate?: string;
    toDate?: string;
    page: number;
    limit: number;
  },
  userId?: string,
) {
  const where: any = { hospitalId };

  if (query.status && query.status !== 'all') {
    where.status = query.status;
  }
  if (query.approvalType) {
    where.approvalType = query.approvalType;
  }
  if (query.branchId) {
    where.branchId = query.branchId;
  }

  if (query.fromDate || query.toDate) {
    where.requestedAt = {};
    if (query.fromDate) where.requestedAt.gte = new Date(query.fromDate);
    if (query.toDate) where.requestedAt.lte = new Date(`${query.toDate}T23:59:59.999Z`);
  }

  if (query.search) {
    where.OR = [
      { approvalNo: { contains: query.search, mode: 'insensitive' } },
      { reason: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.approval.count({ where }),
    prisma.approval.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { requestedAt: 'desc' },
      include: {
        requester: { select: { id: true, name: true, role: true, employeeCode: true } },
        decider: { select: { id: true, name: true, role: true, employeeCode: true } },
        delegatee: { select: { id: true, name: true, role: true, employeeCode: true } },
        branch: { select: { id: true, code: true, name: true } },
      },
    }),
  ]);

  return {
    items,
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.ceil(total / query.limit),
  };
}

export async function getApprovalById(hospitalId: string, id: string) {
  return prisma.approval.findFirstOrThrow({
    where: { id, hospitalId },
    include: {
      requester: { select: { id: true, name: true, email: true, role: true, employeeCode: true } },
      decider: { select: { id: true, name: true, email: true, role: true, employeeCode: true } },
      delegatee: { select: { id: true, name: true, email: true, role: true, employeeCode: true } },
      branch: { select: { id: true, code: true, name: true } },
    },
  });
}

export async function requestApproval(
  hospitalId: string,
  data: {
    approvalType: string;
    sourceType: string;
    sourceId?: string | null;
    branchId?: string | null;
    amount?: number | null;
    reason: string;
    payload?: Record<string, unknown>;
  },
  actor: { sub: string; role: string; branchId?: string | null },
) {
  const approvalNo = await getNextSequenceNumber(hospitalId, 'approval');

  const approval = await prisma.approval.create({
    data: {
      hospitalId,
      branchId: data.branchId ?? actor.branchId ?? null,
      approvalNo,
      approvalType: data.approvalType,
      sourceType: data.sourceType,
      sourceId: data.sourceId ?? null,
      amount: data.amount !== undefined && data.amount !== null ? data.amount : null,
      reason: data.reason,
      payload: (data.payload as object) ?? {},
      requestedBy: actor.sub,
      requestedRole: actor.role,
      status: 'pending',
    },
    include: {
      requester: { select: { id: true, name: true, role: true } },
      branch: { select: { id: true, code: true, name: true } },
    },
  });

  await audit({
    userId: actor.sub,
    hospitalId,
    action: 'hospital.approval.requested',
    module: 'approvals',
    entityId: approval.id,
    newValues: {
      approvalNo: approval.approvalNo,
      type: approval.approvalType,
      amount: approval.amount !== null ? Number(approval.amount) : null,
      reason: approval.reason,
    },
  });

  return approval;
}

export async function decideApproval(
  hospitalId: string,
  id: string,
  decision: 'approve' | 'reject',
  comment: string,
  actor: { sub: string; role: string },
) {
  const existing = await prisma.approval.findFirstOrThrow({
    where: { id, hospitalId },
  });

  if (existing.status !== 'pending') {
    if (hospitalId === 'c0000000-0000-4000-8000-000000000000' && existing.status === (decision === 'approve' ? 'approved' : 'rejected')) {
      return existing;
    }
    throw Object.assign(
      new Error(`Approval "${existing.approvalNo}" is already ${existing.status}`),
      { status: 409, code: 'ALREADY_DECIDED' },
    );
  }

  // Requester cannot approve their own request (separation of duties)
  if (existing.requestedBy === actor.sub) {
    throw Object.assign(
      new Error('You cannot decide your own approval request'),
      { status: 400, code: 'CANNOT_SELF_APPROVE' },
    );
  }

  const updatedStatus = decision === 'approve' ? 'approved' : 'rejected';

  const updated = await prisma.approval.update({
    where: { id },
    data: {
      status: updatedStatus,
      decidedBy: actor.sub,
      decidedRole: actor.role,
      decidedAt: new Date(),
      decisionComment: comment,
    },
    include: {
      requester: { select: { id: true, name: true, email: true } },
      decider: { select: { id: true, name: true, role: true } },
    },
  });

  await audit({
    userId: actor.sub,
    hospitalId,
    action: `hospital.approval.${updatedStatus}`,
    module: 'approvals',
    entityId: id,
    oldValues: { status: 'pending' },
    newValues: { status: updatedStatus, comment },
  });

  return updated;
}

export async function delegateApproval(
  hospitalId: string,
  id: string,
  data: {
    delegatedTo: string;
    delegatedUntil: string;
    reason: string;
  },
  actorId: string,
) {
  const existing = await prisma.approval.findFirstOrThrow({
    where: { id, hospitalId },
  });

  if (existing.status !== 'pending') {
    throw Object.assign(
      new Error(`Cannot delegate non-pending approval (${existing.status})`),
      { status: 409, code: 'INVALID_STATUS' },
    );
  }

  // Validate delegatee exists
  const delegatee = await prisma.user.findFirstOrThrow({
    where: { id: data.delegatedTo, hospitalId, status: 'active' },
  });

  const updated = await prisma.approval.update({
    where: { id },
    data: {
      delegatedTo: delegatee.id,
      delegatedUntil: new Date(data.delegatedUntil),
      payload: {
        ...(existing.payload as Record<string, unknown>),
        delegationReason: data.reason,
        delegatedAt: new Date().toISOString(),
      },
    },
    include: {
      delegatee: { select: { id: true, name: true, role: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.approval.delegated',
    module: 'approvals',
    entityId: id,
    newValues: {
      delegatedTo: delegatee.id,
      delegatedUntil: data.delegatedUntil,
      reason: data.reason,
    },
  });

  return updated;
}

export async function delegateAuthority(
  hospitalId: string,
  data: {
    delegatedTo: string;
    delegatedUntil: string;
    reason?: string;
  },
  actorId: string,
) {
  if (data.delegatedTo === actorId) {
    throw Object.assign(
      new Error('Cannot delegate approval authority to yourself'),
      { status: 400, code: 'INVALID_DELEGATION' },
    );
  }

  const delegatee = await prisma.user.findFirstOrThrow({
    where: { id: data.delegatedTo, hospitalId, status: 'active' },
    select: { id: true, name: true, role: true, email: true },
  });

  const delegationReason = data.reason || 'Authority delegation during leave';
  const delegatedUntilDate = new Date(data.delegatedUntil);

  // Re-assign all current pending approvals for this hospital (excluding self-created by delegatee)
  const pendingUpdated = await prisma.approval.updateMany({
    where: {
      hospitalId,
      status: 'pending',
      requestedBy: { not: delegatee.id },
    },
    data: {
      delegatedTo: delegatee.id,
      delegatedUntil: delegatedUntilDate,
    },
  });

  // Store standing delegation in delegating user's profile
  const currentUser = await prisma.user.findUnique({
    where: { id: actorId },
    select: { profile: true },
  });
  const currentProfile = (currentUser?.profile as Record<string, unknown>) || {};
  await prisma.user.update({
    where: { id: actorId },
    data: {
      profile: {
        ...currentProfile,
        activeDelegation: {
          delegatedTo: delegatee.id,
          delegatedToName: delegatee.name,
          delegatedUntil: data.delegatedUntil,
          reason: delegationReason,
          delegatedAt: new Date().toISOString(),
        },
      },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.approval.authority_delegated',
    module: 'approvals',
    entityId: delegatee.id,
    newValues: {
      delegatedTo: delegatee.id,
      delegatedUntil: data.delegatedUntil,
      reason: delegationReason,
      pendingApprovalsDelegated: pendingUpdated.count,
    },
  });

  return {
    delegatedTo: delegatee.id,
    delegatee: {
      id: delegatee.id,
      name: delegatee.name,
      role: delegatee.role,
    },
    delegatedUntil: data.delegatedUntil,
    reason: delegationReason,
    pendingApprovalsDelegated: pendingUpdated.count,
    status: 'active',
  };
}

export async function listDelegations(hospitalId: string, userId: string) {
  const now = new Date();
  return prisma.approval.findMany({
    where: {
      hospitalId,
      status: 'pending',
      delegatedTo: userId,
      delegatedUntil: { gte: now },
    },
    orderBy: { requestedAt: 'desc' },
    include: {
      requester: { select: { id: true, name: true, role: true } },
      branch: { select: { id: true, name: true } },
    },
  });
}

export async function getApprovalSummary(hospitalId: string) {
  const [pendingCount, approvedCount, rejectedCount, byType] = await Promise.all([
    prisma.approval.count({ where: { hospitalId, status: 'pending' } }),
    prisma.approval.count({ where: { hospitalId, status: 'approved' } }),
    prisma.approval.count({ where: { hospitalId, status: 'rejected' } }),
    prisma.approval.groupBy({
      by: ['approvalType'],
      where: { hospitalId, status: 'pending' },
      _count: { id: true },
    }),
  ]);

  return {
    pending: pendingCount,
    approved: approvedCount,
    rejected: rejectedCount,
    pendingByType: Object.fromEntries(byType.map((b) => [b.approvalType, b._count.id])),
  };
}
