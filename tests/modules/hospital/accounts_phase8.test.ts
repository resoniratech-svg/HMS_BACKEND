import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import { DashboardService } from '../../../src/modules/hospital/accounts/dashboard/dashboard.service';
import { HandoverService } from '../../../src/modules/hospital/accounts/handover/handover.service';
import { ReportsService } from '../../../src/modules/hospital/accounts/reports/reports.service';
import { Prisma } from '@prisma/client';

describe('Accounts Portal - Phase 8 (Dashboard, Shift Handover, Financial Reports)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;
  let incomingCashierId: string;

  let testPatientId: string;
  let testEncounterId: string;
  let testPaidBillId: string;
  let testPendingBillId: string;
  let testPaymentId: string;
  let testMainLedgerId: string;
  let testInsurerPartyId: string;
  let testPayerCaseId: string;
  let testHandoverId: string;

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayDate = new Date(todayStr);

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'inventory', 'opd', 'ipd'],
    });
    hospitalId = fixture.hospital.id;
    adminUserId = fixture.adminUser.id;

    // 1. Incoming Cashier user
    const cashierUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `cashier.evening.${uniq()}@hospital.test`,
        name: 'Anita Sharma (Cashier)',
        role: 'hospital_admin',
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        passwordHash: 'dummyhash',
        status: 'active',
      },
    });
    incomingCashierId = cashierUser.id;

    // 2. Patient & Encounter
    const patient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-P8-${uniq()}`,
        title: 'Mr',
        fullName: 'Devendra Joshi',
        gender: 'male',
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
      },
    });
    testPatientId = patient.id;

    const encounter = await prisma.encounter.create({
      data: {
        hospitalId,
        encounterNo: `ENC-P8-${uniq()}`,
        patientId: testPatientId,
        encounterType: 'opd',
        status: 'completed',
        payerType: 'cash',
        payerStatus: 'none',
      },
    });
    testEncounterId = encounter.id;

    // 3. Paid OPD Bill
    const paidBill = await prisma.bill.create({
      data: {
        hospitalId,
        patientId: testPatientId,
        encounterId: testEncounterId,
        billNo: `BILL-OPD-${uniq()}`,
        billType: 'opd',
        status: 'paid',
        verificationStatus: 'verified',
        totals: {
          gross: 2500,
          discount: 0,
          net: 2500,
          paid: 2500,
        },
        createdAt: todayDate,
      },
    });
    testPaidBillId = paidBill.id;

    // 4. Pending Verification IPD Bill
    const pendingBill = await prisma.bill.create({
      data: {
        hospitalId,
        patientId: testPatientId,
        encounterId: testEncounterId,
        billNo: `BILL-IPD-${uniq()}`,
        billType: 'ipd_final',
        status: 'unpaid',
        verificationStatus: 'pending',
        totals: {
          gross: 40000,
          discount: 2000,
          net: 38000,
          balance: 38000,
        },
        createdAt: todayDate,
      },
    });
    testPendingBillId = pendingBill.id;

    // 5. Payment done today via UPI
    const payment = await prisma.payment.create({
      data: {
        hospitalId,
        patientId: testPatientId,
        encounterId: testEncounterId,
        billId: testPaidBillId,
        paymentNo: `PAY-P8-${uniq()}`,
        paymentType: 'receipt',
        amount: new Prisma.Decimal(2500),
        businessDate: todayDate,
        status: 'done',
        splits: [{ method: 'upi', amount: 2500, reference: 'UPI-TXN-7711' }],
        remarks: 'Consultation fee paid via UPI QR',
      },
    });
    testPaymentId = payment.id;

    // 6. Main Cash Ledger with entry
    const mainLedger = await prisma.cashLedger.create({
      data: {
        hospitalId,
        userId: adminUserId,
        ledgerNo: `MAIN-CSH-${uniq()}`,
        ledgerType: 'main',
        businessDate: todayDate,
        openingBalance: new Prisma.Decimal(10000),
        expectedClosing: new Prisma.Decimal(15000),
        status: 'open',
      },
    });
    testMainLedgerId = mainLedger.id;

    await prisma.cashLedgerEntry.create({
      data: {
        hospitalId,
        ledgerId: testMainLedgerId,
        entryType: 'handover_in',
        direction: 'in',
        amount: new Prisma.Decimal(5000),
        reason: 'Shift cash handover received from OPD Counter 1',
        voucherNo: `VCH-HND-${uniq()}`,
      },
    });

    // 7. Insurer & Payer Case awaiting pre-auth
    const insurer = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'insurer',
        code: `INS-P8-${uniq()}`,
        name: 'Star Health & Allied Insurance',
        status: 'active',
      },
    });
    testInsurerPartyId = insurer.id;

    const payerCase = await prisma.payerCase.create({
      data: {
        hospitalId,
        caseNo: `CAS-P8-${uniq()}`,
        caseType: 'insurance',
        encounterId: testEncounterId,
        patientId: testPatientId,
        payerPartyId: testInsurerPartyId,
        status: 'preauth_submitted',
        estimateAmount: new Prisma.Decimal(50000),
        approvedInitial: new Prisma.Decimal(40000),
        claim: { amount: 50000 },
        settlement: { settledAmount: 38000, deductions: 2000, tdsAmount: 500 },
      },
    });
    testPayerCaseId = payerCase.id;
  });

  afterAll(async () => {
    try {
      await prisma.handover.deleteMany({ where: { hospitalId } });
      await prisma.approval.deleteMany({ where: { hospitalId } });
      await prisma.payerCase.deleteMany({ where: { hospitalId } });
      await prisma.payment.deleteMany({ where: { hospitalId } });
      await prisma.cashLedgerEntry.deleteMany({ where: { hospitalId } });
      await prisma.cashLedger.deleteMany({ where: { hospitalId } });
      await prisma.bill.deleteMany({ where: { hospitalId } });
      await prisma.encounter.deleteMany({ where: { hospitalId } });
      await prisma.patient.deleteMany({ where: { hospitalId } });
      await prisma.party.deleteMany({ where: { hospitalId } });
      await prisma.user.deleteMany({ where: { hospitalId, id: { not: adminUserId } } });
      await cleanupHospitalFixture(hospitalId);
    } catch {
      // Ignore cleanup errors
    }
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 1. ACCOUNTS DASHBOARD SUITE
  // ───────────────────────────────────────────────────────────────────────────
  describe('Accounts Executive Dashboard', () => {
    it('retrieves real-time KPI summaries for today', async () => {
      const dashboard = await DashboardService.getSummary(hospitalId, {
        date: todayStr,
      });

      expect(dashboard).toBeDefined();
      expect(dashboard.date).toBe(todayStr);

      // Collections Today
      expect(Number(dashboard.collectionsToday.total)).toBeGreaterThanOrEqual(2500);
      expect(Number(dashboard.collectionsToday.byMode.upi)).toBeGreaterThanOrEqual(2500);

      // Main Cash Drawer
      expect(dashboard.mainCashDrawer).toBeDefined();
      expect(dashboard.mainCashDrawer?.status).toBe('open');
      expect(Number(dashboard.mainCashDrawer?.openingBalance)).toBe(10000);
      expect(Number(dashboard.mainCashDrawer?.totalIn)).toBe(5000);

      // Bill Verification
      expect(dashboard.billVerification.pendingAuditCount).toBeGreaterThanOrEqual(1);

      // Receivables
      expect(dashboard.receivables).toBeDefined();
      expect(Number(dashboard.receivables.totalOutstanding)).toBeGreaterThanOrEqual(0);

      // Actionable Alerts
      expect(dashboard.alerts.awaitingPayerCasesCount).toBeGreaterThanOrEqual(1);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. SHIFT HANDOVER SUITE
  // ───────────────────────────────────────────────────────────────────────────
  describe('Cashier Shift Handover Service', () => {
    it('creates a clean shift handover with exact denomination count', async () => {
      const handover = await HandoverService.createHandover(
        hospitalId,
        {
          toUserId: incomingCashierId,
          shiftName: 'Morning to Evening',
          shiftDate: todayStr,
          cashLedgerId: testMainLedgerId,
          expectedAmount: 15000,
          countedAmount: 15000,
          denominations: {
            notes_500: 20, // 10000
            notes_200: 15, // 3000
            notes_100: 20, // 2000
          },
          notes: 'Safe locked, keys handed to evening cashier',
        },
        adminUserId
      );

      expect(handover).toBeDefined();
      expect(handover.id).toBeDefined();
      expect(handover.status).toBe('pending');
      expect(handover.fromUserId).toBe(adminUserId);
      expect(handover.toUserId).toBe(incomingCashierId);

      const content = handover.content as any;
      expect(content.difference).toBe(0);
      expect(content.countedAmount).toBe(15000);

      testHandoverId = handover.id;
    });

    it('rejects handover creation when physical cash differs without a reason', async () => {
      await expect(
        HandoverService.createHandover(
          hospitalId,
          {
            toUserId: incomingCashierId,
            shiftName: 'Night Shift',
            shiftDate: todayStr,
            expectedAmount: 10000,
            countedAmount: 9800, // ₹200 shortage without reason
            denominations: {},
          },
          adminUserId
        )
      ).rejects.toThrow('difference reason is mandatory');
    });

    it('creates handover with cash difference and logs automatic cash_difference approval', async () => {
      const handoverWithShortage = await HandoverService.createHandover(
        hospitalId,
        {
          toUserId: incomingCashierId,
          shiftName: 'Emergency Shift',
          shiftDate: todayStr,
          expectedAmount: 10000,
          countedAmount: 9750, // ₹250 shortage (> ₹100 threshold)
          differenceReason: 'Counter cash discrepancy investigated; 250 shortage noted',
          denominations: {},
        },
        adminUserId
      );

      expect(handoverWithShortage.status).toBe('pending');
      const content = handoverWithShortage.content as any;
      expect(content.difference).toBe(-250);
      expect(content.approvalId).toBeDefined();

      // Check approval record was created
      const approval = await prisma.approval.findUnique({
        where: { id: content.approvalId },
      });
      expect(approval).toBeDefined();
      expect(approval?.approvalType).toBe('cash_difference');
      expect(Number(approval?.amount)).toBe(250);
    });

    it('incoming cashier acknowledges and accepts the shift handover', async () => {
      const acknowledged = await HandoverService.acknowledgeHandover(
        hospitalId,
        testHandoverId,
        incomingCashierId,
        {
          notes: 'Cash physically counted in drawer and verified with denomination slip.',
        }
      );

      expect(acknowledged.status).toBe('acknowledged');
      expect(acknowledged.acknowledgedBy).toBe(incomingCashierId);
      expect(acknowledged.acknowledgedAt).toBeDefined();

      const content = acknowledged.content as any;
      expect(content.acknowledgementNotes).toContain('physically counted');
    });

    it('rejects duplicate acknowledgement of an already accepted handover', async () => {
      await expect(
        HandoverService.acknowledgeHandover(
          hospitalId,
          testHandoverId,
          incomingCashierId,
          { notes: 'Second try' }
        )
      ).rejects.toThrow('already acknowledged');
    });

    it('lists shift handovers with pagination and user audit', async () => {
      const list = await HandoverService.listHandovers(hospitalId, {
        page: 1,
        limit: 10,
      });

      expect(list.items.length).toBeGreaterThanOrEqual(1);
      expect(list.pagination.total).toBeGreaterThanOrEqual(1);
      const found = list.items.find((h) => h.id === testHandoverId);
      expect(found).toBeDefined();
      expect(found?.fromUser?.name).toBeDefined();
    });

    it('retrieves a single shift handover by ID with full user relations', async () => {
      const handover = await HandoverService.getHandover(hospitalId, testHandoverId);
      expect(handover).toBeDefined();
      expect(handover.id).toBe(testHandoverId);
      expect(handover.status).toBe('acknowledged');
      expect(handover.fromUser?.name).toBeDefined();
      expect(handover.toUser?.name).toBeDefined();
      expect(handover.acknowledgedUser?.name).toBeDefined();
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 3. ACCOUNTS REPORTS ENGINE SUITE
  // ───────────────────────────────────────────────────────────────────────────
  describe('Accounts & Statutory Financial Reports Engine', () => {
    it('generates Collections Summary Report in JSON format', async () => {
      const report = await ReportsService.getCollectionsReport(hospitalId, {
        fromDate: todayStr,
        toDate: todayStr,
        format: 'json',
        page: 1,
        limit: 50,
      });

      expect(report.format).toBe('json');
      expect(report.summary).toBeDefined();
      expect(Number(report.summary?.totalAmount)).toBeGreaterThanOrEqual(2500);
      expect(report.records?.length).toBeGreaterThanOrEqual(1);
    });

    it('exports Collections Summary Report in CSV format', async () => {
      const csvReport = await ReportsService.getCollectionsReport(hospitalId, {
        fromDate: todayStr,
        toDate: todayStr,
        format: 'csv',
      });

      expect(csvReport.format).toBe('csv');
      expect(csvReport.content).toContain('Date,Payment No,Type,Patient MRN,Patient Name,Bill No,Bill Type,Amount');
      expect(csvReport.content).toContain('PAY-P8');
    });

    it('generates Daily Collection Register with patient receipts', async () => {
      const register = await ReportsService.getDailyCollectionRegister(hospitalId, {
        date: todayStr,
        format: 'json',
      });

      expect(register.format).toBe('json');
      expect(register.summary).toBeDefined();
      expect(Number(register.summary?.totalAmount)).toBeGreaterThanOrEqual(2500);
      expect(register.records?.length).toBeGreaterThanOrEqual(1);

      const found = register.records?.find((r) => r.payment_no.includes('PAY-P8'));
      expect(found).toBeDefined();
      expect(found?.patient_name).toBe('Devendra Joshi');

      // Test CSV format export
      const csvRegister = await ReportsService.getDailyCollectionRegister(hospitalId, {
        date: todayStr,
        format: 'csv',
      });
      expect(csvRegister.format).toBe('csv');
      expect(csvRegister.contentType).toBe('text/csv');
      expect(csvRegister.content).toContain('Business Date,Payment No,Patient MRN,Patient Name,Category,Bill No,Total Amount,Cash Amount');
      expect(csvRegister.content).toContain('Devendra Joshi');
    });

    it('generates Departmental Revenue Breakdown report and exports CSV', async () => {
      const revReport = await ReportsService.getRevenueByDepartment(hospitalId, {
        fromDate: todayStr,
        toDate: todayStr,
        format: 'json',
      });

      expect(revReport.format).toBe('json');
      expect(Number(revReport.totalRevenue)).toBeGreaterThanOrEqual(40500); // 2500 OPD + 38000 IPD
      expect(revReport.departments?.length).toBeGreaterThanOrEqual(2);

      const opdDept = revReport.departments?.find((d) => d.department.includes('OPD'));
      expect(opdDept).toBeDefined();
      expect(Number(opdDept?.net)).toBe(2500);

      const ipdDept = revReport.departments?.find((d) => d.department.includes('IPD'));
      expect(ipdDept).toBeDefined();
      expect(Number(ipdDept?.net)).toBe(38000);

      // Test CSV format export
      const csvRev = await ReportsService.getRevenueByDepartment(hospitalId, {
        fromDate: todayStr,
        toDate: todayStr,
        format: 'csv',
      });
      expect(csvRev.format).toBe('csv');
      expect(csvRev.contentType).toBe('text/csv');
      expect(csvRev.content).toContain('Department,Bills Count,Gross Revenue,Discount,Net Revenue,Share %');
      expect(csvRev.content).toContain('OPD Consultations & Procedures');
    });

    it('generates Payer Settlement & Deductions Report', async () => {
      const settlementReport = await ReportsService.getPayerSettlementReport(hospitalId, {
        format: 'json',
      });

      expect(settlementReport.format).toBe('json');
      expect(settlementReport.summary).toBeDefined();
      expect(Number(settlementReport.summary?.totalBilled)).toBeGreaterThanOrEqual(50000);
      expect(Number(settlementReport.summary?.totalSettled)).toBeGreaterThanOrEqual(38000);
      expect(Number(settlementReport.summary?.totalDeductions)).toBeGreaterThanOrEqual(2000);
      expect(settlementReport.records?.length).toBeGreaterThanOrEqual(1);

      const starHealth = settlementReport.records?.find((r) => r.partyName.includes('Star Health'));
      expect(starHealth).toBeDefined();
      expect(Number(starHealth?.settledAmount)).toBe(38000);
    });

    it('exports Payer Settlement Report in CSV format', async () => {
      const csvSettlement = await ReportsService.getPayerSettlementReport(hospitalId, {
        format: 'csv',
      });

      expect(csvSettlement.format).toBe('csv');
      expect(csvSettlement.content).toContain('Payer / TPA Name,Type,Cases Count,Billed Amount,Approved Amount,Settled Amount,Deductions,TDS Suffered');
      expect(csvSettlement.content).toContain('Star Health');
    });
  });
});
