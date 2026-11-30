import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { verifyPatientIdentity } from '../common/identityConfirmation';
import { verifyAndConsumeSecondPersonToken } from '../common/secondPersonToken';
import {
  DEFAULT_DOSE_SLOT_TIMES,
  DoseSlotTimes,
  getNurseClinicalSettings,
  isHighAlertOrder,
  getCurrentShift,
} from '../common/clinicalSettings';
import { getNextSequenceNumber } from '../../common/numbering';
import { toDateOnly } from '../../../../utils/dates';
import { createEscalatingAlert, getEscalationSettings } from '../../clinical/escalation/escalation.service';
import { createIndent } from '../indents/indents.service';
import { openControlledDrugRegister, appendRegisterEntry } from './controlledDrugs.service';
import {
  AdministerDoseInput,
  NotGivenDoseInput,
  HoldDoseInput,
  AwaitingPharmacyInput,
  AdministerPrnInput,
  RecordPrnEffectInput,
  AdministerStatInput,
  CorrectAdministrationInput,
} from './mar.schemas';

const IST_OFFSET_MIN = 330;
const DAY_MS = 86400000;
const PATTERN_RE = /^\d+(\.\d+)?(-\d+(\.\d+)?){1,3}$/;

/** Order statuses whose doses may be scheduled and given */
export const GIVEABLE_ORDER_STATUSES = ['signed', 'verified', 'active'];

// Classic clock-slot codes (IST hours); 24 = midnight at the end of the day
const CLOCK_SLOT_HOURS: Record<string, number[]> = {
  OD: [9], ONCE_DAILY: [9],
  BD: [9, 21], BID: [9, 21], TWICE_DAILY: [9, 21], Q12H: [9, 21],
  TDS: [6, 14, 22], TID: [6, 14, 22], THRICE_DAILY: [6, 14, 22], Q8H: [6, 14, 22],
  QID: [6, 12, 18, 24], FOUR_TIMES_DAILY: [6, 12, 18, 24],
  Q4H: [0, 4, 8, 12, 16, 20],
  Q6H: [0, 6, 12, 18],
};

// Day rules from the frequency masters: day offsets (from the order's start day) on which doses fall
function isDoseDay(code: string, dayIndex: number, startIstDay: Date, istDay: Date): boolean {
  switch (code) {
    case 'ALT_DAYS':
      return dayIndex % 2 === 0;
    case 'WEEKLY':
    case 'WEEKLY_1':
      return dayIndex % 7 === 0;
    case 'WEEKLY_2':
      return [0, 3].includes(dayIndex % 7);
    case 'WEEKLY_3':
      return [0, 2, 4].includes(dayIndex % 7);
    case 'MONTHLY':
      return istDay.getUTCDate() === startIstDay.getUTCDate();
    default:
      return true;
  }
}

function parseHm(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

// Minutes after IST midnight for each dose position of a pattern such as 1-0-1 or 1-1-1-1
function patternSlotMinutes(pattern: string, slots: DoseSlotTimes): number[] {
  const parts = pattern.split('-').map(Number);
  const positions =
    parts.length === 4
      ? [slots.morning, slots.afternoon, slots.evening, slots.night]
      : parts.length === 3
        ? [slots.morning, slots.afternoon, slots.night]
        : [slots.morning, slots.night];
  return parts.flatMap((qty, i) => (qty > 0 ? [parseHm(positions[i])] : []));
}

// IST calendar day of `d` as UTC midnight
function istDayOf(d: Date): Date {
  const shifted = new Date(d.getTime() + IST_OFFSET_MIN * 60000);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()));
}

/**
 * Computes scheduled dose times (IST) for an order within a future window.
 * Slots come from the dose pattern (1-0-1) or a clock code (BD, Q6H); the frequency code
 * (DAILY, ALT_DAYS, WEEKLY_n, MONTHLY) decides which days; startAt / stopAt bound the schedule.
 */
export function getScheduleTimes(
  frequencyCode: string,
  windowHours: number = 24,
  startFrom: Date = new Date(),
  opts: { pattern?: string | null; startAt?: Date | null; stopAt?: Date | null; slotTimes?: DoseSlotTimes } = {},
): Date[] {
  const code = frequencyCode.toUpperCase().trim();
  if (code === 'SOS' || code === 'STAT') return [];

  const slots = opts.slotTimes ?? DEFAULT_DOSE_SLOT_TIMES;
  const pattern = PATTERN_RE.test(code) ? code : opts.pattern && PATTERN_RE.test(opts.pattern) ? opts.pattern : null;
  const slotMinutes = pattern
    ? patternSlotMinutes(pattern, slots)
    : (CLOCK_SLOT_HOURS[code] ?? [9]).map((h) => h * 60);

  const from = opts.startAt && opts.startAt > startFrom ? opts.startAt : startFrom;
  let windowEnd = new Date(startFrom.getTime() + windowHours * 3600000);
  if (opts.stopAt && opts.stopAt < windowEnd) windowEnd = opts.stopAt;

  const startIstDay = istDayOf(opts.startAt ?? startFrom);
  const times: Date[] = [];
  const firstDay = istDayOf(from);
  for (let day = firstDay.getTime(); day <= windowEnd.getTime() + DAY_MS; day += DAY_MS) {
    const istDay = new Date(day);
    const dayIndex = Math.round((day - startIstDay.getTime()) / DAY_MS);
    if (!isDoseDay(code, dayIndex, startIstDay, istDay)) continue;
    for (const minutes of slotMinutes) {
      const slot = new Date(day + (minutes - IST_OFFSET_MIN) * 60000);
      if (slot >= from && slot <= windowEnd) times.push(slot);
    }
  }

  return times.sort((a, b) => a.getTime() - b.getTime());
}

/**
 * Generates future scheduled administration rows in medication_administrations (48 h rolling window).
 * Rows for a replacement order (doctor modified the previous one) carry change_flag for nurse acknowledgement.
 */
export async function generateSchedulesForEncounter(
  hospitalId: string,
  encounterId: string,
  windowHours: number = 48,
) {
  await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
  });

  const now = new Date();
  const activeOrders = await prisma.medicationOrder.findMany({
    where: {
      hospitalId,
      encounterId,
      status: { in: GIVEABLE_ORDER_STATUSES },
      orderKind: 'scheduled',
      OR: [{ stopAt: null }, { stopAt: { gt: now } }],
    },
    include: { replacedOrders: { select: { id: true }, take: 1 } },
  });
  const { doseSlotTimes } = await getNurseClinicalSettings(hospitalId);

  let createdCount = 0;

  for (const order of activeOrders) {
    const dueTimes = getScheduleTimes(order.frequencyCode, windowHours, now, {
      pattern: order.pattern,
      startAt: order.startAt,
      stopAt: order.stopAt,
      slotTimes: doseSlotTimes,
    });
    const isReplacement = order.replacedOrders.length > 0;

    for (const dueAt of dueTimes) {
      // Check if slot already exists within 30 minutes of dueAt
      const windowStart = new Date(dueAt.getTime() - 30 * 60000);
      const windowEnd = new Date(dueAt.getTime() + 30 * 60000);

      const existing = await prisma.medicationAdministration.findFirst({
        where: {
          hospitalId,
          medicationOrderId: order.id,
          dueAt: { gte: windowStart, lte: windowEnd },
        },
      });

      if (!existing) {
        await prisma.medicationAdministration.create({
          data: {
            hospitalId,
            patientId: order.patientId,
            encounterId,
            medicationOrderId: order.id,
            kind: 'scheduled',
            dueAt,
            status: 'due',
            doseGiven: order.dose,
            doseUnit: order.doseUnit,
            route: order.route,
            changeFlag: isReplacement,
          },
        });
        createdCount++;
      }
    }
  }

  return { success: true, createdCount };
}

/**
 * Retrieves the full Medication Administration Record (MAR) chart for an encounter.
 */
export async function getPatientMarChart(hospitalId: string, encounterId: string) {
  // Auto-generate upcoming schedule for the next 24 hours
  await generateSchedulesForEncounter(hospitalId, encounterId).catch(() => {});

  const orders = await prisma.medicationOrder.findMany({
    where: {
      hospitalId,
      encounterId,
      status: { in: ['signed', 'verified', 'active', 'draft'] },
    },
    include: {
      prescriber: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const administrations = await prisma.medicationAdministration.findMany({
    where: {
      hospitalId,
      encounterId,
    },
    include: {
      medicationOrder: true,
      adminUser: { select: { id: true, name: true } },
      doubleChecker: { select: { id: true, name: true } },
      witness: { select: { id: true, name: true } },
    },
    orderBy: { dueAt: 'asc' },
  });

  const now = new Date();
  const overdueMin = await getDoseOverdueMinutes(hospitalId);
  // Rows replaced by a correction stay visible, struck through (PART D)
  const supersededIds = new Set(administrations.map((a) => a.correctionOfId).filter(Boolean) as string[]);
  // Awaiting pharmacy: an open indent line for the order
  const openIndents = await prisma.stockDocument.findMany({
    where: { hospitalId, docType: 'requisition', status: { in: ['draft', 'submitted', 'approved', 'sent', 'partially_received'] } },
    select: { id: true, docNo: true, lines: true },
  });
  const awaitingOrders = new Set<string>();
  for (const doc of openIndents) {
    for (const line of (Array.isArray(doc.lines) ? doc.lines : []) as any[]) {
      if (line?.medicationOrderId) awaitingOrders.add(line.medicationOrderId);
    }
  }

  // Categorize
  const scheduledDoses = administrations
    .filter((a) => a.kind === 'scheduled')
    .map((a) => {
      const isOverdue = a.status === 'due' && !!a.dueAt && a.dueAt.getTime() + overdueMin * 60000 < now.getTime();
      return {
        ...a,
        isOverdue,
        superseded: supersededIds.has(a.id),
        changePendingAck: a.changeFlag && !a.changeAckBy,
        awaitingPharmacy: a.status === 'due' && !!a.medicationOrderId && awaitingOrders.has(a.medicationOrderId),
      };
    });

  const prnOrders = orders.filter((o) => o.orderKind === 'prn');
  const statOrders = orders.filter((o) => o.orderKind === 'stat');
  const prnAdministrations = administrations.filter((a) => a.kind === 'prn');
  const statAdministrations = administrations.filter((a) => a.kind === 'stat');

  return {
    encounterId,
    activeOrderCount: orders.length,
    scheduledDoses,
    prnOrders: prnOrders.map((o) => ({
      orderId: o.id,
      name: o.name,
      dose: o.dose,
      doseUnit: o.doseUnit,
      route: o.route,
      instruction: o.instruction,
      prnMaxPerDay: o.prnMaxPerDay,
      controlledDrug: o.controlledDrug,
      prescriber: o.prescriber.name,
      todayGivenCount: prnAdministrations.filter(
        (a) =>
          a.medicationOrderId === o.id &&
          ADMINISTERED_STATUSES.includes(a.status) &&
          !supersededIds.has(a.id) &&
          !!a.givenAt &&
          a.givenAt.getTime() > now.getTime() - DAY_MS,
      ).length,
    })),
    prnHistory: prnAdministrations,
    statOrders: statOrders.map((o) => ({
      orderId: o.id,
      name: o.name,
      dose: o.dose,
      doseUnit: o.doseUnit,
      route: o.route,
      instruction: o.instruction,
      status: o.status,
      administration: statAdministrations.find((a) => a.medicationOrderId === o.id) || null,
    })),
  };
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

function httpError(status: number, code: string, message: string, details?: Record<string, unknown>) {
  return Object.assign(new Error(message), { status, code, ...(details ? { details } : {}) });
}

// Dose rows a nurse can still record against
const OPEN_DOSE_STATUSES = ['due'];
// Statuses that mean the medicine went into the patient (controlled-drug balance, PRN counts)
export const ADMINISTERED_STATUSES = ['given', 'late'];

/** Minutes after due time before a scheduled dose counts as overdue (hospital_settings 'escalation'.dose_overdue) */
export async function getDoseOverdueMinutes(hospitalId: string): Promise<number> {
  return (await getEscalationSettings(hospitalId)).windows.dose_overdue;
}

function identityOf(input: { identityMethod?: 'scan' | 'manual'; scannedValue?: string; identityConfirmed?: boolean }) {
  return input.identityMethod
    ? { identityMethod: input.identityMethod, scannedValue: input.scannedValue, confirmed: input.identityConfirmed }
    : undefined;
}

/**
 * Give-dose guard (PART T5): the order is live (signed / verified / active, not stopped) and supplied by
 * pharmacy (dispensed / partly), unless it is a STAT in emergency or a verbal order executed at once.
 */
export function assertOrderGiveable(
  order: { status: string; stopAt: Date | null; pharmacyStatus: string | null; orderKind: string; verbalOrder: boolean },
  encounterType: string,
) {
  const now = new Date();
  if (!GIVEABLE_ORDER_STATUSES.includes(order.status) || (order.stopAt && order.stopAt <= now)) {
    throw httpError(409, 'ORDER_NOT_ACTIVE', `Medication order is ${order.status}; dose cannot be given`);
  }
  const supplied = order.pharmacyStatus === 'dispensed' || order.pharmacyStatus === 'partly_dispensed';
  const emergencyStat = order.orderKind === 'stat' && encounterType === 'emergency';
  if (!supplied && !emergencyStat && !order.verbalOrder) {
    throw httpError(409, 'AWAITING_PHARMACY', 'Medicine not yet supplied by pharmacy (awaiting pharmacy)');
  }
}

/** High-alert drugs need a double-check token, controlled drugs a witness token (409 SECOND_CHECK_REQUIRED). */
export function requireSecondPersonTokens(
  isHighAlert: boolean,
  isControlled: boolean,
  confirmationToken?: string,
  witnessToken?: string,
) {
  if (isHighAlert && !confirmationToken) {
    throw httpError(409, 'SECOND_CHECK_REQUIRED', 'High-alert medicine needs a second nurse double-check', { check: 'double_check' });
  }
  if (isControlled && !witnessToken) {
    throw httpError(409, 'SECOND_CHECK_REQUIRED', 'Controlled drug needs a witness', { check: 'witness' });
  }
}

/** Give / not-given / hold apply to scheduled doses; STAT, PRN, infusion and transfusion rows have their own actions */
function assertScheduledDose(admin: { kind: string }) {
  if (admin.kind === 'scheduled') return;
  const use =
    admin.kind === 'stat'
      ? 'POST /encounters/:id/stat'
      : admin.kind === 'prn'
        ? 'POST /encounters/:id/prn'
        : admin.kind === 'transfusion'
          ? 'PATCH /transfusions/:id'
          : 'POST /encounters/:id/infusions/:orderId/event';
  throw httpError(409, 'NOT_A_SCHEDULED_DOSE', `This is a ${admin.kind} record; use ${use}`);
}

/** Locks the dose row; a concurrent request waits here, then sees it charted and gets 409. */
async function lockOpenAdministration(tx: Tx, hospitalId: string, administrationId: string) {
  const rows = await tx.$queryRaw<{ status: string }[]>`
    SELECT status FROM medication_administrations
    WHERE id = ${administrationId}::uuid AND hospital_id = ${hospitalId}::uuid
    FOR UPDATE`;
  if (!rows[0] || !OPEN_DOSE_STATUSES.includes(rows[0].status)) {
    throw httpError(409, 'DOSE_ALREADY_CHARTED', `Dose has already been charted${rows[0] ? ` as ${rows[0].status}` : ''}`);
  }
}

/** Ward of a bed (bed → room → ward) */
export async function wardOfBed(db: Tx | typeof prisma, hospitalId: string, bedId: string | null): Promise<string | null> {
  if (!bedId) return null;
  const bed = await db.location.findFirst({ where: { id: bedId, hospitalId }, select: { parentId: true } });
  const room = bed?.parentId
    ? await db.location.findFirst({ where: { id: bed.parentId, hospitalId }, select: { parentId: true } })
    : null;
  return room?.parentId ?? null;
}

/**
 * Writes the 'give' entry into the ward's controlled-drug register in the caller's transaction (PART T5).
 * The latest open register for the ward and item is used; with none open, the current shift's register is opened
 * from the previous closing balance. A controlled drug that cannot be accounted for is refused, never skipped.
 */
async function recordControlledDrugGive(
  tx: Tx,
  hospitalId: string,
  bedId: string | null,
  drugCode: string | null,
  entry: { adminId: string; qty: number; nurseId: string; witnessId: string | null; at: Date },
) {
  const wardId = await wardOfBed(tx, hospitalId, bedId);
  if (!wardId) {
    throw httpError(409, 'CONTROLLED_REGISTER_NOT_OPEN', 'Controlled drug can only be given to a patient in a ward bed with a controlled-drug register');
  }
  const item = drugCode ? await tx.item.findFirst({ where: { hospitalId, code: drugCode } }) : null;
  if (!item) {
    throw httpError(409, 'CONTROLLED_REGISTER_NOT_OPEN', 'Controlled drug is not in the stock master; the ward register cannot account for it');
  }
  const registerId = await lockRegisterForGive(tx, hospitalId, wardId, item.id, entry.at);
  await appendRegisterEntry(tx, registerId, 'given', entry.qty, {
    type: 'give',
    qty: entry.qty,
    adminId: entry.adminId,
    nurseId: entry.nurseId,
    witnessId: entry.witnessId,
    at: entry.at.toISOString(),
  });
}

/** The open register a give is booked against (row-locked), opening the current shift's register if needed */
async function lockRegisterForGive(tx: Tx, hospitalId: string, wardId: string, itemId: string, at: Date): Promise<string> {
  const open = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM controlled_drug_register
    WHERE hospital_id = ${hospitalId}::uuid AND ward_id = ${wardId}::uuid AND item_id = ${itemId}::uuid AND status = 'open'
    ORDER BY shift_date DESC, created_at DESC
    LIMIT 1
    FOR UPDATE`;
  if (open[0]) return open[0].id;
  const shift = await getCurrentShift(hospitalId, at);
  const opened = await openControlledDrugRegister(hospitalId, wardId, itemId, toDateOnly(shift.start), shift.name, tx);
  // This shift's register was already counted and sealed: nothing may be booked into it
  const row = await tx.controlledDrugRegister.findUniqueOrThrow({ where: { id: opened.id }, select: { status: true } });
  if (row.status !== 'open') {
    throw httpError(409, 'CONTROLLED_REGISTER_NOT_OPEN', "This shift's controlled-drug register is already closed; the next shift's register must be opened first");
  }
  return opened.id;
}

/**
 * Administers a scheduled dose.
 */
export async function administerDose(
  hospitalId: string,
  administrationId: string,
  userId: string,
  userRole: string,
  input: AdministerDoseInput,
) {
  const admin = await prisma.medicationAdministration.findFirstOrThrow({
    where: { id: administrationId, hospitalId },
    include: {
      medicationOrder: true,
      encounter: { include: { currentBed: true } },
    },
  });

  assertScheduledDose(admin);
  if (!OPEN_DOSE_STATUSES.includes(admin.status)) {
    throw httpError(409, 'DOSE_ALREADY_CHARTED', `Dose is already charted as ${admin.status}`);
  }
  if (!admin.medicationOrder) {
    throw httpError(409, 'ORDER_NOT_ACTIVE', 'Dose has no medication order');
  }
  assertOrderGiveable(admin.medicationOrder, admin.encounter.encounterType);

  // 1. Patient identity verification
  await verifyPatientIdentity(hospitalId, admin.patientId, userId, identityOf(input), 'medication_administration', {
    encounterId: admin.encounterId,
    requireManualConfirmation: true,
  });
  const identityMethod = input.identityMethod;

  const order = admin.medicationOrder;
  const { highAlertDrugs } = await getNurseClinicalSettings(hospitalId);
  const isHighAlert = isHighAlertOrder(order, highAlertDrugs);
  const isControlled = order.controlledDrug;
  requireSecondPersonTokens(isHighAlert, isControlled, input.confirmationToken, input.witnessToken);

  // 2. Performed-at time and late doses: after the overdue window a reason is required and the dose is 'late'
  const now = new Date();
  const performedAt = input.performedAt ? new Date(input.performedAt) : now;
  const maxBackdateH = input.downtimeEntry ? 7 * 24 : 24;
  if (performedAt.getTime() < now.getTime() - maxBackdateH * 3600000) {
    throw httpError(400, 'VALIDATION_ERROR', `performedAt can be at most ${maxBackdateH} hours in the past`);
  }
  const overdueMin = await getDoseOverdueMinutes(hospitalId);
  const isLate = admin.kind === 'scheduled' && !!admin.dueAt && performedAt.getTime() > admin.dueAt.getTime() + overdueMin * 60000;
  if (isLate && !(input.reason && input.reason.trim().length >= 3)) {
    throw httpError(409, 'LATE_REASON_REQUIRED', `Dose is more than ${overdueMin} minutes late; record the reason`);
  }
  const status = isLate ? 'late' : 'given';

  let doubleCheckedBy: string | null = null;
  let witnessedBy: string | null = null;

  const updated = await prisma.$transaction(async (tx) => {
    // Lock the dose row: a concurrent give waits here, then sees it charted and gets 409
    await lockOpenAdministration(tx, hospitalId, admin.id);

    // Tokens are checked only after the lock, so a losing concurrent request does not burn them
    if (isHighAlert) {
      doubleCheckedBy = verifyAndConsumeSecondPersonToken(input.confirmationToken!, hospitalId, userId, 'double_check').secondUserId;
    }
    if (isControlled) {
      witnessedBy = verifyAndConsumeSecondPersonToken(input.witnessToken!, hospitalId, userId, 'witness').secondUserId;
    }

    const row = await tx.medicationAdministration.update({
      where: { id: admin.id },
      data: {
        status,
        givenAt: performedAt,
        givenBy: userId,
        doseGiven: input.doseGiven,
        doseUnit: input.doseUnit,
        route: input.route,
        site: input.site || null,
        batchNo: input.batchNo || null,
        reason: input.reason || null,
        doubleCheckedBy,
        witnessedBy,
        identityMethod,
        downtimeEntry: !!input.downtimeEntry,
      },
    });

    if (isControlled) {
      await recordControlledDrugGive(tx, hospitalId, admin.encounter.currentBedId, order.drugCode, {
        adminId: admin.id,
        qty: parseFloat(input.doseGiven) || 1,
        nurseId: userId,
        witnessId: witnessedBy,
        at: performedAt,
      });
    }
    return row;
  });

  await audit({
    userId,
    hospitalId,
    action: isLate ? 'nurse.medication.given_late' : 'nurse.medication.given',
    module: 'nurse',
    entityId: admin.id,
    newValues: {
      encounterId: admin.encounterId,
      medicationName: admin.medicationOrder?.name,
      doseGiven: `${input.doseGiven} ${input.doseUnit}`,
      route: input.route,
      performedAt,
      reason: input.reason ?? null,
      doubleCheckedBy,
      witnessedBy,
      downtimeEntry: !!input.downtimeEntry,
    },
  });

  return {
    success: true,
    administrationId: updated.id,
    status,
    givenAt: updated.givenAt,
    doseGiven: `${updated.doseGiven} ${updated.doseUnit}`,
    late: isLate,
    doubleCheckedBy,
    witnessedBy,
  };
}

/**
 * Marks a scheduled dose as not given, held, or refused; the treating / duty doctor is alerted (PART T5).
 */
export async function markDoseNotGiven(
  hospitalId: string,
  administrationId: string,
  userId: string,
  userRole: string,
  input: NotGivenDoseInput,
) {
  const admin = await prisma.medicationAdministration.findFirstOrThrow({
    where: { id: administrationId, hospitalId },
    include: { medicationOrder: true, patient: { select: { fullName: true, patientNo: true } } },
  });
  assertScheduledDose(admin);
  if (!OPEN_DOSE_STATUSES.includes(admin.status)) {
    throw httpError(409, 'DOSE_ALREADY_CHARTED', `Dose is already charted as ${admin.status}`);
  }

  const now = new Date();
  const performedAt = input.performedAt ? new Date(input.performedAt) : now;

  const updated = await prisma.$transaction(async (tx) => {
    await lockOpenAdministration(tx, hospitalId, admin.id);
    return tx.medicationAdministration.update({
      where: { id: admin.id },
      data: {
        status: input.status,
        givenAt: performedAt,
        givenBy: userId,
        reason: input.reason,
        downtimeEntry: !!input.downtimeEntry,
      },
    });
  });

  // Missed doses alert the doctor (PART C3); back-entered paper records describe the past and do not alert
  let alertId: string | null = null;
  if (!input.downtimeEntry) {
    const label = input.status === 'held' ? 'held' : input.status === 'refused' ? 'refused by patient' : 'not given';
    const alert = await createEscalatingAlert(hospitalId, {
      encounterId: admin.encounterId,
      patientId: admin.patientId,
      alertType: 'dose_not_given',
      level: 2,
      message: `DOSE_NOT_GIVEN: ${admin.medicationOrder?.name ?? 'Dose'} for ${admin.patient.fullName} (${admin.patient.patientNo}) ${label}. Reason: ${input.reason}`,
      window: 'dose_overdue',
      startRole: 'duty_doctor',
      alsoNotify: ['treating_doctor'],
      sourceType: 'medication_administration',
      sourceId: admin.id,
      dedupe: true,
    });
    alertId = alert.id;
  }

  await audit({
    userId,
    hospitalId,
    action: `nurse.medication.${input.status}`,
    module: 'nurse',
    entityId: admin.id,
    newValues: {
      encounterId: admin.encounterId,
      medicationName: admin.medicationOrder?.name,
      status: input.status,
      reason: input.reason,
      alertId,
    },
  });

  return {
    success: true,
    administrationId: updated.id,
    status: updated.status,
    reason: updated.reason,
    alertId,
  };
}

/** Nurse holds a scheduled dose (e.g. BP low before an antihypertensive); recorded as 'held' with reason */
export async function holdDose(hospitalId: string, administrationId: string, userId: string, userRole: string, input: HoldDoseInput) {
  return markDoseNotGiven(hospitalId, administrationId, userId, userRole, { status: 'held', reason: input.reason });
}

/**
 * Nurse acknowledges a dose whose schedule the doctor changed (change_flag); sets change_ack_by / at.
 */
export async function acknowledgeScheduleChange(hospitalId: string, administrationId: string, userId: string, note?: string) {
  const admin = await prisma.medicationAdministration.findFirstOrThrow({ where: { id: administrationId, hospitalId } });
  if (!admin.changeFlag) {
    throw httpError(409, 'NO_CHANGE_TO_ACKNOWLEDGE', 'This dose has no doctor change to acknowledge');
  }
  if (admin.changeAckBy) {
    return { success: true, administrationId: admin.id, changeAckBy: admin.changeAckBy, changeAckAt: admin.changeAckAt, alreadyAcknowledged: true };
  }
  const now = new Date();
  const updated = await prisma.medicationAdministration.update({
    where: { id: admin.id },
    data: { changeAckBy: userId, changeAckAt: now },
  });
  // The order-change alert for this replacement order is acknowledged with it
  await prisma.alert.updateMany({
    where: {
      hospitalId,
      alertType: 'medication_modified',
      sourceType: 'medication_order',
      sourceId: admin.medicationOrderId ?? undefined,
      status: { in: ['open', 'escalated'] },
    },
    data: { status: 'acknowledged', acknowledgedBy: userId, acknowledgedAt: now, actionNote: note ?? 'Schedule change acknowledged' },
  });
  await audit({
    userId,
    hospitalId,
    action: 'nurse.medication.change_acknowledged',
    module: 'nurse',
    entityId: admin.id,
    newValues: { encounterId: admin.encounterId, medicationOrderId: admin.medicationOrderId, note: note ?? null },
  });
  return { success: true, administrationId: updated.id, changeAckBy: updated.changeAckBy, changeAckAt: updated.changeAckAt };
}

/**
 * Medication round (Module 6): open doses due in a window across the nurse's patients this shift, grouped by
 * patient; earlier doses still due are included as overdue. Default window: one hour either side of now.
 */
export async function getMedicationRound(hospitalId: string, userId: string, fromStr?: string, toStr?: string) {
  const now = new Date();
  const from = fromStr ? new Date(fromStr) : new Date(now.getTime() - 3600000);
  const to = toStr ? new Date(toStr) : new Date(now.getTime() + 3600000);
  if (!(from < to)) throw httpError(400, 'VALIDATION_ERROR', 'from must be before to');

  const assignments = await prisma.nurseAssignment.findMany({
    where: { hospitalId, nurseUserId: userId, status: 'active', validFrom: { lte: now }, validTo: { gte: now } },
    select: { bedIds: true },
  });
  const bedIds = [...new Set(assignments.flatMap((a) => a.bedIds))];
  if (bedIds.length === 0) return { from, to, patients: [], totalDoses: 0 };

  const encounters = await prisma.encounter.findMany({
    where: { hospitalId, currentBedId: { in: bedIds }, status: { notIn: ['closed', 'expired', 'cancelled', 'discharged'] } },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true } },
      currentBed: { select: { id: true, code: true, name: true } },
    },
  });
  const overdueMin = await getDoseOverdueMinutes(hospitalId);
  const doses = await prisma.medicationAdministration.findMany({
    where: {
      hospitalId,
      encounterId: { in: encounters.map((e) => e.id) },
      kind: 'scheduled',
      status: 'due',
      dueAt: { lte: to },
    },
    include: { medicationOrder: true },
    orderBy: { dueAt: 'asc' },
  });
  const { highAlertDrugs } = await getNurseClinicalSettings(hospitalId);

  const patients = encounters
    .map((e) => ({
      encounterId: e.id,
      patient: e.patient,
      bed: e.currentBed,
      doses: doses
        .filter((d) => d.encounterId === e.id)
        .map((d) => ({
          administrationId: d.id,
          dueAt: d.dueAt,
          medication: d.medicationOrder?.name,
          dose: d.doseGiven,
          doseUnit: d.doseUnit,
          route: d.route,
          changeFlag: d.changeFlag && !d.changeAckBy,
          highAlert: d.medicationOrder ? isHighAlertOrder(d.medicationOrder, highAlertDrugs) : false,
          controlledDrug: !!d.medicationOrder?.controlledDrug,
          overdue: !!d.dueAt && d.dueAt.getTime() + overdueMin * 60000 < now.getTime(),
          inWindow: !!d.dueAt && d.dueAt >= from,
        })),
    }))
    .filter((p) => p.doses.length > 0);

  return { from, to, patients, totalDoses: patients.reduce((n, p) => n + p.doses.length, 0) };
}

/**
 * Medicine not available on the ward: raise an urgent pharmacy indent linked to the order. The MAR shows the dose
 * as awaiting pharmacy while an indent line for the order is open.
 */
export async function markAwaitingPharmacy(
  hospitalId: string,
  administrationId: string,
  userId: string,
  input: AwaitingPharmacyInput,
) {
  const admin = await prisma.medicationAdministration.findFirstOrThrow({
    where: { id: administrationId, hospitalId },
    include: { medicationOrder: true },
  });
  if (!OPEN_DOSE_STATUSES.includes(admin.status) || !admin.medicationOrder) {
    throw httpError(409, 'DOSE_ALREADY_CHARTED', `Dose is already charted as ${admin.status}`);
  }
  const order = admin.medicationOrder;
  const item = input.itemId
    ? await prisma.item.findFirst({ where: { id: input.itemId, hospitalId } })
    : order.drugCode
      ? await prisma.item.findFirst({ where: { hospitalId, code: order.drugCode } })
      : null;
  if (!item) {
    throw httpError(400, 'VALIDATION_ERROR', 'Medicine is not in the stock master; send itemId for the indent');
  }
  const indent = await createIndent(hospitalId, userId, {
    fromLocationId: input.fromLocationId,
    toLocationId: input.toLocationId,
    priority: admin.dueAt && admin.dueAt.getTime() <= Date.now() ? 'stat' : 'urgent',
    lines: [
      {
        itemId: item.id,
        quantity: input.quantity,
        medicationOrderId: order.id,
        encounterId: admin.encounterId,
        remarks: input.remarks ?? `Awaiting pharmacy for dose due ${admin.dueAt?.toISOString() ?? ''}`,
      },
    ],
  } as any);
  await audit({
    userId,
    hospitalId,
    action: 'nurse.medication.awaiting_pharmacy',
    module: 'nurse',
    entityId: admin.id,
    newValues: { medicationOrderId: order.id, itemId: item.id, indent },
  });
  return { success: true, administrationId: admin.id, awaitingPharmacy: true, indent };
}

/**
 * Administers an 'as-needed' (PRN) dose.
 */
export async function administerPrn(
  hospitalId: string,
  encounterId: string,
  userId: string,
  userRole: string,
  input: AdministerPrnInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
  });

  const order = await prisma.medicationOrder.findFirstOrThrow({
    where: { id: input.medicationOrderId, hospitalId, encounterId: encounter.id, orderKind: 'prn' },
  });
  assertOrderGiveable(order, encounter.encounterType);

  // Verify identity
  await verifyPatientIdentity(hospitalId, encounter.patientId, userId, identityOf(input), 'prn_medication_administration', {
    encounterId: encounter.id,
    requireManualConfirmation: true,
  });
  const identityMethod = input.identityMethod;

  const now = new Date();

  // Maximum PRN doses in any 24 h (order.prn_max_per_day)
  if (order.prnMaxPerDay) {
    const givenLast24h = await prisma.medicationAdministration.count({
      where: {
        hospitalId,
        medicationOrderId: order.id,
        kind: 'prn',
        status: { in: ADMINISTERED_STATUSES },
        givenAt: { gt: new Date(now.getTime() - DAY_MS) },
        correctionOfId: null,
      },
    });
    if (givenLast24h >= order.prnMaxPerDay) {
      throw httpError(409, 'PRN_MAX_REACHED', `PRN maximum of ${order.prnMaxPerDay} doses in 24 hours reached`);
    }
  }

  const { highAlertDrugs } = await getNurseClinicalSettings(hospitalId);
  const isHighAlert = isHighAlertOrder(order, highAlertDrugs);
  requireSecondPersonTokens(isHighAlert, order.controlledDrug, input.confirmationToken, input.witnessToken);
  const doubleCheckedBy = isHighAlert
    ? verifyAndConsumeSecondPersonToken(input.confirmationToken!, hospitalId, userId, 'double_check').secondUserId
    : null;
  const witnessedBy = order.controlledDrug
    ? verifyAndConsumeSecondPersonToken(input.witnessToken!, hospitalId, userId, 'witness').secondUserId
    : null;

  const taskNo = await getNextSequenceNumber(hospitalId, 'task');

  // Create PRN administration record (and the controlled-drug 'give' entry in the same transaction)
  const admin = await prisma.$transaction(async (tx) => {
    const row = await tx.medicationAdministration.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        medicationOrderId: order.id,
        kind: 'prn',
        status: 'given',
        givenAt: now,
        givenBy: userId,
        doseGiven: input.doseGiven,
        doseUnit: input.doseUnit,
        route: input.route,
        site: input.site || null,
        batchNo: input.batchNo || null,
        reason: input.reason, // indication e.g. Pain 8/10
        doubleCheckedBy,
        witnessedBy,
        identityMethod,
        downtimeEntry: !!input.downtimeEntry,
      },
    });
    if (order.controlledDrug) {
      await recordControlledDrugGive(tx, hospitalId, encounter.currentBedId, order.drugCode, {
        adminId: row.id,
        qty: parseFloat(input.doseGiven) || 1,
        nurseId: userId,
        witnessId: witnessedBy,
        at: now,
      });
    }

    // Re-assessment task linked to this dose (closed by its own effect record)
    await tx.task.create({
      data: {
        hospitalId,
        taskNo,
        taskType: 'nursing',
        title: `Assess PRN Effect: ${order.name} (${input.reason})`,
        priority: 'normal',
        encounterId: encounter.id,
        patientId: encounter.patientId,
        assignedUserId: userId,
        sourceType: 'medication_administration',
        sourceId: row.id,
        dueAt: new Date(now.getTime() + 45 * 60000),
        status: 'pending',
      },
    });
    return row;
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.prn.given',
    module: 'nurse',
    entityId: admin.id,
    newValues: {
      encounterId: encounter.id,
      medicationName: order.name,
      reason: input.reason,
      doseGiven: `${input.doseGiven} ${input.doseUnit}`,
      doubleCheckedBy,
      witnessedBy,
    },
  });

  return {
    success: true,
    administrationId: admin.id,
    kind: 'prn',
    status: 'given',
    givenAt: admin.givenAt,
    reason: admin.reason,
    reassessmentDueAt: new Date(now.getTime() + 45 * 60000),
  };
}

/**
 * Documents PRN effectiveness (once per dose) and closes that dose's re-assessment task.
 */
export async function recordPrnEffectiveness(
  hospitalId: string,
  administrationId: string,
  userId: string,
  input: RecordPrnEffectInput,
) {
  const admin = await prisma.medicationAdministration.findFirst({
    where: { id: administrationId, hospitalId },
    include: { medicationOrder: true },
  });
  if (!admin) throw httpError(404, 'NOT_FOUND', 'Administration not found');
  if (admin.kind !== 'prn' || !ADMINISTERED_STATUSES.includes(admin.status)) {
    throw httpError(409, 'NOT_A_PRN_DOSE', 'Effect can only be recorded for a given PRN dose');
  }
  if (admin.prnEffect) {
    throw httpError(409, 'PRN_EFFECT_ALREADY_RECORDED', 'Effect already recorded for this dose; use a correction');
  }

  const effectAt = input.effectAt ? new Date(input.effectAt) : new Date();
  if (admin.givenAt && effectAt < admin.givenAt) {
    throw httpError(400, 'VALIDATION_ERROR', 'Effect time cannot be before the dose was given');
  }

  const updated = await prisma.medicationAdministration.update({
    where: { id: admin.id },
    data: {
      prnEffect: input.effect,
      prnEffectAt: effectAt,
    },
  });

  // Close only this dose's re-assessment task
  await prisma.task.updateMany({
    where: {
      hospitalId,
      sourceType: 'medication_administration',
      sourceId: admin.id,
      status: 'pending',
    },
    data: {
      status: 'done',
      completedAt: new Date(),
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.prn.effect_recorded',
    module: 'nurse',
    entityId: admin.id,
    newValues: {
      encounterId: admin.encounterId,
      medicationName: admin.medicationOrder?.name,
      effect: input.effect,
      effectAt,
    },
  });

  return {
    success: true,
    administrationId: updated.id,
    prnEffect: updated.prnEffect,
    prnEffectAt: updated.prnEffectAt,
  };
}

/**
 * Administers a STAT (immediate single dose) medication.
 */
export async function administerStat(
  hospitalId: string,
  encounterId: string,
  userId: string,
  userRole: string,
  input: AdministerStatInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
  });

  const order = await prisma.medicationOrder.findFirstOrThrow({
    where: { id: input.medicationOrderId, hospitalId, encounterId: encounter.id, orderKind: 'stat' },
  });
  assertOrderGiveable(order, encounter.encounterType);

  // Verify identity
  await verifyPatientIdentity(hospitalId, encounter.patientId, userId, identityOf(input), 'stat_medication_administration', {
    encounterId: encounter.id,
    requireManualConfirmation: true,
  });
  const identityMethod = input.identityMethod;

  const { highAlertDrugs } = await getNurseClinicalSettings(hospitalId);
  const isHighAlert = isHighAlertOrder(order, highAlertDrugs);
  requireSecondPersonTokens(isHighAlert, order.controlledDrug, input.confirmationToken, input.witnessToken);

  const now = new Date();
  let doubleCheckedBy: string | null = null;
  let witnessedBy: string | null = null;

  // Complete the order and record the dose together; a second STAT on the same order completes nothing and gets 409
  const admin = await prisma.$transaction(async (tx) => {
    const completed = await tx.medicationOrder.updateMany({
      where: { id: order.id, hospitalId, status: { in: GIVEABLE_ORDER_STATUSES } },
      data: { status: 'completed' },
    });
    if (completed.count === 0) {
      throw httpError(409, 'ORDER_NOT_ACTIVE', 'STAT order has already been given');
    }
    // A verbal STAT creates a placeholder 'due' row; the order is now complete, so it must not show as overdue
    await tx.medicationAdministration.updateMany({
      where: { hospitalId, medicationOrderId: order.id, status: 'due' },
      data: { status: 'cancelled' },
    });
    if (isHighAlert) {
      doubleCheckedBy = verifyAndConsumeSecondPersonToken(input.confirmationToken!, hospitalId, userId, 'double_check').secondUserId;
    }
    if (order.controlledDrug) {
      witnessedBy = verifyAndConsumeSecondPersonToken(input.witnessToken!, hospitalId, userId, 'witness').secondUserId;
    }
    const row = await tx.medicationAdministration.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        medicationOrderId: order.id,
        kind: 'stat',
        status: 'given',
        givenAt: now,
        givenBy: userId,
        doseGiven: input.doseGiven,
        doseUnit: input.doseUnit,
        route: input.route,
        site: input.site || null,
        batchNo: input.batchNo || null,
        reason: input.reason || 'STAT order execution',
        doubleCheckedBy,
        witnessedBy,
        identityMethod,
        downtimeEntry: !!input.downtimeEntry,
      },
    });
    if (order.controlledDrug) {
      await recordControlledDrugGive(tx, hospitalId, encounter.currentBedId, order.drugCode, {
        adminId: row.id,
        qty: parseFloat(input.doseGiven) || 1,
        nurseId: userId,
        witnessId: witnessedBy,
        at: now,
      });
    }
    return row;
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.stat.given',
    module: 'nurse',
    entityId: admin.id,
    newValues: {
      encounterId: encounter.id,
      medicationName: order.name,
      doseGiven: `${input.doseGiven} ${input.doseUnit}`,
      doubleCheckedBy,
      witnessedBy,
    },
  });

  return {
    success: true,
    administrationId: admin.id,
    kind: 'stat',
    status: 'given',
    givenAt: admin.givenAt,
    orderCompleted: true,
  };
}

/**
 * Corrects a charted dose (PART D: strike-through with reason, original kept). The replacement row points at the
 * original (correction_of_id); the original is superseded and cannot be corrected again. For a controlled drug
 * the ward register is adjusted by the difference between the recorded and the corrected quantity.
 */
export async function correctAdministration(
  hospitalId: string,
  administrationId: string,
  userId: string,
  userRole: string,
  input: CorrectAdministrationInput,
) {
  const existing = await prisma.medicationAdministration.findFirst({
    where: { id: administrationId, hospitalId },
    include: { medicationOrder: true, encounter: { select: { currentBedId: true } } },
  });
  if (!existing) throw httpError(404, 'NOT_FOUND', 'Administration not found');
  if (OPEN_DOSE_STATUSES.includes(existing.status) || existing.status === 'cancelled') {
    throw httpError(409, 'NOTHING_TO_CORRECT', `A ${existing.status} dose has nothing charted to correct; record it instead`);
  }
  if (existing.kind === 'transfusion' || existing.kind === 'infusion_event') {
    throw httpError(409, 'NOTHING_TO_CORRECT', 'Transfusion and infusion records are corrected through their own entries');
  }

  const now = new Date();
  const oldQty = ADMINISTERED_STATUSES.includes(existing.status) ? parseFloat(existing.doseGiven ?? '') || 1 : 0;
  const newDose = input.doseGiven || existing.doseGiven;
  const newQty = input.status === 'given' ? parseFloat(newDose ?? '') || 1 : 0;

  const corrected = await prisma.$transaction(async (tx) => {
    // Serialise corrections of the same row; a row already superseded is refused
    await tx.$queryRaw`SELECT id FROM medication_administrations WHERE id = ${existing.id}::uuid FOR UPDATE`;
    const superseded = await tx.medicationAdministration.findFirst({
      where: { hospitalId, correctionOfId: existing.id },
      select: { id: true },
    });
    if (superseded) {
      throw httpError(409, 'ALREADY_CORRECTED', 'This record has already been corrected; correct the latest record instead', {
        correctedBy: superseded.id,
      });
    }

    const row = await tx.medicationAdministration.create({
      data: {
        hospitalId,
        patientId: existing.patientId,
        encounterId: existing.encounterId,
        medicationOrderId: existing.medicationOrderId,
        kind: existing.kind,
        status: input.status,
        dueAt: existing.dueAt,
        givenAt: existing.givenAt,
        givenBy: userId,
        doseGiven: newDose,
        doseUnit: existing.doseUnit,
        route: existing.route,
        site: existing.site,
        batchNo: existing.batchNo,
        reason: input.reason || existing.reason,
        doubleCheckedBy: existing.doubleCheckedBy,
        witnessedBy: existing.witnessedBy,
        identityMethod: existing.identityMethod,
        correctionOfId: existing.id,
        correctionReason: input.correctionReason,
        downtimeEntry: existing.downtimeEntry,
      },
    });

    // Strike through the original: the trigger allows setting the correction reason once
    if (!existing.correctionReason) {
      await tx.medicationAdministration.update({
        where: { id: existing.id },
        data: { correctionReason: `Corrected by ${row.id}: ${input.correctionReason}` },
      });
    }

    if (existing.medicationOrder?.controlledDrug && newQty !== oldQty) {
      const wardId = await wardOfBed(tx, hospitalId, existing.encounter.currentBedId);
      const item = existing.medicationOrder.drugCode
        ? await tx.item.findFirst({ where: { hospitalId, code: existing.medicationOrder.drugCode } })
        : null;
      if (wardId && item) {
        const registerId = await lockRegisterForGive(tx, hospitalId, wardId, item.id, now);
        await appendRegisterEntry(tx, registerId, 'given', newQty - oldQty, {
          type: 'correction',
          qty: newQty - oldQty,
          adminId: existing.id,
          correctedBy: row.id,
          nurseId: userId,
          reason: input.correctionReason,
          at: now.toISOString(),
        });
      }
    }
    return row;
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.medication.corrected',
    module: 'nurse',
    entityId: corrected.id,
    newValues: {
      originalAdministrationId: existing.id,
      correctionReason: input.correctionReason,
      previousStatus: existing.status,
      newStatus: input.status,
    },
  });

  return {
    success: true,
    correctedAdministrationId: corrected.id,
    originalAdministrationId: existing.id,
    status: corrected.status,
    correctionReason: corrected.correctionReason,
  };
}
