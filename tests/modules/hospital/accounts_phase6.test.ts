import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import * as receivablesService from '../../../src/modules/hospital/accounts/receivables/receivables.service';
import * as paymentsOutService from '../../../src/modules/hospital/accounts/payments-out/paymentsOut.service';
import * as mainLedgerService from '../../../src/modules/hospital/accounts/main-ledger/mainLedger.service';

describe('Accounts Portal - Phase 6 (Receivables & Payments Out)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;
  let supervisorUserId: string;

  // Receivables Fixtures
  let testInsurerPartyId: string;
  let testPatientId: string;
  let testEncounterId: string;
  let testPayerCaseId: string;
  let testBillId: string;

  // Payables & Disbursements Fixtures
  let testSupplierPartyId: string;
  let testGrnStockDocId: string;
  let testReturnStockDocId: string;
  let testPaymentOutId: string;
  let highValuePaymentOutId: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'inventory', 'opd', 'ipd'],
    });
    hospitalId = fixture.hospital.id;
    adminUserId = fixture.adminUser.id;

    // Create a second user (Supervisor / Finance Manager) for multi-level approval tests
    const supervisor = await prisma.user.create({
      data: {
        hospitalId,
        email: `finance.head.${uniq()}@hospital.test`,
        name: 'Finance Controller',
        role: 'hospital_admin',
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        passwordHash: 'dummyhash',
        status: 'active',
      },
    });
    supervisorUserId = supervisor.id;

    // ─────────────────────────────────────────────────────────────────────────
    // 1. RECEIVABLES FIXTURES
    // ─────────────────────────────────────────────────────────────────────────
    const insurer = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'insurer',
        code: `INS-RCV-${uniq()}`,
        name: 'HDFC ERGO General Insurance',
        status: 'active',
        attributes: {},
      },
    });
    testInsurerPartyId = insurer.id;

    const patient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-RCV-${uniq()}`,
        title: 'Mr',
        fullName: 'Vikram Singh',
        gender: 'male',
        mobile: '9811223344',
      },
    });
    testPatientId = patient.id;

    const encounter = await prisma.encounter.create({
      data: {
        hospitalId,
        encounterNo: `ENC-RCV-${uniq()}`,
        encounterType: 'ipd',
        patientId: testPatientId,
        payerType: 'insurance',
        payerPartyId: testInsurerPartyId,
        status: 'open',
      },
    });
    testEncounterId = encounter.id;

    // Active claim submitted payer case (receivable)
    const pc = await prisma.payerCase.create({
      data: {
        hospitalId,
        caseNo: `CAS-RCV-${uniq()}`,
        caseType: 'insurance',
        encounterId: testEncounterId,
        patientId: testPatientId,
        payerPartyId: testInsurerPartyId,
        policy: { policyNo: 'POL-9922' },
        status: 'claim_submitted',
        approvedInitial: 50000,
        approvedCurrent: 50000,
        approvedFinal: 50000,
        estimateAmount: 50000,
      },
    });
    testPayerCaseId = pc.id;

    // Patient with outstanding bill balance (patient due receivable)
    const bill = await prisma.bill.create({
      data: {
        hospitalId,
        billNo: `BIL-RCV-${uniq()}`,
        billType: 'opd',
        patientId: testPatientId,
        encounterId: testEncounterId,
        status: 'unpaid',
        verificationStatus: 'verified',
        totals: {
          gross: 8000,
          paid: 3000,
          discount: 0,
          net: 8000,
          balance: 5000,
        },
      },
    });
    testBillId = bill.id;

    // ─────────────────────────────────────────────────────────────────────────
    // 2. SUPPLIER & STOCK PAYABLES FIXTURES
    // ─────────────────────────────────────────────────────────────────────────
    const supplier = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'supplier',
        code: `SUP-PAY-${uniq()}`,
        name: 'Apollo Pharmacy Wholesale Ltd',
        gstin: '36AABCA1234F1Z5',
        status: 'active',
        attributes: {
          pan: 'AABCA1234F',
          paymentTermsDays: 30,
        },
      },
    });
    testSupplierPartyId = supplier.id;

    // Supplier GRN invoice (Payable)
    const grn = await prisma.stockDocument.create({
      data: {
        hospitalId,
        docNo: `GRN-${uniq()}`,
        docType: 'grn',
        partyId: testSupplierPartyId,
        status: 'posted',
        lines: [],
        totals: {
          gross: 45000,
          tax: 0,
          net: 45000,
        },
        supplierInvoice: {
          invoice_no: 'INV-APOLLO-8891',
          invoice_date: '2026-11-01',
          due_date: '2026-11-30',
          paid_amount: 0,
          payment_status: 'unpaid',
        },
      },
    });
    testGrnStockDocId = grn.id;

    // Supplier return credit note (available credit)
    const retDoc = await prisma.stockDocument.create({
      data: {
        hospitalId,
        docNo: `RET-${uniq()}`,
        docType: 'return_to_supplier',
        partyId: testSupplierPartyId,
        status: 'posted',
        lines: [],
        totals: {
          gross: 5000,
          net: 5000,
        },
        supplierInvoice: {
          credit_note_no: 'CN-APOLLO-001',
          credit_amount: 5000,
          adjusted_amount: 0,
        },
      },
    });
    testReturnStockDocId = retDoc.id;
  });

  afterAll(async () => {
    await prisma.stockDocument.deleteMany({ where: { hospitalId } });
    await prisma.bankItem.deleteMany({ where: { hospitalId } });
    await prisma.paymentOut.deleteMany({ where: { hospitalId } });
    await prisma.cashLedgerEntry.deleteMany({ where: { hospitalId } });
    await prisma.cashLedger.deleteMany({ where: { hospitalId } });
    await prisma.approval.deleteMany({ where: { hospitalId } });
    await prisma.payerCase.deleteMany({ where: { hospitalId } });
    await prisma.bill.deleteMany({ where: { hospitalId } });
    await prisma.encounter.deleteMany({ where: { hospitalId } });
    await prisma.patient.deleteMany({ where: { hospitalId } });
    await prisma.party.deleteMany({ where: { hospitalId } });
    await prisma.user.deleteMany({ where: { hospitalId, id: { not: adminUserId } } });
    await cleanupHospitalFixture(hospitalId);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 1. RECEIVABLES ENGINE (receivables_view)
  // ───────────────────────────────────────────────────────────────────────────
  describe('Receivables Ledger & Ageing Engine', () => {
    it('aggregates receivables summary across payer types and ageing buckets', async () => {
      const summary = await receivablesService.getReceivablesSummary(hospitalId);

      expect(summary).toBeDefined();
      expect(summary.totalReceivables).toBeGreaterThanOrEqual(55000); // 50000 insurance + 5000 patient
      expect(summary.totalCount).toBeGreaterThanOrEqual(2);
      expect(summary.byPayerType.insurance).toBeGreaterThanOrEqual(50000);
      expect(summary.byPayerType.patient).toBeGreaterThanOrEqual(5000);
      expect(summary.byBucket['0-30']).toBeGreaterThanOrEqual(55000);
    });

    it('lists receivables with filtering by payer type and ageing bucket', async () => {
      const result = await receivablesService.listReceivables(hospitalId, {
        payerType: 'insurance',
        bucket: '0-30',
        page: 1,
        limit: 10,
      });

      expect(result.items.length).toBeGreaterThanOrEqual(1);
      const found = result.items.find((i) => i.ref_id === testPayerCaseId);
      expect(found).toBeDefined();
      expect(found?.payer_name).toBe('HDFC ERGO General Insurance');
      expect(Number(found?.outstanding_balance)).toBe(50000);
    });

    it('dispatches payment reminder log for an outstanding receivable', async () => {
      const reminder = await receivablesService.sendReceivableReminder(
        hospitalId,
        {
          refId: testPayerCaseId,
          refType: 'payer_case',
          reminderType: 'first_reminder',
          channel: 'email',
          recipient: 'claims@hdfcergo.com',
          notes: 'Formal reminder for settled claim dispatch',
        },
        adminUserId
      );

      expect(reminder.success).toBe(true);
      expect(reminder.reminder.refId).toBe(testPayerCaseId);
      expect(reminder.reminder.recipient).toBe('claims@hdfcergo.com');
      expect(reminder.reminder.outstandingBalance).toBe(50000);
    });

    it('requests write-off approval for uncollectible receivable and rejects if exceeds balance', async () => {
      const actor = {
        sub: adminUserId,
        role: 'hospital_admin',
        subRole: 'billing_executive',
        branchId: null,
      };

      // 1. Should reject if requested amount > balance
      await expect(
        receivablesService.requestReceivableWriteOff(
          hospitalId,
          {
            refId: testBillId,
            refType: 'patient_due',
            amount: 10000, // Balance is only 5000
            reason: 'Excess write off attempt',
          },
          actor
        )
      ).rejects.toThrow(/exceeds outstanding balance/i);

      // 2. Should succeed within balance
      const approval = await receivablesService.requestReceivableWriteOff(
        hospitalId,
        {
          refId: testBillId,
          refType: 'patient_due',
          amount: 5000,
          reason: 'Indigent patient waiver approved by Medical Superintendent',
        },
        actor
      );

      expect(approval).toBeDefined();
      expect(approval.approvalType).toBe('write_off');
      expect(Number(approval.amount)).toBe(5000);
      expect(approval.status).toBe('pending');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. PAYABLES & PAYMENTS OUT ENGINE (payments_out)
  // ───────────────────────────────────────────────────────────────────────────
  describe('Disbursements Register (payments_out) & Supplier Payables', () => {
    it('lists outstanding payables from payables_view', async () => {
      const payables = await paymentsOutService.listPayables(hospitalId, {
        payableType: 'supplier_grn',
        page: 1,
        limit: 10,
      });

      expect(payables.items.length).toBeGreaterThanOrEqual(1);
      const grnItem = payables.items.find((p) => p.ref_id === testGrnStockDocId);
      expect(grnItem).toBeDefined();
      expect(grnItem?.payee_name).toBe('Apollo Pharmacy Wholesale Ltd');
      expect(Number(grnItem?.balance_due)).toBe(45000);
    });

    it('retrieves supplier payable summary with available return credit notes', async () => {
      const summary = await paymentsOutService.getSupplierPayablesWithCreditNotes(
        hospitalId,
        testSupplierPartyId
      );

      expect(summary.supplier.name).toBe('Apollo Pharmacy Wholesale Ltd');
      expect(summary.summary.totalPayable).toBe(45000);
      expect(summary.summary.totalAvailableCredit).toBe(5000);
      expect(summary.summary.netPayable).toBe(40000); // 45000 - 5000
      expect(summary.pendingGrns).toHaveLength(1);
      expect(summary.availableCredits).toHaveLength(1);
    });

    it('enforces Income Tax Act Sec 40A(3) cash limit restriction (> ₹10,000 cash rejected)', async () => {
      const actor = {
        sub: adminUserId,
        role: 'hospital_admin',
        subRole: 'cashier',
        branchId: null,
      };

      await expect(
        paymentsOutService.createPaymentOut(
          hospitalId,
          {
            payeeType: 'supplier',
            payeePartyId: testSupplierPartyId,
            statement: {},
            gross: 15000,
            tdsAmount: 0,
            net: 15000, // Exceeds 10,000 cash limit
            mode: 'cash',
            notes: 'Attempted cash payout above ceiling',
          },
          actor
        )
      ).rejects.toThrow(/Section 40A\(3\)/i);
    });

    it('creates supplier disbursement voucher within limit -> auto-approved', async () => {
      const actor = {
        sub: adminUserId,
        role: 'hospital_admin',
        subRole: 'finance_manager', // 100,000 limit
        branchId: null,
      };

      const voucher = await paymentsOutService.createPaymentOut(
        hospitalId,
        {
          payeeType: 'supplier',
          payeePartyId: testSupplierPartyId,
          statement: {
            invoices: [
              {
                stockDocumentId: testGrnStockDocId,
                invoiceNo: 'INV-APOLLO-8891',
                amount: 45000,
                creditAdjusted: 5000,
                payableAmount: 40000,
              },
            ],
          },
          gross: 40000,
          tdsSection: '194Q',
          tdsAmount: 40, // 0.1% TDS on goods
          net: 39960,
          mode: 'bank_transfer',
          bankAccountCode: 'HDFC-MAIN',
          notes: 'Settlement of GRN INV-APOLLO-8891 less credit note',
        },
        actor
      );

      expect(voucher).toBeDefined();
      expect(voucher.voucherNo).toBeDefined();
      expect(voucher.status).toBe('approved'); // Auto-approved because 39960 <= 100000
      expect(voucher.approvalId).toBeNull();
      testPaymentOutId = voucher.id;
    });

    it('creates high-value disbursement exceeding user limit -> pending_approval', async () => {
      const cashierActor = {
        sub: adminUserId,
        role: 'hospital_admin',
        subRole: 'cashier', // Limit is 10,000
        branchId: null,
      };

      const voucher = await paymentsOutService.createPaymentOut(
        hospitalId,
        {
          payeeType: 'other',
          statement: {},
          gross: 85000,
          tdsAmount: 0,
          net: 85000,
          mode: 'bank_transfer',
          bankAccountCode: 'HDFC-MAIN',
          notes: 'Hospital biomedical equipment AMC annual advance',
        },
        cashierActor
      );

      expect(voucher.status).toBe('pending_approval');
      expect(voucher.approvalId).toBeDefined();
      highValuePaymentOutId = voucher.id;
    });

    it('enforces separation of duties (creator cannot approve own payment voucher)', async () => {
      const creatorActor = {
        sub: adminUserId,
        role: 'hospital_admin',
        subRole: 'finance_manager',
        branchId: null,
      };

      await expect(
        paymentsOutService.approvePaymentOut(
          hospitalId,
          highValuePaymentOutId,
          { decision: 'approved', remarks: 'Self approval attempt' },
          creatorActor
        )
      ).rejects.toThrow(/Separation of duties/i);
    });

    it('approves high-value voucher by independent supervisor', async () => {
      const supervisorActor = {
        sub: supervisorUserId,
        role: 'hospital_admin',
        subRole: 'finance_manager',
        branchId: null,
      };

      const approved = await paymentsOutService.approvePaymentOut(
        hospitalId,
        highValuePaymentOutId,
        { decision: 'approved', remarks: 'Approved after verification of AMC contract' },
        supervisorActor
      );

      expect(approved.status).toBe('approved');
    });

    it('executes electronic bank payout with UTR reference, updates supplier GRN, and records bank_item', async () => {
      const actor = {
        sub: adminUserId,
        role: 'hospital_admin',
        subRole: 'finance_manager',
        branchId: null,
      };

      const paidDate = new Date().toISOString().slice(0, 10);
      const executed = await paymentsOutService.executePaymentOut(
        hospitalId,
        testPaymentOutId,
        {
          mode: 'bank_transfer',
          bankAccountCode: 'HDFC-MAIN',
          reference: 'UTR-HDFC-NEFT-88992211',
          paidOn: paidDate,
          notes: 'Bank NEFT remittance completed',
        },
        actor
      );

      expect(executed.status).toBe('paid');
      expect(executed.reference).toBe('UTR-HDFC-NEFT-88992211');

      // 1. Verify supplier GRN invoice was marked paid
      const updatedGrn = await prisma.stockDocument.findUnique({
        where: { id: testGrnStockDocId },
      });
      const inv = updatedGrn?.supplierInvoice as any;
      expect(inv.payment_status).toBe('paid');
      expect(inv.utr).toBe('UTR-HDFC-NEFT-88992211');

      // 2. Verify bank_items entry was created
      const bankItem = await prisma.bankItem.findFirst({
        where: { hospitalId, reference: 'UTR-HDFC-NEFT-88992211' },
      });
      expect(bankItem).toBeDefined();
      expect(Number(bankItem?.amount)).toBe(-39960);
      expect(bankItem?.status).toBe('cleared');
    });

    it('executes petty cash disbursement and creates expenditure in open daily main cash ledger', async () => {
      const todayStr = new Date().toISOString().slice(0, 10);

      // Open main ledger for today
      await mainLedgerService.openMainLedger(
        hospitalId,
        { date: todayStr, openingCounted: 20000 },
        adminUserId
      );

      const actor = {
        sub: adminUserId,
        role: 'hospital_admin',
        subRole: 'cashier',
        branchId: null,
      };

      // Create a small cash voucher (e.g. ₹3,500 ambulance emergency fuel)
      const cashVoucher = await paymentsOutService.createPaymentOut(
        hospitalId,
        {
          payeeType: 'other',
          statement: {},
          gross: 3500,
          tdsAmount: 0,
          net: 3500,
          mode: 'cash',
          notes: 'Emergency ambulance fuel diesel reimbursement',
        },
        actor
      );

      const executed = await paymentsOutService.executePaymentOut(
        hospitalId,
        cashVoucher.id,
        {
          mode: 'cash',
          reference: 'CASH-PAID-SAFE',
          paidOn: todayStr,
        },
        actor
      );

      expect(executed.status).toBe('paid');
      expect(executed.cashLedgerEntryId).toBeDefined();

      // Verify entry exists in main cash ledger
      const cashEntry = await prisma.cashLedgerEntry.findUnique({
        where: { id: executed.cashLedgerEntryId! },
      });
      expect(cashEntry?.entryType).toBe('petty_cash');
      expect(cashEntry?.direction).toBe('out');
      expect(Number(cashEntry?.amount)).toBe(3500);
    });

    it('imports monthly salary payroll batch with employee line items and TDS under Sec 192', async () => {
      const actor = {
        sub: adminUserId,
        role: 'hospital_admin',
        subRole: 'finance_manager',
        branchId: null,
      };

      const salaryBatch = await paymentsOutService.importSalaryBatch(
        hospitalId,
        {
          periodFrom: '2026-11-01',
          periodTo: '2026-11-30',
          bankAccountCode: 'HDFC-SALARY',
          employees: [
            {
              employeeCode: 'EMP-001',
              employeeName: 'Dr. Suresh Rao',
              department: 'Cardiology',
              grossSalary: 120000,
              deductions: 5000,
              tds: 15000,
              netSalary: 100000,
              bankAccountMasked: 'XXXXXX1234',
              ifsc: 'HDFC0001234',
            },
            {
              employeeCode: 'EMP-002',
              employeeName: 'Nurse Mary Grace',
              department: 'ICU',
              grossSalary: 45000,
              deductions: 2000,
              tds: 1000,
              netSalary: 42000,
              bankAccountMasked: 'XXXXXX5678',
              ifsc: 'SBIN0004321',
            },
          ],
        },
        actor
      );

      expect(salaryBatch).toBeDefined();
      expect(salaryBatch.payeeType).toBe('salary_batch');
      expect(Number(salaryBatch.gross)).toBe(165000);
      expect(Number(salaryBatch.tdsAmount)).toBe(16000);
      expect(Number(salaryBatch.net)).toBe(142000);
      expect(salaryBatch.tdsSection).toBe('192');

      const stmt = salaryBatch.statement as any;
      expect(stmt.batchSize).toBe(2);
      expect(stmt.summary.totalNet).toBe(142000);
    });

    it('generates downloadable formal payment voucher PDF with signatures', async () => {
      const pdfBuffer = await paymentsOutService.generatePaymentVoucherPdf(
        hospitalId,
        testPaymentOutId
      );

      expect(pdfBuffer).toBeInstanceOf(Buffer);
      expect(pdfBuffer.length).toBeGreaterThan(500);
      expect(pdfBuffer.toString('utf8', 0, 5)).toBe('%PDF-');
    });

    it('retrieves payment voucher by ID and lists payments out with filtering and pagination', async () => {
      // 1. Get by ID
      const voucher = await paymentsOutService.getPaymentOutById(hospitalId, testPaymentOutId);
      expect(voucher).toBeDefined();
      expect(voucher.id).toBe(testPaymentOutId);
      expect(voucher.payeeParty?.id).toBe(testSupplierPartyId);

      // 2. List payments out
      const list = await paymentsOutService.listPaymentsOut(hospitalId, {
        payeeType: 'supplier',
        status: 'paid',
        page: 1,
        limit: 10,
      });

      expect(list.items).toBeDefined();
      expect(list.items.length).toBeGreaterThanOrEqual(1);
      const found = list.items.find((item) => item.id === testPaymentOutId);
      expect(found).toBeDefined();
      expect(found?.payeeParty?.name).toBe('Apollo Pharmacy Wholesale Ltd');
      expect(list.pagination.total).toBeGreaterThanOrEqual(1);
    });

    it('rejects a pending disbursement voucher and marks status as cancelled', async () => {
      const actor = {
        sub: adminUserId,
        role: 'hospital_admin',
        subRole: 'cashier',
        branchId: null,
      };

      // Create a voucher exceeding cashier limit -> pending_approval
      const pendingVoucher = await paymentsOutService.createPaymentOut(
        hospitalId,
        {
          payeeType: 'partner',
          statement: {},
          gross: 50000,
          tdsAmount: 5000,
          net: 45000,
          mode: 'bank_transfer',
          notes: 'Equipment maintenance advance payment',
        },
        actor
      );

      expect(pendingVoucher.status).toBe('pending_approval');

      const supervisorActor = {
        sub: supervisorUserId,
        role: 'hospital_admin',
        subRole: 'finance_manager',
        branchId: null,
      };

      const rejected = await paymentsOutService.approvePaymentOut(
        hospitalId,
        pendingVoucher.id,
        { decision: 'rejected', remarks: 'Maintenance contract not yet finalized by procurement' },
        supervisorActor
      );

      expect(rejected.status).toBe('cancelled');

      // Verify approval record is marked rejected
      const approval = await prisma.approval.findUnique({
        where: { id: rejected.approvalId! },
      });
      expect(approval?.status).toBe('rejected');
      expect(approval?.decisionComment).toBe('Maintenance contract not yet finalized by procurement');
    });
  });
});
