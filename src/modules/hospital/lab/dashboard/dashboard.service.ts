import { prisma } from '../../../../db/prisma';

export async function getDashboardMetrics(hospitalId: string) {
  const now = new Date();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const threeDaysLater = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

  // Parallelize count queries for high performance
  const [
    toCollectTotal,
    inTransitCount,
    receivedTodayTotal,
    pendingBySection,
    enteredPendingVerification,
    verifiedPendingApproval,
    openCriticalCount,
    pendingRecollectionsCount,
    activeStatOrdersCount,
    tatBreachesCount,
    outsourcedPendingCount,
    openBloodRequestsCount,
    expiringBloodUnitsCount,
    pendingHandoversCount,
    todayQcRuns,
  ] = await Promise.all([
    // 1. To collect
    prisma.serviceOrder.count({
      where: { hospitalId, orderType: 'lab', labStatus: 'to_collect' },
    }),
    // 2. In transit
    prisma.specimen.count({
      where: { hospitalId, status: 'in_transit' },
    }),
    // 3. Received today
    prisma.specimen.count({
      where: { hospitalId, receivedAt: { gte: startOfDay } },
    }),
    // 4. Pending processing grouped by section
    prisma.specimen.groupBy({
      by: ['section'],
      where: { hospitalId, status: 'received' },
      _count: { id: true },
    }),
    // 5. Entered pending verification
    prisma.serviceOrder.count({
      where: { hospitalId, orderType: 'lab', labStatus: 'entered' },
    }),
    // 6. Verified pending approval
    prisma.serviceOrder.count({
      where: { hospitalId, orderType: 'lab', labStatus: 'verified' },
    }),
    // 7. Open critical values
    prisma.serviceOrder.count({
      where: { hospitalId, orderType: 'lab', isCritical: true, criticalAckBy: null },
    }),
    // 8. Pending recollections
    prisma.task.count({
      where: { hospitalId, taskType: 'recollection', status: 'pending' },
    }),
    // 9. Active STAT orders
    prisma.serviceOrder.count({
      where: {
        hospitalId,
        orderType: 'lab',
        priority: 'stat',
        labStatus: { in: ['to_collect', 'collected', 'in_transit', 'received', 'in_process', 'entered', 'verified'] },
      },
    }),
    // 10. TAT breaches
    prisma.serviceOrder.count({
      where: {
        hospitalId,
        orderType: 'lab',
        tatDueAt: { lt: now },
        labStatus: { notIn: ['released', 'cancelled', 'rejected'] },
      },
    }),
    // 11. Outsourced pending
    prisma.specimen.count({
      where: { hospitalId, status: 'sent_out' },
    }),
    // 12. Open blood requests
    prisma.crossmatch.count({
      where: { hospitalId, status: { in: ['requested', 'sample_received', 'crossmatched', 'reserved'] } },
    }),
    // 13. Blood units expiring within 3 days
    prisma.bloodUnit.count({
      where: {
        hospitalId,
        status: { in: ['available', 'reserved', 'quarantine'] },
        expiresAt: { lte: threeDaysLater },
      },
    }),
    // 14. Pending handovers
    prisma.handover.count({
      where: { hospitalId, scope: 'lab_shift', status: 'pending' },
    }),
    // 15. Today's QC runs
    prisma.qcRun.findMany({
      where: { hospitalId, runAt: { gte: startOfDay } },
      select: { analyserCode: true, ruleResult: true },
    }),
  ]);

  // Aggregate pending by section map
  const pendingSectionMap: Record<string, number> = {};
  for (const group of pendingBySection) {
    pendingSectionMap[group.section || 'unassigned'] = group._count.id;
  }

  // Aggregate QC runs
  const analyserQcMap: Record<string, { pass: number; warning: number; reject: number }> = {};
  for (const r of todayQcRuns) {
    if (!analyserQcMap[r.analyserCode]) {
      analyserQcMap[r.analyserCode] = { pass: 0, warning: 0, reject: 0 };
    }
    if (r.ruleResult === 'pass') analyserQcMap[r.analyserCode].pass++;
    else if (r.ruleResult === 'warning') analyserQcMap[r.analyserCode].warning++;
    else if (r.ruleResult === 'reject') analyserQcMap[r.analyserCode].reject++;
  }

  return {
    timestamp: now,
    cards: {
      toCollect: toCollectTotal,
      inTransit: inTransitCount,
      receivedToday: receivedTodayTotal,
      pendingProcessingBySection: pendingSectionMap,
      enteredPendingVerification,
      verifiedPendingApproval,
      openCriticalValues: openCriticalCount,
      pendingRecollections: pendingRecollectionsCount,
      activeStatOrders: activeStatOrdersCount,
      tatBreachesToday: tatBreachesCount,
      outsourcedPending: outsourcedPendingCount,
      bloodBank: {
        openRequests: openBloodRequestsCount,
        expiringUnits3Days: expiringBloodUnitsCount,
      },
      pendingHandovers: pendingHandoversCount,
      qcToday: {
        totalRuns: todayQcRuns.length,
        analysers: analyserQcMap,
      },
    },
  };
}

export async function getLiveUpdates(hospitalId: string, sinceDate?: Date) {
  const since = sinceDate ?? new Date(Date.now() - 30 * 1000); // default to past 30 seconds
  const now = new Date();

  const [newOrders, specimenChanges, criticalAlerts, statUpdates] = await Promise.all([
    // New or released orders
    prisma.serviceOrder.findMany({
      where: {
        hospitalId,
        orderType: 'lab',
        updatedAt: { gte: since },
      },
      select: {
        id: true,
        orderNo: true,
        priority: true,
        labStatus: true,
        tatDueAt: true,
        updatedAt: true,
        patient: { select: { id: true, patientNo: true, fullName: true } },
      },
      take: 20,
    }),
    // Specimen changes
    prisma.specimen.findMany({
      where: {
        hospitalId,
        updatedAt: { gte: since },
      },
      select: {
        id: true,
        barcode: true,
        sampleType: true,
        container: true,
        section: true,
        status: true,
        updatedAt: true,
      },
      take: 20,
    }),
    // Critical alerts
    prisma.serviceOrder.findMany({
      where: {
        hospitalId,
        orderType: 'lab',
        isCritical: true,
        criticalAckBy: null,
        updatedAt: { gte: since },
      },
      select: {
        id: true,
        orderNo: true,
        updatedAt: true,
        patient: { select: { id: true, patientNo: true, fullName: true } },
      },
    }),
    // STAT updates
    prisma.serviceOrder.findMany({
      where: {
        hospitalId,
        orderType: 'lab',
        priority: 'stat',
        updatedAt: { gte: since },
      },
      select: {
        id: true,
        orderNo: true,
        labStatus: true,
        tatDueAt: true,
        updatedAt: true,
      },
    }),
  ]);

  return {
    timestamp: now.toISOString(),
    since: since.toISOString(),
    hasUpdates: newOrders.length > 0 || specimenChanges.length > 0 || criticalAlerts.length > 0 || statUpdates.length > 0,
    data: {
      orders: newOrders,
      specimens: specimenChanges,
      critical: criticalAlerts,
      stat: statUpdates,
    },
  };
}
