import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import { PharmacyHandoverService } from '../../../src/modules/hospital/pharmacy/handover/handover.service';
import { PharmacyDashboardService } from '../../../src/modules/hospital/pharmacy/dashboard/dashboard.service';
import { PharmacyReportsService } from '../../../src/modules/hospital/pharmacy/reports/reports.service';
import {
  runPharmacyExpiryAlertsAndQuarantine,
  runPharmacyReorderMonitor,
  runPharmacyStandingRecallsMonitor,
  runPharmacyHandoverAckTimeout,
} from '../../../src/modules/hospital/pharmacy/scheduler/pharmacy.scheduler';
import { getLiveStockForDoctorsCore } from '../../../src/modules/hospital/core/stock/stock.service';
import * as ledgerService from '../../../src/modules/hospital/pharmacy/ledger/ledger.service';

describe('Phase 7 - Shift Handover, Dashboard, Reports, Scheduler & Live Stock (PART T4 Modules 11, 12, 13, 14, 15)', () => {
  let fixture: any;
  let testHospitalId: string;
  let pharmacyStoreId: string;
  let quarantineStoreId: string;
  let counterLocationId: string;
  let wardLocationId: string;
  let bedLocationId: string;
  let pharmacistUser: any;
  let incomingPharmacist: any;
  let inchargeUser: any;
  let doctorUser: any;
  let testPatientId: string;
  let testEncounterId: string;
  let drugA: any;
  let drugB: any;
  let drugExpired: any;
  let testHandoverId: string;
  let testBillId: string;

  beforeAll(async () => {
    // 1. Hospital fixture
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'ipd', 'pharmacy', 'store', 'clinical'],
    });
    testHospitalId = fixture.hospital.id;

    // 2. Pharmacy settings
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

    // 3. Locations
    const centralStore = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `STR-PH7-CEN-${uniq()}`,
        name: `Central Pharmacy ${uniq()}`,
        locationType: 'store',
        status: 'active',
        attributes: { store_type: 'central' },
      },
    });
    pharmacyStoreId = centralStore.id;

    const quarantineStore = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `STR-PH7-QUAR-${uniq()}`,
        name: `Quarantine Store ${uniq()}`,
        locationType: 'store',
        status: 'active',
        attributes: { store_type: 'quarantine' },
      },
    });
    quarantineStoreId = quarantineStore.id;

    const counter = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `CNT-PH7-${uniq()}`,
        name: `Pharmacy Counter 1 ${uniq()}`,
        locationType: 'counter',
        status: 'active',
        attributes: { counter_kind: 'pharmacy', store_id: pharmacyStoreId },
      },
    });
    counterLocationId = counter.id;

    const ward = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `WRD-PH7-${uniq()}`,
        name: `ICU Ward ${uniq()}`,
        locationType: 'ward',
        status: 'active',
      },
    });
    wardLocationId = ward.id;

    const bed = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `BED-PH7-${uniq()}`,
        parentId: wardLocationId,
        name: `Bed ICU-01 ${uniq()}`,
        locationType: 'bed',
        bedStatus: 'available',
        status: 'active',
      },
    });
    bedLocationId = bed.id;

    // 4. Users
    const futureExpiry = new Date(Date.now() + 365 * 86400000).toISOString();
    pharmacistUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        email: `pharmacist_${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        passwordHash: 'dummy',
        name: 'Primary Pharmacist',
        role: 'staff',
        subRole: 'pharmacist',
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'PHARM-REG-001',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    incomingPharmacist = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        email: `incoming_${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        passwordHash: 'dummy',
        name: 'Incoming Pharmacist',
        role: 'staff',
        subRole: 'pharmacist',
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'PHARM-REG-002',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    inchargeUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        email: `incharge_${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        passwordHash: 'dummy',
        name: 'Pharmacy Incharge',
        role: 'staff',
        subRole: 'pharmacy_incharge',
        status: 'active',
      },
    });

    doctorUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        email: `doctor_${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        passwordHash: 'dummy',
        name: 'Dr. House',
        role: 'doctor',
        status: 'active',
      },
    });

    // 5. Patient & Encounter
    const patient = await prisma.patient.create({
      data: {
        hospitalId: testHospitalId,
        patientNo: `PAT-PH7-${uniq()}`,
        title: 'Mr',
        fullName: 'John Doe',
        gender: 'male',
        dob: new Date('1990-01-01'),
        mobile: '9876543210',
        status: 'active',
      },
    });
    testPatientId = patient.id;

    const enc = await prisma.encounter.create({
      data: {
        hospitalId: testHospitalId,
        encounterNo: `ENC-PH7-${uniq()}`,
        patientId: testPatientId,
        encounterType: 'ipd',
        status: 'admitted',
        currentBedId: bedLocationId,
        doctorUserId: doctorUser.id,
        admittedAt: new Date(),
      },
    });
    testEncounterId = enc.id;

    // 6. Items
    drugA = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        code: `DRUG-A-${uniq()}`,
        name: 'Diazepam 5mg',
        itemType: 'drug',
        category: 'Pharmacy',
        unit: 'tablet',
        status: 'active',
        reorderLevel: 50,
        gstPercent: 12,
        attributes: {
          generic: 'Diazepam',
          brand: 'Valium',
          strength: '5mg',
          dosage_form: 'tablet',
          schedule: 'X',
          controlled: true,
          reorder_level: 50,
          hsn: '30049099',
          gst_percent: 12,
        },
      },
    });

    drugB = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        code: `DRUG-B-${uniq()}`,
        name: 'Paracetamol 500mg',
        itemType: 'drug',
        category: 'Pharmacy',
        unit: 'tablet',
        status: 'active',
        reorderLevel: 100,
        gstPercent: 12,
        attributes: {
          generic: 'Paracetamol',
          brand: 'Crocin',
          composition: 'Paracetamol',
          strength: '500mg',
          dosage_form: 'tablet',
          reorder_level: 100,
          hsn: '30049060',
          gst_percent: 12,
        },
      },
    });

    drugExpired = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        code: `DRUG-EXP-${uniq()}`,
        name: 'Expired Syrup 100ml',
        itemType: 'drug',
        category: 'Pharmacy',
        unit: 'bottle',
        status: 'active',
        reorderLevel: 20,
        gstPercent: 12,
        attributes: {
          generic: 'Amoxicillin',
          brand: 'Mox',
          strength: '125mg/5ml',
          dosage_form: 'syrup',
          reorder_level: 20,
          hsn: '30041010',
          gst_percent: 12,
        },
      },
    });

    const drugBSub = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        code: `DRUG-BSUB-${uniq()}`,
        name: 'Dolo 500mg',
        itemType: 'drug',
        category: 'Pharmacy',
        unit: 'tablet',
        status: 'active',
        reorderLevel: 20,
        gstPercent: 12,
        attributes: {
          generic: 'Paracetamol',
          brand: 'Dolo',
          composition: 'Paracetamol',
          strength: '500mg',
          dosage_form: 'tablet',
          reorder_level: 20,
          hsn: '30049060',
          gst_percent: 12,
        },
      },
    });

    // 7. Seed Stock
    const futureExp = new Date(Date.now() + 180 * 86400000);
    const pastExp = new Date(Date.now() - 10 * 86400000); // expired 10 days ago

    // Stock for Drug B Substitute: 100 units
    await prisma.stockMovement.create({
      data: {
        hospitalId: testHospitalId,
        locationId: pharmacyStoreId,
        itemId: drugBSub.id,
        batchNo: 'BATCH-DOLO-01',
        expiryDate: futureExp,
        movementType: 'grn_in',
        qty: 100,
        mrp: 30.0,
        purchaseRate: 18.0,
        reason: 'Initial GRN Sub',
      },
    });

    // Stock for Drug A: 10 units (below reorder level of 50)
    await prisma.stockMovement.create({
      data: {
        hospitalId: testHospitalId,
        locationId: pharmacyStoreId,
        itemId: drugA.id,
        batchNo: 'BATCH-DIAZ-01',
        expiryDate: futureExp,
        movementType: 'grn_in',
        qty: 10,
        mrp: 120.0,
        purchaseRate: 90.0,
        reason: 'Initial GRN',
      },
    });

    // Stock for Drug B: 200 units
    await prisma.stockMovement.create({
      data: {
        hospitalId: testHospitalId,
        locationId: pharmacyStoreId,
        itemId: drugB.id,
        batchNo: 'BATCH-PARA-01',
        expiryDate: futureExp,
        movementType: 'grn_in',
        qty: 200,
        mrp: 25.0,
        purchaseRate: 15.0,
        reason: 'Initial GRN',
      },
    });

    // Stock for Expired Drug: 15 units in pharmacy active store
    await prisma.stockMovement.create({
      data: {
        hospitalId: testHospitalId,
        locationId: pharmacyStoreId,
        itemId: drugExpired.id,
        batchNo: 'BATCH-EXP-01',
        expiryDate: pastExp,
        movementType: 'grn_in',
        qty: 15,
        mrp: 65.0,
        purchaseRate: 40.0,
        reason: 'Initial GRN Old',
      },
    });

    // 8. Seed a Bill for reporting
    const bill = await prisma.bill.create({
      data: {
        hospitalId: testHospitalId,
        billNo: `BILL-${uniq()}`,
        billType: 'pharmacy_rx',
        patientId: testPatientId,
        encounterId: testEncounterId,
        status: 'paid',
        totals: {
          taxable: 250.0,
          cgst: 15.0,
          sgst: 15.0,
          round_off: 0.0,
          payable: 280.0,
        },
      },
    });
    testBillId = bill.id;

    // 9. Seed open cash drawer ledger
    await ledgerService.openShift(
      testHospitalId,
      {
        counterId: counterLocationId,
        shiftName: 'Morning Shift',
        openingBalance: 1000,
      },
      pharmacistUser.id,
    );
  }, 30000);

  afterAll(async () => {
    try {
      await prisma.cashLedgerEntry.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.cashLedger.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.bill.updateMany({ where: { hospitalId: testHospitalId }, data: { dispensationId: null } });
      await prisma.dispensation.updateMany({ where: { hospitalId: testHospitalId }, data: { billId: null } });
      await prisma.dispensation.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.bill.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.stockMovement.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.stockDocument.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.handover.deleteMany({ where: { hospitalId: testHospitalId, scope: 'pharmacy_shift' } });
      await prisma.alert.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.controlledDrugRegister.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.medicationOrder.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.charge.deleteMany({ where: { hospitalId: testHospitalId } });
      await cleanupHospitalFixture(fixture.hospital.id);
    } catch {
      // ignore
    }
  });

  // =========================================================================
  // 1. Shift Handover Workflow (PART T4 Module 12)
  // =========================================================================
  describe('1. Shift Handover Workflow', () => {
    it('creates a shift handover with cash drawer & controlled drugs balance count', async () => {
      const actor = {
        sub: pharmacistUser.id,
        hospitalId: testHospitalId,
        name: 'Primary Pharmacist',
      };

      const result = await PharmacyHandoverService.createHandover(actor, {
        storeId: pharmacyStoreId,
        toUserId: incomingPharmacist.id,
        shiftDate: new Date().toISOString().slice(0, 10),
        shiftName: 'Day to Evening Shift',
        cashDrawer: {
          countedCash: 1250.0,
          systemCash: 1250.0,
          notes: 'Cash drawer counted and balanced',
        },
        controlledDrugs: [
          {
            itemId: drugA.id,
            itemName: 'Diazepam 5mg',
            countedQty: 10,
            systemQty: 10,
          },
        ],
        pendingPrescriptionsCount: 3,
        notes: '3 pending OPD prescriptions waiting for patient pickup',
      });

      expect(result).toBeDefined();
      expect(result.id).toBeDefined();
      expect(result.status).toBe('pending');
      expect(result.fromUserId).toBe(pharmacistUser.id);
      expect(result.toUserId).toBe(incomingPharmacist.id);
      expect((result.content as any).pendingPrescriptionsCount).toBe(3);

      testHandoverId = result.id;

      // Verify alert was sent to incoming pharmacist
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId: testHospitalId,
          toUserId: incomingPharmacist.id,
          alertType: 'pharmacy_handover',
        },
      });
      expect(alert).toBeDefined();
    });

    it('lists handovers for store and shift', async () => {
      const actor = {
        sub: incomingPharmacist.id,
        hospitalId: testHospitalId,
      };

      const handovers = await PharmacyHandoverService.listHandovers(actor, {
        storeId: pharmacyStoreId,
        status: 'pending',
      });

      expect(handovers.length).toBeGreaterThan(0);
      expect(handovers[0].id).toBe(testHandoverId);
    });

    it('incoming pharmacist acknowledges handover with notes', async () => {
      const actor = {
        sub: incomingPharmacist.id,
        hospitalId: testHospitalId,
        name: 'Incoming Pharmacist',
      };

      const result = await PharmacyHandoverService.acknowledgeHandover(actor, {
        handoverId: testHandoverId,
        acceptedNotes: 'Cash drawer verified and all physical counts match.',
        discrepanciesFlagged: undefined,
      });

      expect(result.status).toBe('acknowledged');
      expect(result.acknowledgedBy).toBe(incomingPharmacist.id);
      expect(result.acknowledgedAt).toBeDefined();
      expect((result.content as any).acknowledgment.acceptedNotes).toContain('verified');
    });

    it('fails to acknowledge an already acknowledged handover', async () => {
      const actor = {
        sub: incomingPharmacist.id,
        hospitalId: testHospitalId,
      };

      await expect(
        PharmacyHandoverService.acknowledgeHandover(actor, {
          handoverId: testHandoverId,
          acceptedNotes: 'Second attempt',
        })
      ).rejects.toThrow();
    });

    it('retrieves single handover by ID', async () => {
      const actor = {
        sub: pharmacistUser.id,
        hospitalId: testHospitalId,
      };

      const handover = await PharmacyHandoverService.getHandover(actor, testHandoverId);
      expect(handover).toBeDefined();
      expect(handover.id).toBe(testHandoverId);
      expect(handover.status).toBe('acknowledged');
      expect(handover?.toUser?.name).toBe('Incoming Pharmacist');
    });

    it('lists handovers filtered by status: acknowledged', async () => {
      const actor = {
        sub: pharmacistUser.id,
        hospitalId: testHospitalId,
      };

      const ackHandovers = await PharmacyHandoverService.listHandovers(actor, {
        storeId: pharmacyStoreId,
        status: 'acknowledged',
      });
      expect(ackHandovers.length).toBeGreaterThan(0);
      expect(ackHandovers.some((h) => h.id === testHandoverId)).toBe(true);
    });
  });

  // =========================================================================
  // 2. Dashboard Metrics (PART T4 Module 1)
  // =========================================================================
  describe('2. Dashboard Metrics', () => {
    it('aggregates live dashboard metrics for pharmacy counters and stores', async () => {
      // Seed a pending OPD prescription
      await prisma.medicationOrder.create({
        data: {
          hospitalId: testHospitalId,
          patientId: testPatientId,
          encounterId: testEncounterId,
          prescriptionNo: `RX-${uniq()}`,
          lineNo: 1,
          name: drugB.name,
          formPrefix: 'tab',
          prescriberId: doctorUser.id,
          frequencyCode: 'TDS',
          route: 'oral',
          durationValue: 5,
          durationUnit: 'days',
          status: 'active',
          pharmacyStatus: 'pending',
          context: 'opd',
        },
      });

      const actor = {
        sub: pharmacistUser.id,
        hospitalId: testHospitalId,
      };

      const metrics = await PharmacyDashboardService.getMetrics(actor, {
        storeId: pharmacyStoreId,
      });

      expect(metrics).toBeDefined();
      expect(metrics.pendingOpdPrescriptionsCount).toBeGreaterThanOrEqual(1);
      expect(metrics.todaySales.billCount).toBeGreaterThanOrEqual(1);
      expect(metrics.todaySales.totalAmount).toBeGreaterThan(0);
      expect(metrics.activeLedger).toBeDefined();
      expect(metrics.activeLedger?.status).toBe('open');
      expect(metrics.activeLedger?.openingBalance).toBe(1000.0);
    });
  });

  // =========================================================================
  // 3. Operational Reports (PART T4 Module 14 - 15 reports)
  // =========================================================================
  describe('3. Operational Reports', () => {
    const getActor = () => ({
      sub: pharmacistUser.id,
      hospitalId: testHospitalId,
    });

    it('generates 1. Daily Sales Summary in JSON and CSV', async () => {
      const jsonReport = await PharmacyReportsService.generateReport(getActor(), {
        reportType: 'daily_sales',
        format: 'json',
      });
      expect(jsonReport.format).toBe('json');
      expect(Array.isArray(jsonReport.data)).toBe(true);
      expect(jsonReport.rowCount).toBeGreaterThan(0);

      const csvReport = await PharmacyReportsService.generateReport(getActor(), {
        reportType: 'daily_sales',
        format: 'csv',
      });
      expect(csvReport.format).toBe('csv');
      expect(typeof csvReport.data).toBe('string');
      expect(csvReport.data).toContain('billNo');
    });

    it('generates 2. Item-wise Sales Report', async () => {
      const report = await PharmacyReportsService.generateReport(getActor(), {
        reportType: 'item_sales',
        format: 'json',
      });
      expect(report.format).toBe('json');
      expect(Array.isArray(report.data)).toBe(true);
    });

    it('generates 3. Batch-wise Sales Report', async () => {
      const report = await PharmacyReportsService.generateReport(getActor(), {
        reportType: 'batch_sales',
        format: 'json',
      });
      expect(report.format).toBe('json');
      expect(Array.isArray(report.data)).toBe(true);
    });

    it('generates 4. GST Breakdown Report', async () => {
      const report = await PharmacyReportsService.generateReport(getActor(), {
        reportType: 'gst_breakdown',
        format: 'json',
      });
      expect(report.format).toBe('json');
      expect(Array.isArray(report.data)).toBe(true);
      expect((report.data as any[])[0]).toHaveProperty('cgst');
      expect((report.data as any[])[0]).toHaveProperty('sgst');
    });

    it('generates 5. Expiry Report', async () => {
      const report = await PharmacyReportsService.generateReport(getActor(), {
        reportType: 'expiry',
        storeId: pharmacyStoreId,
        format: 'json',
      });
      expect(report.format).toBe('json');
      expect(Array.isArray(report.data)).toBe(true);
      const expiredEntry = (report.data as any[]).find((r: any) => r.category === 'EXPIRED');
      expect(expiredEntry).toBeDefined();
    });

    it('generates 6. Fast & Slow Moving Items Report', async () => {
      const report = await PharmacyReportsService.generateReport(getActor(), {
        reportType: 'fast_slow_moving',
        format: 'json',
      });
      expect(report.format).toBe('json');
      expect(Array.isArray(report.data)).toBe(true);
    });

    it('generates 7. Stock Valuation Report', async () => {
      const report = await PharmacyReportsService.generateReport(getActor(), {
        reportType: 'stock_valuation',
        storeId: pharmacyStoreId,
        format: 'json',
      });
      expect(report.format).toBe('json');
      expect(Array.isArray(report.data)).toBe(true);
      expect((report.data as any[])[0]).toHaveProperty('purchaseValuation');
      expect((report.data as any[])[0]).toHaveProperty('retailValuation');
    });

    it('generates 8. Stock Audit / Ledger', async () => {
      const report = await PharmacyReportsService.generateReport(getActor(), {
        reportType: 'stock_ledger',
        itemId: drugB.id,
        format: 'json',
      });
      expect(report.format).toBe('json');
      expect(Array.isArray(report.data)).toBe(true);
      expect(report.data.length).toBeGreaterThan(0);
    });

    it('generates 9. Purchase Register & 10. Supplier Summary', async () => {
      const reg = await PharmacyReportsService.generateReport(getActor(), {
        reportType: 'purchase_register',
        format: 'json',
      });
      expect(reg.format).toBe('json');

      const supp = await PharmacyReportsService.generateReport(getActor(), {
        reportType: 'supplier_summary',
        format: 'json',
      });
      expect(supp.format).toBe('json');
    });

    it('generates 11. Controlled Consumption, 12. Ward Consumption & 13. Reorder Level', async () => {
      const ctrl = await PharmacyReportsService.generateReport(getActor(), {
        reportType: 'controlled_consumption',
        format: 'json',
      });
      expect(ctrl.format).toBe('json');

      const ward = await PharmacyReportsService.generateReport(getActor(), {
        reportType: 'ward_consumption',
        format: 'json',
      });
      expect(ward.format).toBe('json');

      const reorder = await PharmacyReportsService.generateReport(getActor(), {
        reportType: 'reorder_level',
        storeId: pharmacyStoreId,
        format: 'json',
      });
      expect(reorder.format).toBe('json');
      // Drug A has stock 10, reorder level 50 -> should appear
      const drugAEntry = (reorder.data as any[]).find((r: any) => r.item === 'Diazepam 5mg');
      expect(drugAEntry).toBeDefined();
      expect(drugAEntry.shortage).toBeGreaterThan(0);
    });

    it('generates 14. Returns & Refunds & 15. Prescribing Audit', async () => {
      const ret = await PharmacyReportsService.generateReport(getActor(), {
        reportType: 'returns_refunds',
        format: 'json',
      });
      expect(ret.format).toBe('json');

      const presc = await PharmacyReportsService.generateReport(getActor(), {
        reportType: 'prescribing_audit',
        format: 'json',
      });
      expect(presc.format).toBe('json');
      expect(presc.data.length).toBeGreaterThan(0);
    });

    it('exports report as downloadable PDF', async () => {
      const pdfReport = await PharmacyReportsService.generateReport(getActor(), {
        reportType: 'daily_sales',
        format: 'pdf',
      });
      expect(pdfReport.format).toBe('pdf');
      expect(Buffer.isBuffer(pdfReport.data)).toBe(true);
      expect(pdfReport.data.length).toBeGreaterThan(100);
    });
  });

  // =========================================================================
  // 4. Scheduled Jobs (PART T4 Module 15)
  // =========================================================================
  describe('4. Scheduled Jobs', () => {
    it('executes runPharmacyExpiryAlertsAndQuarantine moving expired stock to quarantine', async () => {
      const result = await runPharmacyExpiryAlertsAndQuarantine();
      expect(result).toBeDefined();
      expect(result.expiredMoved).toBeGreaterThanOrEqual(1);

      // Verify that expired stock was moved out of pharmacyStoreId into quarantineStoreId
      const quarantineMovements = await prisma.stockMovement.findMany({
        where: {
          hospitalId: testHospitalId,
          locationId: quarantineStoreId,
          itemId: drugExpired.id,
          movementType: 'quarantine_in',
        },
      });
      expect(quarantineMovements.length).toBeGreaterThan(0);
      expect(Number(quarantineMovements[0].qty)).toBe(15);
    });

    it('executes runPharmacyReorderMonitor generating draft purchase request for low stock items', async () => {
      const result = await runPharmacyReorderMonitor();
      expect(result).toBeDefined();
      expect(result.purchaseRequestsCreated).toBeGreaterThanOrEqual(1);

      const pr = await prisma.stockDocument.findFirst({
        where: {
          hospitalId: testHospitalId,
          docType: 'purchase_request',
          status: 'draft',
        },
      });
      expect(pr).toBeDefined();
      expect(Array.isArray(pr?.lines)).toBe(true);
    });

    it('executes runPharmacyStandingRecallsMonitor alerting incharge', async () => {
      const result = await runPharmacyStandingRecallsMonitor();
      expect(result).toBeDefined();
      expect(typeof result.remindersSent).toBe('number');
    });

    it('executes runPharmacyHandoverAckTimeout checking unacknowledged handovers', async () => {
      const result = await runPharmacyHandoverAckTimeout();
      expect(result).toBeDefined();
      expect(typeof result.timedOutHandovers).toBe('number');
    });
  });

  // =========================================================================
  // 5. Doctor Portal Shared Live Stock (PART T4, PART T5)
  // =========================================================================
  describe('5. Doctor Portal Shared Live Stock', () => {
    it('provides doctor real-time availability and substitutes by drugCode', async () => {
      const liveStock = await getLiveStockForDoctorsCore(testHospitalId, {
        drugCode: drugB.code,
      });

      expect(liveStock).toBeDefined();
      expect(liveStock.item?.code).toBe(drugB.code);
      expect(liveStock.availability).toBe('in_stock');
      expect(liveStock.totalAvailable).toBe(200);
    });

    it('returns out_of_stock when item is non-existent or zero quantity', async () => {
      const liveStock = await getLiveStockForDoctorsCore(testHospitalId, {
        drugCode: 'NON-EXISTENT-CODE',
      });

      expect(liveStock).toBeDefined();
      expect(liveStock.availability).toBe('out_of_stock');
      expect(liveStock.totalAvailable).toBe(0);
    });

    it('provides doctor real-time availability and substitutes by composition query', async () => {
      const liveStock = await getLiveStockForDoctorsCore(testHospitalId, {
        composition: 'Paracetamol',
      });

      expect(liveStock).toBeDefined();
      expect(liveStock.item).toBeDefined();
      expect(liveStock.availability).toBe('in_stock');
      expect(liveStock.substitutes.length).toBeGreaterThan(0);
      expect(liveStock.substitutes[0].availability).toBe('in_stock');
    });

    it('clinical response strictly excludes purchase rates and batch numbers', async () => {
      const liveStock: any = await getLiveStockForDoctorsCore(testHospitalId, {
        drugCode: drugB.code,
      });

      expect(liveStock.purchaseRate).toBeUndefined();
      expect(liveStock.batchNo).toBeUndefined();
      expect(liveStock.item.purchaseRate).toBeUndefined();
      expect(liveStock.item.batchNo).toBeUndefined();
    });
  });
});
