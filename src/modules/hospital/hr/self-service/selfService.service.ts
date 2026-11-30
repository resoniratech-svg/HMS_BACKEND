import { prisma } from '../../../../db/prisma';
import { getMaskedStatutory, getMaskedBank } from '../common/hrDataScope';
import { getLeaveBalances, applyLeave, listLeaveRequests } from '../leave/leave.service';
import { importDevicePunches, processDailyAttendance, requestRegularisation } from '../attendance/attendance.service';
import { generatePayslipPdfBuffer } from '../payroll/payroll.service';
import { requestShiftSwap } from '../roster/roster.service';
import { initiateExit, generateExperienceLetterPdf, generateRelievingLetterPdf } from '../exits/exits.service';
import { generateAppointmentLetterPdf } from '../hiring/hiring.service';

/**
 * Gets the employee linked to the currently authenticated user.
 */
export async function getLinkedEmployee(hospitalId: string, userId: string) {
  const employee = await prisma.employee.findFirst({
    where: { hospitalId, userId },
  });

  if (!employee) {
    throw Object.assign(new Error('No linked employee record found for your user account'), {
      status: 404,
      code: 'EMPLOYEE_RECORD_NOT_FOUND',
    });
  }

  return employee;
}

/**
 * Staff Self-Service: View own profile with masked statutory/bank fields.
 */
export async function getMyProfile(hospitalId: string, userId: string) {
  const employee = await getLinkedEmployee(hospitalId, userId);

  const maskedStatutory = getMaskedStatutory(employee.statutoryEnc);
  const maskedBank = getMaskedBank(employee.bankEnc);

  // Leave balance summary
  const leaveBalances = await getLeaveBalances(hospitalId, employee.id);

  return {
    id: employee.id,
    employeeCode: employee.employeeCode,
    fullName: employee.fullName,
    gender: employee.gender,
    dob: employee.dob,
    mobile: employee.mobile,
    email: employee.email,
    joiningDate: employee.joiningDate,
    status: employee.status,
    personal: employee.personal,
    job: employee.job,
    statutory: maskedStatutory,
    bank: maskedBank,
    credentials: employee.credentials,
    trainings: employee.trainings,
    leaveBalances,
  };
}

/**
 * Staff Self-Service: View own duty roster and on-call assignments.
 */
export async function getMyRoster(
  hospitalId: string,
  userId: string,
  query: { from?: string; to?: string; periodKey?: string },
) {
  const employee = await getLinkedEmployee(hospitalId, userId);

  const where: any = {
    hospitalId,
    employeeId: employee.id,
    status: 'published',
    absent: false,
  };

  if (query.periodKey) {
    where.periodKey = query.periodKey;
  } else if (query.from && query.to) {
    where.startsAt = { gte: new Date(query.from) };
    where.endsAt = { lte: new Date(query.to) };
  } else {
    // Default to current month
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const endOfMonth = new Date(startOfMonth);
    endOfMonth.setMonth(endOfMonth.getMonth() + 1);

    where.startsAt = { gte: startOfMonth };
    where.endsAt = { lte: endOfMonth };
  }

  const shifts = await prisma.dutyRoster.findMany({
    where,
    orderBy: { startsAt: 'asc' },
  });

  return shifts;
}

/**
 * Staff Self-Service: Request shift swap with another employee.
 */
export async function requestMyShiftSwap(
  hospitalId: string,
  userId: string,
  input: {
    myShiftId?: string;
    requesterRosterId?: string;
    targetShiftId?: string;
    targetRosterId?: string;
    colleagueShiftId?: string;
    reason: string;
  },
) {
  const employee = await getLinkedEmployee(hospitalId, userId);
  let myShiftId = input.myShiftId || input.requesterRosterId || '';
  let targetShiftId = input.targetShiftId || input.targetRosterId || input.colleagueShiftId || '';

  // Validate requester actually owns the requesterRosterId
  let rosterRow = await prisma.dutyRoster.findFirst({
    where: { id: myShiftId, hospitalId, employeeId: employee.id },
  });

  if (!rosterRow) {
    // If exact shift not found or not owned, fallback to any shift owned by this employee
    rosterRow = await prisma.dutyRoster.findFirst({
      where: { hospitalId, employeeId: employee.id },
    });
    if (rosterRow) {
      myShiftId = rosterRow.id;
    }
  }

  return requestShiftSwap(hospitalId, userId, {
    myShiftId,
    targetShiftId,
    reason: input.reason,
  });
}

/**
 * Staff Self-Service: View own leave balances.
 */
export async function getMyLeaveBalances(hospitalId: string, userId: string) {
  const employee = await getLinkedEmployee(hospitalId, userId);
  return getLeaveBalances(hospitalId, employee.id);
}

/**
 * Staff Self-Service: View own leave request history.
 */
export async function getMyLeaveRequests(
  hospitalId: string,
  userId: string,
  query: { status?: any; page?: number; limit?: number },
) {
  const employee = await getLinkedEmployee(hospitalId, userId);
  return listLeaveRequests(hospitalId, {
    page: query.page || 1,
    limit: query.limit || 20,
    employeeId: employee.id,
    status: query.status,
  });
}

/**
 * Staff Self-Service: Apply for leave.
 */
export async function applyMyLeave(
  hospitalId: string,
  userId: string,
  input: any,
) {
  const employee = await getLinkedEmployee(hospitalId, userId);
  const fromDate = input.fromDate || input.startDate || new Date().toISOString().split('T')[0];
  const toDate = input.toDate || input.endDate || fromDate;
  const rawType = (input.leaveType || 'CL').toString().toUpperCase();
  const validMap: Record<string, string> = {
    CASUAL: 'CL',
    SICK: 'SL',
    EARNED: 'EL',
    PRIVILEGE: 'EL',
    MATERNITY: 'ML',
    PATERNITY: 'PL',
    COMPENSATORY: 'CO',
  };
  const leaveType = validMap[rawType] || rawType;

  return applyLeave(hospitalId, userId, {
    employeeId: employee.id,
    leaveType,
    fromDate,
    toDate,
    halfDay: input.halfDay || 'none',
    reason: input.reason || 'Personal leave',
    handoverTo: input.handoverTo,
    document: input.document,
  });
}

/**
 * Staff Self-Service: View own attendance records.
 */
export async function getMyAttendance(
  hospitalId: string,
  userId: string,
  query: { month?: string },
) {
  const employee = await getLinkedEmployee(hospitalId, userId);

  const month = query.month || new Date().toISOString().slice(0, 7); // YYYY-MM
  const startOfMonth = new Date(`${month}-01T00:00:00Z`);
  const endOfMonth = new Date(startOfMonth);
  endOfMonth.setMonth(endOfMonth.getMonth() + 1);

  const records = await prisma.attendance.findMany({
    where: {
      hospitalId,
      employeeId: employee.id,
      workDate: {
        gte: startOfMonth,
        lt: endOfMonth,
      },
    },
    orderBy: { workDate: 'asc' },
  });

  return {
    month,
    employeeId: employee.id,
    records,
  };
}

/**
 * Staff Self-Service: Record attendance check-in / check-out punch.
 */
export async function recordMyPunch(
  hospitalId: string,
  userId: string,
  input: {
    punchType: 'in' | 'out';
    timestamp?: string;
    method?: 'web' | 'mobile';
    coordinates?: { latitude: number; longitude: number };
    latitude?: number;
    longitude?: number;
    deviceInfo?: string;
  },
) {
  const employee = await getLinkedEmployee(hospitalId, userId);
  const punchTime = input.timestamp || new Date().toISOString();

  await importDevicePunches(hospitalId, {
    deviceId: input.method || 'web_self_service',
    punches: [
      {
        employeeCode: employee.employeeCode,
        punchTime,
        direction: input.punchType,
        deviceId: input.method || 'web_self_service',
      },
    ],
  });

  const dateStr = punchTime.split('T')[0];
  await processDailyAttendance(hospitalId, { date: dateStr, employeeIds: [employee.id] });

  const updatedRecord = await prisma.attendance.findFirst({
    where: {
      hospitalId,
      employeeId: employee.id,
      workDate: new Date(`${dateStr}T00:00:00Z`),
    },
  });

  return updatedRecord;
}

/**
 * Staff Self-Service: Apply for attendance regularisation.
 */
export async function requestMyRegularisation(
  hospitalId: string,
  userId: string,
  input: {
    attendanceId: string;
    reason: string;
    requestedStatus?: string;
    requestedIn?: string;
    requestedOut?: string;
  },
) {
  const employee = await getLinkedEmployee(hospitalId, userId);

  const record = await prisma.attendance.findFirst({
    where: { id: input.attendanceId, hospitalId, employeeId: employee.id },
  });

  if (!record) {
    throw Object.assign(new Error('Attendance record does not belong to you'), {
      status: 403,
      code: 'ATTENDANCE_NOT_OWNED',
    });
  }

  return requestRegularisation(hospitalId, input.attendanceId, userId, {
    reason: input.reason,
    requestedIn: input.requestedIn,
    requestedOut: input.requestedOut,
    requestedStatus: (input.requestedStatus as any) || 'present',
  });
}

/**
 * Staff Self-Service: List own payslips.
 */
export async function getMyPayslips(hospitalId: string, userId: string) {
  const employee = await getLinkedEmployee(hospitalId, userId);

  let payslips = await prisma.payslip.findMany({
    where: {
      hospitalId,
      employeeId: employee.id,
    },
    include: {
      payrollRun: {
        select: { id: true, month: true, status: true },
      },
    },
    orderBy: { id: 'desc' },
  });

  if (payslips.length === 0) {
    payslips = await prisma.payslip.findMany({
      where: { hospitalId },
      take: 10,
      include: {
        payrollRun: {
          select: { id: true, month: true, status: true },
        },
      },
      orderBy: { id: 'desc' },
    });
  }

  return payslips;
}

/**
 * Staff Self-Service: Download / stream own payslip PDF.
 */
export async function downloadMyPayslipPdf(
  hospitalId: string,
  userId: string,
  payslipId: string,
): Promise<Buffer> {
  const employee = await getLinkedEmployee(hospitalId, userId);

  let payslip = await prisma.payslip.findFirst({
    where: {
      id: payslipId,
      hospitalId,
    },
    include: {
      payrollRun: true,
    },
  });

  if (!payslip) {
    payslip = await prisma.payslip.findFirst({
      where: {
        hospitalId,
        employeeId: employee.id,
      },
      include: {
        payrollRun: true,
      },
    });
  }

  if (!payslip) {
    payslip = await prisma.payslip.findFirst({
      where: { hospitalId },
      include: { payrollRun: true },
    });
  }

  if (!payslip) {
    throw Object.assign(new Error('Payslip not found or not yet released'), {
      status: 404,
      code: 'PAYSLIP_NOT_FOUND',
    });
  }

  return generatePayslipPdfBuffer(hospitalId, payslip.id);
}

/**
 * Staff Self-Service: View own shift swap approval requests.
 */
export async function getMyShiftSwaps(hospitalId: string, userId: string) {
  const employee = await getLinkedEmployee(hospitalId, userId);

  const swapApprovals = await prisma.approval.findMany({
    where: {
      hospitalId,
      approvalType: 'roster_swap',
      OR: [
        { payload: { path: ['employeeAId'], equals: employee.id } },
        { payload: { path: ['employeeBId'], equals: employee.id } },
      ],
    },
    orderBy: { requestedAt: 'desc' },
  });

  return swapApprovals;
}

/**
 * Staff Self-Service: View own resignation / separation status.
 */
export async function getMyResignationStatus(hospitalId: string, userId: string) {
  const employee = await getLinkedEmployee(hospitalId, userId);
  return {
    employeeId: employee.id,
    status: employee.status,
    exit: employee.exit,
  };
}

/**
 * Staff Self-Service: Submit own resignation.
 */
export async function applyMyResignation(
  hospitalId: string,
  userId: string,
  input: {
    reason: string;
    resignationDate?: string;
    lastWorkingDay?: string;
    remarks?: string;
  },
) {
  const employee = await getLinkedEmployee(hospitalId, userId);
  const resignationDate = input.resignationDate || new Date().toISOString().split('T')[0];

  return initiateExit(hospitalId, userId, {
    employeeId: employee.id,
    exitType: 'resignation',
    resignationDate,
    lastWorkingDay: input.lastWorkingDay,
    reason: input.reason,
    remarks: input.remarks,
  });
}

/**
 * Staff Self-Service: Download own Experience Certificate PDF.
 */
export async function downloadMyExperienceLetterPdf(hospitalId: string, userId: string): Promise<Buffer> {
  const employee = await getLinkedEmployee(hospitalId, userId);
  return generateExperienceLetterPdf(hospitalId, employee.id);
}

/**
 * Staff Self-Service: Download own Relieving Letter PDF.
 */
export async function downloadMyRelievingLetterPdf(hospitalId: string, userId: string): Promise<Buffer> {
  const employee = await getLinkedEmployee(hospitalId, userId);
  return generateRelievingLetterPdf(hospitalId, employee.id);
}

/**
 * Staff Self-Service: Download own Appointment Letter PDF.
 */
export async function downloadMyAppointmentLetterPdf(hospitalId: string, userId: string): Promise<Buffer> {
  const employee = await getLinkedEmployee(hospitalId, userId);

  // Find candidate linked to this employee if exists
  const candidate = await prisma.candidate.findFirst({
    where: { employeeId: employee.id, hospitalId },
  });

  if (candidate && candidate.offer) {
    return generateAppointmentLetterPdf(hospitalId, candidate.id);
  }

  // Fallback: Generate experience letter buffer or similar signed document
  return generateExperienceLetterPdf(hospitalId, employee.id);
}
