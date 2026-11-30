import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';
import { getNextSequenceNumber, NumberingSequenceKey } from '../common/numbering';

export interface CreateEncounterInput {
  patientId: string;
  encounterType: 'opd' | 'emergency' | 'ipd' | 'daycare' | 'teleconsult' | 'diagnostic_walkin';
  branchId?: string | null;
  departmentId?: string | null;
  doctorUserId?: string | null;
  visitKind?: 'new' | 'follow_up' | 'free_follow_up';
  careTeam?: Array<Record<string, any>>;
  parentEncounterId?: string | null;
  seriesId?: string | null;
  scheduledAt?: string | null;
  slotMinutes?: number | null;
  channel?: string | null;
  priority?: string | null;
  queueStatus?: string | null;
  triageLevel?: string | null;
  mlc?: boolean;
  mlcNo?: string | null;
  preAlert?: Record<string, any> | null;
  payer?: Record<string, any>;
  referral?: Record<string, any>;
  admission?: Record<string, any>;
  currentBedId?: string | null;
}

/**
 * Creates an encounter (OPD visit, Appointment, Emergency, IPD Admission, Daycare)
 */
export async function createEncounterCore(
  hospitalId: string,
  input: CreateEncounterInput,
  actorId?: string,
) {
  // 1. Determine numbering sequence key
  let seqKey: NumberingSequenceKey = 'opd';
  if (input.encounterType === 'ipd') seqKey = 'ipd';
  else if (input.encounterType === 'emergency') seqKey = 'emergency';
  else if (input.encounterType === 'daycare') seqKey = 'daycare';

  const encounterNo = await getNextSequenceNumber(hospitalId, seqKey);

  // 2. Compute patient's nth visit number
  const visitCount = await prisma.encounter.count({
    where: { hospitalId, patientId: input.patientId },
  });
  const visitNumber = visitCount + 1;

  // 3. Compute daily doctor token if applicable
  let tokenNo: number | undefined;
  if (input.doctorUserId && (input.encounterType === 'opd' || input.encounterType === 'teleconsult')) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const todayTokens = await prisma.encounter.count({
      where: {
        hospitalId,
        doctorUserId: input.doctorUserId,
        createdAt: { gte: today, lt: tomorrow },
        tokenNo: { not: null },
      },
    });
    tokenNo = todayTokens + 1;
  }

  const initialStatus = input.scheduledAt && !input.queueStatus ? 'booked' : 'open';
  const initialQueueStatus = input.queueStatus ?? (input.scheduledAt ? 'booked' : 'waiting');

  const encounter = await prisma.encounter.create({
    data: {
      hospitalId,
      branchId: input.branchId ?? null,
      patientId: input.patientId,
      encounterType: input.encounterType,
      encounterNo,
      visitNumber,
      visitKind: input.visitKind ?? (visitNumber === 1 ? 'new' : 'follow_up'),
      departmentId: input.departmentId ?? null,
      doctorUserId: input.doctorUserId ?? null,
      careTeam: input.careTeam ?? [],
      parentEncounterId: input.parentEncounterId ?? null,
      seriesId: input.seriesId ?? null,
      scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
      slotMinutes: input.slotMinutes ?? null,
      channel: input.channel ?? 'front_desk',
      arrivedAt: input.scheduledAt ? null : new Date(),
      tokenNo: tokenNo ?? null,
      priority: input.priority ?? 'routine',
      queueStatus: initialQueueStatus,
      triageLevel: input.triageLevel ?? null,
      mlc: input.mlc ?? false,
      mlcNo: input.mlcNo ?? null,
      preAlert: input.preAlert ?? undefined,
      payer: input.payer ?? { type: 'cash' },
      referral: input.referral ?? {},
      admission: input.admission ?? {},
      currentBedId: input.currentBedId ?? null,
      admittedAt: input.encounterType === 'ipd' ? new Date() : null,
      status: initialStatus,
      createdBy: actorId ?? null,
      updatedBy: actorId ?? null,
    },
    include: {
      patient: {
        select: { id: true, patientNo: true, fullName: true, mobile: true, gender: true, dob: true },
      },
      doctorUser: {
        select: { id: true, name: true, employeeCode: true, departmentId: true },
      },
      department: {
        select: { id: true, code: true, name: true },
      },
    },
  });

  await audit({
    userId: actorId ?? 'system',
    hospitalId,
    action: 'hospital.encounter.created',
    module: input.encounterType === 'ipd' ? 'ipd' : 'opd',
    entityId: encounter.id,
    newValues: {
      encounterNo: encounter.encounterNo,
      type: encounter.encounterType,
      patientNo: encounter.patient.patientNo,
      tokenNo: encounter.tokenNo,
    },
  });

  return encounter;
}

/**
 * Retrieves a single encounter by ID
 */
export async function getEncounterByIdCore(hospitalId: string, id: string) {
  return prisma.encounter.findFirstOrThrow({
    where: { id, hospitalId },
    include: {
      patient: true,
      doctorUser: { select: { id: true, name: true, email: true, employeeCode: true } },
      department: true,
      currentBed: true,
      locations: {
        include: { bed: true },
        orderBy: { reservedAt: 'desc' },
      },
    },
  });
}

/**
 * Updates status and queue status of an encounter
 */
export async function updateEncounterStatusCore(
  hospitalId: string,
  id: string,
  data: {
    status?: string;
    queueStatus?: string;
    cancelReason?: string;
    arrivedAt?: Date;
    dischargedAt?: Date;
    discharge?: Record<string, any>;
  },
  actorId?: string,
) {
  const existing = await prisma.encounter.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const updated = await prisma.encounter.update({
    where: { id },
    data: {
      status: data.status ?? existing.status,
      queueStatus: data.queueStatus ?? existing.queueStatus,
      cancelReason: data.cancelReason ?? existing.cancelReason,
      arrivedAt: data.arrivedAt ?? existing.arrivedAt,
      dischargedAt: data.dischargedAt ?? existing.dischargedAt,
      discharge: (data.discharge ? { ...(existing.discharge as object), ...data.discharge } : existing.discharge) as any,
      updatedBy: actorId ?? null,
    },
  });

  await audit({
    userId: actorId ?? 'system',
    hospitalId,
    action: 'hospital.encounter.status_updated',
    module: existing.encounterType === 'ipd' ? 'ipd' : 'opd',
    entityId: id,
    oldValues: { status: existing.status, queueStatus: existing.queueStatus },
    newValues: { status: updated.status, queueStatus: updated.queueStatus },
  });

  return updated;
}

/**
 * Lists encounters with branch and date filters
 */
export async function listEncountersCore(
  hospitalId: string,
  query: {
    encounterType?: string;
    status?: string;
    patientId?: string;
    doctorUserId?: string;
    departmentId?: string;
    branchId?: string;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  },
) {
  const page = query.page ?? 1;
  const limit = Math.min(query.limit ?? 20, 100);
  const skip = (page - 1) * limit;

  const where: any = { hospitalId };

  if (query.encounterType) where.encounterType = query.encounterType;
  if (query.status && query.status !== 'all') where.status = query.status;
  if (query.patientId) where.patientId = query.patientId;
  if (query.doctorUserId) where.doctorUserId = query.doctorUserId;
  if (query.departmentId) where.departmentId = query.departmentId;
  if (query.branchId) where.branchId = query.branchId;

  if (query.fromDate || query.toDate) {
    where.createdAt = {};
    if (query.fromDate) where.createdAt.gte = new Date(query.fromDate);
    if (query.toDate) where.createdAt.lte = new Date(`${query.toDate}T23:59:59.999Z`);
  }

  const [total, items] = await Promise.all([
    prisma.encounter.count({ where }),
    prisma.encounter.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        patient: { select: { id: true, patientNo: true, fullName: true, mobile: true, gender: true, flags: true } },
        doctorUser: { select: { id: true, name: true, employeeCode: true } },
        department: { select: { id: true, code: true, name: true } },
        currentBed: { select: { id: true, code: true, name: true } },
      },
    }),
  ]);

  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Retrieves the live queue for a specific doctor on a given date
 */
export async function listDoctorQueueCore(
  hospitalId: string,
  doctorUserId: string,
  dateStr?: string,
) {
  const targetDate = dateStr ? new Date(dateStr) : new Date();
  const startOfDay = new Date(targetDate);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(targetDate);
  endOfDay.setHours(23, 59, 59, 999);

  return prisma.encounter.findMany({
    where: {
      hospitalId,
      doctorUserId,
      encounterType: { in: ['opd', 'teleconsult'] },
      status: { notIn: ['cancelled', 'merged'] },
      createdAt: { gte: startOfDay, lte: endOfDay },
    },
    orderBy: [
      { priority: 'desc' },
      { tokenNo: 'asc' },
    ],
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
    },
  });
}

/**
 * Retrieves the public queue display feed with masked patient names (Module 4)
 */
export async function getPublicQueueDisplayCore(hospitalId: string, departmentId: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const visits = await prisma.encounter.findMany({
    where: {
      hospitalId,
      departmentId,
      encounterType: 'opd',
      status: 'open',
      queueStatus: { in: ['waiting', 'with_doctor', 'vitals_done'] },
      createdAt: { gte: today },
    },
    orderBy: [{ tokenNo: 'asc' }],
    include: {
      patient: { select: { fullName: true, flags: true } },
      doctorUser: { select: { name: true } },
    },
  });

  return visits.map((v) => {
    // Mask patient name for public screen: John Doe -> J*** D**
    const isVip = v.patient.flags.includes('vip');
    const maskedName = isVip
      ? 'PATIENT'
      : v.patient.fullName
          .split(' ')
          .map((part) => (part.length > 1 ? `${part[0]}${'*'.repeat(part.length - 1)}` : '*'))
          .join(' ');

    return {
      tokenNo: v.tokenNo,
      maskedName,
      doctorName: v.doctorUser?.name ?? 'Consultant',
      queueStatus: v.queueStatus,
    };
  });
}
