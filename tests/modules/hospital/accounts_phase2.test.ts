import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import * as verificationService from '../../../src/modules/hospital/accounts/verification/verification.service';
import * as mainLedgerService from '../../../src/modules/hospital/accounts/main-ledger/mainLedger.service';

describe('Accounts Portal - Phase 2 (Bill Verification & Main Cash Ledger)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;
  let counterLocationId: string;
  let testPatientId: string;
  let testEncounterId: string;
  let testBillId: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd'],
    });
    hospitalId = fixture.hospital.id;
    adminUserId = fixture.adminUser.id;

    // 1. Create Counter
    const counter = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'counter',
        code: `CTR-${uniq()}`,
        name: 'Accounts Main Cash Desk',
        status: 'active',
      },
    });
    counterLocationId = counter.id;

    // 2. Create Patient & Encounter
    const patient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-${uniq()}`,
        title: 'Mr',
        fullName: 'Ramesh Kumar',
        gender: 'male',
        mobile: '9876543210',
      },
    });
    testPatientId = patient.id;

    const encounter = await prisma.encounter.create({
      data: {
        hospitalId,
        encounterNo: `ENC-${uniq()}`,
        encounterType: 'opd',
        patientId: testPatientId,
        status: 'open',
      },
    });
    testEncounterId = encounter.id;

    // 3. Create Sample Bill & Charges
    const bill = await prisma.bill.create({
      data: {
        hospitalId,
        billNo: `BILL-${uniq()}`,
        billType: 'opd',
        patientId: testPatientId,
        encounterId: testEncounterId,
        counterId: counterLocationId,
        totals: {
          gross: 1200,
          discount: 200,
          net: 1000,
          paid: 1000,
          balance: 0,
        },
        status: 'paid',
        verificationStatus: 'pending',
        createdBy: adminUserId,
      },
    });
    testBillId = bill.id;

    await prisma.charge.create({
      data: {
        hospitalId,
        patientId: testPatientId,
        encounterId: testEncounterId,
        billId: bill.id,
        sourceType: 'consultation',
        serviceCode: 'OPD_GEN',
        serviceName: 'General Consultation',
        serviceDate: new Date(),
        qty: 1,
        rate: 1200,
        gross: 1200,
        discount: 200,
        net: 1000,
        patientShare: 1000,
        status: 'billed',
      },
    });
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id);
    }
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 1. BILL VERIFICATION TESTS
  // ───────────────────────────────────────────────────────────────────────────
  describe('Bill Verification Engine', () => {
    it('lists bills with verification status filter', async () => {
      const res = await verificationService.listBillsForVerification(hospitalId, {
        verification: 'pending',
      });
      expect(res.bills.length).toBeGreaterThanOrEqual(1);
      const found = res.bills.find((b) => b.id === testBillId);
      expect(found).toBeDefined();
      expect(found?.verificationStatus).toBe('pending');
    });

    it('fetches bill detail and inspects audit checks', async () => {
      const detail = await verificationService.getBillVerificationDetail(hospitalId, testBillId);
      expect(detail.bill).toBeDefined();
      expect(detail.bill.billNo).toBeDefined();
      expect(Array.isArray(detail.checks)).toBe(true);
    });

    it('verifies a single bill and stamps verification metadata', async () => {
      const verified = await verificationService.verifyBill(hospitalId, testBillId, adminUserId);
      expect(verified.verificationStatus).toBe('verified');
      expect((verified.verification as any)?.verified).toBe(true);
      expect((verified.verification as any)?.verified_by).toBe(adminUserId);
    });

    it('flags a bill with a mandatory reason for counter correction', async () => {
      const flagged = await verificationService.flagBill(hospitalId, testBillId, 'Tariff code mismatch', adminUserId);
      expect(flagged.verificationStatus).toBe('flagged');
      expect((flagged.verification as any)?.flagged).toBe(true);
      expect((flagged.verification as any)?.flag_reason).toBe('Tariff code mismatch');
    });

    it('resolves a flagged bill after review or counter correction', async () => {
      const resolved = await verificationService.resolveFlag(hospitalId, testBillId, 'Correction verified with counter cashier', adminUserId);
      expect(resolved.verificationStatus).toBe('verified');
      expect((resolved.verification as any)?.flagged).toBe(false);
      expect((resolved.verification as any)?.resolved).toBe(true);
      expect((resolved.verification as any)?.resolved_reason).toBe('Correction verified with counter cashier');
    });

    it('verifies batch of bills in one atomic operation', async () => {
      const bill2 = await prisma.bill.create({
        data: {
          hospitalId,
          billNo: `BILL-${uniq()}`,
          billType: 'opd',
          patientId: testPatientId,
          encounterId: testEncounterId,
          totals: { gross: 500, net: 500, paid: 500, balance: 0 },
          status: 'paid',
          verificationStatus: 'pending',
          createdBy: adminUserId,
        },
      });

      const res = await verificationService.verifyBatch(hospitalId, [testBillId, bill2.id], adminUserId);
      expect(res.verifiedCount).toBe(2);

      const updated = await prisma.bill.findUnique({ where: { id: bill2.id } });
      expect(updated?.verificationStatus).toBe('verified');
    });

    it('runs audit checks across day bills to detect rate and discount irregularities', async () => {
      const todayStr = new Date().toISOString().split('T')[0];
      const auditResult = await verificationService.runBillAuditChecks(hospitalId, todayStr);
      expect(auditResult.totalBillsAudited).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(auditResult.issues)).toBe(true);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. MAIN CASH LEDGER TESTS
  // ───────────────────────────────────────────────────────────────────────────
  describe('Main Cash Ledger Engine', () => {
    let mainLedgerId: string;
    const testDate = new Date().toISOString().split('T')[0];

    it('opens daily main cash ledger with opening counted cash', async () => {
      const ledger = await mainLedgerService.openMainLedger(
        hospitalId,
        {
          date: testDate,
          openingCounted: 15000,
          openingDenoms: { '500': 30 },
        },
        adminUserId
      );

      expect(ledger).toBeDefined();
      expect(ledger.ledgerType).toBe('main');
      expect(Number(ledger.openingBalance)).toBe(15000);
      expect(ledger.status).toBe('open');
      mainLedgerId = ledger.id;
    });

    it('prevents opening a duplicate main cash ledger for the same branch and date (409)', async () => {
      await expect(
        mainLedgerService.openMainLedger(
          hospitalId,
          {
            date: testDate,
            openingCounted: 10000,
          },
          adminUserId
        )
      ).rejects.toThrow(/already exists/i);
    });

    it('retrieves main ledger live summary and calculations', async () => {
      const ledgerData = await mainLedgerService.getMainLedger(hospitalId, undefined, testDate);
      expect(ledgerData.exists).toBe(true);
      expect(ledgerData.summary!.openingBalance).toBe(15000);
      expect(ledgerData.summary!.expectedCashInSafe).toBe(15000);
    });

    it('receives shift cash handover from a closed counter ledger', async () => {
      // Create and close a counter cash drawer
      const counterLedger = await prisma.cashLedger.create({
        data: {
          hospitalId,
          counterId: counterLocationId,
          ledgerNo: `CSH-${uniq()}`,
          ledgerType: 'counter',
          userId: adminUserId,
          shiftName: 'Morning',
          openingBalance: 2000,
          expectedClosing: 7500,
          countedClosing: 7500,
          status: 'handed_over',
          handover: {
            to_accounts: 7000,
            float_kept: 500,
            handed_over_by: adminUserId,
          },
        },
      });

      const actor = { sub: adminUserId, role: 'cashier', branchId: null };
      const received = await mainLedgerService.receiveHandover(
        hospitalId,
        counterLedger.id,
        {
          counted: 7000,
          differenceReason: 'Exact match',
        },
        actor
      );

      expect(received.mainLedgerEntry).toBeDefined();
      expect(Number(received.mainLedgerEntry.amount)).toBe(7000);
      expect(received.counterLedger.status).toBe('received');
      expect(received.difference).toBe(0);

      // Verify second receive attempt is rejected with 409
      await expect(
        mainLedgerService.receiveHandover(
          hospitalId,
          counterLedger.id,
          { counted: 7000 },
          actor
        )
      ).rejects.toThrow(/already been received/i);
    });

    it('records petty cash voucher within statutory cash limit (Section 40A(3))', async () => {
      const actor = { sub: adminUserId, role: 'cashier', branchId: null };
      const voucher = await mainLedgerService.recordPettyCash(
        hospitalId,
        mainLedgerId,
        {
          category: 'Stationery',
          amount: 850,
          paidTo: 'Apex Office Supplies',
          reason: 'Emergency register books and toner cartridge',
        },
        actor
      );

      expect(voucher.voucherNo).toMatch(/^PCV-/);
      expect(Number(voucher.amount)).toBe(850);
      expect(voucher.direction).toBe('out');
    });

    it('rejects petty cash exceeding statutory cash disbursement limit (409 CASH_LIMIT)', async () => {
      const actor = { sub: adminUserId, role: 'cashier', branchId: null };
      await expect(
        mainLedgerService.recordPettyCash(
          hospitalId,
          mainLedgerId,
          {
            category: 'Equipment',
            amount: 25000, // Exceeds default ₹10,000 Section 40A(3) limit
            paidTo: 'Medical Instruments Corp',
            reason: 'Surgical equipment payment in cash',
          },
          actor
        )
      ).rejects.toThrow(/exceeds statutory limit/i);
    });

    it('issues cash float to an opening counter drawer', async () => {
      const floatEntry = await mainLedgerService.disburseFloat(
        hospitalId,
        mainLedgerId,
        {
          counterId: counterLocationId,
          amount: 2000,
          notes: 'Opening float for shift 2',
        },
        adminUserId
      );

      expect(floatEntry.entryType).toBe('float_to_counter');
      expect(Number(floatEntry.amount)).toBe(2000);
      expect(floatEntry.direction).toBe('out');
    });

    it('records miscellaneous other cash receipts', async () => {
      const receiptEntry = await mainLedgerService.recordOtherReceipt(
        hospitalId,
        mainLedgerId,
        {
          category: 'Scrap Sale',
          amount: 1500,
          reason: 'Disposal of cardboard packaging',
          receivedFrom: 'Local Recycler',
        },
        adminUserId
      );

      expect(receiptEntry.entryType).toBe('other_receipt');
      expect(Number(receiptEntry.amount)).toBe(1500);
      expect(receiptEntry.direction).toBe('in');
    });

    it('records bank cash deposit and links to bank reconciliation items', async () => {
      const depositRes = await mainLedgerService.recordBankDeposit(
        hospitalId,
        mainLedgerId,
        {
          bankAccountCode: 'HDFC_MAIN',
          amount: 12000,
          slipNo: 'SLIP-998822',
        },
        adminUserId
      );

      expect(depositRes.entry.voucherNo).toMatch(/^BDS-/);
      expect(depositRes.bankItem.itemType).toBe('cash_deposit');
      expect(Number(depositRes.bankItem.amount)).toBe(12000);
      expect(depositRes.bankItem.status).toBe('deposited');
    });

    it('closes the daily main cash ledger with counted denominations and difference audit', async () => {
      const current = await mainLedgerService.getMainLedger(hospitalId, undefined, testDate);
      const expectedCash = current.summary!.expectedCashInSafe;

      const actor = { sub: adminUserId, role: 'cashier', branchId: null };
      const closeRes = await mainLedgerService.closeMainLedger(
        hospitalId,
        mainLedgerId,
        {
          counted: expectedCash,
          denominations: { '500': Math.floor(expectedCash / 500) },
          closingNotes: 'Balanced cash box for day close',
        },
        actor
      );

      expect(closeRes.ledger.status).toBe('closed');
      expect(closeRes.summary.difference).toBe(0);
      expect(closeRes.ledger.dayClosedAt).toBeDefined();
    });

    it('generates daily main cash ledger PDF and voucher printable documents', async () => {
      const ledgerPdf = await mainLedgerService.generateMainLedgerPdf(hospitalId, mainLedgerId);
      expect(Buffer.isBuffer(ledgerPdf)).toBe(true);
      expect(ledgerPdf.length).toBeGreaterThan(500);

      const voucherPdf = await mainLedgerService.generateVoucherPdf(hospitalId, 'PCV-TEST');
      expect(Buffer.isBuffer(voucherPdf)).toBe(true);
      expect(voucherPdf.length).toBeGreaterThan(500);
    });
  });
});
