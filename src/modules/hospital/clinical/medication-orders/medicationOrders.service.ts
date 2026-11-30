import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { evaluateDrugSafety } from './drugSafety.service';
import {
  CreatePrescriptionInput,
  CheckSafetyInput,
  ModifyOrderInput,
  StopOrderInput,
  HoldOrderInput,
  SavePrescriptionTemplateInput,
} from '../../doctor/prescriptions/prescriptions.schemas';
import { generateSchedulesForEncounter } from '../../nurse/mar/mar.service';
import { createEscalatingAlert } from '../escalation/escalation.service';
import { createNotification } from '../../notifications/notifications.service';

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

// Orders a doctor may still stop / modify (verified = pharmacy verified, still running)
const LIVE_ORDER_STATUSES = ['signed', 'verified', 'active'];

/** The old dose schedule stops at once (PART C4): every outstanding 'due' dose of the order is cancelled. */
export async function cancelDueAdministrations(tx: Tx, hospitalId: string, orderId: string) {
  return tx.medicationAdministration.updateMany({
    where: { hospitalId, medicationOrderId: orderId, status: 'due' },
    data: { status: 'cancelled' },
  });
}

/**
 * Creates a prescription with multiple medication order lines.
 */
export async function createPrescription(
  hospitalId: string,
  prescriberId: string,
  input: CreatePrescriptionInput,
) {
  // 1. Resolve patient and encounter
  const encounter = await prisma.encounter.findFirst({
    where: { id: input.encounterId, hospitalId },
    select: { id: true, patientId: true, encounterNo: true, encounterType: true },
  });
  if (!encounter) throw new Error('ENCOUNTER_NOT_FOUND');

  const patientId = input.patientId || encounter.patientId;

  // 2. Evaluate drug safety rules
  const safety = await evaluateDrugSafety(
    hospitalId,
    patientId,
    input.encounterId,
    input.items,
  );

  const isSigned = input.signed !== false;

  // If signing, safety clashes without clinical override reason must block
  if (isSigned && !safety.safe) {
    const blockingReasons = safety.blockingAlerts.map((a) => a.message).join('; ');
    throw new Error(`SAFETY_ALERT_BLOCKING: ${blockingReasons}`);
  }

  // 3. Statutary credential check for signing doctor
  if (isSigned) {
    const doctor = await prisma.user.findFirst({
      where: { id: prescriberId, hospitalId },
      select: { profile: true },
    });
    const clinical = (doctor?.profile as any)?.clinical;
    if (!clinical?.registration_no) {
      throw new Error('CREDENTIAL_INVALID');
    }
    if (clinical?.registration_expiry && new Date(clinical.registration_expiry) <= new Date()) {
      throw new Error('CREDENTIAL_EXPIRED');
    }
  }

  // 4. Generate prescription number
  const context = input.context ?? 'opd';
  let prescriptionNo: string;
  try {
    const seq = await getNextSequenceNumber(hospitalId, 'order');
    prescriptionNo = `RX-${seq.replace(/^[A-Za-z]+-/, '')}`;
  } catch {
    prescriptionNo = `RX-${Date.now().toString().slice(-8)}`;
  }

  const now = new Date();
  const initialStatus = isSigned ? 'signed' : 'draft';
  const initialPharmacyStatus = isSigned ? 'pending' : null;

  return prisma.$transaction(async (tx) => {
    const createdOrders = [];

    for (let i = 0; i < input.items.length; i++) {
      const item = input.items[i];
      const lineNo = i + 1;

      // Filter overrides for this specific item
      const itemOverrides = (item.overrides as any) || [];

      const order = await tx.medicationOrder.create({
        data: {
          hospitalId,
          patientId,
          encounterId: input.encounterId,
          prescriptionNo,
          context,
          lineNo,
          drugCode: item.drugCode ?? null,
          isFreeText: item.isFreeText ?? false,
          name: item.name,
          formPrefix: item.formPrefix.toUpperCase(),
          strength: item.strength ?? null,
          composition: item.composition ?? null,
          dose: item.dose ?? null,
          doseUnit: item.doseUnit ?? null,
          pattern: item.pattern ?? null,
          frequencyCode: item.frequencyCode,
          route: item.route,
          timing: item.timing ?? null,
          durationValue: item.durationValue ?? null,
          durationUnit: item.durationUnit ?? 'days',
          quantity: item.quantity ? Number(item.quantity) : null,
          instruction: item.instruction ?? null,
          substitutionOk: item.substitutionOk ?? true,
          orderKind: item.orderKind ?? 'scheduled',
          infusion: (item.infusion as any) || undefined,
          prnMaxPerDay: item.prnMaxPerDay ?? null,
          startAt: now,
          controlledDrug: item.controlledDrug ?? false,
          prescriberId,
          status: initialStatus,
          signedAt: isSigned ? now : null,
          pharmacyStatus: initialPharmacyStatus,
          overrides: itemOverrides,
        },
        include: {
          prescriber: { select: { id: true, name: true } },
        },
      });

      createdOrders.push(order);
    }

    await audit({
      userId: prescriberId,
      hospitalId,
      action: isSigned ? 'prescription.signed' : 'prescription.draft_created',
      module: 'prescription',
      entityId: prescriptionNo,
      newValues: {
        prescriptionNo,
        encounterId: input.encounterId,
        itemCount: createdOrders.length,
        context: input.context,
      },
    });

    return {
      prescriptionNo,
      context: input.context,
      signed: isSigned,
      orders: createdOrders,
      safety,
    };
  });
}

/**
 * Pre-prescribing drug safety evaluation check.
 */
export async function checkSafetyPrePrescribing(
  hospitalId: string,
  input: CheckSafetyInput,
) {
  let patientId = input.patientId;
  if (!patientId) {
    const enc = await prisma.encounter.findFirst({
      where: { id: input.encounterId, hospitalId },
      select: { patientId: true },
    });
    if (!enc) throw new Error('ENCOUNTER_NOT_FOUND');
    patientId = enc.patientId;
  }

  return evaluateDrugSafety(hospitalId, patientId, input.encounterId || '', input.items);
}

/**
 * List medications for an encounter.
 */
export async function listEncounterMedications(
  hospitalId: string,
  encounterId: string,
  status?: string,
) {
  const where: any = { hospitalId, encounterId };
  if (status) where.status = status;

  return prisma.medicationOrder.findMany({
    where,
    orderBy: [{ prescriptionNo: 'desc' }, { lineNo: 'asc' }],
    include: {
      prescriber: { select: { id: true, name: true } },
      replacedBy: { select: { id: true, name: true, dose: true, pattern: true } },
    },
  });
}

/**
 * List active medications across encounters for a patient.
 */
export async function listActivePatientMedications(hospitalId: string, patientId: string) {
  return prisma.medicationOrder.findMany({
    where: {
      hospitalId,
      patientId,
      status: { in: ['signed', 'active', 'verified'] },
      OR: [{ stopAt: null }, { stopAt: { gt: new Date() } }],
    },
    orderBy: { createdAt: 'desc' },
    include: {
      prescriber: { select: { id: true, name: true } },
      encounter: { select: { id: true, encounterNo: true, encounterType: true } },
    },
  });
}

/**
 * Get detailed prescription by prescription number.
 */
export async function getPrescriptionByNo(hospitalId: string, prescriptionNo: string) {
  let orders = await prisma.medicationOrder.findMany({
    where: { hospitalId, prescriptionNo },
    orderBy: { lineNo: 'asc' },
    include: {
      prescriber: { select: { id: true, name: true, profile: true } },
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
          bloodGroup: true,
        },
      },
      encounter: { select: { id: true, encounterNo: true, encounterType: true } },
    },
  });

  if (orders.length === 0) {
    const orderById = await prisma.medicationOrder.findFirst({
      where: { hospitalId, id: prescriptionNo },
      select: { prescriptionNo: true },
    });
    if (orderById) {
      orders = await prisma.medicationOrder.findMany({
        where: { hospitalId, prescriptionNo: orderById.prescriptionNo },
        orderBy: { lineNo: 'asc' },
        include: {
          prescriber: { select: { id: true, name: true, profile: true } },
          patient: {
            select: {
              id: true,
              patientNo: true,
              fullName: true,
              gender: true,
              dob: true,
              bloodGroup: true,
            },
          },
          encounter: { select: { id: true, encounterNo: true, encounterType: true } },
        },
      });
    }
  }

  if (orders.length === 0) throw new Error('PRESCRIPTION_NOT_FOUND');
  return orders;
}

/**
 * Doctor changed a running ward order (PART C4): the nurse assigned to the bed now gets an escalating alert to
 * acknowledge, and the nurse assigned for the next shift is notified so the change survives handover.
 */
export async function notifyNursesOfOrderChange(
  hospitalId: string,
  encounterId: string,
  change: { alertType: string; message: string; sourceId: string },
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    select: { encounterType: true, currentBedId: true },
  });
  if (!encounter || !['ipd', 'emergency', 'daycare'].includes(encounter.encounterType)) return null;

  const alert = await createEscalatingAlert(hospitalId, {
    encounterId,
    alertType: change.alertType,
    level: 2,
    message: change.message,
    window: 'dose_overdue',
    startRole: 'assigned_nurse',
    sourceType: 'medication_order',
    sourceId: change.sourceId,
  });

  if (encounter.currentBedId) {
    const now = new Date();
    const next = await prisma.nurseAssignment.findFirst({
      where: { hospitalId, status: 'active', bedIds: { has: encounter.currentBedId }, validFrom: { gt: now } },
      orderBy: { validFrom: 'asc' },
      select: { nurseUserId: true },
    });
    if (next && next.nurseUserId !== alert.toUserId) {
      await createNotification(hospitalId, next.nurseUserId, {
        type: `ALERT_${change.alertType.toUpperCase()}`,
        title: 'Medication changed for your next shift',
        body: change.message,
        data: { alertId: alert.id, encounterId },
      }).catch(() => {});
    }
  }
  return alert;
}

/**
 * Modifies an active medication order:
 * Closes the existing order (status = modified, stopAt = now) and creates a linked new order.
 */
export async function modifyMedicationOrder(
  hospitalId: string,
  orderId: string,
  userId: string,
  input: ModifyOrderInput,
) {
  const existing = await prisma.medicationOrder.findFirst({
    where: { id: orderId, hospitalId },
    include: {
      encounter: { select: { encounterType: true, encounterNo: true } },
    },
  });

  if (!existing) throw new Error('ORDER_NOT_FOUND');
  if (!LIVE_ORDER_STATUSES.includes(existing.status)) {
    throw new Error('ORDER_NOT_ACTIVE');
  }

  const now = new Date();

  const replacement = await prisma.$transaction(async (tx) => {
    // 1. Create modified replacement order
    const nextLineNo = existing.lineNo + 1;
    const replacement = await tx.medicationOrder.create({
      data: {
        hospitalId,
        patientId: existing.patientId,
        encounterId: existing.encounterId,
        prescriptionNo: existing.prescriptionNo,
        context: existing.context,
        lineNo: nextLineNo,
        drugCode: existing.drugCode,
        isFreeText: existing.isFreeText,
        name: existing.name,
        formPrefix: existing.formPrefix,
        strength: existing.strength,
        composition: existing.composition,
        dose: input.dose ?? existing.dose,
        doseUnit: input.doseUnit ?? existing.doseUnit,
        pattern: input.pattern ?? existing.pattern,
        frequencyCode: input.frequencyCode ?? existing.frequencyCode,
        route: input.route ?? existing.route,
        timing: input.timing ?? existing.timing,
        durationValue: input.durationValue ?? existing.durationValue,
        durationUnit: input.durationUnit ?? existing.durationUnit,
        instruction: input.instruction ?? existing.instruction,
        substitutionOk: existing.substitutionOk,
        orderKind: existing.orderKind,
        startAt: now,
        prescriberId: userId,
        status: 'signed',
        signedAt: now,
        pharmacyStatus: 'pending',
      },
    });

    // 2. Mark previous order as modified
    await tx.medicationOrder.update({
      where: { id: orderId },
      data: {
        status: 'modified',
        stopAt: now,
        stopReason: input.reason,
        replacedById: replacement.id,
      },
    });
    await cancelDueAdministrations(tx, hospitalId, orderId);

    await audit({
      userId,
      hospitalId,
      action: 'medication_order.modified',
      module: 'prescription',
      entityId: orderId,
      newValues: { replacementId: replacement.id, reason: input.reason },
    });

    return replacement;
  });

  // New schedule for the replacement (rows carry change_flag); the rolling job retries if this fails
  await generateSchedulesForEncounter(hospitalId, existing.encounterId).catch(() => {});
  // Ward nurses acknowledge the change (acknowledge-change on the replacement's doses)
  await notifyNursesOfOrderChange(hospitalId, existing.encounterId, {
    alertType: 'medication_modified',
    message: `Medication modified: ${existing.name} changed by doctor. Reason: ${input.reason}`,
    sourceId: replacement.id,
  });
  return replacement;
}

/**
 * Stops an active medication order with clinical reason.
 */
export async function stopMedicationOrder(
  hospitalId: string,
  orderId: string,
  userId: string,
  input: StopOrderInput,
) {
  const existing = await prisma.medicationOrder.findFirst({
    where: { id: orderId, hospitalId },
    include: {
      encounter: { select: { encounterType: true, encounterNo: true } },
    },
  });

  if (!existing) throw new Error('ORDER_NOT_FOUND');
  if (!LIVE_ORDER_STATUSES.includes(existing.status)) {
    throw new Error('ORDER_NOT_ACTIVE');
  }

  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const order = await tx.medicationOrder.update({
      where: { id: orderId },
      data: {
        status: 'stopped',
        stopAt: now,
        stopReason: input.reason,
      },
    });
    await cancelDueAdministrations(tx, hospitalId, orderId);
    return order;
  });

  await notifyNursesOfOrderChange(hospitalId, existing.encounterId, {
    alertType: 'medication_stopped',
    message: `Medication stopped: ${existing.name} discontinued by doctor. Reason: ${input.reason}`,
    sourceId: orderId,
  });

  await audit({
    userId,
    hospitalId,
    action: 'medication_order.stopped',
    module: 'prescription',
    entityId: orderId,
    newValues: { reason: input.reason },
  });

  return updated;
}

/**
 * Holds an active medication order.
 */
export async function holdMedicationOrder(
  hospitalId: string,
  orderId: string,
  userId: string,
  input: HoldOrderInput,
) {
  const existing = await prisma.medicationOrder.findFirst({
    where: { id: orderId, hospitalId },
  });
  if (!existing) throw new Error('ORDER_NOT_FOUND');

  // Held doses are not given; resume makes the order 'active' and the schedule is regenerated
  const held = await prisma.$transaction(async (tx) => {
    const order = await tx.medicationOrder.update({
      where: { id: orderId },
      data: {
        status: 'held',
        stopReason: input.reason,
      },
    });
    await cancelDueAdministrations(tx, hospitalId, orderId);
    return order;
  });
  await notifyNursesOfOrderChange(hospitalId, existing.encounterId, {
    alertType: 'medication_held',
    message: `Medication held: ${existing.name} held by doctor. Reason: ${input.reason}`,
    sourceId: orderId,
  });
  return held;
}

/**
 * Resumes a held medication order.
 */
export async function resumeMedicationOrder(
  hospitalId: string,
  orderId: string,
  userId: string,
) {
  const existing = await prisma.medicationOrder.findFirst({
    where: { id: orderId, hospitalId },
  });
  if (!existing) throw new Error('ORDER_NOT_FOUND');
  if (existing.status !== 'held') throw new Error('ORDER_NOT_HELD');

  const resumed = await prisma.medicationOrder.update({
    where: { id: orderId },
    data: {
      status: 'active',
      stopReason: null,
    },
  });
  await generateSchedulesForEncounter(hospitalId, existing.encounterId).catch(() => {});
  return resumed;
}

// ─────────────────────────────────────────────────────────────────────────────
// PRESCRIPTION TEMPLATES / FAVOURITES
// ─────────────────────────────────────────────────────────────────────────────

export async function savePrescriptionTemplate(
  hospitalId: string,
  userId: string,
  input: SavePrescriptionTemplateInput,
) {
  return prisma.favourite.create({
    data: {
      hospitalId,
      ownerUserId: userId,
      kind: 'prescription_template',
      name: input.name,
      content: { items: input.items } as any,
      shared: input.shared ?? false,
    },
  });
}

export async function listPrescriptionTemplates(hospitalId: string, userId: string) {
  return prisma.favourite.findMany({
    where: {
      hospitalId,
      kind: 'prescription_template',
      OR: [{ ownerUserId: userId }, { shared: true }],
    },
    orderBy: { name: 'asc' },
  });
}

export async function deletePrescriptionTemplate(
  hospitalId: string,
  templateId: string,
  userId: string,
) {
  const existing = await prisma.favourite.findFirst({
    where: { id: templateId, hospitalId, kind: 'prescription_template', ownerUserId: userId },
  });
  if (!existing) throw new Error('TEMPLATE_NOT_FOUND');

  await prisma.favourite.delete({ where: { id: templateId } });
  return { success: true, message: 'Prescription template deleted' };
}

export async function applyPrescriptionTemplate(
  hospitalId: string,
  encounterId: string,
  templateId: string,
  userId: string,
  overrides?: Array<{ code?: string; reason: string }>,
) {
  const template = await prisma.favourite.findFirst({
    where: {
      id: templateId,
      hospitalId,
      kind: 'prescription_template',
      OR: [{ ownerUserId: userId }, { shared: true }],
    },
  });
  if (!template) throw new Error('TEMPLATE_NOT_FOUND');

  const items = ((template.content as any)?.items as any[]) || [];
  if (items.length === 0) throw new Error('TEMPLATE_EMPTY');

  // Attach overrides if provided
  const itemsWithOverrides = items.map((it) => ({
    ...it,
    overrides: overrides || it.overrides || [],
  }));

  return createPrescription(hospitalId, userId, {
    encounterId,
    items: itemsWithOverrides,
    signed: true,
  });
}
