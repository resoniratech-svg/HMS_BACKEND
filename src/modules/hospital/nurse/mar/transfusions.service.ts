import { randomUUID } from 'crypto';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { verifyPatientIdentity } from '../common/identityConfirmation';
import { verifyAndConsumeSecondPersonToken } from '../common/secondPersonToken';
import { getNextSequenceNumber } from '../../common/numbering';
import { createEscalatingAlert } from '../../clinical/escalation/escalation.service';
import { createIncident } from '../incidents/incidents.service';
import {
  PreTransfusionCheckInput,
  TransfusionReactionCheckInput,
  CompleteTransfusionInput,
  UpdateTransfusionInput,
} from './mar.schemas';

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
type Vitals = { temp: number; pulse: number; bpSys: number; bpDia: number; rr: number; spo2?: number };

function httpError(status: number, code: string, message: string) {
  return Object.assign(new Error(message), { status, code });
}

// Blood order statuses a unit can still be given against
const OPEN_BLOOD_ORDER_STATUSES = ['placed', 'released', 'in_progress'];

interface BloodGroup {
  abo: 'A' | 'B' | 'AB' | 'O';
  rhPositive: boolean;
}

/** Parses "O+", "AB-", "B POS", "A negative" */
export function parseBloodGroup(value: string | null | undefined): BloodGroup | null {
  const m = /^\s*(AB|A|B|O)\s*(\+|-|POS(?:ITIVE)?|NEG(?:ATIVE)?|RH\+|RH-)\s*$/i.exec(value ?? '');
  if (!m) return null;
  const rh = m[2].toUpperCase();
  return { abo: m[1].toUpperCase() as BloodGroup['abo'], rhPositive: rh === '+' || rh.startsWith('POS') || rh === 'RH+' };
}

// Red cells: recipient antibodies against donor antigens. Plasma: donor antibodies against recipient antigens.
const RED_CELL_DONORS: Record<BloodGroup['abo'], BloodGroup['abo'][]> = {
  O: ['O'],
  A: ['A', 'O'],
  B: ['B', 'O'],
  AB: ['AB', 'A', 'B', 'O'],
};
const PLASMA_DONORS: Record<BloodGroup['abo'], BloodGroup['abo'][]> = {
  O: ['O', 'A', 'B', 'AB'],
  A: ['A', 'AB'],
  B: ['B', 'AB'],
  AB: ['AB'],
};

/**
 * ABO / Rh compatibility of a unit for the recipient: red cells (PRBC) by red-cell rules, whole blood ABO-identical,
 * FFP by plasma rules; Rh-negative recipients get Rh-negative red cells. Platelets and cryoprecipitate are not
 * blocked on ABO (given ABO-identical when available; the blood bank's crossmatch decides).
 */
export function isCompatible(component: string, donor: BloodGroup, recipient: BloodGroup): boolean {
  switch (component) {
    case 'WHOLE_BLOOD':
      return donor.abo === recipient.abo && (recipient.rhPositive || !donor.rhPositive);
    case 'PRBC':
      return RED_CELL_DONORS[recipient.abo].includes(donor.abo) && (recipient.rhPositive || !donor.rhPositive);
    case 'FFP':
      return PLASMA_DONORS[recipient.abo].includes(donor.abo);
    default:
      return true;
  }
}

function vitalsRows(
  base: { hospitalId: string; patientId: string; encounterId: string; userId: string; userRole: string; at: Date },
  v: Vitals,
  note: string,
) {
  const setId = randomUUID();
  const rows: Array<[string, number, string]> = [
    ['temp', v.temp, '°C'],
    ['pulse', v.pulse, 'bpm'],
    ['bp_sys', v.bpSys, 'mmHg'],
    ['bp_dia', v.bpDia, 'mmHg'],
    ['rr', v.rr, '/min'],
  ];
  if (v.spo2 !== undefined) rows.push(['spo2', v.spo2, '%']);
  return rows.map(([obsType, value, unit]) => ({
    hospitalId: base.hospitalId,
    patientId: base.patientId,
    encounterId: base.encounterId,
    setId,
    obsType,
    valueNum: value,
    valueText: `${value}`,
    unit,
    recordedAt: base.at,
    recordedBy: base.userId,
    recordedRole: base.userRole,
    status: 'valid',
    note,
  }));
}

/** Locks the transfusion row and returns it with its current JSON */
async function lockTransfusion(tx: Tx, hospitalId: string, administrationId: string) {
  await tx.$queryRaw`SELECT id FROM medication_administrations WHERE id = ${administrationId}::uuid AND hospital_id = ${hospitalId}::uuid FOR UPDATE`;
  const admin = await tx.medicationAdministration.findFirst({
    where: { id: administrationId, hospitalId, kind: 'transfusion' },
    include: { encounter: { include: { patient: true, currentBed: true } } },
  });
  if (!admin) throw httpError(404, 'NOT_FOUND', 'Transfusion not found');
  return admin;
}

function assertRunning(admin: { status: string; transfusion: unknown }) {
  const stage = (admin.transfusion as Record<string, any> | null)?.stage;
  if (stage === 'stopped_reaction') {
    throw httpError(409, 'TRANSFUSION_STOPPED', 'Transfusion was stopped for a reaction; it cannot be continued or completed');
  }
  if (admin.status !== 'in_progress') {
    throw httpError(409, 'TRANSFUSION_NOT_RUNNING', `Transfusion is ${admin.status}`);
  }
}

/** Closes this transfusion's own pending reminder tasks */
async function closeOwnTasks(tx: Tx, hospitalId: string, administrationId: string, at: Date) {
  await tx.task.updateMany({
    where: { hospitalId, sourceType: 'transfusion', sourceId: administrationId, status: 'pending' },
    data: { status: 'done', completedAt: at },
  });
}

/**
 * Executes dual-nurse pre-transfusion verification and starts transfusion (Module 7): the patient is identified,
 * the unit belongs to an open blood order of this encounter, is in date and ABO / Rh compatible, and a second
 * nurse checks it with her own credentials.
 */
export async function startBloodTransfusion(
  hospitalId: string,
  encounterId: string,
  userId: string,
  userRole: string,
  input: PreTransfusionCheckInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: { patient: true, currentBed: true },
  });

  // 1. Blood order of this encounter
  const bloodOrder = await prisma.serviceOrder.findFirst({
    where: { id: input.serviceOrderId, hospitalId, encounterId: encounter.id },
  });
  if (!bloodOrder || bloodOrder.orderType !== 'blood') {
    throw httpError(404, 'BLOOD_ORDER_NOT_FOUND', 'No blood order with this id for this patient');
  }
  if (!OPEN_BLOOD_ORDER_STATUSES.includes(bloodOrder.status)) {
    throw httpError(409, 'BLOOD_ORDER_NOT_ACTIVE', `Blood order is ${bloodOrder.status}`);
  }
  const orderedComponent = ((bloodOrder.clinical ?? {}) as Record<string, any>).component;
  if (orderedComponent && String(orderedComponent).toUpperCase() !== input.componentType) {
    throw httpError(409, 'COMPONENT_MISMATCH', `Blood order is for ${orderedComponent}, unit is ${input.componentType}`);
  }

  // 2. Patient identity (wristband or name + ID confirmed)
  await verifyPatientIdentity(
    hospitalId,
    encounter.patientId,
    userId,
    { identityMethod: input.identityMethod, scannedValue: input.scannedValue, confirmed: input.identityConfirmed },
    'blood_transfusion',
    { encounterId: encounter.id, requireManualConfirmation: true },
  );

  // 3. Unit checks: in date, not already transfused, compatible
  const now = new Date();
  if (new Date(input.expiryDate) <= now) {
    throw httpError(409, 'BLOOD_UNIT_EXPIRED', 'Blood unit has expired; do not transfuse');
  }
  const reused = await prisma.medicationAdministration.findFirst({
    where: { hospitalId, kind: 'transfusion', batchNo: input.unitBarcode },
    select: { id: true },
  });
  if (reused) throw httpError(409, 'BLOOD_UNIT_ALREADY_USED', 'This blood unit has already been transfused');

  const donor = parseBloodGroup(input.donorBloodGroup);
  if (!donor) throw httpError(400, 'VALIDATION_ERROR', 'Donor blood group must be like O+, A-, AB+');
  const recordGroup = parseBloodGroup(encounter.patient.bloodGroup);
  const statedGroup = input.recipientBloodGroup ? parseBloodGroup(input.recipientBloodGroup) : null;
  if (input.recipientBloodGroup && !statedGroup) {
    throw httpError(400, 'VALIDATION_ERROR', 'Recipient blood group must be like O+, A-, AB+');
  }
  if (recordGroup && statedGroup && (recordGroup.abo !== statedGroup.abo || recordGroup.rhPositive !== statedGroup.rhPositive)) {
    throw httpError(409, 'RECIPIENT_GROUP_MISMATCH', "Recipient blood group does not match the patient's record; stop and recheck");
  }
  const recipient = recordGroup ?? statedGroup;
  if (!recipient) {
    throw httpError(409, 'RECIPIENT_GROUP_UNKNOWN', "Patient's blood group is not on record; send recipientBloodGroup from the crossmatch");
  }
  if (!isCompatible(input.componentType, donor, recipient)) {
    throw httpError(409, 'BLOOD_INCOMPATIBLE', `${input.componentType} ${input.donorBloodGroup} is not compatible with the recipient`);
  }
  if (!input.compatibilityConfirmed) {
    throw httpError(400, 'COMPATIBILITY_NOT_CONFIRMED', 'Blood compatibility confirmation is mandatory prior to transfusion');
  }

  // 4. Second checker: a different nurse confirms with her own credentials (token bound to this nurse)
  const secondNurseUserId = verifyAndConsumeSecondPersonToken(input.secondNurseToken, hospitalId, userId, 'double_check').secondUserId;

  const transfusionPayload = {
    stage: 'started',
    serviceOrderId: bloodOrder.id,
    unitBarcode: input.unitBarcode,
    donorBloodGroup: input.donorBloodGroup,
    recipientBloodGroup: `${recipient.abo}${recipient.rhPositive ? '+' : '-'}`,
    componentType: input.componentType,
    expiryDate: input.expiryDate,
    checkers: [userId, secondNurseUserId],
    baselineVitals: input.baselineVitals,
    startedAt: now.toISOString(),
    checks: [],
  };
  const taskNo = await getNextSequenceNumber(hospitalId, 'task');

  const admin = await prisma.$transaction(async (tx) => {
    const record = await tx.medicationAdministration.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        serviceOrderId: bloodOrder.id,
        kind: 'transfusion',
        status: 'in_progress',
        givenAt: now,
        givenBy: userId,
        doseGiven: input.componentType,
        doseUnit: 'unit',
        route: 'IV',
        batchNo: input.unitBarcode,
        doubleCheckedBy: secondNurseUserId,
        identityMethod: input.identityMethod,
        transfusion: transfusionPayload,
      },
    });

    await tx.observation.createMany({
      data: vitalsRows(
        { hospitalId, patientId: encounter.patientId, encounterId: encounter.id, userId, userRole, at: now },
        input.baselineVitals,
        'Pre-transfusion baseline',
      ),
    });

    if (bloodOrder.status !== 'in_progress') {
      await tx.serviceOrder.update({ where: { id: bloodOrder.id }, data: { status: 'in_progress' } });
    }

    // 15-minute reaction check reminder, linked to this transfusion
    await tx.task.create({
      data: {
        hospitalId,
        taskNo,
        taskType: 'nursing',
        title: `15-Min Blood Transfusion Reaction Check: Unit ${input.unitBarcode}`,
        priority: 'urgent',
        encounterId: encounter.id,
        patientId: encounter.patientId,
        assignedUserId: userId,
        sourceType: 'transfusion',
        sourceId: record.id,
        dueAt: new Date(now.getTime() + 15 * 60000),
        status: 'pending',
      },
    });

    return record;
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.transfusion.started',
    module: 'nurse',
    entityId: admin.id,
    newValues: {
      encounterId: encounter.id,
      patientNo: encounter.patient.patientNo,
      serviceOrderId: bloodOrder.id,
      unitBarcode: input.unitBarcode,
      componentType: input.componentType,
      primaryNurse: userId,
      witnessNurse: secondNurseUserId,
    },
  });

  return {
    success: true,
    administrationId: admin.id,
    unitBarcode: input.unitBarcode,
    status: 'in_progress',
    verifiedBy: [userId, secondNurseUserId],
    nextReactionCheckDueAt: new Date(now.getTime() + 15 * 60000),
  };
}

/**
 * Documents a vitals check during transfusion (15 min and later); a reaction stops the transfusion and alerts
 * the doctor at once.
 */
export async function recordTransfusionReactionCheck(
  hospitalId: string,
  administrationId: string,
  userId: string,
  userRole: string,
  input: TransfusionReactionCheckInput,
) {
  const now = new Date();
  const checkRecord = {
    checkMinute: input.checkMinute,
    checkedAt: now.toISOString(),
    checkedBy: userId,
    vitals: input.vitals,
    hasReaction: input.hasReaction,
    symptoms: input.symptoms || [],
    immediateAction: input.immediateAction || null,
  };

  const admin = await prisma.$transaction(async (tx) => {
    const row = await lockTransfusion(tx, hospitalId, administrationId);
    assertRunning(row);
    if (input.hasReaction && !(input.symptoms && input.symptoms.length)) {
      throw httpError(400, 'VALIDATION_ERROR', 'Describe the reaction symptoms');
    }
    const current = { ...((row.transfusion as Record<string, any>) || {}) };
    current.checks = [...((current.checks as any[]) || []), checkRecord];
    if (input.hasReaction) {
      // STOP TRANSFUSION IMMEDIATELY
      current.stage = 'stopped_reaction';
      current.stoppedAt = now.toISOString();
      current.reaction = { symptoms: input.symptoms, immediateAction: input.immediateAction ?? null, at: now.toISOString(), by: userId };
    }
    await tx.medicationAdministration.update({
      where: { id: row.id },
      data: {
        status: input.hasReaction ? 'completed' : row.status,
        transfusion: current,
        reason: input.hasReaction ? `Reaction detected: ${(input.symptoms || []).join(', ')}`.slice(0, 200) : row.reason,
      },
    });
    await tx.observation.createMany({
      data: vitalsRows(
        { hospitalId, patientId: row.patientId, encounterId: row.encounterId, userId, userRole, at: now },
        input.vitals,
        input.hasReaction ? 'Transfusion reaction' : `Transfusion check at ${input.checkMinute} min`,
      ),
    });
    await closeOwnTasks(tx, hospitalId, row.id, now);
    return row;
  });

  let reactionAlert: any = null;
  if (input.hasReaction) {
    const p = admin.encounter.patient;
    reactionAlert = await createEscalatingAlert(hospitalId, {
      encounterId: admin.encounterId,
      patientId: admin.patientId,
      alertType: 'transfusion_reaction',
      level: 3,
      message: `TRANSFUSION REACTION: ${p.fullName} (${p.patientNo}) bed ${admin.encounter.currentBed?.code || 'N/A'}, unit ${admin.batchNo}. Symptoms: ${(input.symptoms || []).join(', ')}. Transfusion stopped.`,
      window: 'nurse_to_doctor',
      startRole: 'duty_doctor',
      alsoNotify: ['treating_doctor'],
      sourceType: 'transfusion',
      sourceId: admin.id,
      dedupe: true,
    });
  }

  // Every transfusion reaction is also a reportable incident (Module 21); the reaction itself is already saved
  let incidentId: string | null = null;
  if (input.hasReaction) {
    const incident = await createIncident(hospitalId, userId, userRole, {
      incidentType: 'transfusion_reaction',
      encounterId: admin.encounterId,
      occurredAt: now.toISOString(),
      description: `Transfusion reaction to unit ${admin.batchNo ?? 'unknown'}: ${(input.symptoms || []).join(', ')}. Transfusion stopped.`,
      harmLevel: 'moderate',
      immediateAction: input.immediateAction ?? 'Transfusion stopped',
    }).catch(() => null);
    incidentId = incident?.incident.id ?? null;
  }

  await audit({
    userId,
    hospitalId,
    action: input.hasReaction ? 'nurse.transfusion.reaction_stopped' : 'nurse.transfusion.checked',
    module: 'nurse',
    entityId: admin.id,
    newValues: {
      encounterId: admin.encounterId,
      checkMinute: input.checkMinute,
      hasReaction: input.hasReaction,
      symptoms: input.symptoms,
      alertId: reactionAlert?.id ?? null,
      incidentId,
    },
  });

  return {
    success: true,
    hasReaction: input.hasReaction,
    status: input.hasReaction ? 'completed' : 'in_progress',
    stage: input.hasReaction ? 'stopped_reaction' : 'in_progress',
    reactionAlert,
    incidentId,
    checkRecord,
  };
}

/**
 * Completes blood transfusion: end vitals and the volume given are recorded once (intake observation).
 */
export async function completeBloodTransfusion(
  hospitalId: string,
  administrationId: string,
  userId: string,
  userRole: string,
  input: CompleteTransfusionInput,
) {
  const now = new Date();

  const admin = await prisma.$transaction(async (tx) => {
    const row = await lockTransfusion(tx, hospitalId, administrationId);
    assertRunning(row);
    const current = { ...((row.transfusion as Record<string, any>) || {}) };
    current.stage = 'completed';
    current.completedAt = now.toISOString();
    current.totalVolumeMl = input.totalVolumeMl;
    current.postVitals = input.postVitals;
    current.adverseReactionSummary = input.adverseReactionSummary || null;

    await tx.medicationAdministration.update({
      where: { id: row.id },
      data: { status: 'completed', transfusion: current },
    });

    await tx.observation.createMany({
      data: vitalsRows(
        { hospitalId, patientId: row.patientId, encounterId: row.encounterId, userId, userRole, at: now },
        input.postVitals,
        'Post-transfusion',
      ),
    });

    // Blood intake, once per unit (the row is locked and must be in progress)
    await tx.observation.create({
      data: {
        hospitalId,
        patientId: row.patientId,
        encounterId: row.encounterId,
        obsType: 'intake',
        subType: 'blood',
        valueNum: input.totalVolumeMl,
        valueText: `${input.totalVolumeMl} mL`,
        unit: 'ml',
        note: `Blood transfusion completed: Unit ${row.batchNo} (${current.componentType || 'Blood'})`,
        recordedAt: now,
        recordedBy: userId,
        recordedRole: userRole,
        status: 'valid',
      },
    });
    await closeOwnTasks(tx, hospitalId, row.id, now);
    return row;
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.transfusion.completed',
    module: 'nurse',
    entityId: admin.id,
    newValues: {
      encounterId: admin.encounterId,
      unitBarcode: admin.batchNo,
      totalVolumeMl: input.totalVolumeMl,
    },
  });

  return {
    success: true,
    administrationId: admin.id,
    unitBarcode: admin.batchNo,
    totalVolumeMl: input.totalVolumeMl,
    status: 'completed',
  };
}

/** PATCH /transfusions/:id: a vitals check, a reaction (stops it), or the end of the transfusion */
export async function updateTransfusion(
  hospitalId: string,
  administrationId: string,
  userId: string,
  userRole: string,
  input: UpdateTransfusionInput,
) {
  if (input.end) {
    return completeBloodTransfusion(hospitalId, administrationId, userId, userRole, input.end);
  }
  if (!input.vitals) {
    throw httpError(400, 'VALIDATION_ERROR', 'Vitals at the time of the check or reaction are required');
  }
  return recordTransfusionReactionCheck(hospitalId, administrationId, userId, userRole, {
    checkMinute: input.checkMinute ?? 15,
    vitals: input.vitals,
    hasReaction: !!input.reaction,
    symptoms: input.reaction?.symptoms,
    immediateAction: input.reaction?.immediateAction,
  });
}
