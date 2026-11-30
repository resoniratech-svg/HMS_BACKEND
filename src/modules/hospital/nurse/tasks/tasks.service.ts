import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { verifyPatientIdentity } from '../common/identityConfirmation';
import {
  bedIdsOfWards,
  resolveBedWardId,
  getViewerAccessContext,
  listViewerEncounters,
  NURSE_ROSTER_GROUPS,
} from '../common/nurseAccess';
import { getCurrentShift } from '../common/clinicalSettings';
import { createEscalatingAlert } from '../../clinical/escalation/escalation.service';
import {
  CreateNursingTaskInput,
  CollectSampleInput,
  CollectSampleByOrderInput,
  DelegateTaskInput,
  MarkTaskNotDoneInput,
  CarryOverTaskInput,
  CreateCarePlanInput,
  EvaluateCarePlanInput,
} from './tasks.schemas';

const NURSE_TASK_TYPES = ['nursing', 'sample_collection'];
const OPEN_STATUSES = ['pending', 'in_progress', 'reopened'];
const HOUR = 3600000;

function httpError(status: number, code: string, message: string) {
  return Object.assign(new Error(message), { status, code });
}

async function loadNurseTask(hospitalId: string, taskId: string) {
  const task = await prisma.task.findFirst({ where: { id: taskId, hospitalId } });
  if (!task) throw httpError(404, 'NOT_FOUND', 'Task not found');
  if (!NURSE_TASK_TYPES.includes(task.taskType)) {
    throw httpError(409, 'NOT_A_NURSING_TASK', 'Only nursing and sample-collection tasks are handled here');
  }
  return task;
}

function assertOpen(task: { status: string }) {
  if (!OPEN_STATUSES.includes(task.status)) {
    throw httpError(409, 'TASK_NOT_OPEN', `Task is already ${task.status}`);
  }
}

/** Nurse holding the bed at `at` (break cover / reassignment win over the primary while they last) */
async function nurseForBedAt(hospitalId: string, bedId: string | null | undefined, at: Date): Promise<string | null> {
  if (!bedId) return null;
  const a = await prisma.nurseAssignment.findFirst({
    where: { hospitalId, status: 'active', bedIds: { has: bedId }, validFrom: { lte: at }, validTo: { gt: at } },
    orderBy: { validFrom: 'desc' },
    select: { nurseUserId: true },
  });
  return a?.nurseUserId ?? null;
}

/**
 * Retrieves nursing task list with filtering and carry-over badges.
 * Carried-over tasks come first (Module 9 / PART C2 "carried-over tasks at the top").
 */
export async function getNursingTaskList(
  hospitalId: string,
  options: {
    wardId?: string;
    encounterId?: string;
    nurseUserId?: string;
    status?: string;
    taskType?: string;
  },
) {
  const where: any = {
    hospitalId,
  };

  if (options.encounterId) where.encounterId = options.encounterId;
  if (options.nurseUserId) where.assignedUserId = options.nurseUserId;
  if (options.taskType && NURSE_TASK_TYPES.includes(options.taskType)) where.taskType = options.taskType;
  else where.taskType = { in: NURSE_TASK_TYPES };

  if (options.status && options.status !== 'all') {
    where.status = options.status;
  } else if (!options.status) {
    where.status = { in: OPEN_STATUSES };
  }

  if (options.wardId) {
    // Ward scope: tasks of patients in the ward's beds
    const bedIds = await bedIdsOfWards(hospitalId, [options.wardId]);
    where.encounter = { currentBedId: { in: bedIds } };
  }

  const tasks = await prisma.task.findMany({
    where,
    include: {
      patient: {
        select: { id: true, patientNo: true, fullName: true, flags: true },
      },
      encounter: {
        select: {
          id: true,
          encounterNo: true,
          currentBed: { select: { id: true, code: true, name: true } },
        },
      },
      assignedUser: { select: { id: true, name: true, role: true } },
      delegator: { select: { id: true, name: true } },
    },
    orderBy: [{ carriedOverCount: 'desc' }, { priority: 'desc' }, { dueAt: 'asc' }],
  });

  const now = new Date();

  return tasks.map((t) => {
    const isOverdue = t.dueAt ? t.dueAt < now && OPEN_STATUSES.includes(t.status) : false;
    return {
      id: t.id,
      taskNo: t.taskNo,
      taskType: t.taskType,
      title: t.title,
      priority: t.priority,
      status: t.status,
      dueAt: t.dueAt,
      isOverdue,
      carriedOverCount: t.carriedOverCount,
      notDoneReason: t.notDoneReason,
      assignedTo: t.assignedUser?.name || 'Unassigned',
      assignedUserId: t.assignedUserId,
      delegatedFrom: t.delegator?.name || null,
      patient: t.patient,
      bed: t.encounter?.currentBed?.code || 'N/A',
      encounterId: t.encounterId,
      details: t.details,
    };
  });
}

/**
 * Creates a nursing task.
 */
export async function createNursingTask(
  hospitalId: string,
  creatorUserId: string,
  input: CreateNursingTaskInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: input.encounterId, hospitalId },
  });

  const taskNo = await getNextSequenceNumber(hospitalId, 'task');
  const now = new Date();
  const dueAt = input.dueAt ? new Date(input.dueAt) : new Date(now.getTime() + 2 * HOUR);
  const assignee = input.assignedUserId ?? (await nurseForBedAt(hospitalId, encounter.currentBedId, dueAt)) ?? creatorUserId;

  const task = await prisma.task.create({
    data: {
      hospitalId,
      taskNo,
      taskType: 'nursing',
      title: input.title,
      priority: input.priority || 'normal',
      encounterId: encounter.id,
      patientId: encounter.patientId,
      assignedUserId: assignee,
      createdBy: creatorUserId,
      dueAt,
      details: (input.details as any) || {},
      serviceOrderId: input.serviceOrderId || null,
      carePlanNoteId: input.carePlanNoteId || null,
      status: 'pending',
    },
  });

  await audit({
    userId: creatorUserId,
    hospitalId,
    action: 'nurse.task.created',
    module: 'nurse',
    entityId: task.id,
    newValues: {
      taskNo,
      title: input.title,
      encounterId: encounter.id,
    },
  });

  return task;
}

/**
 * Completes a nursing task (only an open nursing / sample task; who and when are recorded).
 */
export async function completeNursingTask(
  hospitalId: string,
  taskId: string,
  userId: string,
  notes?: string,
) {
  const task = await loadNurseTask(hospitalId, taskId);
  assertOpen(task);

  const now = new Date();
  const updated = await prisma.task.updateMany({
    where: { id: task.id, hospitalId, status: { in: OPEN_STATUSES } },
    data: {
      status: 'done',
      completedAt: now,
      comment: notes || task.comment,
      details: { ...((task.details as Record<string, unknown>) ?? {}), completed_by: userId, completed_at: now.toISOString() },
    },
  });
  if (updated.count === 0) throw httpError(409, 'TASK_NOT_OPEN', 'Task was completed by someone else');

  await audit({
    userId,
    hospitalId,
    action: 'nurse.task.completed',
    module: 'nurse',
    entityId: task.id,
    newValues: {
      taskNo: task.taskNo,
      title: task.title,
      completedAt: now,
    },
  });

  return { success: true, taskId: task.id, status: 'done', completedAt: now, completedBy: userId };
}

/**
 * Not done (Module 9, PART T5): reason required; the task stays open, carried_over_count goes up and it moves to
 * the next shift's nurse for the bed (unassigned for the charge nurse when nobody is assigned yet).
 */
export async function markTaskNotDone(
  hospitalId: string,
  taskId: string,
  userId: string,
  input: MarkTaskNotDoneInput,
) {
  const task = await loadNurseTask(hospitalId, taskId);
  assertOpen(task);

  const encounter = task.encounterId
    ? await prisma.encounter.findFirst({ where: { id: task.encounterId, hospitalId }, select: { currentBedId: true } })
    : null;
  const shift = await getCurrentShift(hospitalId, new Date());
  const nextShiftStart = shift.end;
  // Someone already holding the bed at the start of the next shift takes the task over
  const nextNurse = await nurseForBedAt(hospitalId, encounter?.currentBedId, new Date(nextShiftStart.getTime() + 60000));
  const dueAt = task.dueAt && task.dueAt > nextShiftStart ? task.dueAt : nextShiftStart;

  const updated = await prisma.task.update({
    where: { id: task.id },
    data: {
      status: 'pending',
      notDoneReason: input.notDoneReason,
      carriedOverCount: { increment: 1 },
      assignedUserId: nextNurse && nextNurse !== userId ? nextNurse : null,
      assignedRoleCode: nextNurse && nextNurse !== userId ? null : 'charge_nurse',
      dueAt,
      comment: `Not done (${input.notDoneReason}); carried over to next shift`,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.task.not_done',
    module: 'nurse',
    entityId: task.id,
    newValues: {
      taskNo: task.taskNo,
      reason: input.notDoneReason,
      carriedOverCount: updated.carriedOverCount,
      nextAssignee: updated.assignedUserId,
      dueAt,
    },
  });

  return {
    success: true,
    taskId: updated.id,
    status: updated.status,
    notDoneReason: input.notDoneReason,
    carriedOverCount: updated.carriedOverCount,
    assignedUserId: updated.assignedUserId,
    dueAt,
  };
}

/** Active nurses working on a ward now: assigned to its beds or rostered for it */
async function nursesOnWard(hospitalId: string, wardId: string, at: Date): Promise<Set<string>> {
  const [assignments, rosters] = await Promise.all([
    prisma.nurseAssignment.findMany({
      where: { hospitalId, wardId, status: 'active', validFrom: { lte: at }, validTo: { gte: at } },
      select: { nurseUserId: true },
    }),
    prisma.dutyRoster.findMany({
      where: { hospitalId, status: 'published', absent: false, startsAt: { lte: at }, endsAt: { gte: at }, wardIds: { has: wardId } },
      select: { userId: true },
    }),
  ]);
  return new Set([
    ...assignments.map((a) => a.nurseUserId),
    ...rosters.map((r) => r.userId).filter((id): id is string => Boolean(id)),
  ]);
}

/**
 * Delegates an open nursing task to another nurse working on the same ward now.
 */
export async function delegateNursingTask(
  hospitalId: string,
  taskId: string,
  fromUserId: string,
  input: DelegateTaskInput,
) {
  const task = await loadNurseTask(hospitalId, taskId);
  assertOpen(task);

  const targetNurse = await prisma.user.findFirst({
    where: { id: input.targetNurseUserId, hospitalId, status: 'active', role: 'nurse' },
  });
  if (!targetNurse) throw httpError(400, 'VALIDATION_ERROR', 'Tasks can only be delegated to an active nurse');
  if (targetNurse.id === task.assignedUserId) throw httpError(400, 'VALIDATION_ERROR', 'Task is already assigned to this nurse');

  const encounter = task.encounterId
    ? await prisma.encounter.findFirst({ where: { id: task.encounterId, hospitalId }, select: { currentBedId: true } })
    : null;
  const wardId = encounter?.currentBedId ? await resolveBedWardId(hospitalId, encounter.currentBedId) : null;
  if (wardId && !(await nursesOnWard(hospitalId, wardId, new Date())).has(targetNurse.id)) {
    throw httpError(400, 'VALIDATION_ERROR', 'Target nurse is not working on this ward now');
  }

  const updated = await prisma.task.update({
    where: { id: task.id },
    data: {
      assignedUserId: targetNurse.id,
      assignedRoleCode: null,
      delegatedFrom: task.assignedUserId ?? fromUserId,
      comment: `Delegated: ${input.reason}`,
    },
  });

  await audit({
    userId: fromUserId,
    hospitalId,
    action: 'nurse.task.delegated',
    module: 'nurse',
    entityId: task.id,
    newValues: {
      taskNo: task.taskNo,
      delegatedTo: targetNurse.name,
      delegatedFrom: updated.delegatedFrom,
      reason: input.reason,
    },
  });

  return {
    success: true,
    taskId: updated.id,
    delegatedTo: targetNurse.name,
    delegatedFrom: updated.delegatedFrom,
    reason: input.reason,
  };
}

/**
 * Carries over a nursing task to the next shift.
 */
export async function carryOverNursingTask(
  hospitalId: string,
  taskId: string,
  userId: string,
  input: CarryOverTaskInput,
) {
  const task = await loadNurseTask(hospitalId, taskId);
  assertOpen(task);

  const now = new Date();
  const newDueAt = input.newDueAt ? new Date(input.newDueAt) : (await getCurrentShift(hospitalId, now)).end;

  const updated = await prisma.task.update({
    where: { id: task.id },
    data: {
      carriedOverCount: { increment: 1 },
      dueAt: newDueAt,
      notDoneReason: input.reason,
      comment: `Shift carry-over: ${input.reason}`,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.task.carried_over',
    module: 'nurse',
    entityId: task.id,
    newValues: {
      taskNo: task.taskNo,
      carriedOverCount: updated.carriedOverCount,
      reason: input.reason,
      newDueAt,
    },
  });

  return {
    success: true,
    taskId: updated.id,
    carriedOverCount: updated.carriedOverCount,
    newDueAt,
  };
}

/** Sample-collection fields on service_orders.details (PART T3.1): snake_case, camelCase read for older rows */
function sampleDetails(details: unknown) {
  const d = (details ?? {}) as Record<string, any>;
  return {
    raw: d,
    assignedTo: d.collection_assigned_to ?? d.collectionAssignedTo ?? null,
    collectedAt: d.collected_at ?? d.collectedAt ?? null,
    sentAt: d.sent_to_lab_at ?? d.sentToLabAt ?? null,
  };
}

async function recordCollection(
  hospitalId: string,
  orderId: string,
  userId: string,
  input: { specimenBarcode: string; sentToLab?: boolean },
) {
  const order = await prisma.serviceOrder.findFirst({ where: { id: orderId, hospitalId } });
  if (!order) throw httpError(404, 'NOT_FOUND', 'Order not found');
  if (order.orderType !== 'lab') throw httpError(409, 'NOT_A_SAMPLE_ORDER', 'Only laboratory orders have a bedside sample');
  if (!['placed', 'released', 'in_progress'].includes(order.status)) {
    throw httpError(409, 'ORDER_NOT_ACTIVE', `Order is ${order.status}`);
  }
  const d = sampleDetails(order.details);
  if (d.assignedTo && d.assignedTo !== 'nurse') {
    throw httpError(409, 'NOT_ASSIGNED_TO_NURSE', 'Sample collection for this order is assigned to the phlebotomist');
  }
  if (d.collectedAt) throw httpError(409, 'SAMPLE_ALREADY_COLLECTED', 'Sample has already been collected');

  const now = new Date();
  const details = {
    ...d.raw,
    specimen_barcode: input.specimenBarcode,
    collected_at: now.toISOString(),
    collected_by: userId,
    sent_to_lab_at: input.sentToLab ? now.toISOString() : null,
    collection_assigned_to: 'nurse',
  };
  await prisma.serviceOrder.update({ where: { id: order.id }, data: { details, status: 'in_progress' } });
  return { order, collectedAt: now };
}

/**
 * Collects laboratory specimen sample task (identity, barcode; the linked order records the collection).
 */
export async function collectSampleTask(
  hospitalId: string,
  taskId: string,
  userId: string,
  input: CollectSampleInput,
) {
  const task = await loadNurseTask(hospitalId, taskId);
  assertOpen(task);
  if (!task.patientId) throw httpError(409, 'NO_PATIENT', 'Task has no patient');

  await verifyPatientIdentity(
    hospitalId,
    task.patientId,
    userId,
    { identityMethod: input.identityMethod as any, scannedValue: input.scannedWristbandValue },
    'sample_collection',
  );

  const now = new Date();
  if (task.serviceOrderId) {
    await recordCollection(hospitalId, task.serviceOrderId, userId, input);
  }

  const updatedTask = await prisma.task.update({
    where: { id: task.id },
    data: {
      status: 'done',
      completedAt: now,
      comment: `Specimen collected: Barcode ${input.specimenBarcode}. Sent to lab: ${input.sentToLab}`,
      details: { ...((task.details as Record<string, unknown>) ?? {}), completed_by: userId, specimen_barcode: input.specimenBarcode },
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.sample.collected',
    module: 'nurse',
    entityId: task.id,
    newValues: {
      taskNo: task.taskNo,
      specimenBarcode: input.specimenBarcode,
      serviceOrderId: task.serviceOrderId,
    },
  });

  return {
    success: true,
    taskId: updatedTask.id,
    specimenBarcode: input.specimenBarcode,
    status: 'done',
    collectedAt: now,
  };
}

type Intervention = string | { text: string; frequencyHours?: number; until?: string };

function interventionText(i: Intervention): string {
  return typeof i === 'string' ? i : i.text;
}

/**
 * Creates structured Nursing Care Plan clinical note and auto-creates linked tasks.
 * Interventions with a frequency become recurring task occurrences (generateNursingTaskOccurrences).
 */
export async function createCarePlan(
  hospitalId: string,
  encounterId: string,
  userId: string,
  userRole: string,
  input: CreateCarePlanInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });

  const now = new Date();

  const carePlanPayload = {
    diagnosis: input.diagnosis,
    problems: input.problems,
    reviewDate: input.reviewDate || new Date(now.getTime() + 48 * HOUR).toISOString(),
    formulatedAt: now.toISOString(),
  };

  const assignee = (await nurseForBedAt(hospitalId, encounter.currentBedId, now)) ?? userId;
  const oneOff = input.problems.flatMap((p) => (p.interventions as Intervention[]).filter((i) => typeof i === 'string' || !i.frequencyHours));
  const taskNos: string[] = [];
  for (let i = 0; i < oneOff.length; i++) taskNos.push(await getNextSequenceNumber(hospitalId, 'task'));

  const result = await prisma.$transaction(async (tx) => {
    // 1. Create clinical note of type 'care_plan'
    const note = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        noteType: 'care_plan',
        content: {
          title: `Nursing Care Plan: ${input.diagnosis}`,
          ...carePlanPayload,
        } as any,
        freeText: `Nursing Care Plan: ${input.diagnosis}`,
        status: 'signed',
        signedAt: now,
        authorId: userId,
        authorRole: userRole,
        writtenAt: now,
      },
    });

    // 2. One-off interventions become a task each; recurring ones are generated below
    const createdTasks = [];
    for (let i = 0; i < oneOff.length; i++) {
      const task = await tx.task.create({
        data: {
          hospitalId,
          taskNo: taskNos[i],
          taskType: 'nursing',
          title: interventionText(oneOff[i]).slice(0, 200),
          priority: 'normal',
          encounterId: encounter.id,
          patientId: encounter.patientId,
          carePlanNoteId: note.id,
          assignedUserId: assignee,
          createdBy: userId,
          dueAt: new Date(now.getTime() + 4 * HOUR),
          status: 'pending',
        },
      });
      createdTasks.push(task);
    }

    return { note, createdTasks };
  });

  const recurring = await generateNursingTaskOccurrences(hospitalId, now, { carePlanNoteId: result.note.id });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.care_plan.created',
    module: 'nurse',
    entityId: result.note.id,
    newValues: {
      encounterId: encounter.id,
      patientNo: encounter.patient.patientNo,
      diagnosis: input.diagnosis,
      taskCount: result.createdTasks.length + recurring.created,
    },
  });

  return {
    success: true,
    carePlanNoteId: result.note.id,
    diagnosis: input.diagnosis,
    generatedTasksCount: result.createdTasks.length + recurring.created,
    reviewDate: carePlanPayload.reviewDate,
  };
}

/**
 * Creates Care Plan Evaluation clinical note.
 */
export async function evaluateCarePlan(
  hospitalId: string,
  encounterId: string,
  userId: string,
  userRole: string,
  input: EvaluateCarePlanInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });

  // Verify target care plan exists
  const parentPlan = await prisma.clinicalNote.findFirstOrThrow({
    where: { id: input.carePlanNoteId, hospitalId, noteType: 'care_plan' },
  });

  const now = new Date();

  const evalPayload = {
    evaluatedCarePlanId: parentPlan.id,
    evaluations: input.evaluations,
    overallOutcome: input.overallOutcome,
    revisedInterventions: input.revisedInterventions || [],
    evaluatedAt: now.toISOString(),
  };

  const evalNote = await prisma.clinicalNote.create({
    data: {
      hospitalId,
      patientId: encounter.patientId,
      encounterId: encounter.id,
      noteType: 'care_plan_evaluation',
      content: {
        title: `Care Plan Evaluation - ${(parentPlan.content as any)?.title || 'Care Plan'}`,
        ...evalPayload,
      },
      freeText: input.overallOutcome,
      status: 'signed',
      signedAt: now,
      authorId: userId,
      authorRole: userRole,
      writtenAt: now,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.care_plan.evaluated',
    module: 'nurse',
    entityId: evalNote.id,
    newValues: {
      encounterId: encounter.id,
      carePlanId: parentPlan.id,
      overallOutcome: input.overallOutcome,
    },
  });

  return {
    success: true,
    evaluationNoteId: evalNote.id,
    evaluatedCarePlanId: parentPlan.id,
    overallOutcome: input.overallOutcome,
  };
}

/**
 * Returns care plans and evaluation notes for an encounter.
 */
export async function getCarePlans(hospitalId: string, encounterId: string) {
  const notes = await prisma.clinicalNote.findMany({
    where: {
      hospitalId,
      encounterId,
      noteType: { in: ['care_plan', 'care_plan_evaluation'] },
    },
    include: {
      author: { select: { id: true, name: true, role: true } },
      carePlanTasks: { select: { id: true, taskNo: true, title: true, status: true, dueAt: true } },
    },
    orderBy: { writtenAt: 'desc' },
  });

  const carePlans = notes.filter((n) => n.noteType === 'care_plan');
  const evaluations = notes.filter((n) => n.noteType === 'care_plan_evaluation');

  return carePlans.map((cp) => {
    const evalsForThisPlan = evaluations.filter(
      (ev) => (ev.content as any)?.evaluatedCarePlanId === cp.id,
    );

    return {
      carePlanId: cp.id,
      title: (cp.content as any)?.title || 'Nursing Care Plan',
      content: cp.content,
      formulatedAt: cp.writtenAt,
      author: cp.author.name,
      tasks: cp.carePlanTasks,
      evaluations: evalsForThisPlan.map((ev) => ({
        evaluationId: ev.id,
        title: (ev.content as any)?.title || 'Care Plan Evaluation',
        content: ev.content,
        evaluatedAt: ev.writtenAt,
        author: ev.author.name,
      })),
    };
  });
}

/**
 * Bedside sample collections for the nurse's scope (or one ward): lab orders assigned to nurse collection that are
 * not yet collected / sent, plus open sample-collection tasks.
 */
export async function getSampleCollections(hospitalId: string, wardId?: string, viewerId?: string) {
  let encounterIds: string[];
  if (viewerId) {
    const ctx = await getViewerAccessContext(hospitalId, viewerId);
    encounterIds = (await listViewerEncounters(hospitalId, ctx, wardId)).map((e) => e.id);
  } else {
    const bedIds = wardId ? await bedIdsOfWards(hospitalId, [wardId]) : null;
    encounterIds = (
      await prisma.encounter.findMany({
        where: { hospitalId, status: { in: ['admitted', 'open', 'discharge_advised'] }, ...(bedIds ? { currentBedId: { in: bedIds } } : {}) },
        select: { id: true },
      })
    ).map((e) => e.id);
  }

  const [orders, tasks] = await Promise.all([
    prisma.serviceOrder.findMany({
      where: {
        hospitalId,
        encounterId: { in: encounterIds },
        orderType: 'lab',
        status: { in: ['placed', 'released', 'in_progress'] },
        details: { path: ['collection_assigned_to'], equals: 'nurse' },
      },
      include: {
        patient: { select: { id: true, patientNo: true, fullName: true } },
        encounter: { select: { id: true, currentBed: { select: { id: true, code: true } } } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.task.findMany({
      where: { hospitalId, taskType: 'sample_collection', status: { in: OPEN_STATUSES }, encounterId: { in: encounterIds } },
      include: {
        patient: { select: { id: true, patientNo: true, fullName: true } },
        encounter: { select: { id: true, currentBed: true } },
      },
      orderBy: { dueAt: 'asc' },
    }),
  ]);

  return {
    orders: orders
      .filter((o) => !sampleDetails(o.details).sentAt)
      .map((o) => {
        const d = sampleDetails(o.details);
        return {
          serviceOrderId: o.id,
          serviceName: o.serviceName,
          priority: o.priority,
          status: d.collectedAt ? 'collected' : 'to_collect',
          collectedAt: d.collectedAt,
          specimenBarcode: d.raw.specimen_barcode ?? null,
          patient: o.patient,
          bed: o.encounter.currentBed?.code ?? null,
          encounterId: o.encounterId,
        };
      }),
    tasks,
  };
}

/**
 * Collects specimen sample by service order ID: identity confirmed, barcode attached, collected time recorded.
 */
export async function collectSampleByOrder(
  hospitalId: string,
  serviceOrderId: string,
  userId: string,
  input: CollectSampleByOrderInput,
) {
  const order = await prisma.serviceOrder.findFirst({ where: { id: serviceOrderId, hospitalId }, select: { patientId: true } });
  if (!order) throw httpError(404, 'NOT_FOUND', 'Order not found');

  await verifyPatientIdentity(
    hospitalId,
    order.patientId,
    userId,
    { identityMethod: input.identityMethod as any, scannedValue: input.scannedWristbandValue ?? input.scannedValue },
    'sample_collection',
  );

  const { collectedAt } = await recordCollection(hospitalId, serviceOrderId, userId, input);

  // The linked collection task, if any, is done
  await prisma.task.updateMany({
    where: { hospitalId, serviceOrderId, taskType: 'sample_collection', status: { in: OPEN_STATUSES } },
    data: { status: 'done', completedAt: collectedAt },
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.sample.collected',
    module: 'nurse',
    entityId: serviceOrderId,
    newValues: { specimenBarcode: input.specimenBarcode, identityMethod: input.identityMethod },
  });

  return {
    success: true,
    serviceOrderId,
    specimenBarcode: input.specimenBarcode,
    collectedAt,
  };
}

/**
 * Marks specimen sample as sent to the laboratory (only after it was collected, once).
 */
export async function markSampleSentByOrder(
  hospitalId: string,
  serviceOrderId: string,
  userId: string,
) {
  const sOrder = await prisma.serviceOrder.findFirst({ where: { id: serviceOrderId, hospitalId } });
  if (!sOrder) throw httpError(404, 'NOT_FOUND', 'Order not found');
  const d = sampleDetails(sOrder.details);
  if (!d.collectedAt) throw httpError(409, 'SAMPLE_NOT_COLLECTED', 'Sample has not been collected yet');
  if (d.sentAt) throw httpError(409, 'SAMPLE_ALREADY_SENT', 'Sample has already been sent to the laboratory');

  const now = new Date();
  await prisma.serviceOrder.update({
    where: { id: sOrder.id },
    data: { details: { ...d.raw, sent_to_lab_at: now.toISOString(), sent_by: userId } },
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.sample.sent_to_lab',
    module: 'nurse',
    entityId: serviceOrderId,
    newValues: { sentToLabAt: now },
  });

  return {
    success: true,
    serviceOrderId,
    sentToLabAt: now,
  };
}

/**
 * Escalates a nursing task: priority urgent and an alert up the escalation chain from the charge nurse.
 */
export async function escalateNursingTask(
  hospitalId: string,
  taskId: string,
  userId: string,
  reason?: string,
) {
  const task = await loadNurseTask(hospitalId, taskId);
  assertOpen(task);
  const why = reason || 'Immediate clinical attention required';

  const updated = await prisma.task.update({
    where: { id: task.id },
    data: {
      priority: 'urgent',
      comment: `Escalated by nurse: ${why}`,
    },
  });

  const alert = task.encounterId
    ? await createEscalatingAlert(hospitalId, {
        encounterId: task.encounterId,
        alertType: 'task_escalated',
        level: 2,
        message: `Task escalated: ${task.title}. ${why}`,
        window: 'nurse_to_doctor',
        startRole: 'charge_nurse',
        sourceType: 'task',
        sourceId: task.id,
        dedupe: true,
      })
    : null;

  await audit({
    userId,
    hospitalId,
    action: 'nurse.task.escalated',
    module: 'nurse',
    entityId: task.id,
    newValues: {
      taskNo: task.taskNo,
      priority: 'urgent',
      reason: why,
      alertId: alert?.id,
    },
  });

  return {
    success: true,
    taskId: updated.id,
    priority: 'urgent',
    alertId: alert?.id ?? null,
    escalatedAt: new Date(),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Recurring task occurrences (PART T5 "Tasks"): nursing_task service orders and care-plan interventions
// ─────────────────────────────────────────────────────────────────────────────

/** Hours between occurrences from order details (frequency_hours / frequency_minutes / "q4h" / "2-hourly") */
export function taskFrequencyHours(details: unknown, name?: string | null): number | null {
  const d = (details ?? {}) as Record<string, any>;
  if (Number(d.frequency_hours) > 0) return Number(d.frequency_hours);
  if (Number(d.frequency_minutes) > 0) return Number(d.frequency_minutes) / 60;
  const text = `${d.frequency ?? ''} ${name ?? ''}`.toLowerCase();
  const named: Record<string, number> = { od: 24, daily: 24, bd: 12, tds: 8, qid: 6, hourly: 1 };
  for (const [k, h] of Object.entries(named)) if (new RegExp(`\\b${k}\\b`).test(text)) return h;
  const q = /\bq\s*(\d+(?:\.\d+)?)\s*h/.exec(text) ?? /(\d+(?:\.\d+)?)\s*-?\s*(?:hourly|hrly|hours?\b)/.exec(text);
  return q ? Number(q[1]) : null;
}

function untilOf(details: unknown, start: Date): Date | null {
  const d = (details ?? {}) as Record<string, any>;
  if (d.until) {
    const u = new Date(d.until);
    return Number.isNaN(u.getTime()) ? null : u;
  }
  if (Number(d.duration_hours) > 0) return new Date(start.getTime() + Number(d.duration_hours) * HOUR);
  return null;
}

// Vitals monitoring orders are charted through the vitals schedule (vitals due list), not as tasks
function isVitalsMonitoring(order: { serviceCode: string; serviceName: string; details: unknown }) {
  const d = (order.details ?? {}) as Record<string, any>;
  if (['vitals', 'monitoring', 'vitals_monitoring'].includes(String(d.task ?? d.kind ?? '').toLowerCase())) return true;
  return /vital|monitor|obs\b|observation/i.test(`${order.serviceCode} ${order.serviceName}`);
}

/** Occurrence times anchored at `start` every `hours`, within [from, to], not after `until` */
function occurrences(start: Date, hours: number, from: Date, to: Date, until: Date | null): Date[] {
  const step = hours * HOUR;
  const out: Date[] = [];
  const first = Math.max(0, Math.ceil((from.getTime() - start.getTime()) / step));
  for (let k = first; ; k++) {
    const t = new Date(start.getTime() + k * step);
    if (t > to || (until && t > until) || out.length > 500) break;
    out.push(t);
  }
  return out;
}

/**
 * Creates the task occurrences due in the next 24 h for active nursing_task orders and recurring care-plan
 * interventions of in-bed patients. Idempotent: an occurrence is identified by its source and due time.
 */
export async function generateNursingTaskOccurrences(
  hospitalId: string,
  now: Date = new Date(),
  only: { carePlanNoteId?: string } = {},
): Promise<{ created: number }> {
  const horizon = new Date(now.getTime() + 24 * HOUR);
  const from = new Date(now.getTime() - HOUR); // the occurrence just due is still created
  type Planned = {
    encounterId: string;
    patientId: string;
    bedId: string | null;
    title: string;
    dueAt: Date;
    serviceOrderId?: string;
    carePlanNoteId?: string;
    sourceKey: string;
  };
  const planned: Planned[] = [];

  const encounters = await prisma.encounter.findMany({
    where: { hospitalId, status: { in: ['admitted', 'open', 'discharge_advised'] }, currentBedId: { not: null } },
    select: { id: true, patientId: true, currentBedId: true },
  });
  const encById = new Map(encounters.map((e) => [e.id, e]));
  const encIds = encounters.map((e) => e.id);

  if (!only.carePlanNoteId) {
    const orders = await prisma.serviceOrder.findMany({
      where: { hospitalId, orderType: 'nursing_task', encounterId: { in: encIds }, status: { notIn: ['cancelled', 'completed'] } },
      select: { id: true, encounterId: true, serviceCode: true, serviceName: true, details: true, createdAt: true },
    });
    for (const o of orders) {
      if (isVitalsMonitoring(o)) continue;
      const enc = encById.get(o.encounterId)!;
      const hours = taskFrequencyHours(o.details, o.serviceName);
      const until = untilOf(o.details, o.createdAt);
      const times = hours ? occurrences(o.createdAt, hours, from, horizon, until) : [o.createdAt];
      for (const dueAt of times) {
        planned.push({
          encounterId: enc.id,
          patientId: enc.patientId,
          bedId: enc.currentBedId,
          title: o.serviceName.slice(0, 200),
          dueAt,
          serviceOrderId: o.id,
          sourceKey: `order:${o.id}`,
        });
      }
    }
  }

  const plans = await prisma.clinicalNote.findMany({
    where: {
      hospitalId,
      noteType: 'care_plan',
      ...(only.carePlanNoteId ? { id: only.carePlanNoteId } : { encounterId: { in: encIds } }),
    },
    select: { id: true, encounterId: true, patientId: true, content: true, writtenAt: true },
  });
  for (const plan of plans) {
    const enc = encById.get(plan.encounterId);
    if (!enc) continue;
    const problems = (((plan.content ?? {}) as any).problems ?? []) as Array<{ interventions?: Intervention[] }>;
    problems.forEach((p, pi) =>
      (p.interventions ?? []).forEach((i, ii) => {
        if (typeof i === 'string' || !i.frequencyHours || i.frequencyHours <= 0) return;
        const until = i.until ? new Date(i.until) : null;
        for (const dueAt of occurrences(plan.writtenAt, i.frequencyHours, from, horizon, until)) {
          planned.push({
            encounterId: enc.id,
            patientId: enc.patientId,
            bedId: enc.currentBedId,
            title: i.text.slice(0, 200),
            dueAt,
            carePlanNoteId: plan.id,
            sourceKey: `care_plan:${plan.id}:${pi}:${ii}`,
          });
        }
      }),
    );
  }
  if (planned.length === 0) return { created: 0 };

  // Existing occurrences of these sources in the window (identified by details.occurrence_key)
  const existing = await prisma.task.findMany({
    where: {
      hospitalId,
      taskType: 'nursing',
      dueAt: { gte: new Date(from.getTime() - HOUR), lte: horizon },
      OR: [
        { serviceOrderId: { in: planned.filter((p) => p.serviceOrderId).map((p) => p.serviceOrderId!) } },
        { carePlanNoteId: { in: planned.filter((p) => p.carePlanNoteId).map((p) => p.carePlanNoteId!) } },
      ],
    },
    select: { details: true, dueAt: true, serviceOrderId: true, title: true },
  });
  const seen = new Set(
    existing.map((t) => String(((t.details ?? {}) as any).occurrence_key ?? `order:${t.serviceOrderId}@${t.dueAt?.toISOString()}`)),
  );
  // One-off orders (no frequency) are created once, whatever their due time
  const oneOffDone = new Set(existing.filter((t) => t.serviceOrderId).map((t) => `order:${t.serviceOrderId}`));

  let created = 0;
  for (const p of planned) {
    const key = `${p.sourceKey}@${p.dueAt.toISOString()}`;
    if (seen.has(key)) continue;
    if (p.serviceOrderId && p.dueAt < from && oneOffDone.has(p.sourceKey)) continue;
    if (p.serviceOrderId && p.dueAt < from) {
      // a one-off order older than the window: create it once only
      const any = await prisma.task.count({ where: { hospitalId, serviceOrderId: p.serviceOrderId, taskType: 'nursing' } });
      if (any > 0) continue;
    }
    seen.add(key);
    await prisma.task.create({
      data: {
        hospitalId,
        taskNo: await getNextSequenceNumber(hospitalId, 'task'),
        taskType: 'nursing',
        title: p.title,
        priority: 'normal',
        encounterId: p.encounterId,
        patientId: p.patientId,
        serviceOrderId: p.serviceOrderId ?? null,
        carePlanNoteId: p.carePlanNoteId ?? null,
        assignedUserId: await nurseForBedAt(hospitalId, p.bedId, p.dueAt),
        dueAt: p.dueAt,
        details: { occurrence_key: key, source: p.serviceOrderId ? 'nursing_task_order' : 'care_plan' },
        status: 'pending',
      },
    });
    created++;
  }

  if (created) {
    await audit({
      hospitalId,
      action: 'nurse.task.occurrences_generated',
      module: 'nurse',
      newValues: { created },
    });
  }
  return { created };
}
