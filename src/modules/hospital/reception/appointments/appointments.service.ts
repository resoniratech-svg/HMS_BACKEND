import { prisma } from '../../../../db/prisma';
import { createEncounterCore, updateEncounterStatusCore } from '../../core/encounters.core';
import { audit } from '../../../../utils/audit';
import { randomUUID } from 'crypto';

const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

/**
 * Calculates start and end of day in Date objects
 */
function getDayBounds(dateStr: string) {
  const start = new Date(`${dateStr}T00:00:00.000Z`);
  const end = new Date(`${dateStr}T23:59:59.999Z`);
  return { start, end };
}

/**
 * Generates slot intervals in HH:mm between start and end
 */
function generateTimeSlots(start: string, end: string, stepMinutes: number, breaks: Array<{ start: string; end: string }> = []) {
  const slots: string[] = [];
  const [startH, startM] = start.split(':').map(Number);
  const [endH, endM] = end.split(':').map(Number);

  let current = startH * 60 + startM;
  const finish = endH * 60 + endM;

  while (current + stepMinutes <= finish) {
    const slotH = Math.floor(current / 60);
    const slotM = current % 60;
    const timeStr = `${String(slotH).padStart(2, '0')}:${String(slotM).padStart(2, '0')}`;

    // Check if slot falls in any break window
    const isInBreak = breaks.some((b) => {
      const [bStartH, bStartM] = b.start.split(':').map(Number);
      const [bEndH, bEndM] = b.end.split(':').map(Number);
      const bStartMin = bStartH * 60 + bStartM;
      const bEndMin = bEndH * 60 + bEndM;
      return current >= bStartMin && current < bEndMin;
    });

    if (!isInBreak) {
      slots.push(timeStr);
    }
    current += stepMinutes;
  }

  return slots;
}

/**
 * Retrieves doctor slots for a given date based on doctor profile OPD schedule (Module 3)
 */
export async function getDoctorSlots(hospitalId: string, doctorId: string, dateStr: string) {
  const doctor = await prisma.user.findFirstOrThrow({
    where: { id: doctorId, hospitalId, status: 'active' },
    select: {
      id: true,
      name: true,
      departmentId: true,
      department: { select: { id: true, name: true, code: true } },
      profile: true,
    },
  });

  const targetDate = new Date(`${dateStr}T00:00:00.000Z`);
  const dayName = DAYS_OF_WEEK[targetDate.getUTCDay()];

  const profile = (doctor.profile as Record<string, any>) || {};
  const opdSchedule = (profile.doctor?.opd_schedule as Array<any>) || [];

  const daySchedules = opdSchedule.filter((s) => s.day === dayName);

  // Fetch booked appointments for this doctor on target date
  const { start, end } = getDayBounds(dateStr);
  const bookedEncounters = await prisma.encounter.findMany({
    where: {
      hospitalId,
      doctorUserId: doctorId,
      scheduledAt: { gte: start, lte: end },
      status: { notIn: ['cancelled'] },
    },
    select: {
      id: true,
      encounterNo: true,
      scheduledAt: true,
      status: true,
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
    },
  });

  const bookedMap = new Map<string, any>();
  for (const b of bookedEncounters) {
    if (b.scheduledAt) {
      const timeKey = b.scheduledAt.toISOString().slice(11, 16);
      bookedMap.set(timeKey, b);
    }
  }

  const generatedSlots: Array<{
    time: string;
    room?: string;
    available: boolean;
    appointment?: any;
  }> = [];

  for (const sched of daySchedules) {
    const times = generateTimeSlots(sched.start, sched.end, sched.slot_minutes ?? 15, sched.breaks ?? []);
    for (const t of times) {
      const booked = bookedMap.get(t);
      generatedSlots.push({
        time: t,
        room: sched.room,
        available: !booked,
        appointment: booked
          ? {
              id: booked.id,
              encounterNo: booked.encounterNo,
              patientName: booked.patient.fullName,
              patientNo: booked.patient.patientNo,
              status: booked.status,
            }
          : undefined,
      });
    }
  }

  return {
    doctor: {
      id: doctor.id,
      name: doctor.name,
      department: doctor.department,
    },
    date: dateStr,
    day: dayName,
    slots: generatedSlots,
    totalSlots: generatedSlots.length,
    availableSlots: generatedSlots.filter((s) => s.available).length,
    bookedSlots: generatedSlots.filter((s) => !s.available).length,
  };
}

/**
 * Checks free follow-up window eligibility (Module 3)
 */
export async function checkFreeFollowUpEligibility(
  hospitalId: string,
  patientId: string,
  doctorId: string,
) {
  // 1. Get hospital settings for free follow up days (default 7 days)
  const setting = await prisma.hospitalSetting.findFirst({
    where: { hospitalId, section: 'billing' },
  });
  const billingConfig = (setting?.value as Record<string, any>) || {};
  const freeDays = Number(billingConfig.free_follow_up_days ?? 7);

  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - freeDays);

  // 2. Find last encounter with this doctor
  const lastEncounter = await prisma.encounter.findFirst({
    where: {
      hospitalId,
      patientId,
      doctorUserId: doctorId,
      encounterType: 'opd',
      status: { notIn: ['cancelled'] },
      createdAt: { gte: cutoff },
    },
    orderBy: { createdAt: 'desc' },
    select: { id: true, encounterNo: true, createdAt: true, visitKind: true },
  });

  if (!lastEncounter) {
    return {
      eligible: false,
      message: `No consultation found within the free follow-up window (${freeDays} days).`,
      freeFollowUpDays: freeDays,
    };
  }

  const daysPassed = Math.floor((Date.now() - new Date(lastEncounter.createdAt).getTime()) / (1000 * 60 * 60 * 24));
  const daysRemaining = Math.max(0, freeDays - daysPassed);

  return {
    eligible: true,
    freeFollowUpDays: freeDays,
    daysRemaining,
    lastEncounterNo: lastEncounter.encounterNo,
    lastEncounterDate: lastEncounter.createdAt,
  };
}

/**
 * Books an appointment (Module 3)
 */
export async function bookAppointment(
  hospitalId: string,
  input: {
    patientId: string;
    doctorId: string;
    departmentId?: string | null;
    branchId?: string | null;
    date: string;
    time: string;
    slotMinutes?: number;
    visitKind?: 'new' | 'follow_up' | 'free_follow_up';
    channel?: string;
    priority?: string;
    overrideOverbook?: boolean;
    notes?: string;
    payer?: Record<string, any>;
    referral?: Record<string, any>;
  },
  actorId: string,
) {
  // 1. Verify doctor belongs to hospital
  const doctor = await prisma.user.findFirstOrThrow({
    where: { id: input.doctorId, hospitalId, status: 'active' },
    select: { id: true, name: true, departmentId: true },
  });

  // 2. If free follow-up, enforce free follow-up rule
  if (input.visitKind === 'free_follow_up') {
    const eligibility = await checkFreeFollowUpEligibility(hospitalId, input.patientId, input.doctorId);
    if (!eligibility.eligible) {
      const err: any = new Error(eligibility.message);
      err.code = 'FREE_FOLLOW_UP_INELIGIBLE';
      err.status = 422;
      throw err;
    }
  }

  // 3. Check for existing booking at requested slot
  const slotDate = new Date(`${input.date}T${input.time}:00.000Z`);
  const existingBookings = await prisma.encounter.count({
    where: {
      hospitalId,
      doctorUserId: input.doctorId,
      scheduledAt: slotDate,
      status: { notIn: ['cancelled'] },
    },
  });

  if (existingBookings > 0 && !input.overrideOverbook) {
    const err: any = new Error(`Slot ${input.time} on ${input.date} is already booked. Enable override to overbook.`);
    err.code = 'SLOT_ALREADY_BOOKED';
    err.status = 409;
    err.details = { existingBookings, slot: input.time, date: input.date };
    throw err;
  }

  // 4. Generate teleconsult meeting link if teleconsult channel
  let careTeam: Array<Record<string, any>> = [];
  if (input.channel === 'teleconsult') {
    const roomId = randomUUID();
    careTeam = [{
      role: 'teleconsult_host',
      meetingUrl: `https://teleconsult.hospital.local/room/${roomId}`,
      roomId,
    }];
  }

  // 5. Create appointment encounter
  const encounter = await createEncounterCore(
    hospitalId,
    {
      patientId: input.patientId,
      encounterType: 'opd',
      branchId: input.branchId,
      departmentId: input.departmentId ?? doctor.departmentId,
      doctorUserId: input.doctorId,
      visitKind: input.visitKind ?? 'new',
      scheduledAt: slotDate.toISOString(),
      slotMinutes: input.slotMinutes ?? 15,
      channel: input.channel ?? 'front_desk',
      priority: input.priority ?? 'routine',
      queueStatus: 'booked',
      payer: input.payer,
      referral: input.referral,
      careTeam,
    },
    actorId,
  );

  return encounter;
}

/**
 * Reschedules an appointment to a new date/time (Module 3)
 */
export async function rescheduleAppointment(
  hospitalId: string,
  appointmentId: string,
  input: {
    date: string;
    time: string;
    reason: string;
    overrideOverbook?: boolean;
  },
  actorId: string,
) {
  const existing = await prisma.encounter.findFirstOrThrow({
    where: { id: appointmentId, hospitalId },
  });

  if (['completed', 'cancelled'].includes(existing.status)) {
    const err: any = new Error(`Cannot reschedule appointment with status ${existing.status}`);
    err.code = 'INVALID_APPOINTMENT_STATUS';
    err.status = 422;
    throw err;
  }

  const newSlotDate = new Date(`${input.date}T${input.time}:00.000Z`);

  if (!input.overrideOverbook && existing.doctorUserId) {
    const conflict = await prisma.encounter.count({
      where: {
        hospitalId,
        doctorUserId: existing.doctorUserId,
        scheduledAt: newSlotDate,
        id: { not: existing.id },
        status: { notIn: ['cancelled'] },
      },
    });

    if (conflict > 0) {
      const err: any = new Error(`Target slot ${input.time} on ${input.date} is already booked.`);
      err.code = 'SLOT_ALREADY_BOOKED';
      err.status = 409;
      throw err;
    }
  }

  const oldScheduled = existing.scheduledAt?.toISOString();

  const updated = await prisma.encounter.update({
    where: { id: existing.id },
    data: {
      scheduledAt: newSlotDate,
      status: 'booked',
      queueStatus: 'booked',
      updatedBy: actorId,
    },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
      doctorUser: { select: { id: true, name: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.appointment.rescheduled',
    module: 'opd',
    entityId: existing.id,
    oldValues: { scheduledAt: oldScheduled },
    newValues: { scheduledAt: newSlotDate.toISOString(), reason: input.reason },
  });

  return updated;
}

/**
 * Cancels an appointment with reason (Module 3)
 */
export async function cancelAppointment(
  hospitalId: string,
  appointmentId: string,
  input: { reason: string; notes?: string },
  actorId: string,
) {
  const existing = await prisma.encounter.findFirstOrThrow({
    where: { id: appointmentId, hospitalId },
  });

  if (existing.status === 'cancelled') {
    return existing;
  }

  const cancelReasonStr = `${input.reason}${input.notes ? `: ${input.notes}` : ''}`;

  const updated = await updateEncounterStatusCore(
    hospitalId,
    appointmentId,
    {
      status: 'cancelled',
      queueStatus: 'cancelled',
      cancelReason: cancelReasonStr,
    },
    actorId,
  );

  return updated;
}

/**
 * Marks appointment as arrived and issues queue token (Module 3 & Module 4)
 */
export async function markAppointmentArrived(
  hospitalId: string,
  appointmentId: string,
  input: { counterRoom?: string; priority?: string },
  actorId: string,
) {
  const existing = await prisma.encounter.findFirstOrThrow({
    where: { id: appointmentId, hospitalId },
    include: {
      doctorUser: { select: { id: true, name: true } },
      patient: { select: { id: true, patientNo: true, fullName: true, flags: true } },
    },
  });

  if (existing.status === 'cancelled') {
    const err: any = new Error('Cannot mark a cancelled appointment as arrived');
    err.code = 'APPOINTMENT_CANCELLED';
    err.status = 422;
    throw err;
  }

  // Calculate daily doctor sequence token
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const existingTokens = await prisma.encounter.count({
    where: {
      hospitalId,
      doctorUserId: existing.doctorUserId,
      tokenNo: { not: null },
      createdAt: { gte: today, lt: tomorrow },
    },
  });

  const nextToken = existingTokens + 1;

  const updated = await prisma.encounter.update({
    where: { id: existing.id },
    data: {
      arrivedAt: new Date(),
      status: 'open',
      queueStatus: 'waiting',
      tokenNo: nextToken,
      priority: input.priority ?? existing.priority ?? 'routine',
      updatedBy: actorId,
    },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, flags: true } },
      doctorUser: { select: { id: true, name: true, employeeCode: true } },
      department: { select: { id: true, code: true, name: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.appointment.arrived',
    module: 'opd',
    entityId: existing.id,
    newValues: { tokenNo: nextToken, queueStatus: 'waiting', counterRoom: input.counterRoom },
  });

  return updated;
}

/**
 * Lists appointments with filters
 */
export async function listAppointments(
  hospitalId: string,
  query: {
    doctorId?: string;
    departmentId?: string;
    patientId?: string;
    branchId?: string;
    date?: string;
    fromDate?: string;
    toDate?: string;
    status?: string;
    channel?: string;
    page?: number;
    limit?: number;
  },
) {
  const page = query.page ?? 1;
  const limit = Math.min(query.limit ?? 20, 100);
  const skip = (page - 1) * limit;

  const where: any = {
    hospitalId,
    encounterType: 'opd',
  };

  if (query.doctorId) where.doctorUserId = query.doctorId;
  if (query.departmentId) where.departmentId = query.departmentId;
  if (query.patientId) where.patientId = query.patientId;
  if (query.branchId) where.branchId = query.branchId;
  if (query.status && query.status !== 'all') where.status = query.status;
  if (query.channel) where.channel = query.channel;

  if (query.date) {
    const { start, end } = getDayBounds(query.date);
    where.scheduledAt = { gte: start, lte: end };
  } else if (query.fromDate || query.toDate) {
    where.scheduledAt = {};
    if (query.fromDate) where.scheduledAt.gte = new Date(`${query.fromDate}T00:00:00.000Z`);
    if (query.toDate) where.scheduledAt.lte = new Date(`${query.toDate}T23:59:59.999Z`);
  }

  const [total, items] = await Promise.all([
    prisma.encounter.count({ where }),
    prisma.encounter.findMany({
      where,
      skip,
      take: limit,
      orderBy: { scheduledAt: 'asc' },
      include: {
        patient: { select: { id: true, patientNo: true, fullName: true, mobile: true, gender: true, flags: true } },
        doctorUser: { select: { id: true, name: true, employeeCode: true } },
        department: { select: { id: true, code: true, name: true } },
      },
    }),
  ]);

  return {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    items,
  };
}

/**
 * Returns appointment reminder candidates (defaults to tomorrow) (Module 3)
 */
export async function getAppointmentReminders(
  hospitalId: string,
  query: { date?: string; doctorId?: string },
) {
  let targetDate = query.date;
  if (!targetDate) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    targetDate = tomorrow.toISOString().split('T')[0];
  }

  const { start, end } = getDayBounds(targetDate);

  const where: any = {
    hospitalId,
    scheduledAt: { gte: start, lte: end },
    status: 'booked',
  };

  if (query.doctorId) where.doctorUserId = query.doctorId;

  const appointments = await prisma.encounter.findMany({
    where,
    orderBy: { scheduledAt: 'asc' },
    select: {
      id: true,
      encounterNo: true,
      scheduledAt: true,
      slotMinutes: true,
      channel: true,
      patient: {
        select: { id: true, patientNo: true, fullName: true, mobile: true },
      },
      doctorUser: {
        select: { id: true, name: true },
      },
      department: {
        select: { id: true, name: true },
      },
    },
  });

  return {
    date: targetDate,
    count: appointments.length,
    items: appointments,
  };
}
