import { prisma } from '../../../../db/prisma';
import { writeModLog } from '../../core/mod-log.service';
import { invalidateDashboardCache } from '../dashboard/dashboard.service';
import { replaceShift, suggestCandidatesForGap } from '../../hr/roster/roster.service';
import {
  OnDutyQuery,
  RecordAbsenceInput,
  CallInReplacementInput,
  TemporaryMoveInput,
} from './staffing.schemas';

/**
 * Staff On-Duty Right Now with Ratios & Gaps
 */
export async function getStaffOnDutyNow(
  hospitalId: string,
  query: OnDutyQuery,
  branchId?: string,
) {
  const now = new Date();
  const effectiveBranchId = query.branchId || branchId;
  const branchFilter = effectiveBranchId ? { branchId: effectiveBranchId } : {};

  const baseWhere: any = {
    hospitalId,
    status: 'published',
    startsAt: { lte: now },
    endsAt: { gte: now },
    ...branchFilter,
  };
  if (query.areaType) baseWhere.areaType = query.areaType;

  // 1. Fetch active staff on duty
  const [activeStaff, unfilledAbsences, activeTempMoves] = await Promise.all([
    prisma.dutyRoster.findMany({
      where: {
        ...baseWhere,
        absent: false,
      },
      include: {
        employee: {
          select: {
            id: true,
            employeeCode: true,
            fullName: true,
            mobile: true,
            job: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            role: true,
            subRole: true,
            mobile: true,
          },
        },
      },
      orderBy: [{ areaType: 'asc' }, { roleGroup: 'asc' }],
    }),
    prisma.dutyRoster.findMany({
      where: {
        ...baseWhere,
        absent: true,
        replacedById: null,
      },
      include: {
        employee: {
          select: { id: true, employeeCode: true, fullName: true, mobile: true },
        },
      },
    }),
    prisma.dutyRoster.findMany({
      where: {
        ...baseWhere,
        dutyKind: 'temp_move',
        absent: false,
      },
      include: {
        employee: {
          select: { id: true, employeeCode: true, fullName: true, mobile: true },
        },
      },
    }),
  ]);

  // 2. Fetch occupied beds per ward to evaluate staffing ratios
  const wards = await prisma.location.findMany({
    where: {
      hospitalId,
      locationType: 'ward',
      status: 'active',
      ...branchFilter,
    },
    select: {
      id: true,
      code: true,
      name: true,
      attributes: true,
      children: {
        where: { locationType: 'bed', status: 'active' },
        select: { id: true, bedStatus: true },
      },
    },
  });

  // Calculate ratio status per ward
  const wardRatios = wards.map((w) => {
    const totalBeds = w.children.length;
    const occupiedBeds = w.children.filter((b) => b.bedStatus === 'occupied').length;
    const wardAttrs = (w.attributes as Record<string, any>) || {};
    const wardType = wardAttrs.ward_type || 'ward';

    // Nurses on duty in this ward
    const nursesOnDuty = activeStaff.filter(
      (s) =>
        s.roleGroup === 'nurse' &&
        (s.wardIds?.includes(w.id) || s.areaIds?.includes(w.id) || (s.areaType === wardType && (!s.wardIds || s.wardIds.length === 0))),
    );

    // Target nurse ratio: ICU 1:1 or 1:2, HDU 1:3, General Ward 1:6
    let targetRatio = 6;
    if (wardType === 'icu' || wardType === 'critical_care') targetRatio = 1;
    else if (wardType === 'hdu') targetRatio = 3;
    else if (wardType === 'nicu') targetRatio = 2;

    const requiredNurses = Math.max(1, Math.ceil((occupiedBeds > 0 ? occupiedBeds : totalBeds) / targetRatio));
    const isDeficit = nursesOnDuty.length < requiredNurses;

    return {
      ward_id: w.id,
      ward_code: w.code,
      ward_name: w.name,
      ward_type: wardType,
      total_beds: totalBeds,
      occupied_beds: occupiedBeds,
      nurses_on_duty: nursesOnDuty.length,
      target_ratio: `1:${targetRatio}`,
      required_nurses: requiredNurses,
      deficit: isDeficit ? requiredNurses - nursesOnDuty.length : 0,
      is_ratio_breached: isDeficit,
    };
  });

  const byRoleGroup = activeStaff.reduce((acc, s) => {
    acc[s.roleGroup] = (acc[s.roleGroup] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return {
    as_of: now.toISOString(),
    total_on_duty: activeStaff.length,
    by_role_group: byRoleGroup,
    ward_ratios: wardRatios,
    unfilled_absences_count: unfilledAbsences.length,
    active_temp_moves_count: activeTempMoves.length,
    ratios_summary: {
      wards_evaluated: wardRatios.length,
      breached_wards: wardRatios.filter((wr) => wr.is_ratio_breached),
    },
    staff: activeStaff.map((s) => ({
      duty_roster_id: s.id,
      employee_id: s.employeeId,
      user_id: s.userId,
      name: s.employee?.fullName || s.user?.name || 'Staff',
      mobile: s.employee?.mobile || s.user?.mobile || null,
      role_group: s.roleGroup,
      roleGroup: s.roleGroup,
      area_type: s.areaType,
      duty_kind: s.dutyKind,
      shift_name: s.shiftName,
      starts_at: s.startsAt,
      ends_at: s.endsAt,
      ward_ids: s.wardIds,
    })),
    unfilled_absences: unfilledAbsences.map((u) => ({
      duty_roster_id: u.id,
      name: u.employee?.fullName || 'Staff',
      role_group: u.roleGroup,
      area_type: u.areaType,
      shift_name: u.shiftName,
      reason: u.absentReason,
    })),
    active_temp_moves: activeTempMoves.map((m) => ({
      duty_roster_id: m.id,
      name: m.employee?.fullName || 'Staff',
      role_group: m.roleGroup,
      target_ward_ids: m.wardIds,
      reason: m.overrideReason,
      starts_at: m.startsAt,
      ends_at: m.endsAt,
    })),
  };
}

/**
 * Record Out-of-Hours Absence & Return Replacement Candidates
 */
export async function recordStaffAbsence(
  hospitalId: string,
  input: RecordAbsenceInput,
  userId: string,
  shiftId?: string | null,
) {
  const shift = await prisma.dutyRoster.findFirst({
    where: { id: input.dutyRosterId, hospitalId },
    include: { employee: true, user: true },
  });

  if (!shift) {
    throw Object.assign(new Error('Shift not found in duty roster'), { status: 404, code: 'SHIFT_NOT_FOUND' });
  }

  if (shift.absent) {
    throw Object.assign(new Error('Shift is already marked absent'), { status: 400, code: 'ALREADY_ABSENT' });
  }

  const now = new Date();
  const callerInfo = input.callerName
    ? ` Caller: ${input.callerName}${input.callerPhone ? ` (${input.callerPhone})` : ''}.`
    : '';
  const fullReason = `${input.reason}.${callerInfo}`;

  const historyEntry = {
    timestamp: now.toISOString(),
    by: userId,
    action: 'mod_recorded_absence',
    reason: fullReason,
    caller_name: input.callerName || null,
    caller_phone: input.callerPhone || null,
  };

  const updatedShift = await prisma.$transaction(async (tx) => {
    // 1. Update duty roster record
    const updated = await tx.dutyRoster.update({
      where: { id: shift.id },
      data: {
        absent: true,
        absentReason: fullReason,
        history: [
          ...(Array.isArray(shift.history) ? (shift.history as any[]) : []),
          historyEntry,
        ],
      },
    });

    // 2. Urgent in-app notification to HR / Roster managers
    const staffName = shift.employee?.fullName || shift.user?.name || 'Staff';
    await tx.notification.create({
      data: {
        hospitalId,
        userId,
        type: 'ROSTER_GAP_ALERT',
        title: `URGENT: Absence Recorded by MOD (${staffName})`,
        body: `Unplanned absence logged for shift '${shift.shiftName}' (${shift.roleGroup} in ${shift.areaType}). Reason: ${input.reason}`,
        data: {
          dutyRosterId: shift.id,
          employeeId: shift.employeeId,
          areaType: shift.areaType,
          sound: 'urgent',
        },
      },
    });

    // 3. Write to mod_log_entries
    await writeModLog(
      {
        hospitalId,
        branchId: (shift as any).user?.branchId || (shift as any).employee?.branchId || null,
        modShiftId: shiftId,
        createdBy: userId,
        entryType: 'staffing',
        linkedType: 'duty_roster',
        linkedId: shift.id,
        title: `Absence Recorded: ${staffName}`,
        description: `Unplanned out-of-hours absence recorded for ${staffName} (${shift.roleGroup} in ${shift.areaType}). Reason: ${fullReason}`,
        details: {
          action: 'record_absence',
          dutyRosterId: shift.id,
          employeeId: shift.employeeId,
          roleGroup: shift.roleGroup,
          areaType: shift.areaType,
          reason: input.reason,
          callerName: input.callerName || null,
          callerPhone: input.callerPhone || null,
        },
      },
      tx,
    );

    return updated;
  });

  // Query replacement suggestions
  let candidates: any[] = [];
  try {
    candidates = await suggestCandidatesForGap(hospitalId, {
      roleGroup: shift.roleGroup,
      startsAt: shift.startsAt.toISOString(),
      endsAt: shift.endsAt.toISOString(),
      areaType: shift.areaType,
      areaIds: shift.areaIds,
      limit: 5,
    });
  } catch (err) {
    // fallback if suggestions fail
  }

  invalidateDashboardCache(hospitalId);
  return {
    success: true,
    duty_roster_id: updatedShift.id,
    absent: true,
    reason: fullReason,
    suggested_candidates: candidates,
  };
}

/**
 * Call In Out-of-Hours Replacement
 */
export async function callInReplacement(
  hospitalId: string,
  input: CallInReplacementInput,
  userId: string,
  shiftId?: string | null,
) {
  const targetShiftId = (input.dutyRosterId || input.originalShiftId)!;
  const originalShift = await prisma.dutyRoster.findFirst({
    where: { id: targetShiftId, hospitalId },
    include: { employee: true },
  });

  if (!originalShift) {
    throw Object.assign(new Error('Original shift not found'), { status: 404, code: 'SHIFT_NOT_FOUND' });
  }

  // Call HR replaceShift with override reason if provided
  const overrideReason =
    input.overrideReason ||
    input.override_reason ||
    input.reason ||
    input.note ||
    (input.override ? 'MOD out-of-hours override' : undefined);

  const replacementShift = await replaceShift(hospitalId, originalShift.id, userId, {
    replacementEmployeeId: input.replacementEmployeeId,
    reason: overrideReason || 'MOD out-of-hours call-in replacement',
  });

  // Write to mod_log_entries
  await writeModLog({
    hospitalId,
    branchId: (originalShift as any).employee?.branchId || null,
    modShiftId: shiftId,
    createdBy: userId,
    entryType: 'staffing',
    linkedType: 'duty_roster',
    linkedId: replacementShift.id,
    title: `Replacement Called In: Shift ${originalShift.shiftName}`,
    description: `MOD called in replacement employee ${input.replacementEmployeeId} for absent shift ${originalShift.id}. Reason: ${input.reason || input.note || 'Unplanned coverage replacement'}`,
    details: {
      action: 'call_in_replacement',
      originalShiftId: originalShift.id,
      replacementShiftId: replacementShift.id,
      replacementEmployeeId: input.replacementEmployeeId,
      reason: input.reason || null,
      note: input.note || null,
    },
  });

  invalidateDashboardCache(hospitalId);
  return {
    success: true,
    message: 'Replacement staff called in and shift published successfully',
    replacement_shift: replacementShift,
  };
}

/**
 * Temporary Move Staff Between Wards for Remainder of Shift
 */
export async function temporaryMoveStaff(
  hospitalId: string,
  input: TemporaryMoveInput,
  userId: string,
  shiftId?: string | null,
) {
  const now = new Date();
  const originalShift = await prisma.dutyRoster.findFirst({
    where: {
      id: input.dutyRosterId,
      hospitalId,
      status: 'published',
      absent: false,
    },
    include: { employee: true, user: true },
  });

  if (!originalShift) {
    throw Object.assign(
      new Error('Active duty roster shift not found or staff is marked absent'),
      { status: 404, code: 'ACTIVE_SHIFT_NOT_FOUND' },
    );
  }

  // Verify target ward exists
  const targetWard = await prisma.location.findFirst({
    where: { id: input.targetWardId, hospitalId, locationType: 'ward' },
  });

  if (!targetWard) {
    throw Object.assign(new Error('Target ward not found'), { status: 404, code: 'TARGET_WARD_NOT_FOUND' });
  }

  const targetMoveEnd = input.moveUntil ? new Date(input.moveUntil) : originalShift.endsAt;

  const result = await prisma.$transaction(async (tx) => {
    // 1. Shorten original shift endsAt to now
    await tx.dutyRoster.update({
      where: { id: originalShift.id },
      data: {
        endsAt: now,
        history: [
          ...(Array.isArray(originalShift.history) ? (originalShift.history as any[]) : []),
          {
            timestamp: now.toISOString(),
            by: userId,
            action: 'temp_move_shortened',
            movedToWardId: targetWard.id,
            reason: input.reason,
          },
        ],
      },
    });

    // 2. Create new published shift for the remainder of time with duty_kind = 'temp_move'
    const newShift = await tx.dutyRoster.create({
      data: {
        hospitalId,
        employeeId: originalShift.employeeId,
        userId: originalShift.userId,
        roleGroup: originalShift.roleGroup,
        dutyDate: originalShift.dutyDate,
        shiftName: `${originalShift.shiftName} (Moved)`.slice(0, 30),
        startsAt: now,
        endsAt: targetMoveEnd,
        areaType: 'ward',
        areaIds: [targetWard.id],
        wardIds: [targetWard.id],
        specialityCode: originalShift.specialityCode,
        dutyKind: 'temp_move',
        periodKey: originalShift.periodKey,
        onCall: false,
        status: 'published',
        publishedAt: now,
        publishedBy: userId,
        absent: false,
        overrideReason: input.reason,
        history: [
          {
            timestamp: now.toISOString(),
            by: userId,
            action: 'temp_move_created',
            fromShiftId: originalShift.id,
            reason: input.reason,
          },
        ],
        createdBy: userId,
      },
    });

    // Link original shift
    await tx.dutyRoster.update({
      where: { id: originalShift.id },
      data: { replacedById: newShift.id },
    });

    // 3. Write to mod_log_entries
    const staffName = originalShift.employee?.fullName || originalShift.user?.name || 'Staff';
    await writeModLog(
      {
        hospitalId,
        branchId: targetWard.branchId,
        modShiftId: shiftId,
        createdBy: userId,
        entryType: 'staffing',
        linkedType: 'duty_roster',
        linkedId: newShift.id,
        title: `Staff Temporary Move: ${staffName} -> ${targetWard.code}`,
        description: `MOD moved ${staffName} (${originalShift.roleGroup}) to ${targetWard.name} (${targetWard.code}) for remainder of shift. Reason: ${input.reason}`,
        details: {
          action: 'temporary_move',
          staffName,
          originalShiftId: originalShift.id,
          newShiftId: newShift.id,
          targetWardId: targetWard.id,
          targetWardCode: targetWard.code,
          reason: input.reason,
          startsAt: now.toISOString(),
          endsAt: targetMoveEnd.toISOString(),
        },
      },
      tx,
    );

    // 4. Notify charge nurses of both source and target wards
    const fromWardId = originalShift.wardIds?.[0] || originalShift.areaIds?.[0];
    const notifyWardIds = [fromWardId, targetWard.id].filter(Boolean) as string[];

    if (notifyWardIds.length > 0) {
      const chargeNurses = await tx.dutyRoster.findMany({
        where: {
          hospitalId,
          status: 'published',
          absent: false,
          startsAt: { lte: now },
          endsAt: { gte: now },
          roleGroup: 'charge_nurse',
          wardIds: { hasSome: notifyWardIds },
        },
        select: { userId: true },
      });

      for (const cn of chargeNurses) {
        if (cn.userId) {
          await tx.notification.create({
            data: {
              hospitalId,
              userId: cn.userId,
              type: 'STAFF_TEMPORARY_MOVE',
              title: `Staff Temporary Move: ${staffName}`,
              body: `${staffName} (${originalShift.roleGroup}) temporarily moved to ${targetWard.name}. Reason: ${input.reason}`,
              data: {
                employeeId: originalShift.employeeId,
                targetWardId: targetWard.id,
                sound: 'urgent',
              },
            },
          }).catch(() => {});
        }
      }
    }

    return newShift;
  });

  invalidateDashboardCache(hospitalId);
  return {
    success: true,
    message: 'Staff temporary move recorded successfully',
    temporary_shift: result,
    moved_shift: result,
  };
}
