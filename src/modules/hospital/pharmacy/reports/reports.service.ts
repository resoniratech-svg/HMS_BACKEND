// @ts-ignore
import PDFDocument from 'pdfkit';
import { prisma } from '../../../../db/prisma';
import { ReportQueryInput } from './reports.schemas';

interface RequestActor {
  sub: string;
  hospitalId: string;
}

export class PharmacyReportsService {
  static async generateReport(actor: RequestActor, input: ReportQueryInput) {
    const start = input.startDate ? new Date(input.startDate) : new Date(Date.now() - 30 * 86400000);
    const end = input.endDate ? new Date(input.endDate + 'T23:59:59.999Z') : new Date();

    let data: Record<string, any>[] = [];

    switch (input.reportType) {
      case 'daily_sales':
        data = await this.getDailySales(actor.hospitalId, start, end, input.storeId);
        break;
      case 'item_sales':
        data = await this.getItemSales(actor.hospitalId, start, end, input.storeId);
        break;
      case 'batch_sales':
        data = await this.getBatchSales(actor.hospitalId, start, end, input.storeId);
        break;
      case 'gst_breakdown':
        data = await this.getGstBreakdown(actor.hospitalId, start, end);
        break;
      case 'expiry':
        data = await this.getExpiryReport(actor.hospitalId, input.storeId);
        break;
      case 'fast_slow_moving':
        data = await this.getFastSlowMoving(actor.hospitalId, start, end, input.storeId);
        break;
      case 'stock_valuation':
        data = await this.getStockValuation(actor.hospitalId, input.storeId);
        break;
      case 'stock_ledger':
        data = await this.getStockLedger(actor.hospitalId, start, end, input.storeId, input.itemId);
        break;
      case 'purchase_register':
        data = await this.getPurchaseRegister(actor.hospitalId, start, end, input.supplierId);
        break;
      case 'supplier_summary':
        data = await this.getSupplierSummary(actor.hospitalId, start, end);
        break;
      case 'controlled_consumption':
        data = await this.getControlledConsumption(actor.hospitalId, start, end, input.storeId);
        break;
      case 'ward_consumption':
        data = await this.getWardConsumption(actor.hospitalId, start, end);
        break;
      case 'reorder_level':
        data = await this.getReorderLevel(actor.hospitalId, input.storeId);
        break;
      case 'returns_refunds':
        data = await this.getReturnsRefunds(actor.hospitalId, start, end, input.storeId);
        break;
      case 'prescribing_audit':
        data = await this.getPrescribingAudit(actor.hospitalId, start, end);
        break;
    }

    if (input.format === 'csv') {
      return {
        format: 'csv',
        data: this.toCsv(data),
      };
    }

    if (input.format === 'pdf') {
      const pdfBuffer = await this.toPdf(input.reportType, data);
      return {
        format: 'pdf',
        data: pdfBuffer,
      };
    }

    return {
      format: 'json',
      reportType: input.reportType,
      rowCount: data.length,
      data,
    };
  }

  // 1. Daily Sales Summary
  private static async getDailySales(hospitalId: string, start: Date, end: Date, storeId?: string) {
    const bills = await prisma.bill.findMany({
      where: {
        hospitalId,
        billType: { in: ['pharmacy_rx', 'pharmacy_walkin', 'otc', 'pharmacy_staff'] },
        createdAt: { gte: start, lte: end },
        status: { notIn: ['cancelled', 'void'] },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        billNo: true,
        billType: true,
        totals: true,
        createdAt: true,
      },
    });

    return bills.map((b: any) => {
      const t = b.totals as any;
      return {
        billNo: b.billNo,
        date: b.createdAt.toISOString().slice(0, 10),
        billType: b.billType,
        taxable: t?.taxable ?? 0,
        cgst: t?.cgst ?? 0,
        sgst: t?.sgst ?? 0,
        roundOff: t?.round_off ?? 0,
        netPayable: t?.payable ?? 0,
      };
    });
  }

  // 2. Item-wise Sales
  private static async getItemSales(hospitalId: string, start: Date, end: Date, storeId?: string) {
    const movements = await prisma.stockMovement.findMany({
      where: {
        hospitalId,
        movementType: { in: ['sale_out', 'ipd_issue_out'] },
        createdAt: { gte: start, lte: end },
        ...(storeId ? { locationId: storeId } : {}),
      },
      include: {
        item: { select: { id: true, name: true, code: true } },
      },
    });

    const itemMap = new Map<string, { code: string; name: string; quantity: number; revenue: number }>();
    for (const m of movements) {
      const key = m.itemId;
      const existing = itemMap.get(key) || {
        code: m.item.code,
        name: m.item.name,
        quantity: 0,
        revenue: 0,
      };
      const qty = Math.abs(Number(m.qty));
      const rate = m.mrp ? Number(m.mrp) : 0;
      existing.quantity += qty;
      existing.revenue += qty * rate;
      itemMap.set(key, existing);
    }

    return Array.from(itemMap.values()).map((v) => ({
      code: v.code,
      item: v.name,
      totalQuantity: v.quantity,
      estimatedRevenue: Number(v.revenue.toFixed(2)),
    }));
  }

  // 3. Batch-wise Sales
  private static async getBatchSales(hospitalId: string, start: Date, end: Date, storeId?: string) {
    const movements = await prisma.stockMovement.findMany({
      where: {
        hospitalId,
        movementType: { in: ['sale_out', 'ipd_issue_out'] },
        createdAt: { gte: start, lte: end },
        ...(storeId ? { locationId: storeId } : {}),
      },
      include: {
        item: { select: { name: true } },
      },
    });

    const batchMap = new Map<string, { item: string; batchNo: string; expiryDate: string; quantity: number; mrp: number }>();
    for (const m of movements) {
      const key = `${m.itemId}_${m.batchNo || 'none'}`;
      const existing = batchMap.get(key) || {
        item: m.item.name,
        batchNo: m.batchNo || '',
        expiryDate: m.expiryDate?.toISOString().slice(0, 10) || '',
        quantity: 0,
        mrp: m.mrp ? Number(m.mrp) : 0,
      };
      existing.quantity += Math.abs(Number(m.qty));
      batchMap.set(key, existing);
    }

    return Array.from(batchMap.values());
  }

  // 4. GST Breakdown
  private static async getGstBreakdown(hospitalId: string, start: Date, end: Date) {
    const bills = await prisma.bill.findMany({
      where: {
        hospitalId,
        billType: { in: ['pharmacy_rx', 'pharmacy_walkin', 'otc', 'pharmacy_staff'] },
        createdAt: { gte: start, lte: end },
        status: { notIn: ['cancelled', 'void'] },
      },
      select: {
        billNo: true,
        createdAt: true,
        totals: true,
      },
    });

    return bills.map((b: any) => {
      const t = (b.totals as any) || {};
      return {
        billNo: b.billNo,
        date: b.createdAt.toISOString().slice(0, 10),
        taxable: t.taxable || 0,
        cgst: t.cgst || 0,
        sgst: t.sgst || 0,
        totalGst: (t.cgst || 0) + (t.sgst || 0),
        roundOff: t.round_off || 0,
        grandTotal: t.payable || 0,
      };
    });
  }

  // 5. Expiry Report
  private static async getExpiryReport(hospitalId: string, storeId?: string) {
    const now = new Date();
    const rows: any = storeId
      ? await prisma.$queryRaw`
          SELECT 
            i.name as item_name,
            sb.batch_no,
            sb.expiry_date,
            sb.available_qty as current_stock,
            l.name as store_name,
            CASE 
              WHEN sb.expiry_date < ${now} THEN 'EXPIRED'
              WHEN sb.expiry_date <= ${now} + INTERVAL '30 days' THEN 'EXPIRING_30_DAYS'
              WHEN sb.expiry_date <= ${now} + INTERVAL '60 days' THEN 'EXPIRING_60_DAYS'
              ELSE 'EXPIRING_90_DAYS'
            END as expiry_category
          FROM stock_balances_view sb
          JOIN items i ON i.id = sb.item_id
          JOIN locations l ON l.id = sb.store_id
          WHERE sb.hospital_id = ${hospitalId}::uuid 
            AND sb.store_id = ${storeId}::uuid
            AND sb.available_qty > 0
            AND sb.expiry_date <= ${now} + INTERVAL '90 days'
          ORDER BY sb.expiry_date ASC
        `
      : await prisma.$queryRaw`
          SELECT 
            i.name as item_name,
            sb.batch_no,
            sb.expiry_date,
            sb.available_qty as current_stock,
            l.name as store_name,
            CASE 
              WHEN sb.expiry_date < ${now} THEN 'EXPIRED'
              WHEN sb.expiry_date <= ${now} + INTERVAL '30 days' THEN 'EXPIRING_30_DAYS'
              WHEN sb.expiry_date <= ${now} + INTERVAL '60 days' THEN 'EXPIRING_60_DAYS'
              ELSE 'EXPIRING_90_DAYS'
            END as expiry_category
          FROM stock_balances_view sb
          JOIN items i ON i.id = sb.item_id
          JOIN locations l ON l.id = sb.store_id
          WHERE sb.hospital_id = ${hospitalId}::uuid 
            AND sb.available_qty > 0
            AND sb.expiry_date <= ${now} + INTERVAL '90 days'
          ORDER BY sb.expiry_date ASC
        `;

    return rows.map((r: any) => ({
      item: r.item_name,
      batchNo: r.batch_no,
      expiryDate: new Date(r.expiry_date).toISOString().slice(0, 10),
      currentStock: Number(r.current_stock),
      store: r.store_name,
      category: r.expiry_category,
    }));
  }

  // 6. Fast & Slow Moving
  private static async getFastSlowMoving(hospitalId: string, start: Date, end: Date, storeId?: string) {
    const rows: any = storeId
      ? await prisma.$queryRaw`
          SELECT 
            i.name as item_name,
            COALESCE(SUM(ABS(sm.qty)), 0) as total_dispensed
          FROM items i
          LEFT JOIN stock_movements sm ON sm.item_id = i.id 
            AND sm.movement_type IN ('sale_out', 'ipd_issue_out')
            AND sm.created_at >= ${start} AND sm.created_at <= ${end}
            AND sm.location_id = ${storeId}::uuid
          WHERE i.hospital_id = ${hospitalId}::uuid AND i.item_type = 'drug'
          GROUP BY i.id, i.name
          ORDER BY total_dispensed DESC
        `
      : await prisma.$queryRaw`
          SELECT 
            i.name as item_name,
            COALESCE(SUM(ABS(sm.qty)), 0) as total_dispensed
          FROM items i
          LEFT JOIN stock_movements sm ON sm.item_id = i.id 
            AND sm.movement_type IN ('sale_out', 'ipd_issue_out')
            AND sm.created_at >= ${start} AND sm.created_at <= ${end}
          WHERE i.hospital_id = ${hospitalId}::uuid AND i.item_type = 'drug'
          GROUP BY i.id, i.name
          ORDER BY total_dispensed DESC
        `;

    return rows.map((r: any) => ({
      item: r.item_name,
      totalDispensed: Number(r.total_dispensed),
      movementStatus: Number(r.total_dispensed) > 50 ? 'FAST' : Number(r.total_dispensed) > 10 ? 'MEDIUM' : 'SLOW',
    }));
  }

  // 7. Stock Valuation
  private static async getStockValuation(hospitalId: string, storeId?: string) {
    const rows: any = storeId
      ? await prisma.$queryRaw`
          SELECT 
            i.name as item_name,
            sb.batch_no,
            sb.available_qty as current_stock,
            COALESCE(sm.purchase_rate, 0) as purchase_rate,
            COALESCE(sm.mrp, 0) as mrp
          FROM stock_balances_view sb
          JOIN items i ON i.id = sb.item_id
          LEFT JOIN LATERAL (
            SELECT purchase_rate, mrp 
            FROM stock_movements 
            WHERE item_id = sb.item_id AND batch_no = sb.batch_no AND hospital_id = ${hospitalId}::uuid
            ORDER BY created_at DESC LIMIT 1
          ) sm ON true
          WHERE sb.hospital_id = ${hospitalId}::uuid AND sb.store_id = ${storeId}::uuid AND sb.available_qty > 0
        `
      : await prisma.$queryRaw`
          SELECT 
            i.name as item_name,
            sb.batch_no,
            sb.available_qty as current_stock,
            COALESCE(sm.purchase_rate, 0) as purchase_rate,
            COALESCE(sm.mrp, 0) as mrp
          FROM stock_balances_view sb
          JOIN items i ON i.id = sb.item_id
          LEFT JOIN LATERAL (
            SELECT purchase_rate, mrp 
            FROM stock_movements 
            WHERE item_id = sb.item_id AND batch_no = sb.batch_no AND hospital_id = ${hospitalId}::uuid
            ORDER BY created_at DESC LIMIT 1
          ) sm ON true
          WHERE sb.hospital_id = ${hospitalId}::uuid AND sb.available_qty > 0
        `;

    return rows.map((r: any) => {
      const stock = Number(r.current_stock);
      const pr = Number(r.purchase_rate);
      const mrp = Number(r.mrp);
      return {
        item: r.item_name,
        batchNo: r.batch_no,
        currentStock: stock,
        purchaseRate: pr,
        mrp,
        purchaseValuation: Number((stock * pr).toFixed(2)),
        retailValuation: Number((stock * mrp).toFixed(2)),
      };
    });
  }

  // 8. Stock Ledger
  private static async getStockLedger(hospitalId: string, start: Date, end: Date, storeId?: string, itemId?: string) {
    const movements = await prisma.stockMovement.findMany({
      where: {
        hospitalId,
        createdAt: { gte: start, lte: end },
        ...(storeId ? { locationId: storeId } : {}),
        ...(itemId ? { itemId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        item: { select: { name: true } },
        location: { select: { name: true } },
      },
    });

    return movements.map((m: any) => ({
      date: m.createdAt.toISOString(),
      store: m.location.name,
      item: m.item.name,
      batchNo: m.batchNo || '',
      type: m.movementType,
      quantity: Number(m.qty),
      mrp: m.mrp ? Number(m.mrp) : 0,
      reason: m.reason || '',
    }));
  }

  // 9. Purchase Register
  private static async getPurchaseRegister(hospitalId: string, start: Date, end: Date, supplierId?: string) {
    const grns = await prisma.stockDocument.findMany({
      where: {
        hospitalId,
        docType: 'grn',
        status: 'posted',
        createdAt: { gte: start, lte: end },
        ...(supplierId ? { partyId: supplierId } : {}),
      },
      include: {
        party: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return grns.map((g: any) => {
      const inv = (g.supplierInvoice as any) || {};
      const tot = (g.totals as any) || {};
      return {
        grnNo: g.docNo,
        date: g.createdAt.toISOString().slice(0, 10),
        supplier: g.party?.name || 'Unknown',
        invoiceNo: inv.invoice_no || inv.invoiceNo || '',
        invoiceDate: inv.invoice_date || inv.invoiceDate || '',
        taxableAmount: tot.taxable_amount || tot.taxable || 0,
        totalGst: tot.total_gst || tot.tax || 0,
        invoiceAmount: tot.invoice_amount || tot.gross || 0,
      };
    });
  }

  // 10. Supplier Summary
  private static async getSupplierSummary(hospitalId: string, start: Date, end: Date) {
    const grns = await prisma.stockDocument.findMany({
      where: {
        hospitalId,
        docType: 'grn',
        status: 'posted',
        createdAt: { gte: start, lte: end },
      },
      include: {
        party: { select: { name: true } },
      },
    });

    const supplierMap = new Map<string, { supplier: string; grnCount: number; totalPurchases: number }>();
    for (const g of grns) {
      const key = g.partyId || 'unknown';
      const existing = supplierMap.get(key) || {
        supplier: g.party?.name || 'Unknown',
        grnCount: 0,
        totalPurchases: 0,
      };
      existing.grnCount += 1;
      const tot = (g.totals as any) || {};
      existing.totalPurchases += Number(tot.invoice_amount || tot.gross || 0);
      supplierMap.set(key, existing);
    }

    return Array.from(supplierMap.values());
  }

  // 11. Controlled Drug Consumption
  private static async getControlledConsumption(hospitalId: string, start: Date, end: Date, storeId?: string) {
    const registers = await prisma.controlledDrugRegister.findMany({
      where: {
        hospitalId,
        shiftDate: { gte: start, lte: end },
        registerScope: 'pharmacy',
        ...(storeId ? { wardId: storeId } : {}),
      },
      include: {
        item: { select: { name: true } },
      },
      orderBy: { shiftDate: 'desc' },
    });

    return registers.map((r: any) => ({
      date: r.shiftDate.toISOString().slice(0, 10),
      item: r.item.name,
      opening: Number(r.openingBalance),
      received: Number(r.received),
      dispensed: Number(r.given),
      wasted: Number(r.wasted),
      closing: Number(r.closingBalance ?? 0),
      difference: Number(r.discrepancy ?? 0),
      verified: r.status === 'verified',
    }));
  }

  // 12. Ward Medication Consumption
  private static async getWardConsumption(hospitalId: string, start: Date, end: Date) {
    const charges = await prisma.charge.findMany({
      where: {
        hospitalId,
        sourceType: 'pharmacy',
        postedAt: { gte: start, lte: end },
      },
      include: {
        encounter: {
          select: {
            currentBed: { select: { name: true, parent: { select: { name: true } } } },
          },
        },
      },
    });

    const wardMap = new Map<string, { ward: string; itemCount: number; totalAmount: number }>();
    for (const c of charges) {
      const wardName = c.encounter?.currentBed?.parent?.name || 'General Ward';
      const existing = wardMap.get(wardName) || {
        ward: wardName,
        itemCount: 0,
        totalAmount: 0,
      };
      existing.itemCount += Number(c.qty);
      existing.totalAmount += Number(c.net);
      wardMap.set(wardName, existing);
    }

    return Array.from(wardMap.values()).map((w) => ({
      ...w,
      totalAmount: Number(w.totalAmount.toFixed(2)),
    }));
  }

  // 13. Reorder Level Items
  private static async getReorderLevel(hospitalId: string, storeId?: string) {
    const rows: any = storeId
      ? await prisma.$queryRaw`
          SELECT 
            i.name as item_name,
            i.code as item_code,
            COALESCE((i.attributes->>'reorder_level')::int, 0) as reorder_level,
            COALESCE(sb.available_qty, 0) as current_stock
          FROM items i
          LEFT JOIN stock_balances_view sb ON sb.item_id = i.id AND sb.store_id = ${storeId}::uuid
          WHERE i.hospital_id = ${hospitalId}::uuid 
            AND i.item_type = 'drug'
            AND i.status = 'active'
            AND COALESCE(sb.available_qty, 0) <= COALESCE((i.attributes->>'reorder_level')::int, 0)
        `
      : await prisma.$queryRaw`
          SELECT 
            i.name as item_name,
            i.code as item_code,
            COALESCE((i.attributes->>'reorder_level')::int, 0) as reorder_level,
            COALESCE(sb.total_stock, 0) as current_stock
          FROM items i
          LEFT JOIN (
            SELECT item_id, SUM(available_qty) as total_stock 
            FROM stock_balances_view 
            WHERE hospital_id = ${hospitalId}::uuid
            GROUP BY item_id
          ) sb ON sb.item_id = i.id
          WHERE i.hospital_id = ${hospitalId}::uuid 
            AND i.item_type = 'drug'
            AND i.status = 'active'
            AND COALESCE(sb.total_stock, 0) <= COALESCE((i.attributes->>'reorder_level')::int, 0)
        `;

    return rows.map((r: any) => ({
      code: r.item_code,
      item: r.item_name,
      reorderLevel: Number(r.reorder_level),
      currentStock: Number(r.current_stock),
      shortage: Math.max(0, Number(r.reorder_level) - Number(r.current_stock)),
    }));
  }

  // 14. Returns & Refunds
  private static async getReturnsRefunds(hospitalId: string, start: Date, end: Date, storeId?: string) {
    const returns = await prisma.stockMovement.findMany({
      where: {
        hospitalId,
        movementType: { in: ['return_in', 'supplier_return_out'] },
        createdAt: { gte: start, lte: end },
        ...(storeId ? { locationId: storeId } : {}),
      },
      include: {
        item: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return returns.map((r: any) => ({
      date: r.createdAt.toISOString().slice(0, 10),
      item: r.item.name,
      batchNo: r.batchNo || '',
      type: r.movementType,
      quantity: Number(r.qty),
      mrp: r.mrp ? Number(r.mrp) : 0,
      reason: r.reason || '',
    }));
  }

  // 15. Prescribing Audit
  private static async getPrescribingAudit(hospitalId: string, start: Date, end: Date) {
    const orders = await prisma.medicationOrder.findMany({
      where: {
        hospitalId,
        createdAt: { gte: start, lte: end },
      },
      include: {
        prescriber: { select: { name: true } },
      },
      take: 200,
      orderBy: { createdAt: 'desc' },
    });

    return orders.map((o: any) => ({
      date: o.createdAt.toISOString().slice(0, 10),
      doctor: o.prescriber?.name || 'Unknown',
      item: o.name,
      generic: o.composition || '',
      strength: o.strength || '',
      dosageForm: o.formPrefix || '',
      status: o.pharmacyStatus,
    }));
  }

  // Format Helpers
  private static toCsv(rows: Record<string, any>[]): string {
    if (!rows.length) return '';
    const headers = Object.keys(rows[0]);
    const lines = [headers.join(',')];
    for (const r of rows) {
      const line = headers
        .map((h) => {
          const val = r[h] === null || r[h] === undefined ? '' : String(r[h]);
          return `"${val.replace(/"/g, '""')}"`;
        })
        .join(',');
      lines.push(line);
    }
    return lines.join('\n');
  }

  private static async toPdf(reportType: string, rows: Record<string, any>[]): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new (PDFDocument as any)({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err: any) => reject(err));

      doc.fontSize(16).text(`Pharmacy Report: ${reportType.toUpperCase()}`, { align: 'center' });
      doc.moveDown(0.5);
      doc.fontSize(10).text(`Generated: ${new Date().toISOString()} | Total Rows: ${rows.length}`, { align: 'center' });
      doc.moveDown(1);

      if (rows.length === 0) {
        doc.fontSize(12).text('No data available for this report criteria.', { align: 'center' });
        doc.end();
        return;
      }

      const headers = Object.keys(rows[0]).slice(0, 6);
      doc.fontSize(9).font('Helvetica-Bold');
      doc.text(headers.join('   |   '));
      doc.moveDown(0.3);
      doc.moveTo(40, doc.y).lineTo(550, doc.y).stroke();
      doc.moveDown(0.5);

      doc.font('Helvetica').fontSize(8);
      for (const r of rows.slice(0, 50)) {
        const line = headers.map((h) => String(r[h] ?? '')).join('   |   ');
        doc.text(line, { width: 510 });
        doc.moveDown(0.2);
        if (doc.y > 750) {
          doc.addPage();
        }
      }

      doc.end();
    });
  }
}
