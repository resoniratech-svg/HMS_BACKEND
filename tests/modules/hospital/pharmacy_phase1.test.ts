import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import {
  ensureQuarantineStore,
  pickFefoBatches,
  lockAndVerifyStock,
  getLiveStockForDoctorsCore,
} from '../../../src/modules/hospital/core/stock/stock.service';
import {
  requirePharmacistCredential,
  verifyWitnessToken,
  sanitizePrescriptionForPharmacy,
} from '../../../src/modules/hospital/pharmacy/common/pharmacyAccess';
import {
  getFormulary,
  addToFormulary,
  updateFormularyItem,
} from '../../../src/modules/hospital/pharmacy/stock/formulary.service';
import { generateSecondPersonToken } from '../../../src/modules/hospital/nurse/common/secondPersonToken';

describe('Phase 1 - Pharmacy Portal Foundation', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let testHospitalId: string;
  let mainStoreId: string;
  let testDrugItem: any;
  let substituteDrugItem: any;

  beforeAll(async () => {
    // 1. Create hospital fixture
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'ipd', 'pharmacy', 'store'],
    });
    testHospitalId = fixture.hospital.id;

    // 2. Create main pharmacy store
    const store = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        locationType: 'store',
        code: `STR-MAIN-${uniq()}`,
        name: 'Central Pharmacy',
        attributes: { store_type: 'main_pharmacy' },
        status: 'active',
      },
    });
    mainStoreId = store.id;

    // 3. Create test drug items
    testDrugItem = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        itemType: 'drug',
        code: `DRG-PCM-${uniq()}`,
        name: 'Paracetamol 500mg Tablet (Calpol)',
        category: 'Pharmaceuticals',
        unit: 'tablet',
        reorderLevel: 20,
        attributes: {
          brand: 'Calpol 500',
          generic: 'Paracetamol',
          composition: 'Paracetamol 500mg',
          strength: '500mg',
          dosage_form: 'tablet',
          schedule: 'OTC',
          otc_allowed: true,
        },
        status: 'active',
      },
    });

    substituteDrugItem = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        itemType: 'drug',
        code: `DRG-DOLO-${uniq()}`,
        name: 'Paracetamol 500mg Tablet (Dolo)',
        category: 'Pharmaceuticals',
        unit: 'tablet',
        reorderLevel: 15,
        attributes: {
          brand: 'Dolo 500',
          generic: 'Paracetamol',
          composition: 'Paracetamol 500mg',
          strength: '500mg',
          dosage_form: 'tablet',
          schedule: 'OTC',
          otc_allowed: true,
        },
        status: 'active',
      },
    });
  });

  afterAll(async () => {
    await prisma.stockMovement.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.dispensation.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.drugRecall.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.item.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.location.deleteMany({ where: { hospitalId: testHospitalId } });
    await cleanupHospitalFixture(fixture.hospital.id);
  });

  describe('1. Statutory Credential & Clinical Shield', () => {
    it('should reject non-credentialed pharmacist for prescription dispensing', async () => {
      const nonCredentialUser = await prisma.user.create({
        data: {
          hospitalId: testHospitalId,
          name: 'Non Credential Staff',
          email: `noncred-${Date.now()}@hospital.test`,
          mobile: '9800000001',
          role: 'pharmacist',
          passwordHash: 'hash',
          profile: { clinical: { registration_no: null } },
        },
      });

      const req: any = {
        hospitalId: testHospitalId,
        hospitalUser: { sub: nonCredentialUser.id, role: 'pharmacist' },
        body: { kind: 'opd_rx' },
      };
      let statusCode = 200;
      let errorCode = '';
      const res: any = {
        status: (code: number) => {
          statusCode = code;
          return {
            json: (payload: any) => {
              errorCode = payload.code;
            },
          };
        },
      };

      const middleware = requirePharmacistCredential(true);
      await middleware(req, res, () => {});

      expect(statusCode).toBe(403);
      expect(errorCode).toBe('CREDENTIAL_INVALID');
    });

    it('should sanitize prescription to shield doctor clinical notes from pharmacy staff', () => {
      const fullPrescription = {
        prescriptionNo: 'RX-2026-001',
        context: 'opd',
        patient: {
          id: 'pat-1',
          patientNo: 'UHID-001',
          fullName: 'Sita Devi',
          gender: 'female',
          dob: new Date('1990-01-01'),
          mobile: '9876543210',
          allergies: [{ allergen: 'Sulpha', severity: 'severe', category: 'drug' }],
          confidentialClinicalHistory: 'Confidential psychiatric and surgical diagnosis',
        },
        doctor: {
          id: 'doc-1',
          name: 'Dr. Anita Rao',
          profile: { clinical: { registration_no: 'MCI-12345' } },
        },
        lines: [{ name: 'Paracetamol 500mg', qty: 10 }],
        weightKg: 55,
        renalWarning: false,
      };

      const sanitized = sanitizePrescriptionForPharmacy(fullPrescription as any);
      expect((sanitized.patient as any).confidentialClinicalHistory).toBeUndefined();
      expect(sanitized.patient.allergies[0].allergen).toBe('Sulpha');
      expect(sanitized.doctor.registrationNo).toBe('MCI-12345');
    });

    it('should verify and consume valid second-person witness tokens', () => {
      const primaryUserId = 'user-primary-1';
      const secondUserId = 'user-witness-2';

      const token = generateSecondPersonToken(testHospitalId, secondUserId, 'nurse', 'witness', primaryUserId);
      const verified = verifyWitnessToken(token, testHospitalId, primaryUserId);

      expect(verified.witnessUserId).toBe(secondUserId);
      expect(verified.witnessRole).toBe('nurse');

      // Replaying the token should be refused
      expect(() => verifyWitnessToken(token, testHospitalId, primaryUserId)).toThrow();
    });
  });

  describe('2. Store & Quarantine Provisions', () => {
    it('should provision a dedicated quarantine store if absent', async () => {
      const qStoreId = await ensureQuarantineStore(testHospitalId);
      expect(qStoreId).toBeDefined();

      const store = await prisma.location.findUniqueOrThrow({ where: { id: qStoreId } });
      expect((store.attributes as any).store_type).toBe('quarantine');

      // Calling again should return the exact same store
      const secondCallId = await ensureQuarantineStore(testHospitalId);
      expect(secondCallId).toBe(qStoreId);
    });
  });

  describe('3. Multi-Batch FEFO Picking Engine', () => {
    it('should allocate batches in earliest-expiry order and split lines across batches', async () => {
      // Create two batches: Batch 1 expires in 2 months (10 units), Batch 2 expires in 6 months (20 units)
      const now = new Date();
      const expiryBatch1 = new Date(now.getFullYear(), now.getMonth() + 2, 1);
      const expiryBatch2 = new Date(now.getFullYear(), now.getMonth() + 6, 1);

      await prisma.stockMovement.create({
        data: {
          hospitalId: testHospitalId,
          locationId: mainStoreId,
          itemId: testDrugItem.id,
          batchNo: 'BATCH-EARLY',
          expiryDate: expiryBatch1,
          qty: 10,
          mrp: 35.0,
          purchaseRate: 20.0,
          schedule: 'OTC',
          movementType: 'grn_in',
        },
      });

      await prisma.stockMovement.create({
        data: {
          hospitalId: testHospitalId,
          locationId: mainStoreId,
          itemId: testDrugItem.id,
          batchNo: 'BATCH-LATER',
          expiryDate: expiryBatch2,
          qty: 20,
          mrp: 35.0,
          purchaseRate: 20.0,
          schedule: 'OTC',
          movementType: 'grn_in',
        },
      });

      // Request 15 units -> should take 10 from BATCH-EARLY and 5 from BATCH-LATER
      const result = await pickFefoBatches(testHospitalId, mainStoreId, testDrugItem.id, 15);

      expect(result.status).toBe('fully_allocated');
      expect(result.allocatedQty).toBe(15);
      expect(result.batches.length).toBe(2);
      expect(result.batches[0].batchNo).toBe('BATCH-EARLY');
      expect(result.batches[0].allocatedQty).toBe(10);
      expect(result.batches[1].batchNo).toBe('BATCH-LATER');
      expect(result.batches[1].allocatedQty).toBe(5);
    });

    it('should strictly exclude expired batches from FEFO suggestions', async () => {
      // Expired batch yesterday
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);

      await prisma.stockMovement.create({
        data: {
          hospitalId: testHospitalId,
          locationId: mainStoreId,
          itemId: testDrugItem.id,
          batchNo: 'BATCH-EXPIRED',
          expiryDate: yesterday,
          qty: 50,
          mrp: 35.0,
          purchaseRate: 20.0,
          movementType: 'grn_in',
        },
      });

      const result = await pickFefoBatches(testHospitalId, mainStoreId, testDrugItem.id, 50);
      const hasExpired = result.batches.some((b) => b.batchNo === 'BATCH-EXPIRED');
      expect(hasExpired).toBe(false);
    });

    it('should strictly exclude batches listed in active drug recalls', async () => {
      const futureDate = new Date();
      futureDate.setFullYear(futureDate.getFullYear() + 1);

      await prisma.stockMovement.create({
        data: {
          hospitalId: testHospitalId,
          locationId: mainStoreId,
          itemId: testDrugItem.id,
          batchNo: 'BATCH-RECALLED',
          expiryDate: futureDate,
          qty: 100,
          mrp: 35.0,
          movementType: 'grn_in',
        },
      });

      // Create open drug recall
      const blocker = await prisma.user.create({
        data: {
          hospitalId: testHospitalId,
          name: 'Quality Admin',
          email: `qual-${Date.now()}@hospital.test`,
          mobile: '9800000002',
          role: 'pharmacy_incharge',
          passwordHash: 'hash',
        },
      });

      await prisma.drugRecall.create({
        data: {
          hospitalId: testHospitalId,
          recallNo: `RCL-${Date.now().toString().slice(-4)}`,
          itemId: testDrugItem.id,
          batchNos: ['BATCH-RECALLED'],
          source: 'regulator',
          reason: 'Regulatory recall due to impurity',
          recalledAt: new Date(),
          blockedBy: blocker.id,
          status: 'open',
        },
      });

      const result = await pickFefoBatches(testHospitalId, mainStoreId, testDrugItem.id, 100);
      const hasRecalled = result.batches.some((b) => b.batchNo === 'BATCH-RECALLED');
      expect(hasRecalled).toBe(false);
    });
  });

  describe('4. Concurrency Locking & Zero Negative Stock', () => {
    it('should throw INSUFFICIENT_STOCK if requested quantity exceeds batch balance', async () => {
      await expect(
        prisma.$transaction(async (tx) => {
          await lockAndVerifyStock(tx, testHospitalId, mainStoreId, testDrugItem.id, 'BATCH-EARLY', 9999);
        }),
      ).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
    });

    it('should throw BATCH_BLOCKED if attempting to lock a recalled batch', async () => {
      await expect(
        prisma.$transaction(async (tx) => {
          await lockAndVerifyStock(tx, testHospitalId, mainStoreId, testDrugItem.id, 'BATCH-RECALLED', 1);
        }),
      ).rejects.toMatchObject({ code: 'BATCH_BLOCKED' });
    });
  });

  describe('5. Shared Live Stock for Doctors', () => {
    it('should return live stock availability and therapeutic substitutes without exposing batch numbers or rates', async () => {
      // Put substitute item in stock
      const futureDate = new Date();
      futureDate.setFullYear(futureDate.getFullYear() + 1);

      await prisma.stockMovement.create({
        data: {
          hospitalId: testHospitalId,
          locationId: mainStoreId,
          itemId: substituteDrugItem.id,
          batchNo: 'BATCH-DOLO-01',
          expiryDate: futureDate,
          qty: 50,
          mrp: 32.0,
          purchaseRate: 18.0,
          movementType: 'grn_in',
        },
      });

      const result = await getLiveStockForDoctorsCore(testHospitalId, { drugCode: testDrugItem.code });

      expect(result.item).toBeDefined();
      expect(result.item?.brand).toBe('Calpol 500');
      expect(['in_stock', 'low_stock']).toContain(result.availability);
      expect((result.item as any).batchNo).toBeUndefined();
      expect((result.item as any).mrp).toBeUndefined();

      // Verify substitute was found
      expect(result.substitutes.length).toBeGreaterThanOrEqual(1);
      const doloSub = result.substitutes.find((s) => s.code === substituteDrugItem.code);
      expect(doloSub).toBeDefined();
      expect(doloSub?.brand).toBe('Dolo 500');
      expect(doloSub?.availability).toBe('in_stock');
    });
  });

  describe('6. Hospital Drug Formulary Management', () => {
    it('should require a clinical reason for local formulary drug additions', async () => {
      await expect(
        addToFormulary(
          testHospitalId,
          {
            brand: 'Custom Syrup',
            generic: 'Cetirizine',
            composition: 'Cetirizine 5mg/5ml',
            manufacturer: 'PharmaCorp',
            strength: '5mg/5ml',
            dosageForm: 'syrup',
          },
          'actor-1',
        ),
      ).rejects.toMatchObject({ code: 'LOCAL_REASON_REQUIRED' });
    });

    it('should create local drug item when clinical reason is provided', async () => {
      const item = await addToFormulary(
        testHospitalId,
        {
          brand: 'Custom Syrup',
          generic: 'Cetirizine',
          composition: 'Cetirizine 5mg/5ml',
          manufacturer: 'PharmaCorp',
          strength: '5mg/5ml',
          dosageForm: 'syrup',
          localReason: 'Paediatric liquid formulation unavailable on standard master',
          schedule: 'G',
        },
        fixture.adminUser.id,
      );

      expect(item.id).toBeDefined();
      expect((item.attributes as any).local_reason).toContain('Paediatric liquid formulation');

      // Update formulary item rack and reorder level
      const updated = await updateFormularyItem(
        testHospitalId,
        item.id,
        {
          rack: 'RACK-B2',
          reorderLevel: 25,
          highAlert: true,
        },
        fixture.adminUser.id,
      );

      expect((updated.attributes as any).rack).toBe('RACK-B2');
      expect((updated.attributes as any).high_alert).toBe(true);
      expect(Number(updated.reorderLevel)).toBe(25);
    });

    it('should list and filter formulary items', async () => {
      const res = await getFormulary(testHospitalId, { search: 'Calpol' });
      expect(res.items.length).toBe(1);
      expect(res.items[0].brand).toBe('Calpol 500');
    });
  });
});
