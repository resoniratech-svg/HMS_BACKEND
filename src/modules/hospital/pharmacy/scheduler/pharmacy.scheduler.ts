import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';
import { logger } from '../../../../utils/logger';
import { getNextSequenceNumber } from '../../common/numbering';

export async function runPharmacyExpiryAlertsAndQuarantine(): Promise<Record<string, number>> {
  const now = new Date();
  const thirtyDaysAhead = new Date(Date.now() + 30 * 86400000);
  let expiredMoved = 0;
  let nearExpiryAlerted = 0;

  try {
    // 1. Move expired batches in active stores to quarantine store
    const expiredBatches: any[] = await prisma.$queryRaw`
      SELECT 
        sb.hospital_id,
        sb.store_id,
        sb.item_id,
        sb.batch_no,
        sb.expiry_date,
        sb.available_qty as current_stock,
        i.name as item_name
      FROM stock_balances_view sb
      JOIN locations l ON l.id = sb.store_id
      JOIN items i ON i.id = sb.item_id
      WHERE sb.available_qty > 0
        AND sb.expiry_date < ${now}
        AND COALESCE(l.attributes->>'store_type', '') != 'quarantine'
    `;

    for (const batch of expiredBatches) {
      // Find quarantine store in same hospital
      const qStore = await prisma.location.findFirst({
        where: {
          hospitalId: batch.hospital_id,
          locationType: 'store',
          attributes: {
            path: ['store_type'],
            equals: 'quarantine',
          },
          status: 'active',
        },
      });

      if (qStore) {
        const qty = Number(batch.current_stock);
        await prisma.$transaction(async (tx: any) => {
          // Out of active store
          await tx.stockMovement.create({
            data: {
              hospitalId: batch.hospital_id,
              locationId: batch.store_id,
              itemId: batch.item_id,
              batchNo: batch.batch_no,
              expiryDate: new Date(batch.expiry_date),
              movementType: 'quarantine_out',
              qty: new Prisma.Decimal(-qty),
              referenceType: 'auto_expiry',
              reason: 'Automatic daily transfer of expired stock to quarantine',
            },
          });

          // In to quarantine store
          await tx.stockMovement.create({
            data: {
              hospitalId: batch.hospital_id,
              locationId: qStore.id,
              itemId: batch.item_id,
              batchNo: batch.batch_no,
              expiryDate: new Date(batch.expiry_date),
              movementType: 'quarantine_in',
              qty: new Prisma.Decimal(qty),
              referenceType: 'auto_expiry',
              reason: 'Automatic daily transfer of expired stock to quarantine',
            },
          });
        });
        expiredMoved++;
      }
    }

    // 2. Alert for batches expiring within 30 days
    const nearExpiryBatches: any[] = await prisma.$queryRaw`
      SELECT 
        sb.hospital_id,
        sb.store_id,
        sb.item_id,
        sb.batch_no,
        sb.expiry_date,
        sb.available_qty as current_stock,
        i.name as item_name
      FROM stock_balances_view sb
      JOIN locations l ON l.id = sb.store_id
      JOIN items i ON i.id = sb.item_id
      WHERE sb.available_qty > 0
        AND sb.expiry_date >= ${now}
        AND sb.expiry_date <= ${thirtyDaysAhead}
        AND COALESCE(l.attributes->>'store_type', '') != 'quarantine'
    `;

    for (const batch of nearExpiryBatches) {
      // Find pharmacy incharge or staff to alert
      const incharge = await prisma.user.findFirst({
        where: {
          hospitalId: batch.hospital_id,
          subRole: 'pharmacy_incharge',
          status: 'active',
        },
      });

      if (incharge) {
        await prisma.alert.create({
          data: {
            hospitalId: batch.hospital_id,
            toUserId: incharge.id,
            level: 2,
            message: `Batch ${batch.batch_no} of ${batch.item_name} expires soon (${new Date(batch.expiry_date).toISOString().slice(0, 10)}) - Qty: ${batch.current_stock}`,
            alertType: 'near_expiry_warning',
            status: 'open',
          },
        });
        nearExpiryAlerted++;
      }
    }
  } catch (err) {
    logger.error({ err }, 'Error in runPharmacyExpiryAlertsAndQuarantine');
  }

  return { expiredMoved, nearExpiryAlerted };
}

export async function runPharmacyReorderMonitor(): Promise<Record<string, number>> {
  let purchaseRequestsCreated = 0;

  try {
    const lowStockItems: any[] = await prisma.$queryRaw`
      SELECT 
        i.hospital_id,
        i.id as item_id,
        i.name as item_name,
        COALESCE((i.attributes->>'reorder_level')::int, 0) as reorder_level,
        COALESCE(sb.total_stock, 0) as current_stock
      FROM items i
      LEFT JOIN (
        SELECT item_id, SUM(available_qty) as total_stock 
        FROM stock_balances_view 
        GROUP BY item_id
      ) sb ON sb.item_id = i.id
      WHERE i.item_type = 'drug'
        AND i.status = 'active'
        AND COALESCE((i.attributes->>'reorder_level')::int, 0) > 0
        AND COALESCE(sb.total_stock, 0) <= COALESCE((i.attributes->>'reorder_level')::int, 0)
    `;

    // Group low stock items by hospital
    const byHospital = new Map<string, any[]>();
    for (const row of lowStockItems) {
      const list = byHospital.get(row.hospital_id) || [];
      list.push(row);
      byHospital.set(row.hospital_id, list);
    }

    for (const [hospitalId, items] of byHospital.entries()) {
      // Find central pharmacy store
      const centralStore = await prisma.location.findFirst({
        where: {
          hospitalId,
          locationType: 'store',
          attributes: {
            path: ['store_type'],
            equals: 'central',
          },
          status: 'active',
        },
      });

      if (!centralStore) continue;

      // Check if open purchase request exists today
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const existingPr = await prisma.stockDocument.findFirst({
        where: {
          hospitalId,
          docType: 'purchase_request',
          status: 'draft',
          createdAt: { gte: today },
        },
      });

      if (!existingPr) {
        const docNo = await getNextSequenceNumber(hospitalId, 'purchase_request');
        const lines = items.map((it) => {
          const shortage = Math.max(1, Number(it.reorder_level) * 2 - Number(it.current_stock));
          return {
            item_id: it.item_id,
            item_name: it.item_name,
            current_stock: Number(it.current_stock),
            reorder_level: Number(it.reorder_level),
            requested_qty: shortage,
          };
        });

        await prisma.stockDocument.create({
          data: {
            hospitalId,
            docType: 'purchase_request',
            docNo,
            fromLocationId: centralStore.id,
            status: 'draft',
            lines,
            totals: {
              source: 'auto_reorder_cron',
              item_count: items.length,
            },
          },
        });
        purchaseRequestsCreated++;
      }
    }
  } catch (err) {
    logger.error({ err }, 'Error in runPharmacyReorderMonitor');
  }

  return { purchaseRequestsCreated };
}

export async function runPharmacyStandingRecallsMonitor(): Promise<Record<string, number>> {
  let remindersSent = 0;
  try {
    const oneDayAgo = new Date(Date.now() - 24 * 3600 * 1000);
    const openRecalls = await prisma.drugRecall.findMany({
      where: {
        status: 'open',
        createdAt: { lte: oneDayAgo },
      },
    });

    for (const recall of openRecalls) {
      const incharge = await prisma.user.findFirst({
        where: {
          hospitalId: recall.hospitalId,
          subRole: 'pharmacy_incharge',
          status: 'active',
        },
      });

      if (incharge) {
        await prisma.alert.create({
          data: {
            hospitalId: recall.hospitalId,
            toUserId: incharge.id,
            level: 3,
            message: `Reminder: Drug recall ${recall.recallNo} for batch ${recall.batchNos.join(', ')} is still OPEN after 24 hours.`,
            alertType: 'drug_recall_reminder',
            status: 'open',
          },
        });
        remindersSent++;
      }
    }
  } catch (err) {
    logger.error({ err }, 'Error in runPharmacyStandingRecallsMonitor');
  }

  return { remindersSent };
}

export async function runPharmacyHandoverAckTimeout(): Promise<Record<string, number>> {
  let timedOutHandovers = 0;
  try {
    const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000);
    const unacknowledged = await prisma.handover.findMany({
      where: {
        scope: 'pharmacy_shift',
        status: 'pending',
        createdAt: { lte: twoHoursAgo },
      },
    });

    for (const h of unacknowledged) {
      if (h.toUserId) {
        await prisma.alert.create({
          data: {
            hospitalId: h.hospitalId,
            toUserId: h.toUserId,
            level: 3,
            message: `Urgent: Pharmacy handover from shift ${h.shiftName || ''} is unacknowledged after 2 hours.`,
            alertType: 'pharmacy_handover_timeout',
            status: 'open',
          },
        });
        timedOutHandovers++;
      }
    }
  } catch (err) {
    logger.error({ err }, 'Error in runPharmacyHandoverAckTimeout');
  }

  return { timedOutHandovers };
}
