import cron from 'node-cron';
import { prisma } from '../../../../db/prisma';
import { createNotification } from '../../notifications/notifications.service';
import { getItSettings } from '../settings/settings.service';
import { getDowntimePrintouts, startDowntime, closeBackEntry } from '../downtime/downtime.service';
import { AccessService } from '../access/access.service';
import { autoCloseResolvedTickets } from '../tickets/tickets.service';
import { IntegrationsService } from '../integrations/integrations.service';
import { logger } from '../../../../utils/logger';

// ─── 1. Evaluate Integration Health ──────────────────────────────────────────
export async function runEvaluateIntegrationHealth(hospitalId?: string) {
  const hospitals = hospitalId
    ? [{ id: hospitalId }]
    : await prisma.hospital.findMany({ where: { status: 'active' }, select: { id: true } });

  for (const h of hospitals) {
    try {
      const settings = await getItSettings(h.id);
      const thresholds = settings.health_thresholds || {};

      for (const [integration, thresh] of Object.entries(thresholds)) {
        if (!thresh || !thresh.window_min) continue;

        const windowStart = new Date(Date.now() - thresh.window_min * 60 * 1000);
        const dbIntegrations = IntegrationsService.resolveDbIntegrations(integration);
        const failures = await prisma.integrationEvent.count({
          where: {
            hospitalId: h.id,
            integration: { in: dbIntegrations },
            ok: false,
            occurredAt: { gte: windowStart },
          },
        });

        const redLimit = thresh.red_failures || 5;
        const amberLimit = thresh.amber_failures || 3;

        if (failures >= redLimit) {
          // Alert IT admin of RED degraded state
          const itAdmins = await prisma.user.findMany({
            where: { hospitalId: h.id, status: 'active', subRole: 'it_admin' },
            select: { id: true },
          });
          for (const admin of itAdmins) {
            await createNotification(h.id, admin.id, {
              type: 'INTEGRATION_HEALTH_RED',
              title: `Critical Integration Failure: ${integration}`,
              body: `Integration ${integration} has registered ${failures} failures in the last ${thresh.window_min} minutes (exceeded RED limit of ${redLimit}).`,
              data: { integration, failures, status: 'red' },
            }).catch(() => {});
          }
        } else if (failures >= amberLimit) {
          // Alert IT staff of AMBER state
          const itUsers = await prisma.user.findMany({
            where: { hospitalId: h.id, status: 'active', role: 'it' },
            select: { id: true },
          });
          for (const user of itUsers) {
            await createNotification(h.id, user.id, {
              type: 'INTEGRATION_HEALTH_AMBER',
              title: `Integration Warning: ${integration}`,
              body: `Integration ${integration} has registered ${failures} failures in the last ${thresh.window_min} minutes.`,
              data: { integration, failures, status: 'amber' },
            }).catch(() => {});
          }
        }
      }
    } catch (err) {
      logger.error({ err, hospitalId: h.id }, 'Error in runEvaluateIntegrationHealth');
    }
  }
}

// ─── 2. Manage Downtime Lifecycle (Auto-Start / Auto-Close) ───────────────────
export async function runManageDowntimeLifecycle(hospitalId?: string) {
  const hospitals = hospitalId
    ? [{ id: hospitalId }]
    : await prisma.hospital.findMany({ where: { status: 'active' }, select: { id: true } });

  const now = new Date();

  for (const h of hospitals) {
    try {
      // Auto-start scheduled downtimes where scheduledStart <= now
      const dueStarts = await prisma.downtimeEvent.findMany({
        where: {
          hospitalId: h.id,
          status: 'scheduled',
          scheduledStart: { lte: now },
        },
      });

      for (const ds of dueStarts) {
        // System auto-start (uses declaredBy or system user)
        await startDowntime(h.id, ds.id, ds.declaredBy).catch((err) => {
          logger.warn(`Could not auto-start scheduled downtime ${ds.id}: ${err.message}`);
        });
      }

      // Auto-close back-entry windows where backEntryUntil <= now
      const expiredBackEntries = await prisma.downtimeEvent.findMany({
        where: {
          hospitalId: h.id,
          status: 'back_entry',
          backEntryUntil: { lte: now },
        },
      });

      for (const eb of expiredBackEntries) {
        const closerId = eb.endedBy || eb.declaredBy;
        await closeBackEntry(h.id, eb.id, closerId, {
          createIncident: false,
        }).catch((err) => {
          logger.warn(`Could not auto-close expired back-entry downtime ${eb.id}: ${err.message}`);
        });
      }
    } catch (err) {
      logger.error({ err, hospitalId: h.id }, 'Error in runManageDowntimeLifecycle');
    }
  }
}

// ─── 3. Evaluate Ticket SLAs ──────────────────────────────────────────────────
export async function runEvaluateTicketSlas(hospitalId?: string) {
  const hospitals = hospitalId
    ? [{ id: hospitalId }]
    : await prisma.hospital.findMany({ where: { status: 'active' }, select: { id: true } });

  const now = new Date();

  for (const h of hospitals) {
    try {
      // Find open tickets where responseDueAt has passed and thread is empty
      // 1. Response SLA Breaches (pending/assigned tickets past responseDueAt)
      const breachedResponseTickets = await prisma.task.findMany({
        where: {
          hospitalId: h.id,
          taskType: 'it_ticket',
          status: { in: ['pending', 'assigned'] },
          responseDueAt: { lte: now },
        },
      });

      for (const ticket of breachedResponseTickets) {
        const itAdmins = await prisma.user.findMany({
          where: { hospitalId: h.id, status: 'active', subRole: 'it_admin' },
          select: { id: true },
        });

        const ticketLabel = ticket.taskNo ? `${ticket.taskNo} (${ticket.title})` : `#${ticket.title}`;

        for (const admin of itAdmins) {
          await createNotification(h.id, admin.id, {
            type: 'TICKET_SLA_BREACH',
            title: `SLA Response Breach: Ticket ${ticketLabel}`,
            body: `IT Ticket ${ticketLabel} has exceeded response SLA target without response.`,
            data: { ticketId: ticket.id, priority: ticket.priority, breachType: 'response' },
          }).catch(() => {});
        }
      }

      // 2. Resolution SLA Breaches (open tickets past dueAt)
      const breachedResolutionTickets = await prisma.task.findMany({
        where: {
          hospitalId: h.id,
          taskType: 'it_ticket',
          status: { in: ['pending', 'assigned', 'in_progress', 'waiting_vendor', 'waiting_platform'] },
          dueAt: { lte: now },
        },
      });

      for (const ticket of breachedResolutionTickets) {
        const itAdmins = await prisma.user.findMany({
          where: { hospitalId: h.id, status: 'active', subRole: 'it_admin' },
          select: { id: true },
        });

        const ticketLabel = ticket.taskNo ? `${ticket.taskNo} (${ticket.title})` : `#${ticket.title}`;

        for (const admin of itAdmins) {
          await createNotification(h.id, admin.id, {
            type: 'TICKET_SLA_BREACH',
            title: `SLA Resolution Breach: Ticket ${ticketLabel}`,
            body: `IT Ticket ${ticketLabel} has exceeded its resolution target due date.`,
            data: { ticketId: ticket.id, priority: ticket.priority, breachType: 'resolution' },
          }).catch(() => {});
        }
      }

    } catch (err) {
      logger.error({ err, hospitalId: h.id }, 'Error in runEvaluateTicketSlas');
    }
  }
}

// ─── 4. Verify Ward Downtime Printouts ─────────────────────────────────────────
export async function runVerifyDowntimePrintouts(hospitalId?: string) {
  const hospitals = hospitalId
    ? [{ id: hospitalId }]
    : await prisma.hospital.findMany({ where: { status: 'active' }, select: { id: true } });

  for (const h of hospitals) {
    try {
      // Only verify during active downtime or planned downtime window
      const activeDowntime = await prisma.downtimeEvent.findFirst({
        where: { hospitalId: h.id, status: 'active' },
      });

      if (!activeDowntime) continue;

      const printoutsReport = await getDowntimePrintouts(h.id);
      const staleWards = printoutsReport.wards.filter((w) => w.status !== 'fresh');

      if (staleWards.length > 0) {
        const itUsers = await prisma.user.findMany({
          where: { hospitalId: h.id, status: 'active', role: 'it' },
          select: { id: true },
        });

        for (const user of itUsers) {
          await createNotification(h.id, user.id, {
            type: 'DOWNTIME_PRINTOUT_STALE',
            title: 'Stale Ward Downtime Printouts',
            body: `${staleWards.length} wards have stale or missing downtime printouts during active outage.`,
            data: { staleCount: staleWards.length },
          }).catch(() => {});
        }
      }
    } catch (err) {
      logger.error({ err, hospitalId: h.id }, 'Error in runVerifyDowntimePrintouts');
    }
  }
}

// ─── 5. Auto-Close Resolved Tickets ──────────────────────────────────────────
export async function runAutoCloseResolvedTickets(hospitalId?: string) {
  try {
    await autoCloseResolvedTickets(hospitalId);
  } catch (err) {
    logger.error({ err, hospitalId }, 'Error in runAutoCloseResolvedTickets');
  }
}


// ─── 6. Track Warranties and Repairs ──────────────────────────────────────────
export async function runTrackWarrantiesAndRepairs(hospitalId?: string) {
  const hospitals = hospitalId
    ? [{ id: hospitalId }]
    : await prisma.hospital.findMany({ where: { status: 'active' }, select: { id: true } });

  const now = new Date();
  const thirtyDaysAhead = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

  for (const h of hospitals) {
    try {
      // 1. Warranties expiring within 30 days
      const allDevices = await prisma.device.findMany({
        where: {
          hospitalId: h.id,
          status: { not: 'retired' },
        },
        select: { id: true, assetTag: true, name: true, warranty: true, status: true, updatedAt: true },
      });

      const expiringDevices = allDevices.filter((d) => {
        const expStr = (d.warranty as any)?.valid_until || (d.warranty as any)?.expiry_date;
        if (!expStr) return false;
        const expDate = new Date(expStr);
        return !isNaN(expDate.getTime()) && expDate >= now && expDate <= thirtyDaysAhead;
      });

      // 2. Devices in repair for over 14 days
      const overdueRepairs = allDevices.filter((d) => {
        return d.status === 'in_repair' && d.updatedAt <= fourteenDaysAgo;
      });

      if (expiringDevices.length > 0 || overdueRepairs.length > 0) {
        const itAdmins = await prisma.user.findMany({
          where: { hospitalId: h.id, status: 'active', subRole: 'it_admin' },
          select: { id: true },
        });

        for (const admin of itAdmins) {
          if (expiringDevices.length > 0) {
            await createNotification(h.id, admin.id, {
              type: 'WARRANTY_EXPIRING_ALERT',
              title: 'Device Warranties Expiring Soon',
              body: `${expiringDevices.length} device(s) have warranties expiring within the next 30 days.`,
              data: { count: expiringDevices.length },
            }).catch(() => {});
          }
          if (overdueRepairs.length > 0) {
            await createNotification(h.id, admin.id, {
              type: 'OVERDUE_REPAIR_ALERT',
              title: 'Devices In Repair > 14 Days',
              body: `${overdueRepairs.length} device(s) have been in repair for more than 14 days.`,
              data: { count: overdueRepairs.length },
            }).catch(() => {});
          }
        }
      }
    } catch (err) {
      logger.error({ err, hospitalId: h.id }, 'Error in runTrackWarrantiesAndRepairs');
    }
  }
}

// ─── 7. Evaluate Security Watch ───────────────────────────────────────────────
export async function runEvaluateSecurityWatch(hospitalId?: string) {
  const hospitals = hospitalId
    ? [{ id: hospitalId }]
    : await prisma.hospital.findMany({ where: { status: 'active' }, select: { id: true } });

  for (const h of hospitals) {
    try {
      const watchResult = await AccessService.getSecurityWatch(h.id);
      const incidents = watchResult.alerts || [];

      if (incidents.length > 0) {
        const itAdmins = await prisma.user.findMany({
          where: { hospitalId: h.id, status: 'active', subRole: 'it_admin' },
          select: { id: true },
        });

        for (const admin of itAdmins) {
          await createNotification(h.id, admin.id, {
            type: 'SECURITY_WATCH_ALERT',
            title: 'Security Watch Alert: Suspicious Login Activity',
            body: `${incidents.length} security watch incident(s) detected (failed logins / brute-force patterns).`,
            data: { incidentCount: incidents.length },
          }).catch(() => {});
        }
      }
    } catch (err) {
      logger.error({ err, hospitalId: h.id }, 'Error in runEvaluateSecurityWatch');
    }
  }
}

// ─── 8. Archive Integration Events (Retention Pruning) ────────────────────────
export async function runArchiveIntegrationEvents(hospitalId?: string) {
  const hospitals = hospitalId
    ? [{ id: hospitalId }]
    : await prisma.hospital.findMany({ where: { status: 'active' }, select: { id: true } });

  for (const h of hospitals) {
    try {
      const settings = await getItSettings(h.id);
      const retentionDays = settings.integration_event_retention_days || 90;
      const purgeBefore = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);

      await prisma.integrationEvent.deleteMany({
        where: {
          hospitalId: h.id,
          occurredAt: { lt: purgeBefore },
        },
      });
    } catch (err) {
      logger.error({ err, hospitalId: h.id }, 'Error in runArchiveIntegrationEvents');
    }
  }
}

// ─── 9. Planned Downtime Reminders ────────────────────────────────────────────
export async function runPlannedDowntimeReminders(hospitalId?: string) {
  const hospitals = hospitalId
    ? [{ id: hospitalId }]
    : await prisma.hospital.findMany({ where: { status: 'active' }, select: { id: true } });

  const now = new Date();
  const twoHoursFromNow = new Date(now.getTime() + 2.5 * 60 * 60 * 1000);

  for (const h of hospitals) {
    try {
      const upcomingPlanned = await prisma.downtimeEvent.findMany({
        where: {
          hospitalId: h.id,
          kind: 'planned',
          status: 'scheduled',
          scheduledStart: { gte: now, lte: twoHoursFromNow },
        },
      });

      for (const dt of upcomingPlanned) {
        const staff = await prisma.user.findMany({
          where: {
            hospitalId: h.id,
            status: 'active',
            role: { in: ['it', 'doctor', 'nurse', 'receptionist', 'mod', 'hospital_admin'] },
          },
          select: { id: true },
        });

        for (const u of staff) {
          await createNotification(h.id, u.id, {
            type: 'PLANNED_DOWNTIME_REMINDER',
            title: `Planned Downtime Reminder: ${dt.downtimeNo}`,
            body: `Scheduled maintenance is planned for ${dt.scheduledStart?.toISOString()}. Prepare offline procedures.`,
            data: { downtimeId: dt.id, scheduledStart: dt.scheduledStart },
          }).catch(() => {});
        }
      }
    } catch (err) {
      logger.error({ err, hospitalId: h.id }, 'Error in runPlannedDowntimeReminders');
    }
  }
}

// ─── 10. Monitor Handover Status (Acknowledgment Window) ──────────────────────
export async function runMonitorHandoverStatus(hospitalId?: string) {
  const hospitals = hospitalId
    ? [{ id: hospitalId }]
    : await prisma.hospital.findMany({ where: { status: 'active' }, select: { id: true } });

  const now = new Date();

  for (const h of hospitals) {
    try {
      const pendingHandovers = await prisma.handover.findMany({
        where: {
          hospitalId: h.id,
          scope: { in: ['it_shift', 'it'] },
          status: 'pending',
          ackDueAt: { lte: now },
        },
      });

      for (const ho of pendingHandovers) {
        // Alert incoming tech and IT admin of overdue acknowledgment
        const itAdmins = await prisma.user.findMany({
          where: { hospitalId: h.id, status: 'active', subRole: 'it_admin' },
          select: { id: true },
        });

        for (const admin of itAdmins) {
          await createNotification(h.id, admin.id, {
            type: 'HANDOVER_ACK_OVERDUE',
            title: 'IT Shift Handover Overdue Acknowledgment',
            body: `Shift handover submitted by technician has passed its 30-minute acknowledgment window.`,
            data: { handoverId: ho.id, toUserId: ho.toUserId },
          }).catch(() => {});
        }
      }
    } catch (err) {
      logger.error({ err, hospitalId: h.id }, 'Error in runMonitorHandoverStatus');
    }
  }
}

// ─── Initialize All IT Cron Tasks (Asia/Kolkata) ──────────────────────────────
export function initItCron() {
  const tz = 'Asia/Kolkata';

  // 1. Integration Health (Every 5 minutes)
  cron.schedule('*/5 * * * *', () => runEvaluateIntegrationHealth(), { timezone: tz });

  // 2. Downtime Lifecycle (Every minute)
  cron.schedule('* * * * *', () => runManageDowntimeLifecycle(), { timezone: tz });

  // 3. Ticket SLAs (Every 5 minutes)
  cron.schedule('*/5 * * * *', () => runEvaluateTicketSlas(), { timezone: tz });

  // 4. Ward Downtime Printouts (Hourly at :05)
  cron.schedule('5 * * * *', () => runVerifyDowntimePrintouts(), { timezone: tz });

  // 5. Auto-Close Resolved Tickets (Daily at midnight)
  cron.schedule('0 0 * * *', () => runAutoCloseResolvedTickets(), { timezone: tz });

  // 6. Warranties and Repairs (Daily at 06:00)
  cron.schedule('0 6 * * *', () => runTrackWarrantiesAndRepairs(), { timezone: tz });

  // 7. Security Watch (Every 15 minutes)
  cron.schedule('*/15 * * * *', () => runEvaluateSecurityWatch(), { timezone: tz });

  // 8. Archive Integration Events (Sunday at 02:00)
  cron.schedule('0 2 * * 0', () => runArchiveIntegrationEvents(), { timezone: tz });

  // 9. Planned Downtime Reminders (Every 15 minutes)
  cron.schedule('*/15 * * * *', () => runPlannedDowntimeReminders(), { timezone: tz });

  // 10. Monitor Handover Status (Every 10 minutes)
  cron.schedule('*/10 * * * *', () => runMonitorHandoverStatus(), { timezone: tz });
}
