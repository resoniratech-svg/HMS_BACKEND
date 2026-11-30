import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';

/**
 * Lists current laboratory store reagent and consumable stock.
 */
export async function getReagentStock(hospitalId: string) {
  // Find lab store location (storeType = 'lab')
  const labStore = await prisma.location.findFirst({
    where: {
      hospitalId,
      locationType: 'store',
      status: 'active',
    },
  });

  const items = await prisma.item.findMany({
    where: {
      hospitalId,
      category: 'lab_reagent',
      status: 'active',
    },
    orderBy: { name: 'asc' },
  });

  const now = new Date();

  // Aggregate current stock quantities across movements for these reagents
  const itemIds = items.map((i) => i.id);
  const movements = await prisma.stockMovement.groupBy({
    by: ['itemId', 'movementType'],
    where: { hospitalId, itemId: { in: itemIds } },
    _sum: { qty: true },
  });

  const stockMap = new Map<string, number>();
  for (const m of movements) {
    const qty = Number(m._sum.qty || 0);
    const current = stockMap.get(m.itemId) || 0;
    if (m.movementType === 'receipt' || m.movementType === 'adjustment_in') {
      stockMap.set(m.itemId, current + qty);
    } else {
      stockMap.set(m.itemId, current - qty);
    }
  }

  return items.map((item) => {
    const attr = (item.attributes as any) || {};
    const openedAt = attr.openedAt ? new Date(attr.openedAt) : null;
    const stabilityDays = attr.stabilityDaysAfterOpening ? Number(attr.stabilityDaysAfterOpening) : null;

    let isStabilityExpired = false;
    let stabilityExpiresAt: Date | null = null;
    if (openedAt && stabilityDays) {
      stabilityExpiresAt = new Date(openedAt.getTime() + stabilityDays * 24 * 60 * 60 * 1000);
      isStabilityExpired = now > stabilityExpiresAt;
    }

    const currentStock = Math.max(0, stockMap.get(item.id) ?? Number(attr.currentStock || 0));

    return {
      id: item.id,
      code: item.code,
      name: item.name,
      category: item.category,
      unit: item.unit,
      currentStock,
      lotNumber: attr.lotNumber ?? 'LOT-DEFAULT',
      openedAt,
      stabilityDays,
      stabilityExpiresAt,
      isStabilityExpired,
      requiresQcOnNewLot: attr.requiresQcOnNewLot ?? true,
      lastQcVerifiedAt: attr.lastQcVerifiedAt ?? null,
    };
  });
}

/**
 * Creates an indent to central pharmacy/store for lab reagents.
 */
export async function createReagentIndent(
  hospitalId: string,
  userId: string,
  input: {
    items: Array<{ itemId: string; qty: number; remarks?: string }>;
    remarks?: string;
  },
) {
  const docNo = await getNextSequenceNumber(hospitalId, 'requisition');

  const stockDoc = await prisma.stockDocument.create({
    data: {
      hospitalId,
      docType: 'requisition',
      docNo,
      status: 'submitted',
      lines: input.items as any,
      totals: { remarks: input.remarks, requestedBy: userId } as any,
      createdBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.reagents.indent_created',
    module: 'lab',
    entityId: stockDoc.id,
    newValues: { docNo, itemCount: input.items.length },
  });

  return stockDoc;
}

/**
 * Acknowledges receipt of reagents into lab store from central store.
 */
export async function receiveReagents(
  hospitalId: string,
  userId: string,
  input: {
    indentDocId: string;
    items: Array<{ itemId: string; receivedQty: number; lotNumber: string; expiryDate: Date }>;
  },
) {
  const stockDoc = await prisma.stockDocument.findFirst({
    where: { id: input.indentDocId, hospitalId },
  });

  if (!stockDoc) {
    const error: any = new Error('Requisition document not found');
    error.status = 404;
    error.code = 'INDENT_NOT_FOUND';
    throw error;
  }

  const updatedDoc = await prisma.stockDocument.update({
    where: { id: stockDoc.id },
    data: {
      status: 'completed',
      supplierInvoice: {
        receivedItems: input.items,
        receivedBy: userId,
        receivedAt: new Date().toISOString(),
      } as any,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.reagents.received',
    module: 'lab',
    entityId: stockDoc.id,
    newValues: { receivedItemCount: input.items.length },
  });

  return updatedDoc;
}

const isUuid = (val: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

/**
 * Records opening a new reagent lot/vial.
 * Rule: Lot change requires internal QC run before patient results are approved.
 */
export async function openReagentLot(
  hospitalId: string,
  userId: string,
  itemId: string,
  input: {
    lotNumber: string;
    openedAt?: Date;
    stabilityDays?: number;
  },
) {
  const isIdUuid = isUuid(itemId);
  const item = await prisma.item.findFirst({
    where: {
      hospitalId,
      OR: isIdUuid ? [{ id: itemId }, { code: itemId }] : [{ code: itemId }],
    },
  });

  if (!item) {
    const error: any = new Error('Reagent item not found');
    error.status = 404;
    error.code = 'ITEM_NOT_FOUND';
    throw error;
  }

  const openedAt = input.openedAt ?? new Date();
  const currentAttr = (item.attributes as any) || {};

  const updated = await prisma.item.update({
    where: { id: item.id },
    data: {
      attributes: {
        ...currentAttr,
        lotNumber: input.lotNumber,
        openedAt: openedAt.toISOString(),
        stabilityDaysAfterOpening: input.stabilityDays ?? currentAttr.stabilityDaysAfterOpening ?? 30,
        requiresQcOnNewLot: true, // Flag requiring QC verification on lot change
      },
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.reagents.lot_opened',
    module: 'lab',
    entityId: item.id,
    newValues: { lotNumber: input.lotNumber, openedAt },
  });

  return updated;
}

/**
 * Records consumption of reagents (per machine batch or monthly reconciliation).
 */
export async function consumeReagents(
  hospitalId: string,
  userId: string,
  input: {
    itemId: string;
    consumedQty: number;
    testRunsCount?: number;
    remarks?: string;
  },
) {
  const isInputUuid = isUuid(input.itemId);
  const item = await prisma.item.findFirst({
    where: {
      hospitalId,
      OR: isInputUuid ? [{ id: input.itemId }, { code: input.itemId }] : [{ code: input.itemId }],
    },
  });

  if (!item) {
    const error: any = new Error('Reagent item not found');
    error.status = 404;
    error.code = 'ITEM_NOT_FOUND';
    throw error;
  }

  // Find lab store location
  let labStore = await prisma.location.findFirst({
    where: { hospitalId, locationType: 'store' },
  });

  if (!labStore) {
    labStore = await prisma.location.create({
      data: {
        hospitalId,
        code: 'LAB-STORE',
        name: 'Central Lab Store',
        locationType: 'store',
        status: 'active',
      },
    });
  }

  const movement = await prisma.stockMovement.create({
    data: {
      hospitalId,
      itemId: item.id,
      locationId: labStore.id,
      movementType: 'issue',
      qty: input.consumedQty,
      createdBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.reagents.consumed',
    module: 'lab',
    entityId: item.id,
    newValues: { consumedQty: input.consumedQty, runs: input.testRunsCount },
  });

  return {
    ...movement,
    id: movement.id.toString(),
    qty: Number(movement.qty),
  };
}
