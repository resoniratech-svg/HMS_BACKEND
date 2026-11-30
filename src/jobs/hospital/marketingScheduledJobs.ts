import { prisma } from '../../db/prisma';
import { logger } from '../../utils/logger';
import { audit } from '../../utils/audit';
import { createNotification } from '../../modules/hospital/notifications/notifications.service';
import { generateFeedbackToken, hashToken } from '../../modules/hospital/marketing/public/public.tokens';

/**
 * 1. Auto check-out of open duty sessions at 20:00 (or configured auto_check_out_time)
 */
export async function runMarketingAutoCheckout(): Promise<Record<string, number>> {
  const now = new Date();
  let checkedOutSessions = 0;

  // Find all active duty sessions
  const activeSessions = await prisma.fieldDutySession.findMany({
    where: {
      status: 'on_duty',
    },
  });

  for (const session of activeSessions) {
    try {
      const setting = await prisma.hospitalSetting.findUnique({
        where: {
          hospitalId_section: {
            hospitalId: session.hospitalId,
            section: 'marketing',
          },
        },
      });
      const settingData = (setting?.value as Record<string, any>) || {};
      const autoCheckoutTimeStr = settingData.auto_check_out_time || '20:00';
      const [targetHours, targetMinutes] = autoCheckoutTimeStr.split(':').map(Number);

      // Check current IST time
      const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata',
        hour: 'numeric',
        minute: 'numeric',
        hour12: false,
      });
      const parts = formatter.formatToParts(now);
      const currentHour = parseInt(parts.find((p) => p.type === 'hour')?.value || '0', 10);
      const currentMinute = parseInt(parts.find((p) => p.type === 'minute')?.value || '0', 10);

      // Check if session start was on an earlier day OR today's time is >= target time
      const sessionDateStr = session.startedAt.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      const todayDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      const isPastDay = sessionDateStr < todayDateStr;
      const isPastCutoff = currentHour > targetHours || (currentHour === targetHours && currentMinute >= targetMinutes);

      if (isPastDay || isPastCutoff) {
        const existingSummary = (session.summary as Record<string, any>) || {};
        const updatedSummary = {
          ...existingSummary,
          auto_checkout: true,
          auto_checkout_time: now.toISOString(),
        };

        await prisma.fieldDutySession.update({
          where: { id: session.id },
          data: {
            status: 'ended',
            endedAt: now,
            endMode: 'auto',
            summary: updatedSummary,
          },
        });

        await audit({
          hospitalId: session.hospitalId,
          userRole: 'system',
          action: 'marketing.duty.auto_checkout',
          module: 'marketing',
          entityId: session.id,
          newValues: { autoCheckoutTime: autoCheckoutTimeStr, endedAt: now },
        });

        checkedOutSessions++;
      }
    } catch (err) {
      logger.error({ err, sessionId: session.id }, 'Error during marketing auto-checkout');
    }
  }

  return { checkedOutSessions };
}

/**
 * 2. No-update alerts: checks active executives who have not sent location points for > no_update_alert_minutes
 */
export async function runMarketingNoUpdateAlerts(): Promise<Record<string, number>> {
  const now = new Date();
  let alertsSent = 0;

  const activeSessions = await prisma.fieldDutySession.findMany({
    where: {
      status: 'on_duty',
    },
  });

  for (const session of activeSessions) {
    try {
      const setting = await prisma.hospitalSetting.findUnique({
        where: {
          hospitalId_section: {
            hospitalId: session.hospitalId,
            section: 'marketing',
          },
        },
      });
      const settingData = (setting?.value as Record<string, any>) || {};
      const alertMinutes = settingData.no_update_alert_minutes || 60;
      const thresholdTime = new Date(now.getTime() - alertMinutes * 60 * 1000);

      // Check latest point for this session
      const lastPoint = await prisma.locationPoint.findFirst({
        where: {
          sessionId: session.id,
        },
        orderBy: { recordedAt: 'desc' },
      });

      const lastActivity = lastPoint ? lastPoint.recordedAt : session.startedAt;

      if (lastActivity < thresholdTime) {
        // Find marketing manager or hospital admin
        const manager = await prisma.user.findFirst({
          where: {
            hospitalId: session.hospitalId,
            role: { in: ['marketing_manager', 'hospital_admin'] },
            status: 'active',
          },
          select: { id: true },
        });

        if (manager) {
          // Avoid duplicate alerts within the last hour
          const existingRecentNotification = await prisma.notification.findFirst({
            where: {
              hospitalId: session.hospitalId,
              userId: manager.id,
              type: 'marketing_no_update_alert',
              data: {
                path: ['sessionId'],
                equals: session.id,
              },
              createdAt: { gte: thresholdTime },
            },
          });

          if (!existingRecentNotification) {
            await createNotification(session.hospitalId, manager.id, {
              type: 'marketing_no_update_alert',
              title: 'No Location Update from Field Executive',
              body: `Executive (User ID: ${session.userId}) has not transmitted location updates for over ${alertMinutes} minutes.`,
              link: `/hospital/marketing/tracking/live`,
              data: { sessionId: session.id, executiveUserId: session.userId },
            });
            alertsSent++;
          }
        }
      }
    } catch (err) {
      logger.error({ err, sessionId: session.id }, 'Error during marketing no-update alert check');
    }
  }

  return { alertsSent };
}

/**
 * 3. Inactive partner alert / flagging: checks partners with no referrals in inactive_partner_days (default 60)
 */
export async function runMarketingInactivePartners(): Promise<Record<string, number>> {
  const now = new Date();
  let inactiveFlagged = 0;

  const hospitals = await prisma.hospital.findMany({
    where: { status: 'active' },
    select: { id: true },
  });

  for (const h of hospitals) {
    try {
      const setting = await prisma.hospitalSetting.findUnique({
        where: {
          hospitalId_section: {
            hospitalId: h.id,
            section: 'marketing',
          },
        },
      });
      const settingData = (setting?.value as Record<string, any>) || {};
      const inactiveDays = settingData.inactive_partner_days || 60;
      const cutoffDate = new Date(now.getTime() - inactiveDays * 24 * 60 * 60 * 1000);

      const partners = await prisma.party.findMany({
        where: {
          hospitalId: h.id,
          partyType: 'referral_partner',
          status: 'active',
        },
      });

      for (const partner of partners) {
        const attrs = (partner.attributes as Record<string, any>) || {};
        const lastReferralAt = attrs.last_referral_at ? new Date(attrs.last_referral_at) : null;
        const createdAt = partner.createdAt;

        // Inactive if no referral ever and created > 60 days ago, or last referral > 60 days ago
        const isInactive = (lastReferralAt && lastReferralAt < cutoffDate) || (!lastReferralAt && createdAt < cutoffDate);

        if (isInactive && !attrs.is_inactive) {
          const updatedAttrs = {
            ...attrs,
            is_inactive: true,
            inactivity_flagged_at: now.toISOString(),
          };

          await prisma.party.update({
            where: { id: partner.id },
            data: {
              attributes: updatedAttrs,
            },
          });

          inactiveFlagged++;
        }
      }
    } catch (err) {
      logger.error({ err, hospitalId: h.id }, 'Error checking inactive marketing partners');
    }
  }

  return { inactiveFlagged };
}

/**
 * 4. Location retention purge: deletes location_points older than retention_days (default 90)
 */
export async function runMarketingLocationRetentionPurge(): Promise<Record<string, number>> {
  const now = new Date();
  let purgedPoints = 0;

  const hospitals = await prisma.hospital.findMany({
    where: { status: 'active' },
    select: { id: true },
  });

  for (const h of hospitals) {
    try {
      const setting = await prisma.hospitalSetting.findUnique({
        where: {
          hospitalId_section: {
            hospitalId: h.id,
            section: 'marketing',
          },
        },
      });
      const settingData = (setting?.value as Record<string, any>) || {};
      const retentionDays = settingData.location_retention_days || 90;
      const purgeCutoff = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000);

      const deleted = await prisma.locationPoint.deleteMany({
        where: {
          hospitalId: h.id,
          recordedAt: {
            lt: purgeCutoff,
          },
        },
      });

      purgedPoints += deleted.count;
    } catch (err) {
      logger.error({ err, hospitalId: h.id }, 'Error purging expired location points');
    }
  }

  return { purgedPoints };
}

/**
 * 5. Automated feedback triggers (OPD completed after 2h, Discharge after 24h)
 */
export async function runMarketingFeedbackTriggers(): Promise<Record<string, number>> {
  const now = new Date();
  let feedbackRequestsCreated = 0;

  const hospitals = await prisma.hospital.findMany({
    where: { status: 'active' },
    select: { id: true },
  });

  for (const h of hospitals) {
    try {
      const setting = await prisma.hospitalSetting.findUnique({
        where: {
          hospitalId_section: {
            hospitalId: h.id,
            section: 'marketing',
          },
        },
      });
      const settingData = (setting?.value as Record<string, any>) || {};
      const triggers = settingData.feedback_triggers || { opd_hours: 2, discharge_hours: 24 };

      // OPD Trigger: completed > opd_hours ago (e.g. 2h to 24h window)
      const opdMinAgo = new Date(now.getTime() - (triggers.opd_hours || 2) * 3600 * 1000);
      const opdMaxAgo = new Date(now.getTime() - 24 * 3600 * 1000);

      const opdEncounters = await prisma.encounter.findMany({
        where: {
          hospitalId: h.id,
          encounterType: 'opd',
          status: 'completed',
          updatedAt: { lte: opdMinAgo, gte: opdMaxAgo },
          patient: {
            marketingConsent: true,
          },
        },
        include: {
          patient: { select: { id: true, mobile: true, email: true } },
        },
        take: 50,
      });

      for (const enc of opdEncounters) {
        // Check if feedback record already exists for this encounter
        const existing = await prisma.feedback.findFirst({
          where: { hospitalId: h.id, encounterId: enc.id },
        });

        if (!existing) {
          const feedback = await prisma.feedback.create({
            data: {
              hospitalId: h.id,
              encounterId: enc.id,
              patientId: enc.patientId,
              trigger: 'opd_completed',
              channel: 'sms',
              status: 'requested',
            },
          });
          const rawToken = generateFeedbackToken(feedback.id, h.id);
          const tokenHash = hashToken(rawToken);
          await prisma.feedback.update({
            where: { id: feedback.id },
            data: { tokenHash },
          });
          feedbackRequestsCreated++;
        }
      }
    } catch (err) {
      logger.error({ err, hospitalId: h.id }, 'Error running marketing feedback triggers');
    }
  }

  return { feedbackRequestsCreated };
}
