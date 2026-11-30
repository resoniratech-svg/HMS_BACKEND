import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';

/**
 * GET /items/search?q=&barcode=&store=
 * Searches hospital formulary drugs by query or barcode.
 * Returns items with stock by batch in FEFO order, MRP, schedule, and substitutes.
 */
export async function searchPharmacyItems(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
    const barcode = typeof req.query.barcode === 'string' ? req.query.barcode.trim() : undefined;
    const storeId = (typeof req.query.store === 'string' ? req.query.store : undefined) || req.storeId || undefined;

    if (!q && !barcode) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Search query (q) or barcode parameter is required',
      });
      return;
    }

    const where: any = {
      hospitalId,
      itemType: 'drug',
      status: 'active',
    };

    if (barcode) {
      where.attributes = {
        path: ['barcode'],
        equals: barcode,
      };
    } else if (q) {
      where.OR = [
        { code: { contains: q, mode: 'insensitive' } },
        { name: { contains: q, mode: 'insensitive' } },
        { attributes: { path: ['brand'], string_contains: q } },
        { attributes: { path: ['generic'], string_contains: q } },
        { attributes: { path: ['composition'], string_contains: q } },
        { attributes: { path: ['barcode'], equals: q } },
      ];
    }

    const items = await prisma.item.findMany({
      where,
      take: 20,
      orderBy: { name: 'asc' },
    });

    const itemIds = items.map((i) => i.id);

    // Fetch batch balances for these items
    let batchSql = `
      SELECT
        sb.item_id AS "itemId",
        sb.store_id AS "storeId",
        loc.name AS "storeName",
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
        AND sb.item_id = ANY($2::uuid[])
        AND sb.expiry_date >= CURRENT_DATE
    `;
    const batchValues: any[] = [hospitalId, itemIds];

    if (storeId) {
      batchSql += ` AND sb.store_id = $3::uuid`;
      batchValues.push(storeId);
    }

    batchSql += ` ORDER BY sb.expiry_date ASC, sb.batch_no ASC`;

    const batches = itemIds.length > 0 ? await prisma.$queryRawUnsafe<any[]>(batchSql, ...batchValues) : [];

    // Group batches by itemId
    const batchMap = new Map<string, any[]>();
    batches.forEach((b) => {
      const list = batchMap.get(b.itemId) || [];
      list.push(b);
      batchMap.set(b.itemId, list);
    });

    const results = items.map((i) => {
      const attr = (i.attributes as Record<string, any>) ?? {};
      const itemBatches = batchMap.get(i.id) || [];
      const totalAvailable = itemBatches.reduce((s, b) => s + b.availableQty, 0);

      return {
        id: i.id,
        code: i.code,
        name: i.name,
        brand: attr.brand ?? null,
        generic: attr.generic ?? null,
        composition: attr.composition ?? null,
        strength: attr.strength ?? null,
        dosageForm: attr.dosage_form ?? null,
        pack: i.pack,
        rack: attr.rack ?? null,
        schedule: attr.schedule ?? 'none',
        reorderLevel: Number(i.reorderLevel ?? 0),
        highAlert: attr.high_alert ?? false,
        controlled: attr.controlled ?? false,
        otcAllowed: attr.otc_allowed ?? false,
        barcode: attr.barcode ?? null,
        totalAvailable,
        batches: itemBatches,
        substitutes: attr.substitutes ?? [],
      };
    });

    res.json({
      success: true,
      data: results,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /patients/search?q=
 * Non-clinical patient search for pharmacy counter.
 * Returns only demographic fields (name, ID, mobile, age, gender).
 */
export async function searchPharmacyPatients(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    if (!q) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Search query parameter (q) is required',
      });
      return;
    }

    const patients = await prisma.patient.findMany({
      where: {
        hospitalId,
        status: 'active',
        OR: [
          { patientNo: { contains: q, mode: 'insensitive' } },
          { fullName: { contains: q, mode: 'insensitive' } },
          { mobile: { contains: q } },
        ],
      },
      select: {
        id: true,
        patientNo: true,
        fullName: true,
        gender: true,
        dob: true,
        mobile: true,
      },
      take: 15,
      orderBy: { fullName: 'asc' },
    });

    const now = new Date();
    const data = patients.map((p) => {
      let age: number | null = null;
      if (p.dob) {
        const diff = now.getTime() - new Date(p.dob).getTime();
        age = Math.floor(diff / (1000 * 60 * 60 * 24 * 365.25));
      }
      return {
        id: p.id,
        patientNo: p.patientNo,
        fullName: p.fullName,
        gender: p.gender,
        age,
        mobile: p.mobile,
      };
    });

    res.json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  }
}
