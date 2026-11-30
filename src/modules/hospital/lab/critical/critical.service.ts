import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { createNotification } from '../../notifications/notifications.service';
import { getEscalationSettings, EscalationRole, EscalationEntry, resolveEscalationRecipient } from '../../clinical/escalation/escalation.service';

export interface CriticalCallInput {
  informedUserId?: string;
  informedName: string;
  informedRole: string;
  readBackConfirmed: boolean;
  note?: string;
}

/**
 * Lists critical value records requiring action or acknowledgement.
 * Returns elapsed time in minutes and active escalation status.
 */
export async function listCriticalValues(hospitalId: string, status?: string) {
  const where: any = {
    hospitalId,
    orderType: 'lab',
    isCritical: true,
  };

  if (status === 'open') {
    where.criticalAckBy = null;
  } else if (status === 'acknowledged') {
    where.criticalAckBy = { not: null };
  }

  const criticalOrders = await prisma.serviceOrder.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
        },
      },
      encounter: {
        select: {
          id: true,
          encounterNo: true,
          encounterType: true,
        },
      },
      doctor: {
        select: {
          id: true,
          name: true,
        },
      },
      labReports: {
        where: { status: 'approved' },
        orderBy: { version: 'desc' },
        take: 1,
      },
      labResults: {
        where: { isCritical: true },
      },
    },
    take: 100,
  });

  const nowMs = Date.now();

  // Fetch active alerts for these orders to correlate escalation state
  const orderIds = criticalOrders.map((o) => o.id);
  const alerts = await prisma.alert.findMany({
    where: {
      hospitalId,
      sourceType: 'service_order',
      sourceId: { in: orderIds },
    },
    orderBy: { createdAt: 'desc' },
  });

  const alertsByOrderId = new Map<string, any>();
  for (const a of alerts) {
    if (!alertsByOrderId.has(a.sourceId!)) {
      alertsByOrderId.set(a.sourceId!, a);
    }
  }

  return criticalOrders.map((o) => {
    const report = o.labReports[0];
    const calls = ((report?.criticalCalls as any) || []) as any[];
    const linkedAlert = alertsByOrderId.get(o.id);

    const elapsedMinutes = Math.max(0, Math.round((nowMs - new Date(o.createdAt).getTime()) / 60000));

    return {
      orderId: o.id,
      orderNo: o.orderNo,
      serviceName: o.serviceName,
      criticalAckBy: o.criticalAckBy,
      criticalAckAt: o.criticalAckAt,
      isAcknowledged: o.criticalAckBy != null,
      elapsedMinutes,
      alertStatus: linkedAlert?.status ?? (o.criticalAckBy ? 'acknowledged' : 'pending'),
      escalationRole: linkedAlert?.toRoleCode ?? null,
      ackDueAt: linkedAlert?.ackDueAt ?? null,
      patient: o.patient,
      encounter: o.encounter,
      orderedBy: o.doctor?.name ?? null,
      reportNo: report?.reportNo ?? null,
      reportId: report?.id ?? null,
      criticalParameters: o.labResults.map((r) => ({
        code: r.parameterCode,
        name: r.parameterName,
        valueNum: r.valueNum ? Number(r.valueNum) : null,
        valueText: r.valueText,
        unit: r.unit,
        flag: r.flag,
        rangeLow: r.rangeLow,
        rangeHigh: r.rangeHigh,
      })),
      phoneCalls: calls,
    };
  });
}

/**
 * Records a critical value telephone communication log.
 * Mandated: informed person name, role, timestamp, read-back confirmation, and notes.
 * When readBackConfirmed is true:
 * - Updates service_orders.criticalAckBy and criticalAckAt.
 * - Resolves active alerts linked to this critical value.
 */
export async function logCriticalCall(
  hospitalId: string,
  userId: string,
  reportOrOrderId: string,
  input: CriticalCallInput,
) {
  let report = await prisma.labReport.findFirst({
    where: {
      hospitalId,
      OR: [{ id: reportOrOrderId }, { orderId: reportOrOrderId }],
    },
    orderBy: { version: 'desc' },
  });

  const now = new Date();
  const nowIso = now.toISOString();

  const callEntry = {
    informedUserId: input.informedUserId ?? null,
    informedName: input.informedName,
    informedRole: input.informedRole,
    readBackConfirmed: Boolean(input.readBackConfirmed),
    note: input.note ?? null,
    by: userId,
    at: nowIso,
  };

  let targetOrderId = report?.orderId;

  if (report) {
    const calls = ((report.criticalCalls as any) || []) as any[];
    calls.push(callEntry);

    await prisma.labReport.update({
      where: { id: report.id },
      data: { criticalCalls: calls as any },
    });
  } else {
    // If report record not found directly, look up service order
    const order = await prisma.serviceOrder.findFirst({
      where: { id: reportOrOrderId, hospitalId },
    });
    if (!order) {
      const error: any = new Error('Lab report or service order not found');
      error.status = 404;
      error.code = 'REPORT_NOT_FOUND';
      throw error;
    }
    targetOrderId = order.id;
  }

  // If read-back was confirmed, update service order acknowledgement and resolve open alerts
  if (input.readBackConfirmed && targetOrderId) {
    await prisma.serviceOrder.update({
      where: { id: targetOrderId },
      data: {
        criticalAckBy: userId,
        criticalAckAt: now,
      },
    });

    await prisma.alert.updateMany({
      where: {
        hospitalId,
        sourceType: 'service_order',
        sourceId: targetOrderId,
        status: { in: ['open', 'escalated'] },
      },
      data: {
        status: 'acknowledged',
        acknowledgedBy: userId,
        acknowledgedAt: now,
      },
    });
  }

  await audit({
    userId,
    hospitalId,
    action: 'lab.critical.call_logged',
    module: 'lab',
    entityId: report?.id ?? targetOrderId!,
    newValues: {
      informedName: input.informedName,
      informedRole: input.informedRole,
      readBackConfirmed: input.readBackConfirmed,
    },
  });

  return { reportId: report?.id ?? null, orderId: targetOrderId, callEntry };
}

/**
 * Direct acknowledgement of a critical value by order ID or report ID.
 */
export async function acknowledgeCriticalValue(
  hospitalId: string,
  userId: string,
  orderOrReportId: string,
  note?: string,
) {
  const order = await prisma.serviceOrder.findFirst({
    where: {
      hospitalId,
      OR: [
        { id: orderOrReportId },
        { labReports: { some: { id: orderOrReportId } } },
      ],
    },
  });

  if (!order) {
    const error: any = new Error('Service order not found for critical acknowledgement');
    error.status = 404;
    error.code = 'ORDER_NOT_FOUND';
    throw error;
  }

  const now = new Date();

  const updatedOrder = await prisma.serviceOrder.update({
    where: { id: order.id },
    data: {
      criticalAckBy: userId,
      criticalAckAt: now,
    },
  });

  await prisma.alert.updateMany({
    where: {
      hospitalId,
      sourceType: 'service_order',
      sourceId: order.id,
      status: { in: ['open', 'escalated'] },
    },
    data: {
      status: 'acknowledged',
      acknowledgedBy: userId,
      acknowledgedAt: now,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.critical.acknowledged',
    module: 'lab',
    entityId: order.id,
    newValues: { note },
  });

  return updatedOrder;
}

/**
 * Re-alerts responsible duty doctor / care team regarding pending critical value.
 */
export async function reAlertCriticalValue(
  hospitalId: string,
  userId: string,
  alertOrOrderId: string,
  note?: string,
) {
  const alert = await prisma.alert.findFirst({
    where: {
      hospitalId,
      OR: [
        { id: alertOrOrderId },
        { sourceId: alertOrOrderId, sourceType: 'service_order' },
      ],
      status: { in: ['open', 'escalated'] },
    },
  });

  if (!alert) {
    const error: any = new Error('Active alert not found for critical value re-alert');
    error.status = 404;
    error.code = 'ALERT_NOT_FOUND';
    throw error;
  }

  if (alert.toUserId) {
    await createNotification(hospitalId, alert.toUserId, {
      type: 'ALERT_CRITICAL_LAB_VALUE',
      title: 'URGENT RE-ALERT: Critical Lab Value Pending Review',
      body: `${alert.message} ${note ? `(Note: ${note})` : ''}`,
      data: { alertId: alert.id, encounterId: alert.encounterId },
    }).catch(() => {});
  }

  await audit({
    userId,
    hospitalId,
    action: 'lab.critical.re_alerted',
    module: 'lab',
    entityId: alert.id,
    newValues: { note },
  });

  return { success: true, alertId: alert.id, message: 'Critical alert resent to recipient' };
}

/**
 * Manually escalates a critical alert to the next role in the escalation chain.
 */
export async function escalateCriticalValue(
  hospitalId: string,
  userId: string,
  alertOrOrderId: string,
  reason?: string,
) {
  let alert = await prisma.alert.findFirst({
    where: {
      hospitalId,
      OR: [
        { id: alertOrOrderId },
        { sourceId: alertOrOrderId, sourceType: 'service_order' },
      ],
      status: { in: ['open', 'escalated'] },
    },
  });

  if (!alert) {
    alert = await prisma.alert.findFirst({
      where: {
        hospitalId,
        OR: [
          { id: alertOrOrderId },
          { sourceId: alertOrOrderId, sourceType: 'service_order' },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  if (!alert) {
    const order = await prisma.serviceOrder.findFirst({
      where: { id: alertOrOrderId, hospitalId },
    });
    if (order) {
      alert = await prisma.alert.create({
        data: {
          hospitalId,
          alertType: 'critical_lab_value',
          sourceType: 'service_order',
          sourceId: order.id,
          patientId: order.patientId,
          encounterId: order.encounterId,
          level: 1,
          toRoleCode: 'clinician',
          message: `CRITICAL: ${order.serviceName} value requires immediate escalation`,
          status: 'open',
          ackDueAt: new Date(Date.now() + 15 * 60000),
        },
      });
    }
  }

  if (!alert) {
    const error: any = new Error('Active alert not found for manual escalation');
    error.status = 404;
    error.code = 'ALERT_NOT_FOUND';
    throw error;
  }

  const settings = await getEscalationSettings(hospitalId);
  const currentIdx = settings.chain.indexOf(alert.toRoleCode as EscalationRole);
  const nextRole = settings.chain[Math.min(currentIdx + 1, settings.chain.length - 1)];

  const encounter = alert.encounterId
    ? await prisma.encounter.findFirst({
        where: { id: alert.encounterId, hospitalId },
        select: { id: true, currentBedId: true, doctorUserId: true, careTeam: true },
      })
    : null;

  const targetUserId = await resolveEscalationRecipient(hospitalId, nextRole, encounter);
  const now = new Date();
  const history = (Array.isArray(alert.escalations) ? alert.escalations : []) as any[];

  const entry: EscalationEntry = {
    role: nextRole,
    userId: targetUserId,
    at: now.toISOString(),
  };

  const updated = await prisma.alert.update({
    where: { id: alert.id },
    data: {
      toUserId: targetUserId,
      toRoleCode: nextRole,
      level: Math.min(3, alert.level + 1),
      status: 'escalated',
      ackDueAt: new Date(now.getTime() + settings.windows.critical_lab_value * 60000),
      escalations: [...history, { ...entry, reason: reason ?? 'manual_lab_escalation' }] as any,
    },
  });

  if (targetUserId) {
    await createNotification(hospitalId, targetUserId, {
      type: 'ALERT_ESCALATED',
      title: 'MANUALLY ESCALATED: Critical Lab Value',
      body: `CRITICAL ALERT ESCALATED to ${nextRole}: ${alert.message} (Reason: ${reason ?? 'urgent'})`,
      data: { alertId: alert.id, encounterId: alert.encounterId },
    }).catch(() => {});
  }

  await audit({
    userId,
    hospitalId,
    action: 'lab.critical.manually_escalated',
    module: 'lab',
    entityId: alert.id,
    newValues: { nextRole, reason },
  });

  return updated;
}
