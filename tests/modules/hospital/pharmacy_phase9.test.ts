import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import { Prisma } from '@prisma/client';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import jwt from 'jsonwebtoken';
import { env } from '../../../src/config/env';
import { generateSecondPersonToken } from '../../../src/modules/hospital/nurse/common/secondPersonToken';
import { getLiveStockForDoctorsCore } from '../../../src/modules/hospital/core/stock/stock.service';
import * as prescriptionsService from '../../../src/modules/hospital/pharmacy/prescriptions/prescriptions.service';
import * as billingService from '../../../src/modules/hospital/pharmacy/billing/billing.service';
import * as returnsService from '../../../src/modules/hospital/pharmacy/returns/returns.service';
import * as wardService from '../../../src/modules/hospital/pharmacy/ward/ward.service';
import * as controlledService from '../../../src/modules/hospital/pharmacy/controlled/controlled.service';
import * as recallsService from '../../../src/modules/hospital/pharmacy/recalls/recalls.service';
import * as handoverService from '../../../src/modules/hospital/pharmacy/handover/handover.service';
import * as purchaseService from '../../../src/modules/hospital/pharmacy/purchase/purchase.service';
import {
  runPharmacyExpiryAlertsAndQuarantine,
  runPharmacyReorderMonitor,
  runPharmacyStandingRecallsMonitor,
  runPharmacyHandoverAckTimeout,
} from '../../../src/modules/hospital/pharmacy/scheduler/pharmacy.scheduler';

describe('Phase 9 - Capstone Multi-Module Integration & End-to-End Operational Lifecycles', () => {
  let fixture: any;
  let hospitalId: string;
  const uniq = () => Math.random().toString(36).slice(2, 8);

  let pharmacist: any;
  let incharge: any;
  let doctor: any;

  let tokenPharmacist: string;
  let tokenIncharge: string;
  let tokenDoctor: string;

  let centralStore: any;
  let satelliteStore: any;
  let quarantineStore: any;
  let counterLocation: any;
  let wardLocation: any;

  let drugParacetamol: any;
  let drugMorphine: any;
  let drugAmoxicillin: any;
  let drugSubstitute: any;
  let supplier: any;

  let patientOpd: any;
  let encounterOpd: any;
  let patientIpd: any;
  let encounterIpd: any;

  let openShiftLedger: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'ipd', 'pharmacy', 'store', 'clinical'],
    });
    hospitalId = fixture.hospital.id;

    // 1. Pharmacy hospital setting
    await prisma.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId, section: 'pharmacy' } },
      update: {
        value: {
          return_policy_days: 15,
          round_off: 'nearest_1',
          mrp_inclusive_gst: true,
          ipd_supply_hours: 24,
          min_shelf_life_days: 90,
          max_discount_without_approval: 15,
        },
      },
      create: {
        hospitalId,
        section: 'pharmacy',
        value: {
          return_policy_days: 15,
          round_off: 'nearest_1',
          mrp_inclusive_gst: true,
          ipd_supply_hours: 24,
          min_shelf_life_days: 90,
          max_discount_without_approval: 15,
        },
      },
    });

    // 2. Locations
    centralStore = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'store',
        code: `STR-P9-CENT-${uniq()}`,
        name: 'Main Pharmacy Central Store',
        attributes: { store_type: 'central' },
        status: 'active',
      },
    });

    satelliteStore = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'store',
        code: `STR-P9-SAT-${uniq()}`,
        name: 'ICU Satellite Store',
        attributes: { store_type: 'satellite' },
        status: 'active',
      },
    });

    quarantineStore = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'store',
        code: `STR-P9-QUAR-${uniq()}`,
        name: 'Quarantine Pharmacy Store',
        attributes: { store_type: 'quarantine', sellable: false },
        status: 'active',
      },
    });

    counterLocation = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'counter',
        code: `CNT-P9-${uniq()}`,
        name: 'OPD Dispensary Counter 1',
        attributes: { counter_kind: 'pharmacy', store_id: centralStore.id },
        status: 'active',
      },
    });

    wardLocation = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'ward',
        code: `WRD-P9-${uniq()}`,
        name: 'Intensive Care Unit (ICU)',
        status: 'active',
      },
    });

    // 3. Roles
    const rolePharmacist = await prisma.role.findFirst({
      where: { hospitalId, OR: [{ code: 'pharmacist' }, { baseRoleCode: 'pharmacist' }] },
    });
    const roleIncharge = await prisma.role.findFirst({
      where: { hospitalId, OR: [{ code: 'pharmacy_incharge' }, { baseRoleCode: 'pharmacy_incharge' }] },
    });
    const roleDoctor = await prisma.role.findFirst({
      where: { hospitalId, OR: [{ code: 'doctor' }, { baseRoleCode: 'doctor' }] },
    });

    // 4. Users with clinical credentials
    const futureExpiry = new Date(Date.now() + 365 * 86400000).toISOString();

    pharmacist = await prisma.user.create({
      data: {
        hospitalId,
        roleId: rolePharmacist?.id,
        name: 'Pooja Pharmacist',
        email: `pooja.pharm.${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'staff',
        subRole: 'pharmacist',
        passwordHash: 'dummy',
        mustChangePassword: false,
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'PHARM-P9-1122',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    incharge = await prisma.user.create({
      data: {
        hospitalId,
        roleId: roleIncharge?.id,
        name: 'Dr. Anita Incharge',
        email: `anita.inch.${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'staff',
        subRole: 'pharmacy_incharge',
        passwordHash: 'dummy',
        mustChangePassword: false,
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'PHARM-INC-9988',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    doctor = await prisma.user.create({
      data: {
        hospitalId,
        roleId: roleDoctor?.id,
        name: 'Dr. Suresh Physician',
        email: `suresh.doc.${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'doctor',
        passwordHash: 'dummy',
        mustChangePassword: false,
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'MCI-P9-5566',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    // 5. JWT Tokens
    const makeToken = (user: any, roleCode: string, subRole?: string) =>
      jwt.sign(
        {
          sub: user.id,
          userId: user.id,
          hospitalId: user.hospitalId,
          role: roleCode,
          roleId: user.roleId,
          subRole,
        },
        env.JWT_ACCESS_SECRET,
        { expiresIn: '2h' }
      );

    tokenPharmacist = makeToken(pharmacist, 'staff', 'pharmacist');
    tokenIncharge = makeToken(incharge, 'staff', 'pharmacy_incharge');
    tokenDoctor = makeToken(doctor, 'doctor');

    // 6. Patients & Encounters
    patientOpd = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-P9-OPD-${uniq()}`,
        title: 'Mr',
        fullName: 'Rohit Verma',
        gender: 'male',
        dob: new Date('1990-01-01'),
        mobile: '9822334455',
        status: 'active',
      },
    });

    encounterOpd = await prisma.encounter.create({
      data: {
        hospitalId,
        encounterNo: `ENC-P9-OPD-${uniq()}`,
        patientId: patientOpd.id,
        encounterType: 'opd',
        doctorUserId: doctor.id,
        status: 'in_consultation',
      },
    });

    patientIpd = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-P9-IPD-${uniq()}`,
        title: 'Mrs',
        fullName: 'Sunita Sharma',
        gender: 'female',
        dob: new Date('1978-08-15'),
        mobile: '9833445566',
        status: 'active',
      },
    });

    encounterIpd = await prisma.encounter.create({
      data: {
        hospitalId,
        encounterNo: `ENC-P9-IPD-${uniq()}`,
        patientId: patientIpd.id,
        encounterType: 'ipd',
        doctorUserId: doctor.id,
        status: 'admitted',
        admittedAt: new Date(),
      },
    });

    // 7. Drug Items
    drugSubstitute = await prisma.item.create({
      data: {
        hospitalId,
        code: `DRG-PARA-GEN-${uniq()}`,
        name: 'Paracetamol 500mg Generic Tablet',
        itemType: 'drug',
        category: 'Analgesics',
        unit: 'tablet',
        gstPercent: 12,
        reorderLevel: 20,
        status: 'active',
        attributes: {
          brand: 'Generic Paracetamol',
          generic: 'Paracetamol',
          composition: 'Paracetamol',
          strength: '500mg',
          dosage_form: 'tablet',
          schedule: 'None',
          controlled: false,
          otc_allowed: true,
          rate: 1.5,
          mrp: 2.5,
        },
      },
    });

    drugParacetamol = await prisma.item.create({
      data: {
        hospitalId,
        code: `DRG-DOLO-650-${uniq()}`,
        name: 'Dolo 650mg Tablet',
        itemType: 'drug',
        category: 'Analgesics',
        unit: 'tablet',
        gstPercent: 12,
        reorderLevel: 50,
        status: 'active',
        attributes: {
          brand: 'Dolo 650',
          generic: 'Paracetamol',
          composition: 'Paracetamol',
          strength: '650mg',
          dosage_form: 'tablet',
          schedule: 'None',
          controlled: false,
          otc_allowed: true,
          rate: 2.0,
          mrp: 3.5,
          substitutes: [drugSubstitute.id],
        },
      },
    });

    drugAmoxicillin = await prisma.item.create({
      data: {
        hospitalId,
        code: `DRG-AMOX-500-${uniq()}`,
        name: 'Amoxicillin 500mg Capsule',
        itemType: 'drug',
        category: 'Antibiotics',
        unit: 'capsule',
        gstPercent: 12,
        reorderLevel: 30,
        status: 'active',
        attributes: {
          brand: 'Novamox 500',
          generic: 'Amoxicillin',
          strength: '500mg',
          dosage_form: 'capsule',
          schedule: 'H',
          controlled: false,
          otc_allowed: false,
          rate: 6.0,
          mrp: 10.0,
        },
      },
    });

    drugMorphine = await prisma.item.create({
      data: {
        hospitalId,
        code: `DRG-MORPH-15-${uniq()}`,
        name: 'Morphine Sulphate 15mg Ampoule',
        itemType: 'drug',
        category: 'Narcotics',
        unit: 'ampoule',
        gstPercent: 12,
        reorderLevel: 10,
        status: 'active',
        attributes: {
          brand: 'Morphit 15',
          generic: 'Morphine Sulphate',
          strength: '15mg',
          dosage_form: 'injection',
          schedule: 'X',
          controlled: true,
          otc_allowed: false,
          rate: 60.0,
          mrp: 110.0,
        },
      },
    });

    supplier = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'supplier',
        code: `SUP-P9-${uniq()}`,
        name: 'Apex Pharma Distributors',
        status: 'active',
      },
    });

    // 8. Seed initial inventory batches (FEFO ordering)
    // Batch 1: Expiring in 6 months (FEFO First)
    const expirySoon = new Date(Date.now() + 180 * 86400000);
    // Batch 2: Expiring in 18 months (FEFO Second)
    const expiryLater = new Date(Date.now() + 540 * 86400000);

    await prisma.stockMovement.create({
      data: {
        hospitalId,
        itemId: drugParacetamol.id,
        locationId: centralStore.id,
        batchNo: 'B-DOLO-001',
        expiryDate: expirySoon,
        qty: 100,
        rate: 2.0,
        mrp: 3.5,
        movementType: 'grn_in',
        createdBy: pharmacist.id,
      },
    });

    await prisma.stockMovement.create({
      data: {
        hospitalId,
        itemId: drugParacetamol.id,
        locationId: centralStore.id,
        batchNo: 'B-DOLO-002',
        expiryDate: expiryLater,
        qty: 200,
        rate: 2.0,
        mrp: 3.5,
        movementType: 'grn_in',
        createdBy: pharmacist.id,
      },
    });

    await prisma.stockMovement.create({
      data: {
        hospitalId,
        itemId: drugAmoxicillin.id,
        locationId: centralStore.id,
        batchNo: 'B-AMOX-001',
        expiryDate: expiryLater,
        qty: 80,
        rate: 6.0,
        mrp: 10.0,
        movementType: 'grn_in',
        createdBy: pharmacist.id,
      },
    });

    await prisma.stockMovement.create({
      data: {
        hospitalId,
        itemId: drugMorphine.id,
        locationId: centralStore.id,
        batchNo: 'B-MORPH-001',
        expiryDate: expiryLater,
        qty: 25,
        rate: 60.0,
        mrp: 110.0,
        movementType: 'grn_in',
        createdBy: pharmacist.id,
      },
    });

    // 9. Open Counter Shift Cash Drawer
    const openRes = await request(app)
      .post('/api/v1/hospital/pharmacy/ledger/open')
      .set('Authorization', `Bearer ${tokenPharmacist}`)
      .send({
        counterId: counterLocation.id,
        shiftName: 'Morning Dispensary Shift',
        openingBalance: 1500,
      });

    openShiftLedger = openRes.body.data;
  });

  afterAll(async () => {
    try {
      await prisma.payment.deleteMany({ where: { hospitalId } });
      await prisma.cashLedgerEntry.deleteMany({ where: { hospitalId } });
      await prisma.cashLedger.deleteMany({ where: { hospitalId } });
      await prisma.bill.updateMany({ where: { hospitalId }, data: { dispensationId: null } });
      await prisma.dispensation.updateMany({ where: { hospitalId }, data: { billId: null } });
      await prisma.charge.deleteMany({ where: { hospitalId } });
      await prisma.bill.deleteMany({ where: { hospitalId } });
      await prisma.drugRecall.deleteMany({ where: { hospitalId } });
      await prisma.controlledDrugRegister.deleteMany({ where: { hospitalId } });
      await prisma.stockMovement.deleteMany({ where: { hospitalId } });
      await prisma.dispensation.deleteMany({ where: { hospitalId } });
      await prisma.stockDocument.deleteMany({ where: { hospitalId } });
      await prisma.medicationOrder.deleteMany({ where: { hospitalId } });
      await prisma.party.deleteMany({ where: { hospitalId } });
      await prisma.handover.deleteMany({ where: { hospitalId } });
      await prisma.alert.deleteMany({ where: { hospitalId } });
      await prisma.encounter.deleteMany({ where: { hospitalId } });
      await prisma.patient.deleteMany({ where: { hospitalId } });
      await prisma.item.deleteMany({ where: { hospitalId } });
      await prisma.location.deleteMany({ where: { hospitalId } });
      await prisma.user.deleteMany({ where: { hospitalId } });
      await cleanupHospitalFixture(fixture.hospital.id);
    } catch {
      // Ignore
    }
  });

  // =========================================================================
  // Flow 1: Complete Routine OPD Prescription to Dispense & Reverse GST Lifecycle
  // =========================================================================
  describe('Flow 1: Routine OPD Prescribing, FEFO Allocation, Reverse GST & Cash Sale Lifecycle', () => {
    let prescriptionNo: string;
    let medOrder: any;
    let billId: string;
    let refundNo: string;

    it('Step 1: Doctor checks live stock availability in real-time during consultation', async () => {
      const liveStock = await getLiveStockForDoctorsCore(hospitalId, {
        drugCode: drugParacetamol.code,
      });

      expect(liveStock).toBeDefined();
      expect(liveStock.availability).toBe('in_stock');
      expect(liveStock.substitutes.length).toBeGreaterThan(0);
      expect(liveStock.substitutes[0].name).toBe('Paracetamol 500mg Generic Tablet');
    });

    it('Step 2: Doctor writes electronic OPD prescription order', async () => {
      prescriptionNo = `RX-P9-${uniq()}`;
      medOrder = await prisma.medicationOrder.create({
        data: {
          hospitalId,
          encounterId: encounterOpd.id,
          patientId: patientOpd.id,
          prescriberId: doctor.id,
          prescriptionNo,
          lineNo: 1,
          drugCode: drugParacetamol.code,
          name: drugParacetamol.name,
          formPrefix: 'TAB',
          strength: '650mg',
          frequencyCode: 'TDS',
          route: 'oral',
          durationValue: 3,
          durationUnit: 'days',
          quantity: new Prisma.Decimal(10),
          context: 'opd',
          pharmacyStatus: 'pending',
          status: 'active',
        },
      });

      expect(medOrder.id).toBeDefined();
    });

    it('Step 3: Pharmacist claims prescription and requests FEFO batch suggestion', async () => {
      // Claim prescription
      const claimRes = await request(app)
        .post(`/api/v1/hospital/pharmacy/prescriptions/${prescriptionNo}/open`)
        .set('Authorization', `Bearer ${tokenPharmacist}`);

      expect(claimRes.status).toBe(200);

      // Preview pricing and FEFO allocation with counter store query
      const previewRes = await request(app)
        .get(`/api/v1/hospital/pharmacy/prescriptions/${prescriptionNo}/preview?storeId=${centralStore.id}`)
        .set('Authorization', `Bearer ${tokenPharmacist}`);

      expect(previewRes.status).toBe(200);
      expect(previewRes.body.success).toBe(true);
      const lines = previewRes.body.data.lines || [];
      expect(lines.length).toBeGreaterThan(0);
      // FEFO priority: B-DOLO-001 (expires first) should be suggested
      expect(lines[0].suggestedBatches.length).toBeGreaterThan(0);
      expect(lines[0].suggestedBatches[0].batchNo).toBe('B-DOLO-001');
    });

    it('Step 4: Pharmacist clarifies ambiguous frequency via clinical doctor query', async () => {
      // Send query to doctor
      const queryRes = await request(app)
        .post(`/api/v1/hospital/pharmacy/prescriptions/orders/${medOrder.id}/query`)
        .set('Authorization', `Bearer ${tokenPharmacist}`)
        .send({
          reason: 'dose_unusual',
          question: 'Clarify frequency: prescribed TDS vs SOS for pain?',
        });

      expect(queryRes.status).toBe(200);
      expect(queryRes.body.success).toBe(true);

      // Doctor answers query
      const answerRes = await request(app)
        .post(`/api/v1/hospital/pharmacy/prescriptions/orders/${medOrder.id}/query/answer`)
        .set('Authorization', `Bearer ${tokenDoctor}`)
        .send({
          newStatus: 'pending',
          answer: 'Confirmed: Give TDS after meals for fever/pain relief.',
        });

      expect(answerRes.status).toBe(200);
      expect(answerRes.body.success).toBe(true);
    });

    it('Step 5: Executes atomic sell & pay transaction with reverse GST and cash drawer credit', async () => {
      const sellRes = await request(app)
        .post('/api/v1/hospital/pharmacy/billing/sell')
        .set('Authorization', `Bearer ${tokenPharmacist}`)
        .send({
          kind: 'opd_rx',
          storeId: centralStore.id,
          counterId: counterLocation.id,
          patientId: patientOpd.id,
          encounterId: encounterOpd.id,
          prescriptionNo,
          lines: [
            {
              orderId: medOrder.id,
              itemId: drugParacetamol.id,
              batchNo: 'B-DOLO-001',
              qty: 10,
              mrp: 3.5,
            },
          ],
          payments: [{ mode: 'cash', amount: 35.0 }],
        });

      expect(sellRes.status).toBe(201);
      expect(sellRes.body.success).toBe(true);
      billId = sellRes.body.data.bill.id;

      // Verify bill totals and reverse GST
      const bill = sellRes.body.data.bill;
      expect(bill.totals.net).toBe(35);
      expect(bill.totals.cgst).toBeGreaterThan(0);
      expect(bill.totals.sgst).toBeGreaterThan(0);

      // Verify prescription status updated to dispensed
      const updatedOrder = await prisma.medicationOrder.findUnique({
        where: { id: medOrder.id },
      });
      expect(updatedOrder?.pharmacyStatus).toBe('dispensed');
    });

    it('Step 6: Patient returns surplus tablets for counter cash refund and credit note', async () => {
      const returnRes = await request(app)
        .post('/api/v1/hospital/pharmacy/returns/opd')
        .set('Authorization', `Bearer ${tokenPharmacist}`)
        .send({
          billId,
          storeId: centralStore.id,
          counterId: counterLocation.id,
          reason: 'Fever subsided early, surplus medication returned',
          lines: [
            {
              itemId: drugParacetamol.id,
              batchNo: 'B-DOLO-001',
              qty: 4,
              condition: 'good',
              refundRate: 3.5,
            },
          ],
        });

      expect(returnRes.status).toBe(201);
      expect(returnRes.body.success).toBe(true);
      expect(returnRes.body.data.refundTotal).toBe(14);
      refundNo = returnRes.body.data.refundNo;

      // Verify printable credit note
      const printRes = await request(app)
        .get(`/api/v1/hospital/pharmacy/returns/credit-note/print?refundNo=${encodeURIComponent(refundNo)}`)
        .set('Authorization', `Bearer ${tokenPharmacist}`);

      expect(printRes.status).toBe(200);
      expect(printRes.headers['content-type']).toContain('application/pdf');
    });
  });

  // =========================================================================
  // Flow 2: Inpatient IPD Ward Supply, Stop Order & Running Bill Reversal
  // =========================================================================
  describe('Flow 2: Inpatient IPD Ward Supply, Clinical Stop Order & Discharge Milestone Lifecycle', () => {
    let ipdOrder: any;

    it('Step 1: Pharmacist reviews IPD ward queue and verifies dose against clinical profile', async () => {
      // Inpatient doctor orders scheduled IV antibiotic
      ipdOrder = await prisma.medicationOrder.create({
        data: {
          hospitalId,
          encounterId: encounterIpd.id,
          patientId: patientIpd.id,
          prescriberId: doctor.id,
          prescriptionNo: `RX-IPD-${uniq()}`,
          lineNo: 1,
          drugCode: drugAmoxicillin.code,
          name: drugAmoxicillin.name,
          formPrefix: 'CAP',
          strength: '500mg',
          frequencyCode: 'Q8H',
          route: 'oral',
          durationValue: 5,
          durationUnit: 'days',
          quantity: new Prisma.Decimal(15),
          context: 'ipd',
          pharmacyStatus: 'pending',
          status: 'active',
        },
      });

      // Pharmacist inspects ward queue
      const queueRes = await request(app)
        .get('/api/v1/hospital/pharmacy/ward/queue')
        .set('Authorization', `Bearer ${tokenPharmacist}`);

      expect(queueRes.status).toBe(200);
      expect(queueRes.body.success).toBe(true);

      // Verifies order
      const verifyRes = await request(app)
        .post(`/api/v1/hospital/pharmacy/ward/orders/${ipdOrder.id}/verify`)
        .set('Authorization', `Bearer ${tokenPharmacist}`)
        .send({ notes: 'Verified: Weight-appropriate dosage confirmed' });

      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.success).toBe(true);
    });

    it('Step 2: Issues 24-hour ward medication supply posting direct charges to running bill', async () => {
      const supplyRes = await request(app)
        .post('/api/v1/hospital/pharmacy/ward/supply')
        .set('Authorization', `Bearer ${tokenPharmacist}`)
        .send({
          storeId: centralStore.id,
          encounterId: encounterIpd.id,
          patientId: patientIpd.id,
          lines: [
            {
              orderId: ipdOrder.id,
              itemId: drugAmoxicillin.id,
              batchNo: 'B-AMOX-001',
              qty: 3, // 24-hour supply
              mrp: 10.0,
            },
          ],
        });

      expect(supplyRes.status).toBe(201);
      expect(supplyRes.body.success).toBe(true);
      expect(supplyRes.body.data.chargesCount).toBe(1);
      expect(Number(supplyRes.body.data.charges[0].gross)).toBe(30);

      // Verify that NO counter bill was created, but an unbilled running charge was posted
      const charge = await prisma.charge.findFirst({
        where: {
          hospitalId,
          encounterId: encounterIpd.id,
          sourceType: 'pharmacy',
        },
      });
      expect(charge).toBeDefined();
      expect(Number(charge?.gross)).toBe(30);
      expect(charge?.status).toBe('unbilled');
    });

    it('Step 3: Physician stops medication and ward returns unadministered doses with negative charge', async () => {
      // Physician stops order
      await prisma.medicationOrder.update({
        where: { id: ipdOrder.id },
        data: { status: 'stopped', stopReason: 'Switched to oral therapy' },
      });

      // Ward returns 1 unused dose to pharmacy
      const returnRes = await request(app)
        .post('/api/v1/hospital/pharmacy/returns/ipd')
        .set('Authorization', `Bearer ${tokenPharmacist}`)
        .send({
          storeId: centralStore.id,
          encounterId: encounterIpd.id,
          patientId: patientIpd.id,
          reason: 'Physician discontinued IV antibiotic',
          lines: [
            {
              itemId: drugAmoxicillin.id,
              batchNo: 'B-AMOX-001',
              qty: 1,
              condition: 'good',
              rate: 10.0,
            },
          ],
        });

      expect(returnRes.status).toBe(201);
      expect(returnRes.body.success).toBe(true);
      expect(returnRes.body.data.totalReturnCredit).toBe(10);
      expect(returnRes.body.data.milestoneUpdated).toBe(true);

      // Verify negative charge posted
      const negCharge = await prisma.charge.findFirst({
        where: {
          hospitalId,
          encounterId: encounterIpd.id,
          sourceType: 'pharmacy_return',
        },
      });
      expect(negCharge).toBeDefined();
      expect(Number(negCharge?.gross)).toBe(-10);
    });

    it('Step 4: Dispenses take-home discharge medications updating discharge milestone', async () => {
      const rxDischargeNo = `RX-DISC-${uniq()}`;
      await prisma.medicationOrder.create({
        data: {
          hospitalId,
          encounterId: encounterIpd.id,
          patientId: patientIpd.id,
          prescriberId: doctor.id,
          prescriptionNo: rxDischargeNo,
          lineNo: 1,
          drugCode: drugParacetamol.code,
          name: drugParacetamol.name,
          formPrefix: 'TAB',
          strength: '650mg',
          frequencyCode: 'BD',
          route: 'oral',
          durationValue: 5,
          durationUnit: 'days',
          quantity: new Prisma.Decimal(10),
          context: 'discharge',
          pharmacyStatus: 'pending',
          status: 'active',
        },
      });

      const dischargeRes = await request(app)
        .post('/api/v1/hospital/pharmacy/ward/discharge')
        .set('Authorization', `Bearer ${tokenPharmacist}`)
        .send({
          storeId: centralStore.id,
          encounterId: encounterIpd.id,
          patientId: patientIpd.id,
          prescriptionNo: rxDischargeNo,
          lines: [
            {
              itemId: drugParacetamol.id,
              batchNo: 'B-DOLO-002',
              qty: 10,
              mrp: 3.5,
            },
          ],
        });

      expect(dischargeRes.status).toBe(201);
      expect(dischargeRes.body.success).toBe(true);
      expect(dischargeRes.body.data.dispensation.kind).toBe('discharge');
    });
  });

  // =========================================================================
  // Flow 3: Emergency STAT Inpatient Dispatch & Crash Cart Indent
  // =========================================================================
  describe('Flow 3: Emergency STAT Ward Dispatch & Floor Stock Indent Lifecycle', () => {
    it('Step 1: Dispatches high-priority STAT emergency order directly to bedside', async () => {
      const statOrder = await prisma.medicationOrder.create({
        data: {
          hospitalId,
          encounterId: encounterIpd.id,
          patientId: patientIpd.id,
          prescriberId: doctor.id,
          prescriptionNo: `RX-STAT-${uniq()}`,
          lineNo: 1,
          drugCode: drugAmoxicillin.code,
          name: drugAmoxicillin.name,
          formPrefix: 'INJ',
          strength: '500mg',
          frequencyCode: 'STAT',
          route: 'iv',
          durationValue: 1,
          durationUnit: 'days',
          quantity: new Prisma.Decimal(1),
          orderKind: 'stat',
          context: 'ipd',
          pharmacyStatus: 'pending',
          status: 'active',
        },
      });

      const statRes = await request(app)
        .post('/api/v1/hospital/pharmacy/ward/stat')
        .set('Authorization', `Bearer ${tokenPharmacist}`)
        .send({
          storeId: centralStore.id,
          encounterId: encounterIpd.id,
          patientId: patientIpd.id,
          lines: [
            {
              orderId: statOrder.id,
              itemId: drugAmoxicillin.id,
              batchNo: 'B-AMOX-001',
              qty: 1,
              mrp: 10.0,
            },
          ],
        });

      expect(statRes.status).toBe(201);
      expect(statRes.body.success).toBe(true);
      expect(statRes.body.data.chargesCount).toBe(1);
      expect(Number(statRes.body.data.charges[0].gross)).toBe(10);
    });

    it('Step 2: Fulfills ward floor stock crash cart replenishment indent', async () => {
      // Nursing team submits floor stock indent
      const indentDoc = await prisma.stockDocument.create({
        data: {
          hospitalId,
          docType: 'requisition',
          docNo: `IND-CRASH-${uniq()}`,
          fromLocationId: wardLocation.id,
          toLocationId: centralStore.id,
          status: 'submitted',
          lines: [
            {
              itemId: drugParacetamol.id,
              requestedQty: 20,
            },
          ],
        },
      });

      // Pharmacy fulfills indent and transfers floor stock
      const fulfillRes = await request(app)
        .post(`/api/v1/hospital/pharmacy/ward/indents/${indentDoc.id}/fulfill`)
        .set('Authorization', `Bearer ${tokenPharmacist}`)
        .send({
          storeId: centralStore.id,
          lines: [
            {
              itemId: drugParacetamol.id,
              batchNo: 'B-DOLO-002',
              qty: 20,
            },
          ],
        });

      expect(fulfillRes.status).toBe(200);
      expect(fulfillRes.body.success).toBe(true);
      expect(fulfillRes.body.data.indent.status).toBe('posted');
    });
  });

  // =========================================================================
  // Flow 4: Controlled Drug (Schedule X / NDPS) Dual-Witness & Reconciliation
  // =========================================================================
  describe('Flow 4: Controlled Drug (Schedule X) Dual-Witness Verification & Discrepancy Lifecycle', () => {
    it('Step 1: Issues Schedule X narcotic with mandatory second-person witness verification', async () => {
      const witnessToken = generateSecondPersonToken(
        hospitalId,
        incharge.id,
        'pharmacy_incharge',
        'witness'
      );

      const issueRes = await request(app)
        .post('/api/v1/hospital/pharmacy/controlled/issue')
        .set('Authorization', `Bearer ${tokenPharmacist}`)
        .send({
          storeId: centralStore.id,
          itemId: drugMorphine.id,
          batchNo: 'B-MORPH-001',
          transactionType: 'issue',
          quantity: 2,
          witnessToken,
          notes: 'Administered for acute post-operative analgesia in ICU',
        });

      expect(issueRes.status).toBe(201);
      expect(issueRes.body.success).toBe(true);
      expect(issueRes.body.data.balanceAfter).toBe(23); // 25 - 2 = 23
      expect(issueRes.body.data.transaction.witnessedBy).toBe(incharge.id);
    });

    it('Step 2: Resolves physical count discrepancy with Pharmacy Incharge reconciliation', async () => {
      const today = new Date().toISOString().slice(0, 10);

      const reconcileRes = await request(app)
        .post('/api/v1/hospital/pharmacy/controlled/reconcile')
        .set('Authorization', `Bearer ${tokenIncharge}`)
        .send({
          storeId: centralStore.id,
          itemId: drugMorphine.id,
          shiftDate: today,
          shiftName: 'General Shift',
          countedBalance: 23,
          actionNote: 'Physical count of 23 ampoules matches registered balance exactly',
        });

      expect(reconcileRes.status).toBe(200);
      expect(reconcileRes.body.success).toBe(true);
      expect(Number(reconcileRes.body.data.discrepancy)).toBe(0);
    });

    it('Step 3: Generates statutory inspection-ready Controlled Drug Register PDF', async () => {
      const exportRes = await request(app)
        .get(`/api/v1/hospital/pharmacy/controlled/register?storeId=${centralStore.id}&format=pdf`)
        .set('Authorization', `Bearer ${tokenIncharge}`);

      expect(exportRes.status).toBe(200);
      expect(exportRes.headers['content-type']).toContain('application/pdf');
    });
  });

  // =========================================================================
  // Flow 5: Defective Batch Recall, Quarantine & Doctor Prescriber Tracing
  // =========================================================================
  describe('Flow 5: Drug Recall, Batch Locking, Quarantine Segregation & Prescriber Traceability', () => {
    let recallId: string;

    it('Step 1: Initiates manufacturer batch recall and automatically quarantines stock', async () => {
      const recallRes = await request(app)
        .post('/api/v1/hospital/pharmacy/recalls')
        .set('Authorization', `Bearer ${tokenIncharge}`)
        .send({
          itemId: drugParacetamol.id,
          batchNos: ['B-DOLO-001'],
          source: 'manufacturer',
          reason: 'Impurity reported during stability testing (Batch B-DOLO-001)',
        });

      expect(recallRes.status).toBe(201);
      expect(recallRes.body.success).toBe(true);
      recallId = recallRes.body.data.recall.id;
      expect(recallRes.body.data.recall.recallNo).toMatch(/^(REC|RCL)-/);
    });

    it('Step 2: Traces all patients and alert prescribers who administered the recalled batch', async () => {
      const detailRes = await request(app)
        .get(`/api/v1/hospital/pharmacy/recalls/${recallId}`)
        .set('Authorization', `Bearer ${tokenPharmacist}`);

      expect(detailRes.status).toBe(200);
      expect(detailRes.body.success).toBe(true);
      expect(detailRes.body.data.movements.length).toBeGreaterThan(0);

      // Verify that doctor alert was triggered
      const alerts = await prisma.alert.findMany({
        where: {
          hospitalId,
          alertType: 'drug_recall',
        },
      });
      expect(alerts.length).toBeGreaterThan(0);
    });

    it('Step 3: Generates comprehensive audit recall dossier PDF and closes recall', async () => {
      const dossierRes = await request(app)
        .get(`/api/v1/hospital/pharmacy/recalls/${recallId}/dossier`)
        .set('Authorization', `Bearer ${tokenIncharge}`);

      expect(dossierRes.status).toBe(200);
      expect(dossierRes.headers['content-type']).toContain('application/pdf');

      // Formally close recall
      const closeRes = await request(app)
        .post(`/api/v1/hospital/pharmacy/recalls/${recallId}/close`)
        .set('Authorization', `Bearer ${tokenIncharge}`)
        .send({
          actionTaken: 'returned_to_supplier',
          notes: 'Returned to supplier per manufacturer instructions; CERT-DISP-2026-091',
        });

      expect(closeRes.status).toBe(200);
      expect(closeRes.body.success).toBe(true);
      expect(closeRes.body.data.status).toBe('closed');
    });
  });

  // =========================================================================
  // Flow 6: Procurement, Minimum Shelf-Life GRN & Return to Vendor
  // =========================================================================
  describe('Flow 6: Procurement, Shelf-Life Goods Receipt (GRN) & Supplier Return Lifecycle', () => {
    it('Step 1: Enforces minimum shelf-life check on Goods Receipt Note (GRN)', async () => {
      // 1. Attempt to receive already-expired batch (must reject with 409 BATCH_EXPIRED)
      const expiredDate = new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10);
      const expiredGrnRes = await request(app)
        .post('/api/v1/hospital/pharmacy/grn')
        .set('Authorization', `Bearer ${tokenPharmacist}`)
        .send({
          supplierId: supplier.id,
          storeId: centralStore.id,
          supplierInvoice: {
            invoiceNo: `INV-EXP-${uniq()}`,
            invoiceDate: new Date().toISOString().slice(0, 10),
          },
          lines: [
            {
              itemId: drugParacetamol.id,
              batchNo: 'B-EXPIRED',
              expiryDate: expiredDate,
              qty: 50,
              purchaseRate: 2.0,
              mrp: 3.5,
            },
          ],
        });

      expect(expiredGrnRes.status).toBe(409);
      expect(expiredGrnRes.body.code).toBe('BATCH_EXPIRED');

      // 2. Attempt to receive short shelf-life batch (< 90 days) - receives with warning
      const shortExpiry = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      const shortGrnRes = await request(app)
        .post('/api/v1/hospital/pharmacy/grn')
        .set('Authorization', `Bearer ${tokenPharmacist}`)
        .send({
          supplierId: supplier.id,
          storeId: centralStore.id,
          supplierInvoice: {
            invoiceNo: `INV-WARN-${uniq()}`,
            invoiceDate: new Date().toISOString().slice(0, 10),
          },
          lines: [
            {
              itemId: drugParacetamol.id,
              batchNo: 'B-SHORT-EXP',
              expiryDate: shortExpiry,
              qty: 50,
              purchaseRate: 2.0,
              mrp: 3.5,
            },
          ],
        });

      expect(shortGrnRes.status).toBe(201);
      expect(shortGrnRes.body.success).toBe(true);
      const warnings: string[] = shortGrnRes.body.data.totals.warnings || [];
      expect(warnings.some((w) => w.includes('minimum shelf life'))).toBe(true);
    });

    it('Step 2: Receives valid batch, posts inventory, and prints barcode labels', async () => {
      const validExpiry = new Date(Date.now() + 720 * 86400000).toISOString().slice(0, 10);
      const invoiceNo = `INV-P9-OK-${uniq()}`;

      const grnRes = await request(app)
        .post('/api/v1/hospital/pharmacy/grn')
        .set('Authorization', `Bearer ${tokenPharmacist}`)
        .send({
          supplierId: supplier.id,
          storeId: centralStore.id,
          supplierInvoice: {
            invoiceNo,
            invoiceDate: new Date().toISOString().slice(0, 10),
          },
          lines: [
            {
              itemId: drugParacetamol.id,
              batchNo: `B-NEW-${uniq()}`,
              expiryDate: validExpiry,
              qty: 100,
              purchaseRate: 2.0,
              mrp: 3.5,
            },
          ],
        });

      expect(grnRes.status).toBe(201);
      expect(grnRes.body.success).toBe(true);
      const docId = grnRes.body.data.id;

      // Print barcodes
      const barcodeRes = await request(app)
        .get(`/api/v1/hospital/pharmacy/grn/${docId}/barcodes`)
        .set('Authorization', `Bearer ${tokenPharmacist}`);

      expect(barcodeRes.status).toBe(200);
      expect(barcodeRes.headers['content-type']).toContain('application/pdf');
    });

    it('Step 3: Returns damaged/near-expiry stock to supplier with Debit Note generation', async () => {
      const returnRes = await request(app)
        .post('/api/v1/hospital/pharmacy/returns/supplier')
        .set('Authorization', `Bearer ${tokenIncharge}`)
        .send({
          supplierId: supplier.id,
          storeId: centralStore.id,
          reason: 'Damaged cartons received in transit',
          lines: [
            {
              itemId: drugAmoxicillin.id,
              batchNo: 'B-AMOX-001',
              qty: 5,
              rate: 6.0,
              condition: 'damaged',
            },
          ],
        });

      expect(returnRes.status).toBe(201);
      expect(returnRes.body.success).toBe(true);
      expect(returnRes.body.data.debitNoteNo).toMatch(/^DN-/);
      expect(returnRes.body.data.totalDebitAmount).toBe(30);
    });
  });

  // =========================================================================
  // Flow 7: Shift Handover, Physical Cash Tally & Counter Succession
  // =========================================================================
  describe('Flow 7: Shift Closure, Physical Cash Tally & Pharmacist Handover Succession', () => {
    it('Step 1: Closes counter cash drawer with denomination count breakdown', async () => {
      const closeRes = await request(app)
        .post('/api/v1/hospital/pharmacy/ledger/close')
        .set('Authorization', `Bearer ${tokenPharmacist}`)
        .send({
          countedClosing: 1521, // 1500 float + 35 sale - 14 refund = 1521
          closingDenoms: {
            '500': 3,
            '20': 1,
            '1': 1,
          },
          differenceReason: 'Exact physical cash matched system drawer balance',
        });

      expect(closeRes.status).toBe(200);
      expect(closeRes.body.success).toBe(true);
      expect(Number(closeRes.body.data.difference)).toBe(0);
    });

    it('Step 2: Creates shift handover document with physical cash & narcotics count', async () => {
      const handoverRes = await request(app)
        .post('/api/v1/hospital/pharmacy/handover')
        .set('Authorization', `Bearer ${tokenPharmacist}`)
        .send({
          storeId: centralStore.id,
          toUserId: incharge.id,
          shiftName: 'Morning to Evening Transition',
          cashDrawer: {
            countedCash: 1521,
            systemCash: 1521,
          },
          controlledDrugs: [
            {
              itemId: drugMorphine.id,
              itemName: drugMorphine.name,
              countedQty: 23,
              systemQty: 23,
            },
          ],
          pendingPrescriptionsCount: 0,
          notes: 'All OPD prescriptions cleared; morphine vault verified at 23 ampoules.',
        });

      expect(handoverRes.status).toBe(201);
      expect(handoverRes.body.success).toBe(true);
      const handoverId = handoverRes.body.data.id;

      // Incoming pharmacist formally acknowledges and assumes custody
      const ackRes = await request(app)
        .post(`/api/v1/hospital/pharmacy/handover/${handoverId}/acknowledge`)
        .set('Authorization', `Bearer ${tokenIncharge}`)
        .send({
          acceptedNotes: 'Vault counts verified. Assuming charge of central pharmacy.',
        });

      expect(ackRes.status).toBe(200);
      expect(ackRes.body.success).toBe(true);
      expect(ackRes.body.data.status).toBe('acknowledged');
    });
  });

  // =========================================================================
  // Flow 8: Multi-Tenant RLS & Security Boundary Resilience
  // =========================================================================
  describe('Flow 8: Cross-Tenant Row-Level Security Boundary Verification', () => {
    let foreignTenantFixture: any;
    let foreignToken: string;

    beforeAll(async () => {
      foreignTenantFixture = await createHospitalFixture({
        enabledModules: ['pharmacy', 'billing'],
      });

      const foreignRole = await prisma.role.findFirst({
        where: {
          hospitalId: foreignTenantFixture.hospital.id,
          OR: [{ code: 'pharmacist' }, { baseRoleCode: 'pharmacist' }],
        },
      });

      const foreignUser = await prisma.user.create({
        data: {
          hospitalId: foreignTenantFixture.hospital.id,
          roleId: foreignRole?.id,
          name: 'Foreign Pharmacist',
          email: `foreign.${uniq()}@hospital.test`,
          mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
          role: 'staff',
          subRole: 'pharmacist',
          passwordHash: 'dummy',
          mustChangePassword: false,
          status: 'active',
        },
      });

      foreignToken = jwt.sign(
        {
          sub: foreignUser.id,
          userId: foreignUser.id,
          hospitalId: foreignTenantFixture.hospital.id,
          role: 'staff',
          roleId: foreignRole?.id,
          subRole: 'pharmacist',
        },
        env.JWT_ACCESS_SECRET,
        { expiresIn: '1h' }
      );
    });

    afterAll(async () => {
      try {
        await cleanupHospitalFixture(foreignTenantFixture.hospital.id);
      } catch {
        // Ignore
      }
    });

    it('prevents foreign tenant from viewing local store stock movements or balances', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/pharmacy/stock')
        .set('Authorization', `Bearer ${foreignToken}`);

      expect(res.status).toBe(200);
      const items = res.body.data.items || [];
      const hasLocalItem = items.some((i: any) => i.itemId === drugParacetamol.id);
      expect(hasLocalItem).toBe(false);
    });

    it('prevents foreign tenant from viewing controlled drug register rows', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/pharmacy/controlled/register?storeId=${centralStore.id}`)
        .set('Authorization', `Bearer ${foreignToken}`);

      // Rejects foreign tenant with 403 STORE_ACCESS_DENIED due to cross-tenant boundary
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('STORE_ACCESS_DENIED');
    });
  });

  // =========================================================================
  // Flow 9: Background Automated Schedulers & Autonomous Cron Jobs Lifecycle
  // =========================================================================
  describe('Flow 9: Background Automated Schedulers & Autonomous Cron Jobs Lifecycle', () => {
    it('Step 1: Automatically quarantines expired stock and raises near-expiry warnings', async () => {
      // Seed an expired batch in central store
      const expiredDate = new Date(Date.now() - 20 * 86400000);
      await prisma.stockMovement.create({
        data: {
          hospitalId,
          itemId: drugAmoxicillin.id,
          locationId: centralStore.id,
          batchNo: 'B-EXP-CRON-01',
          expiryDate: expiredDate,
          qty: 12,
          rate: 6.0,
          mrp: 10.0,
          movementType: 'grn_in',
          createdBy: pharmacist.id,
        },
      });

      const res = await runPharmacyExpiryAlertsAndQuarantine();
      expect(res.expiredMoved).toBeGreaterThanOrEqual(1);

      // Verify stock was transferred to quarantine store
      const qMovements = await prisma.stockMovement.findMany({
        where: {
          hospitalId,
          locationId: quarantineStore.id,
          itemId: drugAmoxicillin.id,
          batchNo: 'B-EXP-CRON-01',
          movementType: 'quarantine_in',
        },
      });
      expect(qMovements.length).toBeGreaterThan(0);
      expect(Number(qMovements[0].qty)).toBe(12);
    });

    it('Step 2: Detects depleted inventory below reorder level and auto-generates purchase request', async () => {
      // Create a depleted drug item with reorder_level = 25 and 0 stock
      await prisma.item.create({
        data: {
          hospitalId,
          code: `DRG-LOW-${uniq()}`,
          name: 'Ibuprofen 400mg Tablet',
          itemType: 'drug',
          category: 'Analgesics',
          unit: 'tablet',
          status: 'active',
          attributes: {
            brand: 'Brufen 400',
            reorder_level: 25,
          },
        },
      });

      const res = await runPharmacyReorderMonitor();
      expect(res.purchaseRequestsCreated).toBeGreaterThanOrEqual(1);

      // Verify draft purchase request was generated for central store
      const prDoc = await prisma.stockDocument.findFirst({
        where: {
          hospitalId,
          docType: 'purchase_request',
          status: 'draft',
        },
        orderBy: { createdAt: 'desc' },
      });

      expect(prDoc).toBeDefined();
      expect(prDoc?.fromLocationId).toBe(centralStore.id);
    });

    it('Step 3: Escalates overdue unacknowledged shift handovers with high-priority alert', async () => {
      // Create a pending shift handover timestamped 3 hours ago
      const threeHoursAgo = new Date(Date.now() - 3 * 3600 * 1000);
      await prisma.handover.create({
        data: {
          hospitalId,
          fromUserId: pharmacist.id,
          toUserId: incharge.id,
          scope: 'pharmacy_shift',
          shiftDate: new Date(),
          shiftName: 'Overdue Shift',
          status: 'pending',
          content: {},
          createdAt: threeHoursAgo,
        },
      });

      const res = await runPharmacyHandoverAckTimeout();
      expect(res.timedOutHandovers).toBeGreaterThanOrEqual(1);

      // Verify escalation alert created for incoming incharge
      const timeoutAlert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          toUserId: incharge.id,
          alertType: 'pharmacy_handover_timeout',
        },
        orderBy: { createdAt: 'desc' },
      });

      expect(timeoutAlert).toBeDefined();
      expect(timeoutAlert?.level).toBe(3);
    });

    it('Step 4: Reminds Pharmacy Incharge of standing unresolved batch recalls older than 24 hours', async () => {
      // Create an open recall created 25 hours ago
      const twentyFiveHoursAgo = new Date(Date.now() - 25 * 3600 * 1000);
      await prisma.drugRecall.create({
        data: {
          hospitalId,
          recallNo: `REC-STALE-${uniq()}`,
          itemId: drugParacetamol.id,
          batchNos: ['B-STALE-RECALL'],
          reason: 'Stability check failure over 24h ago',
          source: 'manufacturer',
          status: 'open',
          recalledAt: twentyFiveHoursAgo,
          blockedBy: incharge.id,
          createdAt: twentyFiveHoursAgo,
        },
      });

      const res = await runPharmacyStandingRecallsMonitor();
      expect(res.remindersSent).toBeGreaterThanOrEqual(1);

      const reminderAlert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          toUserId: incharge.id,
          alertType: 'drug_recall_reminder',
        },
        orderBy: { createdAt: 'desc' },
      });

      expect(reminderAlert).toBeDefined();
      expect(reminderAlert?.level).toBe(3);
    });
  });
});
