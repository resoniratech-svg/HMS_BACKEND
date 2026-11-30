import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';
import { DecimalHelper } from '../common/decimalHelper';
import {
  GstRegisterQueryInput,
  TdsRegisterQueryInput,
  DayBookQueryInput,
  TaxExportInput,
} from './taxLedgers.schemas';

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '""';
  const str = String(v).replace(/"/g, '""');
  return `"${str}"`;
}

export class TaxLedgersService {
  /**
   * GST Register - Outward and Inward Supplies with ITC calculation
   */
  static async getGstRegister(hospitalId: string, query: GstRegisterQueryInput) {
    const fromDate = query.fromDate ? new Date(query.fromDate) : null;
    const toDate = query.toDate ? new Date(query.toDate) : null;

    // 1. Fetch Outward supplies from gst_view
    let outwardRecords: any[] = [];
    if (query.supplyDirection === 'outward' || query.supplyDirection === 'all') {
      outwardRecords = await prisma.$queryRaw<any[]>`
        SELECT
          hospital_id,
          supply_direction,
          doc_id,
          doc_no,
          doc_date,
          supply_type,
          taxable_amount,
          cgst_amount,
          sgst_amount,
          igst_amount,
          total_gst,
          total_amount
        FROM gst_view
        WHERE hospital_id = ${hospitalId}::uuid
          ${fromDate ? Prisma.sql`AND doc_date >= ${fromDate}::date` : Prisma.empty}
          ${toDate ? Prisma.sql`AND doc_date <= ${toDate}::date` : Prisma.empty}
        ORDER BY doc_date DESC
      `;
    }

    // 2. Fetch Inward supplies (Input Tax Credit) from stock_documents (GRNs)
    let inwardRecords: any[] = [];
    if (query.supplyDirection === 'inward' || query.supplyDirection === 'all') {
      const grns = await prisma.stockDocument.findMany({
        where: {
          hospitalId,
          docType: 'grn',
          status: { not: 'cancelled' },
          ...(fromDate || toDate
            ? {
                createdAt: {
                  ...(fromDate ? { gte: fromDate } : {}),
                  ...(toDate ? { lte: toDate } : {}),
                },
              }
            : {}),
        },
        include: { party: true },
        orderBy: { createdAt: 'desc' },
      });

      inwardRecords = grns.map((g) => {
        const totals = (g.totals as any) || {};
        const gross = Number(totals.gross || totals.subtotal || totals.taxable || 0);
        const gst = Number(totals.gst || totals.tax || 0);
        const halfGst = gst / 2;
        const net = Number(totals.net || gross + gst);

        return {
          hospital_id: g.hospitalId,
          supply_direction: 'inward',
          doc_id: g.id,
          doc_no: g.docNo,
          doc_date: g.createdAt.toISOString().slice(0, 10),
          supply_type: 'purchase_grn',
          supplier_name: g.party?.name || 'Vendor',
          taxable_amount: gross,
          cgst_amount: halfGst,
          sgst_amount: halfGst,
          igst_amount: 0,
          total_gst: gst,
          total_amount: net,
        };
      });
    }

    // Compute Outward Summaries
    let outwardTaxable = 0;
    let outwardCgst = 0;
    let outwardSgst = 0;
    let outwardIgst = 0;
    let outwardTotalGst = 0;
    let outwardTotalAmount = 0;

    for (const r of outwardRecords) {
      outwardTaxable += Number(r.taxable_amount || 0);
      outwardCgst += Number(r.cgst_amount || 0);
      outwardSgst += Number(r.sgst_amount || 0);
      outwardIgst += Number(r.igst_amount || 0);
      outwardTotalGst += Number(r.total_gst || 0);
      outwardTotalAmount += Number(r.total_amount || 0);
    }

    // Compute Inward Summaries
    let inwardTaxable = 0;
    let inwardCgst = 0;
    let inwardSgst = 0;
    let inwardIgst = 0;
    let inwardTotalGst = 0;
    let inwardTotalAmount = 0;

    for (const r of inwardRecords) {
      inwardTaxable += Number(r.taxable_amount || 0);
      inwardCgst += Number(r.cgst_amount || 0);
      inwardSgst += Number(r.sgst_amount || 0);
      inwardIgst += Number(r.igst_amount || 0);
      inwardTotalGst += Number(r.total_gst || 0);
      inwardTotalAmount += Number(r.total_amount || 0);
    }

    const netGstPayable = outwardTotalGst - inwardTotalGst;

    const allRecords = [...outwardRecords, ...inwardRecords];
    const page = query.page || 1;
    const limit = query.limit || 50;
    const paginatedRecords = allRecords.slice((page - 1) * limit, page * limit);

    return {
      summary: {
        outward: {
          taxableAmount: DecimalHelper.toDecimal(outwardTaxable).toFixed(2),
          cgstAmount: DecimalHelper.toDecimal(outwardCgst).toFixed(2),
          sgstAmount: DecimalHelper.toDecimal(outwardSgst).toFixed(2),
          igstAmount: DecimalHelper.toDecimal(outwardIgst).toFixed(2),
          totalGst: DecimalHelper.toDecimal(outwardTotalGst).toFixed(2),
          totalAmount: DecimalHelper.toDecimal(outwardTotalAmount).toFixed(2),
          count: outwardRecords.length,
        },
        inwardItc: {
          taxableAmount: DecimalHelper.toDecimal(inwardTaxable).toFixed(2),
          cgstAmount: DecimalHelper.toDecimal(inwardCgst).toFixed(2),
          sgstAmount: DecimalHelper.toDecimal(inwardSgst).toFixed(2),
          igstAmount: DecimalHelper.toDecimal(inwardIgst).toFixed(2),
          totalGst: DecimalHelper.toDecimal(inwardTotalGst).toFixed(2),
          totalAmount: DecimalHelper.toDecimal(inwardTotalAmount).toFixed(2),
          count: inwardRecords.length,
        },
        netGstPayable: DecimalHelper.toDecimal(netGstPayable).toFixed(2),
      },
      records: paginatedRecords,
      pagination: {
        total: allRecords.length,
        page,
        limit,
        totalPages: Math.ceil(allRecords.length / limit),
      },
    };
  }

  /**
   * TDS Register - Deducted vs Suffered with Section Summaries
   */
  static async getTdsRegister(hospitalId: string, query: TdsRegisterQueryInput) {
    const fromDate = query.fromDate ? new Date(query.fromDate) : null;
    const toDate = query.toDate ? new Date(query.toDate) : null;

    let directionFilter = Prisma.empty;
    if (query.tdsDirection && query.tdsDirection !== 'all') {
      directionFilter = Prisma.sql`AND tds_direction = ${query.tdsDirection}`;
    }

    let sectionFilter = Prisma.empty;
    if (query.section && query.section !== 'all') {
      sectionFilter = Prisma.sql`AND tds_section = ${query.section}`;
    }

    const records = await prisma.$queryRaw<any[]>`
      SELECT
        hospital_id,
        tds_direction,
        record_id,
        reference_no,
        record_date,
        party_kind,
        party_name,
        pan,
        tds_section,
        base_amount,
        tds_amount,
        net_paid
      FROM tds_view
      WHERE hospital_id = ${hospitalId}::uuid
        ${directionFilter}
        ${sectionFilter}
        ${fromDate ? Prisma.sql`AND record_date >= ${fromDate}::date` : Prisma.empty}
        ${toDate ? Prisma.sql`AND record_date <= ${toDate}::date` : Prisma.empty}
      ORDER BY record_date DESC
    `;

    // Grouping by section
    const sectionMap: Record<string, { section: string; direction: string; baseAmount: number; tdsAmount: number; count: number }> = {};
    let totalDeducted = 0;
    let totalSuffered = 0;

    for (const r of records) {
      const secKey = `${r.tds_direction}_${r.tds_section || 'UNKNOWN'}`;
      if (!sectionMap[secKey]) {
        sectionMap[secKey] = {
          section: r.tds_section || 'UNKNOWN',
          direction: r.tds_direction,
          baseAmount: 0,
          tdsAmount: 0,
          count: 0,
        };
      }

      const base = Number(r.base_amount || 0);
      const tds = Number(r.tds_amount || 0);

      sectionMap[secKey].baseAmount += base;
      sectionMap[secKey].tdsAmount += tds;
      sectionMap[secKey].count++;

      if (r.tds_direction === 'deducted') {
        totalDeducted += tds;
      } else {
        totalSuffered += tds;
      }
    }

    const summaryBySection = Object.values(sectionMap).map((s) => ({
      ...s,
      baseAmount: DecimalHelper.toDecimal(s.baseAmount).toFixed(2),
      tdsAmount: DecimalHelper.toDecimal(s.tdsAmount).toFixed(2),
    }));

    const page = query.page || 1;
    const limit = query.limit || 50;
    const paginatedRecords = records.slice((page - 1) * limit, page * limit);

    return {
      summary: {
        totalTdsDeducted: DecimalHelper.toDecimal(totalDeducted).toFixed(2),
        totalTdsSuffered: DecimalHelper.toDecimal(totalSuffered).toFixed(2),
        netTdsPayable: DecimalHelper.toDecimal(totalDeducted - totalSuffered).toFixed(2),
        summaryBySection,
      },
      records: paginatedRecords,
      pagination: {
        total: records.length,
        page,
        limit,
        totalPages: Math.ceil(records.length / limit),
      },
    };
  }

  /**
   * Day Book - Unified Cash and Bank movements
   */
  static async getDayBook(hospitalId: string, query: DayBookQueryInput) {
    let fromDate: Date | null = null;
    let toDate: Date | null = null;

    if (query.date) {
      fromDate = new Date(query.date);
      toDate = new Date(query.date);
    } else {
      if (query.fromDate) fromDate = new Date(query.fromDate);
      if (query.toDate) toDate = new Date(query.toDate);
    }

    let categoryFilter = Prisma.empty;
    if (query.category) {
      categoryFilter = Prisma.sql`AND category = ${query.category}`;
    }

    const records = await prisma.$queryRaw<any[]>`
      SELECT
        hospital_id,
        txn_type,
        txn_id,
        reference_no,
        txn_date,
        amount,
        debit,
        credit,
        category,
        description,
        created_at
      FROM day_book_view
      WHERE hospital_id = ${hospitalId}::uuid
        ${categoryFilter}
        ${fromDate ? Prisma.sql`AND txn_date >= ${fromDate}::date` : Prisma.empty}
        ${toDate ? Prisma.sql`AND txn_date <= ${toDate}::date` : Prisma.empty}
      ORDER BY txn_date DESC, created_at DESC
    `;

    let totalDebit = 0;
    let totalCredit = 0;

    for (const r of records) {
      totalDebit += Number(r.debit || 0);
      totalCredit += Number(r.credit || 0);
    }

    const netMovement = totalCredit - totalDebit;

    const page = query.page || 1;
    const limit = query.limit || 50;
    const paginatedRecords = records.slice((page - 1) * limit, page * limit);

    return {
      summary: {
        totalDebit: DecimalHelper.toDecimal(totalDebit).toFixed(2),
        totalCredit: DecimalHelper.toDecimal(totalCredit).toFixed(2),
        netMovement: DecimalHelper.toDecimal(netMovement).toFixed(2),
        count: records.length,
      },
      records: paginatedRecords,
      pagination: {
        total: records.length,
        page,
        limit,
        totalPages: Math.ceil(records.length / limit),
      },
    };
  }

  /**
   * Tally XML & CSV Accounting Export
   */
  static async exportAccounting(hospitalId: string, input: TaxExportInput) {
    if (input.type === 'day_book') {
      const data = await this.getDayBook(hospitalId, {
        fromDate: input.fromDate,
        toDate: input.toDate,
        page: 1,
        limit: 1000,
      });

      if (input.format === 'csv') {
        const headers = ['Date', 'Type', 'Reference No', 'Category', 'Description', 'Debit', 'Credit'];
        const rows = data.records.map((r: any) => [
          csvCell(r.txn_date ? new Date(r.txn_date).toISOString().slice(0, 10) : ''),
          csvCell(r.txn_type),
          csvCell(r.reference_no),
          csvCell(r.category),
          csvCell(r.description || ''),
          csvCell(r.debit),
          csvCell(r.credit),
        ]);
        const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
        return { format: 'csv', contentType: 'text/csv', content: csvContent };
      }

      // Tally XML format
      const vouchersXml = data.records
        .map((r: any) => {
          const vchDate = (r.txn_date ? new Date(r.txn_date) : new Date()).toISOString().slice(0, 10).replace(/-/g, '');
          const isDebit = Number(r.debit) > 0;
          const vchType = isDebit ? 'Payment' : 'Receipt';
          const amt = isDebit ? r.debit : r.credit;

          return `
      <VOUCHER VCHTYPE="${vchType}" ACTION="Create">
        <DATE>${vchDate}</DATE>
        <VOUCHERNUMBER>${r.reference_no || 'VCH-AUTO'}</VOUCHERNUMBER>
        <NARRATION>${r.description || r.category || 'Hospital transaction'}</NARRATION>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>${r.category || 'General Ledger'}</LEDGERNAME>
          <ISDEEMEDPOSITIVE>${isDebit ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
          <AMOUNT>${isDebit ? `-${amt}` : amt}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
      </VOUCHER>`;
        })
        .join('');

      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>Vouchers</REPORTNAME>
      </REQUESTDESC>
      <REQUESTDATA>
        <TALLYMESSAGE xmlns:UDF="TallyUDF">${vouchersXml}
        </TALLYMESSAGE>
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;

      return { format: 'tally_xml', contentType: 'application/xml', content: xml };
    }

    if (input.type === 'gst') {
      const data = await this.getGstRegister(hospitalId, {
        fromDate: input.fromDate,
        toDate: input.toDate,
        supplyDirection: 'all',
        page: 1,
        limit: 1000,
      });

      const headers = ['Direction', 'Doc No', 'Date', 'Type', 'Taxable Amount', 'CGST', 'SGST', 'IGST', 'Total GST', 'Total Amount'];
      const rows = data.records.map((r: any) => [
        csvCell(r.supply_direction),
        csvCell(r.doc_no),
        csvCell(r.doc_date ? new Date(r.doc_date).toISOString().slice(0, 10) : ''),
        csvCell(r.supply_type),
        csvCell(r.taxable_amount),
        csvCell(r.cgst_amount),
        csvCell(r.sgst_amount),
        csvCell(r.igst_amount),
        csvCell(r.total_gst),
        csvCell(r.total_amount),
      ]);
      const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
      return { format: 'csv', contentType: 'text/csv', content: csvContent };
    }

    // TDS export
    const data = await this.getTdsRegister(hospitalId, {
      fromDate: input.fromDate,
      toDate: input.toDate,
      tdsDirection: 'all',
      page: 1,
      limit: 1000,
    });

    const headers = ['Direction', 'Voucher Ref', 'Date', 'Party Name', 'PAN', 'Section', 'Base Amount', 'TDS Amount', 'Net Paid'];
    const rows = data.records.map((r: any) => [
      csvCell(r.tds_direction),
      csvCell(r.reference_no),
      csvCell(r.record_date ? new Date(r.record_date).toISOString().slice(0, 10) : ''),
      csvCell(r.party_name || ''),
      csvCell(r.pan || ''),
      csvCell(r.tds_section),
      csvCell(r.base_amount),
      csvCell(r.tds_amount),
      csvCell(r.net_paid),
    ]);
    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    return { format: 'csv', contentType: 'text/csv', content: csvContent };
  }
}
