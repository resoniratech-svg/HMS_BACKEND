import { prisma } from '../../../../db/prisma';
import { FACTORY_HOSPITAL_DEFAULTS } from '../../../../config/hospitalDefaults';
import { writeModLog } from '../../core/mod-log.service';
import { invalidateDashboardCache } from '../dashboard/dashboard.service';
import { getNextSequenceNumber } from '../../common/numbering';
import {
  BedBoardQuery,
  TempReleaseBedInput,
  ExpediteCleaningInput,
  ReleaseReservedBedInput,
  DeclareCrisisInput,
} from './beds.schemas';

// Disallowed block reasons for MOD temporary release (Rule 11)
const FORBIDDEN_RELEASE_REASONS = ['repair', 'maintenance', 'equipment'];

function calculateAge(dob?: Date | null): number | null {
  if (!dob) return null;
  const diff = Date.now() - new Date(dob).getTime();
  return Math.floor(diff / (365.25 * 24 * 3600 * 1000));
}

/**
 * Live Bed Board grouped by ward/room
 */
export async function getBedBoard(
  hospitalId: string,
  query: BedBoardQuery,
  branchId?: string,
) {
  const effectiveBranchId = query.branchId || branchId;

  // 1. Fetch settings for thresholds
  const modSettingsRow = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'mod' } },
  });
  const defaultThresholds = (FACTORY_HOSPITAL_DEFAULTS as any).mod?.thresholds || {
    bed_crisis_occupancy_amber: 85,
    bed_crisis_occupancy_red: 95,
  };
  const modSettings = {
    ...((FACTORY_HOSPITAL_DEFAULTS as any).mod ?? {}),
    ...((modSettingsRow?.value ?? {}) as Record<string, any>),
  };
  const thresholds = { ...defaultThresholds, ...(modSettings.thresholds || {}) };

  // 2. Query all beds
  const bedWhere: any = {
    hospitalId,
    locationType: 'bed',
    status: 'active',
  };
  if (effectiveBranchId) bedWhere.branchId = effectiveBranchId;

  const beds = await prisma.location.findMany({
    where: bedWhere,
    orderBy: [{ code: 'asc' }],
    include: {
      parent: {
        select: {
          id: true,
          code: true,
          name: true,
          locationType: true,
          attributes: true,
          parent: {
            select: {
              id: true,
              code: true,
              name: true,
              locationType: true,
              attributes: true,
            },
          },
        },
      },
    },
  });

  // Filter by wardType / departmentId if requested
  const filteredBeds = beds.filter((b) => {
    const bedAttrs = (b.attributes as Record<string, any>) || {};
    const parentAttrs = (b.parent?.attributes as Record<string, any>) || {};
    const grandparentAttrs = (b.parent?.parent?.attributes as Record<string, any>) || {};

    const wardType = bedAttrs.ward_type || parentAttrs.ward_type || grandparentAttrs.ward_type || 'ward';
    if (query.wardType && wardType.toLowerCase() !== query.wardType.toLowerCase()) {
      return false;
    }

    if (query.departmentId) {
      const depId = bedAttrs.department_id || parentAttrs.department_id || grandparentAttrs.department_id;
      if (depId !== query.departmentId) return false;
    }

    return true;
  });

  // 3. Find active occupants for occupied/reserved beds
  const activeBedIds = filteredBeds
    .filter((b) => b.bedStatus === 'reserved' || b.bedStatus === 'occupied')
    .map((b) => b.id);

  const activeAllocations = activeBedIds.length
    ? await prisma.encounterLocation.findMany({
        where: {
          hospitalId,
          bedId: { in: activeBedIds },
          status: { in: ['reserved', 'occupied'] },
        },
        include: {
          encounter: {
            select: {
              id: true,
              encounterNo: true,
              admittedAt: true,
              priority: true,
              patient: {
                select: {
                  id: true,
                  patientNo: true,
                  fullName: true,
                  gender: true,
                  dob: true,
                  flags: true,
                },
              },
            },
          },
        },
      })
    : [];

  const allocMap = new Map<string, (typeof activeAllocations)[0]>();
  for (const a of activeAllocations) {
    allocMap.set(a.bedId, a);
  }

  // 4. Find housekeeping tasks for cleaning beds
  const cleaningBedIds = filteredBeds.filter((b) => b.bedStatus === 'cleaning').map((b) => b.id);
  const cleaningTasks = cleaningBedIds.length
    ? await prisma.task.findMany({
        where: {
          hospitalId,
          sourceType: 'bed',
          sourceId: { in: cleaningBedIds },
          status: { in: ['pending', 'in_progress'] },
        },
        orderBy: { createdAt: 'desc' },
      })
    : [];

  const taskMap = new Map<string, (typeof cleaningTasks)[0]>();
  for (const t of cleaningTasks) {
    if (t.sourceId && !taskMap.has(t.sourceId)) {
      taskMap.set(t.sourceId, t);
    }
  }

  // 5. Group by Ward
  const wardMap = new Map<string, any>();
  const now = new Date();

  for (const bed of filteredBeds) {
    const bedAttrs = (bed.attributes as Record<string, any>) || {};
    const parentAttrs = (bed.parent?.attributes as Record<string, any>) || {};
    const wardObj = bed.parent?.parent || bed.parent;
    const wardId = wardObj ? wardObj.id : 'unassigned';
    const wardName = wardObj ? wardObj.name : 'Unassigned Ward';
    const wardCode = wardObj ? wardObj.code : 'UNASSIGNED';
    const wardType = bedAttrs.ward_type || parentAttrs.ward_type || 'ward';

    if (!wardMap.has(wardId)) {
      wardMap.set(wardId, {
        ward_id: wardId,
        ward_code: wardCode,
        ward_name: wardName,
        ward_type: wardType,
        total_beds: 0,
        occupied_beds: 0,
        available_beds: 0,
        reserved_beds: 0,
        cleaning_beds: 0,
        blocked_beds: 0,
        occupancy_rate: 0,
        is_amber: false,
        is_red: false,
        beds: [],
      });
    }

    const ward = wardMap.get(wardId)!;
    ward.total_beds += 1;
    if (bed.bedStatus === 'occupied') ward.occupied_beds += 1;
    else if (bed.bedStatus === 'available') ward.available_beds += 1;
    else if (bed.bedStatus === 'reserved') ward.reserved_beds += 1;
    else if (bed.bedStatus === 'cleaning') ward.cleaning_beds += 1;
    else if (bed.bedStatus === 'blocked') ward.blocked_beds += 1;

    // Build bed detail
    const alloc = allocMap.get(bed.id);
    const occupant = alloc
      ? {
          encounter_id: alloc.encounter.id,
          encounter_no: alloc.encounter.encounterNo,
          patient_id: alloc.encounter.patient.id,
          patient_no: alloc.encounter.patient.patientNo,
          patient_name: alloc.encounter.patient.fullName,
          gender: alloc.encounter.patient.gender,
          age: calculateAge(alloc.encounter.patient.dob),
          admitted_at: alloc.encounter.admittedAt,
          status: alloc.status,
          is_vip: alloc.encounter.priority === 'vip' || alloc.encounter.patient.flags?.includes('vip'),
        }
      : null;

    let cleaningInfo = null;
    if (bed.bedStatus === 'cleaning') {
      const task = taskMap.get(bed.id);
      const elapsedMinutes = bed.bedStatusAt
        ? Math.floor((now.getTime() - new Date(bed.bedStatusAt).getTime()) / 60000)
        : null;
      cleaningInfo = {
        task_id: task?.id || null,
        task_no: task?.taskNo || null,
        priority: task?.priority || 'normal',
        elapsed_minutes: elapsedMinutes,
      };
    }

    const tempRelease = bedAttrs.temp_release?.restore_block ? bedAttrs.temp_release : null;

    ward.beds.push({
      id: bed.id,
      code: bed.code,
      name: bed.name,
      status: bed.bedStatus || 'available',
      status_at: bed.bedStatusAt,
      block_reason: bed.blockReason,
      block_until: bed.blockUntil,
      temp_release: tempRelease,
      occupant,
      cleaning: cleaningInfo,
      room: bed.parent && bed.parent.locationType === 'room' ? { id: bed.parent.id, name: bed.parent.name } : null,
    });
  }

  // Calculate occupancy rates and flags
  const resultWards = Array.from(wardMap.values()).map((w) => {
    const rate = w.total_beds > 0 ? Math.round((w.occupied_beds / w.total_beds) * 100) : 0;
    w.occupancy_rate = rate;
    w.is_amber = rate >= thresholds.bed_crisis_occupancy_amber && rate < thresholds.bed_crisis_occupancy_red;
    w.is_red = rate >= thresholds.bed_crisis_occupancy_red;
    return w;
  });

  if (query.occupancyAlerts) {
    return resultWards.filter((w) => w.is_amber || w.is_red);
  }

  return resultWards;
}

/**
 * Bed Crisis Index & Projected Demand
 */
export async function getBedCrisis(hospitalId: string, branchId?: string) {
  // 1. Thresholds
  const modSettingsRow = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'mod' } },
  });
  const defaultThresholds = (FACTORY_HOSPITAL_DEFAULTS as any).mod?.thresholds || {
    bed_crisis_occupancy_amber: 85,
    bed_crisis_occupancy_red: 95,
    icu_available_min: 2,
  };
  const modSettings = {
    ...((FACTORY_HOSPITAL_DEFAULTS as any).mod ?? {}),
    ...((modSettingsRow?.value ?? {}) as Record<string, any>),
  };
  const thresholds = { ...defaultThresholds, ...(modSettings.thresholds || {}) };

  // 2. Bed Status View
  let bedViewRows: any[] = [];
  try {
    bedViewRows = branchId
      ? await prisma.$queryRawUnsafe<any[]>(
          'SELECT * FROM bed_crisis_view WHERE hospital_id = $1::uuid AND branch_id = $2::uuid',
          hospitalId,
          branchId,
        )
      : await prisma.$queryRawUnsafe<any[]>(
          'SELECT * FROM bed_crisis_view WHERE hospital_id = $1::uuid',
          hospitalId,
        );
  } catch (err) {
    // Fallback if view query fails
  }

  let totalBeds = 0;
  let occupiedBeds = 0;
  let availableBeds = 0;
  let reservedBeds = 0;
  let cleaningBeds = 0;
  let blockedBeds = 0;

  let totalIcu = 0;
  let occupiedIcu = 0;
  let availableIcu = 0;
  let reservedIcu = 0;
  let blockedIcu = 0;

  for (const row of bedViewRows) {
    const tot = Number(row.total_beds || 0);
    const occ = Number(row.occupied_beds || 0);
    const av = Number(row.available_beds || 0);
    const res = Number(row.reserved_beds || 0);
    const cln = Number(row.cleaning_beds || 0);
    const blk = Number(row.blocked_beds || 0);

    totalBeds += tot;
    occupiedBeds += occ;
    availableBeds += av;
    reservedBeds += res;
    cleaningBeds += cln;
    blockedBeds += blk;

    if (row.ward_type === 'icu' || row.ward_type === 'critical_care' || row.ward_type === 'hdu') {
      totalIcu += tot;
      occupiedIcu += occ;
      availableIcu += av;
      reservedIcu += res;
      blockedIcu += blk;
    }
  }

  const occupancyRate = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;
  const icuOccupancyRate = totalIcu > 0 ? Math.round((occupiedIcu / totalIcu) * 100) : 0;

  // 3. Projected Demand for next 12-24 hours
  const now = new Date();
  const next24h = new Date(now.getTime() + 24 * 3600 * 1000);

  const [scheduledSurgeries, pendingDischarges] = await Promise.all([
    prisma.surgery.count({
      where: {
        hospitalId,
        status: { in: ['scheduled', 'in_preop'] },
        plannedStart: { lte: next24h },
      },
    }),
    prisma.encounter.count({
      where: {
        hospitalId,
        status: 'discharge_advised',
      },
    }),
  ]);

  const netBedDemand = scheduledSurgeries - pendingDischarges;

  // 4. Threshold Breaches & Warnings
  const warnings: string[] = [];
  let crisisStatus: 'normal' | 'amber' | 'red' | 'crisis' = 'normal';

  if (occupancyRate >= thresholds.bed_crisis_occupancy_red) {
    crisisStatus = 'red';
    warnings.push(`Hospital overall occupancy is critical at ${occupancyRate}% (Red threshold: ${thresholds.bed_crisis_occupancy_red}%)`);
  } else if (occupancyRate >= thresholds.bed_crisis_occupancy_amber) {
    crisisStatus = 'amber';
    warnings.push(`Hospital overall occupancy is elevated at ${occupancyRate}% (Amber threshold: ${thresholds.bed_crisis_occupancy_amber}%)`);
  }

  if (availableIcu < thresholds.icu_available_min) {
    if (crisisStatus !== 'red') crisisStatus = 'amber';
    warnings.push(`ICU capacity warning: only ${availableIcu} ICU bed(s) available (Minimum safe threshold: ${thresholds.icu_available_min})`);
  }

  if (netBedDemand > availableBeds && availableBeds < 5) {
    crisisStatus = 'crisis';
    warnings.push(`Projected bed deficit: ${netBedDemand} admissions expected with only ${availableBeds} beds available`);
  }

  // 5. Recommended Actions
  const recommendations: string[] = [];
  if (cleaningBeds > 0) {
    recommendations.push(`Expedite cleaning on ${cleaningBeds} terminal cleaning bed(s) to restore capacity`);
  }
  if (blockedBeds > 0) {
    recommendations.push(`${blockedBeds} bed(s) are blocked; evaluate eligibility for MOD temporary release`);
  }
  if (pendingDischarges > 0) {
    recommendations.push(`Prioritize clearance for ${pendingDischarges} discharge-advised inpatient(s)`);
  }
  if (crisisStatus === 'red' || crisisStatus === 'crisis') {
    recommendations.push('Evaluate initiating Ambulance Diversion or Mass Casualty triage posture');
  }

  return {
    crisis_status: crisisStatus,
    occupancy_rate: occupancyRate,
    thresholds,
    capacity: {
      total_beds: totalBeds,
      occupied_beds: occupiedBeds,
      available_beds: availableBeds,
      reserved_beds: reservedBeds,
      cleaning_beds: cleaningBeds,
      blocked_beds: blockedBeds,
    },
    icu_capacity: {
      total_icu: totalIcu,
      occupied_icu: occupiedIcu,
      available_icu: availableIcu,
      reserved_icu: reservedIcu,
      blocked_icu: blockedIcu,
      occupancy_rate: icuOccupancyRate,
      below_minimum_alert: availableIcu < thresholds.icu_available_min,
    },
    projected_demand: {
      scheduled_surgeries_next_24h: scheduledSurgeries,
      pending_discharges: pendingDischarges,
      net_projected_demand: netBedDemand,
      projected_deficit: Math.max(0, netBedDemand - availableBeds),
    },
    warnings,
    recommendations,
  };
}

/**
 * Temporarily release a blocked bed (Rule 11)
 * MOD may release ONLY: infection_control (with clearance note), staffing, other.
 * NEVER: repair, maintenance, equipment.
 */
export async function tempReleaseBed(
  hospitalId: string,
  bedId: string,
  input: TempReleaseBedInput,
  userId: string,
  shiftId?: string | null,
) {
  const bed = await prisma.location.findFirst({
    where: { id: bedId, hospitalId, locationType: 'bed' },
  });

  if (!bed) {
    throw Object.assign(new Error('Bed not found'), { status: 404, code: 'BED_NOT_FOUND' });
  }

  if (bed.bedStatus !== 'blocked') {
    throw Object.assign(
      new Error(`Bed ${bed.code} is not currently blocked (status: ${bed.bedStatus})`),
      { status: 400, code: 'BED_NOT_BLOCKED' },
    );
  }

  const currentBlockReason = (bed.blockReason || '').toLowerCase().trim();

  // Safety invariant check: Never repair, maintenance, or equipment!
  if (FORBIDDEN_RELEASE_REASONS.includes(currentBlockReason)) {
    throw Object.assign(
      new Error(
        `MOD is strictly forbidden from releasing beds blocked for ${currentBlockReason}. Only Hospital Admin or Maintenance engineering may release these beds.`,
      ),
      { status: 403, code: 'BLOCKED_REASON_NOT_MOD_RELEASABLE' },
    );
  }

  // Mandatory clearance note for infection_control
  if (currentBlockReason === 'infection_control' && (!input.clearanceNote || !input.clearanceNote.trim())) {
    throw Object.assign(
      new Error('Infection-control clearance note is mandatory to release infection-control blocked beds'),
      { status: 400, code: 'INFECTION_CONTROL_CLEARANCE_REQUIRED' },
    );
  }

  const now = new Date();
  const existingAttrs = (bed.attributes as Record<string, any>) || {};

  const tempReleaseData = {
    reason: input.reason,
    clearance_note: input.clearanceNote || null,
    by: userId,
    at: now.toISOString(),
    mod_shift_id: shiftId || null,
    original_block_reason: currentBlockReason || 'other',
    restore_block: true,
  };

  const updatedBed = await prisma.$transaction(async (tx) => {
    // 1. Release bed to available
    const updated = await tx.location.update({
      where: { id: bed.id },
      data: {
        bedStatus: 'available',
        bedStatusAt: now,
        blockReason: null,
        attributes: {
          ...existingAttrs,
          temp_release: tempReleaseData,
        },
        updatedBy: userId,
      },
    });

    // 2. Log in mod_log_entries
    await writeModLog(
      {
        hospitalId,
        branchId: bed.branchId,
        modShiftId: shiftId,
        createdBy: userId,
        entryType: 'bed_action',
        title: `Bed Temporarily Released: ${bed.code}`,
        description: `Temporarily released blocked bed ${bed.code} (${currentBlockReason || 'other'}). Reason: ${input.reason}`,
        details: {
          action: 'temp_release',
          bedId: bed.id,
          bedCode: bed.code,
          original_block_reason: currentBlockReason || 'other',
          reason: input.reason,
          clearance_note: input.clearanceNote || null,
        },
      },
      tx,
    );

    return updated;
  });

  invalidateDashboardCache(hospitalId);
  return updatedBed;
}

/**
 * Expedite Housekeeping Cleaning for a Bed
 */
export async function expediteCleaning(
  hospitalId: string,
  input: ExpediteCleaningInput,
  userId: string,
  shiftId?: string | null,
) {
  const bed = await prisma.location.findFirst({
    where: { id: input.bedId, hospitalId, locationType: 'bed' },
  });

  if (!bed) {
    throw Object.assign(new Error('Bed not found'), { status: 404, code: 'BED_NOT_FOUND' });
  }

  const result = await prisma.$transaction(async (tx) => {
    // Find active housekeeping task
    const existingTask = await tx.task.findFirst({
      where: {
        hospitalId,
        sourceType: 'bed',
        sourceId: bed.id,
        status: { in: ['pending', 'in_progress'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    let task: any = null;
    if (existingTask) {
      task = await tx.task.update({
        where: { id: existingTask.id },
        data: {
          priority: input.priority,
          comment: input.note ? `${existingTask.comment ? existingTask.comment + '; ' : ''}MOD Note: ${input.note}` : existingTask.comment,
        },
      });
    } else {
      const taskNo = await getNextSequenceNumber(hospitalId, 'task');
      task = await tx.task.create({
        data: {
          hospitalId,
          branchId: bed.branchId,
          taskNo,
          taskType: 'housekeeping',
          sourceType: 'bed',
          sourceId: bed.id,
          locationId: bed.id,
          title: `Terminal cleaning (EXPEDITED) - Bed ${bed.code} (${bed.name})`,
          priority: input.priority,
          details: { reason: input.note || 'Expedited by Manager on Duty' },
          status: 'pending',
          createdBy: userId,
        },
      });
    }

    // Write to mod_log_entries
    await writeModLog(
      {
        hospitalId,
        branchId: bed.branchId,
        modShiftId: shiftId,
        createdBy: userId,
        entryType: 'bed_action',
        title: `Expedited Cleaning: ${bed.code}`,
        description: `Set cleaning priority to ${input.priority} for bed ${bed.code}${input.note ? '. Note: ' + input.note : ''}`,
        details: {
          action: 'expedite_cleaning',
          bedId: bed.id,
          bedCode: bed.code,
          priority: input.priority,
          taskId: task.id,
          taskNo: task.taskNo,
        },
      },
      tx,
    );

    return task;
  });

  invalidateDashboardCache(hospitalId);
  return result;
}

/**
 * Release an unused reserved bed (> 2 hours without occupancy or forced)
 */
export async function releaseReservedBed(
  hospitalId: string,
  bedId: string,
  input: ReleaseReservedBedInput,
  userId: string,
  shiftId?: string | null,
) {
  const bed = await prisma.location.findFirst({
    where: { id: bedId, hospitalId, locationType: 'bed' },
  });

  if (!bed) {
    throw Object.assign(new Error('Bed not found'), { status: 404, code: 'BED_NOT_FOUND' });
  }

  if (bed.bedStatus !== 'reserved') {
    throw Object.assign(new Error(`Bed ${bed.code} is not currently reserved (status: ${bed.bedStatus})`), {
      status: 400,
      code: 'BED_NOT_RESERVED',
    });
  }

  const now = new Date();
  const reservedSince = bed.bedStatusAt || bed.updatedAt;
  const elapsedHours = (now.getTime() - new Date(reservedSince).getTime()) / (3600 * 1000);

  if (elapsedHours < 2 && !input.force) {
    throw Object.assign(
      new Error(
        `Bed ${bed.code} has been reserved for only ${elapsedHours.toFixed(1)} hours (< 2h). Use force: true if emergency release is required`,
      ),
      { status: 400, code: 'RESERVATION_UNDER_TWO_HOURS' },
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    // 1. Set bed to available
    const b = await tx.location.update({
      where: { id: bed.id },
      data: {
        bedStatus: 'available',
        bedStatusAt: now,
        updatedBy: userId,
      },
    });

    // 2. Mark any active reserved encounterLocation as cancelled
    await tx.encounterLocation.updateMany({
      where: {
        hospitalId,
        bedId: bed.id,
        status: 'reserved',
      },
      data: {
        status: 'cancelled',
      },
    });

    // 3. Write to mod_log_entries
    await writeModLog(
      {
        hospitalId,
        branchId: bed.branchId,
        modShiftId: shiftId,
        createdBy: userId,
        locationId: bed.id,
        linkedId: bed.id,
        linkedType: 'location',
        entryType: 'bed_action',
        title: `Reserved Bed Released: ${bed.code}`,
        description: `Unused reserved bed ${bed.code} released to available after ${elapsedHours.toFixed(1)}h. Reason: ${input.reason}`,
        details: {
          action: 'release_reserved',
          bedId: bed.id,
          bedCode: bed.code,
          reason: input.reason,
          elapsedHours,
        },
      },
      tx,
    );

    // 4. Send notification to admissions / reception desk
    await tx.notification.create({
      data: {
        hospitalId,
        userId,
        type: 'reserved_bed_released',
        title: `Bed Released: ${bed.code}`,
        body: `Manager on Duty released unused reserved bed ${bed.code}. Reason: ${input.reason}`,
        data: {
          bedId: bed.id,
          bedCode: bed.code,
          reason: input.reason,
        },
      },
    });

    return b;
  });

  invalidateDashboardCache(hospitalId);
  return updated;
}

/**
 * Declare Bed Crisis Mode (manual trigger or threshold response)
 */
export async function declareCrisis(
  hospitalId: string,
  input: DeclareCrisisInput,
  userId: string,
  shiftId?: string | null,
  branchId?: string | null,
) {
  const now = new Date();
  const log = await prisma.$transaction(async (tx) => {
    const entry = await writeModLog(
      {
        hospitalId,
        branchId,
        modShiftId: shiftId,
        createdBy: userId,
        entryType: 'bed_action',
        status: 'done',
        title: 'Bed Crisis Mode Declared',
        description: `MOD declared hospital bed crisis mode. Actions: ${input.actionsTaken.join(', ')}${input.note ? '. Note: ' + input.note : ''}`,
        details: {
          actionsTaken: input.actionsTaken,
          note: input.note || null,
          declaredAt: now.toISOString(),
        },
      },
      tx,
    );

    if (input.notifyAdmin !== false) {
      const modSettingsRow = await tx.hospitalSetting.findUnique({
        where: { hospitalId_section: { hospitalId, section: 'mod' } },
      });
      const modSettings = (modSettingsRow?.value as Record<string, any>) || {};
      const fallbackUsers: string[] = Array.isArray(modSettings.fallback_users) ? modSettings.fallback_users : [];

      const adminUsers = await tx.user.findMany({
        where: { hospitalId, role: 'hospital_admin', status: 'active' },
        select: { id: true },
      });

      const recipientIds = new Set<string>([...fallbackUsers, ...adminUsers.map((u) => u.id)]);
      for (const recipientId of recipientIds) {
        await tx.notification.create({
          data: {
            hospitalId,
            userId: recipientId,
            type: 'bed_crisis_declared',
            title: 'CRITICAL: Hospital Bed Crisis Mode Declared',
            body: `Manager on Duty declared Bed Crisis Mode. Actions taken: ${input.actionsTaken.join(', ')}`,
            data: {
              actionsTaken: input.actionsTaken,
              declaredAt: now.toISOString(),
              sound: 'urgent',
            },
          },
        }).catch(() => {});
      }
    }

    return entry;
  });

  invalidateDashboardCache(hospitalId);
  return {
    success: true,
    message: 'Bed crisis mode declared and logged',
    logEntryId: String(log.id),
  };
}
