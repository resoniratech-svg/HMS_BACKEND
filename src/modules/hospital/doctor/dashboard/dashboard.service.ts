import { prisma } from '../../../../db/prisma';

/**
 * Returns aggregated doctor workload, queue, admitted patients, pending results, alerts, and surgeries.
 */
export async function getDoctorDashboard(hospitalId: string, doctorUserId: string) {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);

  // 1. OPD Queue Today
  const opdEncounters = await prisma.encounter.findMany({
    where: {
      hospitalId,
      encounterType: 'opd',
      doctorUserId,
      createdAt: { gte: startOfToday, lte: endOfToday },
    },
    select: {
      id: true,
      queueStatus: true,
      tokenNo: true,
    },
  });

  const opdSummary = {
    totalTokens: opdEncounters.length,
    waiting: opdEncounters.filter((e) => ['booked', 'arrived', 'waiting', 'vitals_done'].includes(e.queueStatus || '')).length,
    withDoctor: opdEncounters.filter((e) => e.queueStatus === 'with_doctor').length,
    completed: opdEncounters.filter((e) => e.queueStatus === 'completed').length,
  };

  // 2. Inpatient Census (Primary consultant or Care team)
  const admittedEncounters = await prisma.encounter.findMany({
    where: {
      hospitalId,
      encounterType: 'ipd',
      status: { in: ['open', 'admitted', 'discharge_advised'] },
      OR: [
        { doctorUserId },
        { careTeam: { array_contains: [{ user_id: doctorUserId }] } },
      ],
    },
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
      currentBed: {
        select: {
          id: true,
          code: true,
          name: true,
        },
      },
      clinicalNotes: {
        where: {
          noteType: 'round',
          createdAt: { gte: startOfToday },
        },
        select: { id: true },
      },
    },
  });

  const inpatientsSeenToday = admittedEncounters.filter((e) => e.clinicalNotes.length > 0).length;
  const inpatientsPending = admittedEncounters.length - inpatientsSeenToday;

  // 3. Pending Results & Critical Alerts
  const pendingResultsCount = await prisma.serviceOrder.count({
    where: {
      hospitalId,
      status: { not: 'cancelled' },
      resultStatus: 'final',
      reviewedAt: null,
      encounter: {
        OR: [
          { doctorUserId },
          { careTeam: { array_contains: [{ user_id: doctorUserId }] } },
        ],
      },
    },
  });

  const criticalOrdersCount = await prisma.serviceOrder.count({
    where: {
      hospitalId,
      status: { not: 'cancelled' },
      isCritical: true,
      criticalAckAt: null,
      encounter: {
        OR: [
          { doctorUserId },
          { careTeam: { array_contains: [{ user_id: doctorUserId }] } },
        ],
      },
    },
  });

  // 4. Clinical Alerts (Level 2 & 3 open alerts)
  const activeAlerts = await prisma.alert.findMany({
    where: {
      hospitalId,
      status: 'open',
      level: { in: [2, 3] },
      OR: [{ toUserId: doctorUserId }, { toUserId: null }],
    },
    orderBy: [{ level: 'desc' }, { createdAt: 'desc' }],
    take: 10,
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true } },
    },
  });

  // 5. Scheduled Surgeries Today / Tomorrow
  const upcomingSurgeries = await prisma.surgery.findMany({
    where: {
      hospitalId,
      status: { in: ['scheduled', 'in_preop', 'in_ot', 'in_recovery'] },
      team: { array_contains: [{ userId: doctorUserId }] },
    },
    orderBy: { plannedStart: 'asc' },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true } },
      otRoom: { select: { id: true, name: true } },
    },
  });

  // 6. Co-Sign Queue Count
  const pendingCosignCount = await prisma.clinicalNote.count({
    where: {
      hospitalId,
      cosignerId: doctorUserId,
      status: 'cosign_pending',
    },
  });

  // 7. Revenue Attribution Summary (Today's charges posted by or attributed to doctor)
  const todayCharges = await prisma.charge.findMany({
    where: {
      hospitalId,
      doctorUserId,
      serviceDate: { gte: startOfToday, lte: endOfToday },
    },
    select: { net: true },
  });

  const revenueToday = todayCharges.reduce((acc, c) => acc + Number(c.net), 0);

  return {
    doctor: {
      id: doctorUserId,
    },
    timestamp: new Date().toISOString(),
    opd: opdSummary,
    inpatients: {
      totalAdmitted: admittedEncounters.length,
      seenToday: inpatientsSeenToday,
      pendingReview: inpatientsPending,
      patients: admittedEncounters.map((e) => ({
        encounterId: e.id,
        patientId: e.patient.id,
        patientNo: e.patient.patientNo,
        fullName: e.patient.fullName,
        bed: e.currentBed ? `${e.currentBed.name} (${e.currentBed.code})` : 'Unassigned',
        seenToday: e.clinicalNotes.length > 0,
      })),
    },
    diagnostics: {
      unreviewedResultsCount: pendingResultsCount,
      unacknowledgedCriticalCount: criticalOrdersCount,
    },
    alerts: {
      activeAlertsCount: activeAlerts.length,
      recentAlerts: activeAlerts.map((a) => ({
        id: a.id,
        level: a.level,
        type: a.alertType,
        message: a.message,
        patientName: a.patient?.fullName,
        createdAt: a.createdAt,
      })),
    },
    surgeries: {
      count: upcomingSurgeries.length,
      list: upcomingSurgeries.map((s) => ({
        id: s.id,
        surgeryNo: s.surgeryNo,
        procedureName: s.procedureName,
        priority: s.priority,
        status: s.status,
        otRoom: s.otRoom?.name || 'Unassigned',
        plannedStart: s.plannedStart,
        patientName: s.patient.fullName,
      })),
    },
    cosign: {
      pendingNotesCount: pendingCosignCount,
    },
    revenue: {
      chargesCountToday: todayCharges.length,
      revenueAmountToday: revenueToday,
    },
  };
}
