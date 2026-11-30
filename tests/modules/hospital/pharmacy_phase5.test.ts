import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import * as wardService from '../../../src/modules/hospital/pharmacy/ward/ward.service';

describe('Phase 5 - IPD Ward Supply & Requests (PART T4 Module 2)', () => {
  let fixture: any;
  let testHospitalId: string;
  let pharmacyStoreId: string;
  let wardLocationId: string;
  let bedLocationId: string;
  let pharmacistUser: any;
  let doctorUser: any;
  let admittedEncounterId: string;
  let admittedPatientId: string;
  let drugInjPcm: any;
  let drugInjCeftriaxone: any;
  let scheduledOrderId: string;
  let statOrderId: string;

  beforeAll(async () => {
    // 1. Hospital fixture
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'ipd', 'pharmacy', 'store', 'clinical'],
    });
    testHospitalId = fixture.hospital.id;

    // 2. Pharmacy settings (ipd_supply_hours = 24, discharge_meds_billing = 'ipd_final_bill')
    await prisma.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId: testHospitalId, section: 'pharmacy' } },
      update: {
        value: {
          ipd_supply_hours: 24,
          discharge_meds_billing: 'ipd_final_bill',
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
          round_off: 'nearest_1',
          mrp_inclusive_gst: true,
        },
      },
    });

    // 3. Locations: Pharmacy Main Store, Ward, and Bed
    const store = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        locationType: 'store',
        code: `STR-MAIN-${uniq()}`,
        name: 'Central Pharmacy Store',
        attributes: { store_type: 'central' },
        status: 'active',
      },
    });
    pharmacyStoreId = store.id;

    const ward = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        locationType: 'ward',
        code: `WRD-ICU-${uniq()}`,
        name: 'Intensive Care Unit (ICU)',
        status: 'active',
      },
    });
    wardLocationId = ward.id;

    const bed = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        locationType: 'bed',
        parentId: ward.id,
        code: `BED-ICU-01-${uniq()}`,
        name: 'Bed ICU-01',
        bedStatus: 'available',
        status: 'active',
      },
    });
    bedLocationId = bed.id;

    // 4. Users
    pharmacistUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Rohan RPh',
        email: `rohan-${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'pharmacist',
        passwordHash: 'dummy-hash',
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'PHARM-REG-8822',
            registration_expiry: '2028-12-31',
          },
        },
      },
    });

    doctorUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Dr. Anita Roy (MD)',
        email: `dr.anita-${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'doctor',
        passwordHash: 'dummy-hash',
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'MCI-REG-4433',
            registration_expiry: '2028-12-31',
          },
        },
      },
    });

    // 5. Patient & Admitted Encounter
    const patient = await prisma.patient.create({
      data: {
        hospitalId: testHospitalId,
        patientNo: `PAT-IPD-${uniq()}`,
        title: 'Mr',
        fullName: 'Ramesh Patel',
        gender: 'male',
        dob: new Date('1975-06-15'),
        mobile: '9844444444',
        status: 'active',
      },
    });
    admittedPatientId = patient.id;

    const encounter = await prisma.encounter.create({
      data: {
        hospitalId: testHospitalId,
        encounterNo: `ENC-IPD-${uniq()}`,
        patientId: patient.id,
        encounterType: 'ipd',
        status: 'admitted',
        admittedAt: new Date(),
      },
    });
    admittedEncounterId = encounter.id;

    // Assign bed to encounter
    await prisma.encounterLocation.create({
      data: {
        hospitalId: testHospitalId,
        encounterId: encounter.id,
        bedId: bed.id,
        status: 'occupied',
        occupiedAt: new Date(),
      },
    });

    // Clinical markers: Allergy + Renal Warning (creatinine 1.9 > 1.4)
    await prisma.allergy.create({
      data: {
        hospitalId: testHospitalId,
        patientId: patient.id,
        substance: 'Penicillin',
        category: 'drug',
        source: 'patient_told',
        status: 'active',
      },
    });

    await prisma.observation.create({
      data: {
        hospitalId: testHospitalId,
        encounterId: encounter.id,
        patientId: patient.id,
        obsType: 'creatinine',
        subType: 'lab_serum',
        valueNum: 1.9,
        unit: 'mg/dL',
        recordedAt: new Date(),
        recordedBy: doctorUser.id,
        recordedRole: 'doctor',
      },
    });

    await prisma.observation.create({
      data: {
        hospitalId: testHospitalId,
        encounterId: encounter.id,
        patientId: patient.id,
        obsType: 'weight',
        subType: 'vital',
        valueNum: 72.5,
        unit: 'kg',
        recordedAt: new Date(),
        recordedBy: doctorUser.id,
        recordedRole: 'doctor',
      },
    });

    // 6. Drugs & Stock
    drugInjPcm = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        itemType: 'drug',
        code: `DRG-INJ-PCM-${uniq()}`,
        name: 'Paracetamol IV Infusion 100ml',
        category: 'Injectables',
        unit: 'vial',
        reorderLevel: 10,
        gstPercent: 12,
        attributes: {
          brand: 'PCM-IV',
          generic: 'Paracetamol',
          strength: '1000mg/100ml',
          dosage_form: 'injection',
          schedule: 'OTC',
          otc_allowed: true,
        },
        status: 'active',
      },
    });

    drugInjCeftriaxone = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        itemType: 'drug',
        code: `DRG-INJ-CEF-${uniq()}`,
        name: 'Ceftriaxone 1g Injection',
        category: 'Antibiotics',
        unit: 'vial',
        reorderLevel: 10,
        gstPercent: 12,
        attributes: {
          brand: 'Monocef 1g',
          generic: 'Ceftriaxone',
          strength: '1g',
          dosage_form: 'injection',
          schedule: 'H',
          otc_allowed: false,
        },
        status: 'active',
      },
    });

    // Add initial stock in central store
    await prisma.stockMovement.create({
      data: {
        hospitalId: testHospitalId,
        itemId: drugInjPcm.id,
        locationId: pharmacyStoreId,
        batchNo: 'B-IVPCM-101',
        expiryDate: new Date('2027-12-31'),
        qty: 100,
        rate: 65,
        mrp: 85,
        purchaseRate: 50,
        movementType: 'grn_in',
        referenceType: 'initial_stock',
        reason: 'Initial ward stock test'.slice(0, 60),
        createdBy: pharmacistUser.id,
      },
    });

    await prisma.stockMovement.create({
      data: {
        hospitalId: testHospitalId,
        itemId: drugInjCeftriaxone.id,
        locationId: pharmacyStoreId,
        batchNo: 'B-CEF-201',
        expiryDate: new Date('2028-06-30'),
        qty: 50,
        rate: 90,
        mrp: 120,
        purchaseRate: 75,
        movementType: 'grn_in',
        referenceType: 'initial_stock',
        reason: 'Initial antibiotic stock'.slice(0, 60),
        createdBy: pharmacistUser.id,
      },
    });

    // 7. Medication Orders (1 Scheduled, 1 STAT)
    const rxNo = `RX-IPD-${uniq()}`;
    const ordSched = await prisma.medicationOrder.create({
      data: {
        hospitalId: testHospitalId,
        patientId: patient.id,
        encounterId: encounter.id,
        prescriptionNo: rxNo,
        context: 'ipd',
        lineNo: 1,
        drugCode: drugInjPcm.code,
        name: drugInjPcm.name,
        formPrefix: 'Inj',
        strength: '1000mg',
        dose: '1 vial',
        frequencyCode: 'TID',
        route: 'IV',
        durationValue: 3,
        durationUnit: 'days',
        quantity: 3,
        orderKind: 'scheduled',
        prescriberId: doctorUser.id,
        status: 'active',
        pharmacyStatus: 'pending',
      },
    });
    scheduledOrderId = ordSched.id;

    const ordStat = await prisma.medicationOrder.create({
      data: {
        hospitalId: testHospitalId,
        patientId: patient.id,
        encounterId: encounter.id,
        prescriptionNo: rxNo,
        context: 'ipd',
        lineNo: 2,
        drugCode: drugInjCeftriaxone.code,
        name: drugInjCeftriaxone.name,
        formPrefix: 'Inj',
        strength: '1g',
        dose: '1g',
        frequencyCode: 'STAT',
        route: 'IV',
        durationValue: 1,
        durationUnit: 'days',
        quantity: 1,
        orderKind: 'stat',
        prescriberId: doctorUser.id,
        status: 'active',
        pharmacyStatus: 'pending',
      },
    });
    statOrderId = ordStat.id;
  });

  afterAll(async () => {
    await prisma.charge.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.stockMovement.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.dispensation.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.stockDocument.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.medicationOrder.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.observation.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.allergy.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.alert.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.encounterLocation.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.encounter.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.patient.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.item.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.user.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.location.deleteMany({ where: { hospitalId: testHospitalId } });
    await cleanupHospitalFixture(fixture.hospital.id);
  });

  describe('IPD Medication Queue & Clinical Verification (PART T4 Module 2)', () => {
    it('retrieves active admitted patients grouped by ward/bed with clinical strip & FEFO batch suggestions', async () => {
      const queue = await wardService.getWardOrdersQueue(
        testHospitalId,
        { status: 'all' },
        pharmacyStoreId
      );

      expect(queue.length).toBeGreaterThanOrEqual(1);
      const entry = queue.find((q: any) => q.encounterId === admittedEncounterId);
      expect(entry).toBeDefined();

      // Clinical strip checks
      expect(entry.clinicalStrip.allergies).toContain('Penicillin');
      expect(entry.clinicalStrip.renalAlert).toBe(true); // Creatinine 1.9 > 1.4
      expect(entry.clinicalStrip.weight).toBe(72.5);

      // Ward / Bed location checks
      expect(entry.ward.name).toContain('Intensive Care Unit');
      expect(entry.ward.bed).toContain('Bed ICU-01');

      // Orders & FEFO batch suggestions
      expect(entry.orders).toHaveLength(2);
      const statOrder = entry.orders.find((o: any) => o.id === statOrderId);
      expect(statOrder.isStat).toBe(true);
      expect(statOrder.suggestedBatches.length).toBeGreaterThan(0);
      expect(statOrder.suggestedBatches[0].batchNo).toBe('B-CEF-201');
    });

    it('allows credentialed pharmacist to verify an order', async () => {
      const res = await wardService.verifyOrder(
        testHospitalId,
        { orderId: scheduledOrderId, note: 'Dose and route confirmed' },
        { sub: pharmacistUser.id, role: 'pharmacist' }
      );

      expect(res.pharmacyStatus).toBe('verified');
      expect(res.pharmacyNote).toBe('Dose and route confirmed');
    });

    it('allows pharmacist to query doctor regarding renal dose adjustment and raises alert', async () => {
      const res = await wardService.queryOrder(
        testHospitalId,
        {
          orderId: scheduledOrderId,
          question: 'Patient has high serum creatinine (1.9). Please reconfirm dose frequency.',
        },
        { sub: pharmacistUser.id, role: 'pharmacist', name: 'Rohan RPh' }
      );

      expect(res.pharmacyStatus).toBe('queried');
      const q = res.pharmacyQuery as any;
      expect(q.question).toContain('serum creatinine');

      // Verify doctor alert created
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId: testHospitalId,
          toUserId: doctorUser.id,
          alertType: 'pharmacy_query',
        },
      });
      expect(alert).toBeDefined();
      expect(alert!.message).toContain('serum creatinine');
    });
  });

  describe('IPD Supply & Running Bill Charges (PART T4 Module 2)', () => {
    it('supplies medication orders, locks inventory, posts unbilled charges, and creates NO bill or payment', async () => {
      // Supply 3 vials of IV Paracetamol for 24 hours
      const supplyRes = await wardService.supplyIpdOrders(
        testHospitalId,
        {
          storeId: pharmacyStoreId,
          encounterId: admittedEncounterId,
          patientId: admittedPatientId,
          supplyHours: 24,
          lines: [
            {
              orderId: scheduledOrderId,
              itemId: drugInjPcm.id,
              batchNo: 'B-IVPCM-101',
              qty: 3,
              mrp: 85,
            },
          ],
        },
        { sub: pharmacistUser.id, role: 'pharmacist' }
      );

      expect(supplyRes.dispensation).toBeDefined();
      expect(supplyRes.dispensation.kind).toBe('ipd_supply');
      expect(supplyRes.dispensation.chargesPosted).toBe(true);

      // Verify stock movement created (negative issue out)
      const sm = await prisma.stockMovement.findFirst({
        where: {
          hospitalId: testHospitalId,
          referenceId: supplyRes.dispensation.id,
          movementType: 'ipd_issue_out',
        },
      });
      expect(sm).toBeDefined();
      expect(Number(sm!.qty)).toBe(-3);

      // Verify charges posted to running bill with status 'unbilled'
      const charge = await prisma.charge.findFirst({
        where: {
          hospitalId: testHospitalId,
          sourceId: supplyRes.dispensation.id,
          sourceType: 'pharmacy',
        },
      });
      expect(charge).toBeDefined();
      expect(charge!.status).toBe('unbilled');
      expect(Number(charge!.qty)).toBe(3);
      expect(Number(charge!.rate)).toBe(85);
      expect(Number(charge!.gross)).toBe(255); // 3 * 85 = 255
      expect(charge!.billId).toBeNull(); // No bill attached yet

      // Verify NO bills or payments created
      const billCount = await prisma.bill.count({ where: { hospitalId: testHospitalId } });
      const payCount = await prisma.payment.count({ where: { hospitalId: testHospitalId } });
      expect(billCount).toBe(0);
      expect(payCount).toBe(0);

      // Verify medication order status updated to 'dispensed' with suppliedUntil timestamp
      const ord = await prisma.medicationOrder.findUniqueOrThrow({
        where: { id: scheduledOrderId },
      });
      expect(ord.pharmacyStatus).toBe('dispensed');
      expect(ord.suppliedUntil).toBeDefined();
      expect(new Date(ord.suppliedUntil!).getTime()).toBeGreaterThan(Date.now());
    });

    it('fast-tracks STAT emergency order supply', async () => {
      const res = await wardService.supplyIpdOrders(
        testHospitalId,
        {
          storeId: pharmacyStoreId,
          encounterId: admittedEncounterId,
          patientId: admittedPatientId,
          isStat: true,
          lines: [
            {
              orderId: statOrderId,
              itemId: drugInjCeftriaxone.id,
              batchNo: 'B-CEF-201',
              qty: 1,
              mrp: 120,
            },
          ],
        },
        { sub: pharmacistUser.id, role: 'pharmacist' }
      );

      expect(res.dispensation.kind).toBe('stat');
      expect(res.chargesCount).toBe(1);
    });

    it('rejects supply if order has been discontinued/stopped by doctor', async () => {
      // Mark an order stopped
      const stoppedOrder = await prisma.medicationOrder.create({
        data: {
          hospitalId: testHospitalId,
          patientId: admittedPatientId,
          encounterId: admittedEncounterId,
          prescriptionNo: `RX-STP-${uniq()}`,
          context: 'ipd',
          lineNo: 1,
          drugCode: drugInjPcm.code,
          name: drugInjPcm.name,
          formPrefix: 'Inj',
          frequencyCode: 'TID',
          route: 'IV',
          prescriberId: doctorUser.id,
          status: 'stopped',
          stopReason: 'Adverse reaction noted',
        },
      });

      await expect(
        wardService.supplyIpdOrders(
          testHospitalId,
          {
            storeId: pharmacyStoreId,
            encounterId: admittedEncounterId,
            patientId: admittedPatientId,
            lines: [
              {
                orderId: stoppedOrder.id,
                itemId: drugInjPcm.id,
                batchNo: 'B-IVPCM-101',
                qty: 1,
                mrp: 85,
              },
            ],
          },
          { sub: pharmacistUser.id, role: 'pharmacist' }
        )
      ).rejects.toMatchObject({
        code: 'MEDICATION_ORDER_STOPPED',
      });
    });
  });

  describe('Ward Indents & Bulk Floor Stock (PART T4 Module 2)', () => {
    it('fulfills patient-specific ward indent and posts charges to running bill', async () => {
      // 1. Create patient-specific requisition from ward
      const indent = await prisma.stockDocument.create({
        data: {
          hospitalId: testHospitalId,
          docType: 'requisition',
          docNo: `IND-PAT-${uniq()}`,
          fromLocationId: wardLocationId,
          toLocationId: pharmacyStoreId,
          lines: [
            {
              itemId: drugInjPcm.id,
              qty: 2,
              patientId: admittedPatientId,
              encounterId: admittedEncounterId,
            },
          ],
          status: 'submitted',
        },
      });

      const res = await wardService.fulfillWardIndent(
        testHospitalId,
        {
          indentId: indent.id,
          storeId: pharmacyStoreId,
          lines: [
            {
              itemId: drugInjPcm.id,
              batchNo: 'B-IVPCM-101',
              qty: 2,
              mrp: 85,
            },
          ],
        },
        { sub: pharmacistUser.id, role: 'pharmacist' }
      );

      expect(res.isPatientSpecific).toBe(true);
      expect(res.dispensation.kind).toBe('ward_indent');
      expect(res.indent.status).toBe('posted');

      // Check charge posted
      const charge = await prisma.charge.findFirst({
        where: {
          hospitalId: testHospitalId,
          sourceId: res.dispensation.id,
        },
      });
      expect(charge).toBeDefined();
      expect(Number(charge!.gross)).toBe(170); // 2 * 85
    });

    it('fulfills ward floor-stock bulk indent as stock transfer without charging patient', async () => {
      // 1. Bulk requisition for ward general stock (e.g. 10 vials of IV Paracetamol)
      const indent = await prisma.stockDocument.create({
        data: {
          hospitalId: testHospitalId,
          docType: 'requisition',
          docNo: `IND-BULK-${uniq()}`,
          fromLocationId: wardLocationId,
          toLocationId: pharmacyStoreId,
          lines: [
            {
              itemId: drugInjPcm.id,
              qty: 10,
            },
          ],
          status: 'submitted',
        },
      });

      const res = await wardService.fulfillWardIndent(
        testHospitalId,
        {
          indentId: indent.id,
          storeId: pharmacyStoreId,
          lines: [
            {
              itemId: drugInjPcm.id,
              batchNo: 'B-IVPCM-101',
              qty: 10,
              mrp: 85,
            },
          ],
        },
        { sub: pharmacistUser.id, role: 'pharmacist' }
      );

      expect(res.isPatientSpecific).toBe(false);
      expect(res.indent.status).toBe('posted');

      // Check transfer movements: ward_indent_out from pharmacy store, transfer_in to ward
      const outMove = await prisma.stockMovement.findFirst({
        where: {
          hospitalId: testHospitalId,
          referenceId: indent.id,
          movementType: 'ward_indent_out',
        },
      });
      expect(outMove).toBeDefined();
      expect(Number(outMove!.qty)).toBe(-10);

      const inMove = await prisma.stockMovement.findFirst({
        where: {
          hospitalId: testHospitalId,
          referenceId: indent.id,
          movementType: 'transfer_in',
          locationId: wardLocationId,
        },
      });
      expect(inMove).toBeDefined();
      expect(Number(inMove!.qty)).toBe(10);
    });
  });

  describe('Discharge Medications Dispensing (PART T4 Module 2)', () => {
    it('dispenses discharge medicines and posts charges to running bill when policy is ipd_final_bill', async () => {
      const res = (await wardService.dispenseDischargeMedications(
        testHospitalId,
        {
          storeId: pharmacyStoreId,
          encounterId: admittedEncounterId,
          patientId: admittedPatientId,
          lines: [
            {
              itemId: drugInjCeftriaxone.id,
              batchNo: 'B-CEF-201',
              qty: 2,
              mrp: 120,
            },
          ],
        },
        { sub: pharmacistUser.id, role: 'pharmacist' }
      )) as any;

      expect(res.billingMode).toBe('ipd_final_bill');
      expect(res.dispensation.kind).toBe('discharge');

      // Verify charge posted with source_ref: 'discharge'
      const charge = await prisma.charge.findFirst({
        where: {
          hospitalId: testHospitalId,
          sourceId: res.dispensation.id,
          sourceRef: 'discharge',
        },
      });
      expect(charge).toBeDefined();
      expect(Number(charge!.gross)).toBe(240); // 2 * 120

      // Verify encounter discharge milestones updated
      const enc = await prisma.encounter.findUniqueOrThrow({
        where: { id: admittedEncounterId },
      });
      const dischargeMeta = enc.discharge as any;
      expect(dischargeMeta?.milestones?.discharge_medicines_dispensed).toBe(true);
    });

    it('retrieves the pending discharge medicines queue', async () => {
      // Create a discharge prescription order
      const disRxNo = `RX-DIS-${uniq()}`;
      await prisma.medicationOrder.create({
        data: {
          hospitalId: testHospitalId,
          patientId: admittedPatientId,
          encounterId: admittedEncounterId,
          prescriptionNo: disRxNo,
          context: 'discharge',
          lineNo: 1,
          drugCode: drugInjCeftriaxone.code,
          name: drugInjCeftriaxone.name,
          formPrefix: 'tab',
          frequencyCode: 'BD',
          route: 'oral',
          quantity: 10,
          prescriberId: doctorUser.id,
          status: 'signed',
        },
      });

      const queue = await wardService.getDischargeMedicinesQueue(testHospitalId);
      expect(queue.length).toBeGreaterThanOrEqual(1);
      const encItem = queue.find((q) => q.encounterId === admittedEncounterId);
      expect(encItem).toBeDefined();
      expect(encItem!.patient.name).toBe('Ramesh Patel');
      expect(encItem!.dischargeOrders.some((o: any) => o.prescriptionNo === disRxNo)).toBe(true);
    });

    it('supports search filtering in ward orders queue', async () => {
      const matchRes = await wardService.getWardOrdersQueue(
        testHospitalId,
        { status: 'all', search: 'Ramesh' },
        pharmacyStoreId
      );
      expect(matchRes.length).toBeGreaterThanOrEqual(1);

      const noMatchRes = await wardService.getWardOrdersQueue(
        testHospitalId,
        { status: 'all', search: 'NonExistentPatientXYZ' },
        pharmacyStoreId
      );
      expect(noMatchRes.length).toBe(0);
    });

    it('rejects supply if order status is cancelled', async () => {
      const cancelledOrder = await prisma.medicationOrder.create({
        data: {
          hospitalId: testHospitalId,
          patientId: admittedPatientId,
          encounterId: admittedEncounterId,
          prescriptionNo: `RX-CNL-${uniq()}`,
          context: 'ipd',
          lineNo: 1,
          drugCode: drugInjPcm.code,
          name: drugInjPcm.name,
          formPrefix: 'Inj',
          frequencyCode: 'TID',
          route: 'IV',
          prescriberId: doctorUser.id,
          status: 'cancelled',
        },
      });

      await expect(
        wardService.supplyIpdOrders(
          testHospitalId,
          {
            storeId: pharmacyStoreId,
            encounterId: admittedEncounterId,
            patientId: admittedPatientId,
            lines: [
              {
                orderId: cancelledOrder.id,
                itemId: drugInjPcm.id,
                batchNo: 'B-IVPCM-101',
                qty: 1,
                mrp: 85,
              },
            ],
          },
          { sub: pharmacistUser.id, role: 'pharmacist' }
        )
      ).rejects.toMatchObject({
        code: 'MEDICATION_ORDER_STOPPED',
      });
    });
  });
});
