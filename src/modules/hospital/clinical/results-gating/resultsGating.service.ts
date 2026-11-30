import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { createEscalatingAlert } from '../escalation/escalation.service';

// Alert types raised to the assigned nurse when a lab / radiology result arrives (PART C5)
export const NURSE_RESULT_ALERT = 'result_ready';
export const NURSE_CRITICAL_RESULT_ALERT = 'critical_result_nurse';

export interface ResultsGatingCheck {
  encounterId: string;
  canDischarge: boolean;
  unacknowledgedCritical: Array<{
    id: string;
    orderNo: string;
    orderType: string;
    serviceName: string;
    resultStatus: string;
    isCritical: boolean;
    resultReadyAt: Date | null;
  }>;
  unreviewedResults: Array<{
    id: string;
    orderNo: string;
    orderType: string;
    serviceName: string;
    resultStatus: string;
    resultReadyAt: Date | null;
  }>;
  /** Critical results the assigned nurse has not yet acknowledged (alert type critical_result_nurse) */
  nurseUnacknowledgedCritical: Array<{ alertId: string; orderId: string | null; message: string; toUserId: string | null }>;
  reasons: string[];
}

/**
 * Checks results gating for an encounter prior to discharge advice / completion.
 * An encounter cannot be discharged if:
 * 1. Any is_critical = true order has not been acknowledged (critical_ack_by is null).
 * 2. Any preliminary/final result has not been reviewed (if hospital_settings requires it).
 */
export async function checkResultsGating(hospitalId: string, encounterId: string): Promise<ResultsGatingCheck> {
  // 1. Fetch setting for clinical results gating
  const setting = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'clinical' } },
  });
  const clinicalSettings = (setting?.value as any) || {};
  const requireReview = clinicalSettings.require_result_review_before_discharge !== false; // defaults to true

  // 2. Fetch unacknowledged critical orders
  const unacknowledgedCritical = await prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      encounterId,
      isCritical: true,
      criticalAckBy: null,
      status: { not: 'cancelled' },
    },
    select: {
      id: true,
      orderNo: true,
      orderType: true,
      serviceName: true,
      resultStatus: true,
      isCritical: true,
      resultReadyAt: true,
    },
  });

  // 3. Fetch unreviewed preliminary, final, or amended results
  const unreviewedResults = await prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      encounterId,
      resultStatus: { in: ['preliminary', 'final', 'amended'] },
      reviewedBy: null,
      status: { not: 'cancelled' },
    },
    select: {
      id: true,
      orderNo: true,
      orderType: true,
      serviceName: true,
      resultStatus: true,
      resultReadyAt: true,
    },
  });

  // 4. Critical results notified to nursing need the nurse's acknowledgement as well as the doctor's
  const nurseOpen = await prisma.alert.findMany({
    where: {
      hospitalId,
      encounterId,
      alertType: NURSE_CRITICAL_RESULT_ALERT,
      status: { in: ['open', 'escalated'] },
    },
    select: { id: true, sourceId: true, message: true, toUserId: true },
  });
  const nurseUnacknowledgedCritical = nurseOpen.map((a) => ({
    alertId: a.id,
    orderId: a.sourceId,
    message: a.message,
    toUserId: a.toUserId,
  }));

  const reasons: string[] = [];

  if (unacknowledgedCritical.length > 0) {
    reasons.push(
      `Cannot discharge: ${unacknowledgedCritical.length} critical diagnostic result(s) have not been acknowledged.`,
    );
  }

  if (nurseUnacknowledgedCritical.length > 0) {
    reasons.push(
      `Cannot discharge: ${nurseUnacknowledgedCritical.length} critical result(s) have not been acknowledged by the nurse.`,
    );
  }

  if (requireReview && unreviewedResults.length > 0) {
    reasons.push(
      `Cannot discharge: ${unreviewedResults.length} completed diagnostic result(s) have not been reviewed by a doctor.`,
    );
  }

  return {
    encounterId,
    canDischarge: reasons.length === 0,
    unacknowledgedCritical,
    unreviewedResults,
    nurseUnacknowledgedCritical,
    reasons,
  };
}

/**
 * A lab / radiology result has arrived (preliminary, final or amended): the assigned nurse is told through the
 * escalation chain (unacknowledged → charge nurse → …). Critical results raise a level-3 alert that must be
 * acknowledged by the nurse in addition to the doctor's critical acknowledgement. Idempotent per order and type.
 */
export async function notifyResultToNurse(hospitalId: string, orderId: string) {
  const order = await prisma.serviceOrder.findFirst({
    where: { id: orderId, hospitalId },
    include: { patient: { select: { fullName: true, patientNo: true } } },
  });
  if (!order || !['lab', 'radiology'].includes(order.orderType)) return null;
  if (!['preliminary', 'final', 'amended'].includes(order.resultStatus)) return null;

  const critical = order.isCritical;
  const alertType = critical ? NURSE_CRITICAL_RESULT_ALERT : NURSE_RESULT_ALERT;
  const existing = await prisma.alert.findFirst({
    where: { hospitalId, alertType, sourceType: 'service_order', sourceId: order.id },
  });
  if (existing) return existing;

  const label = order.orderType === 'lab' ? 'Lab' : 'Radiology';
  const alert = await createEscalatingAlert(hospitalId, {
    encounterId: order.encounterId,
    patientId: order.patientId,
    alertType,
    level: critical ? 3 : 1,
    message: critical
      ? `CRITICAL ${label} result: ${order.serviceName} (${order.orderNo}) for ${order.patient.fullName} (${order.patient.patientNo}). Inform the doctor and acknowledge.`
      : `${label} result ready: ${order.serviceName} (${order.orderNo}) for ${order.patient.fullName} (${order.patient.patientNo}).`,
    window: order.orderType === 'lab' ? 'critical_lab_value' : 'critical_radiology',
    startRole: 'assigned_nurse',
    sourceType: 'service_order',
    sourceId: order.id,
    dedupe: true,
  });

  await audit({
    hospitalId,
    module: 'clinical',
    action: 'result.nurse_notified',
    entityId: order.id,
    newValues: { alertId: alert.id, alertType, critical, toUserId: alert.toUserId },
  });
  return alert;
}

/**
 * Sweep (scheduled job): every lab / radiology result that became ready since `since` and has not yet been
 * notified to nursing. Returns the number of alerts created.
 */
export async function notifyPendingResultsToNurses(hospitalId: string, since: Date = new Date(Date.now() - 24 * 3600000)) {
  const orders = await prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      orderType: { in: ['lab', 'radiology'] },
      resultStatus: { in: ['preliminary', 'final', 'amended'] },
      resultReadyAt: { gte: since },
      status: { not: 'cancelled' },
    },
    select: { id: true, isCritical: true },
    take: 500,
  });
  let created = 0;
  for (const o of orders) {
    const type = o.isCritical ? NURSE_CRITICAL_RESULT_ALERT : NURSE_RESULT_ALERT;
    const before = await prisma.alert.count({ where: { hospitalId, alertType: type, sourceType: 'service_order', sourceId: o.id } });
    if (before > 0) continue;
    if (await notifyResultToNurse(hospitalId, o.id)) created++;
  }
  return created;
}
