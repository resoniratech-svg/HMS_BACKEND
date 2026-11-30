import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';
import { getNextSequenceNumber } from '../common/numbering';

export async function listTasks(
  hospitalId: string,
  query: {
    type?: string;
    status?: string;
    priority?: string;
    locationId?: string;
    assignedUserId?: string;
    search?: string;
    page?: number;
    limit?: number;
  },
  branchId?: string,
) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const skip = (page - 1) * limit;

  const where: any = { hospitalId };

  if (branchId) {
    where.branchId = branchId;
  }

  if (query.type && query.type !== 'all') {
    where.taskType = query.type;
  }

  if (query.status && query.status !== 'all') {
    where.status = query.status;
  }

  if (query.priority && query.priority !== 'all') {
    where.priority = query.priority;
  }

  if (query.locationId) {
    where.locationId = query.locationId;
  }

  if (query.assignedUserId) {
    where.assignedUserId = query.assignedUserId;
  }

  if (query.search) {
    const s = query.search.trim();
    where.OR = [
      { title: { contains: s, mode: 'insensitive' } },
      { taskNo: { contains: s, mode: 'insensitive' } },
      { comment: { contains: s, mode: 'insensitive' } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.task.count({ where }),
    prisma.task.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        assignedUser: { select: { id: true, name: true, role: true, email: true } },
        verifier: { select: { id: true, name: true, role: true } },
        location: { select: { id: true, name: true, code: true, locationType: true } },
        branch: { select: { id: true, name: true, code: true } },
      },
    }),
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

export async function createTask(
  hospitalId: string,
  data: {
    taskType?: 'housekeeping' | 'mrd_deficiency' | 'inspection_action' | 'other';
    title: string;
    locationId?: string | null;
    branchId?: string | null;
    sourceType?: string | null;
    sourceId?: string | null;
    details?: Record<string, unknown>;
    priority?: 'low' | 'normal' | 'high' | 'urgent';
    assignedUserId?: string | null;
    assignedRoleCode?: string | null;
    dueAt?: string | null;
    comment?: string | null;
  },
  actorId: string,
  scopedBranchId?: string,
) {
  const branchId = scopedBranchId ?? data.branchId ?? null;
  const taskNo = await getNextSequenceNumber(hospitalId, 'task');

  const task = await prisma.task.create({
    data: {
      hospitalId,
      branchId,
      taskNo,
      taskType: data.taskType ?? 'housekeeping',
      sourceType: data.sourceType ?? null,
      sourceId: data.sourceId ?? null,
      locationId: data.locationId ?? null,
      title: data.title,
      details: data.details ? (data.details as object) : {},
      priority: data.priority ?? 'normal',
      assignedUserId: data.assignedUserId ?? null,
      assignedRoleCode: data.assignedRoleCode ?? null,
      dueAt: data.dueAt ? new Date(data.dueAt) : null,
      status: 'pending',
      comment: data.comment ?? null,
      createdBy: actorId,
    },
    include: {
      assignedUser: { select: { id: true, name: true, role: true } },
      location: { select: { id: true, name: true, code: true, locationType: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: `hospital.task.${task.taskType}.created`,
    module: 'housekeeping',
    entityId: task.id,
    newValues: { taskNo: task.taskNo, title: task.title },
  });

  return task;
}

export async function getTask(hospitalId: string, id: string) {
  return prisma.task.findFirstOrThrow({
    where: { id, hospitalId },
    include: {
      assignedUser: { select: { id: true, name: true, role: true, email: true } },
      verifier: { select: { id: true, name: true, role: true } },
      location: { select: { id: true, name: true, code: true, locationType: true } },
      branch: { select: { id: true, name: true, code: true } },
    },
  });
}

export async function assignTask(
  hospitalId: string,
  id: string,
  data: { assignedUserId?: string | null; assignedRoleCode?: string | null },
  actorId: string,
) {
  const existing = await prisma.task.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const updated = await prisma.task.update({
    where: { id },
    data: {
      assignedUserId: data.assignedUserId !== undefined ? data.assignedUserId : undefined,
      assignedRoleCode: data.assignedRoleCode !== undefined ? data.assignedRoleCode : undefined,
    },
    include: {
      assignedUser: { select: { id: true, name: true, role: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.task.assigned',
    module: 'housekeeping',
    entityId: id,
    oldValues: { assignedUserId: existing.assignedUserId },
    newValues: { assignedUserId: updated.assignedUserId },
  });

  return updated;
}

export async function startTask(hospitalId: string, id: string, actorId: string) {
  const existing = await prisma.task.findFirstOrThrow({
    where: { id, hospitalId },
  });

  if (existing.status !== 'pending' && existing.status !== 'reopened') {
    throw Object.assign(new Error(`Cannot start task in status "${existing.status}"`), {
      status: 400,
      code: 'INVALID_STATUS',
    });
  }

  const updated = await prisma.task.update({
    where: { id },
    data: {
      status: 'in_progress',
      startedAt: new Date(),
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.task.started',
    module: 'housekeeping',
    entityId: id,
    newValues: { status: 'in_progress' },
  });

  return updated;
}

export async function completeTask(
  hospitalId: string,
  id: string,
  actorId: string,
  comment?: string,
) {
  const existing = await prisma.task.findFirstOrThrow({
    where: { id, hospitalId },
  });

  if (existing.status !== 'in_progress' && existing.status !== 'pending') {
    throw Object.assign(new Error(`Cannot complete task in status "${existing.status}"`), {
      status: 400,
      code: 'INVALID_STATUS',
    });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const task = await tx.task.update({
      where: { id },
      data: {
        status: 'done',
        completedAt: new Date(),
        comment: comment ?? existing.comment,
      },
    });

    // If task is linked to a bed, transition bed to available if verification not strictly required
    if (task.locationId) {
      const loc = await tx.location.findFirst({
        where: { id: task.locationId, hospitalId, locationType: 'bed' },
      });

      if (loc && loc.bedStatus === 'cleaning') {
        const attrs = (loc.attributes as Record<string, any>) || {};
        const tempRelease = attrs.temp_release;
        if (tempRelease && tempRelease.restore_block === true) {
          // Restore to blocked per MOD safety invariant
          await tx.location.update({
            where: { id: loc.id },
            data: {
              bedStatus: 'blocked',
              blockReason: tempRelease.original_block_reason || 'other',
              bedStatusAt: new Date(),
              attributes: {
                ...attrs,
                temp_release: {
                  ...tempRelease,
                  restore_block: false,
                  restored_at: new Date().toISOString(),
                },
              },
            },
          });
        } else {
          await tx.location.update({
            where: { id: loc.id },
            data: {
              bedStatus: 'available',
              bedStatusAt: new Date(),
            },
          });
        }
      }
    }

    return task;
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.task.done',
    module: 'housekeeping',
    entityId: id,
    newValues: { status: 'done', comment },
  });

  return updated;
}

export async function verifyTask(
  hospitalId: string,
  id: string,
  actorId: string,
  comment?: string,
) {
  const existing = await prisma.task.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const updated = await prisma.$transaction(async (tx) => {
    const task = await tx.task.update({
      where: { id },
      data: {
        status: 'verified',
        verifiedBy: actorId,
        verifiedAt: new Date(),
        comment: comment ?? existing.comment,
      },
    });

    if (task.locationId) {
      const loc = await tx.location.findFirst({
        where: { id: task.locationId, hospitalId, locationType: 'bed' },
      });

      if (loc && loc.bedStatus !== 'available') {
        const attrs = (loc.attributes as Record<string, any>) || {};
        const tempRelease = attrs.temp_release;
        if (tempRelease && tempRelease.restore_block === true) {
          await tx.location.update({
            where: { id: loc.id },
            data: {
              bedStatus: 'blocked',
              blockReason: tempRelease.original_block_reason || 'other',
              bedStatusAt: new Date(),
              attributes: {
                ...attrs,
                temp_release: {
                  ...tempRelease,
                  restore_block: false,
                  restored_at: new Date().toISOString(),
                },
              },
            },
          });
        } else {
          await tx.location.update({
            where: { id: loc.id },
            data: {
              bedStatus: 'available',
              bedStatusAt: new Date(),
            },
          });
        }
      }
    }

    return task;
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.task.verified',
    module: 'housekeeping',
    entityId: id,
    newValues: { status: 'verified', verifiedBy: actorId },
  });

  return updated;
}

export async function reopenTask(
  hospitalId: string,
  id: string,
  reason: string,
  actorId: string,
) {
  const existing = await prisma.task.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const updated = await prisma.task.update({
    where: { id },
    data: {
      status: 'reopened',
      comment: reason,
      details: {
        ...(existing.details as Record<string, unknown>),
        reopenReason: reason,
        reopenedAt: new Date().toISOString(),
      },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.task.reopened',
    module: 'housekeeping',
    entityId: id,
    newValues: { status: 'reopened', reason },
  });

  return updated;
}

export async function escalateTask(
  hospitalId: string,
  id: string,
  reason: string,
  actorId: string,
) {
  const existing = await prisma.task.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const updated = await prisma.task.update({
    where: { id },
    data: {
      priority: 'urgent',
      details: {
        ...(existing.details as Record<string, unknown>),
        escalationReason: reason,
        escalatedAt: new Date().toISOString(),
        escalatedBy: actorId,
      },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.task.escalated',
    module: 'housekeeping',
    entityId: id,
    newValues: { priority: 'urgent', reason },
  });

  return updated;
}

export async function addTaskProof(
  hospitalId: string,
  id: string,
  proofItem: { url: string; name?: string; comment?: string },
  actorId: string,
) {
  const existing = await prisma.task.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const currentProof = Array.isArray(existing.proof)
    ? (existing.proof as Array<Record<string, unknown>>)
    : [];

  const newProof = {
    ...proofItem,
    uploadedAt: new Date().toISOString(),
    uploadedBy: actorId,
  };

  const updated = await prisma.task.update({
    where: { id },
    data: {
      proof: [...currentProof, newProof] as any,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.task.proof_added',
    module: 'housekeeping',
    entityId: id,
    newValues: { proofUrl: proofItem.url },
  });

  return updated;
}

export async function releaseBedForCleaning(
  hospitalId: string,
  data: {
    bedId: string;
    reason?: string;
    priority?: 'low' | 'normal' | 'high' | 'urgent';
    assignedUserId?: string | null;
  },
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const bed = await tx.location.findFirstOrThrow({
      where: { id: data.bedId, hospitalId, locationType: 'bed' },
    });

    // Update bed status to cleaning
    const updatedBed = await tx.location.update({
      where: { id: bed.id },
      data: {
        bedStatus: 'cleaning',
        bedStatusAt: new Date(),
      },
    });

    const taskNo = await getNextSequenceNumber(hospitalId, 'task');

    const task = await tx.task.create({
      data: {
        hospitalId,
        branchId: bed.branchId,
        taskNo,
        taskType: 'housekeeping',
        sourceType: 'bed',
        sourceId: bed.id,
        locationId: bed.id,
        title: `Terminal cleaning - Bed ${bed.code} (${bed.name})`,
        priority: data.priority ?? 'normal',
        assignedUserId: data.assignedUserId ?? null,
        details: {
          reason: data.reason ?? 'Bed released for cleaning after discharge',
          bedCode: bed.code,
          bedName: bed.name,
        },
        status: 'pending',
        createdBy: actorId,
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.bed.released',
      module: 'housekeeping',
      entityId: bed.id,
      newValues: {
        bedStatus: 'cleaning',
        taskId: task.id,
        taskNo: task.taskNo,
      },
    });

    return { bed: updatedBed, task };
  });
}

export async function getHousekeepingReport(hospitalId: string, branchId?: string) {
  const where: any = { hospitalId, taskType: 'housekeeping' };
  if (branchId) {
    where.branchId = branchId;
  }

  const [
    totalTasks,
    pendingTasks,
    inProgressTasks,
    doneTasks,
    verifiedTasks,
    cleaningBedsCount,
    completedTasksWithDuration,
  ] = await Promise.all([
    prisma.task.count({ where }),
    prisma.task.count({ where: { ...where, status: 'pending' } }),
    prisma.task.count({ where: { ...where, status: 'in_progress' } }),
    prisma.task.count({ where: { ...where, status: 'done' } }),
    prisma.task.count({ where: { ...where, status: 'verified' } }),
    prisma.location.count({
      where: {
        hospitalId,
        locationType: 'bed',
        bedStatus: 'cleaning',
        ...(branchId ? { branchId } : {}),
      },
    }),
    prisma.task.findMany({
      where: {
        ...where,
        status: { in: ['done', 'verified'] },
        startedAt: { not: null },
        completedAt: { not: null },
      },
      select: { startedAt: true, completedAt: true },
      take: 100,
    }),
  ]);

  // Compute average turnaround in minutes
  let avgTurnaroundMinutes = 0;
  if (completedTasksWithDuration.length > 0) {
    const totalMinutes = completedTasksWithDuration.reduce((acc, t) => {
      const diffMs = t.completedAt!.getTime() - t.startedAt!.getTime();
      return acc + Math.max(0, diffMs / (1000 * 60));
    }, 0);
    avgTurnaroundMinutes = Math.round(totalMinutes / completedTasksWithDuration.length);
  }

  return {
    totalTasks,
    pending: pendingTasks,
    inProgress: inProgressTasks,
    done: doneTasks,
    verified: verifiedTasks,
    cleaningBeds: cleaningBedsCount,
    avgTurnaroundMinutes,
  };
}
