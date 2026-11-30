import crypto from 'crypto';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { writeModLog } from '../../core/mod-log.service';
import { getNextSequenceNumber } from '../../common/numbering';
import { invalidateDashboardCache } from '../dashboard/dashboard.service';
import {
  ListRoundsQuery,
  StartRoundInput,
  RecordCheckpointInput,
  CreateRoundIssueTaskInput,
  CompleteRoundInput,
} from './rounds.schemas';

export async function listRounds(
  hospitalId: string,
  query: ListRoundsQuery,
  branchId?: string | null,
) {
  const shifts = await prisma.modShift.findMany({
    where: {
      hospitalId,
      ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : {}),
    },
    orderBy: { startsAt: 'desc' },
    take: 50,
  });

  const allRounds: any[] = [];
  for (const s of shifts) {
    const rs = Array.isArray(s.rounds) ? (s.rounds as any[]) : [];
    for (const r of rs) {
      allRounds.push({
        ...r,
        shift_id: s.id,
        shift_no: s.shiftNo,
        shift_name: s.shiftName,
      });
    }
  }

  let filtered = allRounds;
  if (query.status && query.status !== 'all') {
    filtered = filtered.filter((r) => r.status === query.status);
  }
  if (query.roundType) {
    filtered = filtered.filter((r) => r.round_type === query.roundType);
  }

  filtered.sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime());

  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;
  const paged = filtered.slice(skip, skip + limit);

  return {
    items: paged.map((r) => ({
      id: r.id,
      title: r.title,
      round_type: r.round_type || 'night',
      status: r.status,
      outcome: r.outcome,
      started_at: r.started_at,
      ended_at: r.ended_at,
      checkpoints_count: (r.checkpoints || []).length,
      issues_count: (r.issues || []).length,
      conducted_by: r.conducted_by,
      shift_id: r.shift_id,
      shift_no: r.shift_no,
    })),
    total: filtered.length,
    page,
    limit,
    total_pages: Math.ceil(filtered.length / limit) || 1,
  };
}

export async function getRoundById(hospitalId: string, roundId: string) {
  const shifts = await prisma.modShift.findMany({
    where: { hospitalId },
    orderBy: { startsAt: 'desc' },
    take: 50,
  });

  let foundRound: any = null;
  let foundShift: any = null;

  for (const s of shifts) {
    const rs = Array.isArray(s.rounds) ? (s.rounds as any[]) : [];
    const r = rs.find((item) => item.id === roundId);
    if (r) {
      foundRound = r;
      foundShift = s;
      break;
    }
  }

  if (!foundRound || !foundShift) {
    throw Object.assign(new Error('Physical round not found'), { status: 404, code: 'NOT_FOUND' });
  }

  return {
    id: foundRound.id,
    title: foundRound.title,
    round_type: foundRound.round_type,
    status: foundRound.status,
    outcome: foundRound.outcome,
    started_at: foundRound.started_at,
    ended_at: foundRound.ended_at,
    checkpoints: foundRound.checkpoints || [],
    checkpoints_count: (foundRound.checkpoints || []).length,
    issues: foundRound.issues || [],
    issues_count: (foundRound.issues || []).length,
    conducted_by: foundRound.conducted_by,
    shift: {
      id: foundShift.id,
      shiftNo: foundShift.shiftNo,
      shiftName: foundShift.shiftName,
    },
  };
}

export async function startRound(
  hospitalId: string,
  input: StartRoundInput,
  actor: { userId: string; modShiftId?: string | null; branchId?: string | null },
) {
  const now = new Date();

  // Find active open shift for MOD
  const shift = await prisma.modShift.findFirst({
    where: {
      hospitalId,
      ...(actor.modShiftId
        ? { id: actor.modShiftId }
        : { status: { in: ['open', 'handed_over', 'acknowledged'] } }),
    },
    include: {
      modUser: { select: { id: true, name: true, role: true } },
    },
    orderBy: { startsAt: 'desc' },
  });

  if (!shift) {
    throw Object.assign(new Error('No active MOD shift found to start physical round'), {
      status: 400,
      code: 'NO_ACTIVE_SHIFT',
    });
  }

  const rounds = Array.isArray(shift.rounds) ? [...(shift.rounds as any[])] : [];
  const roundId = crypto.randomUUID();
  const roundNo = rounds.length + 1;

  const newRound = {
    id: roundId,
    round_no: roundNo,
    round_type: input.roundType,
    title: input.title,
    status: 'active',
    outcome: null,
    started_at: now.toISOString(),
    ended_at: null,
    areas_planned: input.areasPlanned,
    notes: input.notes || null,
    recommendations: null,
    summary: null,
    checkpoints: [],
    issues: [],
    conducted_by: {
      id: actor.userId,
      name: shift.modUser?.name || 'Manager on Duty',
      role: shift.modUser?.role || 'manager_on_duty',
    },
  };

  rounds.push(newRound);

  await prisma.modShift.update({
    where: { id: shift.id },
    data: { rounds },
  });

  // Log in append-only mod_log_entries
  await writeModLog({
    hospitalId,
    branchId: shift.branchId || actor.branchId,
    modShiftId: shift.id,
    entryType: 'round',
    status: 'done',
    startedAt: now,
    title: input.title,
    description: `MOD Physical Round (${input.roundType}) started by Officer. Areas planned: ${input.areasPlanned.join(', ') || 'Facility-wide'}.`,
    details: {
      roundId,
      roundType: input.roundType,
      areasPlanned: input.areasPlanned,
      notes: input.notes || null,
    },
    createdBy: actor.userId,
  });

  await audit({
    userId: actor.userId,
    hospitalId,
    action: 'hospital.mod.round_started',
    module: 'mod',
    entityId: roundId,
    newValues: { roundType: input.roundType, title: input.title },
  });

  invalidateDashboardCache(hospitalId);
  return {
    round_id: roundId,
    title: input.title,
    round_type: input.roundType,
    status: 'active',
    started_at: now,
  };
}

export async function recordCheckpoint(
  hospitalId: string,
  roundId: string,
  input: RecordCheckpointInput,
  actor: { userId: string },
) {
  const shifts = await prisma.modShift.findMany({
    where: { hospitalId },
    orderBy: { startsAt: 'desc' },
    take: 50,
  });

  let foundShift: any = null;
  let foundRound: any = null;

  for (const s of shifts) {
    const rs = Array.isArray(s.rounds) ? (s.rounds as any[]) : [];
    const r = rs.find((item) => item.id === roundId);
    if (r) {
      foundShift = s;
      foundRound = r;
      break;
    }
  }

  if (!foundShift || !foundRound) {
    throw Object.assign(new Error('Physical round not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (foundRound.status !== 'active') {
    throw Object.assign(new Error('Cannot record checkpoint on a completed round'), {
      status: 400,
      code: 'ROUND_NOT_ACTIVE',
    });
  }

  const recordedAt = new Date().toISOString();
  const newCheckpoint = {
    id: crypto.randomUUID(),
    area_name: input.areaName,
    location_id: input.locationId || null,
    status: input.status,
    observation: input.observation,
    photos: input.photos || [],
    recorded_at: recordedAt,
    recorded_by: actor.userId,
  };

  foundRound.checkpoints = foundRound.checkpoints || [];
  foundRound.checkpoints.push(newCheckpoint);

  await prisma.modShift.update({
    where: { id: foundShift.id },
    data: { rounds: foundShift.rounds },
  });

  await writeModLog({
    hospitalId,
    branchId: foundShift.branchId,
    modShiftId: foundShift.id,
    entryType: 'round',
    status: 'done',
    locationId: input.locationId || null,
    title: `Round Checkpoint: ${input.areaName}`,
    description: `Checkpoint: ${input.areaName} - Status: ${input.status}. ${input.observation}`,
    details: {
      roundId,
      checkpoint: newCheckpoint,
    },
    createdBy: actor.userId,
  });

  return {
    round_id: roundId,
    checkpoint: newCheckpoint,
    checkpoints_count: foundRound.checkpoints.length,
  };
}

export async function createRoundIssueTask(
  hospitalId: string,
  roundId: string,
  input: CreateRoundIssueTaskInput,
  actor: { userId: string; branchId?: string | null; modShiftId?: string | null },
) {
  const shifts = await prisma.modShift.findMany({
    where: { hospitalId },
    orderBy: { startsAt: 'desc' },
    take: 50,
  });

  let foundShift: any = null;
  let foundRound: any = null;

  for (const s of shifts) {
    const rs = Array.isArray(s.rounds) ? (s.rounds as any[]) : [];
    const r = rs.find((item) => item.id === roundId);
    if (r) {
      foundShift = s;
      foundRound = r;
      break;
    }
  }

  if (!foundShift || !foundRound) {
    throw Object.assign(new Error('Physical round not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const taskNo = await getNextSequenceNumber(hospitalId, 'task');
  const now = new Date();
  const dueMinutes = input.dueInMinutes || 120;
  const dueAt = new Date(now.getTime() + dueMinutes * 60 * 1000);

  return await prisma.$transaction(async (tx: any) => {
    // 1. Create Task in tasks table
    const task = await tx.task.create({
      data: {
        hospitalId,
        branchId: foundShift.branchId || actor.branchId || null,
        taskNo,
        taskType: 'round_issue',
        title: input.title,
        priority: input.priority,
        locationId: input.locationId || null,
        assignedUserId: input.assignedUserId || null,
        assignedRoleCode: input.assignedRoleCode || null,
        dueAt,
        details: {
          round_id: roundId,
          description: input.description,
          photos: input.photos || [],
        },
        status: 'pending',
        raisedBy: actor.userId,
      },
      include: {
        location: { select: { id: true, name: true, code: true } },
      },
    });

    // 2. Append issue to round
    foundRound.issues = foundRound.issues || [];
    foundRound.issues.push({
      id: crypto.randomUUID(),
      task_id: task.id,
      task_no: taskNo,
      title: input.title,
      priority: input.priority,
      location: task.location?.name || null,
      raised_at: now.toISOString(),
    });

    await tx.modShift.update({
      where: { id: foundShift.id },
      data: { rounds: foundShift.rounds },
    });

    // 3. Write individual log entry for the issue
    await writeModLog(
      {
        hospitalId,
        branchId: foundShift.branchId,
        modShiftId: foundShift.id,
        entryType: 'round',
        status: 'done',
        linkedType: 'task',
        linkedId: task.id,
        locationId: input.locationId || null,
        title: `Round Issue Task Raised: #${taskNo}`,
        description: `MOD created urgent round issue task: ${input.title}. Priority: ${input.priority}. Due: ${dueAt.toISOString()}`,
        details: {
          roundId,
          taskId: task.id,
          taskNo,
          priority: input.priority,
          title: input.title,
        },
        createdBy: actor.userId,
      },
      tx,
    );

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: 'hospital.mod.round_issue_created',
      module: 'mod',
      entityId: task.id,
      newValues: { taskNo, priority: input.priority, title: input.title },
    });

    invalidateDashboardCache(hospitalId);
    return {
      task_id: task.id,
      task_no: taskNo,
      task_type: task.taskType,
      priority: task.priority,
      status: task.status,
      due_at: task.dueAt,
      location: task.location,
    };
  });
}

export async function completeRound(
  hospitalId: string,
  roundId: string,
  input: CompleteRoundInput,
  actor: { userId: string },
) {
  const shifts = await prisma.modShift.findMany({
    where: { hospitalId },
    orderBy: { startsAt: 'desc' },
    take: 50,
  });

  let foundShift: any = null;
  let foundRound: any = null;

  for (const s of shifts) {
    const rs = Array.isArray(s.rounds) ? (s.rounds as any[]) : [];
    const r = rs.find((item) => item.id === roundId);
    if (r) {
      foundShift = s;
      foundRound = r;
      break;
    }
  }

  if (!foundShift || !foundRound) {
    throw Object.assign(new Error('Physical round not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (foundRound.status !== 'active') {
    throw Object.assign(new Error('Round is already completed'), {
      status: 409,
      code: 'ALREADY_COMPLETED',
    });
  }

  const now = new Date();
  foundRound.status = 'done';
  foundRound.outcome = 'completed';
  foundRound.ended_at = now.toISOString();
  foundRound.summary = input.summary;
  foundRound.recommendations = input.recommendations || null;

  await prisma.modShift.update({
    where: { id: foundShift.id },
    data: { rounds: foundShift.rounds },
  });

  await writeModLog({
    hospitalId,
    branchId: foundShift.branchId,
    modShiftId: foundShift.id,
    entryType: 'round',
    status: 'done',
    endedAt: now,
    title: `MOD Physical Round Completed: ${foundRound.title}`,
    description: `MOD round concluded. Summary: ${input.summary}`,
    details: {
      roundId,
      summary: input.summary,
      recommendations: input.recommendations || null,
    },
    createdBy: actor.userId,
  });

  await audit({
    userId: actor.userId,
    hospitalId,
    action: 'hospital.mod.round_completed',
    module: 'mod',
    entityId: roundId,
    newValues: { summary: input.summary },
  });

  invalidateDashboardCache(hospitalId);
  return {
    round_id: roundId,
    status: 'done',
    outcome: 'completed',
    ended_at: now,
    summary: input.summary,
  };
}
