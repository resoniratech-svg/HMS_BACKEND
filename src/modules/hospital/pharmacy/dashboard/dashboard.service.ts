import { prisma } from '../../../../db/prisma';

interface RequestActor {
  sub: string;
  hospitalId: string;
}

export class PharmacyDashboardService {
  static async getMetrics(actor: RequestActor, query: { storeId?: string }) {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    // 1. Pending OPD prescriptions
    const pendingOpdPrescriptionsCount = await prisma.medicationOrder.count({
      where: {
        hospitalId: actor.hospitalId,
        context: 'opd',
        pharmacyStatus: { in: ['pending', 'queried'] },
        status: 'active',
      },
    });

    // 2. Pending IPD ward orders
    const pendingIpdWardOrdersCount = await prisma.medicationOrder.count({
      where: {
        hospitalId: actor.hospitalId,
        context: 'ipd',
        pharmacyStatus: { in: ['pending', 'verified', 'queried'] },
        status: 'active',
      },
    });

    // 3. STAT orders
    const statOrdersCount = await prisma.medicationOrder.count({
      where: {
        hospitalId: actor.hospitalId,
        orderKind: 'stat',
        pharmacyStatus: { in: ['pending', 'verified'] },
        status: 'active',
      },
    });

    // 4. Near expiry count (within 90 days)
    let nearExpiryBatchesCount = 0;
    try {
      const nearExpiryRows: any = query.storeId
        ? await prisma.$queryRaw`
            SELECT COUNT(*)::int as count FROM near_expiry_view 
            WHERE hospital_id = ${actor.hospitalId}::uuid AND store_id = ${query.storeId}::uuid
          `
        : await prisma.$queryRaw`
            SELECT COUNT(*)::int as count FROM near_expiry_view 
            WHERE hospital_id = ${actor.hospitalId}::uuid
          `;
      nearExpiryBatchesCount = nearExpiryRows[0]?.count || 0;
    } catch {
      // Fallback if view query fails
      nearExpiryBatchesCount = 0;
    }

    // 5. Stockouts / Low stock
    let lowStockCount = 0;
    try {
      const lowStockRows: any = query.storeId
        ? await prisma.$queryRaw`
            SELECT COUNT(DISTINCT i.id)::int as count 
            FROM items i
            LEFT JOIN stock_balances_view sb ON sb.item_id = i.id AND sb.store_id = ${query.storeId}::uuid
            WHERE i.hospital_id = ${actor.hospitalId}::uuid 
              AND i.item_type = 'drug' 
              AND i.status = 'active'
              AND COALESCE(sb.available_qty, 0) <= COALESCE((i.attributes->>'reorder_level')::int, 0)
          `
        : await prisma.$queryRaw`
            SELECT COUNT(DISTINCT i.id)::int as count 
            FROM items i
            LEFT JOIN (
              SELECT item_id, SUM(available_qty) as total_stock 
              FROM stock_balances_view 
              WHERE hospital_id = ${actor.hospitalId}::uuid
              GROUP BY item_id
            ) sb ON sb.item_id = i.id
            WHERE i.hospital_id = ${actor.hospitalId}::uuid 
              AND i.item_type = 'drug' 
              AND i.status = 'active'
              AND COALESCE(sb.total_stock, 0) <= COALESCE((i.attributes->>'reorder_level')::int, 0)
          `;
      lowStockCount = lowStockRows[0]?.count || 0;
    } catch {
      lowStockCount = 0;
    }

    // 6. Today's pharmacy sales
    const todayBills = await prisma.bill.findMany({
      where: {
        hospitalId: actor.hospitalId,
        billType: { in: ['pharmacy_rx', 'pharmacy_walkin', 'otc', 'pharmacy_staff'] },
        createdAt: { gte: todayStart },
        status: { notIn: ['cancelled', 'void'] },
      },
      select: {
        id: true,
        totals: true,
      },
    });

    let todaySalesTotal = 0;
    for (const b of todayBills) {
      const t = b.totals as any;
      if (t && typeof t.net === 'number') {
        todaySalesTotal += t.net;
      } else if (t && typeof t.payable === 'number') {
        todaySalesTotal += t.payable;
      } else if (t && typeof t.gross === 'number') {
        todaySalesTotal += t.gross;
      }
    }

    // 7. Active ledger for current user or store
    const openLedgers = await prisma.cashLedger.findMany({
      where: {
        hospitalId: actor.hospitalId,
        status: 'open',
      },
      include: {
        counter: { select: { id: true, name: true, attributes: true } },
        user: { select: { id: true, name: true } },
      },
    });

    const pharmacyLedger = openLedgers.find((l: any) => {
      const attr = l.counter?.attributes as any;
      if (query.storeId && attr?.store_id === query.storeId) return true;
      return attr?.counter_kind === 'pharmacy';
    });

    // 8. Recent 5 dispensations
    const recentDispensationsWhere: any = {
      hospitalId: actor.hospitalId,
    };
    if (query.storeId) {
      recentDispensationsWhere.storeId = query.storeId;
    }

    const recentDispensations = await prisma.dispensation.findMany({
      where: recentDispensationsWhere,
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        dispenseNo: true,
        kind: true,
        status: true,
        createdAt: true,
        customer: true,
        patient: { select: { id: true, fullName: true, patientNo: true } },
      },
    });

    return {
      pendingOpdPrescriptionsCount,
      pendingIpdWardOrdersCount,
      statOrdersCount,
      nearExpiryBatchesCount,
      lowStockCount,
      todaySales: {
        billCount: todayBills.length,
        totalAmount: Number(todaySalesTotal.toFixed(2)),
      },
      activeLedger: pharmacyLedger
        ? {
            id: pharmacyLedger.id,
            status: pharmacyLedger.status,
            openingBalance: Number(pharmacyLedger.openingBalance),
            openedAt: pharmacyLedger.openedAt,
            openedBy: pharmacyLedger.user?.name,
            counterName: pharmacyLedger.counter?.name,
          }
        : null,
      recentDispensations,
    };
  }
}
