import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { cancelChargeCore, postChargeCore } from '../../core/charges.core';
import { createNotification } from '../../notifications/notifications.service';
import { consumeForPatient } from './consumables';
import { CreateIndentInput, ReturnMedicinesInput, UseConsumableInput } from './indents.schemas';

function httpError(status: number, code: string, message: string, details?: Record<string, unknown>) {
  return Object.assign(new Error(message), { status, code, ...(details ? { details } : {}) });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function findIndent(hospitalId: string, indentId: string) {
  const indent = UUID.test(indentId)
    ? await prisma.stockDocument.findFirst({ where: { id: indentId, hospitalId, docType: 'requisition' } })
    : null;
  if (!indent) throw httpError(404, 'NOT_FOUND', 'Indent not found');
  return indent;
}

// stock_documents.status values (CHECK): draft, submitted, approved, rejected, sent, partially_received, received, posted, cancelled
const RECEIVABLE = ['approved', 'sent', 'partially_received', 'posted'];

async function clinicalSetting(hospitalId: string, key: string): Promise<unknown> {
  const row = await prisma.hospitalSetting.findUnique({ where: { hospitalId_section: { hospitalId, section: 'clinical' } } });
  return ((row?.value ?? {}) as Record<string, unknown>)[key];
}

/** Charge nurse on duty for the ward that owns `locationId` (the location or its parent), a superintendent, or admin */
async function canApproveWardIndent(hospitalId: string, userId: string, locationId: string | null): Promise<boolean> {
  const user = await prisma.user.findFirst({ where: { id: userId, hospitalId }, select: { role: true, subRole: true } });
  if (user?.role === 'hospital_admin' || user?.subRole === 'nursing_superintendent') return true;
  const loc = locationId ? await prisma.location.findFirst({ where: { id: locationId, hospitalId }, select: { id: true, parentId: true } }) : null;
  const wardIds = [loc?.id, loc?.parentId].filter(Boolean) as string[];
  const now = new Date();
  const roster = await prisma.dutyRoster.findFirst({
    where: {
      hospitalId,
      userId,
      status: 'published',
      absent: false,
      startsAt: { lte: now },
      endsAt: { gte: now },
      OR: [{ roleGroup: { in: ['superintendent', 'nursing_superintendent'] } }, { roleGroup: 'charge_nurse', wardIds: { hasSome: wardIds } }],
    },
  });
  return !!roster;
}

/**
 * Raise a ward pharmacy / store indent (Module 11). Patient lines must reference that patient's order.
 * When hospital_settings 'clinical'.ward_indent_charge_approval is true, ward stock top-ups (no patient lines)
 * wait as draft for the charge nurse; everything else is submitted to pharmacy at once.
 */
export async function createIndent(hospitalId: string, userId: string, input: CreateIndentInput) {
  const [from, to] = await Promise.all([
    prisma.location.findFirst({ where: { id: input.fromLocationId, hospitalId } }),
    prisma.location.findFirst({ where: { id: input.toLocationId, hospitalId } }),
  ]);
  if (!from || !to) throw httpError(404, 'NOT_FOUND', 'Ward store or pharmacy location not found');
  if (from.id === to.id) throw httpError(400, 'VALIDATION_ERROR', 'Indent must go to a different store');

  const items = await prisma.item.findMany({ where: { hospitalId, id: { in: input.lines.map((l) => l.itemId) } } });
  const itemMap = new Map(items.map((i) => [i.id, i]));
  for (const line of input.lines) {
    if (!itemMap.has(line.itemId)) throw httpError(404, 'NOT_FOUND', `Item ${line.itemId} not found`);
    if (line.medicationOrderId) {
      const order = await prisma.medicationOrder.findFirst({ where: { id: line.medicationOrderId, hospitalId } });
      if (!order || (line.encounterId && order.encounterId !== line.encounterId)) {
        throw httpError(400, 'VALIDATION_ERROR', 'Medication order does not belong to this encounter');
      }
      line.encounterId = order.encounterId;
    } else if (line.encounterId) {
      const enc = await prisma.encounter.findFirst({ where: { id: line.encounterId, hospitalId }, select: { id: true } });
      if (!enc) throw httpError(404, 'NOT_FOUND', 'Encounter not found');
    }
  }

  const purpose = input.lines.some((l) => l.encounterId) ? 'patient' : 'ward_stock';
  const needsApproval =
    purpose === 'ward_stock' &&
    (await clinicalSetting(hospitalId, 'ward_indent_charge_approval')) === true &&
    !(await canApproveWardIndent(hospitalId, userId, from.id));
  const docNo = await getNextSequenceNumber(hospitalId, 'requisition');
  const priority = input.priority ?? 'routine';

  const indent = await prisma.stockDocument.create({
    data: {
      hospitalId,
      docType: 'requisition',
      docNo,
      fromLocationId: from.id,
      toLocationId: to.id,
      lines: input.lines.map((l) => {
        const item = itemMap.get(l.itemId)!;
        return {
          itemId: l.itemId,
          itemCode: item.code,
          itemName: item.name,
          unit: item.unit,
          qty: l.quantity,
          medicationOrderId: l.medicationOrderId ?? null,
          encounterId: l.encounterId ?? null,
          remarks: l.remarks ?? '',
        };
      }) as Prisma.InputJsonValue,
      totals: { priority, lineCount: input.lines.length, purpose, awaiting_charge_approval: needsApproval, source: 'nurse' },
      status: needsApproval ? 'draft' : 'submitted',
      createdBy: userId,
      updatedBy: userId,
    },
  });

  // Urgent / STAT indents are pushed to the pharmacy staff at once
  if (!needsApproval && priority !== 'routine') {
    const pharmacists = await prisma.user.findMany({ where: { hospitalId, role: 'pharmacist', status: 'active' }, select: { id: true } });
    for (const p of pharmacists) {
      await createNotification(hospitalId, p.id, {
        type: 'WARD_INDENT_URGENT',
        title: `${priority.toUpperCase()} ward indent ${docNo}`,
        body: `${from.name}: ${input.lines.length} item(s)`,
        data: { indentId: indent.id },
      }).catch(() => {});
    }
  }

  await audit({
    hospitalId,
    userId,
    module: 'nurse',
    action: 'nurse.indent_created',
    entityId: indent.id,
    newValues: { docNo, priority, purpose, status: indent.status, itemsCount: input.lines.length },
  });

  return {
    success: true,
    indent: { id: indent.id, docNo: indent.docNo, status: indent.status, priority, purpose, createdAt: indent.createdAt },
  };
}

/** Charge nurse approval of a ward stock indent (draft → submitted to pharmacy) */
export async function approveIndent(hospitalId: string, userId: string, indentId: string) {
  const indent = await findIndent(hospitalId, indentId);
  if (indent.status !== 'draft') throw httpError(409, 'INVALID_STATUS', `Indent is ${indent.status}; only draft indents await approval`);
  if (indent.createdBy === userId) throw httpError(403, 'FORBIDDEN', 'An indent cannot be approved by the nurse who raised it');
  if (!(await canApproveWardIndent(hospitalId, userId, indent.fromLocationId))) {
    throw httpError(403, 'FORBIDDEN', 'Only the charge nurse on duty for this ward can approve ward indents');
  }
  const now = new Date();
  const updated = await prisma.stockDocument.update({
    where: { id: indent.id },
    data: {
      status: 'submitted',
      totals: { ...((indent.totals as object) ?? {}), awaiting_charge_approval: false, charge_approved_by: userId, charge_approved_at: now.toISOString() },
      updatedBy: userId,
    },
  });
  await audit({ hospitalId, userId, module: 'nurse', action: 'nurse.indent_approved', entityId: indent.id, newValues: { status: 'submitted' } });
  return { success: true, indent: { id: updated.id, docNo: updated.docNo, status: updated.status } };
}

/** List ward indents with optional status / ward / mine filters */
export async function getIndents(hospitalId: string, status?: string, opts: { wardLocationId?: string; userId?: string; mine?: boolean } = {}) {
  const where: Prisma.StockDocumentWhereInput = { hospitalId, docType: 'requisition' };
  if (status) where.status = status;
  if (opts.wardLocationId) where.fromLocationId = opts.wardLocationId;
  if (opts.mine && opts.userId) where.createdBy = opts.userId;

  const docs = await prisma.stockDocument.findMany({
    where,
    include: { fromLocation: { select: { name: true } }, toLocation: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });

  return docs.map((d) => ({
    id: d.id,
    docNo: d.docNo,
    fromWard: d.fromLocation?.name,
    toStore: d.toLocation?.name,
    status: d.status,
    priority: (d.totals as any)?.priority || 'routine',
    purpose: (d.totals as any)?.purpose ?? null,
    awaitingChargeApproval: (d.totals as any)?.awaiting_charge_approval === true,
    lines: d.lines,
    createdAt: d.createdAt,
  }));
}

/**
 * Confirm receipt of dispensed items: allowed only once pharmacy has issued against the indent; the issued
 * quantities (with batches) are added to the ward store.
 */
export async function receiveIndent(hospitalId: string, userId: string, indentId: string) {
  const indent = await findIndent(hospitalId, indentId);
  if (indent.status === 'received') throw httpError(409, 'ALREADY_RECEIVED', 'Indent has already been received');

  const issues = await prisma.stockDocument.findMany({
    where: { hospitalId, docType: 'issue', relatedDocId: indent.id, status: 'posted' },
  });
  if (!RECEIVABLE.includes(indent.status) && issues.length === 0) {
    throw httpError(409, 'NOT_DISPENSED', `Indent is ${indent.status}; pharmacy has not dispensed it yet`);
  }
  if (issues.length === 0) throw httpError(409, 'NOT_DISPENSED', 'No dispensed items found for this indent');
  if (!indent.fromLocationId) throw httpError(409, 'INVALID_STATUS', 'Indent has no ward store');

  const received: Array<{ itemId: string; batchNo: string | null; qty: number }> = [];
  await prisma.$transaction(async (tx) => {
    // Lock the indent so a double receive cannot add stock twice
    const locked = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM stock_documents WHERE id = ${indent.id}::uuid FOR UPDATE`;
    if (locked[0]?.status === 'received') throw httpError(409, 'ALREADY_RECEIVED', 'Indent has already been received');
    for (const issue of issues) {
      for (const line of (issue.lines as any[]) ?? []) {
        const qty = Number(line.qty);
        if (!line.itemId || !(qty > 0)) continue;
        await tx.stockMovement.create({
          data: {
            hospitalId,
            itemId: line.itemId,
            locationId: indent.fromLocationId!,
            batchNo: line.batchNo ?? null,
            expiryDate: line.expiryDate ? new Date(line.expiryDate) : null,
            qty: new Prisma.Decimal(qty),
            rate: line.rate !== undefined && line.rate !== null ? new Prisma.Decimal(line.rate) : null,
            movementType: 'receipt',
            documentId: indent.id,
            createdBy: userId,
          },
        });
        received.push({ itemId: line.itemId, batchNo: line.batchNo ?? null, qty });
      }
    }
    await tx.stockDocument.update({
      where: { id: indent.id },
      data: { status: 'received', totals: { ...((indent.totals as object) ?? {}), received_by: userId, received_at: new Date().toISOString() }, updatedBy: userId },
    });
  });

  await audit({ hospitalId, userId, module: 'nurse', action: 'nurse.indent_received', entityId: indent.id, newValues: { status: 'received', lines: received } });

  return { success: true, message: 'Ward indent received into the ward store.', indent: { id: indent.id, status: 'received' }, received };
}

/**
 * Return unused patient medicines to pharmacy (Module 11): the patient's unbilled pharmacy charges for the order
 * are credited (cancelled, and re-posted for any quantity kept). Billed charges are flagged for a refund.
 */
export async function returnMedicines(hospitalId: string, userId: string, input: ReturnMedicinesInput) {
  const encounter = await prisma.encounter.findFirst({ where: { id: input.encounterId, hospitalId } });
  if (!encounter) throw httpError(404, 'NOT_FOUND', 'Encounter not found');

  for (const line of input.lines) {
    if (line.medicationOrderId) {
      const order = await prisma.medicationOrder.findFirst({ where: { id: line.medicationOrderId, hospitalId } });
      if (!order || order.encounterId !== encounter.id) {
        throw httpError(400, 'VALIDATION_ERROR', 'Medication order does not belong to this encounter');
      }
    }
  }

  const docNo = await getNextSequenceNumber(hospitalId, 'stock_return');
  const lines: Array<Record<string, unknown>> = [];
  for (const line of input.lines) {
    let credit: { status: string; chargeIds?: string[]; amount?: number } = { status: 'no_charge' };
    if (line.medicationOrderId) {
      credit = await creditPharmacyCharges(hospitalId, userId, encounter.id, line.medicationOrderId, line.quantity, docNo);
    }
    lines.push({ ...line, encounterId: encounter.id, credit });
  }

  const returnDoc = await prisma.stockDocument.create({
    data: {
      hospitalId,
      docType: 'return_to_store',
      docNo,
      fromLocationId: input.fromLocationId,
      toLocationId: input.toLocationId,
      lines: lines as Prisma.InputJsonValue,
      totals: { lineCount: input.lines.length, encounterId: encounter.id, source: 'nurse' },
      status: 'submitted',
      createdBy: userId,
      updatedBy: userId,
    },
  });

  await audit({
    hospitalId,
    userId,
    module: 'nurse',
    action: 'nurse.medicine_return_raised',
    entityId: returnDoc.id,
    newValues: { docNo, itemsCount: input.lines.length, credits: lines.map((l) => l.credit) },
  });

  return {
    success: true,
    returnDocument: { id: returnDoc.id, docNo: returnDoc.docNo, status: returnDoc.status, createdAt: returnDoc.createdAt, lines },
  };
}

async function creditPharmacyCharges(
  hospitalId: string,
  userId: string,
  encounterId: string,
  medicationOrderId: string,
  returnQty: number,
  docNo: string,
): Promise<{ status: string; chargeIds?: string[]; amount?: number }> {
  const charges = await prisma.charge.findMany({
    where: { hospitalId, encounterId, sourceType: 'pharmacy', sourceId: medicationOrderId, status: { in: ['unbilled', 'billed'] } },
    orderBy: { serviceDate: 'desc' },
  });
  if (charges.length === 0) return { status: 'no_charge' };

  let remaining = returnQty;
  let amount = 0;
  const chargeIds: string[] = [];
  let billedPending = false;
  for (const charge of charges) {
    if (remaining <= 0) break;
    if (charge.status === 'billed') {
      billedPending = true;
      continue;
    }
    const qty = Number(charge.qty);
    const creditQty = Math.min(qty, remaining);
    await cancelChargeCore(hospitalId, charge.id, `Medicine returned (${docNo})`, userId);
    chargeIds.push(charge.id);
    amount += Number(charge.rate) * creditQty;
    if (qty > creditQty) {
      await postChargeCore(
        hospitalId,
        {
          encounterId,
          patientId: charge.patientId,
          sourceType: 'pharmacy',
          sourceId: medicationOrderId,
          priceItemId: charge.priceItemId,
          serviceCode: charge.serviceCode,
          serviceName: charge.serviceName,
          qty: qty - creditQty,
          rate: Number(charge.rate),
          gstPercent: Number(charge.gstPercent),
        },
        userId,
      );
    }
    remaining -= creditQty;
  }
  if (chargeIds.length === 0 && billedPending) return { status: 'refund_pending_billed' };
  return { status: remaining > 0 && billedPending ? 'partly_credited' : 'credited', chargeIds, amount: Number(amount.toFixed(2)) };
}

/**
 * Post consumable usage for a patient: deducted from the ward store and charged at the tariff price.
 */
export async function useConsumable(hospitalId: string, userId: string, input: UseConsumableInput) {
  const result = await consumeForPatient(hospitalId, userId, {
    encounterId: input.encounterId,
    locationId: input.wardLocationId,
    lines: [{ itemId: input.itemId, qty: input.quantity, batchNo: input.batchNo }],
    context: 'ward',
  });
  return {
    success: true,
    message: 'Consumable recorded, stock deducted and charge posted to patient.',
    movementId: result.lines[0]?.movementId,
    chargeId: result.lines[0]?.chargeId,
    totalAmount: result.totalAmount,
    lines: result.lines,
  };
}
