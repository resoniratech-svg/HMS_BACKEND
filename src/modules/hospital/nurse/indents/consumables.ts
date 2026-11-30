import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { toDateOnly } from '../../../../utils/dates';
import { postChargeCore } from '../../core/charges.core';
import { getNextSequenceNumber } from '../../common/numbering';

/**
 * Consumables used for a patient (ward or OT, PART T5): an issue document to the patient with its stock movements
 * out of the store, and 'consumable' charges whose source_id is that document (charges.source_id is a uuid, so the
 * bigint movement ids are kept on the document lines and the charge rows link through it). The price is resolved on the server, never taken from the client:
 * an active price_items row for the item code, else the item's sale rate / MRP, else the latest receipt rate.
 */

function httpError(status: number, code: string, message: string, details?: Record<string, unknown>) {
  return Object.assign(new Error(message), { status, code, ...(details ? { details } : {}) });
}

export async function resolveConsumablePrice(
  hospitalId: string,
  item: { id: string; code: string; attributes: unknown; gstPercent: Prisma.Decimal | number },
): Promise<{ rate: number; gstPercent: number; priceItemId: string | null; source: string }> {
  const today = toDateOnly();
  const priceItem = await prisma.priceItem.findFirst({
    where: {
      hospitalId,
      itemCode: item.code,
      status: 'active',
      partyId: null,
      doctorUserId: null,
      effectiveFrom: { lte: today },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: today } }],
    },
    orderBy: { effectiveFrom: 'desc' },
  });
  if (priceItem) {
    return { rate: Number(priceItem.amount), gstPercent: Number(priceItem.gstPercent), priceItemId: priceItem.id, source: 'price_item' };
  }

  const attrs = (item.attributes ?? {}) as Record<string, unknown>;
  const itemRate = Number(attrs.sale_rate ?? attrs.mrp ?? NaN);
  if (Number.isFinite(itemRate) && itemRate >= 0) {
    return { rate: itemRate, gstPercent: Number(item.gstPercent), priceItemId: null, source: 'item' };
  }

  const lastReceipt = await prisma.stockMovement.findFirst({
    where: { hospitalId, itemId: item.id, qty: { gt: 0 }, rate: { not: null } },
    orderBy: { createdAt: 'desc' },
  });
  if (lastReceipt?.rate) {
    return { rate: Number(lastReceipt.rate), gstPercent: Number(item.gstPercent), priceItemId: null, source: 'receipt_rate' };
  }

  throw httpError(409, 'PRICE_NOT_SET', `No price is set for ${item.code}; ask the admin to add it to the tariff`);
}

interface ConsumeLine {
  itemId: string;
  qty: number;
  batchNo?: string | null;
}

/**
 * Deducts each line from `locationId` (FEFO across batches when no batch is given) and posts one consumable
 * charge per stock movement. Refuses with 409 INSUFFICIENT_STOCK before touching anything.
 */
export async function consumeForPatient(
  hospitalId: string,
  userId: string,
  input: {
    encounterId: string;
    locationId: string;
    lines: ConsumeLine[];
    context: 'ward' | 'ot';
    surgeryId?: string;
  },
) {
  const encounter = await prisma.encounter.findFirst({ where: { id: input.encounterId, hospitalId } });
  if (!encounter) throw httpError(404, 'NOT_FOUND', 'Encounter not found');
  const location = await prisma.location.findFirst({ where: { id: input.locationId, hospitalId } });
  if (!location) throw httpError(404, 'NOT_FOUND', 'Store location not found');

  const items = await prisma.item.findMany({ where: { hospitalId, id: { in: input.lines.map((l) => l.itemId) } } });
  const itemMap = new Map(items.map((i) => [i.id, i]));
  const prices = new Map<string, Awaited<ReturnType<typeof resolveConsumablePrice>>>();
  for (const line of input.lines) {
    const item = itemMap.get(line.itemId);
    if (!item) throw httpError(404, 'NOT_FOUND', `Item ${line.itemId} not found`);
    if (!prices.has(item.id)) prices.set(item.id, await resolveConsumablePrice(hospitalId, item));
  }

  const docNo = await getNextSequenceNumber(hospitalId, 'issue');

  // 1. Stock out, under a per (location, item) lock so concurrent uses cannot overdraw
  const { movements, documentId } = await prisma.$transaction(async (tx) => {
    const doc = await tx.stockDocument.create({
      data: {
        hospitalId,
        docType: 'issue',
        docNo,
        fromLocationId: input.locationId,
        lines: [],
        totals: { purpose: 'patient_consumption', context: input.context, encounterId: encounter.id, surgeryId: input.surgeryId ?? null },
        status: 'posted',
        createdBy: userId,
        updatedBy: userId,
      },
    });
    const created: Array<{ id: bigint; itemId: string; qty: number; batchNo: string | null }> = [];
    for (const line of input.lines) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${input.locationId}:${line.itemId}`}))`;
      const balances = await tx.$queryRaw<Array<{ batch_no: string | null; expiry_date: Date | null; qty: Prisma.Decimal }>>`
        SELECT batch_no, expiry_date, SUM(qty) AS qty FROM stock_movements
        WHERE hospital_id = ${hospitalId}::uuid AND location_id = ${input.locationId}::uuid AND item_id = ${line.itemId}::uuid
        GROUP BY batch_no, expiry_date HAVING SUM(qty) > 0
        ORDER BY expiry_date ASC NULLS LAST, batch_no ASC`;
      const usable = line.batchNo ? balances.filter((b) => b.batch_no === line.batchNo) : balances;
      const available = usable.reduce((s, b) => s + Number(b.qty), 0);
      if (available < line.qty) {
        const item = itemMap.get(line.itemId)!;
        throw httpError(409, 'INSUFFICIENT_STOCK', `Insufficient stock of ${item.name} in ${location.name}`, {
          itemId: item.id,
          available,
          requested: line.qty,
        });
      }
      let remaining = line.qty;
      for (const b of usable) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, Number(b.qty));
        const m = await tx.stockMovement.create({
          data: {
            hospitalId,
            itemId: line.itemId,
            locationId: input.locationId,
            batchNo: b.batch_no,
            expiryDate: b.expiry_date,
            qty: new Prisma.Decimal(-take),
            rate: new Prisma.Decimal(prices.get(line.itemId)!.rate),
            movementType: 'consumption',
            documentId: doc.id,
            createdBy: userId,
          },
        });
        created.push({ id: m.id, itemId: line.itemId, qty: take, batchNo: b.batch_no });
        remaining -= take;
      }
    }
    await tx.stockDocument.update({
      where: { id: doc.id },
      data: {
        lines: created.map((m) => ({
          itemId: m.itemId,
          itemCode: itemMap.get(m.itemId)!.code,
          itemName: itemMap.get(m.itemId)!.name,
          batchNo: m.batchNo,
          qty: m.qty,
          rate: prices.get(m.itemId)!.rate,
          movementId: String(m.id),
        })) as Prisma.InputJsonValue,
      },
    });
    return { movements: created, documentId: doc.id };
  });

  // 2. One charge per movement (charges core); if posting fails the stock is put back
  const charges: Array<{ chargeId: string; movementId: string; itemId: string; qty: number; rate: number; net: number }> = [];
  try {
    for (const m of movements) {
      const item = itemMap.get(m.itemId)!;
      const price = prices.get(m.itemId)!;
      const charge = await postChargeCore(
        hospitalId,
        {
          encounterId: encounter.id,
          patientId: encounter.patientId,
          sourceType: 'consumable',
          sourceId: documentId,
          priceItemId: price.priceItemId,
          serviceCode: item.code,
          serviceName: item.name,
          qty: m.qty,
          rate: price.rate,
          gstPercent: price.gstPercent,
        },
        userId,
      );
      charges.push({ chargeId: charge.id, movementId: String(m.id), itemId: m.itemId, qty: m.qty, rate: price.rate, net: Number(charge.net) });
    }
  } catch (err) {
    await prisma.stockMovement.createMany({
      data: movements.map((m) => ({
        hospitalId,
        itemId: m.itemId,
        locationId: input.locationId,
        batchNo: m.batchNo,
        qty: new Prisma.Decimal(m.qty),
        movementType: 'consumption_reversal',
        documentId,
        createdBy: userId,
      })),
    });
    await prisma.stockDocument.update({ where: { id: documentId }, data: { status: 'cancelled' } });
    throw err;
  }

  await audit({
    hospitalId,
    userId,
    module: 'nurse',
    action: input.context === 'ot' ? 'nurse.ot_consumables_used' : 'nurse.consumable_used',
    entityId: input.surgeryId ?? encounter.id,
    newValues: { encounterId: encounter.id, locationId: input.locationId, docNo, lines: charges },
  });

  return {
    success: true,
    documentId,
    docNo,
    totalAmount: Number(charges.reduce((s, c) => s + c.net, 0).toFixed(2)),
    lines: charges,
  };
}
