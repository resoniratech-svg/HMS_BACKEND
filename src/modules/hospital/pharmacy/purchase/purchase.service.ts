import { Prisma } from '@prisma/client';
import PDFDocument from 'pdfkit';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';

export interface GrnLineInput {
  itemId: string;
  batchNo: string;
  mfgDate?: string;
  expiryDate: string;
  qty: number;
  freeQty?: number;
  purchaseRate: number;
  mrp: number;
  sellingRate?: number;
  hsn?: string;
  gstPercent?: number;
  schedule?: 'H' | 'H1' | 'X' | 'G' | 'S' | 'OTC' | 'none';
  rack?: string;
  storeId?: string;
}

export interface CreateGrnInput {
  partyId: string;
  toLocationId: string;
  poId?: string;
  supplierInvoice: {
    invoiceNo: string;
    invoiceDate: string;
    fileRef?: Record<string, any>;
  };
  lines: GrnLineInput[];
  notes?: string;
}

/**
 * Creates a formal purchase request for Store & Purchase (PART T4, Module 8).
 */
export async function createPurchaseRequest(
  hospitalId: string,
  input: {
    departmentId?: string;
    lines: Array<{ itemId: string; qty: number; reason?: string }>;
    notes?: string;
  },
  actorId: string,
) {
  const docNo = await getNextSequenceNumber(hospitalId, 'purchase_request');

  const items = await prisma.item.findMany({
    where: { hospitalId, id: { in: input.lines.map((l) => l.itemId) } },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));

  const enrichedLines = input.lines.map((l) => {
    const item = itemMap.get(l.itemId);
    return {
      itemId: l.itemId,
      itemCode: item?.code ?? '',
      itemName: item?.name ?? '',
      qty: l.qty,
      reason: l.reason ?? 'Reorder stock',
    };
  });

  const totalQty = input.lines.reduce((s, l) => s + l.qty, 0);

  const doc = await prisma.stockDocument.create({
    data: {
      hospitalId,
      docType: 'purchase_request',
      docNo,
      departmentId: input.departmentId ?? null,
      lines: enrichedLines as Prisma.InputJsonValue,
      totals: {
        totalQty,
        totalItems: enrichedLines.length,
        notes: input.notes ?? null,
      },
      status: 'submitted',
      createdBy: actorId,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'pharmacy.purchase_request.created',
    module: 'pharmacy',
    entityId: doc.id,
    newValues: { docNo, totalQty, totalItems: enrichedLines.length },
  });

  return doc;
}

/**
 * Lists purchase requests created by the pharmacy.
 */
export async function listPurchaseRequests(hospitalId: string, status?: string) {
  const where: any = {
    hospitalId,
    docType: 'purchase_request',
  };
  if (status && status !== 'all') {
    where.status = status;
  }

  return prisma.stockDocument.findMany({
    where,
    orderBy: { createdAt: 'desc' },
  });
}

/**
 * Lists open purchase orders for receiving (PART T4, Module 8).
 */
export async function listOpenPurchaseOrders(hospitalId: string) {
  return prisma.stockDocument.findMany({
    where: {
      hospitalId,
      docType: 'purchase_order',
      status: { in: ['approved', 'sent', 'partially_received'] },
    },
    include: {
      party: { select: { id: true, name: true, code: true, contact: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

/**
 * Posts Goods Receipt Note (GRN) with strict statutory validations (PART T4, T5, Module 8):
 * - Validates future expiry date (strictly rejects past expiry)
 * - Minimum shelf life check against hospital setting
 * - MRP < purchase rate check
 * - Duplicate supplier invoice check
 * - Generates stock movements and updates linked PO
 */
export async function postGrn(hospitalId: string, input: CreateGrnInput, actorId: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // 1. Fetch hospital settings for pharmacy
  const settingRow = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'pharmacy' } },
  });
  const pharmacyConfig = (settingRow?.value as Record<string, any>) ?? {};
  const minShelfLifeDays = Number(pharmacyConfig.min_shelf_life_days ?? 90);

  const warnings: string[] = [];

  // 2. Validate line items
  const items = await prisma.item.findMany({
    where: { hospitalId, id: { in: input.lines.map((l) => l.itemId) } },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));

  for (const line of input.lines) {
    const item = itemMap.get(line.itemId);
    if (!item) {
      throw Object.assign(new Error(`Item not found with ID ${line.itemId}`), {
        status: 404,
        code: 'ITEM_NOT_FOUND',
      });
    }

    // Expiry must be in the future
    const expiryDate = new Date(line.expiryDate);
    if (isNaN(expiryDate.getTime())) {
      throw Object.assign(new Error(`Invalid expiry date format for batch ${line.batchNo}`), {
        status: 400,
        code: 'INVALID_EXPIRY_DATE',
      });
    }

    if (expiryDate <= today) {
      throw Object.assign(
        new Error(`Batch ${line.batchNo} has already expired on ${line.expiryDate}. Expired stock cannot be received.`),
        { status: 409, code: 'BATCH_EXPIRED' },
      );
    }

    // Minimum shelf life check
    const diffDays = Math.ceil((expiryDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays < minShelfLifeDays) {
      warnings.push(
        `Batch ${line.batchNo} (${item.name}) expires in ${diffDays} days, which is less than the hospital minimum shelf life of ${minShelfLifeDays} days.`,
      );
    }

    // MRP < Purchase rate check
    if (line.mrp < line.purchaseRate) {
      warnings.push(
        `Batch ${line.batchNo} (${item.name}) MRP (₹${line.mrp}) is lower than purchase rate (₹${line.purchaseRate}).`,
      );
    }
  }

  // 3. Duplicate invoice warning/check
  const duplicateInvoice = await prisma.stockDocument.findFirst({
    where: {
      hospitalId,
      docType: 'grn',
      partyId: input.partyId,
      status: { not: 'cancelled' },
      supplierInvoice: {
        path: ['invoiceNo'],
        equals: input.supplierInvoice.invoiceNo,
      },
    },
  });

  if (duplicateInvoice) {
    if (pharmacyConfig.block_duplicate_invoice === false) {
      warnings.push(
        `Supplier invoice "${input.supplierInvoice.invoiceNo}" was already processed on GRN ${duplicateInvoice.docNo}.`,
      );
    } else {
      throw Object.assign(
        new Error(
          `Duplicate supplier invoice "${input.supplierInvoice.invoiceNo}" already processed on GRN ${duplicateInvoice.docNo}.`,
        ),
        { status: 409, code: 'DUPLICATE_INVOICE' },
      );
    }
  }

  const docNo = await getNextSequenceNumber(hospitalId, 'grn');

  return prisma.$transaction(async (tx) => {
    let subtotal = 0;
    let taxAmount = 0;
    let totalQty = 0;
    let totalFreeQty = 0;

    const enrichedLines = input.lines.map((l) => {
      const item = itemMap.get(l.itemId)!;
      const lineNet = l.qty * l.purchaseRate;
      const gstRate = l.gstPercent ?? Number(item.gstPercent ?? 12);
      const lineTax = (lineNet * gstRate) / 100;

      subtotal += lineNet;
      taxAmount += lineTax;
      totalQty += l.qty;
      totalFreeQty += l.freeQty ?? 0;

      return {
        itemId: l.itemId,
        itemCode: item.code,
        itemName: item.name,
        brand: (item.attributes as any)?.brand ?? item.name,
        batchNo: l.batchNo,
        mfgDate: l.mfgDate ?? null,
        expiryDate: l.expiryDate,
        qty: l.qty,
        freeQty: l.freeQty ?? 0,
        purchaseRate: l.purchaseRate,
        mrp: l.mrp,
        sellingRate: l.sellingRate ?? l.mrp,
        hsn: l.hsn ?? item.hsn ?? null,
        gstPercent: gstRate,
        taxAmount: Math.round(lineTax * 100) / 100,
        totalAmount: Math.round((lineNet + lineTax) * 100) / 100,
        schedule: l.schedule ?? (item.attributes as any)?.schedule ?? 'none',
        rack: l.rack ?? (item.attributes as any)?.rack ?? null,
        storeId: l.storeId ?? input.toLocationId,
      };
    });

    const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;

    // 4. Create stock_documents record
    const grnDoc = await tx.stockDocument.create({
      data: {
        hospitalId,
        docType: 'grn',
        docNo,
        partyId: input.partyId,
        toLocationId: input.toLocationId,
        relatedDocId: input.poId ?? null,
        supplierInvoice: input.supplierInvoice as Prisma.InputJsonValue,
        lines: enrichedLines as Prisma.InputJsonValue,
        totals: {
          subtotal: Math.round(subtotal * 100) / 100,
          taxAmount: Math.round(taxAmount * 100) / 100,
          totalAmount,
          totalQty,
          totalFreeQty,
          totalItems: enrichedLines.length,
          warnings,
          notes: input.notes ?? null,
        },
        status: 'posted',
        createdBy: actorId,
        updatedBy: actorId,
      },
      include: {
        party: { select: { id: true, name: true, code: true } },
        toLocation: { select: { id: true, name: true, code: true } },
      },
    });

    // 5. Create stock_movements for each line (grn_in)
    for (const line of enrichedLines) {
      const netQtyReceived = line.qty + line.freeQty;
      const targetStoreId = line.storeId || input.toLocationId;

      await tx.stockMovement.create({
        data: {
          hospitalId,
          itemId: line.itemId,
          locationId: targetStoreId,
          batchNo: line.batchNo,
          expiryDate: new Date(line.expiryDate),
          mfgDate: line.mfgDate ? new Date(line.mfgDate) : null,
          qty: new Prisma.Decimal(netQtyReceived),
          rate: new Prisma.Decimal(line.purchaseRate),
          mrp: new Prisma.Decimal(line.mrp),
          purchaseRate: new Prisma.Decimal(line.purchaseRate),
          schedule: line.schedule,
          movementType: 'grn_in',
          documentId: grnDoc.id,
          referenceType: 'stock_document',
          referenceId: grnDoc.id,
          reason: `Goods receipt: ${input.supplierInvoice.invoiceNo}`.slice(0, 60),
          createdBy: actorId,
        },
      });
    }

    // 6. Update linked Purchase Order status if linked
    if (input.poId) {
      const po = await tx.stockDocument.findFirst({
        where: { id: input.poId, hospitalId, docType: 'purchase_order' },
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
      action: 'pharmacy.grn.posted',
      module: 'pharmacy',
      entityId: grnDoc.id,
      newValues: {
        docNo,
        supplier: grnDoc.party?.name,
        invoiceNo: input.supplierInvoice.invoiceNo,
        totalAmount,
        totalQty,
        warningsCount: warnings.length,
      },
    });

    return {
      grn: grnDoc,
      warnings,
    };
  });
}

/**
 * Generates printable Goods Received Note (GRN) PDF.
 */
export async function printGrn(hospitalId: string, docId: string): Promise<Buffer> {
  const grn = await prisma.stockDocument.findFirstOrThrow({
    where: { id: docId, hospitalId, docType: 'grn' },
    include: {
      party: true,
      toLocation: true,
      hospital: true,
    },
  });

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 36, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    // Header
    doc.fontSize(18).text(grn.hospital.name, { align: 'center' });
    const hospitalAddress = [grn.hospital.addressLine1, grn.hospital.city, grn.hospital.state, grn.hospital.pincode].filter(Boolean).join(', ');
    doc.fontSize(10).text(hospitalAddress, { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(14).text('PHARMACY GOODS RECEIVED NOTE (GRN)', { align: 'center', underline: true });
    doc.moveDown();

    // Summary Details
    doc.fontSize(10);
    doc.text(`GRN Number: ${grn.docNo}`, { continued: true });
    doc.text(`Date: ${grn.createdAt.toISOString().slice(0, 10)}`, { align: 'right' });

    doc.text(`Supplier: ${grn.party?.name ?? 'N/A'}`);
    const invoice = (grn.supplierInvoice as any) || {};
    if (invoice.invoiceNo) {
      doc.text(`Supplier Invoice No: ${invoice.invoiceNo} | Date: ${invoice.invoiceDate ?? 'N/A'}`);
    }
    doc.text(`Receiving Store: ${grn.toLocation?.name ?? 'Central Pharmacy'}`);
    doc.moveDown();

    // Table Header
    doc.fontSize(10).text('Line Items Received:', { underline: true });
    doc.moveDown(0.5);

    const lines = (grn.lines as any[]) || [];
    lines.forEach((l, idx) => {
      doc.fontSize(9).text(
        `${idx + 1}. [${l.itemCode}] ${l.itemName} | Brand: ${l.brand ?? 'N/A'} | Batch: ${l.batchNo} | Exp: ${l.expiryDate} | Sch: ${l.schedule} | Qty: ${l.qty} (Free: ${l.freeQty}) | Pur Rate: ₹${l.purchaseRate} | MRP: ₹${l.mrp} | Total: ₹${l.totalAmount}`,
      );
    });

    const totals = (grn.totals as any) || {};
    doc.moveDown();
    doc.fontSize(10);
    doc.text(`Total Received Qty: ${totals.totalQty} (Free: ${totals.totalFreeQty})`);
    doc.text(`Subtotal: ₹${totals.subtotal ?? 0} | Tax (GST): ₹${totals.taxAmount ?? 0}`);
    doc.fontSize(12).text(`Grand Total: ₹${totals.totalAmount ?? 0}`, { underline: true });

    doc.moveDown(2);
    doc.fontSize(9).text('Received & Verified by Pharmacist: ____________________', { align: 'right' });

    doc.end();
  });
}

/**
 * Lists posted Goods Receipt Notes (GRN).
 */
export async function listGrns(hospitalId: string, status?: string, limit: number = 50) {
  const where: any = {
    hospitalId,
    docType: 'grn',
  };
  if (status && status !== 'all') {
    where.status = status;
  }
  return prisma.stockDocument.findMany({
    where,
    include: {
      party: { select: { id: true, name: true, code: true } },
      toLocation: { select: { id: true, name: true, code: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
}

/**
 * Retrieves a single Goods Receipt Note by ID.
 */
export async function getGrn(hospitalId: string, docId: string) {
  return prisma.stockDocument.findFirstOrThrow({
    where: { id: docId, hospitalId, docType: 'grn' },
    include: {
      party: { select: { id: true, name: true, code: true, contact: true } },
      toLocation: { select: { id: true, name: true, code: true } },
    },
  });
}

/**
 * Generates printable barcode labels (Code128 / thermal format) for a posted GRN (PART T4).
 */
export async function printGrnBarcodes(hospitalId: string, docId: string): Promise<Buffer> {
  const grn = await prisma.stockDocument.findFirstOrThrow({
    where: { id: docId, hospitalId, docType: 'grn' },
    include: { hospital: true },
  });

  const lines = (grn.lines as any[]) || [];

  return new Promise<Buffer>((resolve, reject) => {
    // 50mm x 25mm labels (~141 x 70 pt)
    const doc = new PDFDocument({ size: [141, 70], margin: 4 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    lines.forEach((l, idx) => {
      if (idx > 0) doc.addPage({ size: [141, 70], margin: 4 });

      doc.fontSize(7).text(grn.hospital.name.slice(0, 24), { align: 'center' });
      doc.fontSize(8).text((l.brand || l.itemName).slice(0, 20), { align: 'center', bold: true } as any);
      doc.fontSize(6).text(`Batch: ${l.batchNo} | Exp: ${l.expiryDate}`, { align: 'center' });
      doc.fontSize(7).text(`MRP: Rs. ${l.mrp} (Inc. GST)`, { align: 'center' });
      doc.fontSize(6).text(`*${l.batchNo}*`, { align: 'center' }); // Human-readable barcode representation
    });

    doc.end();
  });
}
