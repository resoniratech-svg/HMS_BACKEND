import ExcelJS from 'exceljs';
import { prisma } from '../../../../db/prisma';

/**
 * 1. Headcount & Roster Distribution Report
 */
export async function getHeadcountReport(
  hospitalId: string,
  query: { branchId?: string; departmentId?: string; employmentType?: string },
) {
  const where: any = { hospitalId };
  if (query.branchId) where.branchId = query.branchId;
  if (query.departmentId) where.departmentId = query.departmentId;

  const employees = await prisma.employee.findMany({
    where,
    orderBy: { employeeCode: 'asc' },
  });

  const departments = await prisma.department.findMany({
    where: { hospitalId },
    select: { id: true, name: true },
  });
  const deptMap = new Map(departments.map((d) => [d.id, d.name]));

  const records = employees
    .map((e) => {
      const job = (e.job as any) || {};
      const deptId = job.department_id;
      const deptName = (deptId && deptMap.get(deptId)) || job.department || 'General';
      const empType = (job.employment_type || 'permanent').toLowerCase();

      if (query.employmentType && empType !== query.employmentType.toLowerCase()) {
        return null;
      }

      return {
        id: e.id,
        employeeCode: e.employeeCode,
        fullName: e.fullName,
        gender: e.gender || '-',
        mobile: e.mobile || '-',
        email: e.email || '-',
        department: deptName,
        designation: job.designation || 'Staff',
        roleCode: job.role_code || 'staff',
        employmentType: empType,
        joiningDate: e.joiningDate ? e.joiningDate.toISOString().split('T')[0] : '-',
        status: e.status,
      };
    })
    .filter(Boolean);

  return records;
}

/**
 * Generates Headcount Excel workbook buffer.
 */
export async function generateHeadcountExcel(records: any[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Headcount Report');

  worksheet.columns = [
    { header: 'Employee Code', key: 'employeeCode', width: 16 },
    { header: 'Full Name', key: 'fullName', width: 25 },
    { header: 'Department', key: 'department', width: 20 },
    { header: 'Designation', key: 'designation', width: 25 },
    { header: 'Role Code', key: 'roleCode', width: 15 },
    { header: 'Employment Type', key: 'employmentType', width: 18 },
    { header: 'Joining Date', key: 'joiningDate', width: 15 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Mobile', key: 'mobile', width: 15 },
    { header: 'Email', key: 'email', width: 25 },
  ];

  worksheet.getRow(1).font = { bold: true };
  worksheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE0E0E0' },
  };

  for (const row of records) {
    worksheet.addRow(row);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

/**
 * 2. Attendance & Overtime Summary Report
 */
export async function getAttendanceOvertimeReport(
  hospitalId: string,
  query: { month?: string; branchId?: string },
) {
  const month = query.month || new Date().toISOString().slice(0, 7); // YYYY-MM
  const startOfMonth = new Date(`${month}-01T00:00:00Z`);
  const endOfMonth = new Date(startOfMonth);
  endOfMonth.setMonth(endOfMonth.getMonth() + 1);

  const whereEmp: any = { hospitalId };
  if (query.branchId) whereEmp.branchId = query.branchId;

  const employees = await prisma.employee.findMany({
    where: whereEmp,
    select: { id: true, employeeCode: true, fullName: true, job: true },
    orderBy: { employeeCode: 'asc' },
  });

  const attendanceRows = await prisma.attendance.findMany({
    where: {
      hospitalId,
      workDate: { gte: startOfMonth, lt: endOfMonth },
    },
    select: {
      employeeId: true,
      status: true,
      overtimeMinutes: true,
    },
  });

  // Group by employeeId
  const attMap = new Map<string, typeof attendanceRows>();
  for (const a of attendanceRows) {
    const list = attMap.get(a.employeeId) || [];
    list.push(a);
    attMap.set(a.employeeId, list);
  }

  const reports = employees.map((emp) => {
    const records = attMap.get(emp.id) || [];
    const presentDays = records.filter((r) => r.status === 'present').length;
    const lateDays = records.filter((r) => r.status === 'late').length;
    const halfDays = records.filter((r) => r.status === 'half_day').length;
    const leaveDays = records.filter((r) => r.status === 'leave').length;
    const absentDays = records.filter((r) => r.status === 'absent').length;

    const totalOtMinutes = records.reduce((sum, r) => sum + (r.overtimeMinutes || 0), 0);
    const overtimeHours = Math.round((totalOtMinutes / 60) * 10) / 10;

    const job = (emp.job as any) || {};

    return {
      employeeId: emp.id,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      designation: job.designation || 'Staff',
      month,
      presentDays,
      lateDays,
      halfDays,
      leaveDays,
      absentDays,
      totalWorkingDays: presentDays + lateDays + halfDays * 0.5,
      overtimeHours,
    };
  });

  return reports;
}

/**
 * Generates Attendance & Overtime Excel workbook buffer.
 */
export async function generateAttendanceExcel(records: any[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Attendance Report');

  worksheet.columns = [
    { header: 'Employee Code', key: 'employeeCode', width: 16 },
    { header: 'Full Name', key: 'fullName', width: 25 },
    { header: 'Designation', key: 'designation', width: 22 },
    { header: 'Month', key: 'month', width: 12 },
    { header: 'Present', key: 'presentDays', width: 10 },
    { header: 'Late', key: 'lateDays', width: 10 },
    { header: 'Half Day', key: 'halfDays', width: 10 },
    { header: 'Leave', key: 'leaveDays', width: 10 },
    { header: 'Absent', key: 'absentDays', width: 10 },
    { header: 'Total Days Worked', key: 'totalWorkingDays', width: 18 },
    { header: 'Overtime Hours', key: 'overtimeHours', width: 15 },
  ];

  worksheet.getRow(1).font = { bold: true };
  worksheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE0E0E0' },
  };

  for (const row of records) {
    worksheet.addRow(row);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

/**
 * 3. Leave Utilization Report
 */
export async function getLeaveUtilizationReport(
  hospitalId: string,
  query: { from?: string; to?: string; year?: string; month?: string },
) {
  let startDate: Date;
  let endDate: Date;

  if (query.from && query.to) {
    startDate = new Date(`${query.from}T00:00:00Z`);
    endDate = new Date(`${query.to}T23:59:59Z`);
  } else if (query.month) {
    startDate = new Date(`${query.month}-01T00:00:00Z`);
    endDate = new Date(startDate);
    endDate.setMonth(endDate.getMonth() + 1);
  } else {
    const year = query.year || new Date().getFullYear().toString();
    startDate = new Date(`${year}-01-01T00:00:00Z`);
    endDate = new Date(`${year}-12-31T23:59:59Z`);
  }

  const leaveRequests = await prisma.leaveRequest.findMany({
    where: {
      hospitalId,
      fromDate: { gte: startDate },
      toDate: { lte: endDate },
    },
    include: {
      employee: {
        select: { id: true, employeeCode: true, fullName: true, job: true },
      },
    },
  });

  const summaryByType: Record<string, { appliedDays: number; approvedDays: number; rejectedDays: number }> = {};

  for (const req of leaveRequests) {
    const code = req.leaveType;
    if (!summaryByType[code]) {
      summaryByType[code] = { appliedDays: 0, approvedDays: 0, rejectedDays: 0 };
    }
    const days = Number(req.days);
    summaryByType[code].appliedDays += days;
    if (req.status === 'approved') summaryByType[code].approvedDays += days;
    if (req.status === 'rejected') summaryByType[code].rejectedDays += days;
  }

  return {
    year: query.year || (query.from ? query.from.slice(0, 4) : new Date().getFullYear().toString()),
    from: startDate.toISOString().split('T')[0],
    to: endDate.toISOString().split('T')[0],
    summaryByType,
    totalRequests: leaveRequests.length,
    requests: leaveRequests.map((r) => ({
      id: r.id,
      requestNo: r.requestNo,
      employeeCode: r.employee?.employeeCode,
      fullName: r.employee?.fullName,
      leaveType: r.leaveType,
      days: Number(r.days),
      fromDate: r.fromDate.toISOString().split('T')[0],
      toDate: r.toDate.toISOString().split('T')[0],
      status: r.status,
    })),
  };
}

/**
 * Generates Leave Utilization Excel workbook buffer.
 */
export async function generateLeaveUtilizationExcel(data: any): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const summarySheet = workbook.addWorksheet('Summary by Leave Type');

  summarySheet.columns = [
    { header: 'Leave Type', key: 'leaveType', width: 20 },
    { header: 'Applied (Days)', key: 'appliedDays', width: 18 },
    { header: 'Approved (Days)', key: 'approvedDays', width: 18 },
    { header: 'Rejected (Days)', key: 'rejectedDays', width: 18 },
  ];

  summarySheet.getRow(1).font = { bold: true };
  summarySheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE0E0E0' },
  };

  const summaryByType = data.summaryByType || {};
  for (const [code, stats] of Object.entries<any>(summaryByType)) {
    summarySheet.addRow({
      leaveType: code,
      appliedDays: stats.appliedDays,
      approvedDays: stats.approvedDays,
      rejectedDays: stats.rejectedDays,
    });
  }

  const requestsSheet = workbook.addWorksheet('Detailed Requests');
  requestsSheet.columns = [
    { header: 'Request No', key: 'requestNo', width: 18 },
    { header: 'Employee Code', key: 'employeeCode', width: 16 },
    { header: 'Full Name', key: 'fullName', width: 25 },
    { header: 'Leave Type', key: 'leaveType', width: 15 },
    { header: 'Days', key: 'days', width: 10 },
    { header: 'From Date', key: 'fromDate', width: 15 },
    { header: 'To Date', key: 'toDate', width: 15 },
    { header: 'Status', key: 'status', width: 12 },
  ];

  requestsSheet.getRow(1).font = { bold: true };
  requestsSheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE0E0E0' },
  };

  for (const req of data.requests || []) {
    requestsSheet.addRow(req);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

/**
 * 4. Statutory Compliance Report (PF, ESI, PT, TDS)
 */
export async function getStatutorySummaryReport(hospitalId: string, query: { month?: string }) {
  const month = query.month || new Date().toISOString().slice(0, 7); // YYYY-MM

  const monthDate = new Date(`${month}-01T00:00:00Z`);

  const payslips = await prisma.payslip.findMany({
    where: {
      hospitalId,
      payrollRun: {
        month: monthDate,
        status: { in: ['released', 'paid'] },
      },
    },
  });

  let totalGross = 0;
  let totalNet = 0;
  let totalPfEmployee = 0;
  let totalPfEmployer = 0;
  let totalEsiEmployee = 0;
  let totalEsiEmployer = 0;
  let totalPt = 0;
  let totalTds = 0;

  for (const p of payslips) {
    totalGross += Number(p.gross);
    totalNet += Number(p.netPay);
    const deductions = (p.deductions as any) || {};
    totalPfEmployee += Number(deductions.pf || 0);
    totalPfEmployer += Number(deductions.pfEmployer || deductions.pf || 0);
    totalEsiEmployee += Number(deductions.esi || 0);
    totalEsiEmployer += Number(deductions.esiEmployer || 0);
    totalPt += Number(deductions.pt || 0);
    totalTds += Number(deductions.tds || 0);
  }

  return {
    month,
    coveredEmployeeCount: payslips.length,
    totals: {
      grossSalaries: Math.round(totalGross * 100) / 100,
      netDisbursed: Math.round(totalNet * 100) / 100,
      pf: {
        employeeContribution: Math.round(totalPfEmployee * 100) / 100,
        employerContribution: Math.round(totalPfEmployer * 100) / 100,
        totalContribution: Math.round((totalPfEmployee + totalPfEmployer) * 100) / 100,
      },
      esi: {
        employeeContribution: Math.round(totalEsiEmployee * 100) / 100,
        employerContribution: Math.round(totalEsiEmployer * 100) / 100,
        totalContribution: Math.round((totalEsiEmployee + totalEsiEmployer) * 100) / 100,
      },
      professionalTax: Math.round(totalPt * 100) / 100,
      tds: Math.round(totalTds * 100) / 100,
    },
  };
}

/**
 * Generates Statutory Excel workbook buffer.
 */
export async function generateStatutoryExcel(data: any): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Statutory Summary');

  worksheet.columns = [
    { header: 'Component', key: 'component', width: 35 },
    { header: 'Amount (INR)', key: 'amount', width: 20 },
  ];

  worksheet.getRow(1).font = { bold: true };
  worksheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE0E0E0' },
  };

  worksheet.addRow({ component: 'Month', amount: data.month });
  worksheet.addRow({ component: 'Covered Employees Count', amount: data.coveredEmployeeCount });
  worksheet.addRow({ component: 'Gross Salary Total', amount: data.totals.grossSalaries });
  worksheet.addRow({ component: 'Net Salary Disbursed', amount: data.totals.netDisbursed });
  worksheet.addRow({ component: 'PF - Employee Contribution (12%)', amount: data.totals.pf.employeeContribution });
  worksheet.addRow({ component: 'PF - Employer Contribution (12%)', amount: data.totals.pf.employerContribution });
  worksheet.addRow({ component: 'PF - Total Remittance', amount: data.totals.pf.totalContribution });
  worksheet.addRow({ component: 'ESI - Employee Contribution (0.75%)', amount: data.totals.esi.employeeContribution });
  worksheet.addRow({ component: 'ESI - Employer Contribution (3.25%)', amount: data.totals.esi.employerContribution });
  worksheet.addRow({ component: 'ESI - Total Remittance', amount: data.totals.esi.totalContribution });
  worksheet.addRow({ component: 'Professional Tax (PT) Total', amount: data.totals.professionalTax });
  worksheet.addRow({ component: 'TDS (Income Tax) Deducted', amount: data.totals.tds });

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
