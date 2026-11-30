import { prisma } from '../../../../db/prisma';

const CLINICAL_ROLES = new Set([
  'doctor',
  'nurse',
  'chief_medical_officer',
  'medical_officer',
  'surgeon',
  'consultant',
  'duty_doctor',
  'anaesthetist',
  'radiologist',
  'pathologist',
  'pharmacist',
  'lab_technician',
  'radiology_technician',
  'dietician',
  'physiotherapist',
]);

/**
 * Computes executive HR dashboard metrics for the tenant hospital.
 */
export async function getDashboardSummary(hospitalId: string, branchId?: string) {
  const whereEmp: any = { hospitalId };
  if (branchId) whereEmp.branchId = branchId;

  // 1. Employee headcount & statuses
  const allEmployees = await prisma.employee.findMany({
    where: whereEmp,
    select: {
      id: true,
      status: true,
      job: true,
      exit: true,
      credentials: true,
    },
  });

  const totalEmployees = allEmployees.length;
  const activeEmployees = allEmployees.filter((e) => e.status === 'active');
  const onNoticeEmployees = allEmployees.filter((e) => e.status === 'on_notice');
  const exitedEmployees = allEmployees.filter((e) => e.status === 'exited');

  // Department breakdown
  const departments = await prisma.department.findMany({
    where: { hospitalId },
    select: { id: true, name: true },
  });
  const deptMap = new Map(departments.map((d) => [d.id, d.name]));

  const departmentCounts: Record<string, number> = {};
  const roleCounts: Record<string, number> = {};
  const employmentTypeCounts: Record<string, number> = {};
  let clinicalCount = 0;
  let nonClinicalCount = 0;

  for (const emp of activeEmployees) {
    const job = (emp.job as any) || {};
    const deptId = job.department_id;
    const deptName = (deptId && deptMap.get(deptId)) || job.department || 'Unassigned';
    departmentCounts[deptName] = (departmentCounts[deptName] || 0) + 1;

    const roleCode = (job.role_code || 'staff').toLowerCase();
    roleCounts[roleCode] = (roleCounts[roleCode] || 0) + 1;

    const empType = (job.employment_type || 'permanent').toLowerCase();
    employmentTypeCounts[empType] = (employmentTypeCounts[empType] || 0) + 1;

    if (CLINICAL_ROLES.has(roleCode)) {
      clinicalCount++;
    } else {
      nonClinicalCount++;
    }
  }

  const clinicalPercent = activeEmployees.length > 0
    ? Math.round((clinicalCount / activeEmployees.length) * 100)
    : 0;

  // 2. Today's Attendance Metrics
  const todayStr = new Date().toISOString().split('T')[0];
  const todayDate = new Date(`${todayStr}T00:00:00Z`);

  const todayAttendance = await prisma.attendance.findMany({
    where: {
      hospitalId,
      workDate: todayDate,
    },
    select: { status: true },
  });

  const attendanceStats = {
    expected: activeEmployees.length,
    present: todayAttendance.filter((a) => a.status === 'present').length,
    late: todayAttendance.filter((a) => a.status === 'late').length,
    leave: todayAttendance.filter((a) => a.status === 'leave').length,
    halfDay: todayAttendance.filter((a) => a.status === 'half_day').length,
    absent: todayAttendance.filter((a) => a.status === 'absent').length,
    attendanceRate: activeEmployees.length > 0
      ? Math.round(
          ((todayAttendance.filter((a) => ['present', 'late', 'half_day'].includes(a.status)).length) /
            activeEmployees.length) *
            100,
        )
      : 0,
  };

  // 3. Recruitment Pipeline
  const openOpenings = await prisma.jobOpening.findMany({
    where: { hospitalId, status: 'open' },
    select: { id: true, posts: true },
  });
  const openOpeningsCount = openOpenings.length;
  const totalOpenPosts = openOpenings.reduce((sum, o) => sum + (o.posts || 1), 0);

  const candidates = await prisma.candidate.groupBy({
    by: ['stage'],
    where: { hospitalId },
    _count: { id: true },
  });
  const candidatesByStage: Record<string, number> = {};
  for (const c of candidates) {
    candidatesByStage[c.stage] = c._count.id;
  }

  // 4. Pending Actions & Exits
  const pendingLeavesCount = await prisma.leaveRequest.count({
    where: { hospitalId, status: 'pending' },
  });

  const pendingRegularisations = await prisma.attendance.count({
    where: {
      hospitalId,
      regularisation: {
        path: ['status'],
        equals: 'pending',
      },
    },
  });

  const pendingRosterSwapsCount = await prisma.approval.count({
    where: {
      hospitalId,
      approvalType: 'roster_swap',
      status: 'pending',
    },
  });

  const todayRosterShiftsCount = await prisma.dutyRoster.count({
    where: {
      hospitalId,
      dutyDate: todayDate,
      status: 'published',
    },
  });

  // Upcoming exits in next 30 days & Expiring credentials
  const in30Days = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().split('T')[0];

  const upcomingExits = allEmployees.filter((e) => {
    if (e.status === 'exited') return false;
    const exitLwd = (e.exit as any)?.last_working_day;
    return exitLwd && exitLwd >= todayStr && exitLwd <= in30Days;
  }).length;

  let expiringCredentialsCount = 0;
  for (const emp of allEmployees) {
    if (emp.status === 'exited') continue;
    const creds = Array.isArray(emp.credentials) ? emp.credentials : [];
    for (const c of creds as any[]) {
      const expiry = c.valid_until || c.expiry_date;
      if (!expiry) continue;
      const expDate = new Date(expiry);
      const diffDays = Math.ceil((expDate.getTime() - todayDate.getTime()) / (1000 * 3600 * 24));
      if (diffDays >= 0 && diffDays <= 30) {
        expiringCredentialsCount++;
      }
    }
  }

  return {
    headcount: {
      total: totalEmployees,
      active: activeEmployees.length,
      onNotice: onNoticeEmployees.length,
      exited: exitedEmployees.length,
      clinicalCount,
      nonClinicalCount,
      clinicalPercent,
      departmentBreakdown: departmentCounts,
      roleBreakdown: roleCounts,
      employmentTypeBreakdown: employmentTypeCounts,
    },
    todayAttendance: attendanceStats,
    todayRoster: {
      scheduledShiftsCount: todayRosterShiftsCount,
    },
    recruitment: {
      openOpeningsCount,
      totalOpenPosts,
      candidatesByStage,
    },
    pendingActions: {
      pendingLeavesCount,
      pendingRegularisationsCount: pendingRegularisations,
      pendingRosterSwapsCount,
      expiringCredentialsIn30Days: expiringCredentialsCount,
      staffOnNoticeCount: onNoticeEmployees.length,
      upcomingExitsIn30Days: upcomingExits,
    },
  };
}
