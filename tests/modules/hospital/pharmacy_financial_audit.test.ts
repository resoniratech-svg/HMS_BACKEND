import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { Prisma } from '@prisma/client';
import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import { previewSale, executeSale } from '../../../src/modules/hospital/pharmacy/billing/billing.service';
import { processOpdReturn, processIpdReturn } from '../../../src/modules/hospital/pharmacy/returns/returns.service';
import { openShift, closeShift, getCurrentShift } from '../../../src/modules/hospital/pharmacy/ledger/ledger.service';

describe('Pharmacy Financial Audit & Precision Tests', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let testHospitalId: string;
  let pharmacistUser: any;
  let pharmacyStore: any;
  let pharmacyCounter: any;
  let testPatient: any;
  let testEncounter: any;

  // Items across different GST slabs
  let item0Gst: any;
  let item5Gst: any;
  let item12Gst: any;
  let item18Gst: any;
  let item28Gst: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'ipd', 'pharmacy', 'store', 'clinical'],
    });
    testHospitalId = fixture.hospital.id;

    // Set pharmacy settings for nearest_1 round-off
    await prisma.hospitalSetting.upsert({
      where: {
        hospitalId_section: {
          hospitalId: testHospitalId,
          section: 'pharmacy',
        },
      },
      create: {
        hospitalId: testHospitalId,
        section: 'pharmacy',
        value: {
          round_off: 'nearest_1',
          return_policy_days: 30,
          otc_by_non_pharmacist: 'no',
        },
      },
      update: {
        value: {
          round_off: 'nearest_1',
          return_policy_days: 30,
          otc_by_non_pharmacist: 'no',
        },
      },
    });

    pharmacistUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Audit Pharmacist (RPh)',
        email: `fin-audit-${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'pharmacist',
        passwordHash: 'dummy-hash',
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'PHARM-FIN-9999',
            registration_expiry: '2035-12-31',
          },
        },
      },
    });

    pharmacyStore = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `FIN-STR-${uniq()}`,
        name: 'Finance Audit Store',
        locationType: 'store',
        status: 'active',
        attributes: { store_type: 'main_pharmacy' },
      },
    });

    pharmacyCounter = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `FIN-CNT-${uniq()}`,
        name: 'Financial Audit Counter 1',
        locationType: 'counter',
        status: 'active',
        attributes: { counter_kind: 'pharmacy' },
      },
    });

    testPatient = await prisma.patient.create({
      data: {
        hospitalId: testHospitalId,
        patientNo: `PAT-FIN-${uniq().slice(0, 5)}`,
        title: 'Mr',
        fullName: 'Financial Test Patient',
        gender: 'male',
        dob: new Date('1985-05-15'),
      },
    });

    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId: testHospitalId,
        patientId: testPatient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-FIN-${uniq().slice(0, 5)}`,
        status: 'open',
      },
    });

    // Create Items for 0%, 5%, 12%, 18%, 28% GST
    item0Gst = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        code: `MED-GST-0-${uniq().slice(0, 4)}`,
        name: 'Exempt Medicine 0%',
        itemType: 'drug',
        unit: 'box',
        category: 'Pharmaceuticals',
        status: 'active',
        gstPercent: 0,
        hsn: '300410',
        attributes: { otc_allowed: true, schedule: 'OTC' },
      },
    });

    item5Gst = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        code: `MED-GST-5-${uniq().slice(0, 4)}`,
        name: 'Vaccine 5%',
        itemType: 'drug',
        unit: 'vial',
        category: 'Pharmaceuticals',
        status: 'active',
        gstPercent: 5,
        hsn: '300220',
        attributes: { otc_allowed: true, schedule: 'OTC' },
      },
    });

    item12Gst = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        code: `MED-GST-12-${uniq().slice(0, 4)}`,
        name: 'Standard Tablet 12%',
        itemType: 'drug',
        unit: 'strip',
        category: 'Pharmaceuticals',
        status: 'active',
        gstPercent: 12,
        hsn: '300490',
        attributes: { otc_allowed: true, schedule: 'OTC' },
      },
    });

    item18Gst = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        code: `MED-GST-18-${uniq().slice(0, 4)}`,
        name: 'Medicated Shampoo 18%',
        itemType: 'drug',
        unit: 'bottle',
        category: 'Pharmaceuticals',
        status: 'active',
        gstPercent: 18,
        hsn: '330510',
        attributes: { otc_allowed: true, schedule: 'OTC' },
      },
    });

    item28Gst = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        code: `MED-GST-28-${uniq().slice(0, 4)}`,
        name: 'Luxury Medicated Gum 28%',
        itemType: 'drug',
        unit: 'pack',
        category: 'Pharmaceuticals',
        status: 'active',
        gstPercent: 28,
        hsn: '210690',
        attributes: { otc_allowed: true, schedule: 'OTC' },
      },
    });

    // Seed stock for all items
    const allItems = [
      { item: item0Gst, mrp: 100, batch: 'B0-001' },
      { item: item5Gst, mrp: 105, batch: 'B5-001' },
      { item: item12Gst, mrp: 112, batch: 'B12-001' },
      { item: item18Gst, mrp: 118, batch: 'B18-001' },
      { item: item28Gst, mrp: 128, batch: 'B28-001' },
    ];

    for (const entry of allItems) {
      await prisma.stockMovement.create({
        data: {
          hospitalId: testHospitalId,
          itemId: entry.item.id,
          locationId: pharmacyStore.id,
          batchNo: entry.batch,
          expiryDate: new Date('2028-12-31'),
          qty: new Prisma.Decimal(100),
          rate: new Prisma.Decimal(50),
          mrp: new Prisma.Decimal(entry.mrp),
          movementType: 'grn',
          reason: 'Initial financial seed',
        },
      });
    }
  });

  afterAll(async () => {
    try {
      await prisma.cashLedgerEntry.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.payment.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.cashLedger.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.charge.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.bill.updateMany({ where: { hospitalId: testHospitalId }, data: { dispensationId: null } });
      await prisma.dispensation.updateMany({ where: { hospitalId: testHospitalId }, data: { billId: null } });
      await prisma.dispensation.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.bill.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.stockMovement.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.stockDocument.deleteMany({ where: { hospitalId: testHospitalId } });
      await cleanupHospitalFixture(testHospitalId);
    } catch {
      // cleanup safe
    }
  });

  describe('1. Multi-Tax Slabs & Reverse GST Calculation Verification', () => {
    it('accurately calculates reverse GST for 0% slab (Taxable = Net, Tax = 0)', async () => {
      // 1 unit @ MRP 100 (0% GST)
      const preview = await previewSale(testHospitalId, {
        storeId: pharmacyStore.id,
        lines: [{ itemId: item0Gst.id, batchNo: 'B0-001', qty: 1 }],
      });

      const line = preview.lines[0];
      expect(line.gstPercent).toBe(0);
      expect(line.cgstPercent).toBe(0);
      expect(line.sgstPercent).toBe(0);
      expect(line.lineTotal).toBe(100);
      expect(line.taxable).toBe(100);
      expect(line.cgstAmount).toBe(0);
      expect(line.sgstAmount).toBe(0);
    });

    it('accurately calculates reverse GST for 5% slab with equal CGST/SGST split', async () => {
      // 1 unit @ MRP 105 (5% GST): Taxable = 105 / 1.05 = 100.00, Tax = 5.00, CGST = 2.50, SGST = 2.50
      const preview = await previewSale(testHospitalId, {
        storeId: pharmacyStore.id,
        lines: [{ itemId: item5Gst.id, batchNo: 'B5-001', qty: 1 }],
      });

      const line = preview.lines[0];
      expect(line.gstPercent).toBe(5);
      expect(line.cgstPercent).toBe(2.5);
      expect(line.sgstPercent).toBe(2.5);
      expect(line.lineTotal).toBe(105);
      expect(line.taxable).toBe(100);
      expect(line.cgstAmount).toBe(2.5);
      expect(line.sgstAmount).toBe(2.5);
      expect(line.cgstAmount + line.sgstAmount).toBe(5);
    });

    it('accurately calculates reverse GST for 12% slab with equal CGST/SGST split', async () => {
      // 1 unit @ MRP 112 (12% GST): Taxable = 112 / 1.12 = 100.00, Tax = 12.00, CGST = 6.00, SGST = 6.00
      const preview = await previewSale(testHospitalId, {
        storeId: pharmacyStore.id,
        lines: [{ itemId: item12Gst.id, batchNo: 'B12-001', qty: 1 }],
      });

      const line = preview.lines[0];
      expect(line.gstPercent).toBe(12);
      expect(line.cgstPercent).toBe(6);
      expect(line.sgstPercent).toBe(6);
      expect(line.lineTotal).toBe(112);
      expect(line.taxable).toBe(100);
      expect(line.cgstAmount).toBe(6);
      expect(line.sgstAmount).toBe(6);
      expect(line.cgstAmount + line.sgstAmount).toBe(12);
    });

    it('accurately calculates reverse GST for 18% slab with equal CGST/SGST split', async () => {
      // 1 unit @ MRP 118 (18% GST): Taxable = 118 / 1.18 = 100.00, Tax = 18.00, CGST = 9.00, SGST = 9.00
      const preview = await previewSale(testHospitalId, {
        storeId: pharmacyStore.id,
        lines: [{ itemId: item18Gst.id, batchNo: 'B18-001', qty: 1 }],
      });

      const line = preview.lines[0];
      expect(line.gstPercent).toBe(18);
      expect(line.cgstPercent).toBe(9);
      expect(line.sgstPercent).toBe(9);
      expect(line.lineTotal).toBe(118);
      expect(line.taxable).toBe(100);
      expect(line.cgstAmount).toBe(9);
      expect(line.sgstAmount).toBe(9);
      expect(line.cgstAmount + line.sgstAmount).toBe(18);
    });

    it('accurately calculates reverse GST for 28% slab with equal CGST/SGST split', async () => {
      // 1 unit @ MRP 128 (28% GST): Taxable = 128 / 1.28 = 100.00, Tax = 28.00, CGST = 14.00, SGST = 14.00
      const preview = await previewSale(testHospitalId, {
        storeId: pharmacyStore.id,
        lines: [{ itemId: item28Gst.id, batchNo: 'B28-001', qty: 1 }],
      });

      const line = preview.lines[0];
      expect(line.gstPercent).toBe(28);
      expect(line.cgstPercent).toBe(14);
      expect(line.sgstPercent).toBe(14);
      expect(line.lineTotal).toBe(128);
      expect(line.taxable).toBe(100);
      expect(line.cgstAmount).toBe(14);
      expect(line.sgstAmount).toBe(14);
      expect(line.cgstAmount + line.sgstAmount).toBe(28);
    });
  });

  describe('2. Line-Item Discounts, Round-Off Rules, & Totals', () => {
    it('applies line discounts before computing reverse GST and totals', async () => {
      // 2 units @ MRP 112 (12% GST) = Gross 224.
      // 10% discount on line: Discount = 22.40, lineTotal = 201.60.
      // Taxable = 201.60 / 1.12 = 180.00, Tax = 21.60, CGST = 10.80, SGST = 10.80.
      const preview = await previewSale(testHospitalId, {
        storeId: pharmacyStore.id,
        lines: [{ itemId: item12Gst.id, batchNo: 'B12-001', qty: 2, discountPercent: 10 }],
      });

      const line = preview.lines[0];
      expect(line.discountPercent).toBe(10);
      expect(line.discountAmount).toBe(22.4);
      expect(line.lineTotal).toBe(201.6);
      expect(line.taxable).toBe(180);
      expect(line.cgstAmount).toBe(10.8);
      expect(line.sgstAmount).toBe(10.8);

      // Round-off to nearest integer: 201.60 rounds to 202, roundOff = +0.40
      expect(preview.totals.subtotal).toBe(224);
      expect(preview.totals.discount).toBe(22.4);
      expect(preview.totals.taxable).toBe(180);
      expect(preview.totals.cgst).toBe(10.8);
      expect(preview.totals.sgst).toBe(10.8);
      expect(preview.totals.roundOff).toBe(0.4);
      expect(preview.totals.net).toBe(202);
    });

    it('respects round_off: none setting without integer rounding', async () => {
      // Temporarily set round_off to 'none'
      await prisma.hospitalSetting.update({
        where: { hospitalId_section: { hospitalId: testHospitalId, section: 'pharmacy' } },
        data: { value: { round_off: 'none', return_policy_days: 30 } },
      });

      const preview = await previewSale(testHospitalId, {
        storeId: pharmacyStore.id,
        lines: [{ itemId: item12Gst.id, batchNo: 'B12-001', qty: 2, discountPercent: 10 }],
      });

      expect(preview.totals.roundOff).toBe(0);
      expect(preview.totals.net).toBe(201.6);

      // Restore nearest_1
      await prisma.hospitalSetting.update({
        where: { hospitalId_section: { hospitalId: testHospitalId, section: 'pharmacy' } },
        data: { value: { round_off: 'nearest_1', return_policy_days: 30 } },
      });
    });
  });

  describe('3. OPD Return Credit Note & Financial Audit', () => {
    let openLedger: any;
    let saleBill: any;

    it('executes a sale with cash payment and updates ledger balance', async () => {
      // Open shift ledger
      openLedger = await openShift(
        testHospitalId,
        {
          counterId: pharmacyCounter.id,
          shiftName: 'Morning Audit Shift',
          openingBalance: 1000,
          openingDenoms: { '500': 2 },
        },
        pharmacistUser.id
      );

      expect(openLedger.status).toBe('open');

      // Sell 3 units of 12% medicine @ 112 = ₹336
      const saleResult = await executeSale(
        testHospitalId,
        {
          kind: 'walkin',
          storeId: pharmacyStore.id,
          patientId: testPatient.id,
          lines: [{ itemId: item12Gst.id, batchNo: 'B12-001', qty: 3 }],
          payments: [{ mode: 'cash', amount: 336 }],
        },
        {
          sub: pharmacistUser.id,
          role: 'pharmacist',
          clinicalRegNo: 'PHARM-FIN-9999',
        }
      );

      saleBill = saleResult.bill;
      expect(saleBill).toBeDefined();

      // Check ledger balance: opening (1000) + cash sale (336) = 1336
      const live = await getCurrentShift(testHospitalId, pharmacistUser.id);
      expect(live?.liveSummary.cashReceipts).toBe(336);
      expect(live?.liveSummary.expectedClosing).toBe(1336);
    });

    it('processes partial OPD return, issues refund, and adjusts bill & ledger totals', async () => {
      // Return 1 unit out of 3 @ 112 = ₹112 refund
      const returnResult = await processOpdReturn(
        testHospitalId,
        {
          storeId: pharmacyStore.id,
          counterId: pharmacyCounter.id,
          billId: saleBill.id,
          reason: 'Patient experienced mild nausea',
          lines: [
            {
              itemId: item12Gst.id,
              batchNo: 'B12-001',
              qty: 1,
              refundRate: 112,
              condition: 'good',
            },
          ],
        },
        {
          sub: pharmacistUser.id,
          role: 'pharmacist',
        }
      );

      expect(returnResult.refundTotal).toBe(112);
      expect(returnResult.refundNo).toMatch(/^REF-/);

      // Verify bill totals reflect refunded amount
      const updatedBill = await prisma.bill.findUniqueOrThrow({
        where: { id: saleBill.id },
      });
      const totals = updatedBill.totals as Record<string, any>;
      expect(totals.refunded).toBe(112);

      // Verify payment entry is created with paymentType 'refund'
      const refundPayment = await prisma.payment.findFirst({
        where: {
          hospitalId: testHospitalId,
          billId: saleBill.id,
          paymentType: 'refund',
        },
      });
      expect(refundPayment).toBeDefined();
      expect(Number(refundPayment?.cashAmount)).toBe(112);

      // Verify cash ledger reflects the refund
      const live = await getCurrentShift(testHospitalId, pharmacistUser.id);
      expect(live?.liveSummary.cashReceipts).toBe(336);
      expect(live?.liveSummary.cashRefunds).toBe(112);
      // Expected closing = 1000 + 336 - 112 = 1224
      expect(live?.liveSummary.expectedClosing).toBe(1224);
    });
  });

  describe('4. IPD Ward Return Negative Charges & Billing Ledger Audit', () => {
    it('creates negative charge satisfying check constraint (gross >= 0 OR source_type = pharmacy_return)', async () => {
      // Process IPD ward return for 2 units of 5% medicine @ 105 = ₹210 return credit
      const ipdReturn = await processIpdReturn(
        testHospitalId,
        {
          storeId: pharmacyStore.id,
          encounterId: testEncounter.id,
          patientId: testPatient.id,
          reason: 'IV antibiotics stepped down to oral',
          lines: [
            {
              itemId: item5Gst.id,
              batchNo: 'B5-001',
              qty: 2,
              rate: 105,
              condition: 'good',
            },
          ],
        },
        {
          sub: pharmacistUser.id,
          role: 'pharmacist',
        }
      );

      expect(ipdReturn.totalReturnCredit).toBe(210);
      expect(ipdReturn.negativeCharges).toHaveLength(1);

      const charge = ipdReturn.negativeCharges[0];
      expect(charge.sourceType).toBe('pharmacy_return');
      expect(Number(charge.qty)).toBe(-2);
      expect(Number(charge.gross)).toBe(-210);
      expect(Number(charge.net)).toBe(-210);
      expect(Number(charge.patientShare)).toBe(-210);

      // Fetch from DB to confirm database integrity
      const dbCharge = await prisma.charge.findUniqueOrThrow({
        where: { id: charge.id },
      });
      expect(Number(dbCharge.gross)).toBe(-210);
      expect(dbCharge.sourceType).toBe('pharmacy_return');
    });
  });

  describe('5. Cash Drawer Denomination & Shift Reconciliation Audit', () => {
    it('detects cash drawer surplus when counted cash > expected closing', async () => {
      // Expected closing is 1224.
      // Pharmacist counts 1300 (₹76 surplus).
      const live = await getCurrentShift(testHospitalId, pharmacistUser.id);
      expect(live?.liveSummary.expectedClosing).toBe(1224);

      const closed = await closeShift(
        testHospitalId,
        live!.ledger.id,
        {
          countedClosing: 1300,
          closingDenoms: { '500': 2, '100': 3 }, // 1300
          differenceReason: 'Customer did not take change',
        },
        {
          sub: pharmacistUser.id,
          role: 'pharmacist',
        }
      );

      expect(closed.status).toBe('closed');
      expect(Number(closed.countedClosing)).toBe(1300);
      expect(Number(closed.expectedClosing)).toBe(1224);
      expect(Number(closed.difference)).toBe(76); // +76 surplus
    });
  });
});
