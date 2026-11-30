import { prisma } from '../../../../db/prisma';
import {
  getViewerAccessContext,
  listViewerEncounters,
  bedIdsOfWards,
  viewerWardIds,
} from '../common/nurseAccess';
import { getCurrentShift } from '../common/clinicalSettings';
import { acceptedTransferNoteIds } from '../admissions/admissions.service';

/**
 * Nurse dashboard (Module 1), scoped to the patients the nurse may see in full this shift
 * (her beds; charge nurse: her wards; superintendent: all wards), optionally one ward.
 */
export async function getNurseDashboard(hospitalId: string, wardId?: string, viewerId?: string) {
  const now = new Date();
  const nextHour = new Date(now.getTime() + 60 * 60 * 1000);
  const vitalsCutoff = new Date(now.getTime() - 4 * 60 * 60 * 1000); // 4 hours
  const shift = await getCurrentShift(hospitalId, now);

  const viewer = viewerId ? await getViewerAccessContext(hospitalId, viewerId) : null;
  const scope = viewer ? await listViewerEncounters(hospitalId, viewer, wardId) : [];
  const activeEncounterIds = scope.map((e) => e.id);
  const myBedIds = scope.map((e) => e.currentBedId).filter((b): b is string => !!b);
  const myWardIds = viewer ? (wardId ? [wardId] : viewerWardIds(viewer)) : [];
  const myWardBedIds = await bedIdsOfWards(hospitalId, myWardIds);

  // 1. Occupancy of the wards she works in
  const beds = myWardBedIds.length
    ? await prisma.location.findMany({
        where: { hospitalId, id: { in: myWardBedIds } },
        select: { id: true, bedStatus: true },
      })
    : [];
  const totalBeds = beds.length;
  const occupiedBeds = beds.filter((b) => b.bedStatus === 'occupied').length;
  const availableBeds = beds.filter((b) => b.bedStatus === 'available').length;
  const cleaningBeds = beds.filter((b) => b.bedStatus === 'cleaning').length;
  const blockedBeds = beds.filter((b) => b.bedStatus === 'blocked').length;
  const occupancyPercent = totalBeds > 0 ? Number(((occupiedBeds / totalBeds) * 100).toFixed(1)) : 0;

  const activeEncounters = await prisma.encounter.findMany({
    where: { hospitalId, id: { in: activeEncounterIds } },
    select: {
      id: true,
      encounterNo: true,
      status: true,
      currentBed: { select: { id: true, code: true } },
      patient: { select: { id: true, patientNo: true, fullName: true } },
    },
  });

  const [
    dueDosesNextHour,
    overdueDoses,
    recentObservations,
    pendingTasks,
    unacknowledgedAlerts,
    changedDoses,
    newOrders,
    resultsArrived,
    latestEws,
    arriving,
    handoversToAck,
    indentsPending,
  ] = await Promise.all([
    prisma.medicationAdministration.findMany({
      where: { hospitalId, encounterId: { in: activeEncounterIds }, status: 'due', dueAt: { gte: now, lte: nextHour } },
      include: {
        patient: { select: { fullName: true, patientNo: true } },
        medicationOrder: { select: { name: true, dose: true, route: true } },
      },
      orderBy: { dueAt: 'asc' },
    }),
    prisma.medicationAdministration.count({
      where: { hospitalId, encounterId: { in: activeEncounterIds }, status: 'due', dueAt: { lt: now } },
    }),
    prisma.observation.findMany({
      where: {
        hospitalId,
        encounterId: { in: activeEncounterIds },
        obsType: { in: ['pulse', 'bp_sys', 'spo2', 'temp'] },
        recordedAt: { gte: vitalsCutoff },
        status: 'valid',
      },
      select: { encounterId: true },
      distinct: ['encounterId'],
    }),
    prisma.task.findMany({
      where: { hospitalId, encounterId: { in: activeEncounterIds }, status: { in: ['pending', 'in_progress'] } },
      include: { patient: { select: { fullName: true } }, assignedUser: { select: { name: true } } },
      orderBy: [{ carriedOverCount: 'desc' }, { dueAt: 'asc' }],
    }),
    prisma.alert.findMany({
      where: {
        hospitalId,
        status: { in: ['open', 'escalated'] },
        OR: [{ encounterId: { in: activeEncounterIds } }, ...(viewerId ? [{ toUserId: viewerId }] : [])],
      },
      orderBy: [{ level: 'desc' }, { createdAt: 'asc' }],
    }),
    prisma.medicationAdministration.count({
      where: { hospitalId, encounterId: { in: activeEncounterIds }, changeFlag: true, changeAckBy: null, status: 'due' },
    }),
    prisma.medicationOrder.findMany({
      where: {
        hospitalId,
        encounterId: { in: activeEncounterIds },
        OR: [{ createdAt: { gte: shift.start } }, { updatedAt: { gte: shift.start }, status: { in: ['stopped', 'modified', 'held'] } }],
      },
      select: { id: true, encounterId: true, name: true, status: true, createdAt: true, updatedAt: true },
    }),
    prisma.serviceOrder.findMany({
      where: {
        hospitalId,
        encounterId: { in: activeEncounterIds },
        resultStatus: { in: ['preliminary', 'final', 'amended'] },
        resultReadyAt: { gte: shift.start },
      },
      select: { id: true, encounterId: true, orderType: true, resultStatus: true, resultReadyAt: true },
    }),
    prisma.observation.findMany({
      where: { hospitalId, encounterId: { in: activeEncounterIds }, obsType: 'ews', status: 'valid' },
      orderBy: { recordedAt: 'desc' },
      select: { encounterId: true, valueNum: true, recordedAt: true },
    }),
    prisma.encounterLocation.findMany({
      where: { hospitalId, status: 'reserved', bedId: { in: myWardBedIds } },
      include: { bed: { select: { code: true } }, encounter: { select: { id: true, encounterType: true } } },
    }),
    viewerId
      ? prisma.handover.findMany({
          where: { hospitalId, scope: 'nurse_shift', status: { in: ['pending', 'escalated'] }, toUserId: viewerId },
          select: { id: true, fromUserId: true, createdAt: true, ackDueAt: true },
        })
      : [],
    myWardIds.length
      ? prisma.stockDocument.count({
          where: { hospitalId, docType: 'requisition', fromLocationId: { in: myWardIds }, status: { notIn: ['received', 'cancelled', 'closed'] } },
        })
      : 0,
  ]);

  const monitoredEncounterIdSet = new Set(recentObservations.map((o) => o.encounterId));
  const encountersWithOverdueVitals = activeEncounters.filter((e) => !monitoredEncounterIdSet.has(e.id));

  const ewsByEncounter = new Map<string, number>();
  for (const o of latestEws) if (!ewsByEncounter.has(o.encounterId)) ewsByEncounter.set(o.encounterId, Number(o.valueNum ?? 0));
  const highEws = activeEncounters
    .filter((e) => (ewsByEncounter.get(e.id) ?? 0) >= 5)
    .map((e) => ({ encounterId: e.id, bed: e.currentBed?.code, patientName: e.patient.fullName, ews: ewsByEncounter.get(e.id) }));

  const transferHandovers = myWardIds.length
    ? await prisma.clinicalNote.findMany({
        where: { hospitalId, noteType: 'transfer_handover', status: 'signed' },
        select: { id: true, encounterId: true, content: true },
      })
    : [];
  const accepted = await acceptedTransferNoteIds(hospitalId, transferHandovers.map((n) => n.id));
  const transfersIn = transferHandovers.filter(
    (n) => myWardIds.includes((n.content as any)?.targetWardId) && !accepted.has(n.id),
  );
  const transfersOut = transferHandovers.filter(
    (n) => activeEncounterIds.includes(n.encounterId) && !accepted.has(n.id),
  );

  return {
    shift: { name: shift.name, start: shift.start, end: shift.end },
    occupancy: { totalBeds, occupiedBeds, availableBeds, cleaningBeds, blockedBeds, occupancyPercent },
    myBeds: activeEncounters.map((e) => ({
      encounterId: e.id,
      bed: e.currentBed?.code ?? null,
      patientName: e.patient.fullName,
      patientNo: e.patient.patientNo,
    })),
    activePatientsCount: activeEncounters.length,
    dueMedicationsNextHourCount: dueDosesNextHour.length,
    dueMedicationsNextHour: dueDosesNextHour.map((d) => ({
      id: d.id,
      patientName: d.patient.fullName,
      patientNo: d.patient.patientNo,
      drugName: d.medicationOrder?.name || 'Medication',
      dose: d.doseGiven || d.medicationOrder?.dose,
      route: d.route || d.medicationOrder?.route,
      dueAt: d.dueAt,
    })),
    overdueDosesCount: overdueDoses,
    overdueVitalsCount: encountersWithOverdueVitals.length,
    overdueVitalsPatients: encountersWithOverdueVitals.map((e) => ({
      encounterId: e.id,
      patientName: e.patient.fullName,
      patientNo: e.patient.patientNo,
    })),
    pendingTasksCount: pendingTasks.length,
    overdueTasksCount: pendingTasks.filter((t) => t.dueAt && t.dueAt < now).length,
    pendingTasks: pendingTasks.map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      dueAt: t.dueAt,
      carriedOverCount: t.carriedOverCount,
      notDoneReason: t.notDoneReason,
      patientName: t.patient?.fullName || 'General',
      assignedTo: t.assignedUser?.name || 'Unassigned',
    })),
    changedOrdersCount: changedDoses + newOrders.length,
    newOrChangedOrders: newOrders,
    resultsArrived,
    unacknowledgedAlertsCount: unacknowledgedAlerts.length,
    unacknowledgedAlerts: unacknowledgedAlerts.map((a) => ({
      id: a.id,
      level: a.level,
      alertType: a.alertType,
      message: a.message,
      createdAt: a.createdAt,
    })),
    highEws,
    admissionsArriving: arriving.map((l) => ({
      encounterId: l.encounterId,
      bed: l.bed.code,
      reservedAt: l.reservedAt,
      encounterType: l.encounter.encounterType,
    })),
    transfersInCount: transfersIn.length,
    transfersOutCount: transfersOut.length,
    dischargesToday: activeEncounters.filter((e) => e.status === 'discharge_advised').length,
    handoversToAcknowledge: handoversToAck,
    indentsPendingCount: indentsPending,
  };
}
