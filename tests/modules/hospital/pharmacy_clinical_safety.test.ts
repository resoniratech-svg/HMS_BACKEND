import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
  randomMobile,
} from '../../helpers/hospitalTestHelper';
import * as billingService from '../../../src/modules/hospital/pharmacy/billing/billing.service';
import * as purchaseService from '../../../src/modules/hospital/pharmacy/purchase/purchase.service';
import * as controlledService from '../../../src/modules/hospital/pharmacy/controlled/controlled.service';
import * as recallService from '../../../src/modules/hospital/pharmacy/recalls/recalls.service';
import * as ledgerService from '../../../src/modules/hospital/pharmacy/ledger/ledger.service';
import { generateSecondPersonToken } from '../../../src/modules/hospital/nurse/common/secondPersonToken';

describe('Pharmacy Portal Suite 3: Clinical Safety & Regulatory Controls', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let testHospitalId: string;
  let validPharmacist: any;
  let expiredRegPharmacist: any;
  let nonPharmacistUser: any;
  let witnessUser: any;
  let inchargeUser: any;
  let doctorUser: any;
  let supplierParty: any;
  let centralStore: any;
  let quarantineStore: any;
  let counterLocation: any;
  let patient: any;
  let encounter: any;
  let rxDrug: any;
  let otcDrug: any;
  let controlledDrug: any;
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
          min_shelf_life_days: 90,
          otc_by_non_pharmacist: false,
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
          min_shelf_life_days: 90,
          otc_by_non_pharmacist: false,
        },
      },
    });

    // 2. Locations
    centralStore = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `STR-SAFE-CEN-${uniq()}`,
        name: 'Clinical Safety Central Store',
        locationType: 'store',
        status: 'active',
        attributes: { store_type: 'central' },
      },
    });

    quarantineStore = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `STR-SAFE-QUAR-${uniq()}`,
        name: 'Clinical Safety Quarantine Store',
        locationType: 'store',
        status: 'active',
        attributes: { store_type: 'quarantine', sellable: false },
      },
    });

    counterLocation = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `CNT-SAFE-${uniq()}`,
        name: 'Safety Counter',
        locationType: 'counter',
        status: 'active',
        attributes: { counter_kind: 'pharmacy', store_id: centralStore.id },
      },
    });

    // 3. Supplier Party
    supplierParty = await prisma.party.create({
      data: {
        hospitalId: testHospitalId,
        partyType: 'supplier',
        code: `SUPP-SAFE-${uniq()}`,
        name: 'Apex Pharma Distributors',
        status: 'active',
      },
    });

    // 4. Users with various credentials
    const futureExpiry = new Date(Date.now() + 365 * 86400000).toISOString();
    const pastExpiry = new Date(Date.now() - 30 * 86400000).toISOString(); // expired 30 days ago

    validPharmacist = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Valid Pharmacist',
        email: `valid.rph.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'staff',
        subRole: 'pharmacist',
        passwordHash: 'dummy',
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'PCI-VAL-1111',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    expiredRegPharmacist = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Expired Reg Pharmacist',
        email: `expired.reg.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'staff',
        subRole: 'pharmacist',
        passwordHash: 'dummy',
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'PCI-EXP-2222',
            registration_expiry: pastExpiry,
          },
        },
      },
    });

    nonPharmacistUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Cashier Non-Pharmacist',
        email: `cashier.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'staff',
        subRole: 'cashier',
        passwordHash: 'dummy',
        status: 'active',
      },
    });

    witnessUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Witness Pharmacist',
        email: `witness.rph.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'staff',
        subRole: 'pharmacist',
        passwordHash: 'dummy',
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'PCI-WIT-3333',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    inchargeUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Safety Incharge',
        email: `safety.incharge.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'staff',
        subRole: 'pharmacy_incharge',
        passwordHash: 'dummy',
        status: 'active',
      },
    });

    doctorUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Dr. Gregory House',
        email: `dr.house.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'doctor',
        passwordHash: 'dummy',
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'MCI-REG-9999',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    // 5. Patient & Encounter
    patient = await prisma.patient.create({
      data: {
        hospitalId: testHospitalId,
        patientNo: `PAT-SAFE-${uniq()}`,
        title: 'Ms',
        fullName: 'Eleanor Safety',
        gender: 'female',
        dob: new Date('1992-07-15'),
        mobile: '9877001122',
        status: 'active',
      },
    });

    encounter = await prisma.encounter.create({
      data: {
        hospitalId: testHospitalId,
        encounterNo: `ENC-SAFE-${uniq()}`,
        patientId: patient.id,
        encounterType: 'opd',
        status: 'in_consultation',
        admittedAt: new Date(),
        doctorUserId: doctorUser.id,
      },
    });

    // 6. Items
    rxDrug = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        code: `DRG-RX-${uniq()}`,
        name: 'Azithromycin 500mg Tablet',
        itemType: 'drug',
        category: 'Antibiotics',
        unit: 'tablet',
        status: 'active',
        reorderLevel: 20,
        gstPercent: 12,
        attributes: {
          generic: 'Azithromycin',
          brand: 'Azithral 500',
          strength: '500mg',
          dosage_form: 'tablet',
          schedule: 'H',
          otc_allowed: false,
          hsn: '30042099',
          gst_percent: 12,
        },
      },
    });

    otcDrug = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        code: `DRG-OTC-${uniq()}`,
        name: 'Antacid Chewable Tablet',
        itemType: 'drug',
        category: 'Gastro',
        unit: 'tablet',
        status: 'active',
        reorderLevel: 50,
        gstPercent: 12,
        attributes: {
          generic: 'Magnesium Hydroxide',
          brand: 'Digene',
          dosage_form: 'tablet',
          otc_allowed: true,
          hsn: '30049099',
          gst_percent: 12,
        },
      },
    });

    controlledDrug = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        code: `DRG-CTRL-${uniq()}`,
        name: 'Fentanyl 50mcg/ml Injection',
        itemType: 'drug',
        category: 'Narcotics',
        unit: 'ampoule',
        status: 'active',
        reorderLevel: 5,
        gstPercent: 12,
        attributes: {
          generic: 'Fentanyl',
          brand: 'Fentanyl',
          strength: '50mcg/ml',
          dosage_form: 'injection',
          schedule: 'X',
          controlled: true,
          otc_allowed: false,
          hsn: '30049099',
          gst_percent: 12,
        },
      },
    });

    // 7. Open Ledger
    const ledger = await ledgerService.openShift(
      testHospitalId,
      {
        counterId: counterLocation.id,
        shiftName: 'Safety Shift',
        openingBalance: 1000.0,
      },
      validPharmacist.id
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
      await prisma.drugRecall.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.stockMovement.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.stockDocument.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.party.deleteMany({ where: { hospitalId: testHospitalId } });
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
  // 1. Clinical Credential Enforcement
  // =========================================================================
  describe('1. Pharmacist Clinical Registration Credentials', () => {
    it('rejects dispensing prescription drug when pharmacist council registration is expired', async () => {
      const batchNo = `BATCH-SAFE-${uniq()}`;
      await prisma.stockMovement.create({
        data: {
          hospitalId: testHospitalId,
          locationId: centralStore.id,
          itemId: rxDrug.id,
          batchNo,
          expiryDate: new Date(Date.now() + 180 * 86400000),
          movementType: 'grn_in',
          qty: 50,
          mrp: 100.0,
          purchaseRate: 60.0,
          reason: 'Initial Seed',
        },
      });

      const actorExpired = {
        sub: expiredRegPharmacist.id,
        role: 'pharmacist',
        name: expiredRegPharmacist.name,
      };

      await expect(
        billingService.executeSale(testHospitalId, {
          kind: 'opd_rx',
          storeId: centralStore.id,
          counterId: counterLocation.id,
          patientId: patient.id,
          encounterId: encounter.id,
          lines: [{ itemId: rxDrug.id, batchNo, qty: 5, mrp: 100.0 }],
          payments: [{ mode: 'cash', amount: 500.0 }],
        }, actorExpired)
      ).rejects.toThrow(/Active Pharmacy Council registration|CREDENTIAL_INVALID/i);
    });

    it('rejects non-pharmacist counter staff from selling prescription-only drugs', async () => {
      const batchNo = `BATCH-SAFE-2-${uniq()}`;
      await prisma.stockMovement.create({
        data: {
          hospitalId: testHospitalId,
          locationId: centralStore.id,
          itemId: rxDrug.id,
          batchNo,
          expiryDate: new Date(Date.now() + 180 * 86400000),
          movementType: 'grn_in',
          qty: 50,
          mrp: 100.0,
          purchaseRate: 60.0,
          reason: 'Initial Seed',
        },
      });

      const actorCashier = {
        sub: nonPharmacistUser.id,
        role: 'staff',
        name: nonPharmacistUser.name,
      };

      await expect(
        billingService.executeSale(testHospitalId, {
          kind: 'opd_rx',
          storeId: centralStore.id,
          counterId: counterLocation.id,
          patientId: patient.id,
          encounterId: encounter.id,
          lines: [{ itemId: rxDrug.id, batchNo, qty: 5, mrp: 100.0 }],
          payments: [{ mode: 'cash', amount: 500.0 }],
        }, actorCashier)
      ).rejects.toThrow(/Active Pharmacy Council registration|CREDENTIAL_INVALID/i);
    });
  });

  // =========================================================================
  // 2. Shelf-Life Validation at Goods Receipt (GRN)
  // =========================================================================
  describe('2. Shelf-Life Validation at Goods Receipt', () => {
    it('flags warning when batch remaining shelf life is below hospital min_shelf_life_days (90 days)', async () => {
      const shortExpiry = new Date();
      shortExpiry.setDate(shortExpiry.getDate() + 45); // 45 days shelf life left (< 90 threshold)

      const result = await purchaseService.postGrn(testHospitalId, {
        partyId: supplierParty.id,
        toLocationId: centralStore.id,
        supplierInvoice: {
          invoiceNo: `INV-SAFE-${uniq()}`,
          invoiceDate: new Date().toISOString().slice(0, 10),
        },
        lines: [
          {
            itemId: rxDrug.id,
            batchNo: `BATCH-SHORT-${uniq()}`,
            mfgDate: new Date('2024-01-01').toISOString().slice(0, 10),
            expiryDate: shortExpiry.toISOString().slice(0, 10),
            qty: 100,
            freeQty: 0,
            purchaseRate: 50.0,
            mrp: 80.0,
            hsn: '30042099',
            gstPercent: 12,
          },
        ],
      }, validPharmacist.id);

      expect(result.warnings.length).toBeGreaterThan(0);
      expect(result.warnings[0]).toMatch(/less than the hospital minimum shelf life of 90 days/i);
    });

    it('strictly rejects GRN entry if batch is already expired', async () => {
      const expiredDate = new Date();
      expiredDate.setDate(expiredDate.getDate() - 10); // Expired 10 days ago

      await expect(
        purchaseService.postGrn(testHospitalId, {
          partyId: supplierParty.id,
          toLocationId: centralStore.id,
          supplierInvoice: {
            invoiceNo: `INV-EXP-${uniq()}`,
            invoiceDate: new Date().toISOString().slice(0, 10),
          },
          lines: [
            {
              itemId: rxDrug.id,
              batchNo: `BATCH-ALREADY-EXP-${uniq()}`,
              mfgDate: new Date('2023-01-01').toISOString().slice(0, 10),
              expiryDate: expiredDate.toISOString().slice(0, 10),
              qty: 50,
              purchaseRate: 50.0,
              mrp: 80.0,
            },
          ],
        }, validPharmacist.id)
      ).rejects.toThrow(/already expired.*Expired stock cannot be received/i);
    });
  });

  // =========================================================================
  // 3. Controlled Drug Register & Second-Person Witness Verification
  // =========================================================================
  describe('3. Controlled Drug Witness Verification', () => {
    it('accepts controlled drug issue when accompanied by a valid second-person witness token', async () => {
      // Seed stock in central store
      await prisma.stockMovement.create({
        data: {
          hospitalId: testHospitalId,
          locationId: centralStore.id,
          itemId: controlledDrug.id,
          batchNo: 'BATCH-FENT-01',
          expiryDate: new Date(Date.now() + 180 * 86400000),
          movementType: 'grn_in',
          qty: 10,
          mrp: 200.0,
          purchaseRate: 120.0,
          reason: 'Initial Seed for Controlled Drug',
        },
      });

      // Generate witness token for witnessUser
      const witnessToken = generateSecondPersonToken(
        testHospitalId,
        witnessUser.id,
        'pharmacist',
        'witness',
        validPharmacist.id
      );

      const actor = {
        sub: validPharmacist.id,
        role: 'pharmacist',
      };

      const result = await controlledService.recordControlledTransaction(testHospitalId, {
        storeId: centralStore.id,
        itemId: controlledDrug.id,
        batchNo: 'BATCH-FENT-01',
        transactionType: 'issue',
        quantity: 2,
        witnessToken,
      }, actor);

      expect(result).toBeDefined();
      expect(result.transaction.quantity).toBe(2);
      expect(result.transaction.witnessTokenVerified).toBe(true);
      expect(result.transaction.witnessedBy).toBe(witnessUser.id);
    });

    it('rejects controlled drug issue if witness is the same user as dispenser (self-witness prohibition)', async () => {
      // Dispenser attempts to witness for himself
      const selfWitnessToken = generateSecondPersonToken(
        testHospitalId,
        validPharmacist.id,
        'pharmacist',
        'witness'
      );

      const actor = {
        sub: validPharmacist.id,
        role: 'pharmacist',
      };

      await expect(
        controlledService.recordControlledTransaction(testHospitalId, {
          storeId: centralStore.id,
          itemId: controlledDrug.id,
          batchNo: 'BATCH-FENT-01',
          transactionType: 'issue',
          quantity: 1,
          witnessToken: selfWitnessToken,
        }, actor)
      ).rejects.toThrow(/Second-person verification requires a different nurse user|SAME_USER_REFUSED/i);
    });
  });

  // =========================================================================
  // 4. Batch Recalls, Quarantine & Emergency Prescriber Alerts
  // =========================================================================
  describe('4. Batch Recalls, Quarantine & Emergency Alerts', () => {
    it('automatically quarantines remaining stock and alerts prescribing physicians upon batch recall', async () => {
      const recalledBatch = `BATCH-RECALL-${uniq()}`;
      const expiry = new Date(Date.now() + 180 * 86400000);

      // 1. Seed stock in central store
      await prisma.stockMovement.create({
        data: {
          hospitalId: testHospitalId,
          locationId: centralStore.id,
          itemId: rxDrug.id,
          batchNo: recalledBatch,
          expiryDate: expiry,
          movementType: 'grn_in',
          qty: 80,
          mrp: 100.0,
          purchaseRate: 60.0,
          reason: 'Initial Seed for Recall',
        },
      });

      // 2. Doctor prescribes and patient dispenses this batch
      await prisma.dispensation.create({
        data: {
          hospitalId: testHospitalId,
          dispenseNo: `DISP-${uniq()}`,
          kind: 'opd_rx',
          storeId: centralStore.id,
          dispensedBy: validPharmacist.id,
          status: 'completed',
          patientId: patient.id,
          encounterId: encounter.id,
          lines: [
            {
              itemId: rxDrug.id,
              name: rxDrug.name,
              batchNo: recalledBatch,
              qty: 10,
            },
          ],
        },
      });

      // 3. Initiate Recall (Incharge only)
      const actorIncharge = {
        sub: inchargeUser.id,
        role: 'pharmacy_incharge',
        name: inchargeUser.name,
      };

      const res = await recallService.initiateDrugRecall(testHospitalId, {
        itemId: rxDrug.id,
        batchNos: [recalledBatch],
        reason: 'Contamination detected in manufacturing line',
        source: 'regulator',
      }, actorIncharge);

      expect(res).toBeDefined();
      expect(res.recall.recallNo).toBeDefined();

      // 4. Verify stock was moved to quarantine store
      const quarantineMovements = await prisma.stockMovement.findMany({
        where: {
          hospitalId: testHospitalId,
          itemId: rxDrug.id,
          batchNo: recalledBatch,
          movementType: 'quarantine_in',
        },
      });
      expect(quarantineMovements.length).toBeGreaterThan(0);

      // 5. Verify doctor received urgent alert
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId: testHospitalId,
          toUserId: doctorUser.id,
          alertType: 'drug_recall',
        },
      });
      expect(alert).toBeDefined();
      expect(alert?.message).toContain(recalledBatch);
    });
  });
});
