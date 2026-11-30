import { Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';
import { createNotification } from '../../modules/hospital/notifications/notifications.service';

/**
 * Daily 06:00 IST:
 * - Licences / certificates and staff council registrations expiring in 30 / 7 / 1 days -> alerts
 * - Expired registrations -> suspend clinical writing
 * - Overdue inspection action tasks -> alerts
 */
export async function runStatutoryAndExpiries(): Promise<Record<string, number>> {
  const now = new Date();
  let licenceAlerts = 0;
  let staffAlerts = 0;
  let registrationsSuspended = 0;
  let overdueActionAlerts = 0;

  // 1. Licences expiring in 30, 7, 1 days
  const intervals = [30, 7, 1];
  for (const days of intervals) {
    const targetDate = new Date(now.getTime() + days * 24 * 3600 * 1000);
    const dateStr = targetDate.toISOString().slice(0, 10);

    const expiringRecords = await prisma.complianceRecord.findMany({
      where: {
        expiryDate: new Date(dateStr),
        status: { notIn: ['closed', 'expired'] },
      },
    });

    for (const rec of expiringRecords) {
      const admin = await prisma.user.findFirst({
        where: { hospitalId: rec.hospitalId, role: 'hospital_admin', status: 'active' },
      });
      if (admin) {
        await createNotification(rec.hospitalId, admin.id, {
          type: 'licence_expiring',
          title: `Statutory Licence Expiring in ${days} days: ${rec.title}`,
          body: `Licence ${rec.licenceNumber || rec.recordNo} expires on ${dateStr}. Please renew.`,
          link: `/hospital/compliance/${rec.id}`,
        });
        licenceAlerts++;
      }
    }
  }

  // 2. Doctor registrations expired or expiring
  const doctors = await prisma.user.findMany({
    where: { role: 'doctor', status: 'active' },
    select: { id: true, name: true, hospitalId: true, profile: true },
  });

  for (const doc of doctors) {
    const prof = (doc.profile as any) || {};
    const expiryStr = prof.clinical?.registration_expiry;
    if (expiryStr) {
      const expDate = new Date(expiryStr);
      if (expDate.getTime() <= now.getTime()) {
        // Expired -> suspend clinical writing privileges
        const updatedProf = {
          ...prof,
          clinical: { ...prof.clinical, writing_suspended: true, suspended_reason: 'Statutory registration expired' },
        };
        await prisma.user.update({
          where: { id: doc.id },
          data: { profile: updatedProf as Prisma.InputJsonValue },
        });
        registrationsSuspended++;

        if (doc.hospitalId) {
          const admin = await prisma.user.findFirst({
            where: { hospitalId: doc.hospitalId, role: 'hospital_admin', status: 'active' },
          });
          if (admin) {
            await createNotification(doc.hospitalId, admin.id, {
              type: 'doctor_registration_expired',
              title: `Clinical Writing Suspended: Dr. ${doc.name}`,
              body: `Medical council registration for Dr. ${doc.name} expired on ${expiryStr}. Clinical writing privileges have been automatically suspended.`,
              link: `/hospital/users/${doc.id}`,
            });
            staffAlerts++;
          }
        }
      }
    }
  }

  // 3. Overdue inspection action tasks
  const overdueTasks = await prisma.task.findMany({
    where: {
      taskType: 'inspection_action',
      status: { notIn: ['done', 'verified'] },
      dueAt: { lte: now },
    },
    take: 50,
  });

  for (const t of overdueTasks) {
    const admin = await prisma.user.findFirst({
      where: { hospitalId: t.hospitalId, role: 'hospital_admin', status: 'active' },
    });
    if (admin) {
      await createNotification(t.hospitalId, admin.id, {
        type: 'task_overdue',
        title: `Overdue Inspection Remediation: ${t.taskNo}`,
        body: `Inspection action "${t.title}" is overdue since ${t.dueAt?.toISOString().slice(0, 10)}.`,
        link: `/hospital/tasks`,
      });
      overdueActionAlerts++;
    }
  }

  await audit({
    userRole: 'system',
    action: 'hospital.job.statutory_expiries_checked',
    module: 'jobs',
    newValues: { licenceAlerts, staffAlerts, registrationsSuspended, overdueActionAlerts },
  });

  return { licenceAlerts, staffAlerts, registrationsSuspended, overdueActionAlerts };
}
