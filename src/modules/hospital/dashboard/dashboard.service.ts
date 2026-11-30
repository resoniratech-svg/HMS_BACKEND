import { prisma } from '../../../db/prisma';
import { resolveHospitalPackage } from '../../../utils/packageEntitlements';

export async function getDashboardOverview(hospitalId: string, branchId?: string) {
  const now = new Date();
  const thirtyDaysAhead = new Date(now.getTime() + 30 * 24 * 3600 * 1000);

  // 1. Hospital & Package limits
  const hospital = await prisma.hospital.findUniqueOrThrow({
    where: { id: hospitalId },
    include: { plan: true },
  });
  const pkg = resolveHospitalPackage(hospital.limits, hospital.plan);

  const locWhere: any = { hospitalId, locationType: 'bed' };
  if (branchId) locWhere.branchId = branchId;

  // 2. Parallel queries for hospital live state
  const [
    bedStats,
    totalBeds,
    pendingApprovals,
    overdueTasks,
    cleaningBeds,
    expiringLicencesCount,
    incompleteMrdCount,
    activeStaffCount,
    doctorTargets,
  ] = await Promise.all([
    prisma.location.groupBy({
      by: ['bedStatus'],
      where: locWhere,
      _count: { id: true },
    }),
    prisma.location.count({ where: locWhere }),
    prisma.approval.groupBy({
      by: ['approvalType'],
      where: { hospitalId, status: 'pending' },
      _count: { id: true },
    }),
    prisma.task.findMany({
      where: {
        hospitalId,
        status: { notIn: ['done', 'verified'] },
        dueAt: { lte: now },
      },
      select: {
        id: true,
        taskNo: true,
        title: true,
        priority: true,
        taskType: true,
        dueAt: true,
      },
      take: 10,
    }),
    prisma.location.findMany({
      where: { ...locWhere, bedStatus: 'cleaning' },
      select: {
        id: true,
        code: true,
        name: true,
        bedStatusAt: true,
      },
      take: 10,
    }),
    prisma.complianceRecord.count({
      where: {
        hospitalId,
        expiryDate: { lte: thirtyDaysAhead, gte: now },
      },
    }),
    prisma.mrdEntry.count({
      where: { hospitalId, status: 'incomplete' },
    }),
    prisma.user.count({
      where: { hospitalId, status: 'active' },
    }),
    prisma.rule.findMany({
      where: { hospitalId, ruleType: 'doctor_target', status: 'active' },
      take: 5,
    }),
  ]);

  // Compute Bed distribution
  const bedDistribution: Record<string, number> = {
    available: 0,
    reserved: 0,
    occupied: 0,
    cleaning: 0,
    blocked: 0,
  };
  bedStats.forEach((s) => {
    if (s.bedStatus) {
      bedDistribution[s.bedStatus] = s._count.id;
    }
  });

  const occupiedBeds = bedDistribution.occupied || 0;
  const occupancyPercent = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;

  // Pending approvals mapping
  const pendingApprovalsByType: Record<string, number> = {};
  let totalPendingApprovals = 0;
  pendingApprovals.forEach((a) => {
    pendingApprovalsByType[a.approvalType] = a._count.id;
    totalPendingApprovals += a._count.id;
  });

  // Bed cleaning waiting time calculation
  const bedsInCleaning = cleaningBeds.map((b) => {
    const elapsedMinutes = b.bedStatusAt
      ? Math.max(0, Math.round((now.getTime() - b.bedStatusAt.getTime()) / 60000))
      : 0;
    return {
      id: b.id,
      code: b.code,
      name: b.name,
      waitingMinutes: elapsedMinutes,
    };
  });

  return {
    metrics: {
      beds: {
        total: totalBeds,
        occupancyPercent,
        distribution: bedDistribution,
        waitingCleaningCount: bedDistribution.cleaning || 0,
      },
      approvals: {
        totalPending: totalPendingApprovals,
        byType: pendingApprovalsByType,
      },
      compliance: {
        overdueActionsCount: overdueTasks.length,
        licencesExpiringIn30Days: expiringLicencesCount,
      },
      medicalRecords: {
        incompleteFilesCount: incompleteMrdCount,
      },
      packageUsage: {
        users: {
          used: activeStaffCount,
          max: pkg.unlimitedUsers ? 'unlimited' : pkg.maxUsers,
          isNearLimit: !pkg.unlimitedUsers && activeStaffCount >= pkg.maxUsers * 0.9,
        },
        beds: {
          used: totalBeds,
          max: pkg.maxBeds,
        },
      },
      // Clinical & billing telemetry (connected vs external placeholders)
      censusTelemetry: {
        notConnected: true,
        message: 'Clinical modules (OPD Visits, Inpatient Admissions) connect in clinical phase',
        todayOpdVisits: 0,
        todayAdmissions: occupiedBeds,
        todayDischarges: 0,
        todayEmergencyCases: 0,
      },
      revenueTelemetry: {
        notConnected: true,
        message: 'Patient billing counters connect in clinical billing phase',
        todayRevenue: 0,
        todayCashCollected: 0,
        openCountersCount: 0,
      },
    },
    actionLists: {
      overdueTasks,
      bedsInCleaning,
      doctorTargetsSample: doctorTargets.map((dt) => ({
        id: dt.id,
        subjectId: dt.subjectId,
        params: dt.params,
      })),
    },
  };
}
