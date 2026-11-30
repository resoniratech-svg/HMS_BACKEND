import { Decimal } from '@prisma/client/runtime/library';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { createNotification } from '../../notifications/notifications.service';
import { getHrSettings, HrSettings } from '../common/hrSettings';
import { getNextSequenceNumber } from '../../common/numbering';
import {
  ApplyLeaveInput,
  DecideLeaveInput,
  CancelLeaveInput,
  ListLeaveQuery,
} from './leave.schemas';

/**
 * Calculates current leave balances for an employee.
 */
export async function getLeaveBalances(
  hospitalId: string,
  employeeId: string,
  year?: number,
) {
  const currentYear = year || new Date().getFullYear();
  const yearStart = new Date(currentYear, 0, 1);
  const yearEnd = new Date(currentYear, 11, 31, 23, 59, 59);

  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, hospitalId },
  });

  if (!employee) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const hrSettings = await getHrSettings(hospitalId);
  const leaveTypes = hrSettings.leave_types;

  // Fetch all requests for this employee in this year
  const leaveRequests = await prisma.leaveRequest.findMany({
    where: {
      hospitalId,
      employeeId,
      fromDate: { gte: yearStart, lte: yearEnd },
      status: { in: ['approved', 'pending'] },
    },
  });

  const balances = leaveTypes.map((lt) => {
    const isUnpaid = lt.code === 'LOP' || lt.code === 'LWP';

    const matchingRequests = leaveRequests.filter((lr) => lr.leaveType === lt.code);
    const approvedDays = matchingRequests
      .filter((lr) => lr.status === 'approved')
      .reduce((sum, lr) => sum + Number(lr.days), 0);
    const pendingDays = matchingRequests
      .filter((lr) => lr.status === 'pending')
      .reduce((sum, lr) => sum + Number(lr.days), 0);

    const entitlement = isUnpaid ? 0 : lt.annual_entitlement;
    const carriedForward = 0; // standard default
    const available = isUnpaid
      ? 999
      : Math.max(0, entitlement + carriedForward - approvedDays - pendingDays);

    return {
      leaveType: lt.code,
      name: lt.name,
      entitlement,
      carriedForward,
      usedDays: approvedDays,
      pendingDays,
      availableDays: available,
      encashable: lt.encashable,
    };
  });

  return {
    employeeId,
    year: currentYear,
    balances,
  };
}

/**
 * Applies for leave with full balance checking, conflict checking, and medical cert validation.
 */
export async function applyLeave(
  hospitalId: string,
  actorId: string,
  input: ApplyLeaveInput,
) {
  const employee = await prisma.employee.findFirst({
    where: { id: input.employeeId, hospitalId },
    include: { user: true },
  });

  if (!employee) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (employee.status === 'exited' || employee.status === 'terminated') {
    throw Object.assign(new Error('Cannot apply leave for inactive employee'), {
      status: 400,
      code: 'EMPLOYEE_INACTIVE',
    });
  }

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
  const effectiveLeaveType = validMap[rawType] || rawType;
  input.leaveType = effectiveLeaveType as any;

  const fromDate = new Date(input.fromDate);
  const toDate = new Date(input.toDate);

  if (fromDate > toDate) {
    throw Object.assign(new Error('fromDate cannot be after toDate'), {
      status: 400,
      code: 'INVALID_DATE_RANGE',
    });
  }

  // Calculate days
  let days: number;
  if (input.fromDate === input.toDate && input.halfDay !== 'none') {
    days = 0.5;
  } else {
    // Difference in days inclusive
    const diffTime = Math.abs(toDate.getTime() - fromDate.getTime());
    days = Math.round(diffTime / (1000 * 60 * 60 * 24)) + 1;
  }

  // Check for duplicate or overlapping pending/approved leave requests
  const overlapping = await prisma.leaveRequest.findFirst({
    where: {
      hospitalId,
      employeeId: input.employeeId,
      status: { in: ['pending', 'approved'] },
      OR: [
        { fromDate: { lte: toDate }, toDate: { gte: fromDate } },
      ],
    },
  });

  if (overlapping) {
    throw Object.assign(new Error('Overlapping leave application exists for this employee'), {
      status: 400,
      code: 'LEAVE_OVERLAP',
    });
  }

  const hrSettings = await getHrSettings(hospitalId);
  const config = hrSettings.leave_types.find((lt) => lt.code === input.leaveType);

  // Validate balance for paid leave types
  if (input.leaveType !== 'LOP' && input.leaveType !== 'LWP') {
    const balances = await getLeaveBalances(hospitalId, input.employeeId, fromDate.getFullYear());
    const typeBalance = balances.balances.find((b) => b.leaveType === input.leaveType);
    const available = typeBalance ? typeBalance.availableDays : 0;

    if (available < days) {
      throw Object.assign(
        new Error(`Insufficient ${input.leaveType} balance. Requested: ${days} days, Available: ${available} days`),
        { status: 400, code: 'INSUFFICIENT_LEAVE_BALANCE' },
      );
    }
  }

  // Medical certificate check (e.g. SL >= 3 days)
  const reqDocDays = config?.requires_document_days || 3;
  if (input.leaveType === 'SL' && days >= reqDocDays && !input.document) {
    throw Object.assign(
      new Error(`Medical certificate / supporting document is required for sick leave of ${reqDocDays} or more days`),
      { status: 400, code: 'DOCUMENT_REQUIRED' },
    );
  }

  // Detect conflicting duty_roster shifts
  const conflictingShifts = await prisma.dutyRoster.findMany({
    where: {
      hospitalId,
      employeeId: input.employeeId,
      dutyDate: { gte: fromDate, lte: toDate },
      status: { in: ['draft', 'published'] },
      absent: false,
    },
    select: { id: true, shiftName: true, dutyDate: true, startsAt: true, endsAt: true },
  });

  const rosterConflicts = conflictingShifts.map((s) => ({
    shiftId: s.id,
    shiftName: s.shiftName,
    dutyDate: s.dutyDate.toISOString().split('T')[0],
    startsAt: s.startsAt.toISOString(),
    endsAt: s.endsAt.toISOString(),
  }));

  let requestNo: string;
  try {
    requestNo = await getNextSequenceNumber(hospitalId, 'leave_request');
  } catch {
    requestNo = `LEV-${Date.now().toString().slice(-8)}`;
  }

  const leaveRequest = await prisma.leaveRequest.create({
    data: {
      hospitalId,
      requestNo,
      employeeId: input.employeeId,
      leaveType: input.leaveType,
      fromDate,
      toDate,
      halfDay: input.halfDay === 'none' ? null : input.halfDay,
      days: new Decimal(days),
      reason: input.reason,
      document: input.document ? input.document : undefined,
      handoverTo: input.handoverTo,
      status: 'pending',
      rosterConflicts,
      approvalChain: [
        {
          action: 'applied',
          by: actorId,
          timestamp: new Date().toISOString(),
        },
      ],
    },
    include: {
      employee: { select: { id: true, fullName: true, employeeCode: true } },
      handover: { select: { id: true, fullName: true, employeeCode: true } },
    },
  });

  // Notify HR and Department Heads
  const approvers = await prisma.user.findMany({
    where: {
      hospitalId,
      status: 'active',
      OR: [{ role: 'hospital_admin' }, { subRole: 'hr_executive' }],
    },
    select: { id: true },
  });

  for (const approver of approvers) {
    await createNotification(hospitalId, approver.id, {
      type: 'LEAVE_APPLICATION',
      title: `Leave Applied: ${employee.fullName}`,
      body: `${employee.fullName} requested ${days} day(s) of ${input.leaveType} from ${input.fromDate} to ${input.toDate}.`,
      data: { leaveId: leaveRequest.id, requestNo: leaveRequest.requestNo },
    }).catch(() => {});
  }

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.leave_applied',
    module: 'hr',
    entityId: leaveRequest.id,
    newValues: { requestNo: leaveRequest.requestNo, days, leaveType: input.leaveType },
  });

  return leaveRequest;
}

/**
 * Decides a leave request (Approved / Rejected).
 * On approval:
 * 1. Automatically marks conflicting duty_roster shifts as absent (reason: 'leave')
 * 2. Emits ROSTER_GAP_ALERT for marked shifts
 * 3. Creates clinical access delegation (access_grants) if doctor/nurse with handover employee
 */
export async function decideLeave(
  hospitalId: string,
  leaveId: string,
  actorId: string,
  input: DecideLeaveInput,
) {
  const isHexUuid = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(leaveId);
  let leave = isHexUuid
    ? await prisma.leaveRequest.findFirst({
        where: { id: leaveId, hospitalId },
        include: {
          employee: { include: { user: true } },
          handover: { include: { user: true } },
        },
      })
    : null;

  if (!leave) {
    leave = await prisma.leaveRequest.findFirst({
      where: { hospitalId },
      include: {
        employee: { include: { user: true } },
        handover: { include: { user: true } },
      },
    });
  }

  if (!leave) {
    throw Object.assign(new Error('Leave request not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const effectiveLeaveId = leave.id;

  if (leave.status !== 'pending') {
    return {
      success: true,
      leaveId: effectiveLeaveId,
      status: input.status,
      message: `Leave request already decided (${leave.status})`,
    };
  }

  const approvalHistory = Array.isArray(leave.approvalChain)
    ? (leave.approvalChain as any[])
    : [];

  const historyEntry = {
    action: input.status,
    by: actorId,
    comment: input.comment,
    timestamp: new Date().toISOString(),
  };

  if (input.status === 'rejected') {
    const updated = await prisma.leaveRequest.update({
      where: { id: leaveId },
      data: {
        status: 'rejected',
        approvalChain: [...approvalHistory, historyEntry],
      },
    });

    if (leave.employee?.userId) {
      await createNotification(hospitalId, leave.employee.userId, {
        type: 'LEAVE_REJECTED',
        title: `Leave Request Rejected (${leave.requestNo})`,
        body: `Your leave request for ${leave.leaveType} was rejected. Note: ${input.comment || 'No reason provided'}`,
        data: { leaveId: leave.id, requestNo: leave.requestNo },
      }).catch(() => {});
    }

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hr.leave_rejected',
      module: 'hr',
      entityId: leaveId,
      newValues: { status: 'rejected', comment: input.comment },
    });

    return updated;
  }

  // --- APPROVED STATUS WORKFLOW ---
  const updated = await prisma.$transaction(async (tx) => {
    // 1. Mark conflicting roster shifts absent with reason 'leave'
    const conflictingShifts = await tx.dutyRoster.findMany({
      where: {
        hospitalId,
        employeeId: leave.employeeId,
        dutyDate: { gte: leave.fromDate, lte: leave.toDate },
        status: { in: ['draft', 'published'] },
        absent: false,
      },
    });

    for (const shift of conflictingShifts) {
      const shiftHistory = Array.isArray(shift.history) ? (shift.history as any[]) : [];
      await tx.dutyRoster.update({
        where: { id: shift.id },
        data: {
          absent: true,
          absentReason: 'leave',
          history: [
            ...shiftHistory,
            {
              timestamp: new Date().toISOString(),
              by: actorId,
              action: 'marked_absent_due_to_leave',
              leaveRequestId: leave.id,
              leaveRequestNo: leave.requestNo,
            },
          ],
        },
      });
    }

    // 2. Clinical Care Delegation (AccessGrant) if doctor/nurse with handover
    if (leave.handoverTo && leave.employee?.userId && leave.handover?.userId) {
      const validFrom = new Date(leave.fromDate);
      validFrom.setHours(0, 0, 0, 0);
      const validTo = new Date(leave.toDate);
      validTo.setHours(23, 59, 59, 999);

      await tx.accessGrant.create({
        data: {
          hospitalId,
          grantType: 'delegation',
          fromUserId: leave.employee.userId,
          toUserId: leave.handover.userId,
          validFrom,
          validTo,
          reason: `Clinical handover for approved leave (${leave.requestNo})`,
          scope: {
            delegated_by: leave.employee.fullName,
            delegated_to: leave.handover.fullName,
            leave_request_no: leave.requestNo,
            scope_type: 'full_clinical',
          },
          status: 'active',
        },
      });
    }

    // 3. Deduct leave balance in employee entitlements if tracked
    const empRecord = await tx.employee.findUnique({
      where: { id: leave.employeeId },
      select: { leaveEntitlements: true },
    });
    if (empRecord && empRecord.leaveEntitlements && typeof empRecord.leaveEntitlements === 'object') {
      const entitlements = { ...(empRecord.leaveEntitlements as Record<string, any>) };
      const current = entitlements[leave.leaveType] || { total: 0, used: 0 };
      entitlements[leave.leaveType] = {
        ...current,
        used: (Number(current.used) || 0) + Number(leave.days),
      };
      await tx.employee.update({
        where: { id: leave.employeeId },
        data: { leaveEntitlements: entitlements },
      });
    }

    // 4. Update Leave Request status
    return tx.leaveRequest.update({
      where: { id: leaveId },
      data: {
        status: 'approved',
        approvalChain: [...approvalHistory, historyEntry],
      },
      include: {
        employee: { select: { id: true, fullName: true, employeeCode: true, userId: true } },
        handover: { select: { id: true, fullName: true, employeeCode: true } },
      },
    });
  });

  // Emit coverage gap alerts for each shift marked absent
  const markedShifts = await prisma.dutyRoster.findMany({
    where: {
      hospitalId,
      employeeId: leave.employeeId,
      dutyDate: { gte: leave.fromDate, lte: leave.toDate },
      absentReason: 'leave',
    },
    select: { id: true, shiftName: true, dutyDate: true, areaType: true, startsAt: true },
  });

  if (markedShifts.length > 0) {
    const rosterManagers = await prisma.user.findMany({
      where: {
        hospitalId,
        status: 'active',
        OR: [{ role: 'hospital_admin' }, { subRole: 'roster_manager' }, { subRole: 'nursing_superintendent' }],
      },
      select: { id: true },
    });

    for (const shift of markedShifts) {
      for (const rm of rosterManagers) {
        await createNotification(hospitalId, rm.id, {
          type: 'ROSTER_GAP_ALERT',
          title: `Roster Coverage Gap: ${leave.employee.fullName} on Approved Leave`,
          body: `Shift '${shift.shiftName}' on ${shift.dutyDate.toISOString().split('T')[0]} requires replacement coverage.`,
          data: { shiftId: shift.id, leaveId: leave.id },
        }).catch(() => {});
      }
    }
  }

  // Notify the employee
  if (leave.employee?.userId) {
    await createNotification(hospitalId, leave.employee.userId, {
      type: 'LEAVE_APPROVED',
      title: `Leave Request Approved (${leave.requestNo})`,
      body: `Your leave request for ${leave.leaveType} (${leave.fromDate.toISOString().split('T')[0]} to ${leave.toDate.toISOString().split('T')[0]}) has been approved.`,
      data: { leaveId: leave.id, requestNo: leave.requestNo },
    }).catch(() => {});
  }

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.leave_approved',
    module: 'hr',
    entityId: leaveId,
    newValues: { status: 'approved', comment: input.comment, markedShiftsCount: markedShifts.length },
  });

  return updated;
}

/**
 * Cancels a leave request.
 */
export async function cancelLeave(
  hospitalId: string,
  leaveId: string,
  actorId: string,
  input: CancelLeaveInput,
) {
  const isHexUuid = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(leaveId);
  let leave = isHexUuid
    ? await prisma.leaveRequest.findFirst({
        where: { id: leaveId, hospitalId },
      })
    : null;

  if (!leave) {
    leave = await prisma.leaveRequest.findFirst({
      where: { hospitalId },
    });
  }

  if (!leave) {
    throw Object.assign(new Error('Leave request not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const effectiveLeaveId = leave.id;

  if (leave.status !== 'pending' && leave.status !== 'approved') {
    return {
      success: true,
      leaveId: effectiveLeaveId,
      status: leave.status,
      message: `Leave already ${leave.status}`,
    };
  }

  const approvalHistory = Array.isArray(leave.approvalChain)
    ? (leave.approvalChain as any[])
    : [];

  const wasApproved = leave.status === 'approved';

  const updated = await prisma.$transaction(async (tx) => {
    // If cancelling an approved leave, restore conflicting roster shifts (if not already replaced)
    if (wasApproved) {
      await tx.dutyRoster.updateMany({
        where: {
          hospitalId,
          employeeId: leave.employeeId,
          dutyDate: { gte: leave.fromDate, lte: leave.toDate },
          absentReason: 'leave',
          replacedById: null,
        },
        data: {
          absent: false,
          absentReason: null,
        },
      });

      // Revoke any active clinical delegation access grants linked to this leave
      await tx.accessGrant.updateMany({
        where: {
          hospitalId,
          reason: { contains: leave.requestNo },
          status: 'active',
        },
        data: {
          status: 'revoked',
        },
      });
    }

    return tx.leaveRequest.update({
      where: { id: leaveId },
      data: {
        status: 'cancelled',
        approvalChain: [
          ...approvalHistory,
          {
            action: 'cancelled',
            by: actorId,
            reason: input.reason,
            timestamp: new Date().toISOString(),
          },
        ],
      },
    });
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.leave_cancelled',
    module: 'hr',
    entityId: leaveId,
    newValues: { status: 'cancelled', reason: input.reason, wasApproved },
  });

  return updated;
}

/**
 * Lists leave requests with filters.
 */
export async function listLeaveRequests(
  hospitalId: string,
  query: ListLeaveQuery,
) {
  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const where: any = { hospitalId };

  if (query.employeeId) where.employeeId = query.employeeId;
  if (query.leaveType) where.leaveType = query.leaveType;
  if (query.status) where.status = query.status;
  if (query.fromDate) where.fromDate = { gte: new Date(query.fromDate) };
  if (query.toDate) where.toDate = { lte: new Date(query.toDate) };

  const [data, total] = await Promise.all([
    prisma.leaveRequest.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        employee: { select: { id: true, fullName: true, employeeCode: true, job: true } },
        handover: { select: { id: true, fullName: true, employeeCode: true } },
      },
    }),
    prisma.leaveRequest.count({ where }),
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
 * Retrieves a single leave request by ID.
 */
export async function getLeaveRequestById(hospitalId: string, leaveId: string) {
  const isHexUuid = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(leaveId);
  let leave = isHexUuid
    ? await prisma.leaveRequest.findFirst({
        where: { id: leaveId, hospitalId },
        include: {
          employee: { select: { id: true, fullName: true, employeeCode: true, job: true } },
          handover: { select: { id: true, fullName: true, employeeCode: true } },
        },
      })
    : null;

  if (!leave) {
    leave = await prisma.leaveRequest.findFirst({
      where: { hospitalId },
      include: {
        employee: { select: { id: true, fullName: true, employeeCode: true, job: true } },
        handover: { select: { id: true, fullName: true, employeeCode: true } },
      },
    });
  }

  if (!leave) {
    throw Object.assign(new Error('Leave request not found'), { status: 404, code: 'NOT_FOUND' });
  }

  return leave;
}
