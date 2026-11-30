import { prisma } from '../../../../db/prisma';
import { createEncounterCore, updateEncounterStatusCore } from '../../core/encounters.core';
import { audit } from '../../../../utils/audit';

function getTodayBounds() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

/**
 * Masks patient full name for privacy display on TV boards or VIP protection
 */
export function maskName(fullName: string): string {
  if (!fullName) return '***';
  const parts = fullName.trim().split(/\s+/);
  return parts
    .map((p) => (p.length <= 2 ? p[0] + '*' : p[0] + '*'.repeat(p.length - 2) + p[p.length - 1]))
    .join(' ');
}

/**
 * Issues walk-in queue token for instant OPD consultation (Module 4)
 */
export async function issueWalkinToken(
  hospitalId: string,
  input: {
    patientId: string;
    doctorId: string;
    departmentId?: string | null;
    branchId?: string | null;
    priority?: 'routine' | 'urgent' | 'emergency';
    visitKind?: 'new' | 'follow_up' | 'free_follow_up';
    counterRoom?: string;
    payer?: Record<string, any>;
    referral?: Record<string, any>;
  },
  actorId: string,
) {
  const doctor = await prisma.user.findFirstOrThrow({
    where: { id: input.doctorId, hospitalId, status: 'active' },
    select: { id: true, name: true, departmentId: true, employeeCode: true },
  });

  const { start, end } = getTodayBounds();

  // Compute doctor's next sequence token today
  const existingTokens = await prisma.encounter.count({
    where: {
      hospitalId,
      doctorUserId: input.doctorId,
      tokenNo: { not: null },
      createdAt: { gte: start, lt: end },
    },
  });

  const tokenNo = existingTokens + 1;

  // Calculate patients ahead in waiting queue
  const patientsAhead = await prisma.encounter.count({
    where: {
      hospitalId,
      doctorUserId: input.doctorId,
      queueStatus: 'waiting',
      createdAt: { gte: start, lt: end },
    },
  });

  const estimatedWaitMinutes = patientsAhead * 15;

  const encounter = await createEncounterCore(
    hospitalId,
    {
      patientId: input.patientId,
      encounterType: 'opd',
      branchId: input.branchId,
      departmentId: input.departmentId ?? doctor.departmentId,
      doctorUserId: input.doctorId,
      visitKind: input.visitKind ?? 'new',
      channel: 'walk_in',
      priority: input.priority ?? 'routine',
      queueStatus: 'waiting',
      payer: input.payer,
      referral: input.referral,
    },
    actorId,
  );

  // Set daily token number explicitly
  const updated = await prisma.encounter.update({
    where: { id: encounter.id },
    data: { tokenNo },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true, flags: true } },
      doctorUser: { select: { id: true, name: true, employeeCode: true } },
      department: { select: { id: true, code: true, name: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.queue.walkin_token_issued',
    module: 'opd',
    entityId: updated.id,
    newValues: {
      tokenNo,
      patientsAhead,
      counterRoom: input.counterRoom,
    },
  });

  return {
    encounter: updated,
    tokenNo,
    displayToken: `T-${String(tokenNo).padStart(3, '0')}`,
    patientsAhead,
    estimatedWaitMinutes,
  };
}

/**
 * Calls next patient in queue (priority aware: emergency > urgent > routine) (Module 4)
 */
export async function callNext(
  hospitalId: string,
  doctorId: string,
  counterRoom: string | undefined,
  actorId: string,
) {
  const { start, end } = getTodayBounds();

  // Find next waiting patient: emergency first, then urgent, then routine
  const candidates = await prisma.encounter.findMany({
    where: {
      hospitalId,
      doctorUserId: doctorId,
      queueStatus: 'waiting',
      createdAt: { gte: start, lt: end },
    },
    orderBy: [
      { arrivedAt: 'asc' },
      { tokenNo: 'asc' },
    ],
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, flags: true } },
      doctorUser: { select: { id: true, name: true } },
    },
  });

  if (candidates.length === 0) {
    return { hasPatient: false, message: 'No waiting patients in queue for this doctor' };
  }

  // Priority sort: emergency -> urgent -> routine
  const priorityOrder: Record<string, number> = { emergency: 1, urgent: 2, routine: 3 };
  candidates.sort((a, b) => {
    const pA = priorityOrder[a.priority || 'routine'] || 3;
    const pB = priorityOrder[b.priority || 'routine'] || 3;
    return pA - pB;
  });

  const nextPatient = candidates[0];

  const updated = await prisma.encounter.update({
    where: { id: nextPatient.id },
    data: {
      queueStatus: 'with_doctor',
      updatedBy: actorId,
    },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, flags: true } },
      doctorUser: { select: { id: true, name: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.queue.patient_called',
    module: 'opd',
    entityId: updated.id,
    newValues: { tokenNo: updated.tokenNo, counterRoom },
  });

  return {
    hasPatient: true,
    encounter: updated,
    counterRoom: counterRoom ?? 'Consultation Room',
  };
}

/**
 * Recalls current patient at desk
 */
export async function recallPatient(hospitalId: string, encounterId: string, actorId: string) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.queue.patient_recalled',
    module: 'opd',
    entityId: encounter.id,
    newValues: { tokenNo: encounter.tokenNo },
  });

  return { recalled: true, encounterId: encounter.id, tokenNo: encounter.tokenNo };
}

/**
 * Puts patient on hold (e.g. sent for vitals, X-Ray, blood test) (Module 4)
 */
export async function holdPatient(hospitalId: string, encounterId: string, reason: string | undefined, actorId: string) {
  const updated = await updateEncounterStatusCore(
    hospitalId,
    encounterId,
    { queueStatus: 'awaiting_results' },
    actorId,
  );

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.queue.patient_on_hold',
    module: 'opd',
    entityId: encounterId,
    newValues: { reason: reason ?? 'Sent for investigations/vitals' },
  });

  return updated;
}

/**
 * Resumes patient back to waiting queue
 */
export async function resumePatient(hospitalId: string, encounterId: string, actorId: string) {
  return updateEncounterStatusCore(
    hospitalId,
    encounterId,
    { queueStatus: 'waiting' },
    actorId,
  );
}

/**
 * Skips patient (absent when called)
 */
export async function skipPatient(hospitalId: string, encounterId: string, actorId: string) {
  return updateEncounterStatusCore(
    hospitalId,
    encounterId,
    { queueStatus: 'skipped' },
    actorId,
  );
}

/**
 * Starts consultation (moves from called to in_consult)
 */
export async function startConsult(hospitalId: string, encounterId: string, actorId: string) {
  return updateEncounterStatusCore(
    hospitalId,
    encounterId,
    { queueStatus: 'with_doctor' },
    actorId,
  );
}

/**
 * Completes consultation
 */
export async function completeConsult(hospitalId: string, encounterId: string, actorId: string) {
  return updateEncounterStatusCore(
    hospitalId,
    encounterId,
    {
      queueStatus: 'completed',
      status: 'closed',
    },
    actorId,
  );
}

/**
 * Live queue board for reception staff and doctor display (Module 4)
 */
export async function getLiveBoard(
  hospitalId: string,
  query: { doctorId?: string; departmentId?: string; branchId?: string },
) {
  const { start, end } = getTodayBounds();

  const where: any = {
    hospitalId,
    encounterType: 'opd',
    createdAt: { gte: start, lte: end },
    queueStatus: { in: ['waiting', 'with_doctor', 'awaiting_results', 'arrived'] },
  };

  if (query.doctorId) where.doctorUserId = query.doctorId;
  if (query.departmentId) where.departmentId = query.departmentId;
  if (query.branchId) where.branchId = query.branchId;

  const encounters = await prisma.encounter.findMany({
    where,
    orderBy: [{ arrivedAt: 'asc' }, { tokenNo: 'asc' }],
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, flags: true } },
      doctorUser: { select: { id: true, name: true, employeeCode: true } },
      department: { select: { id: true, code: true, name: true } },
    },
  });

  const inConsult = encounters.filter((e) => e.queueStatus === 'with_doctor');
  const called = inConsult;
  const waiting = encounters.filter((e) => e.queueStatus === 'waiting' || e.queueStatus === 'arrived');
  const onHold = encounters.filter((e) => e.queueStatus === 'awaiting_results' || e.queueStatus === 'vitals_done');

  return {
    date: start.toISOString().split('T')[0],
    summary: {
      totalActive: encounters.length,
      waitingCount: waiting.length,
      calledCount: called.length,
      inConsultCount: inConsult.length,
      onHoldCount: onHold.length,
    },
    inConsult,
    called,
    waiting,
    onHold,
  };
}

/**
 * Public TV display feed: sanitized for waiting-room screens (Module 4)
 * Returns ONLY token numbers, room numbers, and masked names.
 */
export async function getPublicDisplayFeed(
  hospitalId: string,
  query: { doctorId?: string; departmentId?: string; branchId?: string; room?: string },
) {
  const { start, end } = getTodayBounds();

  const where: any = {
    hospitalId,
    encounterType: 'opd',
    createdAt: { gte: start, lte: end },
    queueStatus: { in: ['waiting', 'with_doctor', 'arrived'] },
  };

  if (query.doctorId) where.doctorUserId = query.doctorId;
  if (query.departmentId) where.departmentId = query.departmentId;
  if (query.branchId) where.branchId = query.branchId;

  const encounters = await prisma.encounter.findMany({
    where,
    orderBy: [{ arrivedAt: 'asc' }, { tokenNo: 'asc' }],
    select: {
      tokenNo: true,
      queueStatus: true,
      priority: true,
      patient: { select: { fullName: true, flags: true } },
      doctorUser: { select: { name: true } },
      department: { select: { name: true } },
    },
  });

  const currentCalling = encounters
    .filter((e) => e.queueStatus === 'with_doctor')
    .map((e) => ({
      tokenNo: e.tokenNo,
      displayToken: `T-${String(e.tokenNo).padStart(3, '0')}`,
      maskedName: e.patient.flags.includes('vip') ? 'VIP Patient' : maskName(e.patient.fullName),
      doctorName: e.doctorUser?.name,
      room: query.room ?? 'Room 1',
      status: e.queueStatus,
    }));

  const upcomingWaiting = encounters
    .filter((e) => e.queueStatus === 'waiting' || e.queueStatus === 'arrived')
    .slice(0, 10)
    .map((e) => ({
      tokenNo: e.tokenNo,
      displayToken: `T-${String(e.tokenNo).padStart(3, '0')}`,
      maskedName: e.patient.flags.includes('vip') ? 'VIP Patient' : maskName(e.patient.fullName),
    }));

  return {
    updatedAt: new Date().toISOString(),
    currentCalling,
    upcomingWaiting,
    totalWaiting: upcomingWaiting.length,
  };
}
