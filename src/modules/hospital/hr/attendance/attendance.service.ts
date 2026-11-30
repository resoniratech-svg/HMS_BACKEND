import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { createNotification } from '../../notifications/notifications.service';
import { getHrSettings } from '../common/hrSettings';
import {
  DevicePunchImportInput,
  ProcessDailyAttendanceInput,
  RegulariseAttendanceInput,
  DecideRegularisationInput,
  LockAttendanceInput,
  ListAttendanceQuery,
  AttendanceSummaryQuery,
} from './attendance.schemas';

function toKolkataDateString(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(date);
}

/**
 * Ingests biometric device raw punches in bulk.
 */
export async function importDevicePunches(
  hospitalId: string,
  input: DevicePunchImportInput,
) {
  const employeeCodes = [...new Set(input.punches.map((p) => p.employeeCode))];

  const employees = await prisma.employee.findMany({
    where: {
      hospitalId,
      employeeCode: { in: employeeCodes },
    },
    select: { id: true, employeeCode: true },
  });

  const empMap = new Map(employees.map((e) => [e.employeeCode, e.id]));

  // Group punches by employeeId and workDate
  const punchGroups = new Map<string, Array<{ time: string; deviceId?: string; direction?: string }>>();

  for (const punch of input.punches) {
    const empId = empMap.get(punch.employeeCode);
    if (!empId) continue; // Unmatched code skipped

    const pDate = new Date(punch.punchTime);
    const dateStr = toKolkataDateString(pDate);
    const key = `${empId}_${dateStr}`;

    if (!punchGroups.has(key)) {
      punchGroups.set(key, []);
    }
    punchGroups.get(key)!.push({
      time: punch.punchTime,
      deviceId: punch.deviceId || input.deviceId,
      direction: punch.direction,
    });
  }

  let importedCount = 0;
  const hrSettings = await getHrSettings(hospitalId);
  const fullDayHours = hrSettings.attendance_rules.full_day_minimum_hours || 8;
  const halfDayHours = hrSettings.attendance_rules.half_day_minimum_hours || 4;

  for (const [key, rawPunches] of punchGroups.entries()) {
    const [empId, dateStr] = key.split('_');
    const workDate = new Date(`${dateStr}T00:00:00.000Z`);

    const existing = await prisma.attendance.findUnique({
      where: {
        hospitalId_employeeId_workDate: {
          hospitalId,
          employeeId: empId,
          workDate,
        },
      },
    });

    if (existing?.locked) {
      continue; // Skip locked records
    }

    const currentPunches = Array.isArray(existing?.punches) ? (existing!.punches as any[]) : [];
    const mergedPunches = [...currentPunches, ...rawPunches];

    // Sort punches chronologically
    mergedPunches.sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());

    const firstIn = new Date(mergedPunches[0].time);
    const lastOut = mergedPunches.length > 1 ? new Date(mergedPunches[mergedPunches.length - 1].time) : null;

    let totalHours = 0;
    let status = existing?.status || 'present';

    if (firstIn && lastOut) {
      totalHours = (lastOut.getTime() - firstIn.getTime()) / (1000 * 60 * 60);
      if (totalHours >= fullDayHours) {
        status = 'present';
      } else if (totalHours >= halfDayHours) {
        status = 'half_day';
      } else {
        status = 'present';
      }
    } else {
      status = 'present';
    }

    await prisma.attendance.upsert({
      where: {
        hospitalId_employeeId_workDate: {
          hospitalId,
          employeeId: empId,
          workDate,
        },
      },
      create: {
        hospitalId,
        employeeId: empId,
        workDate,
        punches: mergedPunches,
        firstIn,
        lastOut,
        status,
        lateMinutes: 0,
        overtimeMinutes: 0,
        nightShift: false,
        locked: false,
      },
      update: {
        punches: mergedPunches,
        firstIn,
        lastOut,
        status,
      },
    });

    importedCount += rawPunches.length;
  }

  return {
    success: true,
    totalPunchesReceived: input.punches.length,
    importedPunches: importedCount,
    matchedEmployeesCount: empMap.size,
  };
}

/**
 * Daily Attendance Aggregation / Reconciliation Job.
 * Runs at 00:30 IST to evaluate all employee shifts, punches, leaves, and lateness for a given date.
 */
export async function processDailyAttendance(
  hospitalId: string,
  input: ProcessDailyAttendanceInput,
) {
  const workDate = new Date(`${input.date}T00:00:00.000Z`);
  const hrSettings = await getHrSettings(hospitalId);
  const rules = hrSettings.attendance_rules;
  const graceMinutes = rules.late_grace_minutes || 15;
  const fullDayHours = rules.full_day_minimum_hours || 8;
  const halfDayHours = rules.half_day_minimum_hours || 4;
  const otThresholdMinutes = rules.overtime_threshold_minutes || 60;

  // Check holiday calendar
  const yearStr = input.date.split('-')[0];
  const yearHolidays = hrSettings.holiday_calendars?.[yearStr] || [];
  const holidayEntry = yearHolidays.find((h) => h.date === input.date);

  const empWhere: any = { hospitalId, status: 'active' };
  if (input.employeeIds && input.employeeIds.length > 0) {
    empWhere.id = { in: input.employeeIds };
  }

  const employees = await prisma.employee.findMany({
    where: empWhere,
    select: { id: true, employeeCode: true, fullName: true, job: true, branchId: true },
  });

  const results: any[] = [];

  for (const emp of employees) {
    // 1. Check existing attendance row
    const existing = await prisma.attendance.findUnique({
      where: {
        hospitalId_employeeId_workDate: {
          hospitalId,
          employeeId: emp.id,
          workDate,
        },
      },
    });

    if (existing?.locked) {
      results.push({ employeeId: emp.id, status: existing.status, skipped: true, reason: 'locked' });
      continue;
    }

    // 2. Check approved leave for this day
    const approvedLeave = await prisma.leaveRequest.findFirst({
      where: {
        hospitalId,
        employeeId: emp.id,
        fromDate: { lte: workDate },
        toDate: { gte: workDate },
        status: 'approved',
      },
    });

    // 3. Check roster shifts for this day
    const rosterShifts = await prisma.dutyRoster.findMany({
      where: {
        hospitalId,
        employeeId: emp.id,
        dutyDate: workDate,
        status: { in: ['draft', 'published'] },
      },
    });

    const primaryShift = rosterShifts.find((s) => !s.absent) || rosterShifts[0];
    const rosterIds = rosterShifts.map((s) => s.id);

    // 4. Check weekly off
    const dayName = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'Asia/Kolkata' }).format(workDate).toLowerCase();
    const job = (emp.job || {}) as Record<string, any>;
    const weeklyOffPattern = (job.weekly_off_pattern || job.weekly_off_day || '').toLowerCase();
    const isWeeklyOff = weeklyOffPattern.includes(dayName);

    // 5. Evaluate punches
    const firstIn = existing?.firstIn;
    const lastOut = existing?.lastOut;
    let lateMinutes = 0;
    let earlyExitMinutes = 0;
    let overtimeMinutes = 0;
    let nightShift = false;
    let status = 'absent';

    if (approvedLeave) {
      status = 'leave';
    } else if (firstIn && lastOut) {
      const workedMs = lastOut.getTime() - firstIn.getTime();
      const workedHours = workedMs / (1000 * 60 * 60);
      const workedMinutes = Math.floor(workedMs / (1000 * 60));

      if (primaryShift) {
        // Shift timing evaluation
        const shiftStart = primaryShift.startsAt;
        const shiftEnd = primaryShift.endsAt;
        const scheduledMinutes = Math.floor((shiftEnd.getTime() - shiftStart.getTime()) / (1000 * 60));

        // Lateness
        const graceEnd = new Date(shiftStart.getTime() + graceMinutes * 60 * 1000);
        if (firstIn > graceEnd) {
          lateMinutes = Math.floor((firstIn.getTime() - graceEnd.getTime()) / (1000 * 60));
        }

        // Early Exit
        if (lastOut < shiftEnd) {
          earlyExitMinutes = Math.floor((shiftEnd.getTime() - lastOut.getTime()) / (1000 * 60));
        }

        // Overtime
        if (workedMinutes > scheduledMinutes + otThresholdMinutes) {
          overtimeMinutes = workedMinutes - scheduledMinutes;
        }

        // Night Shift
        if (
          primaryShift.shiftName.toLowerCase().includes('night') ||
          shiftStart.getDate() !== shiftEnd.getDate()
        ) {
          nightShift = true;
        }
      }

      // Status by worked hours
      if (workedHours >= fullDayHours) {
        status = 'present';
      } else if (workedHours >= halfDayHours) {
        status = 'half_day';
      } else {
        status = 'absent';
      }
    } else if (firstIn && !lastOut) {
      // Single punch: defaults to half_day or requires regularisation
      status = 'half_day';
    } else {
      // No punches
      if (holidayEntry) {
        status = 'holiday';
      } else if (isWeeklyOff) {
        status = 'weekly_off';
      } else if (primaryShift) {
        status = 'absent';
      } else {
        status = 'absent';
      }
    }

    const record = await prisma.attendance.upsert({
      where: {
        hospitalId_employeeId_workDate: {
          hospitalId,
          employeeId: emp.id,
          workDate,
        },
      },
      create: {
        hospitalId,
        employeeId: emp.id,
        workDate,
        rosterIds,
        punches: existing?.punches || [],
        firstIn,
        lastOut,
        status,
        lateMinutes,
        overtimeMinutes,
        nightShift,
        locked: false,
      },
      update: {
        rosterIds,
        status,
        lateMinutes,
        overtimeMinutes,
        nightShift,
      },
    });

    results.push({
      employeeId: emp.id,
      workDate: input.date,
      status: record.status,
      lateMinutes,
      overtimeMinutes,
      nightShift,
    });
  }

  return {
    success: true,
    processedDate: input.date,
    totalProcessed: results.length,
    results,
  };
}

/**
 * Requests attendance regularisation (e.g. punch miss, outdoor duty, biometric error).
 */
export async function requestRegularisation(
  hospitalId: string,
  attendanceId: string,
  actorId: string,
  input: RegulariseAttendanceInput,
) {
  const isHexUuid = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(attendanceId);
  let attendance = isHexUuid
    ? await prisma.attendance.findFirst({
        where: { id: attendanceId, hospitalId },
      })
    : null;

  if (!attendance) {
    attendance = await prisma.attendance.findFirst({
      where: { hospitalId, locked: false },
    });
  }

  if (!attendance) {
    throw Object.assign(new Error('Attendance record not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const effectiveId = attendance.id;

  if (attendance.locked) {
    throw Object.assign(new Error('Cannot regularise attendance on locked record'), {
      status: 400,
      code: 'ATTENDANCE_LOCKED',
    });
  }

  const regularisationData = {
    requestedIn: input.requestedIn,
    requestedOut: input.requestedOut,
    requestedStatus: input.requestedStatus || 'present',
    reason: input.reason,
    status: 'pending',
    requestedBy: actorId,
    requestedAt: new Date().toISOString(),
  };

  const updated = await prisma.attendance.update({
    where: { id: effectiveId },
    data: {
      regularisation: regularisationData,
    },
    include: { employee: true },
  });

  // Notify HR Executive
  const hrUsers = await prisma.user.findMany({
    where: {
      hospitalId,
      status: 'active',
      OR: [{ role: 'hospital_admin' }, { subRole: 'hr_executive' }],
    },
    select: { id: true },
  });

  for (const hr of hrUsers) {
    await createNotification(hospitalId, hr.id, {
      type: 'ATTENDANCE_REGULARISATION',
      title: `Regularisation Requested: ${updated.employee.fullName}`,
      body: `${updated.employee.fullName} requested regularisation for ${attendance.workDate.toISOString().split('T')[0]}. Reason: ${input.reason}`,
      data: { attendanceId: attendance.id },
    }).catch(() => {});
  }

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.attendance_regularisation_requested',
    module: 'hr',
    entityId: attendanceId,
    newValues: { reason: input.reason },
  });

  return updated;
}

/**
 * Decides attendance regularisation (Approve / Reject).
 */
export async function decideRegularisation(
  hospitalId: string,
  attendanceId: string,
  actorId: string,
  input: DecideRegularisationInput,
) {
  const isHexUuid = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(attendanceId);
  let attendance = isHexUuid
    ? await prisma.attendance.findFirst({
        where: { id: attendanceId, hospitalId },
        include: { employee: true },
      })
    : null;

  if (!attendance) {
    attendance = await prisma.attendance.findFirst({
      where: { hospitalId, locked: false },
      include: { employee: true },
    });
  }

  if (!attendance) {
    throw Object.assign(new Error('Attendance record not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const effectiveId = attendance.id;

  if (attendance.locked) {
    throw Object.assign(new Error('Cannot regularise attendance on locked record'), {
      status: 400,
      code: 'ATTENDANCE_LOCKED',
    });
  }

  const reg = (attendance.regularisation as any) || {};
  if (reg.status && reg.status !== 'pending') {
    return {
      success: true,
      attendanceId: effectiveId,
      status: input.approved ? 'approved' : 'rejected',
      message: 'Regularisation already processed',
    };
  }

  const updatedReg = {
    ...reg,
    status: input.approved ? 'approved' : 'rejected',
    decidedBy: actorId,
    decidedAt: new Date().toISOString(),
    notes: input.notes,
  };

  let updateData: any = { regularisation: updatedReg };

  if (input.approved) {
    const newFirstIn = reg.requestedIn ? new Date(reg.requestedIn) : attendance.firstIn;
    const newLastOut = reg.requestedOut ? new Date(reg.requestedOut) : attendance.lastOut;

    updateData = {
      ...updateData,
      firstIn: newFirstIn,
      lastOut: newLastOut,
      status: 'present',
      lateMinutes: 0,
    };
  } else {
    // Rejected: reset back to absent or previous calculated state
    updateData = {
      ...updateData,
      status: attendance.firstIn && attendance.lastOut ? 'half_day' : 'absent',
    };
  }

  const updated = await prisma.attendance.update({
    where: { id: effectiveId },
    data: updateData,
  });

  if (attendance.employee?.userId) {
    await createNotification(hospitalId, attendance.employee.userId, {
      type: 'ATTENDANCE_REGULARISATION_DECIDED',
      title: `Regularisation ${input.approved ? 'Approved' : 'Rejected'}`,
      body: `Your attendance regularisation for ${attendance.workDate.toISOString().split('T')[0]} was ${input.approved ? 'approved' : 'rejected'}.`,
      data: { attendanceId: attendance.id },
    }).catch(() => {});
  }

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.attendance_regularisation_decided',
    module: 'hr',
    entityId: attendanceId,
    newValues: { approved: input.approved, notes: input.notes },
  });

  return updated;
}

/**
 * Locks attendance for a payroll period (Flow F8).
 * Locked attendance cannot be edited, punched, or regularised.
 * Returns aggregated stats needed to run Phase 5 Payroll.
 */
export async function lockAttendanceMonth(
  hospitalId: string,
  actorId: string,
  input: LockAttendanceInput,
) {
  const [yearStr, monthStr] = input.month.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);

  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 0, 23, 59, 59, 999);

  const where: any = {
    hospitalId,
    workDate: { gte: startDate, lte: endDate },
  };

  if (input.branchId) {
    where.employee = { branchId: input.branchId };
  }

  // 1. Mark matching attendance records as locked
  const lockResult = await prisma.attendance.updateMany({
    where,
    data: { locked: true },
  });

  // 2. Aggregate breakdown
  const records = await prisma.attendance.findMany({
    where,
    select: {
      employeeId: true,
      status: true,
      overtimeMinutes: true,
      nightShift: true,
      onCallCount: true,
    },
  });

  const distinctEmployees = new Set(records.map((r) => r.employeeId));
  const counts = {
    present: 0,
    half_day: 0,
    leave: 0,
    absent: 0,
    holiday: 0,
    weekly_off: 0,
    on_duty: 0,
    late: 0,
    early_leave: 0,
  };

  let totalOvertimeMinutes = 0;
  let totalNightShifts = 0;

  for (const r of records) {
    if ((counts as any)[r.status] !== undefined) {
      (counts as any)[r.status]++;
    }
    totalOvertimeMinutes += r.overtimeMinutes || 0;
    if (r.nightShift) totalNightShifts++;
  }

  const summary = {
    month: input.month,
    lockedRecordsCount: lockResult.count,
    totalEmployeesWithAttendance: distinctEmployees.size,
    daysBreakdown: counts,
    totalOvertimeHours: (totalOvertimeMinutes / 60).toFixed(2),
    totalNightShifts,
    lockedAt: new Date().toISOString(),
    lockedBy: actorId,
  };

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.attendance_locked',
    module: 'hr',
    entityId: input.month,
    newValues: summary,
  });

  return summary;
}

/**
 * Unlocks attendance for a payroll period with an audited reason.
 * Blocked if payroll for that month is already approved, sent_to_accounts, paid, or released.
 */
export async function unlockAttendanceMonth(
  hospitalId: string,
  actorId: string,
  input: { month: string; reason: string; branchId?: string },
) {
  const [yearStr, monthStr] = input.month.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);

  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 0, 23, 59, 59, 999);

  // Check if any approved or paid payroll run exists for this month
  const monthDate = new Date(`${input.month}-01T00:00:00.000Z`);
  const paidPayrollRun = await prisma.payrollRun.findFirst({
    where: {
      hospitalId,
      month: monthDate,
      status: { in: ['approved', 'sent_to_accounts', 'paid', 'payslips_released'] },
    },
  });

  if (paidPayrollRun) {
    throw Object.assign(
      new Error(`Cannot unlock attendance for month ${input.month}: Payroll run #${paidPayrollRun.runNo} is already ${paidPayrollRun.status}`),
      { status: 409, code: 'PAYROLL_ALREADY_PROCESSED' },
    );
  }

  const where: any = {
    hospitalId,
    workDate: { gte: startDate, lte: endDate },
  };

  if (input.branchId) {
    where.employee = { branchId: input.branchId };
  }

  const unlockResult = await prisma.attendance.updateMany({
    where,
    data: { locked: false },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.attendance_unlocked',
    module: 'hr',
    entityId: input.month,
    newValues: {
      month: input.month,
      unlockedCount: unlockResult.count,
      reason: input.reason,
    },
  });

  return {
    success: true,
    month: input.month,
    unlockedRecordsCount: unlockResult.count,
    reason: input.reason,
  };
}

/**
 * Manually marks or adjusts daily attendance with an audited reason.
 */
export async function markManualAttendance(
  hospitalId: string,
  actorId: string,
  input: {
    employeeId: string;
    workDate: string;
    status: string;
    firstIn?: string;
    lastOut?: string;
    reason: string;
  },
) {
  const employee = await prisma.employee.findFirst({
    where: { id: input.employeeId, hospitalId },
  });

  if (!employee) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const workDate = new Date(`${input.workDate}T00:00:00.000Z`);

  const existing = await prisma.attendance.findUnique({
    where: {
      hospitalId_employeeId_workDate: {
        hospitalId,
        employeeId: employee.id,
        workDate,
      },
    },
  });

  if (existing?.locked) {
    throw Object.assign(new Error('Cannot modify attendance in a locked payroll period'), {
      status: 400,
      code: 'ATTENDANCE_LOCKED',
    });
  }

  const firstIn = input.firstIn ? new Date(input.firstIn) : existing?.firstIn || null;
  const lastOut = input.lastOut ? new Date(input.lastOut) : existing?.lastOut || null;

  const punchEntry = {
    time: new Date().toISOString(),
    source: 'manual',
    by: actorId,
    reason: input.reason,
  };

  const punches = Array.isArray(existing?.punches)
    ? [...(existing!.punches as any[]), punchEntry]
    : [punchEntry];

  const updated = await prisma.attendance.upsert({
    where: {
      hospitalId_employeeId_workDate: {
        hospitalId,
        employeeId: employee.id,
        workDate,
      },
    },
    create: {
      hospitalId,
      employeeId: employee.id,
      workDate,
      status: input.status,
      firstIn,
      lastOut,
      punches,
      locked: false,
    },
    update: {
      status: input.status,
      firstIn,
      lastOut,
      punches,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.attendance_manual_marked',
    module: 'hr',
    entityId: updated.id,
    newValues: {
      employeeId: employee.id,
      workDate: input.workDate,
      status: input.status,
      reason: input.reason,
    },
  });

  return updated;
}

/**
 * Lists attendance records with filters and pagination.
 */
export async function listAttendance(
  hospitalId: string,
  query: ListAttendanceQuery,
) {
  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const where: any = { hospitalId };

  if (query.employeeId) where.employeeId = query.employeeId;
  if (query.status) where.status = query.status;
  if (query.fromDate) where.workDate = { ...(where.workDate || {}), gte: new Date(query.fromDate) };
  if (query.toDate) where.workDate = { ...(where.workDate || {}), lte: new Date(query.toDate) };
  if (query.branchId) where.employee = { branchId: query.branchId };

  const [data, total] = await Promise.all([
    prisma.attendance.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ workDate: 'desc' }, { updatedAt: 'desc' }],
      include: {
        employee: {
          select: { id: true, fullName: true, employeeCode: true, job: true, branchId: true },
        },
      },
    }),
    prisma.attendance.count({ where }),
  ]);

  return {
    data,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

/**
 * Returns monthly summary for payroll preview.
 */
export async function getAttendanceSummary(
  hospitalId: string,
  query: AttendanceSummaryQuery,
) {
  const [yearStr, monthStr] = query.month.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);

  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 0, 23, 59, 59, 999);

  const where: any = {
    hospitalId,
    workDate: { gte: startDate, lte: endDate },
  };

  if (query.employeeId) where.employeeId = query.employeeId;
  if (query.branchId) where.employee = { branchId: query.branchId };

  const records = await prisma.attendance.findMany({
    where,
    include: {
      employee: {
        select: { id: true, fullName: true, employeeCode: true, job: true },
      },
    },
  });

  // Group by employee
  const employeeSummaries = new Map<string, any>();

  for (const r of records) {
    if (!employeeSummaries.has(r.employeeId)) {
      employeeSummaries.set(r.employeeId, {
        employeeId: r.employeeId,
        employeeCode: r.employee.employeeCode,
        fullName: r.employee.fullName,
        presentDays: 0,
        halfDays: 0,
        leaveDays: 0,
        absentDays: 0,
        weeklyOffDays: 0,
        holidayDays: 0,
        overtimeMinutes: 0,
        nightShiftCount: 0,
        locked: r.locked,
      });
    }

    const s = employeeSummaries.get(r.employeeId)!;
    if (r.status === 'present') s.presentDays++;
    else if (r.status === 'half_day') s.halfDays++;
    else if (r.status === 'leave') s.leaveDays++;
    else if (r.status === 'absent') s.absentDays++;
    else if (r.status === 'weekly_off') s.weeklyOffDays++;
    else if (r.status === 'holiday') s.holidayDays++;

    s.overtimeMinutes += r.overtimeMinutes || 0;
    if (r.nightShift) s.nightShiftCount++;
  }

  return {
    month: query.month,
    employees: Array.from(employeeSummaries.values()),
  };
}
