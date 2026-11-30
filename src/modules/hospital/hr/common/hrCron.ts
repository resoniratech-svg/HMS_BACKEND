import cron from 'node-cron';
import { prisma } from '../../../../db/prisma';
import { createNotification } from '../../notifications/notifications.service';
import { processExitDeactivations } from '../exits/exits.service';

/**
 * Scans active employees for medical/clinical credentials expiring in the next 30 days (or expired).
 */
export async function scanCredentialExpirations(hospitalId: string) {
  const activeEmployees = await prisma.employee.findMany({
    where: { hospitalId, status: 'active' },
    select: { id: true, userId: true, employeeCode: true, fullName: true, credentials: true },
  });

  const now = new Date();
  const alertThreshold = new Date(Date.now() + 30 * 24 * 3600 * 1000);

  const hrUsers = await prisma.user.findMany({
    where: {
      hospitalId,
      status: 'active',
      OR: [{ role: 'hospital_admin' }, { subRole: 'hr_executive' }],
    },
    select: { id: true },
  });

  let alertsCount = 0;

  for (const emp of activeEmployees) {
    const creds = Array.isArray(emp.credentials) ? emp.credentials : [];
    for (const c of creds as any[]) {
      const expStr = c.valid_until || c.expiry_date;
      if (!expStr) continue;
      const expiry = new Date(expStr);

      if (expiry <= alertThreshold) {
        const isExpired = expiry <= now;
        const msg = isExpired
          ? `Credential EXPIRED: ${c.type || 'Licence'} for ${emp.fullName} (${emp.employeeCode}) expired on ${expStr}. Action required.`
          : `Credential EXPIRING SOON: ${c.type || 'Licence'} for ${emp.fullName} (${emp.employeeCode}) expires on ${expStr}.`;

        for (const u of hrUsers) {
          await createNotification(hospitalId, u.id, {
            type: isExpired ? 'CREDENTIAL_EXPIRED' : 'CREDENTIAL_EXPIRING',
            title: isExpired ? 'Staff Credential Expired' : 'Staff Credential Expiring Soon',
            body: msg,
            data: { employeeId: emp.id, credentialType: c.type, expiryDate: expStr },
          }).catch(() => {});
        }

        if (emp.userId) {
          await createNotification(hospitalId, emp.userId, {
            type: isExpired ? 'CREDENTIAL_EXPIRED' : 'CREDENTIAL_EXPIRING',
            title: isExpired ? 'Your Credential Has Expired' : 'Your Credential Is Expiring Soon',
            body: msg,
            data: { employeeId: emp.id, credentialType: c.type, expiryDate: expStr },
          }).catch(() => {});
        }

        alertsCount++;
      }
    }
  }

  return { success: true, alertsCount };
}

/**
 * Reconciles daily attendance: auto-marks 'absent' for employees who had a scheduled published shift
 * but did not clock in or out.
 */
export async function reconcileDailyAttendance(hospitalId: string, targetDate?: string) {
  const dateStr = targetDate || new Date(Date.now() - 24 * 3600 * 1000).toISOString().split('T')[0];
  const targetDay = new Date(`${dateStr}T00:00:00Z`);
  const nextDay = new Date(targetDay);
  nextDay.setDate(nextDay.getDate() + 1);

  // Find all published non-absent shifts for targetDate
  const scheduledShifts = await prisma.dutyRoster.findMany({
    where: {
      hospitalId,
      status: 'published',
      absent: false,
      dutyKind: 'shift',
      startsAt: { gte: targetDay, lt: nextDay },
    },
    select: {
      id: true,
      employeeId: true,
      shiftName: true,
      startsAt: true,
      endsAt: true,
    },
  });

  let autoMarkedCount = 0;

  for (const shift of scheduledShifts) {
    if (!shift.employeeId) continue;

    // Check if an attendance record already exists for this date
    const existing = await prisma.attendance.findFirst({
      where: {
        hospitalId,
        employeeId: shift.employeeId,
        workDate: targetDay,
      },
    });

    if (!existing) {
      // Check if employee had an approved leave on this date
      const onLeave = await prisma.leaveRequest.findFirst({
        where: {
          hospitalId,
          employeeId: shift.employeeId,
          status: 'approved',
          fromDate: { lte: targetDay },
          toDate: { gte: targetDay },
        },
      });

      const status = onLeave ? 'leave' : 'absent';

      // Auto-create attendance record
      await prisma.attendance.create({
        data: {
          hospitalId,
          employeeId: shift.employeeId,
          workDate: targetDay,
          rosterIds: [shift.id],
          status,
        },
      });
      autoMarkedCount++;
    }
  }

  return { success: true, date: dateStr, autoMarkedCount };
}

/**
 * Initializes HR periodic cron jobs with Asia/Kolkata timezone.
 */
export function initHrCronJobs() {
  // 1. Daily Credentials Expiry Scan (06:00 IST)
  cron.schedule(
    '0 6 * * *',
    async () => {
      try {
        const hospitals = await prisma.hospital.findMany({
          where: { status: 'active' },
          select: { id: true },
        });
        for (const h of hospitals) {
          await scanCredentialExpirations(h.id);
        }
      } catch (err) {
        console.error('HR Cron Error (Credentials Expiry):', err);
      }
    },
    { timezone: 'Asia/Kolkata' },
  );

  // 2. Daily Attendance Reconciliation (02:00 IST)
  cron.schedule(
    '0 2 * * *',
    async () => {
      try {
        const hospitals = await prisma.hospital.findMany({
          where: { status: 'active' },
          select: { id: true },
        });
        for (const h of hospitals) {
          await reconcileDailyAttendance(h.id);
        }
      } catch (err) {
        console.error('HR Cron Error (Attendance Reconciliation):', err);
      }
    },
    { timezone: 'Asia/Kolkata' },
  );

  // 3. Daily Exit Deactivations (01:00 IST)
  cron.schedule(
    '0 1 * * *',
    async () => {
      try {
        const hospitals = await prisma.hospital.findMany({
          where: { status: 'active' },
          select: { id: true },
        });
        for (const h of hospitals) {
          await processExitDeactivations(h.id);
        }
      } catch (err) {
        console.error('HR Cron Error (Exit Deactivations):', err);
      }
    },
    { timezone: 'Asia/Kolkata' },
  );
}
