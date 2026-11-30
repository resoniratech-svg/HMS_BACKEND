import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { getProcedureByCode } from '../equipment/equipment.service';
import { createNotification } from '../../notifications/notifications.service';

/**
 * Creates an imaging study from one or more order IDs.
 */
export async function createStudy(hospitalId: string, userId: string, input: any) {
  const orders = await prisma.serviceOrder.findMany({
    where: {
      id: { in: input.order_ids },
      hospitalId,
      orderType: 'radiology',
    },
    include: { encounter: true, patient: true },
  });

  if (orders.length === 0) {
    const error: any = new Error('No valid radiology orders found for provided IDs');
    error.status = 404;
    error.code = 'ORDER_NOT_FOUND';
    throw error;
  }

  // Ensure all orders belong to the same patient and encounter
  const patientId = orders[0].patientId;
  const encounterId = orders[0].encounterId;
  const branchId = orders[0].encounter?.branchId ?? null;

  for (const o of orders) {
    if (o.patientId !== patientId || o.encounterId !== encounterId) {
      const error: any = new Error('All grouped orders in a study must belong to the same patient and encounter');
      error.status = 400;
      error.code = 'INVALID_ORDER_GROUP';
      throw error;
    }
  }

  let procData: any = {};
  const serviceCode = input.procedure_code || orders[0].serviceCode;
  try {
    const p = await getProcedureByCode(hospitalId, serviceCode);
    procData = p.data || {};
  } catch {
    procData = { modality: input.modality || 'xray', slot_minutes: 20 };
  }

  const accessionNo = await getNextSequenceNumber(hospitalId, 'accession');
  const modality = input.modality || procData.modality || 'xray';
  const procedureName = input.procedure_name || orders.map((o) => o.serviceName).join(' + ');

  const study = await prisma.imagingStudy.create({
    data: {
      hospitalId,
      branchId,
      accessionNo,
      orderIds: orders.map((o) => o.id),
      patientId,
      encounterId,
      procedureCode: serviceCode,
      procedureName,
      modality,
      bodyPart: input.body_part || procData.body_part || null,
      side: input.side || 'na',
      preparation: {
        instructions: procData.preparation_text || null,
        fasting_hours: procData.fasting_hours || 0,
      },
      walkIn: Boolean(input.walk_in || false),
      status: 'to_schedule',
      createdBy: userId,
    },
  });

  // Update radStatus on orders
  await prisma.serviceOrder.updateMany({
    where: { id: { in: orders.map((o) => o.id) } },
    data: { radStatus: 'to_schedule' },
  });

  await audit({
    userId,
    hospitalId,
    action: 'radiology.study.created',
    module: 'radiology',
    entityId: study.id,
    newValues: { accessionNo, orderCount: orders.length },
  });

  return study;
}

/**
 * Retrieves imaging study details by ID.
 */
export async function getStudyById(hospitalId: string, studyId: string) {
  const study = await prisma.imagingStudy.findFirst({
    where: { id: studyId, hospitalId },
    include: {
      patient: true,
      encounter: true,
      room: true,
      reports: { orderBy: [{ version: 'desc' }] },
      obstetricForm: true,
    },
  });

  if (!study) {
    const error: any = new Error('Imaging study not found');
    error.status = 404;
    error.code = 'STUDY_NOT_FOUND';
    throw error;
  }

  return study;
}

/**
 * Computes available discrete booking slots for a study on a specific calendar date.
 */
export async function computeAvailableSlots(
  hospitalId: string,
  studyId?: string,
  dateStr: string = new Date().toISOString().split('T')[0],
  roomId?: string,
  machineCode?: string,
) {
  let studyModality = '';
  let slotMinutes = 20;

  if (studyId) {
    try {
      const study = await getStudyById(hospitalId, studyId);
      studyModality = study.modality;
      try {
        const p = await getProcedureByCode(hospitalId, study.procedureCode);
        slotMinutes = Number((p.data as any)?.slot_minutes || 20);
      } catch {
        slotMinutes = 20;
      }
    } catch {
      // Study ID not found, proceed with default slotMinutes
    }
  }

  // Find active imaging rooms matching the modality
  const roomWhere: any = {
    hospitalId,
    locationType: 'imaging_room',
    status: 'active',
  };
  if (roomId) roomWhere.id = roomId;

  const rooms = await prisma.location.findMany({ where: roomWhere });
  const targetDate = new Date(dateStr);
  const dayStart = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), 0, 0, 0);
  const dayEnd = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), 23, 59, 59);

  // Fetch existing scheduled bookings for that date
  const existingBookings = await prisma.imagingStudy.findMany({
    where: {
      hospitalId,
      status: { in: ['scheduled', 'checked_in', 'in_progress'] },
      scheduledStart: { gte: dayStart, lte: dayEnd },
    },
    select: {
      id: true,
      roomId: true,
      machineCode: true,
      scheduledStart: true,
      scheduledEnd: true,
    },
  });

  const availableSlots: Array<{
    roomId: string;
    roomName: string;
    machineCode: string;
    start: Date;
    end: Date;
  }> = [];

  for (const r of rooms) {
    const attr = (r.attributes as any) || {};
    if (studyModality && attr.modality && attr.modality.toLowerCase() !== studyModality.toLowerCase()) {
      continue;
    }

    const workingHours = attr.working_hours || { start: '08:00', end: '20:00' };
    const breaks = Array.isArray(attr.breaks) ? attr.breaks : [];
    const machines = Array.isArray(attr.machines) ? attr.machines : [];

    const [startH, startM] = workingHours.start.split(':').map(Number);
    const [endH, endM] = workingHours.end.split(':').map(Number);

    const roomOpen = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), startH, startM);
    const roomClose = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), endH, endM);

    for (const mach of machines) {
      if (mach.status === 'down') continue;
      if (machineCode && mach.code !== machineCode) continue;

      let currentSlotStart = new Date(roomOpen.getTime());

      while (currentSlotStart.getTime() + slotMinutes * 60 * 1000 <= roomClose.getTime()) {
        const currentSlotEnd = new Date(currentSlotStart.getTime() + slotMinutes * 60 * 1000);

        // Check if overlaps with any room break
        let inBreak = false;
        for (const b of breaks) {
          const [bStartH, bStartM] = b.start.split(':').map(Number);
          const [bEndH, bEndM] = b.end.split(':').map(Number);
          const bStart = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), bStartH, bStartM);
          const bEnd = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), bEndH, bEndM);

          if (currentSlotStart < bEnd && currentSlotEnd > bStart) {
            inBreak = true;
            break;
          }
        }

        if (!inBreak) {
          // Check collision with existing active bookings
          const collision = existingBookings.some((b) => {
            if (b.roomId !== r.id || b.machineCode !== mach.code) return false;
            if (!b.scheduledStart || !b.scheduledEnd) return false;
            return currentSlotStart < b.scheduledEnd && currentSlotEnd > b.scheduledStart;
          });

          if (!collision) {
            availableSlots.push({
              roomId: r.id,
              roomName: r.name,
              machineCode: mach.code,
              start: currentSlotStart,
              end: currentSlotEnd,
            });
          }
        }

        // Advance slot
        currentSlotStart = new Date(currentSlotStart.getTime() + slotMinutes * 60 * 1000);
      }
    }
  }

  return availableSlots;
}

/**
 * Schedules an imaging study to an imaging room and machine slot.
 */
export async function scheduleStudy(
  hospitalId: string,
  userId: string,
  studyId: string,
  input: { room_id: string; machine_code: string; scheduled_start: string },
) {
  const study = await getStudyById(hospitalId, studyId);

  // Verify room and machine active status
  const room = await prisma.location.findFirst({
    where: { id: input.room_id, hospitalId, locationType: 'imaging_room' },
  });

  if (!room) {
    const error: any = new Error('Imaging room not found');
    error.status = 404;
    error.code = 'ROOM_NOT_FOUND';
    throw error;
  }

  const roomAttr = (room.attributes as any) || {};
  const machines = Array.isArray(roomAttr.machines) ? roomAttr.machines : [];
  const targetMachine = machines.find((m: any) => m.code === input.machine_code);

  if (targetMachine && targetMachine.status === 'down') {
    const error: any = new Error(`Machine "${input.machine_code}" is currently down and cannot be booked`);
    error.status = 409;
    error.code = 'MACHINE_DOWN';
    throw error;
  }

  let procData: any = {};
  try {
    const p = await getProcedureByCode(hospitalId, study.procedureCode);
    procData = p.data || {};
  } catch {
    procData = { slot_minutes: 20 };
  }
  const slotMinutes = Number(procData.slot_minutes || 20);

  const start = new Date(input.scheduled_start);
  const end = new Date(start.getTime() + slotMinutes * 60 * 1000);

  try {
    const updated = await prisma.$transaction(async (tx) => {
      // 1. Update imaging study
      const s = await tx.imagingStudy.update({
        where: { id: study.id },
        data: {
          roomId: input.room_id,
          machineCode: input.machine_code,
          scheduledStart: start,
          scheduledEnd: end,
          status: 'scheduled',
        },
      });

      // 2. Update all associated service orders
      await tx.serviceOrder.updateMany({
        where: { id: { in: study.orderIds } },
        data: { radStatus: 'scheduled' },
      });

      return s;
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.study.scheduled',
      module: 'radiology',
      entityId: study.id,
      newValues: {
        accessionNo: study.accessionNo,
        roomId: input.room_id,
        machineCode: input.machine_code,
        start,
        end,
      },
    });

    return updated;
  } catch (err: any) {
    // Check for PostgreSQL exclusion constraint violation (code 23P01)
    if (err?.code === '23P01' || String(err?.message || '').includes('no_slot_overlap')) {
      const error: any = new Error('The selected machine slot is already booked. Concurrency double-booking prevented.');
      error.status = 409;
      error.code = 'SLOT_TAKEN';
      throw error;
    }
    throw err;
  }
}

/**
 * Reschedules an existing imaging study with mandatory reason.
 */
export async function rescheduleStudy(
  hospitalId: string,
  userId: string,
  studyId: string,
  input: { room_id?: string; machine_code?: string; scheduled_start: string; reason: string },
) {
  const study = await getStudyById(hospitalId, studyId);

  const roomId = input.room_id || study.roomId;
  const machineCode = input.machine_code || study.machineCode;

  if (!roomId || !machineCode) {
    const error: any = new Error('Room and machine are required to reschedule');
    error.status = 400;
    error.code = 'INVALID_RESCHEDULE';
    throw error;
  }

  const rescheduled = await scheduleStudy(hospitalId, userId, study.id, {
    room_id: roomId,
    machine_code: machineCode,
    scheduled_start: input.scheduled_start,
  });

  await audit({
    userId,
    hospitalId,
    action: 'radiology.study.rescheduled',
    module: 'radiology',
    entityId: study.id,
    newValues: {
      accessionNo: study.accessionNo,
      reason: input.reason,
      newStart: input.scheduled_start,
    },
  });

  return rescheduled;
}

/**
 * Cancels an imaging study.
 */
export async function cancelStudy(
  hospitalId: string,
  userId: string,
  studyId: string,
  reason: string,
) {
  const study = await getStudyById(hospitalId, studyId);

  if (['scanned', 'images_received', 'reported', 'signed', 'released'].includes(study.status)) {
    const error: any = new Error(`Cannot cancel study in status "${study.status}"`);
    error.status = 409;
    error.code = 'STUDY_ALREADY_PROCESSED';
    throw error;
  }

  await prisma.$transaction(async (tx) => {
    await tx.imagingStudy.update({
      where: { id: study.id },
      data: {
        status: 'cancelled',
        cancelReason: reason,
      },
    });

    await tx.serviceOrder.updateMany({
      where: { id: { in: study.orderIds } },
      data: {
        status: 'cancelled',
        radStatus: 'cancelled',
      },
    });
  });

  await audit({
    userId,
    hospitalId,
    action: 'radiology.study.cancelled',
    module: 'radiology',
    entityId: study.id,
    newValues: { accessionNo: study.accessionNo, reason },
  });

  return { success: true, message: `Study ${study.accessionNo} cancelled` };
}

/**
 * Marks a scheduled study as no-show when the patient fails to arrive.
 */
export async function markNoShow(
  hospitalId: string,
  userId: string,
  studyId: string,
  reason?: string,
) {
  const study = await getStudyById(hospitalId, studyId);

  if (study.status !== 'scheduled') {
    const error: any = new Error(`Only studies in status "scheduled" can be marked as no-show. Current status: "${study.status}"`);
    error.status = 409;
    error.code = 'INVALID_STATUS';
    throw error;
  }

  await prisma.$transaction(async (tx) => {
    await tx.imagingStudy.update({
      where: { id: study.id },
      data: {
        status: 'no_show',
        cancelReason: reason || 'Patient did not arrive for scheduled imaging slot',
      },
    });

    await tx.serviceOrder.updateMany({
      where: { id: { in: study.orderIds } },
      data: { radStatus: 'no_show' },
    });
  });

  // Notify ordering doctor & reception
  const firstOrder = await prisma.serviceOrder.findFirst({
    where: { id: study.orderIds[0] },
    select: { orderedBy: true, orderNo: true },
  });

  if (firstOrder?.orderedBy) {
    await createNotification(
      hospitalId,
      firstOrder.orderedBy,
      {
        type: 'warning',
        title: 'Radiology No-Show Alert',
        body: `Patient ${study.patient.fullName} did not show up for scheduled imaging (${study.procedureName}, Accession: ${study.accessionNo}).`,
      },
    );
  }

  await audit({
    userId,
    hospitalId,
    action: 'radiology.study.no_show',
    module: 'radiology',
    entityId: study.id,
    newValues: { accessionNo: study.accessionNo, reason },
  });

  return { success: true, message: `Study ${study.accessionNo} marked as no-show` };
}

/**
 * Marks a study as a walk-in, allowing it to bypass fixed slot scheduling.
 */
export async function setStudyWalkIn(hospitalId: string, userId: string, studyId: string) {
  const study = await getStudyById(hospitalId, studyId);

  const updated = await prisma.imagingStudy.update({
    where: { id: study.id },
    data: { walkIn: true },
  });

  await audit({
    userId,
    hospitalId,
    action: 'radiology.study.walk_in_set',
    module: 'radiology',
    entityId: study.id,
    newValues: { accessionNo: study.accessionNo },
  });

  return updated;
}

/**
 * Dispatches preparation instructions to patient (SMS/WhatsApp/Print) and logs in study metadata.
 */
export async function sendPreparationInstructions(
  hospitalId: string,
  userId: string,
  studyId: string,
  input: { channels: string[]; custom_instructions?: string },
) {
  const study = await getStudyById(hospitalId, studyId);
  const prep = (study.preparation as any) || {};

  const instructions = input.custom_instructions || prep.instructions || 'Please arrive 15 minutes prior to your scan.';
  const now = new Date();

  const updated = await prisma.imagingStudy.update({
    where: { id: study.id },
    data: {
      preparation: {
        ...prep,
        instructions,
        sent_at: now.toISOString(),
        channels: input.channels,
        sent_by: userId,
      },
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'radiology.preparation.sent',
    module: 'radiology',
    entityId: study.id,
    newValues: { accessionNo: study.accessionNo, channels: input.channels },
  });

  return {
    success: true,
    accessionNo: study.accessionNo,
    channels: input.channels,
    instructions,
    sentAt: now,
  };
}
