import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { verifyPatientIdentity } from '../common/identityConfirmation';
import { verifyAndConsumeSecondPersonToken } from '../common/secondPersonToken';
import { getNurseClinicalSettings, isHighAlertOrder } from '../common/clinicalSettings';
import { assertOrderGiveable } from './mar.service';
import { InfusionEventInput } from './infusions.schemas';

function httpError(status: number, code: string, message: string, details?: Record<string, unknown>) {
  return Object.assign(new Error(message), { status, code, ...(details ? { details } : {}) });
}

/** Latest event of the order's infusion; running when it exists and is not a stop */
async function lastInfusionEvent(hospitalId: string, encounterId: string, medicationOrderId: string) {
  const last = await prisma.medicationAdministration.findFirst({
    where: { hospitalId, encounterId, medicationOrderId, kind: 'infusion_event' },
    orderBy: [{ givenAt: 'desc' }, { createdAt: 'desc' }],
  });
  const event = (last?.infusion as Record<string, any> | null)?.event as string | undefined;
  return { last, running: !!last && event !== 'stop' };
}

/**
 * Records an infusion event (Module 7) against the doctor's infusion order of the same encounter:
 * start (order live and supplied, identity confirmed), rate change (titration), bag change, pause / resume, bolus,
 * stop. High-alert drugs (hospital list) need a double check at start and rate change; controlled drugs a witness
 * at start and bag change.
 */
export async function recordInfusionEvent(
  hospitalId: string,
  encounterId: string,
  userId: string,
  userRole: string,
  input: InfusionEventInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });

  if (!input.medicationOrderId) {
    throw httpError(400, 'VALIDATION_ERROR', 'medicationOrderId of the infusion order is required');
  }
  const order = await prisma.medicationOrder.findFirst({
    where: { id: input.medicationOrderId, hospitalId, encounterId: encounter.id },
  });
  if (!order) throw httpError(404, 'NOT_FOUND', 'Infusion order not found for this patient');
  if (order.orderKind !== 'infusion') {
    throw httpError(409, 'NOT_AN_INFUSION_ORDER', 'This order is not an infusion order');
  }

  const { running } = await lastInfusionEvent(hospitalId, encounter.id, order.id);
  if (input.event === 'start' && running) {
    throw httpError(409, 'INFUSION_ALREADY_RUNNING', 'This infusion is already running; record a rate or bag change');
  }
  if (input.event !== 'start' && !running) {
    throw httpError(409, 'INFUSION_NOT_RUNNING', 'This infusion is not running; start it first');
  }
  // A stop is always allowed (the doctor may have stopped the order); anything else needs a live order
  if (input.event !== 'stop') assertOrderGiveable(order, encounter.encounterType);

  const route = input.route || 'IV';
  const downtime = !!input.downtimeEntry;
  const shouldRecordIntake = input.recordIntake ?? true;

  // 1. Identity confirmation when the infusion is started
  if (input.event === 'start') {
    await verifyPatientIdentity(
      hospitalId,
      encounter.patientId,
      userId,
      input.identityMethod
        ? { identityMethod: input.identityMethod, scannedValue: input.scannedValue, confirmed: input.identityConfirmed }
        : undefined,
      `infusion_${input.event}`,
      { encounterId: encounter.id, requireManualConfirmation: true },
    );
  }

  // 2. Second-person checks decided by the server
  const { highAlertDrugs } = await getNurseClinicalSettings(hospitalId);
  const needsDoubleCheck = isHighAlertOrder(order, highAlertDrugs) && (input.event === 'start' || input.event === 'rate_change');
  const needsWitness = order.controlledDrug && (input.event === 'start' || input.event === 'bag_change');
  if (needsDoubleCheck && !input.confirmationToken) {
    throw httpError(409, 'SECOND_CHECK_REQUIRED', 'High-alert infusion needs a second nurse double-check', { check: 'double_check' });
  }
  if (needsWitness && !input.witnessToken) {
    throw httpError(409, 'SECOND_CHECK_REQUIRED', 'Controlled-drug infusion needs a witness', { check: 'witness' });
  }
  const doubleCheckedBy = needsDoubleCheck
    ? verifyAndConsumeSecondPersonToken(input.confirmationToken!, hospitalId, userId, 'double_check').secondUserId
    : null;
  const witnessedBy = needsWitness
    ? verifyAndConsumeSecondPersonToken(input.witnessToken!, hospitalId, userId, 'witness').secondUserId
    : null;

  const now = new Date();
  const status = input.event === 'stop' ? 'completed' : 'in_progress';

  const infusionPayload = {
    event: input.event,
    medicationOrderId: order.id,
    fluidName: input.fluidName,
    additive: input.additive || null,
    rate: input.rate,
    rateUnit: input.rateUnit,
    doseRate: input.doseRate || null,
    doseRateUnit: input.doseRateUnit || null,
    volumeInfused: input.volumeInfused || 0,
    totalVolume: input.totalVolume || null,
    site: input.site,
    route,
    pumpAlarm: input.pumpAlarm || null,
    reason: input.reason || null,
  };

  const adminRecord = await prisma.$transaction(async (tx) => {
    // 3. Create medication_administrations entry
    const createdAdmin = await tx.medicationAdministration.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        medicationOrderId: order.id,
        kind: 'infusion_event',
        status,
        givenAt: now,
        givenBy: userId,
        doseGiven: `${input.rate} ${input.rateUnit}`,
        doseUnit: input.rateUnit,
        route,
        site: input.site,
        batchNo: input.batchNo || null,
        reason: input.reason || null,
        doubleCheckedBy,
        witnessedBy,
        identityMethod: input.event === 'start' ? input.identityMethod ?? null : null,
        infusion: infusionPayload,
        downtimeEntry: downtime,
      },
    });

    // 4. Auto-record intake observation if volume infused is provided
    if (shouldRecordIntake && input.volumeInfused && input.volumeInfused > 0) {
      await tx.observation.create({
        data: {
          hospitalId,
          patientId: encounter.patientId,
          encounterId: encounter.id,
          obsType: 'intake',
          subType: 'iv',
          valueNum: input.volumeInfused,
          valueText: `${input.volumeInfused} mL`,
          unit: 'ml',
          note: `Infusion ${input.event}: ${input.fluidName}${input.additive ? ' + ' + input.additive : ''} at ${input.rate} ${input.rateUnit}`,
          downtimeEntry: downtime,
          recordedAt: now,
          recordedBy: userId,
          recordedRole: userRole,
          status: 'valid',
        },
      });
    }

    return createdAdmin;
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.infusion.recorded',
    module: 'nurse',
    entityId: adminRecord.id,
    newValues: {
      encounterId: encounter.id,
      patientNo: encounter.patient.patientNo,
      medicationOrderId: order.id,
      event: input.event,
      fluidName: input.fluidName,
      rate: `${input.rate} ${input.rateUnit}`,
      volumeInfused: input.volumeInfused,
      pumpAlarm: input.pumpAlarm ?? null,
      doubleCheckedBy,
      witnessedBy,
    },
  });

  return {
    success: true,
    administrationId: adminRecord.id,
    event: input.event,
    fluidName: input.fluidName,
    rate: `${input.rate} ${input.rateUnit}`,
    doubleCheckedBy,
    witnessedBy,
    status,
    infusion: infusionPayload,
  };
}

/**
 * Returns current active infusions and infusion history for an encounter.
 */
export async function getInfusions(hospitalId: string, encounterId: string) {
  const events = await prisma.medicationAdministration.findMany({
    where: {
      hospitalId,
      encounterId,
      kind: 'infusion_event',
    },
    include: {
      adminUser: { select: { id: true, name: true } },
      doubleChecker: { select: { id: true, name: true } },
    },
    orderBy: [{ givenAt: 'desc' }, { createdAt: 'desc' }],
  });

  // Active infusions: the latest event per order (or fluid + site for older rows) that is not a stop
  const activeMap = new Map<string, any>();
  for (const ev of events) {
    const inf = (ev.infusion as any) || {};
    const key = ev.medicationOrderId ?? `${inf.fluidName}_${inf.site}`;
    if (!activeMap.has(key)) {
      if (inf.event !== 'stop') {
        activeMap.set(key, {
          medicationOrderId: ev.medicationOrderId,
          fluidName: inf.fluidName,
          additive: inf.additive,
          currentRate: `${inf.rate} ${inf.rateUnit}`,
          doseRate: inf.doseRate ? `${inf.doseRate} ${inf.doseRateUnit}` : null,
          site: inf.site,
          route: inf.route,
          lastEvent: inf.event,
          lastEventAt: ev.givenAt,
          administeredBy: ev.adminUser?.name,
          doubleCheckedBy: ev.doubleChecker?.name || null,
        });
      } else {
        // Stopped, so mark inactive
        activeMap.set(key, null);
      }
    }
  }

  const activeInfusions = Array.from(activeMap.values()).filter(Boolean);

  return {
    totalEvents: events.length,
    activeInfusions,
    history: events.map((ev) => ({
      id: ev.id,
      medicationOrderId: ev.medicationOrderId,
      givenAt: ev.givenAt,
      givenBy: ev.adminUser?.name,
      doubleCheckedBy: ev.doubleChecker?.name || null,
      identityMethod: ev.identityMethod,
      downtimeEntry: ev.downtimeEntry,
      infusion: ev.infusion,
    })),
  };
}
