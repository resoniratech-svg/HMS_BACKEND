import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { alertOnAbnormalVitals } from '../common/vitalsAlerts';
import { createEscalatingAlert } from '../../clinical/escalation/escalation.service';
import { istDayRange } from '../icu/istDay';
import { DialysisSessionInput, DaycareCheckInInput, IntraSessionVitalsInput } from './daycare.schemas';

function createError(message: string, status: number, code: string) {
  return Object.assign(new Error(message), { status, code });
}

const CLOSED = ['closed', 'cancelled', 'discharged', 'expired', 'merged', 'completed'];

async function loadDaycareEncounter(hospitalId: string, encounterId: string) {
  const encounter = await prisma.encounter.findFirst({ where: { id: encounterId, hospitalId }, include: { patient: true } });
  if (!encounter) throw createError('Encounter not found', 404, 'NOT_FOUND');
  if (encounter.encounterType !== 'daycare') throw createError('Not a day-care / dialysis encounter', 400, 'VALIDATION_ERROR');
  if (CLOSED.includes(encounter.status)) throw createError(`Encounter is ${encounter.status}`, 409, 'ENCOUNTER_CLOSED');
  return encounter;
}

function vitalsOf(v: { pulse?: number; bpSys?: number; bpDia?: number; spo2?: number; temp?: number; rr?: number }) {
  const out: Array<{ obsType: string; valueNum: number; unit: string }> = [];
  if (v.pulse !== undefined) out.push({ obsType: 'pulse', valueNum: v.pulse, unit: 'bpm' });
  if (v.bpSys !== undefined) out.push({ obsType: 'bp_sys', valueNum: v.bpSys, unit: 'mmHg' });
  if (v.bpDia !== undefined) out.push({ obsType: 'bp_dia', valueNum: v.bpDia, unit: 'mmHg' });
  if (v.spo2 !== undefined) out.push({ obsType: 'spo2', valueNum: v.spo2, unit: '%' });
  if (v.temp !== undefined) out.push({ obsType: 'temp', valueNum: v.temp, unit: '°C' });
  if (v.rr !== undefined) out.push({ obsType: 'rr', valueNum: v.rr, unit: '/min' });
  return out;
}

/**
 * Record Hemodialysis / Day-Care Session
 * Captures vascular access patency, pre/post weights, target ultrafiltration, intra-dialytic vitals, and fluid removal.
 */
export async function recordDialysisSession(
  hospitalId: string,
  encounterId: string,
  nurseUserId: string,
  userRole: string,
  input: DialysisSessionInput,
) {
  const encounter = await loadDaycareEncounter(hospitalId, encounterId);

  const now = new Date();
  const downtime = input.downtimeEntry ?? false;
  const fluidOverloadKg = Math.max(0, Number((input.preDialysisWeightKg - input.dryWeightKg).toFixed(2)));

  const obsData: any[] = [];

  // 1. Pre-dialysis baseline weight
  obsData.push({
    hospitalId,
    patientId: encounter.patientId,
    encounterId: encounter.id,
    obsType: 'weight',
    valueNum: input.preDialysisWeightKg,
    unit: 'kg',
    note: `Pre-dialysis weight (Dry wt: ${input.dryWeightKg}kg, Overload: ${fluidOverloadKg}kg)`,
    recordedAt: now,
    recordedBy: nurseUserId,
    recordedRole: userRole,
    downtimeEntry: downtime,
  });

  // 2. Pre-dialysis blood pressure
  obsData.push({
    hospitalId,
    patientId: encounter.patientId,
    encounterId: encounter.id,
    obsType: 'bp_sys',
    valueNum: input.preDialysisBpSys,
    unit: 'mmHg',
    note: 'Pre-dialysis BP',
    recordedAt: now,
    recordedBy: nurseUserId,
    recordedRole: userRole,
    downtimeEntry: downtime,
  });
  obsData.push({
    hospitalId,
    patientId: encounter.patientId,
    encounterId: encounter.id,
    obsType: 'bp_dia',
    valueNum: input.preDialysisBpDia,
    unit: 'mmHg',
    note: 'Pre-dialysis BP',
    recordedAt: now,
    recordedBy: nurseUserId,
    recordedRole: userRole,
    downtimeEntry: downtime,
  });

  // 3. Post-dialysis metrics if session completed
  if (input.status === 'completed') {
    if (input.actualFluidRemovedMl !== undefined) {
      // Record in dialysis_fluid_removed
      obsData.push({
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        obsType: 'dialysis_fluid_removed',
        valueNum: input.actualFluidRemovedMl,
        unit: 'ml',
        note: `Hemodialysis fluid removed (Target UF: ${input.targetUltrafiltrationMl}ml)`,
        recordedAt: now,
        recordedBy: nurseUserId,
        recordedRole: userRole,
        downtimeEntry: downtime,
      });

      // Synchronize with fluid output balance
      obsData.push({
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        obsType: 'output',
        subType: 'other',
        valueNum: input.actualFluidRemovedMl,
        unit: 'ml',
        note: 'Hemodialysis ultrafiltration',
        recordedAt: now,
        recordedBy: nurseUserId,
        recordedRole: userRole,
        downtimeEntry: downtime,
      });
    }

    if (input.postDialysisWeightKg !== undefined) {
      obsData.push({
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        obsType: 'weight',
        valueNum: input.postDialysisWeightKg,
        unit: 'kg',
        note: 'Post-dialysis weight',
        recordedAt: now,
        recordedBy: nurseUserId,
        recordedRole: userRole,
        downtimeEntry: downtime,
      });
    }

    if (input.postDialysisBpSys !== undefined && input.postDialysisBpDia !== undefined) {
      obsData.push({
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        obsType: 'bp_sys',
        valueNum: input.postDialysisBpSys,
        unit: 'mmHg',
        note: 'Post-dialysis BP',
        recordedAt: now,
        recordedBy: nurseUserId,
        recordedRole: userRole,
        downtimeEntry: downtime,
      });
      obsData.push({
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        obsType: 'bp_dia',
        valueNum: input.postDialysisBpDia,
        unit: 'mmHg',
        note: 'Post-dialysis BP',
        recordedAt: now,
        recordedBy: nurseUserId,
        recordedRole: userRole,
        downtimeEntry: downtime,
      });
    }
  }

  const note = await prisma.$transaction(async (tx) => {
    await tx.observation.createMany({ data: obsData });

    // Create Dialysis Clinical Note
    const note = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        noteType: 'dialysis_session',
        freeText: `Hemodialysis Session (${input.status.toUpperCase()}): UF Target ${input.targetUltrafiltrationMl}ml via ${input.accessType}`,
        authorId: nurseUserId,
        authorRole: userRole,
        content: {
          accessType: input.accessType,
          accessSite: input.accessSite,
          accessBruitThrillPresent: input.accessBruitThrillPresent ?? null,
          preDialysisWeightKg: input.preDialysisWeightKg,
          dryWeightKg: input.dryWeightKg,
          fluidOverloadKg,
          targetUltrafiltrationMl: input.targetUltrafiltrationMl,
          heparin: {
            primingUnits: input.heparinPrimingUnits ?? null,
            ratePerHour: input.heparinInfusionRatePerHour ?? null,
          },
          bloodFlowRateQb: input.bloodFlowRateQb,
          dialysateFlowRateQd: input.dialysateFlowRateQd ?? null,
          transmembranePressureTmp: input.transmembranePressureTmp ?? null,
          preDialysisBp: `${input.preDialysisBpSys}/${input.preDialysisBpDia} mmHg`,
          postDialysisBp: input.postDialysisBpSys ? `${input.postDialysisBpSys}/${input.postDialysisBpDia} mmHg` : null,
          postDialysisWeightKg: input.postDialysisWeightKg ?? null,
          actualFluidRemovedMl: input.actualFluidRemovedMl ?? null,
          complications: input.complications ?? 'none',
          status: input.status,
          notes: input.notes ?? null,
        },
        status: 'signed',
        signedAt: now,
      },
    });

    return note;
  });

  const alertIds: string[] = [];
  const bp = vitalsOf({ bpSys: input.preDialysisBpSys, bpDia: input.preDialysisBpDia });
  if (input.postDialysisBpSys !== undefined) bp.push(...vitalsOf({ bpSys: input.postDialysisBpSys, bpDia: input.postDialysisBpDia }));
  const vitalsAlert = await alertOnAbnormalVitals(hospitalId, encounter.id, bp, { source: 'dialysis', sourceId: note.id, downtimeEntry: downtime });
  if (vitalsAlert.alertId) alertIds.push(vitalsAlert.alertId);

  if (!downtime && input.complications && input.complications !== 'none') {
    const alert = await createEscalatingAlert(hospitalId, {
      encounterId: encounter.id,
      alertType: 'dialysis_complication_alert',
      level: ['bleeding', 'chest_pain', 'hypotension'].includes(input.complications) ? 3 : 2,
      message: `Dialysis complication for ${encounter.patient.fullName}: ${input.complications.replace('_', ' ')}. Access site: ${input.accessSite}.`,
      window: 'nurse_to_doctor',
      startRole: 'duty_doctor',
      alsoNotify: ['primary_consultant'],
      sourceType: 'dialysis',
      sourceId: note.id,
    });
    alertIds.push(alert.id);
  }

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.dialysis_session_recorded',
    entityId: encounter.id,
    newValues: {
      accessType: input.accessType,
      targetUf: input.targetUltrafiltrationMl,
      actualFluidRemoved: input.actualFluidRemovedMl ?? null,
      status: input.status,
      abnormal: vitalsAlert.abnormal,
    },
  });

  return {
    success: true,
    dialysisNoteId: note.id,
    status: input.status,
    fluidRemovedMl: input.actualFluidRemovedMl ?? null,
    abnormal: vitalsAlert.abnormal,
    alertIds,
  };
}

/**
 * Retrieve Dialysis History
 */
export async function getDialysisHistory(hospitalId: string, encounterId: string) {
  const notes = await prisma.clinicalNote.findMany({
    where: {
      hospitalId,
      encounterId,
      noteType: 'dialysis_session',
    },
    orderBy: { createdAt: 'desc' },
  });

  return notes;
}

/**
 * Day-care / dialysis list for one IST day (?date=YYYY-MM-DD, default today): daycare encounters booked,
 * arrived or created that day, with check-in state.
 */
export async function getDaycareSessions(hospitalId: string, dateStr?: string) {
  const { start, end } = istDayRange(dateStr);
  const encounters = await prisma.encounter.findMany({
    where: {
      hospitalId,
      encounterType: 'daycare',
      status: { notIn: ['cancelled', 'merged'] },
      OR: [
        { scheduledAt: { gte: start, lt: end } },
        { arrivedAt: { gte: start, lt: end } },
        { scheduledAt: null, arrivedAt: null, createdAt: { gte: start, lt: end } },
      ],
    },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, gender: true, dob: true } },
      currentBed: { select: { id: true, name: true, code: true } },
    },
    orderBy: [{ scheduledAt: 'asc' }, { createdAt: 'asc' }],
  });
  return encounters.map((e) => ({
    ...e,
    checkedIn: !!(e.admission as any)?.daycare_check_in,
    isDialysis: (e.admission as any)?.kind === 'dialysis' || !!e.seriesId,
  }));
}

/**
 * Day-care check-in: arrival, baseline weight and vitals (abnormal values alert), consent / access checked.
 */
export async function checkInDaycare(hospitalId: string, encounterId: string, nurseUserId: string, userRole: string, input: DaycareCheckInInput) {
  const encounter = await loadDaycareEncounter(hospitalId, encounterId);
  const admission = (encounter.admission as Record<string, any>) ?? {};
  if (admission.daycare_check_in) throw createError('Patient is already checked in', 409, 'ALREADY_CHECKED_IN');

  const now = new Date();
  const readings = vitalsOf(input);
  if (input.weightKg !== undefined) readings.push({ obsType: 'weight', valueNum: input.weightKg, unit: 'kg' });

  await prisma.$transaction(async (tx) => {
    if (readings.length) {
      await tx.observation.createMany({
        data: readings.map((r) => ({
          hospitalId,
          patientId: encounter.patientId,
          encounterId: encounter.id,
          ...r,
          subType: 'daycare_check_in',
          note: 'Day-care check-in',
          recordedAt: now,
          recordedBy: nurseUserId,
          recordedRole: userRole,
        })),
      });
    }
    await tx.encounter.update({
      where: { id: encounter.id },
      data: {
        arrivedAt: encounter.arrivedAt ?? now,
        queueStatus: readings.length ? 'vitals_done' : 'arrived',
        status: encounter.status === 'booked' ? 'open' : encounter.status,
        admission: {
          ...admission,
          daycare_check_in: {
            at: now.toISOString(),
            by: nurseUserId,
            weight_kg: input.weightKg ?? null,
            access_checked: input.accessChecked ?? null,
            consent_verified: input.consentVerified ?? null,
            notes: input.notes ?? null,
          },
        },
      },
    });
  });

  const { abnormal, alertId } = await alertOnAbnormalVitals(
    hospitalId,
    encounter.id,
    readings.filter((r) => r.obsType !== 'weight'),
    { source: 'daycare_check_in' },
  );

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.daycare_checked_in',
    entityId: encounter.id,
    newValues: { weightKg: input.weightKg ?? null, readings: readings.length, abnormal },
  });

  return { success: true, encounterId: encounter.id, checkedInAt: now, abnormal, alertId };
}

/**
 * Intra-session vitals (every reading is one point of the session series); abnormal values alert.
 */
export async function recordIntraSessionVitals(hospitalId: string, encounterId: string, nurseUserId: string, userRole: string, input: IntraSessionVitalsInput) {
  const encounter = await loadDaycareEncounter(hospitalId, encounterId);
  if (!(encounter.admission as any)?.daycare_check_in) throw createError('Check the patient in before charting session vitals', 409, 'NOT_CHECKED_IN');

  const now = new Date();
  const downtime = input.downtimeEntry ?? false;
  const vitals = vitalsOf(input);
  const machine: Array<{ obsType: string; valueNum: number; unit: string }> = [];
  if (input.bloodFlowRateQb !== undefined) machine.push({ obsType: 'dialysis_qb', valueNum: input.bloodFlowRateQb, unit: 'ml/min' });
  if (input.venousPressure !== undefined) machine.push({ obsType: 'dialysis_vp', valueNum: input.venousPressure, unit: 'mmHg' });
  if (input.transmembranePressureTmp !== undefined) machine.push({ obsType: 'dialysis_tmp', valueNum: input.transmembranePressureTmp, unit: 'mmHg' });
  if (input.ufRemovedMl !== undefined) machine.push({ obsType: 'dialysis_uf', valueNum: input.ufRemovedMl, unit: 'ml' });

  await prisma.observation.createMany({
    data: [...vitals, ...machine].map((r) => ({
      hospitalId,
      patientId: encounter.patientId,
      encounterId: encounter.id,
      ...r,
      subType: 'intra_session',
      note: input.notes ?? 'Intra-session',
      recordedAt: now,
      recordedBy: nurseUserId,
      recordedRole: userRole,
      downtimeEntry: downtime,
    })),
  });

  const { abnormal, alertId } = await alertOnAbnormalVitals(hospitalId, encounter.id, vitals, { source: 'daycare_session', downtimeEntry: downtime });

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.daycare_session_vitals_recorded',
    entityId: encounter.id,
    newValues: { readings: vitals.length + machine.length, abnormal },
  });

  return { success: true, recordedCount: vitals.length + machine.length, recordedAt: now, abnormal, alertId };
}

/** The session series: check-in and intra-session readings in time order */
export async function getSessionVitals(hospitalId: string, encounterId: string) {
  const encounter = await prisma.encounter.findFirst({ where: { id: encounterId, hospitalId }, select: { id: true } });
  if (!encounter) throw createError('Encounter not found', 404, 'NOT_FOUND');
  const obs = await prisma.observation.findMany({
    where: { hospitalId, encounterId, status: 'valid', subType: { in: ['daycare_check_in', 'intra_session'] } },
    orderBy: { recordedAt: 'asc' },
  });
  return obs.map((o) => ({
    id: o.id.toString(),
    phase: o.subType === 'daycare_check_in' ? 'check_in' : 'intra_session',
    obsType: o.obsType,
    value: o.valueNum !== null ? Number(o.valueNum) : o.valueText,
    unit: o.unit,
    recordedAt: o.recordedAt,
  }));
}
