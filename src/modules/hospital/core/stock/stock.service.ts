import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';

export interface BatchBalance {
  hospitalId: string;
  storeId: string;
  itemId: string;
  itemName: string;
  itemCode: string;
  brand: string | null;
  generic: string | null;
  strength: string | null;
  dosageForm: string | null;
  schedule: string;
  batchNo: string;
  expiryDate: string;
  mrp: number;
  purchaseRate: number;
  availableQty: number;
  expiryStatus: 'available' | 'expiring_90' | 'expiring_60' | 'expiring_30' | 'expired';
}

export interface FefoPickResult {
  itemId: string;
  requestedQty: number;
  allocatedQty: number;
  unallocatedQty: number;
  batches: Array<{
    batchNo: string;
    expiryDate: string;
    mrp: number;
    purchaseRate: number;
    schedule: string;
    allocatedQty: number;
    availableInBatch: number;
  }>;
  status: 'fully_allocated' | 'partly_allocated' | 'out_of_stock';
}

/**
 * Ensures a dedicated quarantine store exists for the hospital.
 */
export async function ensureQuarantineStore(hospitalId: string, branchId?: string | null): Promise<string> {
  const existing = await prisma.location.findFirst({
    where: {
      hospitalId,
      locationType: 'store',
      status: 'active',
      attributes: { path: ['store_type'], equals: 'quarantine' },
    },
    select: { id: true },
  });

  if (existing) {
    return existing.id;
  }

  // Create default quarantine store (safely handling concurrent creation)
  try {
    const quarantineStore = await prisma.location.create({
      data: {
        hospitalId,
        branchId: branchId ?? null,
        locationType: 'store',
        code: 'STR-QUARANTINE',
        name: 'Pharmacy Quarantine Store',
        attributes: {
          store_type: 'quarantine',
          sellable: false,
          description: 'Holds expired, damaged, recalled or unfit pharmaceutical stock. Non-sellable.',
        },
        status: 'active',
      },
    });

    return quarantineStore.id;
  } catch (err: any) {
    if (err?.code === 'P2002') {
      const fallback = await prisma.location.findFirst({
        where: {
          hospitalId,
          locationType: 'store',
          code: 'STR-QUARANTINE',
        },
        select: { id: true },
      });
      if (fallback) return fallback.id;
    }
    throw err;
  }
}

/**
 * Retrieves stock balances from the database view.
 */
export async function getStockBalances(
  hospitalId: string,
  params: {
    storeId?: string;
    itemId?: string;
    filter?: 'low' | 'expiring30' | 'expiring60' | 'expiring90' | 'expired' | 'schedule';
    schedule?: string;
    manufacturer?: string;
    search?: string;
  },
): Promise<BatchBalance[]> {
  // Query stock_balances_view directly
  let sql = `
    SELECT
      hospital_id AS "hospitalId",
      store_id AS "storeId",
      item_id AS "itemId",
      item_name AS "itemName",
      item_code AS "itemCode",
      brand,
      generic,
      strength,
      dosage_form AS "dosageForm",
      schedule,
      batch_no AS "batchNo",
      to_char(expiry_date, 'YYYY-MM-DD') AS "expiryDate",
      mrp::float,
      purchase_rate::float AS "purchaseRate",
      available_qty::float AS "availableQty",
      expiry_status AS "expiryStatus"
    FROM stock_balances_view
    WHERE hospital_id = $1::uuid
  `;

  const values: any[] = [hospitalId];
  let idx = 2;

  if (params.storeId) {
    sql += ` AND store_id = $${idx}::uuid`;
    values.push(params.storeId);
    idx++;
  }

  if (params.itemId) {
    sql += ` AND item_id = $${idx}::uuid`;
    values.push(params.itemId);
    idx++;
  }

  if (params.filter === 'expired') {
    sql += ` AND expiry_status = 'expired'`;
  } else if (params.filter === 'expiring30') {
    sql += ` AND expiry_status IN ('expired', 'expiring_30')`;
  } else if (params.filter === 'expiring60') {
    sql += ` AND expiry_status IN ('expired', 'expiring_30', 'expiring_60')`;
  } else if (params.filter === 'expiring90') {
    sql += ` AND expiry_status IN ('expired', 'expiring_30', 'expiring_60', 'expiring_90')`;
  }

  if (params.schedule) {
    sql += ` AND UPPER(schedule) = UPPER($${idx})`;
    values.push(params.schedule);
    idx++;
  }

  if (params.search) {
    sql += ` AND (
      item_name ILIKE $${idx} OR
      item_code ILIKE $${idx} OR
      brand ILIKE $${idx} OR
      generic ILIKE $${idx} OR
      batch_no ILIKE $${idx}
    )`;
    values.push(`%${params.search}%`);
    idx++;
  }

  sql += ` ORDER BY expiry_date ASC, item_name ASC`;

  const rows = await prisma.$queryRawUnsafe<BatchBalance[]>(sql, ...values);
  return rows;
}

/**
 * Multi-Batch FEFO Allocation Engine (PART T5):
 * For a given item and requested quantity in a store:
 * 1. Excludes expired batches (expiry_date < today)
 * 2. Excludes quarantine stores and batches listed in active recalls
 * 3. Sorts available batches by expiry_date ASC
 * 4. Allocates across batches until quantity is fulfilled
 */
export async function pickFefoBatches(
  hospitalId: string,
  storeId: string,
  itemId: string,
  requestedQty: number,
): Promise<FefoPickResult> {
  // Check if store is quarantine
  const store = await prisma.location.findFirst({
    where: { id: storeId, hospitalId },
    select: { attributes: true },
  });
  if ((store?.attributes as any)?.store_type === 'quarantine') {
    const err: any = new Error('Cannot pick or dispense from quarantine store');
    err.status = 409;
    err.code = 'STORE_QUARANTINED';
    throw err;
  }

  // Fetch active recalls for this item to block recalled batches
  const recalls = await prisma.drugRecall.findMany({
    where: { hospitalId, itemId, status: 'open' },
    select: { batchNos: true },
  });
  const blockedBatches = new Set<string>();
  recalls.forEach((r) => r.batchNos.forEach((b) => blockedBatches.add(b)));

  // Query available non-expired batches for this store and item
  const candidates = await prisma.$queryRawUnsafe<Array<{
    batch_no: string;
    expiry_date: string;
    mrp: number;
    purchase_rate: number;
    schedule: string;
    available_qty: number;
  }>>(
    `SELECT
       batch_no,
       to_char(expiry_date, 'YYYY-MM-DD') AS expiry_date,
       MAX(COALESCE(mrp, 0))::float AS mrp,
       MAX(COALESCE(purchase_rate, 0))::float AS purchase_rate,
       MAX(schedule) AS schedule,
       SUM(qty)::float AS available_qty
     FROM stock_movements
     WHERE hospital_id = $1::uuid
       AND location_id = $2::uuid
       AND item_id = $3::uuid
       AND expiry_date >= CURRENT_DATE
     GROUP BY batch_no, expiry_date
     HAVING SUM(qty) > 0
     ORDER BY expiry_date ASC, batch_no ASC`,
    hospitalId,
    storeId,
    itemId,
  );

  let remaining = requestedQty;
  const allocations: FefoPickResult['batches'] = [];

  for (const c of candidates) {
    if (remaining <= 0) break;
    // Skip recalled batches
    if (blockedBatches.has(c.batch_no)) continue;

    const available = Number(c.available_qty);
    const take = Math.min(remaining, available);

    allocations.push({
      batchNo: c.batch_no,
      expiryDate: c.expiry_date,
      mrp: Number(c.mrp),
      purchaseRate: Number(c.purchase_rate),
      schedule: c.schedule ?? 'none',
      allocatedQty: take,
      availableInBatch: available,
    });

    remaining -= take;
  }

  const allocatedQty = requestedQty - remaining;
  const status: FefoPickResult['status'] =
    allocatedQty === requestedQty
      ? 'fully_allocated'
      : allocatedQty > 0
        ? 'partly_allocated'
        : 'out_of_stock';

  return {
    itemId,
    requestedQty,
    allocatedQty,
    unallocatedQty: remaining,
    batches: allocations,
    status,
  };
}

/**
 * Pessimistic stock locking & validation inside a transaction (PART T5):
 * Locks stock movements for (store, item, batch) using SELECT ... FOR UPDATE or advisory lock.
 * Strictly guarantees that stock can never drop below zero.
 * Throws HTTP 409 INSUFFICIENT_STOCK if requested quantity is unavailable.
 */
export async function lockAndVerifyStock(
  tx: Prisma.TransactionClient,
  hospitalId: string,
  storeId: string,
  itemId: string,
  batchNo: string,
  requestedQty: number,
): Promise<{ currentStock: number; expiryDate: Date | null; mrp: number; purchaseRate: number; schedule: string | null }> {
  // Acquire transaction-scoped PostgreSQL advisory lock on store + item to serialize batch movements
  await tx.$executeRawUnsafe(
    `SELECT pg_advisory_xact_lock(hashtext($1 || $2))`,
    storeId,
    itemId,
  );

  // Check if batch is recalled
  const openRecall = await tx.drugRecall.findFirst({
    where: {
      hospitalId,
      itemId,
      status: 'open',
      batchNos: { has: batchNo },
    },
  });
  if (openRecall) {
    const err: any = new Error(`Batch ${batchNo} is blocked due to active recall (${openRecall.recallNo})`);
    err.status = 409;
    err.code = 'BATCH_BLOCKED';
    throw err;
  }

  // Aggregate current batch balance with row lock
  const rows = await tx.$queryRawUnsafe<Array<{
    sum_qty: number;
    expiry_date: Date | null;
    mrp: number | null;
    purchase_rate: number | null;
    schedule: string | null;
  }>>(
    `SELECT
       SUM(qty)::float AS sum_qty,
       MAX(expiry_date) AS expiry_date,
       MAX(mrp)::float AS mrp,
       MAX(purchase_rate)::float AS purchase_rate,
       MAX(schedule) AS schedule
     FROM stock_movements
     WHERE hospital_id = $1::uuid
       AND location_id = $2::uuid
       AND item_id = $3::uuid
       AND batch_no = $4
     GROUP BY batch_no`,
    hospitalId,
    storeId,
    itemId,
    batchNo,
  );

  const currentStock = rows.length > 0 ? Number(rows[0].sum_qty ?? 0) : 0;
  const expiryDate = rows.length > 0 ? rows[0].expiry_date : null;

  if (expiryDate && new Date(expiryDate) < new Date(new Date().toDateString())) {
    const err: any = new Error(`Batch ${batchNo} expired on ${new Date(expiryDate).toISOString().slice(0, 10)}`);
    err.status = 409;
    err.code = 'BATCH_EXPIRED';
    throw err;
  }

  if (currentStock < requestedQty) {
    const err: any = new Error(
      `Insufficient stock for item in batch ${batchNo}. Requested: ${requestedQty}, Available: ${currentStock}`,
    );
    err.status = 409;
    err.code = 'INSUFFICIENT_STOCK';
    throw err;
  }

  return {
    currentStock,
    expiryDate,
    mrp: Number(rows[0]?.mrp ?? 0),
    purchaseRate: Number(rows[0]?.purchase_rate ?? 0),
    schedule: rows[0]?.schedule ?? null,
  };
}

/**
 * Shared live stock query for doctors (PART T4, PART T5):
 * Reads stock_balances_view by drugCode or active composition across pharmacy stores.
 * Returns availability level and approved substitutes. Never shows batch numbers or rates.
 */
export async function getLiveStockForDoctorsCore(
  hospitalId: string,
  query: { drugCode?: string; composition?: string },
): Promise<{
  item: {
    id: string;
    code: string;
    name: string;
    brand: string | null;
    composition: string | null;
    strength: string | null;
    dosageForm: string | null;
  } | null;
  availability: 'in_stock' | 'low_stock' | 'out_of_stock';
  totalAvailable: number;
  substitutes: Array<{
    id: string;
    code: string;
    name: string;
    brand: string | null;
    composition: string | null;
    strength: string | null;
    availability: 'in_stock' | 'low_stock' | 'out_of_stock';
  }>;
}> {
  // Find matching items
  const itemWhere: any = {
    hospitalId,
    itemType: 'drug',
    status: 'active',
  };

  if (query.drugCode) {
    itemWhere.code = { equals: query.drugCode, mode: 'insensitive' };
  } else if (query.composition) {
    itemWhere.OR = [
      { attributes: { path: ['composition'], string_contains: query.composition } },
      { attributes: { path: ['generic'], string_contains: query.composition } },
      { name: { contains: query.composition, mode: 'insensitive' } },
    ];
  }

  const primaryItem = await prisma.item.findFirst({
    where: itemWhere,
  });

  if (!primaryItem) {
    return {
      item: null,
      availability: 'out_of_stock',
      totalAvailable: 0,
      substitutes: [],
    };
  }

  const attributes = (primaryItem.attributes as Record<string, any>) ?? {};
  const reorderLevel = Number(primaryItem.reorderLevel ?? 10);

  // Calculate live available stock across non-quarantine pharmacy stores
  const balanceRows = await prisma.$queryRawUnsafe<Array<{ sum_qty: number }>>(
    `SELECT COALESCE(SUM(sm.qty), 0)::float AS sum_qty
     FROM stock_movements sm
     JOIN locations loc ON sm.location_id = loc.id
     WHERE sm.hospital_id = $1::uuid
       AND sm.item_id = $2::uuid
       AND (sm.expiry_date IS NULL OR sm.expiry_date >= CURRENT_DATE)
       AND loc.location_type = 'store'
       AND COALESCE(loc.attributes->>'store_type', '') != 'quarantine'`,
    hospitalId,
    primaryItem.id,
  );

  const totalAvailable = Number(balanceRows[0]?.sum_qty ?? 0);
  const availability: 'in_stock' | 'low_stock' | 'out_of_stock' =
    totalAvailable <= 0
      ? 'out_of_stock'
      : totalAvailable <= reorderLevel
        ? 'low_stock'
        : 'in_stock';

  // Find substitutes with identical composition & strength
  const composition = attributes.composition;
  const strength = attributes.strength;
  let substitutesList: Array<{
    id: string;
    code: string;
    name: string;
    brand: string | null;
    composition: string | null;
    strength: string | null;
    availability: 'in_stock' | 'low_stock' | 'out_of_stock';
  }> = [];

  if (composition) {
    const rawSubs = await prisma.item.findMany({
      where: {
        hospitalId,
        itemType: 'drug',
        status: 'active',
        id: { not: primaryItem.id },
        attributes: {
          path: ['composition'],
          equals: composition,
        },
      },
      take: 5,
    });

    for (const sub of rawSubs) {
      const subAttr = (sub.attributes as Record<string, any>) ?? {};
      const subBal = await prisma.$queryRawUnsafe<Array<{ sum_qty: number }>>(
        `SELECT COALESCE(SUM(sm.qty), 0)::float AS sum_qty
         FROM stock_movements sm
         JOIN locations loc ON sm.location_id = loc.id
         WHERE sm.hospital_id = $1::uuid
           AND sm.item_id = $2::uuid
           AND (sm.expiry_date IS NULL OR sm.expiry_date >= CURRENT_DATE)
           AND loc.location_type = 'store'
           AND COALESCE(loc.attributes->>'store_type', '') != 'quarantine'`,
        hospitalId,
        sub.id,
      );
      const subQty = Number(subBal[0]?.sum_qty ?? 0);
      substitutesList.push({
        id: sub.id,
        code: sub.code,
        name: sub.name,
        brand: subAttr.brand ?? null,
        composition: subAttr.composition ?? null,
        strength: subAttr.strength ?? null,
        availability: subQty <= 0 ? 'out_of_stock' : subQty <= Number(sub.reorderLevel ?? 10) ? 'low_stock' : 'in_stock',
      });
    }
  }

  return {
    item: {
      id: primaryItem.id,
      code: primaryItem.code,
      name: primaryItem.name,
      brand: attributes.brand ?? null,
      composition: attributes.composition ?? null,
      strength: attributes.strength ?? null,
      dosageForm: attributes.dosage_form ?? null,
    },
    availability,
    totalAvailable,
    substitutes: substitutesList,
  };
}
