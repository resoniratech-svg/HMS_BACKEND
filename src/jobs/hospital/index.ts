import cron from 'node-cron';
import { logger } from '../../utils/logger';
import { audit } from '../../utils/audit';
import { IST } from '../helpers';
import { runSlaAndHousekeeping } from './slaAndHousekeeping';
import { runStatutoryAndExpiries } from './statutoryAndExpiries';
import { runReorderAndExpiryStock } from './reorderAndExpiryStock';
import { runDailyCensusAndRevenue } from './dailyCensusAndRevenue';
import { runDailyBedCharges } from './dailyBedCharges';
import { runDoctorTargetRollover } from './doctorTargetRollover';
import { runHrExitDeactivation } from './hrExitDeactivation';
import { runReceptionNightAudit } from './receptionNightAudit';
import { runReceptionNoShowMarker } from './receptionNoShowMarker';
import {
  runNurseOverdueDoses,
  runNurseVitalsOverdue,
  runNursePendingResults,
  runNurseEscalationTimers,
  runNurseHandoverAckTimeout,
  runNurseManagedAlertSteps,
  runNurseShiftStartChecks,
  runNurseReservedBedsNotReceived,
  runNurseOverdueTasksChecker,
  runNurseDevicesReviewDue,
  runNurseTaskOccurrences,
  runNurseDowntimeSnapshots,
  runNurseMarScheduleGenerator,
  runNurseControlledDrugRegisters,
  runNurseRegistrationExpiry,
  runNurseReassessmentsDue,
  runNurseCrashCartReminder,
} from './nurseScheduledJobs';
import {
  runLabStatTracking,
  runLabTatBreachAlerts,
  runLabTransitDelayAlerts,
  runLabCrossmatchExpiry,
  runLabDailyQcDueReminders,
  runLabReagentExpiryWarnings,
  runLabBloodUnitExpiryAlerts,
  runLabShiftHandoverReminders,
  runLabCredentialAndDiscardCheck,
} from './labScheduledJobs';
import {
  runRadiologyStatDelayTracking,
  runRadiologyTatBreachAlerts,
  runRadiologyPreparationReminders,
  runRadiologyNoShowMarker,
  runRadiologyStartupAndKitReminder,
  runRadiologyCredentialAndLicenceCheck,
  runRadiologyHandoverAckTimeout,
  runRadiologyMonthlyReturns,
} from './radiologyScheduledJobs';
import {
  runPharmacyExpiryAlertsAndQuarantine,
  runPharmacyReorderMonitor,
  runPharmacyStandingRecallsMonitor,
  runPharmacyHandoverAckTimeout,
} from '../../modules/hospital/pharmacy/scheduler/pharmacy.scheduler';
import {
  runEvaluateIntegrationHealth,
  runManageDowntimeLifecycle,
  runEvaluateTicketSlas,
  runVerifyDowntimePrintouts,
  runAutoCloseResolvedTickets,
  runTrackWarrantiesAndRepairs,
  runEvaluateSecurityWatch,
  runArchiveIntegrationEvents,
  runPlannedDowntimeReminders,
  runMonitorHandoverStatus,
} from '../../modules/hospital/it/common/itCron';
import {
  runModMorningSummaryJob,
  runModHandoverTimeoutChecker,
  runModDiversionExpiryChecker,
  runModRoundReminderChecker,
} from './modScheduledJobs';
import {
  runMarketingAutoCheckout,
  runMarketingNoUpdateAlerts,
  runMarketingInactivePartners,
  runMarketingLocationRetentionPurge,
  runMarketingFeedbackTriggers,
} from './marketingScheduledJobs';

export interface HospitalJobDef {
  schedule: string;
  run: () => Promise<Record<string, number>>;
}

export const HOSPITAL_JOBS: Record<string, HospitalJobDef> = {
  'hospital-sla-housekeeping': { schedule: '*/15 * * * *', run: runSlaAndHousekeeping },
  'hospital-statutory-expiries': { schedule: '0 6 * * *', run: runStatutoryAndExpiries },
  'hospital-reorder-expiry-stock': { schedule: '0 7 * * *', run: runReorderAndExpiryStock },
  'hospital-daily-census-revenue': { schedule: '55 23 * * *', run: runDailyCensusAndRevenue },
  'hospital-daily-bed-charges': { schedule: '0 0 * * *', run: runDailyBedCharges },
  'hospital-doctor-target-rollover': { schedule: '1 0 1 * *', run: runDoctorTargetRollover },
  'hospital-hr-exit-deactivation': { schedule: '0 1 * * *', run: runHrExitDeactivation },
  'hospital-reception-night-audit': { schedule: '55 23 * * *', run: runReceptionNightAudit },
  'hospital-reception-no-show-marker': { schedule: '55 23 * * *', run: runReceptionNoShowMarker },
  // Nurse portal (PART T6)
  'nurse-overdue-doses': { schedule: '*/5 * * * *', run: () => runNurseOverdueDoses() },
  'nurse-vitals-overdue': { schedule: '*/5 * * * *', run: () => runNurseVitalsOverdue() },
  'nurse-pending-results': { schedule: '*/5 * * * *', run: () => runNursePendingResults() },
  'nurse-escalation-timers': { schedule: '*/5 * * * *', run: () => runNurseEscalationTimers() },
  'nurse-handover-ack-timeout': { schedule: '*/5 * * * *', run: () => runNurseHandoverAckTimeout() },
  'nurse-managed-alert-steps': { schedule: '*/5 * * * *', run: () => runNurseManagedAlertSteps() },
  'nurse-shift-start-checks': { schedule: '*/5 * * * *', run: () => runNurseShiftStartChecks() },
  'nurse-beds-not-received': { schedule: '*/15 * * * *', run: () => runNurseReservedBedsNotReceived() },
  'nurse-overdue-tasks-checker': { schedule: '*/15 * * * *', run: () => runNurseOverdueTasksChecker() },
  'nurse-devices-review-due': { schedule: '*/15 * * * *', run: () => runNurseDevicesReviewDue() },
  'nurse-task-occurrences': { schedule: '*/15 * * * *', run: () => runNurseTaskOccurrences() },
  'nurse-downtime-snapshots': { schedule: '0 * * * *', run: () => runNurseDowntimeSnapshots() },
  'nurse-mar-schedule-generator': { schedule: '30 0 * * *', run: () => runNurseMarScheduleGenerator() },
  'nurse-controlled-drug-registers': { schedule: '30 0 * * *', run: () => runNurseControlledDrugRegisters() },
  'nurse-registration-expiry': { schedule: '0 6 * * *', run: () => runNurseRegistrationExpiry() },
  'nurse-reassessments-due': { schedule: '0 6 * * *', run: () => runNurseReassessmentsDue() },
  'nurse-crash-cart-reminder': { schedule: '0 8 * * *', run: () => runNurseCrashCartReminder() },
  // Laboratory portal (PART T8)
  'lab-stat-tracking': { schedule: '*/5 * * * *', run: () => runLabStatTracking() },
  'lab-tat-breach-alerts': { schedule: '*/15 * * * *', run: () => runLabTatBreachAlerts() },
  'lab-transit-delay-alerts': { schedule: '*/15 * * * *', run: () => runLabTransitDelayAlerts() },
  'lab-crossmatch-expiry': { schedule: '0 * * * *', run: () => runLabCrossmatchExpiry() },
  'lab-daily-qc-due': { schedule: '0 7 * * *', run: () => runLabDailyQcDueReminders() },
  'lab-reagent-expiry-warning': { schedule: '0 7 * * *', run: () => runLabReagentExpiryWarnings() },
  'lab-blood-unit-expiry-alert': { schedule: '0 8 * * *', run: () => runLabBloodUnitExpiryAlerts() },
  'lab-shift-handover-reminder': { schedule: '45 6,14,22 * * *', run: () => runLabShiftHandoverReminders() },
  'lab-credential-and-discard-check': { schedule: '0 6 * * *', run: () => runLabCredentialAndDiscardCheck() },
  // Radiology portal (PART T6)
  'radiology-stat-delay-tracking': { schedule: '*/5 * * * *', run: () => runRadiologyStatDelayTracking() },
  'radiology-tat-breach-alerts': { schedule: '*/15 * * * *', run: () => runRadiologyTatBreachAlerts() },
  'radiology-preparation-reminders': { schedule: '0 18 * * *', run: () => runRadiologyPreparationReminders() },
  'radiology-no-show-marker': { schedule: '30 23 * * *', run: () => runRadiologyNoShowMarker() },
  'radiology-startup-and-kit-reminder': { schedule: '0 7 * * *', run: () => runRadiologyStartupAndKitReminder() },
  'radiology-credential-and-licence-check': { schedule: '0 6 * * *', run: () => runRadiologyCredentialAndLicenceCheck() },
  'radiology-handover-ack-timeout': { schedule: '*/5 * * * *', run: () => runRadiologyHandoverAckTimeout() },
  'radiology-monthly-returns': { schedule: '0 6 1 * *', run: () => runRadiologyMonthlyReturns() },
  // Pharmacy portal (PART T7)
  'pharmacy-expiry-quarantine': { schedule: '5 0 * * *', run: () => runPharmacyExpiryAlertsAndQuarantine() },
  'pharmacy-reorder-monitor': { schedule: '0 6 * * *', run: () => runPharmacyReorderMonitor() },
  'pharmacy-recalls-monitor': { schedule: '0 */4 * * *', run: () => runPharmacyStandingRecallsMonitor() },
  'pharmacy-handover-ack-timeout': { schedule: '*/15 * * * *', run: () => runPharmacyHandoverAckTimeout() },
  // IT portal (PART T7)
  'it-integration-health': { schedule: '*/5 * * * *', run: async () => { await runEvaluateIntegrationHealth(); return { ok: 1 }; } },
  'it-downtime-lifecycle': { schedule: '* * * * *', run: async () => { await runManageDowntimeLifecycle(); return { ok: 1 }; } },
  'it-ticket-slas': { schedule: '*/5 * * * *', run: async () => { await runEvaluateTicketSlas(); return { ok: 1 }; } },
  'it-downtime-printouts': { schedule: '5 * * * *', run: async () => { await runVerifyDowntimePrintouts(); return { ok: 1 }; } },
  'it-autoclose-tickets': { schedule: '0 0 * * *', run: async () => { await runAutoCloseResolvedTickets(); return { ok: 1 }; } },
  'it-warranties-repairs': { schedule: '0 6 * * *', run: async () => { await runTrackWarrantiesAndRepairs(); return { ok: 1 }; } },
  'it-security-watch': { schedule: '*/15 * * * *', run: async () => { await runEvaluateSecurityWatch(); return { ok: 1 }; } },
  'it-archive-events': { schedule: '0 2 * * 0', run: async () => { await runArchiveIntegrationEvents(); return { ok: 1 }; } },
  'it-planned-downtime-reminders': { schedule: '*/15 * * * *', run: async () => { await runPlannedDowntimeReminders(); return { ok: 1 }; } },
  'it-handover-ack-timeout': { schedule: '*/10 * * * *', run: async () => { await runMonitorHandoverStatus(); return { ok: 1 }; } },
  // Manager on Duty portal (PART T7)
  'mod-morning-summary': { schedule: '0 7,8 * * *', run: () => runModMorningSummaryJob() },
  'mod-handover-timeout': { schedule: '*/15 * * * *', run: () => runModHandoverTimeoutChecker() },
  'mod-diversion-expiry': { schedule: '*/5 * * * *', run: () => runModDiversionExpiryChecker() },
  'mod-round-reminder': { schedule: '*/30 * * * *', run: () => runModRoundReminderChecker() },
  // Marketing & Partnerships portal (PART T7 / T8)
  'marketing-auto-checkout': { schedule: '0 20 * * *', run: () => runMarketingAutoCheckout() },
  'marketing-no-update-alerts': { schedule: '*/15 * * * *', run: () => runMarketingNoUpdateAlerts() },
  'marketing-inactive-partners': { schedule: '0 7 * * *', run: () => runMarketingInactivePartners() },
  'marketing-location-retention-purge': { schedule: '0 3 * * *', run: () => runMarketingLocationRetentionPurge() },
  'marketing-feedback-triggers': { schedule: '*/30 * * * *', run: () => runMarketingFeedbackTriggers() },
};

export async function runHospitalJob(name: string): Promise<Record<string, number>> {
  const job = HOSPITAL_JOBS[name];
  if (!job) {
    throw new Error(`Unknown hospital job: ${name}. Known jobs: ${Object.keys(HOSPITAL_JOBS).join(', ')}`);
  }

  try {
    const result = await job.run();
    logger.info({ job: name, ...result }, 'Hospital job finished');
    return result;
  } catch (err) {
    logger.error({ err, job: name }, 'Hospital job failed');
    await audit({
      userRole: 'system',
      action: 'hospital.job.failed',
      module: 'jobs',
      entityId: name,
      newValues: { error: err instanceof Error ? err.message : String(err) },
    });
    throw err;
  }
}

export function startHospitalJobs(): void {
  for (const [name, job] of Object.entries(HOSPITAL_JOBS)) {
    cron.schedule(
      job.schedule,
      () => {
        void runHospitalJob(name).catch(() => undefined);
      },
      { timezone: IST, name },
    );
  }
  logger.info({ jobs: Object.keys(HOSPITAL_JOBS) }, 'Hospital background jobs scheduled');
}
