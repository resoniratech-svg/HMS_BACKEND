import ExcelJS from 'exceljs';
import { prisma } from '../../../../db/prisma';

export interface ReportQueryFilter {
  fromDate?: string;
  toDate?: string;
  counterId?: string;
  userId?: string;
  doctorId?: string;
  departmentId?: string;
}

function buildDateRangeFilter(fromDate?: string, toDate?: string, dateField = 'createdAt') {
  const filter: any = {};
  if (fromDate || toDate) {
    filter[dateField] = {};
    if (fromDate) filter[dateField].gte = new Date(`${fromDate}T00:00:00.000Z`);
    if (toDate) filter[dateField].lte = new Date(`${toDate}T23:59:59.999Z`);
  }
  return filter;
}

/**
 * 1. Daily Collection Register:
 * Lists payments received grouped by payment mode, counter, and receptionist,
 * with cash declared vs expected comparison.
 */
export async function getDailyCollectionRegister(hospitalId: string, filter: ReportQueryFilter) {
  const where: any = {
    hospitalId,
    status: { not: 'cancelled' },
    ...buildDateRangeFilter(filter.fromDate, filter.toDate, 'createdAt'),
  };

  if (filter.counterId) where.counterId = filter.counterId;
  if (filter.userId) where.createdBy = filter.userId;

  const payments = await prisma.payment.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
      bill: { select: { id: true, billNo: true, billType: true } },
      counter: { select: { id: true, code: true, name: true } },
    },
  });

  const summary = {
    totalCollections: 0,
    totalRefunds: 0,
    netCollection: 0,
    modeBreakdown: {
      cash: 0,
      upi: 0,
      card: 0,
      net_banking: 0,
      cheque: 0,
    } as Record<string, number>,
  };

  const records: any[] = [];

  for (const p of payments) {
    const isRefund = p.paymentType === 'refund';
    const amt = Number(p.amount);
    const splits = (p.splits as any[]) || [];

    if (splits.length > 0) {
      for (const s of splits) {
        const mode = s.mode || 'cash';
        const splitAmt = Number(s.amount || 0);
        if (isRefund) {
          summary.totalRefunds += splitAmt;
        } else {
          summary.totalCollections += splitAmt;
          summary.modeBreakdown[mode] = (summary.modeBreakdown[mode] || 0) + splitAmt;
        }
      }
    } else {
      const mode = Number(p.cashAmount) > 0 ? 'cash' : 'upi';
      if (isRefund) {
        summary.totalRefunds += amt;
      } else {
        summary.totalCollections += amt;
        summary.modeBreakdown[mode] = (summary.modeBreakdown[mode] || 0) + amt;
      }
    }

    records.push({
      id: p.id,
      paymentNo: p.paymentNo,
      billNo: p.bill?.billNo || 'N/A',
      patientNo: p.patient?.patientNo || 'N/A',
      patientName: p.patient?.fullName || 'Walk-in / Anonymous',
      paymentType: p.paymentType,
      amount: amt,
      cashAmount: Number(p.cashAmount),
      splits: p.splits,
      remarks: p.remarks,
      counterName: p.counter?.name || 'Main Counter',
      createdBy: p.createdBy,
      createdAt: p.createdAt,
    });
  }

  summary.netCollection = summary.totalCollections - summary.totalRefunds;

  return {
    summary,
    records,
  };
}

/**
 * 2. OPD Consultation Register:
 * Doctor-wise and department-wise consultation statistics:
 * new vs follow-up vs free follow-up, tokens, and consultation fee revenue.
 */
export async function getOpdConsultationRegister(hospitalId: string, filter: ReportQueryFilter) {
  const where: any = {
    hospitalId,
    encounterType: 'opd',
    ...buildDateRangeFilter(filter.fromDate, filter.toDate, 'createdAt'),
  };

  if (filter.doctorId) where.doctorUserId = filter.doctorId;
  if (filter.departmentId) where.departmentId = filter.departmentId;

  const encounters = await prisma.encounter.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
      department: { select: { id: true, code: true, name: true } },
      doctorUser: { select: { id: true, name: true, employeeCode: true } },
    },
  });

  const doctorMap: Record<string, any> = {};

  for (const enc of encounters) {
    const docId = enc.doctorUserId || 'unassigned';
    const docName = enc.doctorUser?.name || 'Unassigned Doctor';
    const deptName = enc.department?.name || 'General';

    if (!doctorMap[docId]) {
      doctorMap[docId] = {
        doctorId: docId,
        doctorName: docName,
        departmentName: deptName,
        totalVisits: 0,
        newVisits: 0,
        followUpVisits: 0,
        freeFollowUpVisits: 0,
        completed: 0,
        noShow: 0,
        cancelled: 0,
      };
    }

    doctorMap[docId].totalVisits += 1;
    if (enc.visitKind === 'new') doctorMap[docId].newVisits += 1;
    else if (enc.visitKind === 'follow_up') doctorMap[docId].followUpVisits += 1;
    else if (enc.visitKind === 'free_follow_up') doctorMap[docId].freeFollowUpVisits += 1;

    if (enc.queueStatus === 'completed') doctorMap[docId].completed += 1;
    else if (enc.queueStatus === 'no_show') doctorMap[docId].noShow += 1;
    else if (enc.status === 'cancelled') doctorMap[docId].cancelled += 1;
  }

  return {
    doctorsSummary: Object.values(doctorMap),
    totalEncounters: encounters.length,
    records: encounters.map((e) => ({
      id: e.id,
      encounterNo: e.encounterNo,
      tokenNo: e.tokenNo,
      patientNo: e.patient.patientNo,
      patientName: e.patient.fullName,
      doctorName: e.doctorUser?.name || 'N/A',
      departmentName: e.department?.name || 'N/A',
      visitKind: e.visitKind,
      queueStatus: e.queueStatus,
      status: e.status,
      scheduledAt: e.scheduledAt,
      createdAt: e.createdAt,
    })),
  };
}

/**
 * 3. Bed Occupancy Report:
 * Total hospital beds, category breakdown, status breakdown, and live occupancy %.
 */
export async function getBedOccupancyReport(hospitalId: string) {
  const beds = await prisma.location.findMany({
    where: {
      hospitalId,
      locationType: 'bed',
      status: 'active',
    },
    include: {
      parent: { select: { id: true, code: true, name: true } },
      bedEncounters: {
        where: { status: { in: ['open', 'admitted', 'discharge_advised'] } },
        select: {
          id: true,
          encounterNo: true,
          admittedAt: true,
          patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
        },
        take: 1,
      },
    },
  });

  const statusCounts = {
    available: 0,
    occupied: 0,
    cleaning: 0,
    blocked: 0,
    reserved: 0,
  };

  const categoryCounts: Record<string, { total: number; occupied: number; available: number }> = {};

  for (const b of beds) {
    const s = b.bedStatus || 'available';
    if ((statusCounts as any)[s] !== undefined) {
      (statusCounts as any)[s] += 1;
    }

    const cat = (b.attributes as any)?.bed_type_code || 'general';
    if (!categoryCounts[cat]) {
      categoryCounts[cat] = { total: 0, occupied: 0, available: 0 };
    }
    categoryCounts[cat].total += 1;
    if (s === 'occupied') categoryCounts[cat].occupied += 1;
    if (s === 'available') categoryCounts[cat].available += 1;
  }

  const activeBedCapacity = beds.length - statusCounts.blocked;
  const occupancyPercentage = activeBedCapacity > 0
    ? Number(((statusCounts.occupied / activeBedCapacity) * 100).toFixed(1))
    : 0;

  return {
    totalBeds: beds.length,
    activeBedCapacity,
    occupancyPercentage,
    statusCounts,
    categoryCounts,
    beds: beds.map((b) => ({
      id: b.id,
      code: b.code,
      name: b.name,
      ward: b.parent?.name || 'General Ward',
      bedType: (b.attributes as any)?.bed_type_code || 'general',
      status: b.bedStatus,
      currentOccupant: b.bedEncounters[0]
        ? {
            encounterNo: b.bedEncounters[0].encounterNo,
            patientNo: b.bedEncounters[0].patient.patientNo,
            patientName: b.bedEncounters[0].patient.fullName,
            admittedAt: b.bedEncounters[0].admittedAt,
          }
        : null,
    })),
  };
}

/**
 * 4. Department Billing Summary:
 * Revenue and charges count grouped by service category
 * (consultation, lab_test, radiology, procedure, bed_charge, etc.)
 */
export async function getDepartmentBillingSummary(hospitalId: string, filter: ReportQueryFilter) {
  const where: any = {
    hospitalId,
    status: { not: 'cancelled' },
    ...buildDateRangeFilter(filter.fromDate, filter.toDate, 'postedAt'),
  };

  const charges = await prisma.charge.findMany({
    where,
    select: {
      id: true,
      sourceType: true,
      serviceCode: true,
      serviceName: true,
      gross: true,
      discount: true,
      net: true,
    },
  });

  const categories: Record<string, { category: string; count: number; totalAmount: number }> = {};

  for (const c of charges) {
    const cat = c.sourceType || 'general';
    if (!categories[cat]) {
      categories[cat] = { category: cat, count: 0, totalAmount: 0 };
    }
    categories[cat].count += 1;
    categories[cat].totalAmount += Number(c.net);
  }

  return {
    totalRevenue: Object.values(categories).reduce((sum, c) => sum + c.totalAmount, 0),
    totalChargesCount: charges.length,
    categories: Object.values(categories),
  };
}

/**
 * 5. Discount Register:
 * Bills containing discounts, recording reason, approval, cashier, and coupon
 */
export async function getDiscountRegister(hospitalId: string, filter: ReportQueryFilter) {
  const where: any = {
    hospitalId,
    status: { not: 'cancelled' },
    ...buildDateRangeFilter(filter.fromDate, filter.toDate, 'createdAt'),
  };

  const bills = await prisma.bill.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true } },
    },
  });

  const discountedBills = bills.filter((b) => {
    const totals = (b.totals as any) || {};
    return Number(totals.discount || 0) > 0;
  });

  const totalDiscountGiven = discountedBills.reduce((sum, b) => {
    const totals = (b.totals as any) || {};
    return sum + Number(totals.discount || 0);
  }, 0);

  return {
    totalDiscountGiven,
    count: discountedBills.length,
    records: discountedBills.map((b) => {
      const totals = (b.totals as any) || {};
      const verification = (b.verification as any) || {};
      return {
        id: b.id,
        billNo: b.billNo,
        billType: b.billType,
        patientNo: b.patient?.patientNo ?? '-',
        patientName: b.patient?.fullName ?? ((b as any).customer?.name || 'Walk-in'),
        gross: Number(totals.gross || 0),
        discountAmount: Number(totals.discount || 0),
        net: Number(totals.net || 0),
        discountReason: verification.discountReason || 'Front desk discount',
        couponCode: verification.couponCode || null,
        approvalId: verification.approvalId || null,
        createdBy: b.createdBy,
        createdAt: b.createdAt,
      };
    }),
  };
}

/**
 * 6. Refund Register:
 * Payments of type refund with reasons and cashier identity
 */
export async function getRefundRegister(hospitalId: string, filter: ReportQueryFilter) {
  const where: any = {
    hospitalId,
    paymentType: 'refund',
    ...buildDateRangeFilter(filter.fromDate, filter.toDate, 'createdAt'),
  };

  const refunds = await prisma.payment.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true } },
      bill: { select: { id: true, billNo: true } },
    },
  });

  const totalRefundAmount = refunds.reduce((sum, r) => sum + Number(r.amount), 0);

  return {
    totalRefundAmount,
    count: refunds.length,
    records: refunds.map((r) => {
      const splits = (r.splits as any[]) || [];
      const mode = splits[0]?.mode || (Number(r.cashAmount) > 0 ? 'cash' : 'upi');
      return {
        id: r.id,
        paymentNo: r.paymentNo,
        billNo: r.bill?.billNo || 'N/A',
        patientNo: r.patient?.patientNo || 'N/A',
        patientName: r.patient?.fullName || 'Patient',
        refundAmount: Number(r.amount),
        paymentMode: mode,
        reason: r.remarks || 'Discharge refund / cancellation',
        approvalId: r.approvalId,
        createdBy: r.createdBy,
        createdAt: r.createdAt,
      };
    }),
  };
}

/**
 * 7. Cancellation Register:
 * Cancelled appointments, cancelled bills, and cancelled service orders
 */
export async function getCancellationRegister(hospitalId: string, filter: ReportQueryFilter) {
  const dateFilter = buildDateRangeFilter(filter.fromDate, filter.toDate, 'updatedAt');

  const [cancelledEncounters, cancelledBills, cancelledOrders] = await Promise.all([
    prisma.encounter.findMany({
      where: { hospitalId, status: 'cancelled', ...dateFilter },
      include: { patient: { select: { patientNo: true, fullName: true } } },
      take: 50,
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.bill.findMany({
      where: { hospitalId, status: 'cancelled', ...dateFilter },
      include: { patient: { select: { patientNo: true, fullName: true } } },
      take: 50,
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.serviceOrder.findMany({
      where: { hospitalId, status: 'cancelled', ...dateFilter },
      include: {
        patient: { select: { patientNo: true, fullName: true } },
      },
      take: 50,
      orderBy: { updatedAt: 'desc' },
    }),
  ]);

  const items = [
    ...cancelledEncounters.map((e) => ({
      type: 'encounter',
      refNo: e.encounterNo,
      patientNo: e.patient.patientNo,
      patientName: e.patient.fullName,
      reason: e.cancelReason || 'Cancelled by reception',
      cancelledAt: e.updatedAt,
      cancelledBy: e.updatedBy,
    })),
    ...cancelledBills.map((b) => {
      const verification = (b.verification as any) || {};
      return {
        type: 'bill',
        refNo: b.billNo,
        patientNo: b.patient?.patientNo ?? '-',
        patientName: b.patient?.fullName ?? ((b as any).customer?.name || 'Walk-in'),
        reason: verification.cancelReason || 'Bill voided / cancelled',
        cancelledAt: b.updatedAt,
        cancelledBy: verification.cancelledBy || b.createdBy,
      };
    }),
    ...cancelledOrders.map((o) => {
      const clinical = (o.clinical as any) || {};
      return {
        type: 'order',
        refNo: o.orderNo,
        patientNo: o.patient.patientNo,
        patientName: o.patient.fullName,
        reason: clinical.cancelReason || `Cancelled order: ${o.serviceName}`,
        cancelledAt: o.updatedAt,
        cancelledBy: clinical.cancelledBy || o.orderedBy,
      };
    }),
  ].sort((a, b) => new Date(b.cancelledAt).getTime() - new Date(a.cancelledAt).getTime());

  return {
    totalCancelled: items.length,
    records: items,
  };
}

/**
 * 8. No-Show Register:
 * Appointments scheduled where patients failed to arrive
 */
export async function getNoShowRegister(hospitalId: string, filter: ReportQueryFilter) {
  const where: any = {
    hospitalId,
    queueStatus: 'no_show',
    ...buildDateRangeFilter(filter.fromDate, filter.toDate, 'scheduledAt'),
  };

  const noShows = await prisma.encounter.findMany({
    where,
    orderBy: { scheduledAt: 'desc' },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
      doctorUser: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
    },
  });

  return {
    totalNoShows: noShows.length,
    records: noShows.map((e) => ({
      id: e.id,
      encounterNo: e.encounterNo,
      tokenNo: e.tokenNo,
      patientNo: e.patient.patientNo,
      patientName: e.patient.fullName,
      mobile: e.patient.mobile,
      doctorName: e.doctorUser?.name || 'N/A',
      departmentName: e.department?.name || 'N/A',
      scheduledAt: e.scheduledAt,
      createdAt: e.createdAt,
    })),
  };
}

/**
 * 9. Excel Export Generator for any register
 */
export async function exportReportExcel(
  reportName: string,
  columns: Array<{ header: string; key: string; width: number }>,
  rows: any[],
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet(reportName.slice(0, 31));

  worksheet.columns = columns;
  for (const row of rows) {
    worksheet.addRow(row);
  }

  const headerRow = worksheet.getRow(1);
  headerRow.font = { bold: true };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE0E0E0' },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
