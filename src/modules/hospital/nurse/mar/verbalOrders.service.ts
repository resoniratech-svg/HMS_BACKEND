import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { createNotification } from '../../notifications/notifications.service';
import { RecordVerbalOrderInput } from './mar.schemas';

/**
 * Nurse captures a doctor's telephone or emergency verbal order.
 */
export async function recordVerbalOrder(
  hospitalId: string,
  encounterId: string,
  nurseUserId: string,
  input: RecordVerbalOrderInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });

  const doctor = await prisma.user.findFirst({
    where: { id: input.doctorUserId, hospitalId, role: 'doctor', status: 'active' },
  });
  if (!doctor) {
    throw Object.assign(new Error('Verbal order must name an active doctor'), { status: 400, code: 'VALIDATION_ERROR' });
  }

  const now = new Date();
  // Statutory 24-hour co-signature window
  const cosignDueAt = new Date(now.getTime() + 24 * 3600000);
  const seq = await getNextSequenceNumber(hospitalId, 'order');
  const prescriptionNo = `VO-${seq.replace(/^[A-Za-z]+-/, '')}`;

  const result = await prisma.$transaction(async (tx) => {
    // 1. Create medication order line
    const order = await tx.medicationOrder.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        prescriptionNo,
        context: encounter.encounterType === 'ipd' ? 'ipd' : 'emergency',
        lineNo: 1,
        name: input.medicationName,
        formPrefix: (input.formPrefix || 'TAB').toUpperCase(),
        dose: input.dose,
        doseUnit: input.doseUnit,
        route: input.route,
        frequencyCode: input.frequencyCode || 'STAT',
        durationValue: input.durationDays || 1,
        durationUnit: 'days',
        instruction: input.instruction || `Verbal order: ${input.emergencyReason}`,
        orderKind: input.orderKind || 'stat',
        controlledDrug: !!input.controlledDrug,
        prescriberId: doctor.id,
        enteredBy: nurseUserId,
        verbalOrder: true,
        cosignDueAt,
        status: 'signed', // signed so it is active immediately for emergency administration
        signedAt: now,
      },
    });

    // 2. Auto-generate administration row
    const admin = await tx.medicationAdministration.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        medicationOrderId: order.id,
        kind: (input.orderKind === 'stat' || !input.orderKind) ? 'stat' : 'scheduled',
        dueAt: now,
        status: 'due',
        doseGiven: input.dose,
        doseUnit: input.doseUnit,
        route: input.route,
        reason: `Verbal order: ${input.emergencyReason}`,
      },
    });

    // 3. Notify the ordering doctor to co-sign within 24 hours
    await createNotification(hospitalId, doctor.id, {
      type: 'VERBAL_ORDER_COSIGN_REQUEST',
      title: 'Action Required: Co-sign Verbal Medication Order',
      body: `Nurse recorded verbal order for ${input.medicationName} (${input.dose} ${input.doseUnit} ${input.route}) for patient ${encounter.patient.fullName}. Please co-sign within 24 hours.`,
      data: {
        orderId: order.id,
        encounterId: encounter.id,
        cosignDueAt: cosignDueAt.toISOString(),
      },
    }).catch(() => {});

    return { order, admin };
  });

  await audit({
    userId: nurseUserId,
    hospitalId,
    action: 'nurse.verbal_order.recorded',
    module: 'nurse',
    entityId: result.order.id,
    newValues: {
      encounterId: encounter.id,
      patientNo: encounter.patient.patientNo,
      doctorName: doctor.name,
      medicationName: input.medicationName,
      dose: `${input.dose} ${input.doseUnit}`,
      cosignDueAt,
    },
  });

  return {
    success: true,
    orderId: result.order.id,
    administrationId: result.admin.id,
    medicationName: input.medicationName,
    status: 'signed',
    cosignDueAt,
    requiresDoctorCosign: true,
  };
}

/**
 * Doctor co-signs the verbal medication order.
 */
export async function doctorCosignVerbalOrder(
  hospitalId: string,
  orderId: string,
  doctorId: string,
) {
  const order = await prisma.medicationOrder.findFirstOrThrow({
    where: { id: orderId, hospitalId, verbalOrder: true },
    include: { patient: true },
  });

  // Only the doctor who gave the verbal order co-signs it; never the nurse who entered it
  const signer = await prisma.user.findFirst({ where: { id: doctorId, hospitalId }, select: { role: true } });
  if (signer?.role !== 'doctor' || doctorId !== order.prescriberId || doctorId === order.enteredBy) {
    throw Object.assign(new Error('Only the ordering doctor can co-sign this verbal order'), {
      status: 403,
      code: 'FORBIDDEN',
    });
  }

  if (order.cosignedAt) {
    return {
      success: true,
      message: 'Order already co-signed',
      cosignedAt: order.cosignedAt,
    };
  }

  const now = new Date();
  const updated = await prisma.medicationOrder.update({
    where: { id: order.id },
    data: {
      cosignedAt: now,
    },
  });

  await audit({
    userId: doctorId,
    hospitalId,
    action: 'doctor.verbal_order.cosigned',
    module: 'clinical',
    entityId: order.id,
    newValues: {
      orderId: order.id,
      medicationName: order.name,
      cosignedAt: now,
    },
  });

  return {
    success: true,
    orderId: updated.id,
    cosignedAt: updated.cosignedAt,
  };
}

/**
 * Retrieves all pending verbal orders awaiting doctor co-sign.
 */
export async function getPendingVerbalOrders(hospitalId: string, doctorId?: string) {
  const where: any = {
    hospitalId,
    verbalOrder: true,
    cosignedAt: null,
  };
  if (doctorId) where.prescriberId = doctorId;

  const orders = await prisma.medicationOrder.findMany({
    where,
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true } },
      prescriber: { select: { id: true, name: true } },
      enteredUser: { select: { id: true, name: true } },
    },
    orderBy: { cosignDueAt: 'asc' },
  });

  const now = new Date();

  return orders.map((o) => {
    const isOverdue = o.cosignDueAt ? o.cosignDueAt < now : false;
    const hoursRemaining = o.cosignDueAt
      ? Number(((o.cosignDueAt.getTime() - now.getTime()) / 3600000).toFixed(1))
      : null;

    return {
      orderId: o.id,
      patient: o.patient,
      medicationName: o.name,
      dose: `${o.dose} ${o.doseUnit}`,
      route: o.route,
      frequencyCode: o.frequencyCode,
      prescribedDoctor: o.prescriber.name,
      enteredByNurse: o.enteredUser?.name,
      orderedAt: o.createdAt,
      cosignDueAt: o.cosignDueAt,
      isOverdue,
      hoursRemaining,
    };
  });
}
