import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { createNotification } from '../../notifications/notifications.service';
import {
  CreateAssignmentInput,
  UpdateAssignmentInput,
  BreakCoverInput,
  MarkAbsentInput,
} from './staffing.schemas';
import { resolveBedWardId, NURSE_ROSTER_GROUPS } from '../common/nurseAccess';
import { toDateOnly } from '../../../../utils/dates';

function httpError(status: number, code: string, message: string) {
  return Object.assign(new Error(message), { status, code });
}

/**
 * Bed assignment is a charge nurse / superintendent action (PART B, Module 22):
 * hospital admin, a nursing superintendent, or the charge nurse on duty (duty_roster) for this ward.
 */
async function assertCanManageWard(hospitalId: string, userId: string, wardId: string) {
  const user = await prisma.user.findFirst({
    where: { id: userId, hospitalId },
    select: { role: true, subRole: true },
  });
  if (user?.role === 'hospital_admin' || user?.subRole === 'nursing_superintendent') return;

  const now = new Date();
  const onDuty = await prisma.dutyRoster.findFirst({
    where: {
      hospitalId,
      userId,
      status: 'published',
      absent: false,
      startsAt: { lte: now },
      endsAt: { gte: now },
      OR: [{ roleGroup: { in: ['nursing_superintendent', 'superintendent'] } }, { roleGroup: 'charge_nurse', wardIds: { has: wardId } }],
    },
  });
  if (!onDuty) {
    throw httpError(403, 'FORBIDDEN', 'Only the charge nurse on duty for this ward or a nursing superintendent can manage bed assignments');
  }
}

async function assertBedsInWard(hospitalId: string, wardId: string, bedIds: string[]) {
  for (const bedId of bedIds) {
    if ((await resolveBedWardId(hospitalId, bedId)) !== wardId) {
      throw httpError(400, 'VALIDATION_ERROR', `Bed ${bedId} does not belong to this ward`);
    }
  }
}

async function assertIsNurse(hospitalId: string, nurseUserId: string) {
  const nurse = await prisma.user.findFirst({ where: { id: nurseUserId, hospitalId, status: 'active' } });
  if (!nurse || nurse.role !== 'nurse') {
    throw httpError(400, 'VALIDATION_ERROR', 'Assigned user must be an active nurse');
  }
  return nurse;
}

function assertWindow(validFrom: Date, validTo: Date) {
  if (!(validFrom < validTo)) throw httpError(400, 'VALIDATION_ERROR', 'validFrom must be before validTo');
}

/** A bed has at most one active primary nurse for any moment (break cover / reassignment may overlap). */
async function assertNoPrimaryOverlap(
  hospitalId: string,
  bedIds: string[],
  validFrom: Date,
  validTo: Date,
  excludeId?: string,
) {
  const clash = await prisma.nurseAssignment.findFirst({
    where: {
      hospitalId,
      status: 'active',
      assignmentType: 'primary',
      bedIds: { hasSome: bedIds },
      validFrom: { lt: validTo },
      validTo: { gt: validFrom },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
  });
  if (clash) {
    throw httpError(409, 'ASSIGNMENT_OVERLAP', 'One or more beds already have an active primary nurse for this time');
  }
}

function parseRatio(value: unknown): number | null {
  const m = /^\s*1\s*:\s*(\d+(?:\.\d+)?)\s*$/.exec(String(value ?? ''));
  return m ? Number(m[1]) : null;
}

/** Patients per nurse allowed by the Admin setup (ward override, else bed-type master); default 1:6 */
export async function adminNurseRatio(
  hospitalId: string,
  wards: Array<{ attributes: unknown }>,
  beds: Array<{ attributes: unknown }>,
): Promise<number> {
  const wardRatios = wards.map((w) => parseRatio((w.attributes as any)?.nurse_ratio)).filter((n): n is number => n !== null);
  if (wardRatios.length) return Math.min(...wardRatios);

  const codes = [...new Set(beds.map((b) => (b.attributes as any)?.bed_type_code).filter(Boolean))] as string[];
  if (codes.length) {
    const types = await prisma.masterItem.findMany({
      where: { masterType: 'bed_type', code: { in: codes }, OR: [{ hospitalId }, { hospitalId: null }] },
      select: { code: true, hospitalId: true, data: true },
    });
    const ratios = codes
      .map((code) => {
        const row = types.find((t) => t.code === code && t.hospitalId === hospitalId) ?? types.find((t) => t.code === code);
        return parseRatio((row?.data as any)?.default_nurse_ratio);
      })
      .filter((n): n is number => n !== null);
    if (ratios.length) return Math.min(...ratios);
  }
  return 6;
}

/**
 * Returns ward staffing, rostered personnel, active bed assignments, and nurse-to-patient ratio check.
 */
export async function getStaffing(hospitalId: string, wardId?: string, dateStr?: string) {
  // Shift dates follow the IST calendar
  const dateOnly = dateStr ? new Date(`${dateStr.slice(0, 10)}T00:00:00Z`) : toDateOnly(new Date());

  const wardWhere: any = { hospitalId, locationType: 'ward' };
  if (wardId) wardWhere.id = wardId;

  const wards = await prisma.location.findMany({
    where: wardWhere,
    select: { id: true, code: true, name: true, attributes: true },
  });

  const wardIds = wards.map((w) => w.id);

  // 1. Fetch duty roster for these wards on queryDate
  const dutyRosters = await prisma.dutyRoster.findMany({
    where: {
      hospitalId,
      dutyDate: dateOnly,
      status: { in: ['published', 'active'] },
      absent: false,
    },
    include: {
      user: {
        select: { id: true, name: true, role: true, subRole: true, mobile: true },
      },
    },
  });

  // Filter rosters covering selected wards or superintendents
  const relevantRosters = dutyRosters.filter((r) => {
    if ((NURSE_ROSTER_GROUPS.superintendent as readonly string[]).includes(r.roleGroup)) return true;
    return r.wardIds.some((wid) => wardIds.includes(wid));
  });

  // 2. Fetch active nurse assignments for these wards
  const assignments = await prisma.nurseAssignment.findMany({
    where: {
      hospitalId,
      wardId: wardId ? wardId : { in: wardIds },
      status: 'active',
      shiftDate: dateOnly,
    },
    include: {
      nurse: {
        select: { id: true, name: true, role: true, subRole: true, mobile: true },
      },
      ward: {
        select: { id: true, code: true, name: true },
      },
    },
  });

  // 3. Beds in these wards
  // A bed's room parent is the ward
  const rooms = await prisma.location.findMany({
    where: { hospitalId, locationType: 'room', parentId: { in: wardIds } },
    select: { id: true, parentId: true },
  });
  const roomIds = rooms.map((r) => r.id);

  const beds = await prisma.location.findMany({
    where: { hospitalId, locationType: 'bed', parentId: { in: roomIds } },
    select: { id: true, code: true, name: true, bedStatus: true, parentId: true, attributes: true },
  });

  const occupiedBeds = beds.filter((b) => b.bedStatus === 'occupied');
  const assignedBedIds = new Set<string>();
  assignments.forEach((a) => a.bedIds.forEach((id) => assignedBedIds.add(id)));

  const unassignedOccupiedBeds = occupiedBeds.filter((b) => !assignedBedIds.has(b.id));

  // 4. Calculate nurse-to-patient ratio
  const activeNursesCount = new Set(assignments.map((a) => a.nurseUserId)).size;
  const occupiedCount = occupiedBeds.length;
  const ratioActual = activeNursesCount > 0 ? (occupiedCount / activeNursesCount).toFixed(1) : `${occupiedCount}:0`;

  // Admin ratio: ward attributes.nurse_ratio ("1:4"), else the strictest bed-type default_nurse_ratio of its beds
  const standardRatioNum = await adminNurseRatio(hospitalId, wards, beds);
  const actualRatioNum = activeNursesCount > 0 ? occupiedCount / activeNursesCount : occupiedCount;
  const ratioCompliant = actualRatioNum <= standardRatioNum;

  return {
    date: dateOnly.toISOString().split('T')[0],
    wards,
    staffOnDuty: relevantRosters,
    activeAssignments: assignments,
    bedsSummary: {
      totalBeds: beds.length,
      occupiedBeds: occupiedCount,
      unassignedOccupiedBeds: unassignedOccupiedBeds.length,
      unassignedBedDetails: unassignedOccupiedBeds,
    },
    ratio: {
      actual: `1:${ratioActual}`,
      standard: `1:${standardRatioNum}`,
      compliant: ratioCompliant,
    },
  };
}

/**
 * Creates a shift bed assignment for a nurse.
 */
export async function createAssignment(hospitalId: string, assignerId: string, input: CreateAssignmentInput) {
  // Validate ward exists
  const ward = await prisma.location.findFirstOrThrow({
    where: { id: input.wardId, hospitalId, locationType: 'ward' },
  });

  await assertCanManageWard(hospitalId, assignerId, ward.id);
  const nurse = await assertIsNurse(hospitalId, input.nurseUserId);
  await assertBedsInWard(hospitalId, ward.id, input.bedIds);
  const validFrom = new Date(input.validFrom);
  const validTo = new Date(input.validTo);
  assertWindow(validFrom, validTo);
  if ((input.assignmentType || 'primary') === 'primary') {
    await assertNoPrimaryOverlap(hospitalId, input.bedIds, validFrom, validTo);
  }

  const shiftDate = new Date(input.shiftDate);

  const assignment = await prisma.nurseAssignment.create({
    data: {
      hospitalId,
      wardId: ward.id,
      nurseUserId: nurse.id,
      bedIds: input.bedIds,
      shiftDate,
      shiftName: input.shiftName,
      validFrom,
      validTo,
      assignmentType: input.assignmentType || 'primary',
      assignedBy: assignerId,
      status: 'active',
    },
    include: {
      nurse: { select: { id: true, name: true, role: true, subRole: true } },
      ward: { select: { id: true, code: true, name: true } },
    },
  });

  await audit({
    userId: assignerId,
    hospitalId,
    action: 'nurse.assignment.created',
    module: 'nurse',
    entityId: assignment.id,
    newValues: {
      wardId: ward.id,
      wardCode: ward.code,
      nurseUserId: nurse.id,
      nurseName: nurse.name,
      bedCount: input.bedIds.length,
      shiftName: input.shiftName,
    },
  });

  return assignment;
}

/**
 * Updates an existing assignment (e.g., adding/removing beds).
 */
export async function updateAssignment(
  hospitalId: string,
  assignmentId: string,
  userId: string,
  input: UpdateAssignmentInput,
) {
  const existing = await prisma.nurseAssignment.findFirstOrThrow({
    where: { id: assignmentId, hospitalId },
  });

  await assertCanManageWard(hospitalId, userId, existing.wardId);

  const data: any = {};
  if (input.bedIds) {
    await assertBedsInWard(hospitalId, existing.wardId, input.bedIds);
    data.bedIds = input.bedIds;
  }
  if (input.validTo) {
    data.validTo = new Date(input.validTo);
    assertWindow(existing.validFrom, data.validTo);
  }
  if (input.status) data.status = input.status;
  if (existing.assignmentType === 'primary' && (data.status ?? existing.status) === 'active') {
    await assertNoPrimaryOverlap(
      hospitalId,
      data.bedIds ?? existing.bedIds,
      existing.validFrom,
      data.validTo ?? existing.validTo,
      existing.id,
    );
  }

  const updated = await prisma.nurseAssignment.update({
    where: { id: existing.id },
    data,
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.assignment.updated',
    module: 'nurse',
    entityId: updated.id,
    newValues: data,
  });

  return updated;
}

/**
 * Ends a shift assignment.
 */
export async function endAssignment(hospitalId: string, assignmentId: string, userId: string) {
  const existing = await prisma.nurseAssignment.findFirstOrThrow({
    where: { id: assignmentId, hospitalId },
  });
  await assertCanManageWard(hospitalId, userId, existing.wardId);

  const ended = await prisma.nurseAssignment.update({
    where: { id: existing.id },
    data: {
      status: 'ended',
      validTo: new Date(),
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.assignment.ended',
    module: 'nurse',
    entityId: ended.id,
  });

  return ended;
}

/**
 * Creates temporary break cover assignment for another nurse.
 */
export async function createBreakCover(hospitalId: string, assignerId: string, input: BreakCoverInput) {
  await assertCanManageWard(hospitalId, assignerId, input.wardId);
  const coverNurse = await assertIsNurse(hospitalId, input.coverNurseUserId);
  await assertBedsInWard(hospitalId, input.wardId, input.bedIds);
  const validFrom = new Date(input.validFrom);
  const validTo = new Date(input.validTo);
  assertWindow(validFrom, validTo);

  const assignment = await prisma.nurseAssignment.create({
    data: {
      hospitalId,
      wardId: input.wardId,
      nurseUserId: coverNurse.id,
      bedIds: input.bedIds,
      shiftDate: new Date(),
      shiftName: 'Break Cover',
      validFrom,
      validTo,
      assignmentType: 'break_cover',
      assignedBy: assignerId,
      status: 'active',
    },
  });

  await audit({
    userId: assignerId,
    hospitalId,
    action: 'nurse.break_cover.created',
    module: 'nurse',
    entityId: assignment.id,
    newValues: {
      originalNurseId: input.originalNurseUserId,
      coverNurseId: coverNurse.id,
      bedCount: input.bedIds.length,
      reason: input.reason,
    },
  });

  return assignment;
}

/**
 * Marks nurse absent and dispatches roster gap alert to HR, MOD, and Charge Nurse.
 */
export async function markNurseAbsent(hospitalId: string, reporterId: string, input: MarkAbsentInput) {
  const nurse = await prisma.user.findFirstOrThrow({
    where: { id: input.nurseUserId, hospitalId },
  });

  const ward = await prisma.location.findFirstOrThrow({
    where: { id: input.wardId, hospitalId },
  });
  await assertCanManageWard(hospitalId, reporterId, ward.id);

  // Cancel the nurse's active assignments for this shift only
  await prisma.nurseAssignment.updateMany({
    where: {
      hospitalId,
      nurseUserId: nurse.id,
      wardId: ward.id,
      shiftDate: new Date(input.shiftDate),
      shiftName: input.shiftName,
      status: 'active',
    },
    data: {
      status: 'cancelled',
    },
  });

  await audit({
    userId: reporterId,
    hospitalId,
    action: 'nurse.staffing.absent_reported',
    module: 'nurse',
    entityId: nurse.id,
    newValues: {
      wardCode: ward.code,
      nurseName: nurse.name,
      shiftName: input.shiftName,
      reason: input.reason,
    },
  });

  // Roster gap: charge nurse on duty for the ward, nursing superintendent and MOD on duty (Module 22)
  const now = new Date();
  const onDuty = await prisma.dutyRoster.findMany({
    where: {
      hospitalId,
      status: 'published',
      absent: false,
      startsAt: { lte: now },
      endsAt: { gte: now },
      OR: [
        { roleGroup: 'charge_nurse', wardIds: { has: ward.id } },
        { roleGroup: { in: [...NURSE_ROSTER_GROUPS.superintendent, 'mod'] } },
      ],
    },
    select: { userId: true, roleGroup: true },
  });
  const superintendents = await prisma.user.findMany({
    where: { hospitalId, status: 'active', subRole: 'nursing_superintendent' },
    select: { id: true },
  });
  const alertRecipients = [...new Map(
    [...onDuty.filter((r) => r.userId).map((r) => ({ id: r.userId! })), ...superintendents].filter((r) => r.id !== reporterId).map((r) => [r.id, r]),
  ).values()];
  const chargeNurse = onDuty.find((r) => r.roleGroup === 'charge_nurse');

  await prisma.alert.create({
    data: {
      hospitalId,
      alertType: 'roster_gap',
      level: 2,
      message: `Roster gap: ${nurse.name} absent for ${input.shiftName} (${input.shiftDate}) in ${ward.name}. Reason: ${input.reason}`,
      sourceType: 'location',
      sourceId: ward.id,
      toUserId: chargeNurse?.userId ?? null,
      toRoleCode: 'charge_nurse',
      ackDueAt: new Date(now.getTime() + 30 * 60000),
      status: 'open',
    },
  });

  for (const r of alertRecipients) {
    await createNotification(hospitalId, r.id, {
      type: 'NURSE_ROSTER_GAP_ALERT',
      title: 'Nurse Absent - Roster Gap Alert',
      body: `Staff nurse ${nurse.name} marked absent for ${input.shiftName} in ${ward.name}. Immediate reassignment required. Reason: ${input.reason}`,
      data: {
        nurseUserId: nurse.id,
        wardId: ward.id,
        shiftName: input.shiftName,
      },
    }).catch(() => {});
  }

  return {
    success: true,
    message: `Nurse ${nurse.name} marked absent. Roster gap alert dispatched.`,
  };
}
