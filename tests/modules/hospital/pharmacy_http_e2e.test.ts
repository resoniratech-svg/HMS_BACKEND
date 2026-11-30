import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
  PASSWORD,
  randomMobile,
} from '../../helpers/hospitalTestHelper';
import { hashPassword } from '../../../src/utils/crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../../src/config/env';

describe('Pharmacy Portal Suite 1: HTTP E2E REST API Matrix', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let testHospitalId: string;
  let pharmacistUser: any;
  let inchargeUser: any;
  let unauthorizedUser: any;
  let pharmacistToken: string;
  let inchargeToken: string;
  let unauthorizedToken: string;
  let centralStore: any;
  let counterLocation: any;
  let wardLocation: any;
  let bedLocation: any;
  let testPatient: any;
  let opdEncounter: any;
  let ipdEncounter: any;
  let drugTablet: any;
  let drugSyrup: any;
  let openLedgerId: string;
  let createdBillId: string;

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
          min_shelf_life_days: 60,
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
          min_shelf_life_days: 60,
          otc_by_non_pharmacist: false,
        },
      },
    });

    // 2. Locations
    centralStore = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `STR-E2E-CEN-${uniq()}`,
        name: 'Main Central Store',
        locationType: 'store',
        status: 'active',
        attributes: { store_type: 'central' },
      },
    });

    counterLocation = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `CNT-E2E-${uniq()}`,
        name: 'OPD Pharmacy Counter 1',
        locationType: 'counter',
        status: 'active',
        attributes: { counter_kind: 'pharmacy', store_id: centralStore.id },
      },
    });

    wardLocation = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `WRD-E2E-${uniq()}`,
        name: 'Medical Ward A',
        locationType: 'ward',
        status: 'active',
      },
    });

    bedLocation = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        code: `BED-E2E-${uniq()}`,
        parentId: wardLocation.id,
        name: 'Bed A-101',
        locationType: 'bed',
        bedStatus: 'available',
        status: 'active',
      },
    });

    // 3. Roles with pharmacy permissions
    const pharmacyRole = await prisma.role.create({
      data: {
        hospitalId: testHospitalId,
        name: `Pharmacist Role ${uniq()}`,
        code: `ROLE_PHARM_${uniq()}`,
        baseRoleCode: 'pharmacist',
        permissions: {
          pharmacy: ['view', 'create', 'edit', 'dispense', 'bill', 'print'],
        },
      },
    });

    const inchargeRole = await prisma.role.create({
      data: {
        hospitalId: testHospitalId,
        name: `Pharmacy Incharge Role ${uniq()}`,
        code: `ROLE_INCHARGE_${uniq()}`,
        baseRoleCode: 'pharmacist',
        permissions: {
          pharmacy: ['view', 'create', 'edit', 'delete', 'dispense', 'bill', 'adjust', 'recall', 'print', 'approve'],
        },
      },
    });

    const basicStaffRole = await prisma.role.create({
      data: {
        hospitalId: testHospitalId,
        name: `Basic Staff Role ${uniq()}`,
        code: `ROLE_STAFF_${uniq()}`,
        baseRoleCode: 'receptionist',
        permissions: {
          opd: ['view'],
        },
      },
    });

    // 4. Users
    const futureExpiry = new Date(Date.now() + 365 * 86400000).toISOString();
    pharmacistUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'RPh Jane Doe',
        email: `jane.pharmacist.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'staff',
        subRole: 'pharmacist',
        roleId: pharmacyRole.id,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'PCI-REG-99001',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    inchargeUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Incharge Mark Smith',
        email: `mark.incharge.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'staff',
        subRole: 'pharmacy_incharge',
        roleId: inchargeRole.id,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'PCI-REG-77002',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    unauthorizedUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Unauthorized User',
        email: `unauth.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'staff',
        roleId: basicStaffRole.id,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
        mustChangePassword: false,
      },
    });

    // 5. Generate JWT Access Tokens
    pharmacistToken = jwt.sign(
      {
        sub: pharmacistUser.id,
        userId: pharmacistUser.id,
        hospitalId: testHospitalId,
        role: pharmacistUser.role,
        roleId: pharmacistUser.roleId,
        subRole: pharmacistUser.subRole,
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );

    inchargeToken = jwt.sign(
      {
        sub: inchargeUser.id,
        userId: inchargeUser.id,
        hospitalId: testHospitalId,
        role: inchargeUser.role,
        roleId: inchargeUser.roleId,
        subRole: inchargeUser.subRole,
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );

    unauthorizedToken = jwt.sign(
      {
        sub: unauthorizedUser.id,
        userId: unauthorizedUser.id,
        hospitalId: testHospitalId,
        role: unauthorizedUser.role,
        roleId: unauthorizedUser.roleId,
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );

    // 6. Patient & Encounters
    testPatient = await prisma.patient.create({
      data: {
        hospitalId: testHospitalId,
        patientNo: `PAT-HTTP-${uniq()}`,
        title: 'Mr',
        fullName: 'Robert Paulson',
        gender: 'male',
        dob: new Date('1985-05-20'),
        mobile: '9811223344',
        status: 'active',
      },
    });

    opdEncounter = await prisma.encounter.create({
      data: {
        hospitalId: testHospitalId,
        encounterNo: `ENC-OPD-${uniq()}`,
        patientId: testPatient.id,
        encounterType: 'opd',
        status: 'in_consultation',
        admittedAt: new Date(),
      },
    });

    ipdEncounter = await prisma.encounter.create({
      data: {
        hospitalId: testHospitalId,
        encounterNo: `ENC-IPD-${uniq()}`,
        patientId: testPatient.id,
        encounterType: 'ipd',
        status: 'admitted',
        currentBedId: bedLocation.id,
        admittedAt: new Date(),
      },
    });

    // 7. Drugs
    drugTablet = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        code: `DRG-TAB-${uniq()}`,
        name: 'Amoxicillin 500mg Capsule',
        itemType: 'drug',
        category: 'Antibiotics',
        unit: 'capsule',
        status: 'active',
        reorderLevel: 100,
        gstPercent: 12,
        attributes: {
          generic: 'Amoxicillin',
          brand: 'Mox 500',
          strength: '500mg',
          dosage_form: 'capsule',
          reorder_level: 100,
          hsn: '30041010',
          gst_percent: 12,
          otc_allowed: false,
        },
      },
    });

    drugSyrup = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        code: `DRG-SYR-${uniq()}`,
        name: 'Cough Relief Syrup 100ml',
        itemType: 'drug',
        category: 'Respiratory',
        unit: 'bottle',
        status: 'active',
        reorderLevel: 20,
        gstPercent: 12,
        attributes: {
          generic: 'Dextromethorphan',
          brand: 'Benylin',
          strength: '10mg/5ml',
          dosage_form: 'syrup',
          reorder_level: 20,
          hsn: '30049099',
          gst_percent: 12,
          otc_allowed: true,
        },
      },
    });

    // 8. Initial Stock Movement for drugTablet
    await prisma.stockMovement.create({
      data: {
        hospitalId: testHospitalId,
        locationId: centralStore.id,
        itemId: drugTablet.id,
        batchNo: 'BATCH-AMOX-001',
        expiryDate: new Date(Date.now() + 180 * 86400000),
        movementType: 'grn_in',
        qty: 150,
        mrp: 85.0,
        purchaseRate: 55.0,
        reason: 'Initial Opening Stock',
      },
    });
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
      await prisma.drugRecall.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.controlledDrugRegister.deleteMany({ where: { hospitalId: testHospitalId } });
      await prisma.medicationOrder.deleteMany({ where: { hospitalId: testHospitalId } });
      await cleanupHospitalFixture(testHospitalId);
    } catch {
      // ignore
    }
  });

  // =========================================================================
  // 1. Top-Bar Search & Auth Security
  // =========================================================================
  describe('1. Top-Bar Search & Access Security', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app).get('/api/v1/hospital/pharmacy/items/search?q=Amox');
      expect(res.status).toBe(401);
    });

    it('rejects unauthorized role with 403 Forbidden', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/pharmacy/items/search?q=Amox')
        .set('Authorization', `Bearer ${unauthorizedToken}`);
      expect(res.status).toBe(403);
    });

    it('allows pharmacist to search drug items by brand or generic', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/pharmacy/items/search?q=Mox')
        .set('Authorization', `Bearer ${pharmacistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.data[0].name).toContain('Amoxicillin');
    });

    it('allows pharmacist to search patients by name or phone', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/pharmacy/patients/search?q=Paulson')
        .set('Authorization', `Bearer ${pharmacistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.data[0].fullName).toBe('Robert Paulson');
    });
  });

  // =========================================================================
  // 2. Stock, Formulary & Doctor Live Stock
  // =========================================================================
  describe('2. Stock, Formulary & Doctor Live Stock Endpoints', () => {
    it('GET /stock lists inventory stock balances with store filtering', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/pharmacy/stock?store=${centralStore.id}`)
        .set('Authorization', `Bearer ${pharmacistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('GET /stock/:itemId/batches returns FEFO batch list', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/pharmacy/stock/${drugTablet.id}/batches`)
        .set('Authorization', `Bearer ${pharmacistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.data[0].batchNo).toBe('BATCH-AMOX-001');
      expect(Number(res.body.data[0].availableQty)).toBe(150);
    });

    it('GET /stock/live serves doctor real-time availability', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/pharmacy/stock/live?drugCode=${drugTablet.code}`)
        .set('Authorization', `Bearer ${pharmacistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.availability).toBe('in_stock');
      expect(res.body.data.totalAvailable).toBe(150);
    });

    it('POST /formulary creates a new formulary drug item (Incharge only)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/formulary')
        .set('Authorization', `Bearer ${inchargeToken}`)
        .send({
          name: 'Ibuprofen 400mg',
          brand: 'Brufen 400',
          generic: 'Ibuprofen',
          composition: 'Ibuprofen 400mg IP',
          manufacturer: 'Abbott Healthcare',
          strength: '400mg',
          dosageForm: 'tablet',
          unit: 'tablet',
          hsn: '30049099',
          gstPercent: 12,
          reorderLevel: 50,
          otcAllowed: true,
          localReason: 'Approved local addition',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Ibuprofen 400mg');
    });

    it('POST /formulary rejects regular pharmacist without incharge subRole with 403', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/formulary')
        .set('Authorization', `Bearer ${pharmacistToken}`)
        .send({
          name: 'Unauthorized Drug',
          dosageForm: 'tablet',
        });

      expect(res.status).toBe(403);
    });
  });

  // =========================================================================
  // 3. Cash Drawer Ledger HTTP Lifecycle
  // =========================================================================
  describe('3. Cash Drawer Ledger HTTP Lifecycle', () => {
    it('POST /ledger/open opens a new counter shift with opening float', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/ledger/shifts/open')
        .set('Authorization', `Bearer ${pharmacistToken}`)
        .send({
          counterId: counterLocation.id,
          shiftName: 'Morning Shift',
          openingBalance: 1500.0,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('open');
      expect(Number(res.body.data.openingBalance)).toBe(1500.0);

      openLedgerId = res.body.data.id;
    });

    it('GET /ledger/status retrieves current open shift status', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/pharmacy/ledger/shifts/current?counterId=${counterLocation.id}`)
        .set('Authorization', `Bearer ${pharmacistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.ledger.status).toBe('open');
      expect(res.body.data.ledger.id).toBe(openLedgerId);
    });
  });

  // =========================================================================
  // 4. OPD Prescription Queue, Preview & Atomic Bill & Pay
  // =========================================================================
  describe('4. OPD Prescription Queue & Counter Billing Flow', () => {
    let orderId: string;
    let prescriptionNo: string;

    beforeAll(async () => {
      prescriptionNo = `RX-E2E-${uniq()}`;
      // Seed prescription order
      const order = await prisma.medicationOrder.create({
        data: {
          hospitalId: testHospitalId,
          patientId: testPatient.id,
          encounterId: opdEncounter.id,
          prescriptionNo,
          lineNo: 1,
          name: drugTablet.name,
          formPrefix: 'cap',
          prescriberId: pharmacistUser.id,
          frequencyCode: 'BD',
          route: 'oral',
          durationValue: 5,
          durationUnit: 'days',
          quantity: 10,
          status: 'active',
          pharmacyStatus: 'pending',
          context: 'opd',
        },
      });
      orderId = order.id;
    });

    it('GET /prescriptions returns active prescription orders', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/pharmacy/prescriptions')
        .set('Authorization', `Bearer ${pharmacistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      const found = res.body.data.find((p: any) => p.prescriptionNo === prescriptionNo);
      expect(found).toBeDefined();
    });

    it('GET /prescriptions/:prescriptionNo provides suggested FEFO batch and tax calculation', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/pharmacy/prescriptions/${prescriptionNo}?storeId=${centralStore.id}`)
        .set('Authorization', `Bearer ${pharmacistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.lines.length).toBeGreaterThan(0);
      expect(res.body.data.lines[0].suggestedBatches.length).toBeGreaterThan(0);
      expect(res.body.data.lines[0].suggestedBatches[0].batchNo).toBe('BATCH-AMOX-001');
    });

    it('POST /billing/preview computes reverse GST and round off', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/billing/preview')
        .set('Authorization', `Bearer ${pharmacistToken}`)
        .send({
          storeId: centralStore.id,
          lines: [
            {
              itemId: drugTablet.id,
              batchNo: 'BATCH-AMOX-001',
              qty: 10,
              mrp: 85.0,
              discountPercent: 10,
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totals).toBeDefined();
      expect(res.body.data.totals.taxable).toBeGreaterThan(0);
      expect(res.body.data.totals.cgst).toBe(res.body.data.totals.sgst);
    });

    it('POST /billing/sell executes atomic sale (Bill, Payment, Stock-Out, Ledger entry)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/billing/sell')
        .set('Authorization', `Bearer ${pharmacistToken}`)
        .send({
          kind: 'opd_rx',
          patientId: testPatient.id,
          encounterId: opdEncounter.id,
          prescriptionNo,
          storeId: centralStore.id,
          counterId: counterLocation.id,
          lines: [
            {
              orderId,
              itemId: drugTablet.id,
              batchNo: 'BATCH-AMOX-001',
              qty: 10,
              mrp: 85.0,
            },
          ],
          payments: [
            {
              mode: 'cash',
              amount: 850,
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.bill.id).toBeDefined();
      expect(res.body.data.dispensation.id).toBeDefined();

      createdBillId = res.body.data.bill.id;

      // Verify prescription order is updated to dispensed
      const updatedOrder = await prisma.medicationOrder.findUnique({ where: { id: orderId } });
      expect(updatedOrder?.pharmacyStatus).toBe('dispensed');
    });

    it('GET /billing/:billId/print generates downloadable receipt PDF', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/pharmacy/billing/${createdBillId}/print?format=a4`)
        .set('Authorization', `Bearer ${pharmacistToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/pdf');
    });

    it('POST /billing/:billId/cancel cancels bill and reverses inventory', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/pharmacy/billing/${createdBillId}/cancel`)
        .set('Authorization', `Bearer ${pharmacistToken}`)
        .send({
          reason: 'Patient cancelled purchase before taking delivery',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify bill status updated to cancelled
      const bill = await prisma.bill.findUnique({ where: { id: createdBillId } });
      expect(bill?.status).toBe('cancelled');
    });
  });

  // =========================================================================
  // 5. IPD Ward Medication Supply
  // =========================================================================
  describe('5. IPD Ward Medication Supply Flow', () => {
    let ipdOrderId: string;

    beforeAll(async () => {
      const order = await prisma.medicationOrder.create({
        data: {
          hospitalId: testHospitalId,
          patientId: testPatient.id,
          encounterId: ipdEncounter.id,
          prescriptionNo: `RX-IPD-${uniq()}`,
          lineNo: 1,
          name: drugTablet.name,
          formPrefix: 'cap',
          prescriberId: pharmacistUser.id,
          frequencyCode: 'TDS',
          route: 'oral',
          durationValue: 3,
          durationUnit: 'days',
          quantity: 9,
          status: 'active',
          pharmacyStatus: 'pending',
          context: 'ipd',
        },
      });
      ipdOrderId = order.id;
    });

    it('GET /ward/queue returns inpatient orders grouped by ward and bed', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/pharmacy/ward/queue')
        .set('Authorization', `Bearer ${pharmacistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('POST /ward/orders/:orderId/verify verifies inpatient medication order', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/pharmacy/ward/orders/${ipdOrderId}/verify`)
        .set('Authorization', `Bearer ${pharmacistToken}`)
        .send({
          note: 'Dosage and frequency clinically verified',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const order = await prisma.medicationOrder.findUnique({ where: { id: ipdOrderId } });
      expect(order?.pharmacyStatus).toBe('verified');
    });

    it('POST /ward/supply issues 24-hr ward supply and posts charges to running bill', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/ward/supply')
        .set('Authorization', `Bearer ${pharmacistToken}`)
        .send({
          encounterId: ipdEncounter.id,
          patientId: testPatient.id,
          storeId: centralStore.id,
          supplyHours: 24,
          lines: [
            {
              orderId: ipdOrderId,
              itemId: drugTablet.id,
              batchNo: 'BATCH-AMOX-001',
              qty: 3,
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.dispensation.id).toBeDefined();

      // Verify charge was posted to patient running bill (no bill created at pharmacy)
      const charge = await prisma.charge.findFirst({
        where: {
          hospitalId: testHospitalId,
          encounterId: ipdEncounter.id,
          sourceType: 'pharmacy',
        },
      });
      expect(charge).toBeDefined();
      expect(Number(charge?.qty)).toBe(3);
    });
  });

  // =========================================================================
  // 6. Returns, Controlled Drugs & Recalls
  // =========================================================================
  describe('6. Returns, Controlled Drugs & Recalls', () => {
    it('POST /returns/ipd accepts ward medicine return and posts negative charge', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/returns/ipd')
        .set('Authorization', `Bearer ${pharmacistToken}`)
        .send({
          encounterId: ipdEncounter.id,
          patientId: testPatient.id,
          storeId: centralStore.id,
          reason: 'Patient discharged early',
          lines: [
            {
              itemId: drugTablet.id,
              batchNo: 'BATCH-AMOX-001',
              qty: 1,
              rate: 85.0,
            },
          ],
        });

      expect([200, 201]).toContain(res.status);
      expect(res.body.success).toBe(true);

      // Verify negative charge created
      const negCharge = await prisma.charge.findFirst({
        where: {
          hospitalId: testHospitalId,
          encounterId: ipdEncounter.id,
          sourceType: 'pharmacy_return',
        },
      });
      expect(negCharge).toBeDefined();
      expect(Number(negCharge?.net)).toBeLessThan(0);
    });

    it('POST /recalls locks batch and quarantines stock across all stores (Incharge only)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/recalls')
        .set('Authorization', `Bearer ${inchargeToken}`)
        .send({
          itemId: drugTablet.id,
          batchNos: ['BATCH-AMOX-001'],
          reason: 'Manufacturer recall: potential dissolution failure',
          source: 'regulator',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.recall.id).toBeDefined();
    });
  });

  // =========================================================================
  // 7. Shift Handover, Dashboard & Reports
  // =========================================================================
  describe('7. Shift Handover, Dashboard & Reports', () => {
    let handoverId: string;

    it('POST /handover creates shift handover record', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/handover')
        .set('Authorization', `Bearer ${pharmacistToken}`)
        .send({
          storeId: centralStore.id,
          toUserId: inchargeUser.id,
          shiftDate: new Date().toISOString().slice(0, 10),
          shiftName: 'Morning to Afternoon',
          pendingPrescriptionsCount: 1,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeDefined();
      handoverId = res.body.data.id;
    });

    it('POST /handover/acknowledge incoming pharmacist accepts handover', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/handover/acknowledge')
        .set('Authorization', `Bearer ${inchargeToken}`)
        .send({
          handoverId,
          acceptedNotes: 'All counts verified and acknowledged',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('acknowledged');
    });

    it('GET /dashboard/metrics retrieves live operational counts', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/pharmacy/dashboard/metrics?storeId=${centralStore.id}`)
        .set('Authorization', `Bearer ${pharmacistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('pendingOpdPrescriptionsCount');
      expect(res.body.data).toHaveProperty('todaySales');
    });

    it('GET /reports generates operational report in JSON format', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/pharmacy/reports?reportType=daily_sales&format=json')
        .set('Authorization', `Bearer ${pharmacistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.format).toBe('json');
      expect(Array.isArray(res.body.data.data)).toBe(true);
    });

    it('GET /reports generates operational report in CSV format', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/pharmacy/reports?reportType=daily_sales&format=csv')
        .set('Authorization', `Bearer ${pharmacistToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
    });
  });
});
