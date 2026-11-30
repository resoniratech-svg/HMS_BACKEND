import { prisma } from '../../../../db/prisma';

export interface DashboardMetrics {
  devicesDown: number;
  printersInError: number;
  openTickets: {
    urgent: number;
    high: number;
    normal: number;
    low: number;
    total: number;
  };
  ticketsWaitingOnPlatform: number;
  lockedAccounts: number;
  failedLoginsLastHour: number;
  integrationFailuresLastHour: number;
  undeliveredNotificationsToday: number;
  warrantiesExpiringIn30Days: number;
  activeDowntime: {
    isActive: boolean;
    id: string | null;
    downtimeNo: string | null;
    status: string;
    reason: string | null;
    startedAt: Date | null;
  } | null;
  activeShiftHandover: {
    id: string;
    status: string;
    fromUserId: string;
    toUserId: string | null;
    ackDueAt: Date | null;
  } | null;
}

export async function getDashboardMetrics(
  hospitalId: string,
  branchId?: string | null,
): Promise<DashboardMetrics> {
  const now = new Date();
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  const thirtyDaysAhead = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);

  const branchDeviceWhere: any = { hospitalId };
  if (branchId) {
    branchDeviceWhere.OR = [{ branchId }, { branchId: null }];
  }

  // 1. Devices down (offline or in_repair)
  const devicesDownPromise = prisma.device.count({
    where: {
      ...branchDeviceWhere,
      status: { in: ['offline', 'in_repair'] },
    },
  });

  // 2. Printers in error
  const printersInErrorPromise = prisma.device.count({
    where: {
      ...branchDeviceWhere,
      deviceType: { in: ['label_printer', 'wristband_printer', 'receipt_printer', 'laser_printer'] },
      status: { in: ['offline', 'in_repair'] },
    },
  });

  // 3. Open IT tickets by priority
  const openTicketsPromise = prisma.task.findMany({
    where: {
      hospitalId,
      taskType: 'it_ticket',
      status: { notIn: ['resolved', 'closed', 'cancelled'] },
    },
    select: { priority: true },
  });

  // 4. Tickets waiting on platform
  const waitingPlatformPromise = prisma.task.count({
    where: {
      hospitalId,
      taskType: 'it_ticket',
      status: 'waiting_platform',
    },
  });

  // 5. Locked user accounts
  const lockedAccountsPromise = prisma.user.count({
    where: {
      hospitalId,
      lockedUntil: { gt: now },
    },
  });

  // 6. Failed logins in the last hour from audit logs
  const failedLoginsPromise = prisma.auditLog.count({
    where: {
      hospitalId,
      action: { in: ['auth.login.failed', 'auth.login.failure', 'auth.login_failed', 'auth.failed_login'] },
      createdAt: { gte: oneHourAgo },
    },
  });

  // 7. Integration failures in the last hour
  const integrationFailuresPromise = prisma.integrationEvent.count({
    where: {
      hospitalId,
      ok: false,
      occurredAt: { gte: oneHourAgo },
    },
  });

  // 8. Undelivered notifications today
  const undeliveredNotificationsPromise = prisma.notification.count({
    where: {
      hospitalId,
      readAt: null,
      createdAt: { gte: startOfDay },
    },
  });

  // 9. Devices for warranty evaluation
  const activeDevicesPromise = prisma.device.findMany({
    where: {
      ...branchDeviceWhere,
      status: { not: 'retired' },
    },
    select: { warranty: true },
  });

  // 10. Active downtime
  const activeDowntimePromise = prisma.downtimeEvent.findFirst({
    where: {
      hospitalId,
      status: { in: ['active', 'back_entry'] },
    },
    orderBy: { startedAt: 'desc' },
  });

  // 11. Pending shift handover
  const pendingHandoverPromise = prisma.handover.findFirst({
    where: {
      hospitalId,
      scope: 'it_shift',
      status: 'pending',
    },
    orderBy: { createdAt: 'desc' },
  });

  const [
    devicesDown,
    printersInError,
    openTicketsList,
    ticketsWaitingOnPlatform,
    lockedAccounts,
    failedLoginsLastHour,
    integrationFailuresLastHour,
    undeliveredNotificationsToday,
    activeDevices,
    activeDowntimeDoc,
    pendingHandoverDoc,
  ] = await Promise.all([
    devicesDownPromise,
    printersInErrorPromise,
    openTicketsPromise,
    waitingPlatformPromise,
    lockedAccountsPromise,
    failedLoginsPromise,
    integrationFailuresPromise,
    undeliveredNotificationsPromise,
    activeDevicesPromise,
    activeDowntimePromise,
    pendingHandoverPromise,
  ]);

  let warrantiesExpiringIn30Days = 0;
  for (const d of activeDevices) {
    const expStr = (d.warranty as any)?.valid_until || (d.warranty as any)?.expiry_date;
    if (expStr) {
      const expDate = new Date(expStr);
      if (!isNaN(expDate.getTime()) && expDate >= now && expDate <= thirtyDaysAhead) {
        warrantiesExpiringIn30Days++;
      }
    }
  }

  const openTickets = {
    urgent: 0,
    high: 0,
    normal: 0,
    low: 0,
    total: openTicketsList.length,
  };

  for (const t of openTicketsList) {
    if (t.priority === 'urgent') openTickets.urgent++;
    else if (t.priority === 'high') openTickets.high++;
    else if (t.priority === 'low') openTickets.low++;
    else openTickets.normal++;
  }

  return {
    devicesDown,
    printersInError,
    openTickets,
    ticketsWaitingOnPlatform,
    lockedAccounts,
    failedLoginsLastHour,
    integrationFailuresLastHour,
    undeliveredNotificationsToday,
    warrantiesExpiringIn30Days,
    activeDowntime: activeDowntimeDoc
      ? {
          isActive: activeDowntimeDoc.status === 'active',
          id: activeDowntimeDoc.id,
          downtimeNo: activeDowntimeDoc.downtimeNo,
          status: activeDowntimeDoc.status,
          reason: activeDowntimeDoc.reason,
          startedAt: activeDowntimeDoc.startedAt,
        }
      : null,
    activeShiftHandover: pendingHandoverDoc
      ? {
          id: pendingHandoverDoc.id,
          status: pendingHandoverDoc.status,
          fromUserId: pendingHandoverDoc.fromUserId,
          toUserId: pendingHandoverDoc.toUserId,
          ackDueAt: pendingHandoverDoc.ackDueAt,
        }
      : null,
  };
}

export interface DeltaUpdates {
  since: string;
  timestamp: string;
  hasUpdates: boolean;
  ticketsChangedCount: number;
  devicesChangedCount: number;
  integrationFailuresCount: number;
  activeDowntimeChanged: boolean;
}

export async function getUpdatesSince(
  hospitalId: string,
  sinceDate: Date,
  branchId?: string | null,
): Promise<DeltaUpdates> {
  const branchDeviceWhere: any = { hospitalId };
  if (branchId) {
    branchDeviceWhere.OR = [{ branchId }, { branchId: null }];
  }

  const [
    ticketsChangedCount,
    devicesChangedCount,
    integrationFailuresCount,
    recentDowntimeCount,
  ] = await Promise.all([
    prisma.task.count({
      where: {
        hospitalId,
        taskType: 'it_ticket',
        updatedAt: { gte: sinceDate },
      },
    }),
    prisma.device.count({
      where: {
        ...branchDeviceWhere,
        updatedAt: { gte: sinceDate },
      },
    }),
    prisma.integrationEvent.count({
      where: {
        hospitalId,
        ok: false,
        occurredAt: { gte: sinceDate },
      },
    }),
    prisma.downtimeEvent.count({
      where: {
        hospitalId,
        updatedAt: { gte: sinceDate },
      },
    }),
  ]);

  const hasUpdates =
    ticketsChangedCount > 0 ||
    devicesChangedCount > 0 ||
    integrationFailuresCount > 0 ||
    recentDowntimeCount > 0;

  return {
    since: sinceDate.toISOString(),
    timestamp: new Date().toISOString(),
    hasUpdates,
    ticketsChangedCount,
    devicesChangedCount,
    integrationFailuresCount,
    activeDowntimeChanged: recentDowntimeCount > 0,
  };
}
