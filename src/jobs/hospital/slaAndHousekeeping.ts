import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';
import { createNotification } from '../../modules/hospital/notifications/notifications.service';

/**
 * Every 15 min:
 * - Checks pending approvals waiting beyond SLA and creates reminder notifications
 * - Checks beds in 'cleaning' status beyond threshold and creates alerts
 */
export async function runSlaAndHousekeeping(): Promise<Record<string, number>> {
  const now = new Date();
  let remindersSent = 0;
  let bedAlerts = 0;

  // 1. Pending approvals older than 2 hours
  const twoHoursAgo = new Date(now.getTime() - 2 * 3600 * 1000);
  const pendingApprovals = await prisma.approval.findMany({
    where: {
      status: 'pending',
      requestedAt: { lte: twoHoursAgo },
    },
    take: 100,
  });

  for (const app of pendingApprovals) {
    const recipientUserId =
      app.delegatedTo ||
      (
        await prisma.user.findFirst({
          where: { hospitalId: app.hospitalId, role: 'hospital_admin', status: 'active' },
          select: { id: true },
        })
      )?.id;

    if (recipientUserId) {
      await createNotification(app.hospitalId, recipientUserId, {
        type: 'approval_reminder',
        title: `Pending Approval Reminder: ${app.approvalNo}`,
        body: `Approval ${app.approvalNo} (${app.approvalType}) has been waiting for action.`,
        link: `/hospital/approvals/${app.id}`,
      });
      remindersSent++;
    }
  }

  // 2. Beds in 'cleaning' for more than 60 minutes
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  const slowCleaningBeds = await prisma.location.findMany({
    where: {
      locationType: 'bed',
      bedStatus: 'cleaning',
      bedStatusAt: { lte: oneHourAgo },
    },
    take: 50,
  });

  for (const bed of slowCleaningBeds) {
    // Notify admin users of this hospital
    const admin = await prisma.user.findFirst({
      where: { hospitalId: bed.hospitalId, role: 'hospital_admin', status: 'active' },
    });
    if (admin) {
      await createNotification(bed.hospitalId, admin.id, {
        type: 'bed_cleaning_delayed',
        title: `Bed Cleaning Delayed: ${bed.name}`,
        body: `Bed ${bed.name} (${bed.code}) has been in cleaning status for over 60 minutes.`,
        link: `/hospital/housekeeping`,
      });
      bedAlerts++;
    }
  }

  await audit({
    userRole: 'system',
    action: 'hospital.job.sla_housekeeping_checked',
    module: 'jobs',
    newValues: { remindersSent, bedAlerts },
  });

  return { remindersSent, bedAlerts };
}
