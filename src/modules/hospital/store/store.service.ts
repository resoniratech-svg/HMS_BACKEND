import { Prisma } from '@prisma/client';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';
import { sendMail } from '../../../utils/mailer';
import { getNextSequenceNumber } from '../common/numbering';

// ─── ITEMS CATALOG ──────────────────────────────────────────────────────────

export async function createItem(
  hospitalId: string,
  data: {
    itemType?: 'store' | 'drug';
    code: string;
    name: string;
    category: string;
    unit: string;
    pack?: Record<string, unknown>;
    hsn?: string | null;
    gstPercent?: number;
    reorderLevel?: number;
    minStock?: number;
    maxStock?: number | null;
    batchTracked?: boolean;
    expiryTracked?: boolean;
    attributes?: Record<string, unknown>;
    status?: 'active' | 'inactive';
  },
  actorId: string,
) {
  const existing = await prisma.item.findUnique({
    where: { hospitalId_code: { hospitalId, code: data.code } },
  });
  if (existing) {
    throw Object.assign(new Error(`Item with code "${data.code}" already exists`), {
      status: 409,
      code: 'DUPLICATE_ITEM_CODE',
    });
  }

  const item = await prisma.item.create({
    data: {
      hospitalId,
      itemType: data.itemType ?? 'store',
      code: data.code,
      name: data.name,
      category: data.category,
      unit: data.unit,
      pack: (data.pack ?? {}) as Prisma.InputJsonValue,
      hsn: data.hsn ?? null,
      gstPercent: new Prisma.Decimal(data.gstPercent ?? 0),
      reorderLevel: new Prisma.Decimal(data.reorderLevel ?? 0),
      minStock: new Prisma.Decimal(data.minStock ?? 0),
      maxStock: data.maxStock !== undefined && data.maxStock !== null ? new Prisma.Decimal(data.maxStock) : null,
      batchTracked: data.batchTracked ?? false,
      expiryTracked: data.expiryTracked ?? false,
      attributes: (data.attributes ?? {}) as Prisma.InputJsonValue,
      status: data.status ?? 'active',
      createdBy: actorId,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.store.item_created',
    module: 'store',
    entityId: item.id,
    newValues: { code: item.code, name: item.name, category: item.category },
  });

  return item;
}

export async function getItems(
  hospitalId: string,
  query: {
    category?: string;
    itemType?: 'store' | 'drug';
    search?: string;
    status?: 'active' | 'inactive';
    lowStock?: boolean;
    limit?: number;
    offset?: number;
  },
) {
  const where: Prisma.ItemWhereInput = { hospitalId };

  if (query.category) where.category = query.category;
  if (query.itemType) where.itemType = query.itemType;
  if (query.status) where.status = query.status;
  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { code: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const [items, total] = await Promise.all([
    prisma.item.findMany({
      where,
      orderBy: { name: 'asc' },
      take: query.limit ?? 50,
      skip: query.offset ?? 0,
    }),
    prisma.item.count({ where }),
  ]);

  if (query.lowStock) {
    const itemIds = items.map((i) => i.id);
    const stockAgg = await prisma.stockMovement.groupBy({
      by: ['itemId'],
      where: { hospitalId, itemId: { in: itemIds } },
      _sum: { qty: true },
    });
    const stockMap = new Map(stockAgg.map((s) => [s.itemId, Number(s._sum.qty ?? 0)]));

    const lowStockItems = items
      .map((item) => ({
        ...item,
        currentStock: stockMap.get(item.id) ?? 0,
      }))
      .filter((item) => item.currentStock <= Number(item.reorderLevel));

    return { items: lowStockItems, total: lowStockItems.length };
  }

  return { items, total };
}

export async function getItem(hospitalId: string, id: string) {
  const item = await prisma.item.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const stockAgg = await prisma.stockMovement.groupBy({
    by: ['locationId'],
    where: { hospitalId, itemId: id },
    _sum: { qty: true },
  });

  const locations = await prisma.location.findMany({
    where: { id: { in: stockAgg.map((s) => s.locationId) } },
    select: { id: true, name: true, code: true },
  });
  const locMap = new Map(locations.map((l) => [l.id, l]));

  const stockByLocation = stockAgg.map((s) => ({
    locationId: s.locationId,
    locationName: locMap.get(s.locationId)?.name ?? 'Unknown',
    locationCode: locMap.get(s.locationId)?.code ?? '',
    qty: Number(s._sum.qty ?? 0),
  }));

  const totalStock = stockByLocation.reduce((sum, loc) => sum + loc.qty, 0);

  return {
    ...item,
    totalStock,
    stockByLocation,
  };
}

export async function updateItem(
  hospitalId: string,
  id: string,
  data: Partial<{
    name: string;
    category: string;
    unit: string;
    pack: Record<string, unknown>;
    hsn: string | null;
    gstPercent: number;
    reorderLevel: number;
    minStock: number;
    maxStock: number | null;
    batchTracked: boolean;
    expiryTracked: boolean;
    attributes: Record<string, unknown>;
    status: 'active' | 'inactive';
  }>,
  actorId: string,
) {
  const existing = await prisma.item.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const updated = await prisma.item.update({
    where: { id },
    data: {
      name: data.name ?? undefined,
      category: data.category ?? undefined,
      unit: data.unit ?? undefined,
      pack: data.pack ? (data.pack as Prisma.InputJsonValue) : undefined,
      hsn: data.hsn !== undefined ? data.hsn : undefined,
      gstPercent: data.gstPercent !== undefined ? new Prisma.Decimal(data.gstPercent) : undefined,
      reorderLevel: data.reorderLevel !== undefined ? new Prisma.Decimal(data.reorderLevel) : undefined,
      minStock: data.minStock !== undefined ? new Prisma.Decimal(data.minStock) : undefined,
      maxStock: data.maxStock !== undefined ? (data.maxStock ? new Prisma.Decimal(data.maxStock) : null) : undefined,
      batchTracked: data.batchTracked !== undefined ? data.batchTracked : undefined,
      expiryTracked: data.expiryTracked !== undefined ? data.expiryTracked : undefined,
      attributes: data.attributes ? (data.attributes as Prisma.InputJsonValue) : undefined,
      status: data.status ?? undefined,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.store.item_updated',
    module: 'store',
    entityId: id,
    oldValues: { name: existing.name, status: existing.status },
    newValues: { name: updated.name, status: updated.status },
  });

  return updated;
}

export async function exportItems(hospitalId: string): Promise<Buffer> {
  const items = await prisma.item.findMany({
    where: { hospitalId },
    orderBy: { name: 'asc' },
  });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Store Items');

  sheet.columns = [
    { header: 'Item Code', key: 'code', width: 16 },
    { header: 'Item Name', key: 'name', width: 30 },
    { header: 'Type', key: 'itemType', width: 12 },
    { header: 'Category', key: 'category', width: 20 },
    { header: 'Unit', key: 'unit', width: 12 },
    { header: 'HSN', key: 'hsn', width: 14 },
    { header: 'GST (%)', key: 'gstPercent', width: 12 },
    { header: 'Reorder Level', key: 'reorderLevel', width: 15 },
    { header: 'Min Stock', key: 'minStock', width: 15 },
    { header: 'Max Stock', key: 'maxStock', width: 15 },
    { header: 'Batch Tracked', key: 'batchTracked', width: 14 },
    { header: 'Expiry Tracked', key: 'expiryTracked', width: 14 },
    { header: 'Status', key: 'status', width: 12 },
  ];

  items.forEach((item) => {
    sheet.addRow({
      code: item.code,
      name: item.name,
      itemType: item.itemType,
      category: item.category,
      unit: item.unit,
      hsn: item.hsn ?? '',
      gstPercent: Number(item.gstPercent),
      reorderLevel: Number(item.reorderLevel),
      minStock: Number(item.minStock),
      maxStock: item.maxStock ? Number(item.maxStock) : '',
      batchTracked: item.batchTracked ? 'YES' : 'NO',
      expiryTracked: item.expiryTracked ? 'YES' : 'NO',
      status: item.status.toUpperCase(),
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

// ─── SUPPLIERS MASTER (parties table where party_type = 'supplier') ─────────

export async function createSupplier(
  hospitalId: string,
  data: {
    code: string;
    name: string;
    gstin?: string | null;
    contact?: Record<string, unknown>;
    attributes?: Record<string, unknown>;
    status?: 'active' | 'inactive';
  },
  actorId: string,
) {
  const existing = await prisma.party.findUnique({
    where: {
      hospitalId_partyType_code: {
        hospitalId,
        partyType: 'supplier',
        code: data.code,
      },
    },
  });

  if (existing) {
    throw Object.assign(new Error(`Supplier with code "${data.code}" already exists`), {
      status: 409,
      code: 'DUPLICATE_SUPPLIER_CODE',
    });
  }

  const supplier = await prisma.party.create({
    data: {
      hospitalId,
      partyType: 'supplier',
      code: data.code,
      name: data.name,
      gstin: data.gstin ?? null,
      contact: (data.contact ?? {}) as Prisma.InputJsonValue,
      attributes: (data.attributes ?? {}) as Prisma.InputJsonValue,
      status: data.status ?? 'active',
      createdBy: actorId,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.store.supplier_created',
    module: 'store',
    entityId: supplier.id,
    newValues: { code: supplier.code, name: supplier.name },
  });

  return supplier;
}

export async function getSuppliers(
  hospitalId: string,
  query: { search?: string; status?: 'active' | 'inactive'; limit?: number; offset?: number },
) {
  const where: Prisma.PartyWhereInput = {
    hospitalId,
    partyType: 'supplier',
  };

  if (query.status) where.status = query.status;
  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { code: { contains: query.search, mode: 'insensitive' } },
      { gstin: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const [suppliers, total] = await Promise.all([
    prisma.party.findMany({
      where,
      orderBy: { name: 'asc' },
      take: query.limit ?? 50,
      skip: query.offset ?? 0,
    }),
    prisma.party.count({ where }),
  ]);

  return { suppliers, total };
}

export async function getSupplier(hospitalId: string, id: string) {
  return prisma.party.findFirstOrThrow({
    where: { id, hospitalId, partyType: 'supplier' },
  });
}

export async function updateSupplier(
  hospitalId: string,
  id: string,
  data: Partial<{
    name: string;
    gstin: string | null;
    contact: Record<string, unknown>;
    attributes: Record<string, unknown>;
    status: 'active' | 'inactive';
  }>,
  actorId: string,
) {
  const existing = await prisma.party.findFirstOrThrow({
    where: { id, hospitalId, partyType: 'supplier' },
  });

  const updated = await prisma.party.update({
    where: { id },
    data: {
      name: data.name ?? undefined,
      gstin: data.gstin !== undefined ? data.gstin : undefined,
      contact: data.contact ? (data.contact as Prisma.InputJsonValue) : undefined,
      attributes: data.attributes ? (data.attributes as Prisma.InputJsonValue) : undefined,
      status: data.status ?? undefined,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.store.supplier_updated',
    module: 'store',
    entityId: id,
    oldValues: { name: existing.name, status: existing.status },
    newValues: { name: updated.name, status: updated.status },
  });

  return updated;
}

// ─── REQUISITIONS ───────────────────────────────────────────────────────────

export async function createRequisition(
  hospitalId: string,
  data: {
    branchId?: string | null;
    departmentId?: string | null;
    toLocationId?: string | null;
    notes?: string;
    lines: Array<{ itemId: string; qty: number; remarks?: string }>;
  },
  actorId: string,
) {
  const docNo = await getNextSequenceNumber(hospitalId, 'requisition');

  const items = await prisma.item.findMany({
    where: { hospitalId, id: { in: data.lines.map((l) => l.itemId) } },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));

  const enrichedLines = data.lines.map((l) => {
    const item = itemMap.get(l.itemId);
    return {
      itemId: l.itemId,
      itemCode: item?.code ?? '',
      itemName: item?.name ?? '',
      unit: item?.unit ?? '',
      qty: l.qty,
      remarks: l.remarks ?? '',
    };
  });

  const doc = await prisma.stockDocument.create({
    data: {
      hospitalId,
      branchId: data.branchId ?? null,
      docType: 'requisition',
      docNo,
      departmentId: data.departmentId ?? null,
      toLocationId: data.toLocationId ?? null,
      lines: enrichedLines as Prisma.InputJsonValue,
      totals: { totalItems: enrichedLines.length, totalQty: enrichedLines.reduce((s, l) => s + l.qty, 0) },
      status: 'draft',
      createdBy: actorId,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.store.requisition_created',
    module: 'store',
    entityId: doc.id,
    newValues: { docNo, linesCount: enrichedLines.length },
  });

  return doc;
}

export async function submitRequisition(hospitalId: string, id: string, actorId: string) {
  const doc = await prisma.stockDocument.findFirstOrThrow({
    where: { id, hospitalId, docType: 'requisition' },
  });

  if (doc.status !== 'draft') {
    throw Object.assign(new Error(`Requisition cannot be submitted from status ${doc.status}`), {
      status: 400,
      code: 'INVALID_STATUS',
    });
  }

  const updated = await prisma.stockDocument.update({
    where: { id },
    data: { status: 'submitted', updatedBy: actorId },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.store.requisition_submitted',
    module: 'store',
    entityId: id,
    newValues: { status: 'submitted' },
  });

  return updated;
}

export async function approveRequisition(hospitalId: string, id: string, actorId: string) {
  const doc = await prisma.stockDocument.findFirstOrThrow({
    where: { id, hospitalId, docType: 'requisition' },
  });

  if (doc.status !== 'submitted') {
    throw Object.assign(new Error(`Requisition must be submitted before approval`), {
      status: 400,
      code: 'INVALID_STATUS',
    });
  }

  const updated = await prisma.stockDocument.update({
    where: { id },
    data: { status: 'approved', updatedBy: actorId },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.store.requisition_approved',
    module: 'store',
    entityId: id,
    newValues: { status: 'approved' },
  });

  return updated;
}

export async function rejectRequisition(hospitalId: string, id: string, actorId: string, reason?: string) {
  const doc = await prisma.stockDocument.findFirstOrThrow({
    where: { id, hospitalId, docType: 'requisition' },
  });

  if (doc.status !== 'submitted') {
    throw Object.assign(new Error(`Requisition must be submitted before rejection`), {
      status: 400,
      code: 'INVALID_STATUS',
    });
  }

  const updated = await prisma.stockDocument.update({
    where: { id },
    data: { status: 'rejected', updatedBy: actorId },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.store.requisition_rejected',
    module: 'store',
    entityId: id,
    newValues: { status: 'rejected', reason },
  });

  return updated;
}

// ─── PURCHASE ORDERS (PO) ───────────────────────────────────────────────────

export async function createPurchaseOrder(
  hospitalId: string,
  data: {
    branchId?: string | null;
    partyId: string;
    relatedDocId?: string | null;
    deliveryDate?: string;
    terms?: string;
    notes?: string;
    lines: Array<{
      itemId: string;
      itemCode?: string;
      itemName?: string;
      qty: number;
      unit?: string;
      rate: number;
      gstPercent?: number;
      remarks?: string;
    }>;
  },
  actorId: string,
) {
  const supplier = await prisma.party.findFirst({
    where: { id: data.partyId, hospitalId },
  });

  if (!supplier) {
    throw Object.assign(
      new Error(`Supplier party "${data.partyId}" not found. Please ensure {{supplierId}} is set to a valid supplier ID.`),
      { status: 404, code: 'NOT_FOUND' },
    );
  }

  const docNo = await getNextSequenceNumber(hospitalId, 'po');

  const items = await prisma.item.findMany({
    where: { hospitalId, id: { in: data.lines.map((l) => l.itemId) } },
  });

  if (items.length === 0 && data.lines.length > 0) {
    throw Object.assign(
      new Error(`Item "${data.lines[0].itemId}" not found. Please ensure {{itemId}} is set to a valid item ID.`),
      { status: 404, code: 'NOT_FOUND' },
    );
  }
  const itemMap = new Map(items.map((i) => [i.id, i]));

  let subtotal = 0;
  let taxAmount = 0;
  let totalQty = 0;

  const enrichedLines = data.lines.map((l) => {
    const item = itemMap.get(l.itemId);
    const lineSubtotal = l.qty * l.rate;
    const gstPct = l.gstPercent ?? Number(item?.gstPercent ?? 0);
    const lineTax = (lineSubtotal * gstPct) / 100;
    const lineTotal = lineSubtotal + lineTax;

    subtotal += lineSubtotal;
    taxAmount += lineTax;
    totalQty += l.qty;

    return {
      itemId: l.itemId,
      itemCode: item?.code ?? l.itemCode ?? '',
      itemName: item?.name ?? l.itemName ?? '',
      unit: item?.unit ?? l.unit ?? '',
      qty: l.qty,
      rate: l.rate,
      gstPercent: gstPct,
      taxAmount: Math.round(lineTax * 100) / 100,
      totalAmount: Math.round(lineTotal * 100) / 100,
      remarks: l.remarks ?? '',
    };
  });

  const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;

  const po = await prisma.stockDocument.create({
    data: {
      hospitalId,
      branchId: data.branchId ?? null,
      docType: 'purchase_order',
      docNo,
      partyId: data.partyId,
      relatedDocId: data.relatedDocId ?? null,
      lines: enrichedLines as Prisma.InputJsonValue,
      totals: {
        subtotal: Math.round(subtotal * 100) / 100,
        taxAmount: Math.round(taxAmount * 100) / 100,
        totalAmount,
        totalQty,
        totalItems: enrichedLines.length,
      },
      status: 'draft',
      createdBy: actorId,
      updatedBy: actorId,
    },
    include: { party: true },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.store.po_created',
    module: 'store',
    entityId: po.id,
    newValues: { docNo, supplier: supplier.name, totalAmount },
  });

  return po;
}

export async function submitPurchaseOrder(hospitalId: string, id: string, actorId: string) {
  const doc = await prisma.stockDocument.findFirstOrThrow({
    where: { id, hospitalId, docType: 'purchase_order' },
  });

  if (doc.status !== 'draft') {
    throw Object.assign(new Error(`PO cannot be submitted from status ${doc.status}`), {
      status: 400,
      code: 'INVALID_STATUS',
    });
  }

  const updated = await prisma.stockDocument.update({
    where: { id },
    data: { status: 'submitted', updatedBy: actorId },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.store.po_submitted',
    module: 'store',
    entityId: id,
    newValues: { status: 'submitted' },
  });

  return updated;
}

export async function approvePurchaseOrder(hospitalId: string, id: string, actorId: string) {
  const doc = await prisma.stockDocument.findFirstOrThrow({
    where: { id, hospitalId, docType: 'purchase_order' },
  });

  if (doc.status !== 'submitted') {
    throw Object.assign(new Error(`PO must be submitted before approval`), {
      status: 400,
      code: 'INVALID_STATUS',
    });
  }

  const updated = await prisma.stockDocument.update({
    where: { id },
    data: { status: 'approved', updatedBy: actorId },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.store.po_approved',
    module: 'store',
    entityId: id,
    newValues: { status: 'approved' },
  });

  return updated;
}

function formatInr(val: number | string | undefined | null): string {
  const num = Number(val ?? 0);
  return num.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 0 });
}

export async function renderPurchaseOrderHtml(hospitalId: string, id: string): Promise<string> {
  const po = await prisma.stockDocument.findFirstOrThrow({
    where: { id, hospitalId, docType: 'purchase_order' },
    include: { party: true, hospital: true },
  });

  const lines = (po.lines as any[]) || [];
  const totals = (po.totals as any) || {};
  const supplierAddress =
    (po.party?.attributes as any)?.address ||
    (po.party?.contact as any)?.address ||
    `${po.party?.name ?? 'Apex Surgical & Healthcare Supplies'}<br>Hyderabad, Telangana, India`;

  const dateStr = po.createdAt.toISOString().slice(0, 10);
  const statusStr = po.status.toUpperCase();
  const gstPct = lines.length > 0 ? lines[0].gstPercent ?? 12 : 12;

  const tableRows = lines
    .map(
      (l, idx) => `
      <tr>
        <td class="center">${idx + 1}</td>
        <td>${l.itemCode || '-'}</td>
        <td>${l.itemName || '-'}</td>
        <td class="center">${l.qty}</td>
        <td class="center">${l.unit || 'pair'}</td>
        <td class="right">${formatInr(l.rate)}</td>
        <td class="right">${l.gstPercent ?? 0}%</td>
        <td class="right">${formatInr(l.totalAmount)}</td>
      </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Purchase Order - ${po.docNo}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      padding: 36px 48px;
      max-width: 960px;
      margin: 0 auto;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 24px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 16px;
    }
    .brand-icon {
      width: 48px;
      height: 48px;
      position: relative;
    }
    .cross-h {
      position: absolute;
      top: 16px;
      left: 0;
      width: 48px;
      height: 16px;
      background: #38bdf8;
      border-radius: 8px;
    }
    .cross-v {
      position: absolute;
      top: 0;
      left: 16px;
      width: 16px;
      height: 48px;
      background: #0ea5e9;
      border-radius: 8px;
      opacity: 0.95;
    }
    .brand-text h1 {
      font-size: 26px;
      font-weight: 800;
      color: #0c2340;
      letter-spacing: -0.5px;
      line-height: 1.15;
    }
    .brand-text p {
      font-size: 9.5px;
      font-weight: 700;
      color: #64748b;
      letter-spacing: 2px;
      margin-top: 5px;
    }
    .doc-meta {
      text-align: right;
    }
    .doc-meta h2 {
      font-size: 22px;
      font-weight: 800;
      color: #0c2340;
      letter-spacing: 0.5px;
      margin-bottom: 8px;
    }
    .po-badge {
      display: inline-block;
      background: #eef4fc;
      color: #0c2340;
      font-weight: 700;
      font-size: 13px;
      padding: 6px 18px;
      border-radius: 8px;
      border: 1px solid #dce8fa;
    }
    .info-card {
      background: #fbfcfd;
      border: 1px solid #eef2f6;
      border-radius: 10px;
      padding: 20px 24px;
      margin-bottom: 24px;
      display: flex;
      justify-content: space-between;
    }
    .info-col {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .info-row {
      display: flex;
      align-items: flex-start;
      gap: 20px;
      font-size: 13.5px;
    }
    .info-label {
      width: 115px;
      color: #64748b;
      font-weight: 500;
    }
    .info-value {
      color: #0f172a;
      font-weight: 700;
      max-width: 320px;
      line-height: 1.4;
    }
    .info-value.regular {
      font-weight: 400;
      color: #334155;
    }
    .status-badge {
      display: inline-block;
      background: #e6f9ed;
      color: #16a34a;
      font-weight: 700;
      font-size: 11px;
      padding: 4px 14px;
      border-radius: 6px;
      letter-spacing: 0.5px;
    }
    .section-title {
      font-size: 18px;
      font-weight: 800;
      color: #0c2340;
      margin-bottom: 12px;
    }
    table {
      width: 100%;
      border-collapse: separate;
      border-spacing: 0;
      border: 1px solid #eef2f6;
      border-radius: 8px;
      overflow: hidden;
      margin-bottom: 24px;
    }
    th {
      background: #f1f5f9;
      color: #1e293b;
      font-size: 12px;
      font-weight: 700;
      padding: 12px 14px;
      text-align: left;
      border-bottom: 1px solid #e2e8f0;
    }
    th.center { text-align: center; }
    th.right { text-align: right; }
    td {
      padding: 14px;
      font-size: 13px;
      color: #1e293b;
      border-bottom: 1px solid #eef2f6;
    }
    td.center { text-align: center; }
    td.right { text-align: right; }
    tr:last-child td { border-bottom: none; }
    .bottom-section {
      display: flex;
      justify-content: space-between;
      gap: 24px;
      margin-bottom: 48px;
    }
    .terms-card {
      flex: 1.35;
      background: #fbfcfd;
      border: 1px solid #eef2f6;
      border-radius: 8px;
      padding: 18px 22px;
    }
    .terms-card h3 {
      font-size: 14px;
      font-weight: 800;
      color: #0c2340;
      margin-bottom: 12px;
    }
    .terms-card ol {
      padding-left: 18px;
      color: #475569;
      font-size: 12px;
      line-height: 1.7;
    }
    .totals-card {
      flex: 0.95;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 12px;
    }
    .totals-row {
      display: flex;
      justify-content: space-between;
      padding: 6px 14px;
      font-size: 13px;
      color: #334155;
    }
    .totals-row .val {
      font-weight: 600;
      color: #0f172a;
    }
    .grand-total-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #eef4fc;
      border-radius: 8px;
      padding: 12px 16px;
      font-size: 16px;
      font-weight: 800;
      color: #0c2340;
    }
    .signature-area {
      text-align: right;
      margin-top: 36px;
    }
    .sig-line {
      display: inline-block;
      width: 240px;
      border-top: 1px solid #cbd5e1;
      margin-bottom: 8px;
    }
    .sig-title {
      font-size: 12.5px;
      font-weight: 700;
      color: #1e293b;
    }
    .sig-sub {
      font-size: 11px;
      color: #64748b;
      margin-top: 3px;
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      <div class="brand-icon">
        <div class="cross-h"></div>
        <div class="cross-v"></div>
      </div>
      <div class="brand-text">
        <h1>${po.hospital.name}</h1>
        <p>CARE | COMPASSION | COMMUNITY</p>
      </div>
    </div>
    <div class="doc-meta">
      <h2>PURCHASE ORDER</h2>
      <div class="po-badge">PO No: ${po.docNo}</div>
    </div>
  </div>

  <div class="info-card">
    <div class="info-col">
      <div class="info-row">
        <div class="info-label">Supplier Name</div>
        <div class="info-value">${po.party?.name ?? 'N/A'}</div>
      </div>
      <div class="info-row">
        <div class="info-label">Supplier GSTIN</div>
        <div class="info-value">${po.party?.gstin ?? 'N/A'}</div>
      </div>
      <div class="info-row">
        <div class="info-label">Address</div>
        <div class="info-value regular">${supplierAddress}</div>
      </div>
    </div>
    <div class="info-col">
      <div class="info-row">
        <div class="info-label">PO Date</div>
        <div class="info-value regular">${dateStr}</div>
      </div>
      <div class="info-row">
        <div class="info-label">Status</div>
        <div><span class="status-badge">${statusStr}</span></div>
      </div>
    </div>
  </div>

  <div class="section-title">Items Ordered</div>

  <table>
    <thead>
      <tr>
        <th class="center" style="width: 50px;">S.No</th>
        <th style="width: 120px;">Item Code</th>
        <th>Description</th>
        <th class="center" style="width: 60px;">Qty</th>
        <th class="center" style="width: 60px;">Unit</th>
        <th class="right" style="width: 90px;">Rate (₹)</th>
        <th class="right" style="width: 80px;">GST (%)</th>
        <th class="right" style="width: 100px;">Total (₹)</th>
      </tr>
    </thead>
    <tbody>
      ${tableRows}
    </tbody>
  </table>

  <div class="bottom-section">
    <div class="terms-card">
      <h3>Terms & Conditions</h3>
      <ol>
        <li>Items to be supplied as per the specifications mentioned.</li>
        <li>Any damaged or substandard items will be returned.</li>
        <li>Delivery to be completed as per agreed schedule.</li>
        <li>Payment will be processed after successful delivery and inspection.</li>
      </ol>
    </div>
    <div class="totals-card">
      <div class="totals-row">
        <span>Subtotal</span>
        <span class="val">₹ ${formatInr(totals.subtotal)}</span>
      </div>
      <div class="totals-row">
        <span>Tax Amount (${gstPct}%)</span>
        <span class="val">₹ ${formatInr(totals.taxAmount)}</span>
      </div>
      <div class="grand-total-row">
        <span>Grand Total</span>
        <span>₹ ${formatInr(totals.totalAmount)}</span>
      </div>
    </div>
  </div>

  <div class="signature-area">
    <div class="sig-line"></div>
    <div class="sig-title">Authorized Signatory</div>
    <div class="sig-sub">${po.hospital.name}</div>
  </div>
</body>
</html>`;
}

export async function printPurchaseOrder(hospitalId: string, id: string): Promise<Buffer> {
  const po = await prisma.stockDocument.findFirstOrThrow({
    where: { id, hospitalId, docType: 'purchase_order' },
    include: { party: true, hospital: true },
  });

  const lines = (po.lines as any[]) || [];
  const totals = (po.totals as any) || {};
  const supplierAddress =
    (po.party?.attributes as any)?.address ||
    (po.party?.contact as any)?.address ||
    'Hyderabad, Telangana, India';

  const dateStr = po.createdAt.toISOString().slice(0, 10);
  const statusStr = po.status.toUpperCase();
  const gstPct = lines.length > 0 ? lines[0].gstPercent ?? 12 : 12;

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 36, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    // ─── 1. Header (Brand + Doc Title) ─────────────────────────
    // Medical Cross Icon
    doc.save();
    doc.roundedRect(36, 49, 32, 12, 5).fill('#38bdf8');
    doc.roundedRect(46, 39, 12, 32, 5).fill('#0ea5e9');
    doc.restore();

    // Hospital Name and Tagline
    doc.fillColor('#0c2340').font('Helvetica-Bold').fontSize(19).text(po.hospital.name, 78, 38, { lineBreak: false });
    doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(7.5).text('CARE | COMPASSION | COMMUNITY', 78, 62, { characterSpacing: 1.5 });

    // Document Title & PO Badge
    doc.fillColor('#0c2340').font('Helvetica-Bold').fontSize(18).text('PURCHASE ORDER', 320, 38, { align: 'right', width: 239 });
    doc.roundedRect(419, 62, 140, 20, 6).fill('#eef4fc');
    doc.fillColor('#0c2340').font('Helvetica-Bold').fontSize(9).text(`PO No: ${po.docNo}`, 419, 67, { align: 'center', width: 140 });

    // ─── 2. Info Card (Metadata) ──────────────────────────────
    doc.roundedRect(36, 96, 523, 86, 8).fillAndStroke('#fbfcfd', '#eef2f6');

    // Left Details
    doc.fillColor('#64748b').font('Helvetica').fontSize(8.5).text('Supplier Name', 50, 108);
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5).text(po.party?.name ?? 'N/A', 135, 108, { width: 185 });

    doc.fillColor('#64748b').font('Helvetica').fontSize(8.5).text('Supplier GSTIN', 50, 126);
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5).text(po.party?.gstin ?? 'N/A', 135, 126);

    doc.fillColor('#64748b').font('Helvetica').fontSize(8.5).text('Address', 50, 144);
    doc.fillColor('#334155').font('Helvetica').fontSize(8.5).text(supplierAddress, 135, 144, { width: 185 });

    // Right Details
    doc.fillColor('#64748b').font('Helvetica').fontSize(8.5).text('PO Date', 345, 108);
    doc.fillColor('#0f172a').font('Helvetica').fontSize(9.5).text(dateStr, 415, 108);

    doc.fillColor('#64748b').font('Helvetica').fontSize(8.5).text('Status', 345, 130);
    doc.roundedRect(415, 126, 75, 18, 4).fill('#e6f9ed');
    doc.fillColor('#16a34a').font('Helvetica-Bold').fontSize(8.5).text(statusStr, 415, 131, { align: 'center', width: 75 });

    // ─── 3. Section Title ──────────────────────────────────────
    doc.fillColor('#0c2340').font('Helvetica-Bold').fontSize(13).text('Items Ordered', 36, 198);

    // ─── 4. Table ──────────────────────────────────────────────
    const tableTop = 216;
    doc.roundedRect(36, tableTop, 523, 24, 4).fillAndStroke('#f1f5f9', '#e2e8f0');

    // Table Header
    doc.fillColor('#1e293b').font('Helvetica-Bold').fontSize(8.5);
    doc.text('S.No', 36, tableTop + 7, { align: 'center', width: 35 });
    doc.text('Item Code', 76, tableTop + 7, { width: 80 });
    doc.text('Description', 160, tableTop + 7, { width: 155 });
    doc.text('Qty', 320, tableTop + 7, { align: 'center', width: 45 });
    doc.text('Unit', 365, tableTop + 7, { align: 'center', width: 40 });
    doc.text('Rate', 405, tableTop + 7, { align: 'right', width: 45 });
    doc.text('GST (%)', 450, tableTop + 7, { align: 'right', width: 45 });
    doc.text('Total', 495, tableTop + 7, { align: 'right', width: 55 });

    let curY = tableTop + 24;
    lines.forEach((l, idx) => {
      doc.rect(36, curY, 523, 24).stroke('#eef2f6');
      doc.fillColor('#1e293b').font('Helvetica').fontSize(8.5);
      doc.text(String(idx + 1), 36, curY + 7, { align: 'center', width: 35 });
      doc.fillColor('#475569').text(l.itemCode || '-', 76, curY + 7, { width: 80 });
      doc.fillColor('#0f172a').text(l.itemName || '-', 160, curY + 7, { width: 155 });
      doc.fillColor('#1e293b').text(String(l.qty), 320, curY + 7, { align: 'center', width: 45 });
      doc.text(l.unit || 'pair', 365, curY + 7, { align: 'center', width: 40 });
      doc.text(formatInr(l.rate), 405, curY + 7, { align: 'right', width: 45 });
      doc.text(`${l.gstPercent ?? 0}%`, 450, curY + 7, { align: 'right', width: 45 });
      doc.font('Helvetica-Bold').text(formatInr(l.totalAmount), 495, curY + 7, { align: 'right', width: 55 });
      curY += 24;
    });

    // ─── 5. Bottom Section (Terms & Totals) ────────────────────
    const botY = curY + 16;

    // Left: Terms & Conditions
    doc.roundedRect(36, botY, 310, 96, 8).fillAndStroke('#fbfcfd', '#eef2f6');
    doc.fillColor('#0c2340').font('Helvetica-Bold').fontSize(9.5).text('Terms & Conditions', 48, botY + 10);
    doc.fillColor('#475569').font('Helvetica').fontSize(7.5);
    doc.text('1.  Items to be supplied as per the specifications mentioned.', 48, botY + 28);
    doc.text('2.  Any damaged or substandard items will be returned.', 48, botY + 42);
    doc.text('3.  Delivery to be completed as per agreed schedule.', 48, botY + 56);
    doc.text('4.  Payment will be processed after successful delivery and inspection.', 48, botY + 70);

    // Right: Totals Card
    doc.roundedRect(358, botY, 201, 96, 8).fillAndStroke('#fbfcfd', '#eef2f6');
    doc.fillColor('#475569').font('Helvetica').fontSize(8.5).text('Subtotal', 370, botY + 12);
    doc.fillColor('#0f172a').font('Helvetica').fontSize(8.5).text(`Rs. ${formatInr(totals.subtotal)}`, 450, botY + 12, { align: 'right', width: 95 });

    doc.fillColor('#475569').font('Helvetica').fontSize(8.5).text(`Tax Amount (${gstPct}%)`, 370, botY + 28);
    doc.fillColor('#0f172a').font('Helvetica').fontSize(8.5).text(`Rs. ${formatInr(totals.taxAmount)}`, 450, botY + 28, { align: 'right', width: 95 });

    doc.roundedRect(368, botY + 50, 181, 32, 6).fill('#eef4fc');
    doc.fillColor('#0c2340').font('Helvetica-Bold').fontSize(10.5).text('Grand Total', 378, botY + 61);
    doc.text(`Rs. ${formatInr(totals.totalAmount)}`, 450, botY + 61, { align: 'right', width: 90 });

    // ─── 6. Signature Area ─────────────────────────────────────
    const sigY = botY + 130;
    doc.moveTo(409, sigY).lineTo(559, sigY).stroke('#cbd5e1');
    doc.fillColor('#1e293b').font('Helvetica-Bold').fontSize(9.5).text('Authorized Signatory', 409, sigY + 6, { align: 'center', width: 150 });
    doc.fillColor('#64748b').font('Helvetica').fontSize(8.5).text(po.hospital.name, 409, sigY + 18, { align: 'center', width: 150 });

    doc.end();
  });
}

export async function sendPurchaseOrder(
  hospitalId: string,
  id: string,
  actorId: string,
  recipientEmail?: string,
) {
  const po = await prisma.stockDocument.findFirstOrThrow({
    where: { id, hospitalId, docType: 'purchase_order' },
    include: { party: true, hospital: true },
  });

  const supplierContact = (po.party?.contact as any) || {};
  const email = recipientEmail || supplierContact.email;

  if (!email) {
    throw Object.assign(new Error('No recipient email found for supplier PO'), {
      status: 400,
      code: 'MISSING_EMAIL',
    });
  }

  const pdfBuffer = await printPurchaseOrder(hospitalId, id);

  await sendMail({
    to: email,
    subject: `Purchase Order ${po.docNo} - ${po.hospital.name}`,
    text: `Please find attached Purchase Order ${po.docNo} from ${po.hospital.name}.`,
    html: `<p>Dear ${po.party?.name ?? 'Supplier'},</p><p>Please find attached Purchase Order <b>${po.docNo}</b> from ${po.hospital.name}.</p><p>Kindly acknowledge receipt and confirm expected delivery date.</p>`,
    attachments: [
      {
        filename: `${po.docNo}.pdf`,
        content: pdfBuffer,
        contentType: 'application/pdf',
      },
    ],
  });

  const updated = await prisma.stockDocument.update({
    where: { id },
    data: { status: 'sent', updatedBy: actorId },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.store.po_sent',
    module: 'store',
    entityId: id,
    newValues: { status: 'sent', recipient: email },
  });

  return updated;
}

// ─── GOODS RECEIVED NOTE (GRN) ──────────────────────────────────────────────

export async function createGrn(
  hospitalId: string,
  data: {
    branchId?: string | null;
    partyId: string;
    toLocationId: string;
    relatedDocId?: string | null;
    supplierInvoice?: {
      invoiceNo: string;
      invoiceDate?: string;
      invoiceAmount?: number;
      fileUrl?: string;
    } | null;
    lines: Array<{
      itemId: string;
      qty: number;
      freeQty?: number;
      rate?: number;
      gstPercent?: number;
      batchNo?: string | null;
      expiryDate?: string | null;
      remarks?: string;
    }>;
  },
  actorId: string,
) {
  await prisma.location.findFirstOrThrow({
    where: { id: data.toLocationId, hospitalId },
  });

  const supplier = await prisma.party.findFirstOrThrow({
    where: { id: data.partyId, hospitalId, partyType: 'supplier' },
  });

  const docNo = await getNextSequenceNumber(hospitalId, 'grn');

  const items = await prisma.item.findMany({
    where: { hospitalId, id: { in: data.lines.map((l) => l.itemId) } },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));

  let subtotal = 0;
  let taxAmount = 0;
  let totalQty = 0;
  let totalFreeQty = 0;

  const enrichedLines = data.lines.map((l) => {
    const item = itemMap.get(l.itemId);
    const rate = l.rate ?? 0;
    const freeQty = l.freeQty ?? 0;
    const gstPct = l.gstPercent ?? Number(item?.gstPercent ?? 0);
    const lineSubtotal = l.qty * rate;
    const lineTax = (lineSubtotal * gstPct) / 100;
    const lineTotal = lineSubtotal + lineTax;

    subtotal += lineSubtotal;
    taxAmount += lineTax;
    totalQty += l.qty;
    totalFreeQty += freeQty;

    return {
      itemId: l.itemId,
      itemCode: item?.code ?? '',
      itemName: item?.name ?? '',
      unit: item?.unit ?? '',
      qty: l.qty,
      freeQty,
      rate,
      gstPercent: gstPct,
      batchNo: l.batchNo ?? null,
      expiryDate: l.expiryDate ?? null,
      taxAmount: Math.round(lineTax * 100) / 100,
      totalAmount: Math.round(lineTotal * 100) / 100,
      remarks: l.remarks ?? '',
    };
  });

  const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;

  return prisma.$transaction(async (tx) => {
    const grn = await tx.stockDocument.create({
      data: {
        hospitalId,
        branchId: data.branchId ?? null,
        docType: 'grn',
        docNo,
        partyId: data.partyId,
        toLocationId: data.toLocationId,
        relatedDocId: data.relatedDocId ?? null,
        supplierInvoice: (data.supplierInvoice ?? null) as Prisma.InputJsonValue,
        lines: enrichedLines as Prisma.InputJsonValue,
        totals: {
          subtotal: Math.round(subtotal * 100) / 100,
          taxAmount: Math.round(taxAmount * 100) / 100,
          totalAmount,
          totalQty,
          totalFreeQty,
          totalItems: enrichedLines.length,
        },
        status: 'posted',
        createdBy: actorId,
        updatedBy: actorId,
      },
      include: { party: true, toLocation: true },
    });

    for (const line of enrichedLines) {
      const netQtyReceived = line.qty + line.freeQty;
      await tx.stockMovement.create({
        data: {
          hospitalId,
          itemId: line.itemId,
          locationId: data.toLocationId,
          batchNo: line.batchNo,
          expiryDate: line.expiryDate ? new Date(line.expiryDate) : null,
          qty: new Prisma.Decimal(netQtyReceived),
          rate: new Prisma.Decimal(line.rate),
          movementType: 'grn',
          documentId: grn.id,
          createdBy: actorId,
        },
      });
    }

    if (data.relatedDocId) {
      const po = await tx.stockDocument.findFirst({
        where: { id: data.relatedDocId, hospitalId, docType: 'purchase_order' },
      });
      if (po) {
        const poLines = (po.lines as any[]) || [];
        const poTotalQty = poLines.reduce((s: number, l: any) => s + (l.qty || 0), 0);
        const newStatus = totalQty >= poTotalQty ? 'received' : 'partially_received';
        await tx.stockDocument.update({
          where: { id: po.id },
          data: { status: newStatus, updatedBy: actorId },
        });
      }
    }

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.store.grn_posted',
      module: 'store',
      entityId: grn.id,
      newValues: { docNo, supplier: supplier.name, totalQty, totalAmount },
    });

    return grn;
  });
}

export async function printGrn(hospitalId: string, id: string): Promise<Buffer> {
  const grn = await prisma.stockDocument.findFirstOrThrow({
    where: { id, hospitalId, docType: 'grn' },
    include: { party: true, toLocation: true, hospital: true },
  });

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    doc.fontSize(20).text(grn.hospital.name, { align: 'center' });
    doc.fontSize(14).text('GOODS RECEIVED NOTE (GRN)', { align: 'center', underline: true });
    doc.moveDown();

    doc.fontSize(11);
    doc.text(`GRN Number: ${grn.docNo}`);
    doc.text(`Date: ${grn.createdAt.toISOString().slice(0, 10)}`);
    doc.text(`Store Location: ${grn.toLocation?.name ?? 'Main Store'}`);
    doc.text(`Supplier: ${grn.party?.name ?? 'N/A'}`);

    const invoice = (grn.supplierInvoice as any) || {};
    if (invoice.invoiceNo) {
      doc.text(`Supplier Invoice No: ${invoice.invoiceNo} | Date: ${invoice.invoiceDate ?? 'N/A'}`);
    }

    doc.moveDown();
    doc.fontSize(12).text('Items Received:', { underline: true });
    doc.moveDown(0.5);

    const lines = (grn.lines as any[]) || [];
    lines.forEach((l, idx) => {
      doc
        .fontSize(10)
        .text(
          `${idx + 1}. [${l.itemCode}] ${l.itemName} | Qty: ${l.qty} (Free: ${l.freeQty}) | Batch: ${l.batchNo ?? 'N/A'} | Expiry: ${l.expiryDate ?? 'N/A'} | Rate: ₹${l.rate} | Total: ₹${l.totalAmount}`,
        );
    });

    const totals = (grn.totals as any) || {};
    doc.moveDown();
    doc.fontSize(11);
    doc.text(`Total Qty: ${totals.totalQty} | Free Qty: ${totals.totalFreeQty}`);
    doc.fontSize(12).text(`Grand Total Amount: ₹${totals.totalAmount ?? 0}`, { underline: true });

    doc.moveDown(2);
    doc.fontSize(10).text('Store In-Charge / Receiver Signature', { align: 'right' });

    doc.end();
  });
}

// ─── STOCK ISSUES (DEPARTMENT CONSUMPTION / INDENT FULFILLMENT) ─────────────

export async function createIssue(
  hospitalId: string,
  data: {
    branchId?: string | null;
    fromLocationId: string;
    toLocationId?: string | null;
    departmentId?: string | null;
    relatedDocId?: string | null;
    notes?: string;
    lines: Array<{
      itemId: string;
      batchNo?: string | null;
      qty: number;
      remarks?: string;
    }>;
  },
  actorId: string,
) {
  await prisma.location.findFirstOrThrow({
    where: { id: data.fromLocationId, hospitalId },
  });

  const docNo = await getNextSequenceNumber(hospitalId, 'issue');

  const items = await prisma.item.findMany({
    where: { hospitalId, id: { in: data.lines.map((l) => l.itemId) } },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));

  return prisma.$transaction(async (tx) => {
    // 1. Check stock availability for all lines
    for (const line of data.lines) {
      const balanceAgg = await tx.stockMovement.aggregate({
        where: {
          hospitalId,
          itemId: line.itemId,
          locationId: data.fromLocationId,
          ...(line.batchNo ? { batchNo: line.batchNo } : {}),
        },
        _sum: { qty: true },
      });

      const currentStock = Number(balanceAgg._sum.qty ?? 0);
      if (currentStock < line.qty) {
        const item = itemMap.get(line.itemId);
        throw Object.assign(
          new Error(
            `Insufficient stock for item "${item?.name ?? line.itemId}". Available: ${currentStock}, Requested: ${line.qty}`,
          ),
          { status: 400, code: 'INSUFFICIENT_STOCK' },
        );
      }
    }

    const enrichedLines = data.lines.map((l) => {
      const item = itemMap.get(l.itemId);
      return {
        itemId: l.itemId,
        itemCode: item?.code ?? '',
        itemName: item?.name ?? '',
        unit: item?.unit ?? '',
        qty: l.qty,
        batchNo: l.batchNo ?? null,
        remarks: l.remarks ?? '',
      };
    });

    const issue = await tx.stockDocument.create({
      data: {
        hospitalId,
        branchId: data.branchId ?? null,
        docType: 'issue',
        docNo,
        fromLocationId: data.fromLocationId,
        toLocationId: data.toLocationId ?? null,
        departmentId: data.departmentId ?? null,
        relatedDocId: data.relatedDocId ?? null,
        lines: enrichedLines as Prisma.InputJsonValue,
        totals: {
          totalQty: enrichedLines.reduce((s, l) => s + l.qty, 0),
          totalItems: enrichedLines.length,
        },
        status: 'posted',
        createdBy: actorId,
        updatedBy: actorId,
      },
      include: { fromLocation: true, department: true },
    });

    // 2. Insert negative stock movement for each line
    for (const line of enrichedLines) {
      await tx.stockMovement.create({
        data: {
          hospitalId,
          itemId: line.itemId,
          locationId: data.fromLocationId,
          batchNo: line.batchNo,
          qty: new Prisma.Decimal(-line.qty),
          movementType: 'issue',
          documentId: issue.id,
          createdBy: actorId,
        },
      });
    }

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.store.stock_issued',
      module: 'store',
      entityId: issue.id,
      newValues: { docNo, fromLocationId: data.fromLocationId, departmentId: data.departmentId },
    });

    return issue;
  });
}

// ─── STOCK RETURNS (RETURN TO STORE / RETURN TO SUPPLIER) ────────────────────

export async function createReturn(
  hospitalId: string,
  data: {
    returnType: 'return_to_store' | 'return_to_supplier';
    branchId?: string | null;
    fromLocationId: string;
    toLocationId?: string | null;
    partyId?: string | null;
    notes?: string;
    lines: Array<{
      itemId: string;
      batchNo?: string | null;
      qty: number;
      remarks?: string;
    }>;
  },
  actorId: string,
) {
  const docNo = await getNextSequenceNumber(hospitalId, 'stock_return');

  const items = await prisma.item.findMany({
    where: { hospitalId, id: { in: data.lines.map((l) => l.itemId) } },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));

  return prisma.$transaction(async (tx) => {
    // If returning to supplier, check stock available in store
    if (data.returnType === 'return_to_supplier') {
      for (const line of data.lines) {
        const balanceAgg = await tx.stockMovement.aggregate({
          where: {
            hospitalId,
            itemId: line.itemId,
            locationId: data.fromLocationId,
            ...(line.batchNo ? { batchNo: line.batchNo } : {}),
          },
          _sum: { qty: true },
        });
        const currentStock = Number(balanceAgg._sum.qty ?? 0);
        if (currentStock < line.qty) {
          const item = itemMap.get(line.itemId);
          throw Object.assign(
            new Error(
              `Insufficient stock to return item "${item?.name ?? line.itemId}". Available: ${currentStock}, Requested: ${line.qty}`,
            ),
            { status: 400, code: 'INSUFFICIENT_STOCK' },
          );
        }
      }
    }

    const enrichedLines = data.lines.map((l) => {
      const item = itemMap.get(l.itemId);
      return {
        itemId: l.itemId,
        itemCode: item?.code ?? '',
        itemName: item?.name ?? '',
        unit: item?.unit ?? '',
        qty: l.qty,
        batchNo: l.batchNo ?? null,
        remarks: l.remarks ?? '',
      };
    });

    const retDoc = await tx.stockDocument.create({
      data: {
        hospitalId,
        branchId: data.branchId ?? null,
        docType: data.returnType,
        docNo,
        fromLocationId: data.fromLocationId,
        toLocationId: data.toLocationId ?? null,
        partyId: data.partyId ?? null,
        lines: enrichedLines as Prisma.InputJsonValue,
        totals: {
          totalQty: enrichedLines.reduce((s, l) => s + l.qty, 0),
          totalItems: enrichedLines.length,
        },
        status: 'posted',
        createdBy: actorId,
        updatedBy: actorId,
      },
    });

    for (const line of enrichedLines) {
      if (data.returnType === 'return_to_store') {
        // Increases stock in receiving store location
        const targetLoc = data.toLocationId || data.fromLocationId;
        await tx.stockMovement.create({
          data: {
            hospitalId,
            itemId: line.itemId,
            locationId: targetLoc,
            batchNo: line.batchNo,
            qty: new Prisma.Decimal(line.qty),
            movementType: 'return_to_store',
            documentId: retDoc.id,
            createdBy: actorId,
          },
        });
      } else {
        // Decreases stock in store as it's returned to vendor
        await tx.stockMovement.create({
          data: {
            hospitalId,
            itemId: line.itemId,
            locationId: data.fromLocationId,
            batchNo: line.batchNo,
            qty: new Prisma.Decimal(-line.qty),
            movementType: 'return_to_supplier',
            documentId: retDoc.id,
            createdBy: actorId,
          },
        });
      }
    }

    await audit({
      userId: actorId,
      hospitalId,
      action: `hospital.store.${data.returnType}`,
      module: 'store',
      entityId: retDoc.id,
      newValues: { docNo, returnType: data.returnType },
    });

    return retDoc;
  });
}

// ─── STOCK ADJUSTMENTS ──────────────────────────────────────────────────────

export async function createAdjustment(
  hospitalId: string,
  data: {
    branchId?: string | null;
    locationId: string;
    reason: string;
    lines: Array<{
      itemId: string;
      batchNo?: string | null;
      expiryDate?: string | null;
      adjustmentQty: number; // positive (gain) or negative (loss/damage/expired)
      rate?: number;
      reason?: string;
    }>;
  },
  actorId: string,
) {
  const docNo = await getNextSequenceNumber(hospitalId, 'adjustment');

  const items = await prisma.item.findMany({
    where: { hospitalId, id: { in: data.lines.map((l) => l.itemId) } },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));

  return prisma.$transaction(async (tx) => {
    const enrichedLines = data.lines.map((l) => {
      const item = itemMap.get(l.itemId);
      return {
        itemId: l.itemId,
        itemCode: item?.code ?? '',
        itemName: item?.name ?? '',
        unit: item?.unit ?? '',
        adjustmentQty: l.adjustmentQty,
        batchNo: l.batchNo ?? null,
        expiryDate: l.expiryDate ?? null,
        rate: l.rate ?? 0,
        reason: l.reason ?? data.reason,
      };
    });

    const adj = await tx.stockDocument.create({
      data: {
        hospitalId,
        branchId: data.branchId ?? null,
        docType: 'adjustment',
        docNo,
        toLocationId: data.locationId,
        lines: enrichedLines as Prisma.InputJsonValue,
        totals: {
          totalItems: enrichedLines.length,
          netQtyAdjustment: enrichedLines.reduce((s, l) => s + l.adjustmentQty, 0),
        },
        status: 'posted',
        createdBy: actorId,
        updatedBy: actorId,
      },
    });

    for (const line of enrichedLines) {
      await tx.stockMovement.create({
        data: {
          hospitalId,
          itemId: line.itemId,
          locationId: data.locationId,
          batchNo: line.batchNo,
          expiryDate: line.expiryDate ? new Date(line.expiryDate) : null,
          qty: new Prisma.Decimal(line.adjustmentQty),
          rate: new Prisma.Decimal(line.rate),
          movementType: line.adjustmentQty >= 0 ? 'adjustment_in' : 'adjustment_out',
          documentId: adj.id,
          createdBy: actorId,
        },
      });
    }

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.store.adjustment_posted',
      module: 'store',
      entityId: adj.id,
      newValues: { docNo, locationId: data.locationId, reason: data.reason },
    });

    return adj;
  });
}

// ─── INTER-STORE TRANSFERS ──────────────────────────────────────────────────

export async function createTransfer(
  hospitalId: string,
  data: {
    branchId?: string | null;
    fromLocationId: string;
    toLocationId: string;
    notes?: string;
    lines: Array<{
      itemId: string;
      batchNo?: string | null;
      expiryDate?: string | null;
      qty: number;
      remarks?: string;
    }>;
  },
  actorId: string,
) {
  if (data.fromLocationId === data.toLocationId) {
    throw Object.assign(new Error('Source and destination locations must be different'), {
      status: 400,
      code: 'SAME_LOCATION',
    });
  }

  const docNo = await getNextSequenceNumber(hospitalId, 'transfer');

  const items = await prisma.item.findMany({
    where: { hospitalId, id: { in: data.lines.map((l) => l.itemId) } },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));

  return prisma.$transaction(async (tx) => {
    // Check stock available at fromLocation
    for (const line of data.lines) {
      const balanceAgg = await tx.stockMovement.aggregate({
        where: {
          hospitalId,
          itemId: line.itemId,
          locationId: data.fromLocationId,
          ...(line.batchNo ? { batchNo: line.batchNo } : {}),
        },
        _sum: { qty: true },
      });
      const currentStock = Number(balanceAgg._sum.qty ?? 0);
      if (currentStock < line.qty) {
        const item = itemMap.get(line.itemId);
        throw Object.assign(
          new Error(
            `Insufficient stock to transfer "${item?.name ?? line.itemId}". Available: ${currentStock}, Requested: ${line.qty}`,
          ),
          { status: 400, code: 'INSUFFICIENT_STOCK' },
        );
      }
    }

    const enrichedLines = data.lines.map((l) => {
      const item = itemMap.get(l.itemId);
      return {
        itemId: l.itemId,
        itemCode: item?.code ?? '',
        itemName: item?.name ?? '',
        unit: item?.unit ?? '',
        qty: l.qty,
        batchNo: l.batchNo ?? null,
        expiryDate: l.expiryDate ?? null,
        remarks: l.remarks ?? '',
      };
    });

    const trf = await tx.stockDocument.create({
      data: {
        hospitalId,
        branchId: data.branchId ?? null,
        docType: 'transfer',
        docNo,
        fromLocationId: data.fromLocationId,
        toLocationId: data.toLocationId,
        lines: enrichedLines as Prisma.InputJsonValue,
        totals: {
          totalQty: enrichedLines.reduce((s, l) => s + l.qty, 0),
          totalItems: enrichedLines.length,
        },
        status: 'posted',
        createdBy: actorId,
        updatedBy: actorId,
      },
    });

    for (const line of enrichedLines) {
      // 1. Deduct from source store
      await tx.stockMovement.create({
        data: {
          hospitalId,
          itemId: line.itemId,
          locationId: data.fromLocationId,
          batchNo: line.batchNo,
          expiryDate: line.expiryDate ? new Date(line.expiryDate) : null,
          qty: new Prisma.Decimal(-line.qty),
          movementType: 'transfer_out',
          documentId: trf.id,
          createdBy: actorId,
        },
      });

      // 2. Add to destination store
      await tx.stockMovement.create({
        data: {
          hospitalId,
          itemId: line.itemId,
          locationId: data.toLocationId,
          batchNo: line.batchNo,
          expiryDate: line.expiryDate ? new Date(line.expiryDate) : null,
          qty: new Prisma.Decimal(line.qty),
          movementType: 'transfer_in',
          documentId: trf.id,
          createdBy: actorId,
        },
      });
    }

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.store.stock_transferred',
      module: 'store',
      entityId: trf.id,
      newValues: { docNo, fromLocationId: data.fromLocationId, toLocationId: data.toLocationId },
    });

    return trf;
  });
}

// ─── STOCK PHYSICAL AUDIT ───────────────────────────────────────────────────

export async function createStockAudit(
  hospitalId: string,
  data: {
    branchId?: string | null;
    locationId: string;
    notes?: string;
    lines: Array<{
      itemId: string;
      batchNo?: string | null;
      systemQty: number;
      countedQty: number;
      reason?: string;
    }>;
  },
  actorId: string,
) {
  const docNo = await getNextSequenceNumber(hospitalId, 'stock_audit');

  const items = await prisma.item.findMany({
    where: { hospitalId, id: { in: data.lines.map((l) => l.itemId) } },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));

  return prisma.$transaction(async (tx) => {
    const enrichedLines = data.lines.map((l) => {
      const item = itemMap.get(l.itemId);
      const variance = Math.round((l.countedQty - l.systemQty) * 100) / 100;
      return {
        itemId: l.itemId,
        itemCode: item?.code ?? '',
        itemName: item?.name ?? '',
        unit: item?.unit ?? '',
        batchNo: l.batchNo ?? null,
        systemQty: l.systemQty,
        countedQty: l.countedQty,
        variance,
        reason: l.reason ?? '',
      };
    });

    const auditDoc = await tx.stockDocument.create({
      data: {
        hospitalId,
        branchId: data.branchId ?? null,
        docType: 'stock_audit',
        docNo,
        toLocationId: data.locationId,
        lines: enrichedLines as Prisma.InputJsonValue,
        totals: {
          totalItems: enrichedLines.length,
          discrepancyCount: enrichedLines.filter((l) => l.variance !== 0).length,
        },
        status: 'posted',
        createdBy: actorId,
        updatedBy: actorId,
      },
    });

    // Auto-adjust lines with discrepancies
    for (const line of enrichedLines) {
      if (line.variance !== 0) {
        await tx.stockMovement.create({
          data: {
            hospitalId,
            itemId: line.itemId,
            locationId: data.locationId,
            batchNo: line.batchNo,
            qty: new Prisma.Decimal(line.variance),
            movementType: 'stock_audit',
            documentId: auditDoc.id,
            createdBy: actorId,
          },
        });
      }
    }

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.store.physical_audit_posted',
      module: 'store',
      entityId: auditDoc.id,
      newValues: { docNo, locationId: data.locationId },
    });

    return auditDoc;
  });
}

// ─── STOCK DOCUMENTS LIST & GET ─────────────────────────────────────────────

export async function getStockDocuments(
  hospitalId: string,
  query: {
    docType?: string;
    status?: string;
    partyId?: string;
    departmentId?: string;
    branchId?: string;
    fromDate?: string;
    toDate?: string;
    limit?: number;
    offset?: number;
  },
) {
  const where: Prisma.StockDocumentWhereInput = { hospitalId };

  if (query.docType) where.docType = query.docType;
  if (query.status) where.status = query.status;
  if (query.partyId) where.partyId = query.partyId;
  if (query.departmentId) where.departmentId = query.departmentId;
  if (query.branchId) where.branchId = query.branchId;

  if (query.fromDate || query.toDate) {
    where.createdAt = {};
    if (query.fromDate) where.createdAt.gte = new Date(query.fromDate);
    if (query.toDate) where.createdAt.lte = new Date(query.toDate);
  }

  const [documents, total] = await Promise.all([
    prisma.stockDocument.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: query.limit ?? 50,
      skip: query.offset ?? 0,
      include: {
        party: { select: { id: true, name: true, code: true } },
        department: { select: { id: true, name: true } },
        fromLocation: { select: { id: true, name: true, code: true } },
        toLocation: { select: { id: true, name: true, code: true } },
      },
    }),
    prisma.stockDocument.count({ where }),
  ]);

  return { documents, total };
}

export async function getStockDocument(hospitalId: string, id: string) {
  return prisma.stockDocument.findFirstOrThrow({
    where: { id, hospitalId },
    include: {
      party: true,
      department: true,
      fromLocation: true,
      toLocation: true,
      relatedDoc: true,
      childDocs: true,
    },
  });
}

// ─── STOCK BALANCES, REORDER ALERTS, NEAR EXPIRY, VALUATION ─────────────────

export async function getStockBalances(
  hospitalId: string,
  query: {
    itemId?: string;
    locationId?: string;
    batchNo?: string;
    minQty?: number;
    limit?: number;
    offset?: number;
  },
) {
  const conditions = [Prisma.sql`sb.hospital_id = ${hospitalId}::uuid`];
  if (query.itemId) conditions.push(Prisma.sql`sb.item_id = ${query.itemId}::uuid`);
  if (query.locationId) conditions.push(Prisma.sql`sb.location_id = ${query.locationId}::uuid`);
  if (query.batchNo) conditions.push(Prisma.sql`sb.batch_no = ${query.batchNo}`);
  if (query.minQty !== undefined) conditions.push(Prisma.sql`sb.qty >= ${query.minQty}`);
  else conditions.push(Prisma.sql`sb.qty > 0`);

  const whereClause = Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`;
  const limit = query.limit ?? 50;
  const offset = query.offset ?? 0;

  const rows: any[] = await prisma.$queryRaw`
    SELECT sb.hospital_id as "hospitalId", sb.item_id as "itemId", sb.location_id as "locationId",
           sb.batch_no as "batchNo", sb.expiry_date as "expiryDate", sb.qty,
           i.code as "itemCode", i.name as "itemName", i.category as "itemCategory", i.unit as "itemUnit",
           l.name as "locationName", l.code as "locationCode"
    FROM stock_balances sb
    JOIN items i ON i.id = sb.item_id
    JOIN locations l ON l.id = sb.location_id
    ${whereClause}
    ORDER BY i.name ASC, sb.batch_no ASC
    LIMIT ${limit} OFFSET ${offset}
  `;

  const countRes: any[] = await prisma.$queryRaw`
    SELECT COUNT(*)::int as count
    FROM stock_balances sb
    ${whereClause}
  `;

  return {
    balances: rows.map((r) => ({
      ...r,
      qty: Number(r.qty),
    })),
    total: countRes[0]?.count ?? 0,
  };
}

export async function exportStockBalances(hospitalId: string): Promise<Buffer> {
  const rows: any[] = await prisma.$queryRaw`
    SELECT sb.item_id as "itemId", sb.location_id as "locationId",
           sb.batch_no as "batchNo", sb.expiry_date as "expiryDate", sb.qty,
           i.code as "itemCode", i.name as "itemName", i.category as "itemCategory", i.unit as "itemUnit",
           l.name as "locationName", l.code as "locationCode"
    FROM stock_balances sb
    JOIN items i ON i.id = sb.item_id
    JOIN locations l ON l.id = sb.location_id
    WHERE sb.hospital_id = ${hospitalId}::uuid AND sb.qty > 0
    ORDER BY i.name ASC, l.name ASC
  `;

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Stock Balances');

  sheet.columns = [
    { header: 'Item Code', key: 'itemCode', width: 16 },
    { header: 'Item Name', key: 'itemName', width: 30 },
    { header: 'Category', key: 'itemCategory', width: 20 },
    { header: 'Store Location', key: 'locationName', width: 25 },
    { header: 'Batch No', key: 'batchNo', width: 16 },
    { header: 'Expiry Date', key: 'expiryDate', width: 14 },
    { header: 'Quantity', key: 'qty', width: 14 },
    { header: 'Unit', key: 'itemUnit', width: 12 },
  ];

  rows.forEach((r) => {
    sheet.addRow({
      itemCode: r.itemCode,
      itemName: r.itemName,
      itemCategory: r.itemCategory,
      locationName: r.locationName,
      batchNo: r.batchNo ?? 'N/A',
      expiryDate: r.expiryDate ? new Date(r.expiryDate).toISOString().slice(0, 10) : 'N/A',
      qty: Number(r.qty),
      itemUnit: r.itemUnit,
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export async function getReorderAlerts(hospitalId: string) {
  const items = await prisma.item.findMany({
    where: {
      hospitalId,
      status: 'active',
      reorderLevel: { gt: 0 },
    },
    orderBy: { name: 'asc' },
  });

  if (items.length === 0) return [];

  const stockAgg = await prisma.stockMovement.groupBy({
    by: ['itemId'],
    where: { hospitalId, itemId: { in: items.map((i) => i.id) } },
    _sum: { qty: true },
  });

  const stockMap = new Map(stockAgg.map((s) => [s.itemId, Number(s._sum.qty ?? 0)]));

  return items
    .map((item) => {
      const currentStock = stockMap.get(item.id) ?? 0;
      const reorderLevel = Number(item.reorderLevel);
      return {
        id: item.id,
        code: item.code,
        name: item.name,
        category: item.category,
        unit: item.unit,
        currentStock,
        reorderLevel,
        minStock: Number(item.minStock),
        deficit: Math.max(0, reorderLevel - currentStock),
      };
    })
    .filter((i) => i.currentStock <= i.reorderLevel);
}

export async function getNearExpiryBatches(hospitalId: string, days = 60) {
  const now = new Date();
  const targetDate = new Date();
  targetDate.setDate(targetDate.getDate() + days);

  const rows: any[] = await prisma.$queryRaw`
    SELECT sb.item_id as "itemId", sb.location_id as "locationId",
           sb.batch_no as "batchNo", sb.expiry_date as "expiryDate", sb.qty,
           i.code as "itemCode", i.name as "itemName", i.category as "itemCategory", i.unit as "itemUnit",
           l.name as "locationName"
    FROM stock_balances sb
    JOIN items i ON i.id = sb.item_id
    JOIN locations l ON l.id = sb.location_id
    WHERE sb.hospital_id = ${hospitalId}::uuid
      AND sb.expiry_date IS NOT NULL
      AND sb.expiry_date >= ${now}::date
      AND sb.expiry_date <= ${targetDate}::date
      AND sb.qty > 0
    ORDER BY sb.expiry_date ASC
  `;

  return rows.map((r) => ({
    ...r,
    qty: Number(r.qty),
    expiryDate: r.expiryDate ? new Date(r.expiryDate).toISOString().slice(0, 10) : null,
  }));
}

export async function getInventoryValuation(hospitalId: string) {
  const rows: any[] = await prisma.$queryRaw`
    SELECT sb.item_id as "itemId", i.name as "itemName", i.code as "itemCode", i.category as "itemCategory",
           SUM(sb.qty) as "totalQty",
           COALESCE(MAX(sm.rate), 0) as "latestRate"
    FROM stock_balances sb
    JOIN items i ON i.id = sb.item_id
    LEFT JOIN stock_movements sm ON sm.hospital_id = sb.hospital_id AND sm.item_id = sb.item_id AND sm.rate IS NOT NULL
    WHERE sb.hospital_id = ${hospitalId}::uuid AND sb.qty > 0
    GROUP BY sb.item_id, i.name, i.code, i.category
    ORDER BY i.name ASC
  `;

  let grandTotalValue = 0;
  let grandTotalUnits = 0;

  const items = rows.map((r) => {
    const totalQty = Number(r.totalQty);
    const latestRate = Number(r.latestRate);
    const itemValue = Math.round(totalQty * latestRate * 100) / 100;

    grandTotalUnits += totalQty;
    grandTotalValue += itemValue;

    return {
      itemId: r.itemId,
      itemCode: r.itemCode,
      itemName: r.itemName,
      itemCategory: r.itemCategory,
      totalQty,
      latestRate,
      valuation: itemValue,
    };
  });

  return {
    totalDistinctItems: items.length,
    grandTotalUnits,
    grandTotalValue: Math.round(grandTotalValue * 100) / 100,
    items,
  };
}
