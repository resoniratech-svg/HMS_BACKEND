import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { todayIst, addDays } from '../../../../utils/dates';
import { verifyAndConsumeSecondPersonToken } from '../common/secondPersonToken';
import { alertOnAbnormalVitals } from '../common/vitalsAlerts';
import { createEscalatingAlert } from '../../clinical/escalation/escalation.service';
import { createNotification } from '../../notifications/notifications.service';
import { consumeForPatient } from '../indents/consumables';
import {
  PreOpChecklistInput,
  WhoSafetyChecklistInput,
  OtCountsInput,
  LogImplantsAndTimesInput,
  OtConsumablesInput,
  PacuRecoveryAssessmentInput,
  RecoveryHandoverInput,
} from './ot.schemas';

function createError(message: string, status: number, code?: string, details?: Record<string, unknown>) {
  return Object.assign(new Error(message), { status, code: code || 'BAD_REQUEST', ...(details ? { details } : {}) });
}

const CLOSED_SURGERY = ['completed', 'cancelled', 'postponed'];

async function loadSurgery(hospitalId: string, surgeryId: string) {
  const surgery = await prisma.surgery.findFirst({
    where: { id: surgeryId, hospitalId },
    include: { patient: true, encounter: true },
  });
  if (!surgery) throw createError('Surgery not found', 404, 'NOT_FOUND');
  return surgery;
}

function assertOpen(surgery: { status: string }) {
  if (CLOSED_SURGERY.includes(surgery.status)) {
    throw createError(`Surgery is ${surgery.status}`, 409, 'SURGERY_CLOSED');
  }
}

/** Surgeon(s) from surgeries.team ([{ userId, role }], or the older { leadSurgeonId | surgeonUserId } object) */
function surgeonIds(team: unknown): string[] {
  if (team && !Array.isArray(team) && typeof team === 'object') {
    const t = team as Record<string, any>;
    return [t.leadSurgeonId ?? t.surgeonUserId ?? t.userId].filter(Boolean);
  }
  const members = Array.isArray(team) ? (team as any[]) : [];
  const surgeons = members.filter((m) => /surgeon/.test(String(m?.role ?? '')));
  return (surgeons.length ? surgeons : members.slice(0, 1)).map((m) => m.userId ?? m.user_id).filter(Boolean);
}

async function alertSurgeons(
  hospitalId: string,
  surgery: { id: string; patientId: string; encounterId: string; team: unknown },
  alertType: string,
  message: string,
) {
  const ids = surgeonIds(surgery.team);
  for (const userId of ids) {
    await prisma.alert.create({
      data: {
        hospitalId,
        patientId: surgery.patientId,
        encounterId: surgery.encounterId,
        alertType,
        level: 3,
        message,
        sourceType: 'surgery',
        sourceId: surgery.id,
        toUserId: userId,
        toRoleCode: 'primary_surgeon',
        ackDueAt: new Date(Date.now() + 5 * 60000),
        status: 'open',
      },
    });
    await createNotification(hospitalId, userId, {
      type: `ALERT_${alertType.toUpperCase()}`,
      title: 'OT safety alert',
      body: message,
      data: { surgeryId: surgery.id, encounterId: surgery.encounterId },
    }).catch(() => {});
  }
  return ids;
}

/**
 * Record Nursing Pre-Op Checklist (Module 14). Every required item must be confirmed; otherwise nothing is saved
 * and 409 CHECKLIST_INCOMPLETE lists the missing items. On completion surgeries.readiness.checklist_done is set.
 */
export async function recordPreOpChecklist(
  hospitalId: string,
  surgeryId: string,
  nurseUserId: string,
  userRole: string,
  input: PreOpChecklistInput,
) {
  const surgery = await loadSurgery(hospitalId, surgeryId);
  assertOpen(surgery);

  const required: Array<[string, boolean | undefined]> = [
    ['identityConfirmed', input.identityConfirmed],
    ['consentScanned', input.consentScanned],
    ['surgicalSiteMarked', input.surgicalSiteMarked],
    ['allergiesReviewed', input.allergiesReviewed],
    ['vitalSignsStable', input.vitalSignsStable],
    ['investigationsAvailable', input.investigationsAvailable],
    ['prosthesisRemoved', input.prosthesisRemoved],
    ['jewelleryRemoved', input.jewelleryRemoved],
    ['voidedOrCatheterized', input.voidedOrCatheterized],
    ['skinPrepDone', input.skinPrepDone],
    ['belongingsWithAttendant', input.belongingsWithAttendant],
  ];
  // Blood ordered for the surgery: it must be arranged and its consent signed
  if (surgery.bloodRequired) {
    required.push(['bloodArranged', input.bloodArranged], ['bloodConsentSigned', input.bloodConsentSigned]);
  }
  const missing = required.filter(([, v]) => v !== true).map(([k]) => k);
  if (missing.length > 0) {
    throw createError(`Pre-op checklist incomplete: ${missing.join(', ')}`, 409, 'CHECKLIST_INCOMPLETE', { missing });
  }

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const note = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: surgery.patientId,
        encounterId: surgery.encounterId,
        surgeryId: surgery.id,
        noteType: 'preop_checklist',
        freeText: `Pre-Operative Nursing Checklist: ${surgery.procedureName}`,
        authorId: nurseUserId,
        authorRole: userRole,
        content: { procedureName: surgery.procedureName, ...input, notes: input.notes ?? null },
        status: 'signed',
        signedAt: now,
      },
    });

    const currentReadiness = (surgery.readiness as Record<string, any>) || {};
    const updatedReadiness = {
      ...currentReadiness,
      checklist_done: true,
      checked_at: now.toISOString(),
      checked_by: nurseUserId,
      checklist_note_id: note.id,
      npo_hours: input.npoStatusHours,
      site_marked: true,
      consent_verified: true,
    };
    const nextStatus = surgery.status === 'requested' || surgery.status === 'scheduled' ? 'in_preop' : surgery.status;

    const updatedSurgery = await tx.surgery.update({
      where: { id: surgery.id },
      data: { readiness: updatedReadiness, status: nextStatus },
    });

    await audit({
      hospitalId,
      userId: nurseUserId,
      module: 'nurse',
      action: 'nurse.preop_checklist_recorded',
      entityId: surgery.id,
      newValues: { surgeryNo: surgery.surgeryNo, checklistDone: true, npoHours: input.npoStatusHours },
    });

    return { success: true, preopNoteId: note.id, surgery: updatedSurgery };
  });
}

type WhoPhase = 'sign_in' | 'time_out' | 'sign_out';
const PHASE_ORDER: WhoPhase[] = ['sign_in', 'time_out', 'sign_out'];

// Items that must be confirmed (true) for each phase; other fields are answers recorded as given
const PHASE_REQUIRED: Record<WhoPhase, string[]> = {
  sign_in: ['confirmedIdentityAndSite', 'siteMarked', 'anesthesiaCheckComplete', 'pulseOximeterFunctioning'],
  time_out: ['teamIntroduced', 'confirmPatientNameProcedureSite', 'sterilityConfirmed'],
  sign_out: ['specimenLabeled'],
};

async function recordedPhases(hospitalId: string, surgeryId: string): Promise<Set<WhoPhase>> {
  const notes = await prisma.clinicalNote.findMany({
    where: { hospitalId, surgeryId, noteType: 'ot_safety_checklist', status: { not: 'entered_in_error' } },
    select: { content: true },
  });
  return new Set(notes.map((n) => (n.content as any)?.phase).filter(Boolean));
}

function countMismatch(content: any): string[] {
  const items: Array<[string, any]> = [
    ['spongesMops', content?.spongesMops],
    ['sharpsNeedles', content?.sharpsNeedles],
    ['instruments', content?.instruments],
  ];
  return items
    .filter(([, c]) => !c || Number(c.current) !== Number(c.initial) + Number(c.added ?? 0))
    .map(([k]) => k);
}

/**
 * WHO Surgical Safety Checklist. Phases run in order sign-in → time-out → sign-out, each once.
 * Sign-out requires a final count that reconciles (409 COUNTS_MISMATCH, surgeon alerted).
 */
export async function recordWhoSafetyChecklist(
  hospitalId: string,
  surgeryId: string,
  nurseUserId: string,
  userRole: string,
  input: WhoSafetyChecklistInput,
) {
  const surgery = await loadSurgery(hospitalId, surgeryId);
  assertOpen(surgery);
  const phase = input.phase as WhoPhase;

  const done = await recordedPhases(hospitalId, surgery.id);
  if (done.has(phase)) throw createError(`${phase} has already been recorded`, 409, 'PHASE_ALREADY_RECORDED');
  const previous = PHASE_ORDER[PHASE_ORDER.indexOf(phase) - 1];
  if (previous && !done.has(previous)) {
    throw createError(`${previous} must be recorded before ${phase}`, 409, 'CHECKLIST_INCOMPLETE', { missing: [previous] });
  }

  const section = (phase === 'sign_in' ? input.signIn : phase === 'time_out' ? input.timeOut : input.signOut) as
    | Record<string, unknown>
    | undefined;
  const missing = PHASE_REQUIRED[phase].filter((k) => section?.[k] !== true);
  if (missing.length > 0) {
    throw createError(`${phase} incomplete: ${missing.join(', ')}`, 409, 'CHECKLIST_INCOMPLETE', { missing });
  }

  if (phase === 'sign_out') {
    const finalCount = await prisma.clinicalNote.findFirst({
      where: { hospitalId, surgeryId: surgery.id, noteType: 'ot_counts' },
      orderBy: { writtenAt: 'desc' },
    });
    const content = finalCount?.content as any;
    const mismatched = !finalCount || content?.countPhase !== 'final_closing' ? ['final_count_missing'] : countMismatch(content);
    if (mismatched.length > 0) {
      await alertSurgeons(
        hospitalId,
        surgery,
        'ot_count_mismatch',
        `Sign-out blocked for ${surgery.patient.fullName} (${surgery.procedureName}): counts do not reconcile (${mismatched.join(', ')}).`,
      );
      throw createError('Swab / instrument / needle counts do not match; sign-out refused', 409, 'COUNTS_MISMATCH', {
        mismatched,
      });
    }
  }

  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const note = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: surgery.patientId,
        encounterId: surgery.encounterId,
        surgeryId: surgery.id,
        noteType: 'ot_safety_checklist',
        freeText: `WHO Surgical Safety Checklist (${phase.toUpperCase()}): ${surgery.procedureName}`,
        authorId: nurseUserId,
        authorRole: userRole,
        content: {
          phase,
          signIn: input.signIn ?? null,
          timeOut: input.timeOut ?? null,
          signOut: input.signOut ? { ...input.signOut, countsCorrect: true } : null,
          notes: input.notes ?? null,
        },
        status: 'signed',
        signedAt: now,
      },
    });

    if (phase === 'sign_in' && ['requested', 'scheduled', 'in_preop'].includes(surgery.status)) {
      await tx.surgery.update({ where: { id: surgery.id }, data: { status: 'in_ot' } });
    }

    await audit({
      hospitalId,
      userId: nurseUserId,
      module: 'nurse',
      action: 'nurse.who_safety_checklist_recorded',
      entityId: surgery.id,
      newValues: { phase, surgeryNo: surgery.surgeryNo },
    });

    return { success: true, checklistNoteId: note.id, phase };
  });
}

/**
 * Swab / instrument / needle counts. The discrepancy is computed here (current must equal initial + added at the
 * closing counts); a mismatch alerts the surgeon at once. The client's discrepancy flag is ignored.
 */
export async function recordOtCounts(
  hospitalId: string,
  surgeryId: string,
  nurseUserId: string,
  userRole: string,
  input: OtCountsInput,
) {
  const surgery = await loadSurgery(hospitalId, surgeryId);
  assertOpen(surgery);

  const closing = input.countPhase === 'pre_closure' || input.countPhase === 'final_closing';
  const mismatched = closing ? countMismatch(input) : [];
  const hasDiscrepancy = mismatched.length > 0;
  if (hasDiscrepancy && !input.discrepancyAction) {
    throw createError('A count discrepancy needs the action taken (e.g. search, X-ray)', 400, 'VALIDATION_ERROR', { mismatched });
  }

  let witnessNurseId: string | null = null;
  if (input.witnessNurseConfirmationToken) {
    witnessNurseId = verifyAndConsumeSecondPersonToken(input.witnessNurseConfirmationToken, hospitalId, nurseUserId).secondUserId;
  } else if (input.countPhase === 'final_closing') {
    throw createError('Final count needs a second nurse confirmation', 409, 'SECOND_CHECK_REQUIRED', { check: 'witness' });
  }

  const now = new Date();
  const counts = (c: { initial: number; added?: number; current: number }) => ({
    initial: c.initial,
    added: c.added ?? 0,
    current: c.current,
    discrepancy: c.current !== c.initial + (c.added ?? 0),
  });

  const note = await prisma.clinicalNote.create({
    data: {
      hospitalId,
      patientId: surgery.patientId,
      encounterId: surgery.encounterId,
      surgeryId: surgery.id,
      noteType: 'ot_counts',
      freeText: `Surgical Counts Record (${input.countPhase.toUpperCase()}): ${surgery.procedureName}`,
      authorId: nurseUserId,
      authorRole: userRole,
      content: {
        countPhase: input.countPhase,
        spongesMops: counts(input.spongesMops),
        sharpsNeedles: counts(input.sharpsNeedles),
        instruments: counts(input.instruments),
        hasDiscrepancy,
        mismatched,
        discrepancyAction: input.discrepancyAction ?? null,
        witnessNurseId,
      },
      writtenAt: now,
      status: 'signed',
      signedAt: now,
    },
  });

  if (hasDiscrepancy) {
    await alertSurgeons(
      hospitalId,
      surgery,
      'ot_count_discrepancy',
      `OT COUNT DISCREPANCY (${input.countPhase}) for ${surgery.patient.fullName} (${surgery.procedureName}): ${mismatched.join(', ')}. Pause wound closure. Action: ${input.discrepancyAction}.`,
    );
  }

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.ot_counts_recorded',
    entityId: surgery.id,
    newValues: { countPhase: input.countPhase, hasDiscrepancy, mismatched, witnessNurseId },
  });

  return { success: true, countsNoteId: note.id, countPhase: input.countPhase, hasDiscrepancy, mismatched, witnessNurseId };
}

const TIME_KEYS: Array<[keyof LogImplantsAndTimesInput, string]> = [
  ['inRoomAt', 'in_room_at'],
  ['anesthesiaStartAt', 'anesthesia_start_at'],
  ['incisionAt', 'incision_at'],
  ['closureAt', 'closure_at'],
  ['outRoomAt', 'out_room_at'],
];

/**
 * Actual OT times (in / anaesthesia / incision / closure / out, in that order) and implants (appended with name,
 * size and lot / serial, linked to the patient). Patient out of OT moves the surgery to recovery.
 */
export async function logImplantsAndTimes(
  hospitalId: string,
  surgeryId: string,
  nurseUserId: string,
  userRole: string,
  input: LogImplantsAndTimesInput,
) {
  const surgery = await loadSurgery(hospitalId, surgeryId);
  assertOpen(surgery);

  const currentActual = (surgery.actual as Record<string, any>) || {};
  const updatedActual: Record<string, any> = { ...currentActual };
  for (const [key, column] of TIME_KEYS) {
    if (input[key]) updatedActual[column] = input[key];
  }
  // Times must not go backwards
  let previous: { column: string; at: number } | null = null;
  for (const [, column] of TIME_KEYS) {
    if (!updatedActual[column]) continue;
    const at = new Date(updatedActual[column]).getTime();
    if (previous && at < previous.at) {
      throw createError(`${column} cannot be before ${previous.column}`, 400, 'VALIDATION_ERROR');
    }
    previous = { column, at };
  }

  const recordedBy = { recorded_by: nurseUserId, recorded_at: new Date().toISOString() };
  const updatedImplants = [
    ...(((surgery.implants as any[]) || []) as any[]),
    ...(input.implants ?? []).map((i) => ({ ...i, patient_id: surgery.patientId, ...recordedBy })),
  ];
  const nextStatus = input.outRoomAt && ['in_ot', 'in_preop', 'scheduled'].includes(surgery.status) ? 'in_recovery' : surgery.status;

  const updatedSurgery = await prisma.surgery.update({
    where: { id: surgery.id },
    data: { actual: updatedActual, implants: updatedImplants, status: nextStatus },
  });

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.ot_implants_times_logged',
    entityId: surgery.id,
    newValues: {
      surgeryNo: surgery.surgeryNo,
      times: Object.fromEntries(TIME_KEYS.filter(([k]) => input[k]).map(([k, c]) => [c, input[k]])),
      implantsAdded: input.implants?.length ?? 0,
      status: nextStatus,
    },
  });

  return { success: true, surgery: updatedSurgery };
}

/** OT consumables: deducted from the OT store and charged to the patient (price from the tariff). */
export async function recordOtConsumables(
  hospitalId: string,
  surgeryId: string,
  nurseUserId: string,
  input: OtConsumablesInput,
) {
  const surgery = await loadSurgery(hospitalId, surgeryId);
  assertOpen(surgery);
  return consumeForPatient(hospitalId, nurseUserId, {
    encounterId: surgery.encounterId,
    locationId: input.storeLocationId,
    lines: input.lines,
    context: 'ot',
    surgeryId: surgery.id,
  });
}

/**
 * Recovery (PACU) record, due every 15 minutes: vitals (abnormal values alert), pain, consciousness,
 * drain / wound check and the Aldrete recovery score.
 */
export async function recordPacuRecoveryAssessment(
  hospitalId: string,
  surgeryId: string,
  nurseUserId: string,
  userRole: string,
  input: PacuRecoveryAssessmentInput,
) {
  const surgery = await loadSurgery(hospitalId, surgeryId);
  assertOpen(surgery);

  const aldreteScore =
    input.activityScore + input.respirationScore + input.circulationScore + input.consciousnessScore + input.o2SaturationScore;

  if (input.authorizeWardDischarge && aldreteScore < 9) {
    throw createError(
      `Aldrete recovery score is ${aldreteScore}/10. Score must be at least 9/10 before authorizing transfer back to inpatient ward.`,
      422,
      'ALDRETE_SCORE_BELOW_DISCHARGE_THRESHOLD',
    );
  }

  const now = new Date();
  const vitals: Array<{ obsType: string; valueNum: number; unit: string }> = [];
  const push = (obsType: string, v: number | undefined, unit: string) => v !== undefined && vitals.push({ obsType, valueNum: v, unit });
  push('pulse', input.pulse, 'bpm');
  push('bp_sys', input.bpSys, 'mmHg');
  push('bp_dia', input.bpDia, 'mmHg');
  push('spo2', input.spo2, '%');
  push('rr', input.rr, '/min');
  push('temp', input.temp, '°C');
  push('pain', input.painScore, '/10');
  push('recovery_score', aldreteScore, '/10');

  const result = await prisma.$transaction(async (tx) => {
    const note = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: surgery.patientId,
        encounterId: surgery.encounterId,
        surgeryId: surgery.id,
        noteType: 'recovery_record',
        freeText: `PACU Recovery Record (Aldrete Score: ${aldreteScore}/10): ${surgery.procedureName}`,
        authorId: nurseUserId,
        authorRole: userRole,
        content: {
          aldreteScore,
          activityScore: input.activityScore,
          respirationScore: input.respirationScore,
          circulationScore: input.circulationScore,
          consciousnessScore: input.consciousnessScore,
          o2SaturationScore: input.o2SaturationScore,
          consciousness: input.consciousness ?? null,
          nauseaVomiting: input.nauseaVomiting,
          surgicalSiteDressing: input.surgicalSiteDressing,
          drainOutputMl: input.drainOutputMl ?? null,
          painScore: input.painScore,
          authorizedWardDischarge: input.authorizeWardDischarge,
          transferToWardId: input.transferToWardId ?? null,
          nextDueAt: new Date(now.getTime() + 15 * 60000).toISOString(),
        },
        status: 'signed',
        signedAt: now,
      },
    });

    await tx.observation.createMany({
      data: vitals.map((v) => ({
        hospitalId,
        patientId: surgery.patientId,
        encounterId: surgery.encounterId,
        obsType: v.obsType,
        valueNum: v.valueNum,
        unit: v.unit,
        note: v.obsType === 'recovery_score' ? `Aldrete PACU score ${aldreteScore}/10` : 'PACU recovery observation',
        recordedAt: now,
        recordedBy: nurseUserId,
        recordedRole: userRole,
      })),
    });

    if (input.drainOutputMl !== undefined) {
      await tx.observation.create({
        data: {
          hospitalId,
          patientId: surgery.patientId,
          encounterId: surgery.encounterId,
          obsType: 'output',
          subType: 'drain',
          valueNum: input.drainOutputMl,
          unit: 'ml',
          recordedAt: now,
          recordedBy: nurseUserId,
          recordedRole: userRole,
        },
      });
    }

    if (input.authorizeWardDischarge) {
      await tx.surgery.update({ where: { id: surgery.id }, data: { status: 'completed' } });
    }
    return note;
  });

  const { abnormal, alertId } = await alertOnAbnormalVitals(hospitalId, surgery.encounterId, vitals, {
    source: 'recovery',
    sourceId: result.id,
  });
  // Bleeding at the wound is escalated even when vitals are still in range
  let bleedingAlertId: string | null = null;
  if (input.surgicalSiteDressing === 'active_bleeding') {
    const alert = await createEscalatingAlert(hospitalId, {
      encounterId: surgery.encounterId,
      alertType: 'recovery_bleeding',
      level: 3,
      message: `Active bleeding at the surgical site in recovery: ${surgery.patient.fullName} (${surgery.procedureName})`,
      window: 'nurse_to_doctor',
      startRole: 'duty_doctor',
      alsoNotify: ['primary_consultant'],
      sourceType: 'surgery',
      sourceId: surgery.id,
    });
    await alertSurgeons(hospitalId, surgery, 'recovery_bleeding', alert.message);
    bleedingAlertId = alert.id;
  }

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.pacu_recovery_assessment_recorded',
    entityId: surgery.id,
    newValues: { surgeryNo: surgery.surgeryNo, aldreteScore, abnormal, authorizedWardDischarge: input.authorizeWardDischarge },
  });

  return {
    success: true,
    recoveryNoteId: result.id,
    aldreteScore,
    authorizedWardDischarge: input.authorizeWardDischarge,
    abnormal,
    alertId: alertId ?? bleedingAlertId,
    nextDueAt: new Date(now.getTime() + 15 * 60000),
  };
}

/**
 * Recovery nurse hands the patient back to the ward / ICU nurse: needs a recovery record within the last
 * 30 minutes with Aldrete >= 9; the surgery completes and the receiving nurse is notified.
 */
export async function recordRecoveryHandover(
  hospitalId: string,
  surgeryId: string,
  nurseUserId: string,
  userRole: string,
  input: RecoveryHandoverInput,
) {
  const surgery = await loadSurgery(hospitalId, surgeryId);
  if (surgery.status !== 'in_recovery') {
    throw createError(`Surgery must be in recovery to hand over (currently ${surgery.status})`, 409, 'INVALID_STATUS');
  }

  const latest = await prisma.clinicalNote.findFirst({
    where: { hospitalId, surgeryId: surgery.id, noteType: 'recovery_record' },
    orderBy: { writtenAt: 'desc' },
  });
  const score = Number((latest?.content as any)?.aldreteScore ?? -1);
  if (!latest || Date.now() - latest.writtenAt.getTime() > 30 * 60000) {
    throw createError('A recovery record from the last 30 minutes is required before handover', 409, 'CHECKLIST_INCOMPLETE', {
      missing: ['recent_recovery_record'],
    });
  }
  if (score < 9) {
    throw createError(`Aldrete recovery score is ${score}/10; at least 9 is needed for handover`, 422, 'ALDRETE_SCORE_BELOW_DISCHARGE_THRESHOLD');
  }

  if (input.receivingNurseUserId) {
    const receiver = await prisma.user.findFirst({ where: { id: input.receivingNurseUserId, hospitalId, role: 'nurse', status: 'active' } });
    if (!receiver) throw createError('Receiving nurse must be an active nurse', 400, 'VALIDATION_ERROR');
  }

  const now = new Date();
  const note = await prisma.$transaction(async (tx) => {
    const created = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: surgery.patientId,
        encounterId: surgery.encounterId,
        surgeryId: surgery.id,
        noteType: 'transfer_handover',
        freeText: `Recovery handover to ${input.destination}: ${input.summary}`,
        authorId: nurseUserId,
        authorRole: userRole,
        content: {
          context: 'recovery_handover',
          destination: input.destination,
          toWardId: input.toWardId ?? null,
          receivingNurseUserId: input.receivingNurseUserId ?? null,
          aldreteScore: score,
          summary: input.summary,
          drainsAndLines: input.drainsAndLines ?? null,
          pendingOrders: input.pendingOrders ?? null,
          whatToWatch: input.whatToWatch ?? null,
        },
        status: 'signed',
        signedAt: now,
      },
    });
    await tx.surgery.update({
      where: { id: surgery.id },
      data: { status: 'completed', actual: { ...((surgery.actual as any) ?? {}), recovery_out_at: now.toISOString() } },
    });
    return created;
  });

  if (input.receivingNurseUserId) {
    await createNotification(hospitalId, input.receivingNurseUserId, {
      type: 'RECOVERY_HANDOVER',
      title: 'Patient handed over from recovery',
      body: `${surgery.patient.fullName} (${surgery.procedureName}) is ready for you: ${input.summary}`,
      data: { surgeryId: surgery.id, encounterId: surgery.encounterId, handoverNoteId: note.id },
    }).catch(() => {});
  } else {
    await createEscalatingAlert(hospitalId, {
      encounterId: surgery.encounterId,
      alertType: 'recovery_handover',
      level: 1,
      message: `${surgery.patient.fullName} handed over from recovery to ${input.destination}: ${input.summary}`,
      window: 'nurse_to_doctor',
      startRole: 'assigned_nurse',
      sourceType: 'surgery',
      sourceId: surgery.id,
    });
  }

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.recovery_handover_recorded',
    entityId: surgery.id,
    newValues: { destination: input.destination, aldreteScore: score, handoverNoteId: note.id },
  });

  return { success: true, handoverNoteId: note.id, surgeryStatus: 'completed' };
}

/**
 * Retrieves today's (IST) operating room list.
 */
export async function getTodaySurgeries(hospitalId: string, roomId?: string) {
  // IST calendar day: IST midnight is 18:30 UTC of the previous day
  const startOfDay = new Date(todayIst().getTime() - 330 * 60000);
  const endOfDay = addDays(startOfDay, 1);

  const where: any = {
    hospitalId,
    plannedStart: { gte: startOfDay, lt: endOfDay },
    status: { notIn: ['cancelled'] },
  };
  if (roomId) where.otRoomId = roomId;

  return prisma.surgery.findMany({
    where,
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, gender: true, dob: true } },
      encounter: { select: { id: true, encounterNo: true, currentBed: true } },
    },
    orderBy: { plannedStart: 'asc' },
  });
}
