import cron from 'node-cron';
import { logger } from '../utils/logger';
import { audit } from '../utils/audit';
import { IST } from './helpers';
import { runInvoiceOverdue } from './invoiceOverdue';
import { runHospitalStatus } from './hospitalStatus';
import { runPaymentReminders } from './paymentReminders';
import { runTrialEnding } from './trialEnding';
import { runSupportAccessExpiry } from './supportAccessExpiry';
import { runTicketSla } from './ticketSla';
import { runTempPasswordCleanup } from './tempPasswordCleanup';
import { runSessionCleanup } from './sessionCleanup';
import { prisma } from '../db/prisma';
import { scanCredentialExpirations, reconcileDailyAttendance } from '../modules/hospital/hr/common/hrCron';
import { processExitDeactivations } from '../modules/hospital/hr/exits/exits.service';

async function runHrCredentialsExpiry(): Promise<Record<string, number>> {
  const hospitals = await prisma.hospital.findMany({ where: { status: 'active' }, select: { id: true } });
  let totalAlerts = 0;
  for (const h of hospitals) {
    const res = await scanCredentialExpirations(h.id);
    totalAlerts += res.alertsCount;
  }
  return { scannedHospitals: hospitals.length, alertsSent: totalAlerts };
}

async function runHrAttendanceReconciliation(): Promise<Record<string, number>> {
  const hospitals = await prisma.hospital.findMany({ where: { status: 'active' }, select: { id: true } });
  let totalMarked = 0;
  for (const h of hospitals) {
    const res = await reconcileDailyAttendance(h.id);
    totalMarked += res.autoMarkedCount;
  }
  return { processedHospitals: hospitals.length, absentMarked: totalMarked };
}

async function runHrExitDeactivations(): Promise<Record<string, number>> {
  const hospitals = await prisma.hospital.findMany({ where: { status: 'active' }, select: { id: true } });
  let totalDeactivated = 0;
  for (const h of hospitals) {
    const res = await processExitDeactivations(h.id);
    totalDeactivated += res.deactivatedCount;
  }
  return { processedHospitals: hospitals.length, deactivatedEmployees: totalDeactivated };
}

interface JobDef {
  schedule: string;
  run: () => Promise<Record<string, number>>;
}

// Spec 15.1 — all times IST
export const JOBS: Record<string, JobDef> = {
  'invoice-overdue':               { schedule: '0 1 * * *',    run: runInvoiceOverdue },
  'hospital-status':               { schedule: '15 1 * * *',   run: runHospitalStatus },
  'payment-reminders':             { schedule: '0 9 * * *',    run: runPaymentReminders },
  'trial-ending':                  { schedule: '0 9 * * *',    run: runTrialEnding },
  'support-access-expiry':         { schedule: '*/15 * * * *', run: runSupportAccessExpiry },
  'ticket-sla':                    { schedule: '*/15 * * * *', run: runTicketSla },
  'temp-password-cleanup':         { schedule: '*/15 * * * *', run: runTempPasswordCleanup },
  'session-cleanup':               { schedule: '0 2 * * *',    run: runSessionCleanup },
  'hr-credentials-expiry':         { schedule: '0 6 * * *',    run: runHrCredentialsExpiry },
  'hr-attendance-reconciliation':  { schedule: '0 2 * * *',    run: runHrAttendanceReconciliation },
  'hr-exit-deactivations':         { schedule: '0 1 * * *',    run: runHrExitDeactivations },
};

// Runs one job, logging the result; a failure is audited and never crashes the server
export async function runJob(name: string): Promise<Record<string, number>> {
  const job = JOBS[name];
  if (!job) throw new Error(`Unknown job: ${name}. Known jobs: ${Object.keys(JOBS).join(', ')}`);
  try {
    const result = await job.run();
    logger.info({ job: name, ...result }, 'Job finished');
    return result;
  } catch (err) {
    logger.error({ err, job: name }, 'Job failed');
    await audit({ action: 'job.failed', module: 'jobs', entityId: name, newValues: { error: err instanceof Error ? err.message : String(err) } });
    throw err;
  }
}

export function startJobs(): void {
  for (const [name, job] of Object.entries(JOBS)) {
    cron.schedule(job.schedule, () => { void runJob(name).catch(() => undefined); }, { timezone: IST, name });
  }
  logger.info({ jobs: Object.keys(JOBS) }, 'Background jobs started');
}
