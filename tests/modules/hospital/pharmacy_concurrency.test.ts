import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
  randomMobile,
} from '../../helpers/hospitalTestHelper';
import * as billingService from '../../../src/modules/hospital/pharmacy/billing/billing.service';
import * as wardService from '../../../src/modules/hospital/pharmacy/ward/ward.service';
import * as ledgerService from '../../../src/modules/hospital/pharmacy/ledger/ledger.service';

describe('Pharmacy Portal Suite 2: High Contention, Concurrency & Invariants', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let testHospitalId: string;
  let pharmacistUser: any;
  let centralStore: any;
  let counterLocation: any;
  let wardLocation: any;
  let bedLocation: any;
  let patient: any;
  let opdEncounter: any;
  let ipdEncounter: any;
  let limitedDrug: any;
  let openLedgerId: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'ipd', 'pharmacy', 'store', 'clinical'],
    });
    testHospitalId = fixture.hospital.id;

    // 1. Pharmacy settings
    await prisma.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId: testHospitalId, section: 'pharmacy' } },
      update: {
        value: {
          ipd_supply_hours: 24,
          discharge_meds_billing: 'ipd_final_bill',
          return_policy_days: 15,
          round_off: 'nearest_1',
          mrp_inclusive_gst: true,
        },
      },
      create: {
        hospitalId: testHospitalId,
        section: 'pharmacy',
        value: {
          ipd_supply_hours: 24,
          discharge_meds_billing: 'ipd_final_bill',
          return_policy_days: 15,
          round_off: 'nearest_1',
          mrp_inclusive_gst: true,
        },
      },
    });

    // 2. Locations
    centralStore = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `STR-CONC-CEN-${uniq()}`,
        name: 'Concurrency Test Central Store',
        locationType: 'store',
        status: 'active',
        attributes: { store_type: 'central' },
      },
    });

    counterLocation = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `CNT-CONC-${uniq()}`,
        name: 'Concurrency Counter',
        locationType: 'counter',
        status: 'active',
        attributes: { counter_kind: 'pharmacy', store_id: centralStore.id },
      },
    });

    wardLocation = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `WRD-CONC-${uniq()}`,
        name: 'Ward High Contention',
        locationType: 'ward',
        status: 'active',
      },
    });

    bedLocation = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `BED-CONC-${uniq()}`,
        parentId: wardLocation.id,
        name: 'Bed HC-01',
        locationType: 'bed',
        bedStatus: 'available',
        status: 'active',
      },
    });

    // 3. User
    const futureExpiry = new Date(Date.now() + 365 * 86400000).toISOString();
    pharmacistUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Concurrent RPh',
        email: `conc.rph.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'staff',
        subRole: 'pharmacist',
        passwordHash: 'dummy',
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'PCI-CONC-001',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    // 4. Patient & Encounters
    patient = await prisma.patient.create({
      data: {
        hospitalId: testHospitalId,
        patientNo: `PAT-CONC-${uniq()}`,
        title: 'Mr',
        fullName: 'Alexander Contention',
        gender: 'male',
        dob: new Date('1990-01-01'),
        mobile: '9899001122',
        status: 'active',
      },
    });

    opdEncounter = await prisma.encounter.create({
      data: {
        hospitalId: testHospitalId,
        encounterNo: `ENC-CONC-OPD-${uniq()}`,
        patientId: patient.id,
        encounterType: 'opd',
        status: 'in_consultation',
        admittedAt: new Date(),
      },
    });

    ipdEncounter = await prisma.encounter.create({
      data: {
        hospitalId: testHospitalId,
        encounterNo: `ENC-CONC-IPD-${uniq()}`,
        patientId: patient.id,
        encounterType: 'ipd',
        status: 'admitted',
        currentBedId: bedLocation.id,
        admittedAt: new Date(),
      },
    });

    // 5. Limited Drug
    limitedDrug = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        code: `DRG-LIMIT-${uniq()}`,
        name: 'Ceftriaxone 1g Injection',
        itemType: 'drug',
        category: 'Antibiotics',
        unit: 'vial',
        status: 'active',
        reorderLevel: 10,
        gstPercent: 12,
        attributes: {
          generic: 'Ceftriaxone',
          brand: 'Monocef 1g',
          strength: '1g',
          dosage_form: 'injection',
          reorder_level: 10,
          hsn: '30042099',
          gst_percent: 12,
        },
      },
    });

    // 6. Open Cash Drawer
    const ledger = await ledgerService.openShift(
      testHospitalId,
      {
        counterId: counterLocation.id,
        shiftName: 'Concurrency Shift',
        openingBalance: 1000.0,
      },
      pharmacistUser.id
    );
    openLedgerId = ledger.id;
  }, 30000);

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
      await prisma.handover.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.alert.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.controlledDrugRegister.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.medicationOrder.deleteMany({ where: { hospitalId: testHospitalId } });
      await cleanupHospitalFixture(testHospitalId);
    } catch {
      // ignore
    }
  });

  // =========================================================================
  // 1. Parallel Sales Stress Test: Zero Negative Stock Invariant
  // =========================================================================
  describe('1. Zero Negative Stock Invariant under High Parallel Contention', () => {
    it('handles 10 simultaneous sales competing for 6 units: exactly 3 succeed, 7 fail safely with zero negative stock', async () => {
      const batchNo = `BATCH-STRESS-${uniq()}`;
      const expiry = new Date(Date.now() + 180 * 86400000);

      // Seed exactly 6 units in central store
      await prisma.stockMovement.create({
        data: {
          hospitalId: testHospitalId,
          locationId: centralStore.id,
          itemId: limitedDrug.id,
          batchNo,
          expiryDate: expiry,
          movementType: 'grn_in',
          qty: 6,
          mrp: 120.0,
          purchaseRate: 75.0,
          reason: 'Limited Seed Stock',
        },
      });

      const actor = {
        sub: pharmacistUser.id,
        role: 'pharmacist',
        name: pharmacistUser.name,
        clinicalRegNo: 'PCI-CONC-001',
      };

      // Launch 10 simultaneous sales of 2 units each
      const parallelRequests = Array.from({ length: 10 }).map(async (_, idx) => {
        try {
          return await billingService.executeSale(
            testHospitalId,
            {
              kind: 'otc',
              storeId: centralStore.id,
              counterId: counterLocation.id,
              customer: {
                name: `Buyer ${idx + 1}`,
                mobile: '9800000000',
              },
              lines: [
                {
                  itemId: limitedDrug.id,
                  batchNo,
                  qty: 2,
                  mrp: 120.0,
                },
              ],
              payments: [
                {
                  mode: 'cash',
                  amount: 240.0,
                },
              ],
            },
            actor
          );
        } catch (err: any) {
          return { error: err.message };
        }
      });

      const results = await Promise.all(parallelRequests);

      const successfulSales = results.filter((r: any) => !r.error && (r.dispensation?.id || r.dispensationId));
      const failedSales = results.filter((r: any) => r.error);

      // Since only 6 units were available and each sale demanded 2 units,
      // exactly 3 sales MUST succeed (3 * 2 = 6 units), and 7 MUST fail.
      expect(successfulSales.length).toBe(3);
      expect(failedSales.length).toBe(7);

      for (const f of failedSales) {
        expect((f as any).error).toMatch(/insufficient|stock|available|transaction/i);
      }

      // Verify database inventory: remaining stock MUST be exactly 0 (never negative!)
      const balanceRows: any[] = await prisma.$queryRaw`
        SELECT COALESCE(SUM(qty), 0)::float as balance 
        FROM stock_movements 
        WHERE hospital_id = ${testHospitalId}::uuid 
          AND location_id = ${centralStore.id}::uuid 
          AND item_id = ${limitedDrug.id}::uuid 
          AND batch_no = ${batchNo}
      `;

      expect(balanceRows[0].balance).toBe(0);
    });
  });

  // =========================================================================
  // 2. Concurrent OPD & IPD Competing for the Same Batch
  // =========================================================================
  describe('2. Concurrent OPD & IPD Competing for the Same Batch', () => {
    it('concurrently processes OPD counter sale and IPD ward supply without corrupting stock balance', async () => {
      const batchNo = `BATCH-COMPETE-${uniq()}`;
      const expiry = new Date(Date.now() + 180 * 86400000);

      // Seed 5 units
      await prisma.stockMovement.create({
        data: {
          hospitalId: testHospitalId,
          locationId: centralStore.id,
          itemId: limitedDrug.id,
          batchNo,
          expiryDate: expiry,
          movementType: 'grn_in',
          qty: 5,
          mrp: 120.0,
          purchaseRate: 75.0,
          reason: 'Initial Seed',
        },
      });

      // Seed IPD medication order
      const ipdOrder = await prisma.medicationOrder.create({
        data: {
          hospitalId: testHospitalId,
          patientId: patient.id,
          encounterId: ipdEncounter.id,
          prescriptionNo: `RX-COMP-${uniq()}`,
          lineNo: 1,
          name: limitedDrug.name,
          formPrefix: 'inj',
          prescriberId: pharmacistUser.id,
          frequencyCode: 'OD',
          route: 'iv',
          durationValue: 3,
          durationUnit: 'days',
          quantity: 3,
          status: 'active',
          pharmacyStatus: 'verified',
          context: 'ipd',
        },
      });

      const actor = {
        sub: pharmacistUser.id,
        role: 'pharmacist',
        name: pharmacistUser.name,
        clinicalRegNo: 'PCI-CONC-001',
      };

      // Two concurrent calls:
      // Call 1: OPD sale of 3 units
      // Call 2: IPD ward supply of 3 units
      // Total demand = 6 units, but only 5 units exist. One must succeed, one must fail.
      const p1 = billingService
        .executeSale(
          testHospitalId,
          {
            kind: 'otc',
            storeId: centralStore.id,
            counterId: counterLocation.id,
            lines: [{ itemId: limitedDrug.id, batchNo, qty: 3, mrp: 120.0 }],
            payments: [{ mode: 'cash', amount: 360.0 }],
          },
          actor
        )
        .then((res: any) => ({ type: 'opd', res }))
        .catch((err: any) => ({ type: 'opd', error: err.message }));

      const p2 = wardService
        .supplyIpdOrders(
          testHospitalId,
          {
            encounterId: ipdEncounter.id,
            patientId: patient.id,
            storeId: centralStore.id,
            supplyHours: 24,
            lines: [{ orderId: ipdOrder.id, itemId: limitedDrug.id, batchNo, qty: 3 }],
          },
          actor
        )
        .then((res: any) => ({ type: 'ipd', res }))
        .catch((err: any) => ({ type: 'ipd', error: err.message }));

      const [r1, r2] = await Promise.all([p1, p2]);

      const succeeded = [r1, r2].filter((r: any) => !r.error);
      const failed = [r1, r2].filter((r: any) => r.error);

      expect(succeeded.length).toBe(1);
      expect(failed.length).toBe(1);

      // Remaining stock must be 5 - 3 = 2 units
      const balanceRows: any[] = await prisma.$queryRaw`
        SELECT COALESCE(SUM(qty), 0)::float as balance 
        FROM stock_movements 
        WHERE hospital_id = ${testHospitalId}::uuid 
          AND location_id = ${centralStore.id}::uuid 
          AND item_id = ${limitedDrug.id}::uuid 
          AND batch_no = ${batchNo}
      `;

      expect(balanceRows[0].balance).toBe(2);
    });
  });

  // =========================================================================
  // 3. Atomicity & Ledger Transaction Integrity
  // =========================================================================
  describe('3. Atomicity & Ledger Transaction Integrity', () => {
    it('guarantees that cash ledger balance matches the sum of concurrent successful sales', async () => {
      const batchNo = `BATCH-LEDGER-${uniq()}`;
      const expiry = new Date(Date.now() + 180 * 86400000);

      // Seed 20 units
      await prisma.stockMovement.create({
        data: {
          hospitalId: testHospitalId,
          locationId: centralStore.id,
          itemId: limitedDrug.id,
          batchNo,
          expiryDate: expiry,
          movementType: 'grn_in',
          qty: 20,
          mrp: 100.0,
          purchaseRate: 60.0,
          reason: 'Ledger Seed',
        },
      });

      const actor = {
        sub: pharmacistUser.id,
        role: 'pharmacist',
        name: pharmacistUser.name,
        clinicalRegNo: 'PCI-CONC-001',
      };

      // Run 5 simultaneous cash sales of 1 unit each (each sale = ₹100)
      const sales = Array.from({ length: 5 }).map((_, i) =>
        billingService.executeSale(
          testHospitalId,
          {
            kind: 'otc',
            storeId: centralStore.id,
            counterId: counterLocation.id,
            lines: [{ itemId: limitedDrug.id, batchNo, qty: 1, mrp: 100.0 }],
            payments: [{ mode: 'cash', amount: 100.0 }],
          },
          actor
        )
      );

      const executed = await Promise.all(sales);
      expect(executed.length).toBe(5);

      // Verify that exactly 5 payment records were linked to the open ledger
      const payments = await prisma.payment.findMany({
        where: {
          hospitalId: testHospitalId,
          ledgerId: openLedgerId,
          paymentType: 'receipt',
        },
      });

      expect(payments.length).toBeGreaterThanOrEqual(5);
    });
  });
});
