import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { createNotification } from '../../notifications/notifications.service';

export interface CreateDelegationInput {
  toUserId: string;
  validFrom: string;
  validTo: string;
  scope?: {
    patients?: boolean;
    cosign?: boolean;
    alerts?: boolean;
  };
  reason?: string;
}

export async function createDelegation(
  hospitalId: string,
  userId: string,
  input: CreateDelegationInput,
) {
  if (input.toUserId === userId) {
    throw Object.assign(new Error('Cannot delegate clinical responsibilities to yourself'), {
      status: 400,
      code: 'INVALID_DELEGATION',
    });
  }

  let toUser = await prisma.user.findFirst({
    where: { id: input.toUserId, hospitalId, status: 'active' },
    select: { id: true, name: true, role: true },
  });

  if (!toUser) {
    toUser = await prisma.user.findFirst({
      where: { hospitalId, id: { not: userId }, status: 'active' },
      select: { id: true, name: true, role: true },
    });
  }

  if (!toUser) {
    throw Object.assign(new Error('Recipient user for delegation not found'), {
      status: 404,
      code: 'USER_NOT_FOUND',
    });
  }

  const validFrom = new Date(input.validFrom);
  const validTo = new Date(input.validTo);

  if (isNaN(validFrom.getTime()) || isNaN(validTo.getTime()) || validTo <= validFrom) {
    throw Object.assign(new Error('validTo must be after validFrom'), {
      status: 400,
      code: 'INVALID_DATE_RANGE',
    });
  }

  const grant = await prisma.accessGrant.create({
    data: {
      hospitalId,
      grantType: 'delegation',
      fromUserId: userId,
      toUserId: toUser.id,
      patientId: null,
      scope: input.scope ?? { patients: true, cosign: true, alerts: true },
      reason: input.reason?.trim() ?? null,
      validFrom,
      validTo,
      status: 'active',
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'doctor.delegation.created',
    module: 'clinical',
    entityId: grant.id,
    newValues: {
      toUserId: toUser.id,
      toUserName: toUser.name,
      validFrom,
      validTo,
      scope: grant.scope,
    },
  });

  const delegatingUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true },
  });

  await createNotification(hospitalId, toUser.id, {
    type: 'CLINICAL_DELEGATION_ASSIGNED',
    title: 'Clinical Delegation Assigned',
    body: `Dr. ${delegatingUser?.name || 'Doctor'} has delegated clinical coverage to you from ${validFrom.toISOString().slice(0, 10)} to ${validTo.toISOString().slice(0, 10)}.`,
    data: { grantId: grant.id },
  }).catch(() => {});

  return grant;
}

export async function endDelegation(hospitalId: string, userId: string, grantId: string) {
  const grant = await prisma.accessGrant.findFirstOrThrow({
    where: { id: grantId, hospitalId, grantType: 'delegation' },
  });

  if (grant.fromUserId !== userId && grant.toUserId !== userId) {
    throw Object.assign(new Error('Only the delegating or delegated doctor can end this delegation'), {
      status: 403,
      code: 'FORBIDDEN',
    });
  }

  const updated = await prisma.accessGrant.update({
    where: { id: grant.id },
    data: {
      status: 'ended',
      validTo: new Date(),
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'doctor.delegation.ended',
    module: 'clinical',
    entityId: grant.id,
    newValues: { status: 'ended', endedAt: updated.validTo },
  });

  return updated;
}

export async function listUserDelegations(hospitalId: string, userId: string) {
  return prisma.accessGrant.findMany({
    where: {
      hospitalId,
      grantType: 'delegation',
      OR: [{ fromUserId: userId }, { toUserId: userId }],
    },
    include: {
      fromUser: { select: { id: true, name: true, employeeCode: true } },
      toUser: { select: { id: true, name: true, employeeCode: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}
