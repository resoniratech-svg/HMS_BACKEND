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

describe('Receptionist Modules 5 & 7 Edge Cases: Billing, Discounts, Coupons & Split Payments', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let token: string;
  let receptionistUser: any;
  let doctorUser: any;
  let department: any;
  let counterLocation: any;
  let patient: any;
  let consultPriceItem: any;
  let labPriceItem: any;
  let openLedgerId: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['dashboard', 'registration', 'billing', 'opd', 'laboratory'],
    });

    department = await prisma.department.create({
      data: {
        hospitalId: fixture.hospital.id,
        code: `MED-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'General Medicine',
        deptType: 'clinical',
      },
    });

    const recepRole = await prisma.role.findFirst({
      where: {
        hospitalId: fixture.hospital.id,
        OR: [{ code: 'receptionist' }, { baseRoleCode: 'receptionist' }],
      },
    });

    receptionistUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        name: 'Billing Edge Receptionist',
        email: `recep.bill.edge.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'receptionist',
        roleId: recepRole?.id ?? null,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
      },
    });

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

    counterLocation = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'counter',
        code: `CNT-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Billing Counter Edge',
        status: 'active',
      },
    });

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

    const loginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: receptionistUser.email, password: PASSWORD });
    token = loginRes.body.data.accessToken;

    const patRes = await request(app)
      .post(`${HOSPITAL_API}/reception/patients`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Mr',
        fullName: 'Bhavani Shankar',
        gender: 'male',
        age: 46,
        mobile: randomMobile(),
        city: 'Hyderabad',
        payerType: 'cash',
      });
    patient = patRes.body.data.patient;
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Rule 6: Mandatory Open Drawer on Cash Transactions', () => {
    let encounter: any;

    beforeAll(async () => {
      encounter = await prisma.encounter.create({
        data: {
          hospitalId: fixture.hospital.id,
          patientId: patient.id,
          encounterType: 'opd',
          encounterNo: `OPD-${uniq().slice(0, 5)}`,
          status: 'booked',
          queueStatus: 'booked',
          doctorUserId: doctorUser.id,
          departmentId: department.id,
        },
      });
    });

    it('rejects cash payment when receptionist has NO open cash ledger (Rule 6)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/opd-consultation`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          encounterId: encounter.id,
          patientId: patient.id,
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
        .set('Authorization', `Bearer ${token}`)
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

    it('allows OPD consultation cash payment once shift ledger is open', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/opd-consultation`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          encounterId: encounter.id,
          patientId: patient.id,
          doctorId: doctorUser.id,
          departmentId: department.id,
          counterId: counterLocation.id,
          ledgerId: openLedgerId,
          paymentSplits: [{ mode: 'cash', amount: 500 }],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.bill).toBeDefined();
      expect(res.body.data.payment).toBeDefined();
      expect(Number(res.body.data.payment.cashAmount)).toBe(500);
    });
  });

  describe('Discount Threshold & Approval Escalation (Rule 4)', () => {
    let enc: any;

    beforeAll(async () => {
      enc = await prisma.encounter.create({
        data: {
          hospitalId: fixture.hospital.id,
          patientId: patient.id,
          encounterType: 'opd',
          encounterNo: `OPD-${uniq().slice(0, 5)}`,
          status: 'booked',
          queueStatus: 'booked',
          doctorUserId: doctorUser.id,
          departmentId: department.id,
        },
      });
    });

    it('creates an approval record when discount exceeds threshold (Rule 4)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/opd-consultation`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          encounterId: enc.id,
          patientId: patient.id,
          doctorId: doctorUser.id,
          departmentId: department.id,
          discount: 150, // 30% discount (> 10% limit)
          discountReason: 'Director referral concession',
          counterId: counterLocation.id,
          ledgerId: openLedgerId,
          paymentSplits: [{ mode: 'cash', amount: 350 }],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.charge.discountApprovalId).toBeDefined();

      const approval = await prisma.approval.findUnique({
        where: { id: res.body.data.charge.discountApprovalId },
      });
      expect(approval).toBeDefined();
      expect(approval?.approvalType).toBe('discount');
      expect(Number(approval?.amount)).toBe(150);
    });
  });

  describe('Diagnostic Order Payment Release Gate (Rule 11)', () => {
    let opdEncounter: any;
    let labOrder: any;

    beforeAll(async () => {
      opdEncounter = await prisma.encounter.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterNo: `ENC-${uniq().slice(0, 5).toUpperCase()}`,
          encounterType: 'opd',
          patientId: patient.id,
          doctorUserId: doctorUser.id,
          status: 'open',
          queueStatus: 'with_doctor',
        },
      });

      labOrder = await prisma.serviceOrder.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterId: opdEncounter.id,
          patientId: patient.id,
          orderNo: `ORD-${uniq().slice(0, 4).toUpperCase()}`,
          orderType: 'lab',
          serviceCode: 'LAB-CBC',
          serviceName: 'Complete Blood Count (CBC)',
          paymentStatus: 'unpaid',
          status: 'placed',
          clinical: { diagnosis: 'Suspected severe anaemia' },
        },
      });
    });

    it('pulls unpaid service orders sanitized via Clinical Shield (Rule 2)', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/billing/unpaid-orders?patientId=${patient.id}`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);

      const found = res.body.data.find((o: any) => o.id === labOrder.id);
      expect(found).toBeDefined();
      expect(found.clinical).toBeUndefined();
      expect(found.paymentStatus).toBe('unpaid');
    });

    it('bills unpaid diagnostic orders and automatically releases them (Rule 11)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/order-services`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          encounterId: opdEncounter.id,
          patientId: patient.id,
          billType: 'lab',
          serviceOrderIds: [labOrder.id],
          counterId: counterLocation.id,
          ledgerId: openLedgerId,
          paymentSplits: [{ mode: 'cash', amount: 350 }],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.bill).toBeDefined();

      // Verify order has been released in DB
      const updatedOrder = await prisma.serviceOrder.findUnique({
        where: { id: labOrder.id },
      });
      expect(updatedOrder?.status).toBe('released');
      expect(updatedOrder?.paymentStatus).toBe('paid');
      expect(updatedOrder?.releasedAt).not.toBeNull();
    });
  });

  describe('Coupon Validation & Edge Cases (Rule 5)', () => {
    it('validates active coupon code for eligible patient', async () => {
      const couponCode = `SAVE${uniq().slice(0, 4).toUpperCase()}`;
      const validTill = new Date();
      validTill.setDate(validTill.getDate() + 30);

      await prisma.coupon.create({
        data: {
          hospitalId: fixture.hospital.id,
          code: couponCode,
          couponType: 'goodwill',
          patientName: patient.fullName,
          patientId: patient.id,
          valueType: 'percent',
          value: 20,
          maxValue: 100,
          services: [],
          validFrom: new Date(),
          validTill,
          usesAllowed: 1,
          usesCount: 0,
          status: 'active',
        },
      });

      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/coupons/validate`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          code: couponCode,
          billAmount: 500,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.valid).toBe(true);
      expect(res.body.data.calculatedDiscount).toBe(100);
    });

    it('returns valid=false for non-existent coupon code', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/coupons/validate`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          code: 'NON_EXISTENT_CODE_XYZ',
          billAmount: 500,
        });

      expect(res.status).toBe(200);
      expect(res.body.data.valid).toBe(false);
      expect(res.body.data.reason).toBeDefined();
    });
  });
});
