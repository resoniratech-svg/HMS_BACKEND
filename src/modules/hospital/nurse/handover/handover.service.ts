import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { FACTORY_HOSPITAL_DEFAULTS } from '../../../../config/hospitalDefaults';
import { createNotification } from '../../notifications/notifications.service';
import { verifyAndConsumeSecondPersonToken } from '../common/secondPersonToken';
import { getCurrentShift } from '../common/clinicalSettings';
import { evaluateNurseAccess, NURSE_ROSTER_GROUPS } from '../common/nurseAccess';
import {
  CreateHandoverInput,
  AcknowledgeHandoverInput,
  CloseShiftInput,
} from './handover.schemas';

const HOUR = 3600000;
const FULL_VITALS = ['temp', 'pulse', 'bp_sys', 'bp_dia', 'rr', 'spo2', 'o2_support', 'avpu', 'gcs', 'sugar'];
const IN_BED = ['admitted', 'open', 'discharge_advised'];

function httpError(status: number, code: string, message: string, details?: unknown) {
  return Object.assign(new Error(message), { status, code, ...(details ? { details } : {}) });
}

/** hospital_settings 'shifts': acknowledgement window and handover overlap, in minutes */
async function shiftSettings(hospitalId: string) {
  const row = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'shifts' } },
  });
  const value = { ...FACTORY_HOSPITAL_DEFAULTS.shifts, ...((row?.value ?? {}) as Record<string, any>) };
  return {
    ackMinutes: Number(value.handover_ack_timeout_minutes) > 0 ? Number(value.handover_ack_timeout_minutes) : 15,
    overlapMinutes: Number(value.handover_overlap_minutes) >= 0 ? Number(value.handover_overlap_minutes) : 30,
  };
}

/** The nurse's current assignments (all wards, or one) */
async function currentAssignments(hospitalId: string, nurseUserId: string, now: Date, wardId?: string) {
  return prisma.nurseAssignment.findMany({
    where: {
      hospitalId,
      nurseUserId,
      status: 'active',
      validFrom: { lte: now },
      validTo: { gte: now },
      ...(wardId ? { wardId } : {}),
    },
    orderBy: { validFrom: 'asc' },
  });
}

async function encountersInBeds(hospitalId: string, bedIds: string[]) {
  if (bedIds.length === 0) return [];
  return prisma.encounter.findMany({
    where: { hospitalId, status: { in: IN_BED }, currentBedId: { in: bedIds } },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, dob: true, gender: true, allergies: true } },
      currentBed: { select: { id: true, code: true, name: true } },
      diagnoses: { where: { status: 'active' }, select: { text: true, isPrimary: true } },
    },
  });
}

/**
 * Everything the incoming nurse needs for one patient (PART C2 / Module 26), from the record, not from the client.
 */
async function patientSnapshot(hospitalId: string, enc: Awaited<ReturnType<typeof encountersInBeds>>[number], shiftStart: Date, now: Date) {
  const in4h = new Date(now.getTime() + 4 * HOUR);
  const [vitals, ews, pain, io, devices, dosesDue, dosesMissed, tasks, results, notes] = await Promise.all([
    prisma.observation.findMany({
      where: { hospitalId, encounterId: enc.id, status: 'valid', obsType: { in: FULL_VITALS } },
      orderBy: { recordedAt: 'desc' },
      take: 60,
      select: { obsType: true, valueNum: true, valueText: true, unit: true, recordedAt: true },
    }),
    prisma.observation.findFirst({
      where: { hospitalId, encounterId: enc.id, status: 'valid', obsType: 'ews' },
      orderBy: { recordedAt: 'desc' },
      select: { valueNum: true, valueText: true, recordedAt: true },
    }),
    prisma.observation.findFirst({
      where: { hospitalId, encounterId: enc.id, status: 'valid', obsType: 'pain' },
      orderBy: { recordedAt: 'desc' },
      select: { valueNum: true, recordedAt: true },
    }),
    prisma.observation.groupBy({
      by: ['obsType'],
      where: { hospitalId, encounterId: enc.id, status: 'valid', obsType: { in: ['intake', 'output'] }, recordedAt: { gte: shiftStart } },
      _sum: { valueNum: true },
    }),
    prisma.patientDevice.findMany({
      where: { hospitalId, encounterId: enc.id, status: 'active' },
      select: { id: true, deviceType: true, site: true, insertedAt: true, reviewDueAt: true },
    }),
    prisma.medicationAdministration.findMany({
      where: { hospitalId, encounterId: enc.id, status: 'due', dueAt: { gte: now, lte: in4h } },
      include: { medicationOrder: { select: { name: true, dose: true, route: true } } },
      orderBy: { dueAt: 'asc' },
    }),
    prisma.medicationAdministration.findMany({
      where: {
        hospitalId,
        encounterId: enc.id,
        dueAt: { gte: shiftStart, lt: now },
        OR: [{ status: { in: ['missed', 'held', 'refused', 'not_given'] } }, { status: 'due' }],
      },
      include: { medicationOrder: { select: { name: true, dose: true } } },
      orderBy: { dueAt: 'asc' },
    }),
    prisma.task.findMany({
      where: { hospitalId, encounterId: enc.id, status: { in: ['pending', 'in_progress', 'reopened'] } },
      select: { id: true, title: true, dueAt: true, carriedOverCount: true, notDoneReason: true },
      orderBy: [{ carriedOverCount: 'desc' }, { dueAt: 'asc' }],
    }),
    prisma.serviceOrder.findMany({
      where: {
        hospitalId,
        encounterId: enc.id,
        status: { notIn: ['cancelled'] },
        OR: [{ resultStatus: { in: ['none', 'preliminary'] }, status: { not: 'completed' } }, { resultStatus: { in: ['final', 'amended'] }, reviewedAt: null }],
      },
      select: { id: true, orderType: true, serviceName: true, resultStatus: true, resultReadyAt: true },
    }),
    prisma.clinicalNote.findMany({
      where: { hospitalId, encounterId: enc.id, writtenAt: { gte: shiftStart } },
      select: { id: true, noteType: true, authorRole: true, writtenAt: true, freeText: true },
      orderBy: { writtenAt: 'asc' },
    }),
  ]);

  // Latest value of each vital type
  const latestVitals: Record<string, { value: number | string | null; unit: string | null; at: Date }> = {};
  for (const v of vitals) {
    if (latestVitals[v.obsType]) continue;
    latestVitals[v.obsType] = {
      value: v.valueNum !== null ? Number(v.valueNum) : v.valueText,
      unit: v.unit,
      at: v.recordedAt,
    };
  }
  const intake = Number(io.find((x) => x.obsType === 'intake')?._sum.valueNum ?? 0);
  const output = Number(io.find((x) => x.obsType === 'output')?._sum.valueNum ?? 0);

  return {
    vitals: latestVitals,
    ews: ews ? { score: ews.valueNum !== null ? Number(ews.valueNum) : null, risk: ews.valueText, at: ews.recordedAt } : null,
    pain: pain ? { score: pain.valueNum !== null ? Number(pain.valueNum) : null, at: pain.recordedAt } : null,
    intakeOutput: { intakeMl: intake, outputMl: output, balanceMl: intake - output, since: shiftStart },
    lines: devices,
    dosesDueNext4h: dosesDue.map((d) => ({
      id: d.id,
      drug: d.medicationOrder?.name ?? null,
      dose: d.medicationOrder?.dose ?? null,
      route: d.medicationOrder?.route ?? null,
      dueAt: d.dueAt,
    })),
    dosesMissedInShift: dosesMissed.map((d) => ({
      id: d.id,
      drug: d.medicationOrder?.name ?? null,
      dueAt: d.dueAt,
      status: d.status,
      reason: d.reason ?? null,
    })),
    pendingTasks: tasks,
    pendingResults: results,
    notesSinceShiftStart: notes.map((n) => ({
      id: n.id,
      noteType: n.noteType,
      authorRole: n.authorRole,
      writtenAt: n.writtenAt,
      summary: n.freeText?.slice(0, 300) ?? null,
    })),
  };
}

function sbarText(enc: Awaited<ReturnType<typeof encountersInBeds>>[number], snap: Awaited<ReturnType<typeof patientSnapshot>>) {
  const primary = enc.diagnoses.find((d) => d.isPrimary) ?? enc.diagnoses[0];
  const v = snap.vitals;
  const vitalsLine = ['temp', 'pulse', 'bp_sys', 'rr', 'spo2']
    .filter((k) => v[k])
    .map((k) => (k === 'bp_sys' && v.bp_dia ? `BP ${v.bp_sys.value}/${v.bp_dia.value}` : `${k} ${v[k].value}`))
    .join(', ');
  return {
    situation: `${primary?.text ?? 'Diagnosis under evaluation'}; ${enc.status === 'discharge_advised' ? 'discharge advised' : 'admitted'}.`,
    background: `Admitted ${enc.admittedAt ? enc.admittedAt.toISOString().slice(0, 10) : 'recently'}.${enc.patient.allergies ? ` Allergies: ${JSON.stringify(enc.patient.allergies)}.` : ''}`,
    assessment:
      `${vitalsLine || 'No vitals this shift'}${snap.ews?.score !== null && snap.ews ? `; EWS ${snap.ews.score}` : ''}` +
      `${snap.pain?.score !== null && snap.pain ? `; pain ${snap.pain.score}/10` : ''}; I/O ${snap.intakeOutput.intakeMl}/${snap.intakeOutput.outputMl} ml.`,
    recommendation:
      `${snap.dosesDueNext4h.length} dose(s) due in 4 h, ${snap.dosesMissedInShift.length} missed/held this shift, ` +
      `${snap.pendingTasks.length} task(s) pending, ${snap.pendingResults.length} result(s) pending.`,
  };
}

/**
 * Pre-filled SBAR handover for the nurse's current patients (PART C2): one entry per assigned patient with the
 * record snapshot; the nurse edits the SBAR text and family concerns, then submits.
 */
export async function getDraftHandover(
  hospitalId: string,
  nurseUserId: string,
  shiftName?: string,
) {
  const now = new Date();
  const shift = await getCurrentShift(hospitalId, now);
  const assignments = await currentAssignments(hospitalId, nurseUserId, now);
  const bedIds = [...new Set(assignments.flatMap((a) => a.bedIds))];
  const encounters = await encountersInBeds(hospitalId, bedIds);

  const draftPatients = [];
  for (const enc of encounters) {
    const snapshot = await patientSnapshot(hospitalId, enc, shift.start, now);
    draftPatients.push({
      patientId: enc.patientId,
      encounterId: enc.id,
      patientName: enc.patient.fullName,
      patientNo: enc.patient.patientNo,
      bedName: enc.currentBed?.code ?? enc.currentBed?.name ?? 'Unassigned',
      ...sbarText(enc, snapshot),
      familyConcerns: '',
      pendingTasksCount: snapshot.pendingTasks.length,
      dosesDueCount: snapshot.dosesDueNext4h.length,
      snapshot,
    });
  }

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.handover_draft_opened',
    newValues: { patients: draftPatients.length },
  });

  return {
    shiftName: shiftName || assignments[0]?.shiftName || shift.name,
    shiftStart: shift.start,
    shiftEnd: shift.end,
    wardId: assignments[0]?.wardId ?? null,
    wardIds: [...new Set(assignments.map((a) => a.wardId))],
    patientCount: draftPatients.length,
    draftPatients,
  };
}

/**
 * Submit the SBAR shift handover: every entry must be a patient the nurse may see; the server attaches the record
 * snapshot and per-patient acknowledgement flags; the acknowledgement window comes from settings.
 */
export async function createHandover(
  hospitalId: string,
  nurseUserId: string,
  input: CreateHandoverInput,
) {
  const now = new Date();
  const shift = await getCurrentShift(hospitalId, now);
  const { ackMinutes } = await shiftSettings(hospitalId);

  if (input.toUserId) {
    if (input.toUserId === nurseUserId) throw httpError(400, 'VALIDATION_ERROR', 'Handover cannot be given to yourself');
    const to = await prisma.user.findFirst({ where: { id: input.toUserId, hospitalId, status: 'active', role: 'nurse' } });
    if (!to) throw httpError(400, 'VALIDATION_ERROR', 'Incoming nurse must be an active nurse');
  }

  const seen = new Set<string>();
  const patients = [];
  for (const p of input.content.patients) {
    if (seen.has(p.patientId)) throw httpError(400, 'VALIDATION_ERROR', 'A patient appears twice in the handover');
    seen.add(p.patientId);
    const access = await evaluateNurseAccess(hospitalId, nurseUserId, { patientId: p.patientId, encounterId: p.encounterId });
    if (!access.allowed || !access.encounterId) {
      throw httpError(403, 'NO_PATIENT_ACCESS', 'Handover can only include patients you care for', { patientId: p.patientId });
    }
    const enc = await prisma.encounter.findFirst({
      where: { id: access.encounterId, hospitalId },
      include: {
        patient: { select: { id: true, patientNo: true, fullName: true, dob: true, gender: true, allergies: true } },
        currentBed: { select: { id: true, code: true, name: true } },
        diagnoses: { where: { status: 'active' }, select: { text: true, isPrimary: true } },
      },
    });
    const snapshot = enc ? await patientSnapshot(hospitalId, enc, shift.start, now) : null;
    patients.push({
      patientId: p.patientId,
      encounterId: access.encounterId,
      patientName: enc?.patient.fullName ?? p.patientName,
      patientNo: enc?.patient.patientNo ?? p.patientNo,
      bedName: enc?.currentBed?.code ?? p.bedName ?? null,
      situation: p.situation,
      background: p.background ?? '',
      assessment: p.assessment,
      recommendation: p.recommendation,
      familyConcerns: p.familyConcerns ?? '',
      snapshot,
      acknowledged: false,
      acknowledgedBy: null,
      acknowledgedAt: null,
    });
  }

  let wardIds = input.wardIds;
  if (!wardIds.length) {
    wardIds = [...new Set((await currentAssignments(hospitalId, nurseUserId, now)).map((a) => a.wardId))];
  }
  const ackDueAt = new Date(now.getTime() + ackMinutes * 60000);

  const handover = await prisma.handover.create({
    data: {
      hospitalId,
      scope: 'nurse_shift',
      fromUserId: nurseUserId,
      toUserId: input.toUserId ?? null,
      wardIds,
      shiftName: input.shiftName,
      shiftDate: input.shiftDate ? new Date(input.shiftDate) : new Date(`${new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10)}T00:00:00Z`),
      content: { patients, shiftStart: shift.start.toISOString(), shiftEnd: shift.end.toISOString() } as any,
      status: 'pending',
      ackDueAt,
    },
  });

  if (input.toUserId) {
    await createNotification(hospitalId, input.toUserId, {
      type: 'NURSE_HANDOVER_RECEIVED',
      title: 'Shift handover to acknowledge',
      body: `${patients.length} patient(s) handed over to you for ${input.shiftName}. Acknowledge within ${ackMinutes} minutes.`,
      data: { handoverId: handover.id },
    }).catch(() => {});
  }

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.handover_submitted',
    entityId: handover.id,
    newValues: { shiftName: input.shiftName, patientsCount: patients.length, toUserId: input.toUserId ?? null, ackDueAt },
  });

  return {
    success: true,
    message: 'Shift handover submitted successfully.',
    handover: {
      id: handover.id,
      shiftName: handover.shiftName,
      status: handover.status,
      ackDueAt: handover.ackDueAt,
      createdAt: handover.createdAt,
      patientsCount: patients.length,
    },
  };
}

/** Wards the user works in now (assignments, rosters) and whether she is a charge nurse / superintendent there */
async function userWardRoles(hospitalId: string, userId: string, now: Date) {
  const [assignments, rosters] = await Promise.all([
    currentAssignments(hospitalId, userId, now),
    prisma.dutyRoster.findMany({
      where: { hospitalId, userId, status: 'published', absent: false, startsAt: { lte: now }, endsAt: { gte: now } },
      select: { roleGroup: true, wardIds: true },
    }),
  ]);
  const superintendent = rosters.some((r) => (NURSE_ROSTER_GROUPS.superintendent as readonly string[]).includes(r.roleGroup));
  return {
    wardIds: new Set([...assignments.map((a) => a.wardId), ...rosters.flatMap((r) => r.wardIds)]),
    chargeWardIds: new Set(rosters.filter((r) => r.roleGroup === 'charge_nurse').flatMap((r) => r.wardIds)),
    superintendent,
  };
}

/**
 * Handovers waiting for this nurse: addressed to her, or to nobody on a ward she works in now.
 */
export async function getPendingHandovers(hospitalId: string, userId?: string) {
  const now = new Date();
  const whereClause: any = {
    hospitalId,
    scope: 'nurse_shift',
    status: { in: ['pending', 'escalated'] },
  };
  if (userId) {
    const roles = await userWardRoles(hospitalId, userId, now);
    const wards = [...new Set([...roles.wardIds, ...roles.chargeWardIds])];
    whereClause.fromUserId = { not: userId };
    whereClause.OR = [
      { toUserId: userId },
      ...(wards.length ? [{ toUserId: null, wardIds: { hasSome: wards } }] : []),
      ...(roles.chargeWardIds.size ? [{ wardIds: { hasSome: [...roles.chargeWardIds] } }] : []),
    ];
  }

  const handovers = await prisma.handover.findMany({
    where: whereClause,
    include: {
      fromUser: { select: { name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return handovers.map((h) => ({
    id: h.id,
    fromNurse: h.fromUser.name,
    toUserId: h.toUserId,
    shiftName: h.shiftName,
    shiftDate: h.shiftDate,
    status: h.status,
    content: h.content,
    ackDueAt: h.ackDueAt,
    isOverdue: !!h.ackDueAt && h.ackDueAt < now,
    createdAt: h.createdAt,
  }));
}

/**
 * Incoming nurse (or the ward's charge nurse) acknowledges patients of a handover; the handover is acknowledged
 * when every patient is.
 */
export async function acknowledgeHandover(
  hospitalId: string,
  userId: string,
  handoverId: string,
  input: AcknowledgeHandoverInput,
) {
  const handover = await prisma.handover.findFirst({
    where: { id: handoverId, hospitalId, scope: 'nurse_shift' },
  });
  if (!handover) throw httpError(404, 'NOT_FOUND', 'Handover not found');
  if (handover.status === 'acknowledged') throw httpError(409, 'ALREADY_ACKNOWLEDGED', 'Handover is already acknowledged');
  if (handover.fromUserId === userId) throw httpError(403, 'FORBIDDEN', 'You cannot acknowledge your own handover');

  const now = new Date();
  const roles = await userWardRoles(hospitalId, userId, now);
  const isCharge = roles.superintendent || handover.wardIds.some((w) => roles.chargeWardIds.has(w));
  const isIncoming = handover.toUserId
    ? handover.toUserId === userId
    : handover.wardIds.some((w) => roles.wardIds.has(w));
  if (!isIncoming && !isCharge) {
    throw httpError(403, 'FORBIDDEN', 'Only the incoming nurse or the charge nurse can acknowledge this handover');
  }

  const content = (handover.content ?? {}) as Record<string, any>;
  const patients: any[] = Array.isArray(content.patients) ? content.patients : [];
  const targets = input.patientIds?.length ? new Set(input.patientIds) : null;
  if (targets) {
    const unknown = [...targets].filter((id) => !patients.some((p) => p.patientId === id));
    if (unknown.length) throw httpError(400, 'VALIDATION_ERROR', 'Patient is not part of this handover', { patientIds: unknown });
  }
  for (const p of patients) {
    if (p.acknowledged || (targets && !targets.has(p.patientId))) continue;
    p.acknowledged = true;
    p.acknowledgedBy = userId;
    p.acknowledgedAt = now.toISOString();
  }
  const complete = patients.every((p) => p.acknowledged);

  const res = await prisma.handover.updateMany({
    where: { id: handover.id, hospitalId, status: { not: 'acknowledged' } },
    data: {
      content: { ...content, patients, remarks: input.remarks ?? content.remarks ?? null },
      ...(complete ? { status: 'acknowledged', acknowledgedBy: userId, acknowledgedAt: now } : {}),
    },
  });
  if (res.count === 0) throw httpError(409, 'ALREADY_ACKNOWLEDGED', 'Handover is already acknowledged');

  if (complete) {
    // Overdue-acknowledgement alerts for it are settled
    await prisma.alert.updateMany({
      where: { hospitalId, sourceType: 'handover', sourceId: handover.id, status: { in: ['open', 'escalated'] } },
      data: { status: 'resolved', acknowledgedBy: userId, acknowledgedAt: now },
    });
  }

  await audit({
    hospitalId,
    userId,
    module: 'nurse',
    action: complete ? 'nurse.handover_acknowledged' : 'nurse.handover_patients_acknowledged',
    entityId: handover.id,
    newValues: {
      acknowledgedPatients: patients.filter((p) => p.acknowledgedBy === userId && p.acknowledgedAt === now.toISOString()).map((p) => p.patientId),
      complete,
      asChargeNurse: !isIncoming,
      remarks: input.remarks,
    },
  });

  return {
    success: true,
    message: complete ? 'Handover acknowledged successfully.' : 'Patients acknowledged.',
    handover: {
      id: handover.id,
      status: complete ? 'acknowledged' : handover.status,
      acknowledgedAt: complete ? now : null,
      patients: patients.map((p) => ({ patientId: p.patientId, acknowledged: p.acknowledged, acknowledgedAt: p.acknowledgedAt })),
    },
  };
}

/**
 * Nurse shift handovers past their acknowledgement deadline (for the handover-ack job).
 * Carries both the agreed fields and the handover row fields the job reads (id, shiftName, ackDueAt, wardIds).
 */
export async function listOverdueHandoverAcks(
  hospitalId: string,
  now: Date = new Date(),
): Promise<Array<{
  handoverId: string;
  fromUserId: string;
  toUserId: string | null;
  wardId: string | null;
  dueAt: Date;
  id: string;
  shiftName: string | null;
  ackDueAt: Date;
  wardIds: string[];
  encounterId: string | null;
}>> {
  const rows = await prisma.handover.findMany({
    where: { hospitalId, scope: 'nurse_shift', status: { in: ['pending', 'escalated'] }, ackDueAt: { lt: now } },
    select: { id: true, fromUserId: true, toUserId: true, wardIds: true, ackDueAt: true, shiftName: true, encounterId: true },
    orderBy: { ackDueAt: 'asc' },
  });
  return rows.map((h) => ({
    handoverId: h.id,
    fromUserId: h.fromUserId,
    toUserId: h.toUserId,
    wardId: h.wardIds[0] ?? null,
    dueAt: h.ackDueAt!,
    id: h.id,
    shiftName: h.shiftName,
    ackDueAt: h.ackDueAt!,
    wardIds: h.wardIds,
    encounterId: h.encounterId,
  }));
}

/**
 * Outgoing nurse closes her shift on a ward (PART C2, H6). Blocked while any of HER patients has an open
 * level ≥ 2 alert, or while no submitted handover covers all of them (409 HANDOVER_REQUIRED). A charge nurse
 * rostered on the ward can override with a confirmation token and a reason. Her assignments there end.
 */
export async function closeShift(
  hospitalId: string,
  userId: string,
  input: CloseShiftInput,
) {
  const now = new Date();
  const shift = await getCurrentShift(hospitalId, now);
  const { overlapMinutes } = await shiftSettings(hospitalId);
  const assignments = await currentAssignments(hospitalId, userId, now, input.wardId);
  const bedIds = [...new Set(assignments.flatMap((a) => a.bedIds))];
  const encounters = bedIds.length
    ? await prisma.encounter.findMany({
        where: { hospitalId, status: { in: IN_BED }, currentBedId: { in: bedIds } },
        select: { id: true, patientId: true },
      })
    : [];

  const openCriticalAlerts = encounters.length
    ? await prisma.alert.findMany({
        where: {
          hospitalId,
          encounterId: { in: encounters.map((e) => e.id) },
          level: { gte: 2 },
          status: { in: ['open', 'escalated'] },
        },
        select: { id: true, alertType: true, level: true, encounterId: true },
      })
    : [];

  // A handover submitted this shift (or in the overlap before it) must cover every patient she has
  const handovers = encounters.length
    ? await prisma.handover.findMany({
        where: {
          hospitalId,
          scope: 'nurse_shift',
          fromUserId: userId,
          createdAt: { gte: new Date(shift.start.getTime() - overlapMinutes * 60000) },
        },
        select: { id: true, content: true },
      })
    : [];
  const handedOver = new Set(
    handovers.flatMap((h) => (((h.content ?? {}) as any).patients ?? []).map((p: any) => p.patientId as string)),
  );
  const notHandedOver = encounters.filter((e) => !handedOver.has(e.patientId)).map((e) => e.patientId);

  let override: { secondUserId: string } | null = null;
  if (openCriticalAlerts.length > 0 || notHandedOver.length > 0) {
    if (!input.chargeOverrideToken) {
      if (notHandedOver.length > 0) {
        throw httpError(409, 'HANDOVER_REQUIRED', `Submit the handover for ${notHandedOver.length} patient(s) before closing the shift.`, {
          patientIds: notHandedOver,
        });
      }
      throw httpError(
        409,
        'OPEN_CRITICAL_ALERTS',
        `Shift closure blocked. ${openCriticalAlerts.length} critical alert(s) on your patients remain open. Charge nurse override required.`,
        { alertIds: openCriticalAlerts.map((a) => a.id) },
      );
    }
    if (!input.overrideReason || input.overrideReason.trim().length < 5) {
      throw httpError(400, 'REASON_REQUIRED', 'A charge nurse override needs a reason');
    }
    override = verifyAndConsumeSecondPersonToken(input.chargeOverrideToken, hospitalId, userId);
    const roles = await userWardRoles(hospitalId, override.secondUserId, now);
    if (!roles.superintendent && !roles.chargeWardIds.has(input.wardId)) {
      throw httpError(403, 'NOT_CHARGE_NURSE', 'The override must come from the charge nurse rostered on this ward');
    }
  }

  if (assignments.length) {
    await prisma.nurseAssignment.updateMany({
      where: { id: { in: assignments.map((a) => a.id) } },
      data: { status: 'ended', validTo: now },
    });
  }

  await audit({
    hospitalId,
    userId,
    module: 'nurse',
    action: override ? 'nurse.shift_closed_override' : 'nurse.shift_closed',
    entityId: input.wardId,
    newValues: {
      wardId: input.wardId,
      overrideUsed: !!override,
      overrideBy: override?.secondUserId ?? null,
      overrideReason: override ? input.overrideReason : null,
      openCriticalAlertsCount: openCriticalAlerts.length,
      patientsWithoutHandover: notHandedOver.length,
      assignmentsEnded: assignments.length,
    },
  });

  return {
    success: true,
    message: 'Shift closed successfully.',
    wardId: input.wardId,
    closedAt: now,
    assignmentsEnded: assignments.length,
    overrideBy: override?.secondUserId ?? null,
  };
}
