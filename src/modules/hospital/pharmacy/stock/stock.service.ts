import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { lockAndVerifyStock } from '../../core/stock/stock.service';
import { PharmacyStockAdjustmentInput } from './stock.schemas';

export interface StockListParams {
  storeId?: string;
  filter?: 'low' | 'expiring30' | 'expiring60' | 'expiring90' | 'expired' | 'schedule';
  schedule?: string;
  manufacturer?: string;
  search?: string;
  page?: number;
  limit?: number;
}

/**
 * Lists pharmacy stock aggregated by store, item, batch, expiry, and status.
 */
export async function listPharmacyStock(hospitalId: string, params: StockListParams) {
  const page = params.page ?? 1;
  const limit = Math.min(params.limit ?? 50, 100);
  const skip = (page - 1) * limit;

  // Base query from stock_balances_view
  let whereClause = `WHERE sb.hospital_id = $1::uuid`;
  const values: any[] = [hospitalId];
  let idx = 2;

  if (params.storeId) {
    whereClause += ` AND sb.store_id = $${idx}::uuid`;
    values.push(params.storeId);
    idx++;
  }

  if (params.filter === 'expired') {
    whereClause += ` AND sb.expiry_status = 'expired'`;
  } else if (params.filter === 'expiring30') {
    whereClause += ` AND sb.expiry_status IN ('expired', 'expiring_30')`;
  } else if (params.filter === 'expiring60') {
    whereClause += ` AND sb.expiry_status IN ('expired', 'expiring_30', 'expiring_60')`;
  } else if (params.filter === 'expiring90') {
    whereClause += ` AND sb.expiry_status IN ('expired', 'expiring_30', 'expiring_60', 'expiring_90')`;
  }

  if (params.schedule) {
    whereClause += ` AND UPPER(sb.schedule) = UPPER($${idx})`;
    values.push(params.schedule);
    idx++;
  }

  if (params.manufacturer) {
    whereClause += ` AND i.attributes->>'manufacturer' ILIKE $${idx}`;
    values.push(`%${params.manufacturer}%`);
    idx++;
  }

  if (params.search) {
    whereClause += ` AND (
      sb.item_name ILIKE $${idx} OR
      sb.item_code ILIKE $${idx} OR
      sb.brand ILIKE $${idx} OR
      sb.generic ILIKE $${idx} OR
      sb.batch_no ILIKE $${idx}
    )`;
    values.push(`%${params.search}%`);
    idx++;
  }

  // Count total matching rows
  const countSql = `
    SELECT COUNT(*)::int AS total
    FROM stock_balances_view sb
    JOIN items i ON sb.item_id = i.id
    ${whereClause}
  `;
  const countRes = await prisma.$queryRawUnsafe<Array<{ total: number }>>(countSql, ...values);
  const total = Number(countRes[0]?.total ?? 0);

  // Fetch paginated data
  const dataSql = `
    SELECT
      sb.hospital_id AS "hospitalId",
      sb.store_id AS "storeId",
      loc.name AS "storeName",
      sb.item_id AS "itemId",
      sb.item_name AS "itemName",
      sb.item_code AS "itemCode",
      sb.brand,
      sb.generic,
      sb.strength,
      sb.dosage_form AS "dosageForm",
      i.pack,
      i.attributes->>'manufacturer' AS manufacturer,
      i.attributes->>'rack' AS rack,
      i.reorder_level::float AS "reorderLevel",
      sb.schedule,
      sb.batch_no AS "batchNo",
      to_char(sb.expiry_date, 'YYYY-MM-DD') AS "expiryDate",
      sb.mrp::float AS mrp,
      sb.purchase_rate::float AS "purchaseRate",
      sb.available_qty::float AS "availableQty",
      sb.expiry_status AS "expiryStatus",
      COALESCE((loc.attributes->>'store_type' = 'quarantine'), false) AS "isQuarantined"
    FROM stock_balances_view sb
    JOIN items i ON sb.item_id = i.id
    JOIN locations loc ON sb.store_id = loc.id
    ${whereClause}
    ORDER BY sb.expiry_date ASC, sb.item_name ASC
    OFFSET $${idx} LIMIT $${idx + 1}
  `;
  values.push(skip, limit);

  const rows = await prisma.$queryRawUnsafe<any[]>(dataSql, ...values);

  // Fetch active recalls for these items to flag recalled batches
  const itemIds = [...new Set(rows.map((r) => r.itemId))];
  const activeRecalls = await prisma.drugRecall.findMany({
    where: { hospitalId, itemId: { in: itemIds }, status: 'open' },
    select: { itemId: true, batchNos: true, recallNo: true },
  });

  const recallMap = new Map<string, string>(); // key: itemId:batchNo -> recallNo
  activeRecalls.forEach((rec) => {
    rec.batchNos.forEach((b) => recallMap.set(`${rec.itemId}:${b}`, rec.recallNo));
  });

  const items = rows.map((r) => {
    const isRecalled = recallMap.has(`${r.itemId}:${r.batchNo}`);
    let computedStatus = r.expiryStatus;
    if (r.isQuarantined) {
      computedStatus = 'quarantined';
    } else if (isRecalled) {
      computedStatus = 'recalled';
    } else if (r.expiryStatus === 'expired') {
      computedStatus = 'expired_blocked';
    } else if (r.availableQty <= r.reorderLevel) {
      computedStatus = 'low_stock';
    }

    return {
      ...r,
      isRecalled,
      recallNo: isRecalled ? recallMap.get(`${r.itemId}:${r.batchNo}`) : null,
      status: computedStatus,
    };
  });

  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Returns all batches for a specific item in a store ordered by expiry.
 */
export async function getItemBatches(hospitalId: string, itemId: string, storeId?: string) {
  let sql = `
    SELECT
      sb.store_id AS "storeId",
      loc.name AS "storeName",
      sb.item_id AS "itemId",
      sb.batch_no AS "batchNo",
      to_char(sb.expiry_date, 'YYYY-MM-DD') AS "expiryDate",
      sb.mrp::float AS mrp,
      sb.purchase_rate::float AS "purchaseRate",
      sb.schedule,
      sb.available_qty::float AS "availableQty",
      sb.expiry_status AS "expiryStatus"
    FROM stock_balances_view sb
    JOIN locations loc ON sb.store_id = loc.id
    WHERE sb.hospital_id = $1::uuid
      AND sb.item_id = $2::uuid
  `;
  const values: any[] = [hospitalId, itemId];

  if (storeId) {
    sql += ` AND sb.store_id = $3::uuid`;
    values.push(storeId);
  }

  sql += ` ORDER BY sb.expiry_date ASC, sb.batch_no ASC`;

  const rows = await prisma.$queryRawUnsafe<any[]>(sql, ...values);

  // Check active recalls
  const recalls = await prisma.drugRecall.findMany({
    where: { hospitalId, itemId, status: 'open' },
    select: { batchNos: true, recallNo: true },
  });
  const recalledBatches = new Set<string>();
  recalls.forEach((r) => r.batchNos.forEach((b) => recalledBatches.add(b)));

  return rows.map((r) => ({
    ...r,
    isBlocked: r.expiryStatus === 'expired' || recalledBatches.has(r.batchNo),
    isRecalled: recalledBatches.has(r.batchNo),
  }));
}

/**
 * Initiates an inter-store stock transfer (PART T4, Module 7):
 * Deducts stock from source store via transfer_out. Target store must receive to complete transfer.
 */
export async function transferStock(
  hospitalId: string,
  input: {
    fromLocationId: string;
    toLocationId: string;
    lines: Array<{ itemId: string; batchNo: string; qty: number }>;
    reason?: string;
  },
  actorId: string,
) {
  if (input.fromLocationId === input.toLocationId) {
    throw Object.assign(new Error('Source and destination stores cannot be the same'), {
      status: 400,
      code: 'SAME_STORE_TRANSFER',
    });
  }

  const [fromStore, toStore] = await Promise.all([
    prisma.location.findFirstOrThrow({ where: { id: input.fromLocationId, hospitalId, locationType: 'store' } }),
    prisma.location.findFirstOrThrow({ where: { id: input.toLocationId, hospitalId, locationType: 'store' } }),
  ]);

  const docNo = await getNextSequenceNumber(hospitalId, 'transfer');

  return prisma.$transaction(async (tx) => {
    // 1. Verify and lock stock for each line
    const transferLines: any[] = [];
    let totalQty = 0;

    for (const line of input.lines) {
      const stockInfo = await lockAndVerifyStock(
        tx,
        hospitalId,
        input.fromLocationId,
        line.itemId,
        line.batchNo,
        line.qty,
      );

      transferLines.push({
        itemId: line.itemId,
        batchNo: line.batchNo,
        expiryDate: stockInfo.expiryDate ? stockInfo.expiryDate.toISOString().slice(0, 10) : null,
        qty: line.qty,
        mrp: stockInfo.mrp,
        purchaseRate: stockInfo.purchaseRate,
        schedule: stockInfo.schedule,
      });

      totalQty += line.qty;
    }

    // 2. Create stock_documents record
    const transferDoc = await tx.stockDocument.create({
      data: {
        hospitalId,
        docType: 'transfer',
        docNo,
        fromLocationId: input.fromLocationId,
        toLocationId: input.toLocationId,
        lines: transferLines as Prisma.InputJsonValue,
        totals: {
          totalQty,
          totalLines: transferLines.length,
          reason: input.reason ?? 'Inter-store transfer',
        },
        status: 'submitted', // In transit awaiting receipt
        createdBy: actorId,
        updatedBy: actorId,
      },
    });

    // 3. Post transfer_out movements from source store
    for (const line of transferLines) {
      await tx.stockMovement.create({
        data: {
          hospitalId,
          itemId: line.itemId,
          locationId: input.fromLocationId,
          batchNo: line.batchNo,
          expiryDate: line.expiryDate ? new Date(line.expiryDate) : null,
          qty: new Prisma.Decimal(-line.qty),
          rate: new Prisma.Decimal(line.purchaseRate),
          mrp: new Prisma.Decimal(line.mrp),
          purchaseRate: new Prisma.Decimal(line.purchaseRate),
          schedule: line.schedule,
          movementType: 'transfer_out',
          documentId: transferDoc.id,
          referenceType: 'stock_document',
          referenceId: transferDoc.id,
          reason: `Transfer out to ${toStore.name}`.slice(0, 60),
          createdBy: actorId,
        },
      });
    }

    await audit({
      userId: actorId,
      hospitalId,
      action: 'pharmacy.stock.transfer_dispatched',
      module: 'pharmacy',
      entityId: transferDoc.id,
      newValues: { docNo, from: fromStore.name, to: toStore.name, totalQty },
    });

    return transferDoc;
  });
}

/**
 * Confirms receipt of transferred stock at the destination store (PART T4).
 * Transitions transfer document to 'received' and posts transfer_in movements.
 */
export async function receiveStockTransfer(
  hospitalId: string,
  docId: string,
  actorId: string,
) {
  const doc = await prisma.stockDocument.findFirstOrThrow({
    where: { id: docId, hospitalId, docType: 'transfer' },
    include: { toLocation: true, fromLocation: true },
  });

  if (doc.status === 'received') {
    throw Object.assign(new Error('Transfer document has already been received'), {
      status: 409,
      code: 'ALREADY_RECEIVED',
    });
  }

  if (doc.status === 'cancelled') {
    throw Object.assign(new Error('Transfer document is cancelled'), {
      status: 409,
      code: 'TRANSFER_CANCELLED',
    });
  }

  const lines = (doc.lines as any[]) || [];

  return prisma.$transaction(async (tx) => {
    // 1. Post transfer_in movements to target store
    for (const line of lines) {
      await tx.stockMovement.create({
        data: {
          hospitalId,
          itemId: line.itemId,
          locationId: doc.toLocationId!,
          batchNo: line.batchNo,
          expiryDate: line.expiryDate ? new Date(line.expiryDate) : null,
          qty: new Prisma.Decimal(line.qty),
          rate: new Prisma.Decimal(line.purchaseRate ?? line.rate ?? 0),
          mrp: new Prisma.Decimal(line.mrp ?? 0),
          purchaseRate: new Prisma.Decimal(line.purchaseRate ?? 0),
          schedule: line.schedule ?? null,
          movementType: 'transfer_in',
          documentId: doc.id,
          referenceType: 'stock_document',
          referenceId: doc.id,
          reason: `Transfer in from ${doc.fromLocation?.name ?? 'Store'}`.slice(0, 60),
          createdBy: actorId,
        },
      });
    }

    // 2. Mark document received
    const updated = await tx.stockDocument.update({
      where: { id: doc.id },
      data: {
        status: 'received',
        updatedBy: actorId,
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: 'pharmacy.stock.transfer_received',
      module: 'pharmacy',
      entityId: doc.id,
      newValues: { docNo: doc.docNo, receivedAt: new Date().toISOString() },
    });

    return updated;
  });
}

/**
 * Lists stock transfers for pharmacy stores.
 */
export async function listStockTransfers(
  hospitalId: string,
  params?: { storeId?: string; status?: string; page?: number; limit?: number }
) {
  const where: any = {
    hospitalId,
    docType: 'transfer',
  };
  if (params?.status && params.status !== 'all') {
    where.status = params.status;
  }
  if (params?.storeId) {
    where.OR = [
      { fromLocationId: params.storeId },
      { toLocationId: params.storeId },
    ];
  }

  const limit = Math.min(params?.limit ?? 50, 100);
  const page = params?.page ?? 1;
  const skip = (page - 1) * limit;

  const [total, transfers] = await Promise.all([
    prisma.stockDocument.count({ where }),
    prisma.stockDocument.findMany({
      where,
      include: {
        fromLocation: { select: { id: true, name: true, code: true } },
        toLocation: { select: { id: true, name: true, code: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
  ]);

  return {
    transfers,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Creates a physical inventory stock adjustment in pharmacy stores (breakage, expiry, audit variance).
 * Requires pharmacy_incharge or admin authorization if variance value > ₹1000 or includes controlled drugs.
 */
export async function createPharmacyStockAdjustment(
  hospitalId: string,
  input: PharmacyStockAdjustmentInput,
  actor: { sub: string; role: string; extraAccess?: string[] }
) {
  const store = await prisma.location.findFirst({
    where: { id: input.storeId, hospitalId, locationType: 'store' },
  });
  if (!store) {
    throw Object.assign(
      new Error(`Store location with ID "${input.storeId}" not found.`),
      { status: 404, code: 'STORE_NOT_FOUND' }
    );
  }

  const itemIds = [...new Set(input.lines.map((l) => l.itemId))];
  const items = await prisma.item.findMany({
    where: { id: { in: itemIds }, hospitalId },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));

  // Check if any line affects a controlled drug or total value > 1000
  let totalAdjustmentValue = 0;
  let hasControlledDrug = false;

  for (const line of input.lines) {
    const item = itemMap.get(line.itemId);
    const attrs = (item?.attributes as Record<string, any>) || {};
    if (attrs.controlled || attrs.schedule === 'X') {
      hasControlledDrug = true;
    }
    const rate = line.rate ?? (line as any).unitCost ?? Number(attrs.rate ?? attrs.mrp ?? 0);
    const adjQty = line.adjustmentQty ?? ((line as any).adjustType === 'decrease' ? -Math.abs((line as any).qty) : (line as any).qty ?? 0);
    totalAdjustmentValue += Math.abs(adjQty * rate);
  }

  const dbUser = await prisma.user.findFirst({ where: { id: actor.sub, hospitalId } });
  const userProfile = (dbUser?.profile as Record<string, any>) || {};
  const isIncharge =
    actor.role === 'admin' ||
    actor.role === 'super_admin' ||
    actor.role === 'pharmacy_incharge' ||
    (actor as any).subRole === 'pharmacy_incharge' ||
    dbUser?.subRole === 'pharmacy_incharge' ||
    Boolean(userProfile.is_incharge || userProfile.pharmacy_incharge) ||
    Boolean(actor.extraAccess?.includes('pharmacy_incharge'));

  if ((hasControlledDrug || totalAdjustmentValue > 1000) && !isIncharge) {
    throw Object.assign(
      new Error(
        `High-value stock adjustment (₹${totalAdjustmentValue.toFixed(2)}) or controlled drug adjustment requires pharmacy_incharge approval.`
      ),
      { status: 403, code: 'FORBIDDEN_INCHARGE_REQUIRED' }
    );
  }

  const docNo = await getNextSequenceNumber(hospitalId, 'adjustment');

  return prisma.$transaction(async (tx) => {
    const enrichedLines = [];

    for (const line of input.lines) {
      const item = itemMap.get(line.itemId);
      const attrs = (item?.attributes as Record<string, any>) || {};
      const rate = line.rate ?? (line as any).unitCost ?? Number(attrs.rate ?? attrs.mrp ?? 0);
      const adjQty = line.adjustmentQty ?? ((line as any).adjustType === 'decrease' ? -Math.abs((line as any).qty) : (line as any).qty ?? 0);

      enrichedLines.push({
        itemId: line.itemId,
        itemCode: item?.code ?? '',
        itemName: item?.name ?? '',
        batchNo: line.batchNo,
        physicalQty: line.physicalQty,
        systemQty: line.systemQty,
        adjustmentQty: adjQty,
        rate,
        reason: line.reason ?? input.reason,
      });

      const movementType = adjQty >= 0 ? 'adjustment_in' : 'adjustment_out';

      await tx.stockMovement.create({
        data: {
          hospitalId,
          itemId: line.itemId,
          locationId: input.storeId,
          batchNo: line.batchNo,
          qty: new Prisma.Decimal(adjQty),
          rate: new Prisma.Decimal(rate),
          movementType,
          referenceType: 'stock_document',
          reason: `Pharmacy Stock Adj: ${input.reason} (${input.notes ?? ''})`.slice(0, 60),
          createdBy: actor.sub,
        },
      });
    }

    const doc = await tx.stockDocument.create({
      data: {
        hospitalId,
        docType: 'adjustment',
        docNo,
        fromLocationId: input.storeId,
        toLocationId: input.storeId,
        lines: enrichedLines as Prisma.InputJsonValue,
        totals: {
          reason: input.reason,
          notes: input.notes ?? null,
          totalAdjustmentValue,
          totalLines: enrichedLines.length,
        },
        status: 'posted',
        createdBy: actor.sub,
      },
    });

    await audit({
      hospitalId,
      userId: actor.sub,
      module: 'pharmacy',
      entityId: doc.id,
      action: 'PHARMACY_STOCK_ADJUSTMENT',
      newValues: {
        docNo,
        storeId: input.storeId,
        reason: input.reason,
        totalAdjustmentValue,
        linesCount: enrichedLines.length,
      },
    });

    return {
      documentId: doc.id,
      docNo,
      reason: input.reason,
      totalAdjustmentValue,
      lines: enrichedLines,
    };
  });
}

/**
 * Lists pharmacy stock adjustments for audit tracking.
 */
export async function listPharmacyStockAdjustments(
  hospitalId: string,
  params?: { storeId?: string; page?: number; limit?: number }
) {
  const where: any = {
    hospitalId,
    docType: 'adjustment',
  };
  if (params?.storeId) {
    where.fromLocationId = params.storeId;
  }

  const limit = Math.min(params?.limit ?? 50, 100);
  const page = params?.page ?? 1;
  const skip = (page - 1) * limit;

  const [total, adjustments] = await Promise.all([
    prisma.stockDocument.count({ where }),
    prisma.stockDocument.findMany({
      where,
      include: {
        fromLocation: { select: { id: true, name: true, code: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
  ]);

  return {
    adjustments,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Generates physical stock count sheet for auditing pharmacy stores.
 */
export async function generateStockAuditSheet(hospitalId: string, storeId: string) {
  const balances = await prisma.stockMovement.groupBy({
    by: ['itemId', 'batchNo'],
    where: { hospitalId, locationId: storeId },
    _sum: { qty: true },
    having: { qty: { _sum: { gt: 0 } } },
  });

  const itemIds = [...new Set(balances.map((b) => b.itemId))];
  const items = await prisma.item.findMany({
    where: { id: { in: itemIds }, hospitalId },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));

  const sheetLines = balances.map((b) => {
    const item = itemMap.get(b.itemId);
    return {
      itemId: b.itemId,
      itemCode: item?.code ?? '',
      itemName: item?.name ?? '',
      category: item?.category ?? '',
      unit: item?.unit ?? '',
      batchNo: b.batchNo,
      systemQty: Number(b._sum.qty ?? 0),
      physicalQty: null,
      discrepancy: null,
      remarks: '',
    };
  });

  return {
    storeId,
    generatedAt: new Date().toISOString(),
    totalBatches: sheetLines.length,
    lines: sheetLines,
  };
}

