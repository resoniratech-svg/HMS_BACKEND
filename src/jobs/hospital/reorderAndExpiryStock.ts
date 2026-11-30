import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';
import { createNotification } from '../../modules/hospital/notifications/notifications.service';
import { getReorderAlerts, getNearExpiryBatches } from '../../modules/hospital/store/store.service';

/**
 * Daily 07:00 IST:
 * - Checks items below reorder level and batches expiring within 30 days
 * - Generates store alert notifications for hospital admin
 */
export async function runReorderAndExpiryStock(): Promise<Record<string, number>> {
  const hospitals = await prisma.hospital.findMany({
    where: { status: 'active' },
    select: { id: true, name: true },
  });

  let totalReorderAlerts = 0;
  let totalExpiryAlerts = 0;

  for (const h of hospitals) {
    try {
      const [reorderItems, expiringBatches] = await Promise.all([
        getReorderAlerts(h.id),
        getNearExpiryBatches(h.id, 30),
      ]);

      const admin = await prisma.user.findFirst({
        where: { hospitalId: h.id, role: 'hospital_admin', status: 'active' },
      });

      if (admin && reorderItems.length > 0) {
        await createNotification(h.id, admin.id, {
          type: 'stock_reorder_needed',
          title: `Low Stock Alert: ${reorderItems.length} items below reorder level`,
          body: `${reorderItems.slice(0, 3).map((i) => i.name).join(', ')} require replenishment.`,
          link: `/hospital/store/reorder-alerts`,
        });
        totalReorderAlerts += reorderItems.length;
      }

      if (admin && expiringBatches.length > 0) {
        await createNotification(h.id, admin.id, {
          type: 'stock_expiring_soon',
          title: `Near Expiry Alert: ${expiringBatches.length} batches expiring in 30 days`,
          body: `${expiringBatches.slice(0, 3).map((b) => `${b.itemName} (Batch: ${b.batchNo})`).join(', ')} expiring soon.`,
          link: `/hospital/store/near-expiry`,
        });
        totalExpiryAlerts += expiringBatches.length;
      }
    } catch {
      // Continue to other hospitals if one fails
    }
  }

  await audit({
    userRole: 'system',
    action: 'hospital.job.reorder_expiry_checked',
    module: 'jobs',
    newValues: { totalReorderAlerts, totalExpiryAlerts },
  });

  return { totalReorderAlerts, totalExpiryAlerts };
}
