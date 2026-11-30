import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';

const NURSE_ROLE_GROUPS = [
  'nurse', 'charge_nurse', 'superintendent', 'ward_nurse', 'ot_nurse', 'emergency_nurse', 'triage_nurse',
  'opd_nurse', 'dialysis_nurse', 'icu_nurse', 'nicu_nurse', 'labour_nurse',
];

export interface CreateDutyRosterInput {
  userId: string;
  roleGroup: string;
  dutyDate: string;
  shiftName: string;
  startsAt: string;
  endsAt: string;
  wardIds?: string[];
  onCall?: boolean;
}

export async function createDutyRosterEntry(
  hospitalId: string,
  actorId: string,
  input: CreateDutyRosterInput,
) {
  const user = await prisma.user.findFirstOrThrow({
    where: { id: input.userId, hospitalId, status: 'active' },
    select: { id: true, name: true, role: true },
  });

  // Nurse area roles are held by nurses only
  if (NURSE_ROLE_GROUPS.includes(input.roleGroup) && user.role !== 'nurse') {
    throw Object.assign(new Error(`Role group ${input.roleGroup} can only be given to a nurse`), {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  }

  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  const dutyDate = new Date(input.dutyDate);

  if (isNaN(startsAt.getTime()) || isNaN(endsAt.getTime()) || endsAt <= startsAt) {
    throw Object.assign(new Error('endsAt must be after startsAt'), {
      status: 400,
      code: 'INVALID_SHIFT_WINDOW',
    });
  }

  // Ensure employee record exists for user
  let employee = await prisma.employee.findFirst({
    where: { hospitalId, userId: user.id },
  });

  if (!employee) {
    const fullUser = await prisma.user.findUnique({ where: { id: user.id } });
    if (fullUser) {
      employee = await prisma.employee.create({
        data: {
          hospitalId,
          branchId: fullUser.branchId,
          employeeCode: fullUser.employeeCode || `EMP-${fullUser.id.replace(/-/g, '').slice(0, 8).toUpperCase()}`,
          userId: fullUser.id,
          fullName: fullUser.name,
          mobile: fullUser.mobile,
          email: fullUser.email,
          job: { role_code: fullUser.role, sub_role: fullUser.subRole, department_id: fullUser.departmentId, employment_type: 'permanent' },
          status: 'active',
        },
      });
    }
  }

  const existing = await prisma.dutyRoster.findFirst({
    where: {
      hospitalId,
      userId: user.id,
      startsAt,
    },
  });

  let roster;
  if (existing) {
    roster = await prisma.dutyRoster.update({
      where: { id: existing.id },
      data: {
        employeeId: employee?.id,
        roleGroup: input.roleGroup,
        dutyDate,
        shiftName: input.shiftName,
        endsAt,
        wardIds: input.wardIds ?? [],
        areaIds: input.wardIds ?? [],
        areaType: 'ward',
        onCall: input.onCall ?? false,
        status: 'published',
        absent: false,
      },
    });
  } else {
    roster = await prisma.dutyRoster.create({
      data: {
        hospitalId,
        userId: user.id,
        employeeId: employee?.id,
        roleGroup: input.roleGroup,
        dutyDate,
        shiftName: input.shiftName,
        startsAt,
        endsAt,
        wardIds: input.wardIds ?? [],
        areaIds: input.wardIds ?? [],
        areaType: 'ward',
        onCall: input.onCall ?? false,
        status: 'published',
        absent: false,
        createdBy: actorId,
      },
    });
  }

  await audit({
    userId: actorId,
    hospitalId,
    action: 'duty_roster.saved',
    module: 'clinical',
    entityId: roster.id,
    newValues: {
      targetUserId: user.id,
      shiftName: roster.shiftName,
      startsAt: roster.startsAt,
      endsAt: roster.endsAt,
      wardCount: roster.wardIds.length,
    },
  });

  return roster;
}

export async function listDutyRoster(
  hospitalId: string,
  query: {
    date?: string;
    roleGroup?: string;
    wardId?: string;
    userId?: string;
    status?: string;
    absent?: boolean;
  },
) {
  const where: any = {
    hospitalId,
    status: query.status ?? 'published',
    absent: query.absent ?? false,
  };

  if (query.date) {
    const targetDate = new Date(query.date);
    where.dutyDate = targetDate;
  }

  if (query.roleGroup) {
    where.roleGroup = query.roleGroup;
  }

  if (query.userId) {
    where.userId = query.userId;
  }

  if (query.wardId) {
    where.wardIds = { has: query.wardId };
  }

  return prisma.dutyRoster.findMany({
    where,
    include: {
      user: {
        select: {
          id: true,
          name: true,
          role: true,
          subRole: true,
          employeeCode: true,
          profile: true,
        },
      },
    },
    orderBy: [{ startsAt: 'asc' }],
  });
}

/**
 * Gets the current active shift and covered admitted patients for a doctor (PART T4: GET /duty/current)
 */
export async function getCurrentDoctorDuty(hospitalId: string, userId: string) {
  const now = new Date();

  // Find active roster entry for this user
  const currentRoster = await prisma.dutyRoster.findFirst({
    where: {
      hospitalId,
      userId,
      status: 'published',
      absent: false,
      startsAt: { lte: now },
      endsAt: { gte: now },
    },
    include: {
      user: {
        select: { id: true, name: true, role: true, subRole: true },
      },
    },
  });

  if (!currentRoster) {
    return {
      onDuty: false,
      shift: null,
      coveredWards: [],
      coveredPatients: [],
    };
  }

  // Fetch covered ward location details
  const wardLocations = await prisma.location.findMany({
    where: {
      id: { in: currentRoster.wardIds },
      hospitalId,
    },
    select: { id: true, code: true, name: true, locationType: true },
  });

  // Find all beds belonging to these wards (either directly or under rooms)
  // 1. Rooms under these wards
  const rooms = await prisma.location.findMany({
    where: {
      parentId: { in: currentRoster.wardIds },
      hospitalId,
    },
    select: { id: true },
  });
  const roomIds = rooms.map((r) => r.id);

  // 2. Beds under wards or rooms
  const beds = await prisma.location.findMany({
    where: {
      hospitalId,
      locationType: 'bed',
      OR: [
        { parentId: { in: currentRoster.wardIds } },
        { parentId: { in: roomIds } },
      ],
    },
    select: { id: true, code: true, name: true },
  });
  const bedIds = beds.map((b) => b.id);

  // Find open encounters currently occupying these beds
  const coveredEncounters = await prisma.encounter.findMany({
    where: {
      hospitalId,
      status: { in: ['open', 'admitted', 'discharge_advised'] },
      currentBedId: { in: bedIds },
    },
    include: {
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
      currentBed: {
        select: { id: true, code: true, name: true },
      },
      doctorUser: {
        select: { id: true, name: true },
      },
    },
  });

  return {
    onDuty: true,
    shift: {
      id: currentRoster.id,
      shiftName: currentRoster.shiftName,
      dutyDate: currentRoster.dutyDate,
      startsAt: currentRoster.startsAt,
      endsAt: currentRoster.endsAt,
      roleGroup: currentRoster.roleGroup,
      onCall: currentRoster.onCall,
    },
    coveredWards: wardLocations,
    coveredPatients: coveredEncounters,
  };
}
