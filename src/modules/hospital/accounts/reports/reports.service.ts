import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';
import { DecimalHelper } from '../common/decimalHelper';
import {
  CollectionsReportQueryInput,
  DailyRegisterQueryInput,
  RevenueByDeptQueryInput,
  PayerSettlementReportQueryInput,
} from './reports.schemas';

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '""';
  const str = String(v).replace(/"/g, '""');
  return `"${str}"`;
}

export class ReportsService {
  /**
   * 1. Collections Summary Report
   */
  static async getCollectionsReport(hospitalId: string, query: CollectionsReportQueryInput) {
    const fromDate = query.fromDate ? new Date(query.fromDate) : null;
    const toDate = query.toDate ? new Date(query.toDate) : null;

    const records = await prisma.$queryRaw<any[]>`
      SELECT
        payment_id,
        payment_no,
        payment_type,
        amount,
        cash_amount,
        splits,
        business_date,
        bill_no,
        bill_type,
        patient_no,
        patient_name,
        created_at
      FROM collections_view
      WHERE hospital_id = ${hospitalId}::uuid
        ${fromDate ? Prisma.sql`AND business_date >= ${fromDate}::date` : Prisma.empty}
        ${toDate ? Prisma.sql`AND business_date <= ${toDate}::date` : Prisma.empty}
      ORDER BY business_date DESC, created_at DESC
    `;

    let totalAmount = 0;
    let totalCash = 0;
    const byType: Record<string, { count: number; total: number }> = {};
    const byMode: Record<string, number> = {
      cash: 0,
      card: 0,
      upi: 0,
      bank_transfer: 0,
      cheque: 0,
      other: 0,
    };

    for (const r of records) {
      const amt = Number(r.amount || 0);
      const cash = Number(r.cash_amount || 0);
      totalAmount += amt;
      totalCash += cash;

      // Group by payment_type
      const typeKey = r.payment_type || 'other';
      if (!byType[typeKey]) byType[typeKey] = { count: 0, total: 0 };
      byType[typeKey].count++;
      byType[typeKey].total += amt;

      // Group by mode
      const splits = Array.isArray(r.splits) ? r.splits : [];
      if (splits.length > 0) {
        for (const s of splits) {
          const sAmt = Number(s.amount || 0);
          const method = String(s.method || 'other').toLowerCase();
          if (byMode[method] !== undefined) byMode[method] += sAmt;
          else byMode.other += sAmt;
        }
      } else {
        if (cash > 0) {
          byMode.cash += cash;
          if (amt - cash > 0) byMode.other += (amt - cash);
        } else {
          byMode.other += amt;
        }
      }
    }

    const summary = {
      totalAmount: DecimalHelper.toDecimal(totalAmount).toFixed(2),
      totalCash: DecimalHelper.toDecimal(totalCash).toFixed(2),
      totalNonCash: DecimalHelper.toDecimal(totalAmount - totalCash).toFixed(2),
      receiptCount: records.length,
      byPaymentType: Object.entries(byType).map(([type, val]) => ({
        paymentType: type,
        count: val.count,
        total: DecimalHelper.toDecimal(val.total).toFixed(2),
      })),
      byPaymentMode: Object.entries(byMode).map(([mode, val]) => ({
        mode,
        total: DecimalHelper.toDecimal(val).toFixed(2),
      })),
    };

    if (query.format === 'csv') {
      const headers = ['Date', 'Payment No', 'Type', 'Patient MRN', 'Patient Name', 'Bill No', 'Bill Type', 'Amount'];
      const rows = records.map((r) => [
        csvCell(r.business_date ? new Date(r.business_date).toISOString().slice(0, 10) : ''),
        csvCell(r.payment_no),
        csvCell(r.payment_type),
        csvCell(r.patient_no),
        csvCell(r.patient_name),
        csvCell(r.bill_no),
        csvCell(r.bill_type),
        csvCell(r.amount),
      ]);
      const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
      return { format: 'csv', contentType: 'text/csv', content: csv };
    }

    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 50;
    const paginated = records.slice((page - 1) * limit, page * limit);

    return {
      format: 'json',
      summary,
      records: paginated,
      pagination: {
        total: records.length,
        page,
        limit,
        totalPages: Math.ceil(records.length / limit),
      },
    };
  }

  /**
   * 2. Daily Collection Register
   */
  static async getDailyCollectionRegister(hospitalId: string, query: DailyRegisterQueryInput) {
    let fromDate: Date | null = null;
    let toDate: Date | null = null;

    if (query.date) {
      fromDate = new Date(query.date);
      toDate = new Date(query.date);
    } else {
      if (query.fromDate) fromDate = new Date(query.fromDate);
      if (query.toDate) toDate = new Date(query.toDate);
    }

    const records = await prisma.$queryRaw<any[]>`
      SELECT
        payment_id,
        payment_no,
        payment_type,
        amount,
        cash_amount,
        splits,
        business_date,
        bill_no,
        bill_type,
        patient_no,
        patient_name,
        created_at
      FROM collections_view
      WHERE hospital_id = ${hospitalId}::uuid
        ${fromDate ? Prisma.sql`AND business_date >= ${fromDate}::date` : Prisma.empty}
        ${toDate ? Prisma.sql`AND business_date <= ${toDate}::date` : Prisma.empty}
      ORDER BY business_date DESC, payment_no ASC
    `;

    let totalAmount = 0;
    for (const r of records) totalAmount += Number(r.amount || 0);

    if (query.format === 'csv') {
      const headers = ['Business Date', 'Payment No', 'Patient MRN', 'Patient Name', 'Category', 'Bill No', 'Total Amount', 'Cash Amount'];
      const rows = records.map((r) => [
        csvCell(r.business_date ? new Date(r.business_date).toISOString().slice(0, 10) : ''),
        csvCell(r.payment_no),
        csvCell(r.patient_no),
        csvCell(r.patient_name),
        csvCell(r.payment_type),
        csvCell(r.bill_no),
        csvCell(r.amount),
        csvCell(r.cash_amount),
      ]);
      const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
      return { format: 'csv', contentType: 'text/csv', content: csv };
    }

    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 50;
    const paginated = records.slice((page - 1) * limit, page * limit);

    return {
      format: 'json',
      summary: {
        totalAmount: DecimalHelper.toDecimal(totalAmount).toFixed(2),
        count: records.length,
      },
      records: paginated,
      pagination: {
        total: records.length,
        page,
        limit,
        totalPages: Math.ceil(records.length / limit),
      },
    };
  }

  /**
   * 3. Revenue by Department
   */
  static async getRevenueByDepartment(hospitalId: string, query: RevenueByDeptQueryInput) {
    const fromDate = query.fromDate ? new Date(query.fromDate) : null;
    const toDate = query.toDate ? new Date(query.toDate) : null;

    const bills = await prisma.bill.findMany({
      where: {
        hospitalId,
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
      select: {
        id: true,
        billNo: true,
        billType: true,
        totals: true,
        createdAt: true,
      },
    });

    const deptMap: Record<string, { department: string; count: number; gross: number; discount: number; net: number }> = {};
    let totalHospitalRevenue = 0;

    for (const b of bills) {
      const totals = (b.totals as any) || {};
      const gross = Number(totals.gross || totals.subtotal || totals.net || 0);
      const discount = Number(totals.discount || 0);
      const net = Number(totals.net || gross - discount);

      totalHospitalRevenue += net;

      // Group by department inferred from billType
      let deptName = 'General';
      const bt = (b.billType || '').toLowerCase();
      if (bt.includes('opd')) deptName = 'OPD Consultations & Procedures';
      else if (bt.includes('ipd')) deptName = 'IPD Ward & Surgeries';
      else if (bt.includes('pharm')) deptName = 'Pharmacy';
      else if (bt.includes('lab')) deptName = 'Pathology Laboratory';
      else if (bt.includes('rad')) deptName = 'Radiology & Imaging';
      else if (bt.includes('er') || bt.includes('em')) deptName = 'Emergency Care';

      if (!deptMap[deptName]) {
        deptMap[deptName] = { department: deptName, count: 0, gross: 0, discount: 0, net: 0 };
      }
      deptMap[deptName].count++;
      deptMap[deptName].gross += gross;
      deptMap[deptName].discount += discount;
      deptMap[deptName].net += net;
    }

    const departments = Object.values(deptMap).map((d) => ({
      ...d,
      gross: DecimalHelper.toDecimal(d.gross).toFixed(2),
      discount: DecimalHelper.toDecimal(d.discount).toFixed(2),
      net: DecimalHelper.toDecimal(d.net).toFixed(2),
      sharePercentage:
        totalHospitalRevenue > 0
          ? ((d.net / totalHospitalRevenue) * 100).toFixed(1) + '%'
          : '0%',
    }));

    if (query.format === 'csv') {
      const headers = ['Department', 'Bills Count', 'Gross Revenue', 'Discount', 'Net Revenue', 'Share %'];
      const rows = departments.map((d) => [
        csvCell(d.department),
        csvCell(d.count),
        csvCell(d.gross),
        csvCell(d.discount),
        csvCell(d.net),
        csvCell(d.sharePercentage),
      ]);
      const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
      return { format: 'csv', contentType: 'text/csv', content: csv };
    }

    return {
      format: 'json',
      totalRevenue: DecimalHelper.toDecimal(totalHospitalRevenue).toFixed(2),
      totalBills: bills.length,
      departments,
    };
  }

  /**
   * 4. Payer Settlement & Deductions Report
   */
  static async getPayerSettlementReport(hospitalId: string, query: PayerSettlementReportQueryInput) {
    const fromDate = query.fromDate ? new Date(query.fromDate) : null;
    const toDate = query.toDate ? new Date(query.toDate) : null;

    const payerCases = await prisma.payerCase.findMany({
      where: {
        hospitalId,
        ...(query.payerType ? { caseType: query.payerType } : {}),
        ...(query.partyId ? { payerPartyId: query.partyId } : {}),
        ...(fromDate || toDate
          ? {
              createdAt: {
                ...(fromDate ? { gte: fromDate } : {}),
                ...(toDate ? { lte: toDate } : {}),
              },
            }
          : {}),
      },
      include: {
        payerParty: { select: { id: true, name: true, partyType: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const partyMap: Record<
      string,
      {
        partyName: string;
        partyType: string;
        casesCount: number;
        billedAmount: number;
        approvedAmount: number;
        settledAmount: number;
        deductions: number;
        tdsSuffered: number;
      }
    > = {};

    let totalBilled = 0;
    let totalApproved = 0;
    let totalSettled = 0;
    let totalDeductions = 0;
    let totalTds = 0;

    for (const c of payerCases) {
      const pName = c.payerParty?.name || 'Unknown Payer';
      const pType = c.caseType;

      if (!partyMap[pName]) {
        partyMap[pName] = {
          partyName: pName,
          partyType: pType,
          casesCount: 0,
          billedAmount: 0,
          approvedAmount: 0,
          settledAmount: 0,
          deductions: 0,
          tdsSuffered: 0,
        };
      }

      const claimJson = (c.claim as any) || {};
      const settlementJson = (c.settlement as any) || {};
      const billed = Number(claimJson.amount || c.estimateAmount || 0);
      const approved = Number(c.approvedFinal || c.approvedCurrent || c.approvedInitial || 0);
      const settled = Number(settlementJson.settledAmount || 0);
      const ded = Number(settlementJson.deductions || (approved > settled ? approved - settled : 0));
      const tds = Number(settlementJson.tdsAmount || 0);

      partyMap[pName].casesCount++;
      partyMap[pName].billedAmount += billed;
      partyMap[pName].approvedAmount += approved;
      partyMap[pName].settledAmount += settled;
      partyMap[pName].deductions += ded;
      partyMap[pName].tdsSuffered += tds;

      totalBilled += billed;
      totalApproved += approved;
      totalSettled += settled;
      totalDeductions += ded;
      totalTds += tds;
    }

    const payers = Object.values(partyMap).map((p) => ({
      ...p,
      billedAmount: DecimalHelper.toDecimal(p.billedAmount).toFixed(2),
      approvedAmount: DecimalHelper.toDecimal(p.approvedAmount).toFixed(2),
      settledAmount: DecimalHelper.toDecimal(p.settledAmount).toFixed(2),
      deductions: DecimalHelper.toDecimal(p.deductions).toFixed(2),
      tdsSuffered: DecimalHelper.toDecimal(p.tdsSuffered).toFixed(2),
    }));

    if (query.format === 'csv') {
      const headers = ['Payer / TPA Name', 'Type', 'Cases Count', 'Billed Amount', 'Approved Amount', 'Settled Amount', 'Deductions', 'TDS Suffered'];
      const rows = payers.map((p) => [
        csvCell(p.partyName),
        csvCell(p.partyType),
        csvCell(p.casesCount),
        csvCell(p.billedAmount),
        csvCell(p.approvedAmount),
        csvCell(p.settledAmount),
        csvCell(p.deductions),
        csvCell(p.tdsSuffered),
      ]);
      const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
      return { format: 'csv', contentType: 'text/csv', content: csv };
    }

    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 50;
    const paginated = payers.slice((page - 1) * limit, page * limit);

    return {
      format: 'json',
      summary: {
        totalBilled: DecimalHelper.toDecimal(totalBilled).toFixed(2),
        totalApproved: DecimalHelper.toDecimal(totalApproved).toFixed(2),
        totalSettled: DecimalHelper.toDecimal(totalSettled).toFixed(2),
        totalDeductions: DecimalHelper.toDecimal(totalDeductions).toFixed(2),
        totalTdsSuffered: DecimalHelper.toDecimal(totalTds).toFixed(2),
        totalCases: payerCases.length,
      },
      records: paginated,
      pagination: {
        total: payers.length,
        page,
        limit,
        totalPages: Math.ceil(payers.length / limit),
      },
    };
  }
}
