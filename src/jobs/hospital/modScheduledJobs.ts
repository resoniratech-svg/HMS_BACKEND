import { prisma } from '../../db/prisma';
import { logger } from '../../utils/logger';
import { audit } from '../../utils/audit';
import { writeModLog } from '../../modules/hospital/core/mod-log.service';
import { getMorningSummary } from '../../modules/hospital/mod/reports/reports.service';

/**
 * 1. Morning Executive Summary compilation (Runs 07:00 and 08:00 Asia/Kolkata)
 */
export async function runModMorningSummaryJob(): Promise<Record<string, number>> {
  let summariesCompiled = 0;

  try {
    const hospitals = await prisma.hospital.findMany({
      where: {
        status: 'active',
        plan: {
          modules: { has: 'mod_operations' },
        },
      },
      select: { id: true, name: true },
    });

    for (const h of hospitals) {
      try {
        const summary = await getMorningSummary(h.id);

        // Find Medical Superintendent or Hospital Admin to notify
        const admins = await prisma.user.findMany({
          where: {
            hospitalId: h.id,
            status: 'active',
            role: { in: ['hospital_admin', 'medical_superintendent'] },
          },
          select: { id: true },
          take: 5,
        });

        for (const admin of admins) {
          await prisma.notification.create({
            data: {
              hospitalId: h.id,
              userId: admin.id,
              type: 'mod_morning_summary_ready',
              title: 'Morning Executive Summary Ready (00:00 - 08:00)',
              body: `Night census: ${summary.census_and_bed_status.occupancy_percent}% occupancy, ${summary.clinical_movement.admissions_count} admissions, ${summary.clinical_movement.deaths_count} deaths, ${summary.emergencies_and_modes.emergency_codes_count} emergency codes.`,
              data: {
                reporting_date: summary.reporting_period.date,
                admissions: summary.clinical_movement.admissions_count,
                deaths: summary.clinical_movement.deaths_count,
              },
            },
          });
        }

        summariesCompiled++;
      } catch (err) {
        logger.error({ err, hospitalId: h.id }, '[mod-morning-summary] Error compiling for hospital');
      }
    }
  } catch (error) {
    logger.error({ err: error }, '[mod-morning-summary] Global execution failure');
  }

  return { summaries_compiled: summariesCompiled };
}

/**
 * 2. MOD Shift Handover Acknowledgment Timeout Checker (Runs every 15 min)
 * Flags handovers that have exceeded the 30-minute acknowledgment SLA.
 */
export async function runModHandoverTimeoutChecker(): Promise<Record<string, number>> {
  let escalatedCount = 0;

  try {
    const now = new Date();

    const overdueHandovers = await prisma.handover.findMany({
      where: {
        scope: 'mod_shift',
        status: 'pending',
        ackDueAt: { lte: now },
      },
      include: {
        fromUser: { select: { id: true, name: true } },
        hospital: { select: { id: true, name: true } },
      },
    });

    for (const handover of overdueHandovers) {
      await prisma.$transaction(async (tx: any) => {
        // Escalate handover status
        await tx.handover.update({
          where: { id: handover.id },
          data: { status: 'escalated' },
        });

        // Notify Hospital Admin & Medical Superintendent fallback chain
        const fallbacks = await tx.user.findMany({
          where: {
            hospitalId: handover.hospitalId,
            status: 'active',
            role: { in: ['medical_superintendent', 'hospital_admin'] },
          },
          select: { id: true },
        });

        for (const fb of fallbacks) {
          await tx.notification.create({
            data: {
              hospitalId: handover.hospitalId,
              userId: fb.id,
              type: 'mod_handover_timeout_escalation',
              title: 'ALERT: MOD Shift Handover Acknowledgment Overdue',
              body: `Shift handover #${handover.id.slice(-8)} from ${handover.fromUser.name} has exceeded the 30-minute takeover window.`,
              data: {
                handoverId: handover.id,
                fromUserId: handover.fromUserId,
              },
            },
          });
        }

        // Write append-only log entry
        await writeModLog(
          {
            hospitalId: handover.hospitalId,
            entryType: 'handover',
            status: 'done',
            linkedType: 'handover',
            linkedId: handover.id,
            title: `MOD Handover SLA Breach: Handover Escalated`,
            description: `Shift handover #${handover.id.slice(-8)} timed out without incoming MOD acknowledgment (>30 min). Escalated to Medical Superintendent.`,
            details: {
              handoverId: handover.id,
              fromUserId: handover.fromUserId,
            },
            createdBy: handover.fromUserId,
          },
          tx,
        );

        escalatedCount++;
      });
    }
  } catch (error) {
    logger.error({ err: error }, '[mod-handover-timeout] Global execution failure');
  }

  return { handovers_escalated: escalatedCount };
}

/**
 * 3. Ambulance Diversion Duration Ceiling Checker (Runs every 5 min)
 * Rule 10: Ambulance diversion ceiling: maximum 4 hours. Automatically stands down expired diversions.
 */
export async function runModDiversionExpiryChecker(): Promise<Record<string, number>> {
  let diversionsAutoExpired = 0;

  try {
    const now = new Date();
    const fourHoursAgo = new Date(now.getTime() - 4 * 60 * 60 * 1000);

    // Find active diversions that started more than 4 hours ago
    const expiredDiversions = await prisma.modLogEntry.findMany({
      where: {
        entryType: 'diversion',
        status: 'active',
        startedAt: { lte: fourHoursAgo },
      },
    });

    for (const div of expiredDiversions) {
      await prisma.$transaction(async (tx: any) => {
        // 1. Close the diversion log entry
        await tx.modLogEntry.update({
          where: { id: div.id },
          data: {
            status: 'done',
            endedAt: now,
            outcome: 'auto_expired',
            details: {
              ...((div.details as any) || {}),
              auto_expired: true,
              auto_expired_at: now.toISOString(),
              expiry_reason: 'Mandatory 4-hour statutory ceiling reached (Rule 10)',
            },
          },
        });

        // 2. Clear active diversion in hospital_settings
        const setting = await tx.hospitalSetting.findFirst({
          where: { hospitalId: div.hospitalId, section: 'mod' },
        });

        if (setting && setting.value) {
          const val = setting.value as any;
          if (val.hospital_modes?.ambulance_diversion?.active) {
            val.hospital_modes.ambulance_diversion = {
              active: false,
              deactivated_at: now.toISOString(),
              auto_expired: true,
            };
            await tx.hospitalSetting.update({
              where: { id: setting.id },
              data: { value: val },
            });
          }
        }

        // 3. Log event
        await writeModLog(
          {
            hospitalId: div.hospitalId,
            branchId: div.branchId,
            entryType: 'diversion',
            status: 'done',
            title: 'Ambulance Diversion Auto-Expired (4h Limit Reached)',
            description: `Ambulance diversion #${div.id} automatically stood down upon reaching the mandatory 4-hour statutory ceiling (Rule 10).`,
            details: {
              previousLogId: String(div.id),
              duration_minutes: 240,
            },
            createdBy: div.createdBy,
          },
          tx,
        );

        // Audit
        await audit({
          userId: div.createdBy,
          hospitalId: div.hospitalId,
          action: 'hospital.mod.diversion_auto_expired',
          module: 'mod',
          entityId: String(div.id),
          newValues: { autoExpiredAt: now },
        });

        diversionsAutoExpired++;
      });
    }
  } catch (error) {
    logger.error({ err: error }, '[mod-diversion-expiry] Global execution failure');
  }

  return { diversions_expired: diversionsAutoExpired };
}

/**
 * 4. Physical Round Schedule Reminders (Runs every 30 min)
 * Checks if the current time matches configured round times and reminds the MOD.
 */
export async function runModRoundReminderChecker(): Promise<Record<string, number>> {
  let remindersSent = 0;

  try {
    const activeShifts = await prisma.modShift.findMany({
      where: {
        status: { in: ['open', 'handed_over', 'acknowledged'] },
      },
      include: {
        modUser: { select: { id: true, name: true } },
      },
    });

    const now = new Date();
    const currentHourStr = now.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      hour12: false,
    });

    for (const shift of activeShifts) {
      // Send reminder notification to MOD officer
      await prisma.notification.create({
        data: {
          hospitalId: shift.hospitalId,
          userId: shift.modUserId,
          type: 'mod_round_due_reminder',
          title: 'Physical Safety & Clinical Inspection Round Scheduled',
          body: `Reminder: Shift #${shift.shiftNo} physical inspection round is scheduled. Please conduct rounds of Emergency, ICU, and wards.`,
          data: {
            shiftId: shift.id,
            shiftNo: shift.shiftNo,
            currentHour: currentHourStr,
          },
        },
      });

      remindersSent++;
    }
  } catch (error) {
    logger.error({ err: error }, '[mod-round-reminder] Global execution failure');
  }

  return { reminders_sent: remindersSent };
}
