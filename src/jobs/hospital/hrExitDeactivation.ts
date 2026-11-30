import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';
import { createNotification } from '../../modules/hospital/notifications/notifications.service';

/**
 * Daily:
 * - Scans users whose exit_date <= today and deactivates their accounts
 * - Notifies hospital admin
 */
export async function runHrExitDeactivation(): Promise<Record<string, number>> {
  const today = new Date();
  today.setHours(23, 59, 59, 999);

  const departingUsers = await prisma.user.findMany({
    where: {
      status: 'active',
      exitDate: { lte: today },
    },
    select: {
      id: true,
      name: true,
      email: true,
      hospitalId: true,
      role: true,
      exitDate: true,
    },
  });

  let deactivatedCount = 0;

  for (const u of departingUsers) {
    await prisma.user.update({
      where: { id: u.id },
      data: { status: 'inactive' },
    });
    deactivatedCount++;

    if (u.hospitalId) {
      const admin = await prisma.user.findFirst({
        where: { hospitalId: u.hospitalId, role: 'hospital_admin', status: 'active' },
      });
      if (admin) {
        await createNotification(u.hospitalId, admin.id, {
          type: 'staff_exit_deactivated',
          title: `Staff Account Deactivated: ${u.name}`,
          body: `Account for ${u.name} (${u.role}) has reached exit date ${u.exitDate?.toISOString().slice(0, 10)} and was deactivated.`,
          link: `/hospital/users/${u.id}`,
        });
      }
    }
  }

  await audit({
    userRole: 'system',
    action: 'hospital.job.hr_exit_deactivated',
    module: 'jobs',
    newValues: { deactivatedCount },
  });

  return { deactivatedCount };
}
