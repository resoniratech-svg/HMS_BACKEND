import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';

/**
 * End-of-Day 23:55 IST Appointment No-Show Marker:
 * - Scans all booked or waiting OPD consultations scheduled on or before today
 * - Automatically transitions unattended appointments to queue_status = 'no_show'
 * - Records audit trace
 */
export async function runReceptionNoShowMarker(): Promise<Record<string, number>> {
  const now = new Date();

  const unattendedAppointments = await prisma.encounter.findMany({
    where: {
      encounterType: 'opd',
      status: 'open',
      queueStatus: { in: ['booked', 'arrived', 'waiting'] },
      scheduledAt: { lt: now },
    },
    select: {
      id: true,
      hospitalId: true,
      encounterNo: true,
      queueStatus: true,
    },
  });

  if (unattendedAppointments.length === 0) {
    return { markedNoShowCount: 0 };
  }

  const ids = unattendedAppointments.map((a) => a.id);

  const updateResult = await prisma.encounter.updateMany({
    where: {
      id: { in: ids },
    },
    data: {
      queueStatus: 'no_show',
    },
  });

  await audit({
    userRole: 'system',
    action: 'hospital.job.reception_no_show_marker',
    module: 'jobs',
    newValues: {
      markedNoShowCount: updateResult.count,
    },
  });

  return {
    markedNoShowCount: updateResult.count,
  };
}
