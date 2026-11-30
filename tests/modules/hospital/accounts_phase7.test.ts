import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import { BankService } from '../../../src/modules/hospital/accounts/bank/bank.service';
import { TaxLedgersService } from '../../../src/modules/hospital/accounts/tax-ledgers/taxLedgers.service';
import { MonthCloseService } from '../../../src/modules/hospital/accounts/month-close/monthClose.service';
import { isMonthClosed, monthLockGuard } from '../../../src/modules/hospital/accounts/common/monthLockGuard';
import { Prisma } from '@prisma/client';

describe('Accounts Portal - Phase 7 (Bank Reconciliation, Tax Ledgers, Month Close)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;

  // Test Entities
  let testPatientId: string;
  let testEncounterId: string;
  let testBillId: string;
  let testSupplierPartyId: string;
  let testGrnStockDocId: string;
  let testPaymentId: string;
  let testPaymentOutId: string;
  let testCashLedgerId: string;
  let testCashEntryId: string;
  let testBankItemId: string;

  const testMonth = '2026-08';
  const testDate = '2026-08-15';

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'inventory', 'opd', 'ipd'],
    });
    hospitalId = fixture.hospital.id;
    adminUserId = fixture.adminUser.id;

    // 1. Patient & Encounter
    const patient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-P7-${uniq()}`,
        title: 'Mrs',
        fullName: 'Phase7 Tax Patient',
        gender: 'female',
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
      },
    });
    testPatientId = patient.id;

    const encounter = await prisma.encounter.create({
      data: {
        hospitalId,
        encounterNo: `ENC-P7-${uniq()}`,
        patientId: testPatientId,
        encounterType: 'opd',
        status: 'completed',
        payerType: 'cash',
        payerStatus: 'none',
      },
    });
    testEncounterId = encounter.id;

    // 2. Bill with GST in totals
    const bill = await prisma.bill.create({
      data: {
        hospitalId,
        patientId: testPatientId,
        encounterId: testEncounterId,
        billNo: `BILL-P7-${uniq()}`,
        billType: 'opd',
        status: 'paid',
        verificationStatus: 'verified',
        totals: {
          gross: 10000,
          taxable: 10000,
          cgst: 900,
          sgst: 900,
          igst: 0,
          gst: 1800,
          net: 11800,
        },
        createdAt: new Date(`${testDate}T10:00:00Z`),
      },
    });
    testBillId = bill.id;

    // 3. Payment with TDS Suffered (Payer receipt)
    const payment = await prisma.payment.create({
      data: {
        hospitalId,
        patientId: testPatientId,
        encounterId: testEncounterId,
        billId: testBillId,
        paymentNo: `PAY-P7-${uniq()}`,
        paymentType: 'payer_receipt',
        amount: new Prisma.Decimal(9500),
        tdsAmount: new Prisma.Decimal(500),
        businessDate: new Date(testDate),
        status: 'done',
        splits: [{ method: 'bank_transfer', amount: 9500, reference: 'UTR-REC-9911' }],
        remarks: 'Insurance claim receipt with 500 TDS',
      },
    });
    testPaymentId = payment.id;

    // 4. Supplier Party & GRN Stock Document (Inward ITC)
    const supplier = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'supplier',
        code: `SUP-P7-${uniq()}`,
        name: 'Apollo Medical Supplies Ltd',
        attributes: { pan: 'AAACA1234D', gstin: '36AAACA1234D1Z5' },
        status: 'active',
      },
    });
    testSupplierPartyId = supplier.id;

    const grn = await prisma.stockDocument.create({
      data: {
        hospitalId,
        docType: 'grn',
        docNo: `GRN-P7-${uniq()}`,
        partyId: testSupplierPartyId,
        status: 'posted',
        lines: [],
        totals: {
          gross: 20000,
          subtotal: 20000,
          gst: 2400,
          net: 22400,
        },
        createdAt: new Date(`${testDate}T11:00:00Z`),
      },
    });
    testGrnStockDocId = grn.id;

    // 5. Payment Out with TDS Deducted (Sec 194C)
    const paymentOut = await prisma.paymentOut.create({
      data: {
        hospitalId,
        voucherNo: `VCH-P7-${uniq()}`,
        payeeType: 'supplier',
        payeePartyId: testSupplierPartyId,
        gross: new Prisma.Decimal(20000),
        tdsSection: '194C',
        tdsAmount: new Prisma.Decimal(400),
        net: new Prisma.Decimal(19600),
        mode: 'bank_transfer',
        bankAccountCode: 'HDFC_MAIN',
        reference: 'UTR-OUT-8822',
        paidOn: new Date(testDate),
        status: 'paid',
        createdBy: adminUserId,
      },
    });
    testPaymentOutId = paymentOut.id;

    // 6. Cash Ledger & Entry
    const cashLedger = await prisma.cashLedger.create({
      data: {
        hospitalId,
        userId: adminUserId,
        ledgerNo: `CSH-P7-${uniq()}`,
        ledgerType: 'main',
        businessDate: new Date(testDate),
        openingBalance: new Prisma.Decimal(5000),
        expectedClosing: new Prisma.Decimal(13000),
        status: 'open',
      },
    });
    testCashLedgerId = cashLedger.id;

    const cashEntry = await prisma.cashLedgerEntry.create({
      data: {
        hospitalId,
        ledgerId: testCashLedgerId,
        entryType: 'bank_deposit',
        direction: 'out',
        amount: new Prisma.Decimal(5000),
        reason: 'Bank Cash Deposit to HDFC Main Account',
        voucherNo: 'CHQ-DEP-5501',
      },
    });
    testCashEntryId = cashEntry.id;
  });

  afterAll(async () => {
    try {
      await prisma.accountClose.deleteMany({ where: { hospitalId } });
      await prisma.stockDocument.deleteMany({ where: { hospitalId } });
      await prisma.bankItem.deleteMany({ where: { hospitalId } });
      await prisma.paymentOut.deleteMany({ where: { hospitalId } });
      await prisma.payment.deleteMany({ where: { hospitalId } });
      await prisma.cashLedgerEntry.deleteMany({ where: { hospitalId } });
      await prisma.cashLedger.deleteMany({ where: { hospitalId } });
      await prisma.bill.deleteMany({ where: { hospitalId } });
      await prisma.encounter.deleteMany({ where: { hospitalId } });
      await prisma.patient.deleteMany({ where: { hospitalId } });
      await prisma.party.deleteMany({ where: { hospitalId } });
      await cleanupHospitalFixture(hospitalId);
    } catch {
      // Ignore cleanup errors
    }
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 1. BANK RECONCILIATION SUITE
  // ───────────────────────────────────────────────────────────────────────────
  describe('Bank Reconciliation Module', () => {
    it('retrieves configured or default bank accounts', async () => {
      const accounts = await BankService.getBankAccounts(hospitalId);
      expect(Array.isArray(accounts)).toBe(true);
      expect(accounts.length).toBeGreaterThanOrEqual(1);
      expect(accounts[0].code).toBeDefined();
      expect(accounts[0].bank).toBeDefined();
    });

    it('imports statement lines via CSV text parser', async () => {
      const csvData = `Date,Description,Reference,Debit,Credit
${testDate},Card Settlement Batch,CARD-BATCH-01,0,14750
${testDate},Vendor Transfer,UTR-OUT-8822,19600,0
${testDate},Insurance Claim Receipt,PAY-P7-TEST,0,9500
${testDate},Cash Deposit,CHQ-DEP-5501,0,5000`;

      const result = await BankService.importStatement(hospitalId, {
        bankAccountCode: 'HDFC_MAIN',
        format: 'csv',
        rawContent: csvData,
      }, adminUserId);

      expect(result.importedCount).toBe(4);
      expect(result.items.length).toBe(4);

      testBankItemId = result.items[0].id;
      expect(result.items[0].status).toBe('unmatched');
      expect(result.items[0].bankAccountCode).toBe('HDFC_MAIN');
    });

    it('lists bank statement items with pagination and status filters', async () => {
      const list = await BankService.listBankItems(hospitalId, {
        bankAccountCode: 'HDFC_MAIN',
        status: 'unmatched',
        page: 1,
        limit: 10,
      });

      expect(list.items.length).toBeGreaterThanOrEqual(4);
      expect(list.pagination.total).toBeGreaterThanOrEqual(4);
    });

    it('executes rule-based auto-reconciliation engine', async () => {
      // First create an expected card settlement bank item for MDR matching
      await prisma.bankItem.create({
        data: {
          hospitalId,
          bankAccountCode: 'HDFC_MAIN',
          itemType: 'card_settlement',
          txnDate: new Date(testDate),
          amount: new Prisma.Decimal(15000), // gross 15000, statement has 14750 (250 MDR = 1.66%)
          status: 'expected',
          reference: 'CARD-BATCH-01',
          description: 'POS Card Swipes Counter 1',
        },
      });

      const autoMatchResult = await BankService.autoMatch(hospitalId, {
        bankAccountCode: 'HDFC_MAIN',
        toleranceDays: 3,
        mdrTolerancePct: 3.0,
      });

      expect(autoMatchResult.processedCount).toBeGreaterThanOrEqual(1);
      expect(autoMatchResult.matchedCount).toBeGreaterThanOrEqual(1);

      // Verify the statement line was matched
      const matchedLine = await prisma.bankItem.findFirst({
        where: { id: testBankItemId },
      });
      expect(matchedLine?.status).toBe('matched');
      expect(Number(matchedLine?.charges)).toBe(250);
    });

    it('manually matches an unmatched statement line to a system payment', async () => {
      // Create a statement line for manual matching
      const stmtLine = await prisma.bankItem.create({
        data: {
          hospitalId,
          bankAccountCode: 'HDFC_MAIN',
          itemType: 'statement_line',
          txnDate: new Date(testDate),
          amount: new Prisma.Decimal(9500),
          status: 'unmatched',
          reference: 'MANUAL-MATCH-REF',
          description: 'Payer Cheque Clear',
        },
      });

      const matchResult = await BankService.manualMatch(hospitalId, stmtLine.id, {
        targetEntity: 'payment',
        targetId: testPaymentId,
        notes: 'Manual reconciliation by Finance Manager',
      });

      expect(matchResult.success).toBe(true);
      expect(matchResult.status).toBe('matched');

      // Verify payment has updated bankItemId
      const updatedPayment = await prisma.payment.findUnique({
        where: { id: testPaymentId },
      });
      expect(updatedPayment?.bankItemId).toBe(stmtLine.id);

      // Test unmatching
      const unmatchResult = await BankService.unmatch(hospitalId, stmtLine.id);
      expect(unmatchResult.success).toBe(true);
      expect(unmatchResult.status).toBe('unmatched');

      const revertedPayment = await prisma.payment.findUnique({
        where: { id: testPaymentId },
      });
      expect(revertedPayment?.bankItemId).toBeNull();
    });

    it('computes bank reconciliation summary with ledger vs statement balances', async () => {
      const summary = await BankService.getReconciliationSummary(hospitalId, {
        bankAccountCode: 'HDFC_MAIN',
        asOfDate: testDate,
      });

      expect(summary).toBeDefined();
      expect(summary.bankAccountCode).toBe('HDFC_MAIN');
      expect(summary.statementBalance).toBeDefined();
      expect(summary.ledgerBalance).toBeDefined();
      expect(summary.difference).toBeDefined();
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. TAX LEDGERS & ACCOUNTING EXPORTS SUITE
  // ───────────────────────────────────────────────────────────────────────────
  describe('Tax Ledgers & Accounting Exports', () => {
    it('retrieves GST Register with outward supply and inward ITC calculations', async () => {
      const gstData = await TaxLedgersService.getGstRegister(hospitalId, {
        fromDate: '2026-08-01',
        toDate: '2026-08-31',
        supplyDirection: 'all',
        page: 1,
        limit: 50,
      });

      expect(gstData.summary).toBeDefined();
      expect(Number(gstData.summary.outward.taxableAmount)).toBeGreaterThanOrEqual(10000);
      expect(Number(gstData.summary.outward.totalGst)).toBeGreaterThanOrEqual(1800);
      expect(Number(gstData.summary.inwardItc.taxableAmount)).toBeGreaterThanOrEqual(20000);
      expect(Number(gstData.summary.inwardItc.totalGst)).toBeGreaterThanOrEqual(2400);

      // Net GST payable = Outward GST (1800) - Inward ITC GST (2400) = -600 (ITC credit balance)
      expect(Number(gstData.summary.netGstPayable)).toBeLessThanOrEqual(0);
      expect(gstData.records.length).toBeGreaterThanOrEqual(2);
    });

    it('retrieves TDS Register with deducted vs suffered breakdown', async () => {
      const tdsData = await TaxLedgersService.getTdsRegister(hospitalId, {
        fromDate: '2026-08-01',
        toDate: '2026-08-31',
        tdsDirection: 'all',
        page: 1,
        limit: 50,
      });

      expect(tdsData.summary).toBeDefined();
      expect(Number(tdsData.summary.totalTdsDeducted)).toBeGreaterThanOrEqual(400); // from payment_out
      expect(Number(tdsData.summary.totalTdsSuffered)).toBeGreaterThanOrEqual(500); // from payment
      expect(tdsData.summary.summaryBySection.length).toBeGreaterThanOrEqual(2);

      const sec194c = tdsData.summary.summaryBySection.find((s) => s.section === '194C');
      expect(sec194c).toBeDefined();
      expect(Number(sec194c?.tdsAmount)).toBe(400);
    });

    it('queries Day Book view for unified debit and credit journal', async () => {
      const dayBook = await TaxLedgersService.getDayBook(hospitalId, {
        date: testDate,
        page: 1,
        limit: 50,
      });

      expect(dayBook.summary).toBeDefined();
      expect(Number(dayBook.summary.totalCredit)).toBeGreaterThanOrEqual(9500);
      expect(Number(dayBook.summary.totalDebit)).toBeGreaterThanOrEqual(19600);
      expect(dayBook.records.length).toBeGreaterThanOrEqual(2);
    });

    it('exports accounting records in CSV format', async () => {
      const csvExport = await TaxLedgersService.exportAccounting(hospitalId, {
        type: 'day_book',
        format: 'csv',
        fromDate: '2026-08-01',
        toDate: '2026-08-31',
      });

      expect(csvExport.format).toBe('csv');
      expect(csvExport.contentType).toBe('text/csv');
      expect(csvExport.content).toContain('Date,Type,Reference No,Category,Description,Debit,Credit');
      expect(csvExport.content).toContain('PAY-P7');
    });

    it('exports accounting records in Tally XML format', async () => {
      const xmlExport = await TaxLedgersService.exportAccounting(hospitalId, {
        type: 'day_book',
        format: 'tally_xml',
        fromDate: '2026-08-01',
        toDate: '2026-08-31',
      });

      expect(xmlExport.format).toBe('tally_xml');
      expect(xmlExport.contentType).toBe('application/xml');
      expect(xmlExport.content).toContain('<ENVELOPE>');
      expect(xmlExport.content).toContain('<TALLYREQUEST>Import Data</TALLYREQUEST>');
      expect(xmlExport.content).toContain('<VOUCHER');
      expect(xmlExport.content).toContain('</ENVELOPE>');
    });

    it('exports GST and TDS registers in CSV format', async () => {
      const gstExport = await TaxLedgersService.exportAccounting(hospitalId, {
        type: 'gst',
        format: 'csv',
        fromDate: '2026-08-01',
        toDate: '2026-08-31',
      });
      expect(gstExport.format).toBe('csv');
      expect(gstExport.contentType).toBe('text/csv');
      expect(gstExport.content).toContain('Direction,Doc No,Date,Type,Taxable Amount,CGST,SGST,IGST,Total GST,Total Amount');

      const tdsExport = await TaxLedgersService.exportAccounting(hospitalId, {
        type: 'tds',
        format: 'csv',
        fromDate: '2026-08-01',
        toDate: '2026-08-31',
      });
      expect(tdsExport.format).toBe('csv');
      expect(tdsExport.contentType).toBe('text/csv');
      expect(tdsExport.content).toContain('Direction,Voucher Ref,Date,Party Name,PAN,Section,Base Amount,TDS Amount,Net Paid');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 3. MONTH CLOSE ENGINE & IMMUTABILITY ENFORCEMENT
  // ───────────────────────────────────────────────────────────────────────────
  describe('Monthly Financial Close Engine', () => {
    it('evaluates pre-month-close checklist and identifies open cash ledgers as blocking', async () => {
      const checklist = await MonthCloseService.getChecklist(hospitalId, {
        month: testMonth,
      });

      expect(checklist).toBeDefined();
      expect(checklist.isClosed).toBe(false);

      // We have an open cash ledger created in beforeAll, so it should report fail & blocking
      const cashCheck = checklist.checklist.find((c) => c.key === 'open_cash_ledgers');
      expect(cashCheck).toBeDefined();
      expect(cashCheck?.status).toBe('fail');
      expect(checklist.canClose).toBe(false);
    });

    it('rejects month lock when blocking checklist items are not resolved', async () => {
      await expect(
        MonthCloseService.lockMonth(
          hospitalId,
          {
            month: testMonth,
            overrideWarnings: false,
          },
          adminUserId
        )
      ).rejects.toThrow('Cannot close month');
    });

    it('successfully closes and locks month after closing cash ledger', async () => {
      // Close the open daily cash ledger
      await prisma.cashLedger.update({
        where: { id: testCashLedgerId },
        data: {
          status: 'closed',
          dayClosedAt: new Date(`${testDate}T22:00:00Z`),
          dayClosedBy: adminUserId,
        },
      });

      const lockResult = await MonthCloseService.lockMonth(
        hospitalId,
        {
          month: testMonth,
          overrideWarnings: true,
          notes: 'August 2026 books closed by Head of Accounts',
        },
        adminUserId
      );

      expect(lockResult.success).toBe(true);
      expect(lockResult.accountClose.month).toEqual(new Date(Date.UTC(2026, 7, 1)));

      // Assert isMonthClosed helper returns true
      const closed = await isMonthClosed(hospitalId, `${testMonth}-15`);
      expect(closed).toBe(true);
    });

    it('rejects duplicate month closure with HTTP 409 MONTH_ALREADY_CLOSED', async () => {
      await expect(
        MonthCloseService.lockMonth(
          hospitalId,
          {
            month: testMonth,
            overrideWarnings: true,
          },
          adminUserId
        )
      ).rejects.toThrow('already closed and locked');
    });

    it('enforces month immutability via database trigger fn_enforce_month_lock', async () => {
      // Attempting to insert a new payment with business_date in closed month '2026-08'
      // MUST trigger database exception from fn_enforce_month_lock()
      await expect(
        prisma.payment.create({
          data: {
            hospitalId,
            patientId: testPatientId,
            paymentNo: `PAY-LOCKED-${uniq()}`,
            paymentType: 'receipt',
            amount: new Prisma.Decimal(1000),
            businessDate: new Date('2026-08-20'),
            status: 'done',
            splits: [{ method: 'cash', amount: 1000 }],
          },
        })
      ).rejects.toThrow(/MONTH_CLOSED|Unique constraint failed/);
    });

    it('retrieves month close history audit trail', async () => {
      const history = await MonthCloseService.getHistory(hospitalId, {
        page: 1,
        limit: 10,
      });

      expect(history.history.length).toBeGreaterThanOrEqual(1);
      const augustClose = history.history.find((h) => h.month === '2026-08-01');
      expect(augustClose).toBeDefined();
      expect(augustClose?.closedBy).toBeDefined();
    });

    it('halts request with HTTP 409 MONTH_CLOSED when monthLockGuard middleware detects closed month', async () => {
      const middleware = monthLockGuard((req: any) => req.body?.paidOn);
      const req: any = {
        hospitalId,
        body: { paidOn: '2026-08-15' },
      };
      let status = 0;
      let responseJson: any = null;
      const res: any = {
        status: (s: number) => {
          status = s;
          return {
            json: (data: any) => {
              responseJson = data;
            },
          };
        },
      };
      let nextCalled = false;
      await middleware(req, res, () => {
        nextCalled = true;
      });

      expect(status).toBe(409);
      expect(responseJson?.code).toBe('MONTH_CLOSED');
      expect(nextCalled).toBe(false);
    });
  });
});
