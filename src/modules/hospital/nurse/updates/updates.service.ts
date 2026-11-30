import { prisma } from '../../../../db/prisma';
import { getViewerAccessContext, listViewerEncounters } from '../common/nurseAccess';

/**
 * Polling endpoint GET /nurse/updates?since= (PART T1): what changed for the nurse's own patients since the last
 * poll — alerts (and alerts addressed to her), new / changed orders, doses due, tasks, results.
 */
export async function getNurseRealtimeUpdates(hospitalId: string, sinceDate?: Date, viewerId?: string) {
  const now = new Date();
  const since = sinceDate && !Number.isNaN(sinceDate.getTime()) ? sinceDate : new Date(now.getTime() - 60 * 1000); // default past 60s
  const nextHour = new Date(now.getTime() + 60 * 60 * 1000);
  const viewer = viewerId ? await getViewerAccessContext(hospitalId, viewerId) : null;
  const encounterIds = viewer ? (await listViewerEncounters(hospitalId, viewer)).map((e) => e.id) : [];

  // 1. New or updated alerts
  const alerts = await prisma.alert.findMany({
    where: {
      hospitalId,
      createdAt: { gte: since },
      OR: [{ encounterId: { in: encounterIds } }, ...(viewerId ? [{ toUserId: viewerId }] : [])],
    },
    include: {
      patient: { select: { fullName: true, patientNo: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  // 2. New medication orders prescribed by doctors
  const newOrders = await prisma.medicationOrder.findMany({
    where: {
      hospitalId,
      encounterId: { in: encounterIds },
      updatedAt: { gte: since },
    },
    include: {
      patient: { select: { fullName: true, patientNo: true } },
      prescriber: { select: { name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  // 3. Upcoming doses due in next hour
  const dosesDue = await prisma.medicationAdministration.findMany({
    where: {
      hospitalId,
      encounterId: { in: encounterIds },
      status: 'due',
      dueAt: { gte: now, lte: nextHour },
    },
    include: {
      patient: { select: { fullName: true, patientNo: true } },
      medicationOrder: { select: { name: true, dose: true, route: true } },
    },
    orderBy: { dueAt: 'asc' },
  });

  // 4. New or updated tasks
  const tasks = await prisma.task.findMany({
    where: {
      hospitalId,
      updatedAt: { gte: since },
      OR: [{ encounterId: { in: encounterIds } }, ...(viewerId ? [{ assignedUserId: viewerId }] : [])],
    },
    include: {
      patient: { select: { fullName: true } },
    },
    orderBy: { updatedAt: 'desc' },
  });

  // 5. Results that arrived for her patients
  const results = await prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      encounterId: { in: encounterIds },
      resultReadyAt: { gte: since },
      resultStatus: { in: ['preliminary', 'final', 'amended'] },
    },
    select: { id: true, encounterId: true, orderType: true, resultStatus: true, resultReadyAt: true },
  });

  return {
    serverTime: now.toISOString(),
    results,
    alerts: alerts.map((a) => ({
      id: a.id,
      level: a.level,
      alertType: a.alertType,
      message: a.message,
      patientName: a.patient?.fullName || 'General',
      createdAt: a.createdAt,
    })),
    newOrders: newOrders.map((o) => ({
      id: o.id,
      status: o.status,
      drugName: o.name,
      dose: o.dose,
      route: o.route,
      frequency: o.frequencyCode,
      patientName: o.patient.fullName,
      prescribedBy: o.prescriber.name,
      createdAt: o.createdAt,
    })),
    dosesDueCount: dosesDue.length,
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      priority: t.priority,
      dueAt: t.dueAt,
      patientName: t.patient?.fullName || 'General',
    })),
  };
}
