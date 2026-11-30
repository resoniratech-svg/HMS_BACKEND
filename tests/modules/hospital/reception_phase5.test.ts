import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  HOSPITAL_API,
  PASSWORD,
  uniq,
  randomMobile,
} from '../../helpers/hospitalTestHelper';
import { hashPassword } from '../../../src/utils/crypto';

describe('Receptionist Portal Phase 5: Billing & Coupons (Modules 5 & 7, Rules 6, 8, 11, 12, 13, 14)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let adminToken: string;
  let receptionistToken: string;
  let receptionistUser: any;
  let doctorUser: any;
  let department: any;
  let counterLocation: any;
  let openLedgerId: string;
  let testPatient: any;
  let coupon: any;
  let consultPriceItem: any;
  let labPriceItem: any;
  let xRayPriceItem: any;
  let bedPriceItem: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['dashboard', 'registration', 'billing', 'opd'],
    });

    const adminLoginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    adminToken = adminLoginRes.body.data.accessToken;

    // Create Department
    department = await prisma.department.create({
      data: {
        hospitalId: fixture.hospital.id,
        code: `MED-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'General Medicine',
        deptType: 'clinical',
      },
    });

    // Create Receptionist Role & User
    const receptionistRole = await prisma.role.findFirst({
      where: {
        hospitalId: fixture.hospital.id,
        OR: [{ code: 'receptionist' }, { baseRoleCode: 'receptionist' }],
      },
    });

    receptionistUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        name: 'Sunita Sharma',
        email: `sunita.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'receptionist',
        roleId: receptionistRole?.id ?? null,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
      },
    });

    const recepLoginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: receptionistUser.email, password: PASSWORD });
    receptionistToken = recepLoginRes.body.data.accessToken;

    // Create Doctor User
    doctorUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        departmentId: department.id,
        name: 'Dr. Ramesh Rao',
        email: `dr.ramesh.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'doctor',
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
      },
    });

    // Create Counter Location
    counterLocation = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'counter',
        code: `CNT-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Main OPD Billing Counter',
        status: 'active',
      },
    });

    // Create Price Items
    consultPriceItem = await prisma.priceItem.create({
      data: {
        hospitalId: fixture.hospital.id,
        priceType: 'consultation',
        itemCode: 'CONS-GEN',
        name: 'General Consultation',
        doctorUserId: doctorUser.id,
        departmentId: department.id,
        amount: 500,
        gstPercent: 0,
        effectiveFrom: new Date(),
        status: 'active',
      },
    });

    labPriceItem = await prisma.priceItem.create({
      data: {
        hospitalId: fixture.hospital.id,
        priceType: 'lab_test',
        itemCode: 'LAB-CBC',
        name: 'Complete Blood Count (CBC)',
        amount: 350,
        gstPercent: 0,
        effectiveFrom: new Date(),
        status: 'active',
      },
    });

    xRayPriceItem = await prisma.priceItem.create({
      data: {
        hospitalId: fixture.hospital.id,
        priceType: 'radiology',
        itemCode: 'RAD-XRAY',
        name: 'Chest X-Ray PA',
        amount: 700,
        gstPercent: 0,
        effectiveFrom: new Date(),
        status: 'active',
      },
    });

    bedPriceItem = await prisma.priceItem.create({
      data: {
        hospitalId: fixture.hospital.id,
        priceType: 'bed_charge',
        itemCode: 'BED-GEN',
        name: 'General Ward Bed Charges',
        bedTypeCode: 'general',
        amount: 1200,
        gstPercent: 0,
        effectiveFrom: new Date(),
        status: 'active',
      },
    });

    // Create Test Patient
    testPatient = await prisma.patient.create({
      data: {
        hospitalId: fixture.hospital.id,
        patientNo: `PAT-${uniq().slice(0, 5).toUpperCase()}`,
        title: 'Mrs',
        fullName: 'Anita Devi',
        gender: 'female',
        mobile: randomMobile(),
        city: 'Hyderabad',
        payer: { type: 'cash' },
        status: 'active',
      },
    });

    // Create Coupon (SAVE20: 20% off max 150)
    const validTill = new Date();
    validTill.setDate(validTill.getDate() + 30);
    coupon = await prisma.coupon.create({
      data: {
        hospitalId: fixture.hospital.id,
        code: 'SAVE20',
        couponType: 'festival',
        patientName: 'Anita Devi',
        valueType: 'percent',
        value: 20,
        maxValue: 150,
        services: [],
        validFrom: new Date(),
        validTill,
        usesAllowed: 2,
        usesCount: 0,
        status: 'active',
      },
    });
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Price Lookup & Coupon Validation (Module 7)', () => {
    it('searches price items for counter billing', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/billing/price-items?search=CBC`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data[0].itemCode).toBe('LAB-CBC');
      expect(res.body.data[0].amount).toBe(350);
    });

    it('validates an active coupon and calculates expected percentage discount', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/coupons/validate`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          code: 'SAVE20',
          billAmount: 500,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.valid).toBe(true);
      expect(res.body.data.calculatedDiscount).toBe(100); // 20% of 500 = 100
    });

    it('returns valid=false for non-existent coupon', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/coupons/validate`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          code: 'INVALIDCODE99',
          billAmount: 500,
        });

      expect(res.status).toBe(200);
      expect(res.body.data.valid).toBe(false);
      expect(res.body.data.reason).toBeDefined();
    });
  });

  describe('OPD Consultation Billing (Module 5a & Rule 6)', () => {
    let encounter: any;

    beforeAll(async () => {
      encounter = await prisma.encounter.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterNo: `ENC-${uniq().slice(0, 5).toUpperCase()}`,
          encounterType: 'opd',
          patientId: testPatient.id,
          doctorUserId: doctorUser.id,
          departmentId: department.id,
          queueStatus: 'booked',
          status: 'booked',
        },
      });
    });

    it('rejects cash payment without an open cash ledger (Rule 6)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/opd-consultation`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: encounter.id,
          patientId: testPatient.id,
          doctorId: doctorUser.id,
          departmentId: department.id,
          paymentSplits: [{ mode: 'cash', amount: 500 }],
        });

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('OPEN_CASH_LEDGER_REQUIRED');
    });

    it('opens shift cash ledger for receptionist', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/open`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          counterId: counterLocation.id,
          shiftName: 'Morning OPD Shift',
          openingBalance: 1500,
          openingDenoms: { '500': 3 },
        });

      expect(res.status).toBe(201);
      expect(res.body.data.id).toBeDefined();
      openLedgerId = res.body.data.id;
    });

    it('successfully bills OPD consultation with coupon, open ledger, and transitions queue to waiting', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/opd-consultation`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: encounter.id,
          patientId: testPatient.id,
          doctorId: doctorUser.id,
          departmentId: department.id,
          couponCode: 'SAVE20',
          counterId: counterLocation.id,
          ledgerId: openLedgerId,
          paymentSplits: [{ mode: 'cash', amount: 400 }], // 500 - 100 coupon discount = 400
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.bill).toBeDefined();
      expect(res.body.data.charge).toBeDefined();
      expect(res.body.data.payment).toBeDefined();
      expect(Number(res.body.data.bill.totals.gross)).toBe(500);
      expect(Number(res.body.data.bill.totals.net)).toBe(400);

      // Verify encounter transitioned to waiting
      const updatedEnc = await prisma.encounter.findUnique({ where: { id: encounter.id } });
      expect(updatedEnc?.queueStatus).toBe('waiting');

      // Verify coupon usage count incremented
      const updatedCoupon = await prisma.coupon.findUnique({ where: { id: coupon.id } });
      expect(updatedCoupon?.usesCount).toBe(1);
    });

    it('bills free follow-up consultation with ₹0 fee when within validity period', async () => {
      // Mark first visit arrived so it counts for history
      await prisma.encounter.update({
        where: { id: encounter.id },
        data: { arrivedAt: new Date() },
      });

      const followUpEnc = await prisma.encounter.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterNo: `ENC-${uniq().slice(0, 5).toUpperCase()}`,
          encounterType: 'opd',
          patientId: testPatient.id,
          doctorUserId: doctorUser.id,
          departmentId: department.id,
          queueStatus: 'booked',
          status: 'booked',
        },
      });

      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/opd-consultation`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: followUpEnc.id,
          patientId: testPatient.id,
          doctorId: doctorUser.id,
          departmentId: department.id,
          visitType: 'free_follow_up',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(Number(res.body.data.bill.totals.net)).toBe(0);
      expect(res.body.data.charge.serviceCode).toBe('OPD-FOLLOWUP-FREE');
    });

    it('triggers approval request when discount exceeds allowed limit (>10%)', async () => {
      const enc3 = await prisma.encounter.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterNo: `ENC-${uniq().slice(0, 5).toUpperCase()}`,
          encounterType: 'opd',
          patientId: testPatient.id,
          doctorUserId: doctorUser.id,
          departmentId: department.id,
          status: 'booked',
        },
      });

      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/opd-consultation`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: enc3.id,
          patientId: testPatient.id,
          doctorId: doctorUser.id,
          departmentId: department.id,
          discount: 150, // 30% of ₹500
          discountReason: 'Director referral concession',
          counterId: counterLocation.id,
          ledgerId: openLedgerId,
          paymentSplits: [{ mode: 'cash', amount: 350 }],
        });

      expect(res.status).toBe(201);
      expect(res.body.data.charge.discountApprovalId).toBeDefined();

      const approval = await prisma.approval.findUnique({
        where: { id: res.body.data.charge.discountApprovalId },
      });
      expect(approval).toBeDefined();
      expect(approval?.approvalType).toBe('discount');
      expect(Number(approval?.amount)).toBe(150);
    });
  });

  describe('Diagnostics & Service Orders Billing (Module 5b, Rules 11 & 13)', () => {
    let opdEncounter: any;
    let labOrder: any;
    let radOrder: any;

    beforeAll(async () => {
      opdEncounter = await prisma.encounter.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterNo: `ENC-${uniq().slice(0, 5).toUpperCase()}`,
          encounterType: 'opd',
          patientId: testPatient.id,
          doctorUserId: doctorUser.id,
          status: 'open',
          queueStatus: 'with_doctor',
        },
      });

      // Doctor prescribes CBC and Chest X-Ray (unpaid placed orders)
      labOrder = await prisma.serviceOrder.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterId: opdEncounter.id,
          patientId: testPatient.id,
          orderNo: `ORD-${uniq().slice(0, 4).toUpperCase()}`,
          orderType: 'lab',
          serviceCode: 'LAB-CBC',
          serviceName: 'Complete Blood Count (CBC)',
          paymentStatus: 'unpaid',
          status: 'placed',
          clinical: { diagnosis: 'Severe Anaemia suspected', privateNote: 'Check Hb and platelets' },
        },
      });

      radOrder = await prisma.serviceOrder.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterId: opdEncounter.id,
          patientId: testPatient.id,
          orderNo: `ORD-${uniq().slice(0, 4).toUpperCase()}`,
          orderType: 'radiology',
          serviceCode: 'RAD-XRAY',
          serviceName: 'Chest X-Ray PA',
          paymentStatus: 'unpaid',
          status: 'placed',
          clinical: { diagnosis: 'Persistent cough', privateNote: 'Rule out pneumonia' },
        },
      });
    });

    it('pulls unpaid service orders sanitized via Clinical Shield', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/billing/unpaid-orders?patientId=${testPatient.id}`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(2);

      // Verify Clinical Shield: no diagnoses or clinical notes exposed
      for (const order of res.body.data) {
        expect(order.clinical).toBeUndefined();
        expect(order.diagnosis).toBeUndefined();
        expect(order.serviceName).toBeDefined();
        expect(order.paymentStatus).toBe('unpaid');
      }
    });

    it('bills unpaid diagnostic orders with split payments and automatically releases them (Rule 11)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/order-services`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: opdEncounter.id,
          patientId: testPatient.id,
          billType: 'lab',
          serviceOrderIds: [labOrder.id, radOrder.id],
          counterId: counterLocation.id,
          ledgerId: openLedgerId,
          // Total: CBC (350) + X-Ray (700) = 1050. Split: 550 cash + 500 UPI
          paymentSplits: [
            { mode: 'cash', amount: 550 },
            { mode: 'upi', amount: 500, reference: 'UPI/REF/987654' },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.bill).toBeDefined();
      expect(Number(res.body.data.bill.totals.net)).toBe(1050);

      // Verify orders released upon payment (Rule 11)
      const updatedOrders = await prisma.serviceOrder.findMany({
        where: { id: { in: [labOrder.id, radOrder.id] } },
      });

      for (const order of updatedOrders) {
        expect(order.paymentStatus).toBe('paid');
        expect(order.status).toBe('released');
        expect(order.releasedAt).toBeDefined();
      }
    });
  });

  describe('IPD Billing, Deposits, Interim Statement & Final Settlement (Module 5c, Rules 8 & 14)', () => {
    let ipdEncounter: any;
    let ipdBed: any;

    beforeAll(async () => {
      ipdBed = await prisma.location.create({
        data: {
          hospitalId: fixture.hospital.id,
          locationType: 'bed',
          code: `BED-${uniq().slice(0, 4).toUpperCase()}`,
          name: 'General Bed 102',
          bedStatus: 'occupied',
          status: 'active',
        },
      });

      ipdEncounter = await prisma.encounter.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterNo: `IPD-${uniq().slice(0, 5).toUpperCase()}`,
          encounterType: 'ipd',
          patientId: testPatient.id,
          doctorUserId: doctorUser.id,
          departmentId: department.id,
          currentBedId: ipdBed.id,
          admittedAt: new Date(),
          status: 'admitted',
        },
      });
    });

    it('generates an IPD estimate breakdown', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/ipd/estimate`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          bedTypeCode: 'general',
          estimatedDays: 4,
          expectedSurgeonFee: 15000,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.estimatedTotal).toBe(4 * 1200 + 15000); // 4800 + 15000 = 19800
      expect(res.body.data.suggestedAdvance).toBe(5940); // 30% of 19800
    });

    it('records an IPD advance deposit and returns running deposit balance', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/ipd/deposit`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: ipdEncounter.id,
          patientId: testPatient.id,
          amount: 6000,
          counterId: counterLocation.id,
          ledgerId: openLedgerId,
          paymentSplits: [{ mode: 'cash', amount: 6000 }],
          remarks: 'Admission advance deposit',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.payment.paymentType).toBe('deposit');
      expect(res.body.data.depositBalance.availableBalance).toBe(6000);
    });

    it('generates an IPD interim statement comparing posted charges with deposit balance', async () => {
      // Post bed charge of 3 days (3600) + nursing charge (1000)
      await prisma.charge.createMany({
        data: [
          {
            hospitalId: fixture.hospital.id,
            encounterId: ipdEncounter.id,
            patientId: testPatient.id,
            sourceType: 'bed_day',
            serviceCode: 'BED-GEN',
            serviceName: 'General Bed (3 Days)',
            serviceDate: new Date(),
            qty: 3,
            rate: 1200,
            gross: 3600,
            net: 3600,
            patientShare: 3600,
            status: 'unbilled',
          },
          {
            hospitalId: fixture.hospital.id,
            encounterId: ipdEncounter.id,
            patientId: testPatient.id,
            sourceType: 'nursing',
            serviceCode: 'NURSE-DAILY',
            serviceName: 'Nursing Charges (3 Days)',
            serviceDate: new Date(),
            qty: 3,
            rate: 1000,
            gross: 3000,
            net: 3000,
            patientShare: 3000,
            status: 'unbilled',
          },
        ],
      });

      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/billing/ipd/interim/${ipdEncounter.id}`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.chargesSummary.gross).toBe(6600);
      expect(res.body.data.depositSummary.availableBalance).toBe(6000);
      expect(res.body.data.netBalanceDue).toBe(600); // 6600 - 6000 = 600
    });

    it('blocks final bill settlement if unfinished service orders are pending (Pre-discharge clearance check)', async () => {
      // Add an active pending order
      const activeOrder = await prisma.serviceOrder.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterId: ipdEncounter.id,
          patientId: testPatient.id,
          orderNo: `ORD-${uniq().slice(0, 4).toUpperCase()}`,
          orderType: 'procedure',
          serviceCode: 'PROC-DRESS',
          serviceName: 'Wound Dressing',
          paymentStatus: 'deferred',
          status: 'in_progress',
        },
      });

      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/ipd/final`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: ipdEncounter.id,
          patientId: testPatient.id,
          counterId: counterLocation.id,
          ledgerId: openLedgerId,
        });

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('UNFINISHED_ORDERS_PENDING');

      // Cancel the unfinished order so final settlement can proceed
      await prisma.serviceOrder.update({
        where: { id: activeOrder.id },
        data: { status: 'cancelled' },
      });
    });

    it('settles IPD final bill, applies deposits, settles remaining balance, and locks the bill (Rules 8 & 14)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/ipd/final`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: ipdEncounter.id,
          patientId: testPatient.id,
          applyDeposits: true,
          counterId: counterLocation.id,
          ledgerId: openLedgerId,
          paymentSplits: [{ mode: 'card', amount: 600, reference: 'CARD/TXN/112233' }],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.bill.locked).toBe(true); // Locked per Rule 14
      expect(res.body.data.remainingDue).toBe(0);

      // Verify encounter status moved to discharge_advised
      const updatedEnc = await prisma.encounter.findUnique({ where: { id: ipdEncounter.id } });
      expect(updatedEnc?.status).toBe('discharge_advised');
    });

    it('retrieves detailed printable breakdown of the settled bill (Module 5)', async () => {
      const bills = await prisma.bill.findMany({
        where: { hospitalId: fixture.hospital.id, encounterId: ipdEncounter.id },
      });
      const finalBill = bills[0];

      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/billing/bills/${finalBill.id}/print`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.hospital.name).toBe(fixture.hospital.name);
      expect(res.body.data.bill.billNo).toBe(finalBill.billNo);
      expect(res.body.data.bill.charges.length).toBeGreaterThanOrEqual(2);
      expect(res.body.data.bill.locked).toBe(true);
      expect(res.body.data.patient.fullName).toBe('Anita Devi');
    });
  });
});
