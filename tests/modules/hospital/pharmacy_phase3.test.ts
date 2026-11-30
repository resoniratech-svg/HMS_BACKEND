import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import * as rxService from '../../../src/modules/hospital/pharmacy/prescriptions/prescriptions.service';
import * as ledgerService from '../../../src/modules/hospital/pharmacy/ledger/ledger.service';

describe('Phase 3 - Prescription Queue (OPD) & Pharmacy Cash Ledger', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let testHospitalId: string;
  let centralStoreId: string;
  let counterStoreId: string;
  let pharmacyCounterId: string;
  let receptionCounterId: string;
  let doctorUser: any;
  let pharmacistUser: any;
  let secondPharmacistUser: any;
  let testPatient: any;
  let testEncounter: any;
  let drugPcm: any;
  let drugAmox: any;
  let drugCefixime: any;
  let prescriptionNo: string;
  let orderPcmId: string;
  let orderAmoxId: string;

  beforeAll(async () => {
    // 1. Hospital fixture
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'ipd', 'pharmacy', 'store', 'clinical'],
    });
    testHospitalId = fixture.hospital.id;

    // 2. Stores & Counters
    const centralStore = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        locationType: 'store',
        code: `STR-CTR-${uniq()}`,
        name: 'Central Pharmacy',
        attributes: { store_type: 'main_pharmacy' },
        status: 'active',
      },
    });
    centralStoreId = centralStore.id;

    const counterStore = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        locationType: 'store',
        code: `STR-CNT-${uniq()}`,
        name: 'OPD Counter Pharmacy Store',
        attributes: { store_type: 'counter', counter_kind: 'pharmacy' },
        status: 'active',
      },
    });
    counterStoreId = counterStore.id;

    const pharmCounter = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        locationType: 'counter',
        code: `CNT-PH-${uniq()}`,
        name: 'Pharmacy Billing Counter 1',
        attributes: { counter_kind: 'pharmacy', store_id: counterStoreId },
        status: 'active',
      },
    });
    pharmacyCounterId = pharmCounter.id;

    const recCounter = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        locationType: 'counter',
        code: `CNT-REC-${uniq()}`,
        name: 'Reception Front Counter',
        attributes: { counter_kind: 'reception' },
        status: 'active',
      },
    });
    receptionCounterId = recCounter.id;

    // 3. Users
    doctorUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Dr. Anita Roy',
        email: `dr.anita-${uniq()}@hospital.test`,
        mobile: '9811111111',
        role: 'doctor',
        passwordHash: 'dummy-hash',
        status: 'active',
        profile: {
          clinical: { registration_no: 'MCI-123456' },
        },
      },
    });

    pharmacistUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Rohan Sharma',
        email: `rohan-${uniq()}@hospital.test`,
        mobile: '9822222222',
        role: 'pharmacist',
        passwordHash: 'dummy-hash',
        status: 'active',
        profile: {
          clinical: { registration_no: 'PHARM-88990' },
        },
      },
    });

    secondPharmacistUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Kavita Patel',
        email: `kavita-${uniq()}@hospital.test`,
        mobile: '9833333333',
        role: 'pharmacist',
        passwordHash: 'dummy-hash',
        status: 'active',
        profile: {
          clinical: { registration_no: 'PHARM-55443' },
        },
      },
    });

    // 4. Drugs
    drugCefixime = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        itemType: 'drug',
        code: `DRG-CEF-${uniq()}`,
        name: 'Cefixime 200mg (Taxim-O)',
        category: 'Pharmaceuticals',
        unit: 'tablet',
        reorderLevel: 20,
        attributes: {
          brand: 'Taxim-O 200',
          generic: 'Cefixime',
          strength: '200mg',
          dosage_form: 'tablet',
          schedule: 'H1',
        },
        status: 'active',
      },
    });

    drugAmox = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        itemType: 'drug',
        code: `DRG-AMX-${uniq()}`,
        name: 'Amoxicillin 500mg (Mox 500)',
        category: 'Pharmaceuticals',
        unit: 'capsule',
        reorderLevel: 20,
        attributes: {
          brand: 'Mox 500',
          generic: 'Amoxicillin',
          strength: '500mg',
          dosage_form: 'capsule',
          schedule: 'H',
          substitutes: [drugCefixime.id],
        },
        status: 'active',
      },
    });

    drugPcm = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        itemType: 'drug',
        code: `DRG-PCM-${uniq()}`,
        name: 'Paracetamol 650mg (Dolo 650)',
        category: 'Pharmaceuticals',
        unit: 'tablet',
        reorderLevel: 30,
        attributes: {
          brand: 'Dolo 650',
          generic: 'Paracetamol',
          strength: '650mg',
          dosage_form: 'tablet',
          schedule: 'OTC',
          otc_allowed: true,
        },
        status: 'active',
      },
    });

    // Stock Paracetamol in counterStore with 2 batches: Earlier expiry and Later expiry
    const futureDate1 = new Date();
    futureDate1.setMonth(futureDate1.getMonth() + 6); // Earlier

    const futureDate2 = new Date();
    futureDate2.setMonth(futureDate2.getMonth() + 12); // Later

    await prisma.stockMovement.create({
      data: {
        hospitalId: testHospitalId,
        itemId: drugPcm.id,
        locationId: counterStoreId,
        batchNo: 'B-PCM-EARLY',
        expiryDate: futureDate1,
        qty: 50,
        rate: 2.0,
        mrp: 3.5,
        purchaseRate: 2.0,
        movementType: 'grn_in',
        reason: 'Initial stock',
      },
    });

    await prisma.stockMovement.create({
      data: {
        hospitalId: testHospitalId,
        itemId: drugPcm.id,
        locationId: counterStoreId,
        batchNo: 'B-PCM-LATER',
        expiryDate: futureDate2,
        qty: 50,
        rate: 2.0,
        mrp: 3.5,
        purchaseRate: 2.0,
        movementType: 'grn_in',
        reason: 'Initial stock',
      },
    });

    // Stock Cefixime (substitute) in counterStore
    await prisma.stockMovement.create({
      data: {
        hospitalId: testHospitalId,
        itemId: drugCefixime.id,
        locationId: counterStoreId,
        batchNo: 'B-CEF-001',
        expiryDate: futureDate2,
        qty: 40,
        rate: 10.0,
        mrp: 18.0,
        purchaseRate: 10.0,
        movementType: 'grn_in',
        reason: 'Initial stock',
      },
    });

    // 5. Patient with allergy and renal impairment observation
    testPatient = await prisma.patient.create({
      data: {
        hospitalId: testHospitalId,
        patientNo: `UHID-${uniq()}`,
        title: 'Mr',
        fullName: 'Vikram Malhotra',
        gender: 'male',
        dob: new Date('1980-05-15'),
        mobile: '9844444444',
      },
    });

    await prisma.allergy.create({
      data: {
        hospitalId: testHospitalId,
        patientId: testPatient.id,
        category: 'drug',
        substance: 'Penicillin',
        severity: 'severe',
        source: 'patient_told',
        status: 'active',
      },
    });

    // 6. OPD Encounter
    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId: testHospitalId,
        patientId: testPatient.id,
        encounterNo: `ENC-${uniq()}`,
        encounterType: 'opd',
        status: 'in_consultation',
        admittedAt: new Date(),
      },
    });

    await prisma.observation.create({
      data: {
        hospitalId: testHospitalId,
        patientId: testPatient.id,
        encounterId: testEncounter.id,
        obsType: 'creatinine',
        valueNum: 1.8, // > 1.4 triggers renal warning
        status: 'valid',
        recordedAt: new Date(),
        recordedBy: doctorUser.id,
        recordedRole: 'doctor',
      },
    });

    // 7. Prescription with 2 orders
    prescriptionNo = `RX-${uniq()}`;

    const orderPcm = await prisma.medicationOrder.create({
      data: {
        hospitalId: testHospitalId,
        patientId: testPatient.id,
        encounterId: testEncounter.id,
        prescriptionNo,
        context: 'opd',
        lineNo: 1,
        drugCode: drugPcm.code,
        name: drugPcm.name,
        formPrefix: 'tab',
        strength: '650mg',
        quantity: 10,
        dose: '1 tablet',
        frequencyCode: 'TID',
        route: 'oral',
        orderKind: 'scheduled',
        substitutionOk: true,
        prescriberId: doctorUser.id,
        status: 'signed',
        signedAt: new Date(),
      },
    });
    orderPcmId = orderPcm.id;

    const orderAmox = await prisma.medicationOrder.create({
      data: {
        hospitalId: testHospitalId,
        patientId: testPatient.id,
        encounterId: testEncounter.id,
        prescriptionNo,
        context: 'opd',
        lineNo: 2,
        drugCode: drugAmox.code,
        name: drugAmox.name,
        formPrefix: 'cap',
        strength: '500mg',
        quantity: 15,
        dose: '1 cap',
        frequencyCode: 'BD',
        route: 'oral',
        orderKind: 'scheduled',
        substitutionOk: true,
        prescriberId: doctorUser.id,
        status: 'signed',
        signedAt: new Date(),
      },
    });
    orderAmoxId = orderAmox.id;
  });

  afterAll(async () => {
    await prisma.alert.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.cashLedgerEntry.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.cashLedger.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.medicationOrder.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.observation.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.allergy.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.encounter.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.patient.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.stockMovement.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.item.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.user.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.location.deleteMany({ where: { hospitalId: testHospitalId } });
    await cleanupHospitalFixture(fixture.hospital.id);
  });

  describe('Prescription Queue (OPD) (PART T4 Module 1)', () => {
    it('lists prescriptions in queue with patient allergies and renal warning badge', async () => {
      const res = await rxService.listPrescriptionQueue(testHospitalId, {
        status: 'pending',
      });

      expect(res.prescriptions.length).toBeGreaterThanOrEqual(1);
      const rx = res.prescriptions.find((p) => p.prescriptionNo === prescriptionNo);
      expect(rx).toBeDefined();
      expect(rx!.patient.name).toBe('Vikram Malhotra');
      expect(rx!.patient.allergies).toHaveLength(1);
      expect(rx!.patient.allergies[0].substance).toBe('Penicillin');
      expect(rx!.patient.renalWarning).toBe(true); // From creatinine > 1.4
      expect(rx!.pharmacyStatus).toBe('pending');
      expect(rx!.totalLines).toBe(2);
      expect(rx!.lock.isLocked).toBe(false);
    });

    it('locks prescription for dispensing (in_progress)', async () => {
      const lockRes = await rxService.openPrescriptionForDispensing(
        testHospitalId,
        prescriptionNo,
        { sub: pharmacistUser.id, name: pharmacistUser.name }
      );

      expect(lockRes.success).toBe(true);
      expect(lockRes.isLocked).toBe(true);
      expect(lockRes.lockedBy).toBe('Rohan Sharma');

      // Second pharmacist attempts to open the same prescription
      const conflictRes = await rxService.openPrescriptionForDispensing(
        testHospitalId,
        prescriptionNo,
        { sub: secondPharmacistUser.id, name: secondPharmacistUser.name }
      );

      expect(conflictRes.success).toBe(false);
      expect(conflictRes.isLocked).toBe(true);
      expect(conflictRes.lockedBy).toBe('Rohan Sharma');

      // Pharmacist explicitly clicks "Release"
      const releaseRes = rxService.releasePrescriptionLock(
        testHospitalId,
        prescriptionNo,
        pharmacistUser.id
      );
      expect(releaseRes).toBe(true);

      // Verify lock is released and can now be locked by second pharmacist
      const reLockRes = await rxService.openPrescriptionForDispensing(
        testHospitalId,
        prescriptionNo,
        { sub: secondPharmacistUser.id, name: secondPharmacistUser.name }
      );
      expect(reLockRes.success).toBe(true);
      expect(reLockRes.lockedBy).toBe('Kavita Patel');
    });

    it('filters by urgency=stat and prioritizes STAT orders at top of queue', async () => {
      // Create a STAT prescription
      const statRxNo = `RX-STAT-${uniq()}`;
      await prisma.medicationOrder.create({
        data: {
          hospitalId: testHospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          prescriptionNo: statRxNo,
          context: 'opd',
          lineNo: 1,
          drugCode: drugPcm.code,
          name: drugPcm.name,
          formPrefix: 'inj',
          strength: '1g',
          quantity: 2,
          dose: '1 vial STAT',
          frequencyCode: 'STAT',
          route: 'iv',
          orderKind: 'stat',
          prescriberId: doctorUser.id,
          status: 'signed',
        },
      });

      const queueRes = await rxService.listPrescriptionQueue(testHospitalId, {
        urgency: 'stat',
      });

      expect(queueRes.prescriptions.length).toBeGreaterThanOrEqual(1);
      const statRx = queueRes.prescriptions.find((p) => p.prescriptionNo === statRxNo);
      expect(statRx).toBeDefined();
      expect(statRx!.urgency).toBe('stat');

      // Check sorting: STAT orders are placed at the top
      const allQueue = await rxService.listPrescriptionQueue(testHospitalId, { status: 'all' });
      expect(allQueue.prescriptions[0].urgency).toBe('stat');
    });
  });

  describe('Prescription Detail & FEFO Batch Suggestion (One-Call) (PART T4 Module 2)', () => {
    it('returns prescription lines with FEFO suggested batches and substitutes', async () => {
      const detail = await rxService.loadPrescriptionWithBatchSuggestions(
        testHospitalId,
        prescriptionNo,
        counterStoreId
      );

      expect(detail).toBeDefined();
      expect(detail.prescriptionNo).toBe(prescriptionNo);
      expect(detail.patient.name).toBe('Vikram Malhotra');
      expect(detail.patient.renalWarning).toBe(true);
      expect(detail.lines).toHaveLength(2);

      // Line 1: Paracetamol (Stocked)
      const line1 = detail.lines.find((l) => l.item.code === drugPcm.code);
      expect(line1).toBeDefined();
      expect(line1.prescribedQty).toBe(10);
      expect(line1.pendingQty).toBe(10);
      expect(line1.suggestedBatches).toHaveLength(1);
      // Verify FEFO chose earlier batch first
      expect(line1.suggestedBatches[0].batchNo).toBe('B-PCM-EARLY');
      expect(line1.suggestedBatches[0].suggestedQty).toBe(10);
      expect(line1.suggestedBatches[0].mrp).toBe(3.5);

      // Line 2: Amoxicillin (Out of Stock, Substitute Cefixime suggested)
      const line2 = detail.lines.find((l) => l.item.code === drugAmox.code);
      expect(line2).toBeDefined();
      expect(line2.prescribedQty).toBe(15);
      expect(line2.counterStoreStock).toBe(0);
      expect(line2.suggestedBatches).toHaveLength(0);
      expect(line2.substitutes).toHaveLength(1);
      expect(line2.substitutes[0].name).toContain('Cefixime');
      expect(line2.substitutes[0].availableQty).toBe(40);
      expect(line2.substitutes[0].mrp).toBe(18.0);
    });

    it('automatically finds generic substitutes from formulary when explicit substitutes array is not defined', async () => {
      const drugIbuBrandA = await prisma.item.create({
        data: {
          hospitalId: testHospitalId,
          itemType: 'drug',
          code: `DRG-IBU-A-${uniq()}`,
          name: 'Brufen 400',
          category: 'Pharmaceuticals',
          unit: 'tablet',
          attributes: { generic: 'Ibuprofen', brand: 'Brufen' },
        },
      });
      const drugIbuBrandB = await prisma.item.create({
        data: {
          hospitalId: testHospitalId,
          itemType: 'drug',
          code: `DRG-IBU-B-${uniq()}`,
          name: 'Ibugesic 400',
          category: 'Pharmaceuticals',
          unit: 'tablet',
          attributes: { generic: 'Ibuprofen', brand: 'Ibugesic' },
        },
      });
      await prisma.stockMovement.create({
        data: {
          hospitalId: testHospitalId,
          itemId: drugIbuBrandB.id,
          locationId: counterStoreId,
          batchNo: 'B-IBU-B',
          expiryDate: new Date('2028-06-30'),
          qty: 25,
          rate: 2.0,
          mrp: 3.0,
          purchaseRate: 1.5,
          movementType: 'grn_in',
        },
      });

      const rxGenNo = `RX-GEN-${uniq()}`;
      await prisma.medicationOrder.create({
        data: {
          hospitalId: testHospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          prescriptionNo: rxGenNo,
          context: 'opd',
          lineNo: 1,
          drugCode: drugIbuBrandA.code,
          name: drugIbuBrandA.name,
          formPrefix: 'tab',
          frequencyCode: 'TID',
          route: 'oral',
          prescriberId: doctorUser.id,
          quantity: 10,
          substitutionOk: true,
          status: 'signed',
        },
      });

      const detail = await rxService.loadPrescriptionWithBatchSuggestions(
        testHospitalId,
        rxGenNo,
        counterStoreId
      );

      const line = detail.lines[0];
      expect(line.counterStoreStock).toBe(0);
      expect(line.substitutes.length).toBeGreaterThanOrEqual(1);
      expect(line.substitutes.some((s: any) => s.name === 'Ibugesic 400')).toBe(true);
    });
  });

  describe('Clarify / Query Doctor Flow (PART T4 Module 2)', () => {
    it('sends clarification query to doctor and alerts doctor', async () => {
      const queried = await rxService.queryDoctor(
        testHospitalId,
        orderAmoxId,
        {
          question: 'Patient has severe Penicillin allergy. Please consider substituting with Cefixime.',
          reason: 'allergy_conflict',
        },
        { sub: pharmacistUser.id, name: pharmacistUser.name }
      );

      expect(queried).toBeDefined();
      expect(queried.pharmacyStatus).toBe('queried');
      const queryPayload = queried.pharmacyQuery as any;
      expect(queryPayload.question).toContain('severe Penicillin allergy');
      expect(queryPayload.reason).toBe('allergy_conflict');
      expect(queryPayload.byName).toBe('Rohan Sharma');

      // Verify alert was generated for doctor
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId: testHospitalId,
          sourceId: orderAmoxId,
          alertType: 'pharmacy_query',
        },
      });
      expect(alert).toBeDefined();
      expect(alert!.toUserId).toBe(doctorUser.id);
      expect(alert!.message).toContain('severe Penicillin allergy');
    });

    it('records doctor answer and resets status to pending', async () => {
      const answered = await rxService.answerDoctorQuery(
        testHospitalId,
        orderAmoxId,
        {
          answer: 'Approved. Please dispense Cefixime 200mg instead.',
          newStatus: 'pending',
        },
        { sub: doctorUser.id, name: doctorUser.name }
      );

      expect(answered.pharmacyStatus).toBe('pending');
      const queryPayload = answered.pharmacyQuery as any;
      expect(queryPayload.answer).toContain('Please dispense Cefixime');
      expect(queryPayload.answeredByName).toBe('Dr. Anita Roy');
    });
  });

  describe('Pharmacy Cash Drawer Shift Ledger (PART T4 Module 5)', () => {
    let ledgerId: string;

    it('rejects opening shift on non-pharmacy counter (400 NOT_PHARMACY_COUNTER)', async () => {
      await expect(
        ledgerService.openShift(
          testHospitalId,
          {
            counterId: receptionCounterId,
            shiftName: 'Morning Shift',
            openingBalance: 1000,
          },
          pharmacistUser.id
        )
      ).rejects.toThrow(/not designated as a pharmacy counter/i);
    });

    it('opens pharmacy counter shift successfully with opening float', async () => {
      const ledger = await ledgerService.openShift(
        testHospitalId,
        {
          counterId: pharmacyCounterId,
          shiftName: 'Morning Shift',
          openingBalance: 1500,
          openingDenoms: { '500': 2, '200': 2, '100': 1 },
        },
        pharmacistUser.id
      );

      expect(ledger).toBeDefined();
      expect(ledger.status).toBe('open');
      expect(Number(ledger.openingBalance)).toBe(1500);
      expect(ledger.counterId).toBe(pharmacyCounterId);
      ledgerId = ledger.id;
    });

    it('rejects opening a second shift on same counter for same pharmacist (409)', async () => {
      await expect(
        ledgerService.openShift(
          testHospitalId,
          {
            counterId: pharmacyCounterId,
            shiftName: 'Duplicate Shift',
            openingBalance: 1000,
          },
          pharmacistUser.id
        )
      ).rejects.toThrow(/already has an open cash ledger/i);
    });

    it('retrieves current open shift with live balance', async () => {
      const live = await ledgerService.getCurrentShift(
        testHospitalId,
        pharmacistUser.id,
        pharmacyCounterId
      );

      expect(live).toBeDefined();
      expect(live!.ledger.id).toBe(ledgerId);
      expect(live!.liveSummary.openingBalance).toBe(1500);
      expect(live!.liveSummary.expectedClosing).toBe(1500);
    });

    it('records petty drawer expenditure (float out)', async () => {
      const entry = await ledgerService.recordEntry(
        testHospitalId,
        ledgerId,
        {
          entryType: 'float_out',
          amount: 200,
          direction: 'out',
          reason: 'Coin change procurement',
        },
        pharmacistUser.id
      );

      expect(entry).toBeDefined();
      expect(Number(entry.amount)).toBe(200);

      // Verify expected closing updated
      const live = await ledgerService.getCurrentShift(testHospitalId, pharmacistUser.id);
      expect(live!.liveSummary.expectedClosing).toBe(1300); // 1500 - 200
    });

    it('closes shift with counted denominations and discrepancy calculation', async () => {
      const closed = await ledgerService.closeShift(
        testHospitalId,
        ledgerId,
        {
          countedClosing: 1300,
          closingDenoms: { '500': 2, '200': 1, '100': 1 },
        },
        { sub: pharmacistUser.id, role: 'pharmacist' }
      );

      expect(closed).toBeDefined();
      expect(closed.status).toBe('closed');
      expect(Number(closed.countedClosing)).toBe(1300);
      expect(Number(closed.difference)).toBe(0);
    });

    it('hands over shift to accounts / float kept', async () => {
      const handover = await ledgerService.handoverShift(
        testHospitalId,
        ledgerId,
        {
          toAccounts: 800,
          floatKept: 500,
        },
        pharmacistUser.id
      );

      expect(handover).toBeDefined();
      expect(handover.status).toBe('handed_over');
    });
  });
});
