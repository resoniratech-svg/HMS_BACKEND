import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';

export async function listOnCallShifts(
  hospitalId: string,
  query: {
    speciality?: string;
    dutyKind?: 'on_call' | 'backup_on_call';
    from?: string;
    to?: string;
    dutyDate?: string;
    page: number;
    limit: number;
  },
) {
  const where: any = {
    hospitalId,
    dutyKind: query.dutyKind ? query.dutyKind : { in: ['on_call', 'backup_on_call'] },
    status: { in: ['draft', 'published'] },
  };

  if (query.speciality) {
    where.specialityCode = { contains: query.speciality, mode: 'insensitive' };
  }
  if (query.dutyDate) {
    where.dutyDate = new Date(query.dutyDate);
  }
  if (query.from || query.to) {
    where.startsAt = {};
    if (query.from) where.startsAt.gte = new Date(query.from);
    if (query.to) where.startsAt.lte = new Date(query.to);
  }

  const skip = (query.page - 1) * query.limit;

  const [total, items] = await Promise.all([
    prisma.dutyRoster.count({ where }),
    prisma.dutyRoster.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: [{ dutyDate: 'asc' }, { startsAt: 'asc' }],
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
    }),
  ]);

  return {
    items,
    pagination: {
      total,
      page: query.page,
      limit: query.limit,
      pages: Math.ceil(total / query.limit),
    },
  };
}

export async function createOnCallShift(
  hospitalId: string,
  actorId: string,
  input: {
    employeeId: string;
    specialityCode: string;
    dutyKind: 'on_call' | 'backup_on_call';
    dutyDate: string;
    shiftName?: string;
    startsAt: string;
    endsAt: string;
    overrideReason?: string;
  },
) {
  const employee = await prisma.employee.findFirst({
    where: { id: input.employeeId, hospitalId },
  });

  if (!employee) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  const dutyDate = new Date(input.dutyDate);

  if (endsAt <= startsAt) {
    throw Object.assign(new Error('endsAt must be after startsAt'), { status: 400, code: 'INVALID_WINDOW' });
  }

  const shift = await prisma.dutyRoster.create({
    data: {
      hospitalId,
      employeeId: employee.id,
      userId: employee.userId,
      roleGroup: 'doctor',
      dutyDate,
      shiftName: input.shiftName || `${input.specialityCode} On-Call`,
      startsAt,
      endsAt,
      areaType: 'other',
      specialityCode: input.specialityCode,
      dutyKind: input.dutyKind,
      onCall: true,
      status: 'published',
      publishedAt: new Date(),
      publishedBy: actorId,
      absent: false,
      overrideReason: input.overrideReason,
      history: [
        {
          timestamp: new Date().toISOString(),
          by: actorId,
          action: 'oncall_created',
          speciality: input.specialityCode,
          dutyKind: input.dutyKind,
        },
      ],
      createdBy: actorId,
    },
    include: {
      employee: { select: { id: true, employeeCode: true, fullName: true, mobile: true } },
      user: { select: { id: true, name: true, mobile: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.oncall_shift_created',
    module: 'hr',
    entityId: shift.id,
    newValues: {
      employeeId: employee.id,
      specialityCode: input.specialityCode,
      dutyKind: input.dutyKind,
    },
  });

  return shift;
}

/**
 * Real-time on-call lookup for emergency consults & clinical escalation (PART T4, Flow F5)
 */
export async function getOnCallNow(hospitalId: string, speciality: string) {
  const now = new Date();

  const activeOnCalls = await prisma.dutyRoster.findMany({
    where: {
      hospitalId,
      specialityCode: { contains: speciality, mode: 'insensitive' },
      dutyKind: { in: ['on_call', 'backup_on_call'] },
      status: 'published',
      absent: false,
      startsAt: { lte: now },
      endsAt: { gte: now },
    },
    include: {
      employee: {
        select: {
          id: true,
          employeeCode: true,
          fullName: true,
          mobile: true,
          email: true,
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
    orderBy: { startsAt: 'asc' },
  });

  const primary = activeOnCalls.find((r) => r.dutyKind === 'on_call');
  const backup = activeOnCalls.find((r) => r.dutyKind === 'backup_on_call');

  return {
    asOf: now.toISOString(),
    speciality,
    available: !!primary || !!backup,
    primary: primary
      ? {
          shiftId: primary.id,
          employeeId: primary.employee?.id,
          userId: primary.user?.id,
          name: primary.employee?.fullName || primary.user?.name,
          mobile: primary.employee?.mobile || primary.user?.mobile,
          startsAt: primary.startsAt,
          endsAt: primary.endsAt,
          dutyKind: primary.dutyKind,
        }
      : null,
    backup: backup
      ? {
          shiftId: backup.id,
          employeeId: backup.employee?.id,
          userId: backup.user?.id,
          name: backup.employee?.fullName || backup.user?.name,
          mobile: backup.employee?.mobile || backup.user?.mobile,
          startsAt: backup.startsAt,
          endsAt: backup.endsAt,
          dutyKind: backup.dutyKind,
        }
      : null,
    allActive: activeOnCalls,
  };
}
