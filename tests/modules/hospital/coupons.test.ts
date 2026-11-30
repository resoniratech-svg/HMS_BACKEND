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

describe('Hospital Coupons API (/api/v1/hospital/coupons)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let adminToken: string;
  let staffToken: string;
  let staffUser: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'coupons'],
    });

    const adminLogin = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    adminToken = adminLogin.body.data.accessToken;

    const recepRole = await prisma.role.findFirst({
      where: { hospitalId: fixture.hospital.id, baseRoleCode: 'receptionist' },
    });

    staffUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        name: 'Billing Cashier',
        email: `cashier.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'receptionist',
        roleId: recepRole?.id ?? null,
        passwordHash: fixture.adminUser.passwordHash,
        status: 'active',
        loginChannels: ['web'],
        extraAccess: { coupons: ['view'] },
      },
    });

    const staffLogin = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: staffUser.email, password: PASSWORD });
    staffToken = staffLogin.body.data.accessToken;
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Single Voucher Issuance & Lifecycle', () => {
    let testCouponId: string;
    let testCouponCode: string;

    it('POST /coupons issues a promotional single coupon with sequence numbering', async () => {
      const today = new Date().toISOString().slice(0, 10);
      const nextMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

      const res = await request(app)
        .post(`${HOSPITAL_API}/coupons`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          couponType: 'festival',
          patientName: 'Ramesh Sharma',
          valueType: 'percent',
          value: 15,
          maxValue: 300,
          services: ['opd_consultation', 'lab_test'],
          validFrom: today,
          validTill: nextMonth,
          usesAllowed: 1,
          issueReason: 'Hospital foundation day celebration voucher',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.code).toBeDefined();
      expect(res.body.data.status).toBe('active');
      expect(Number(res.body.data.value)).toBe(15);
      expect(Number(res.body.data.maxValue)).toBe(300);

      testCouponId = res.body.data.id;
      testCouponCode = res.body.data.code;
    });

    it('GET /coupons lists coupons with filters and pagination', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/coupons?couponType=festival&status=active`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.items)).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);

      const found = res.body.data.items.find((c: any) => c.id === testCouponId);
      expect(found).toBeDefined();
      expect(found.patientName).toBe('Ramesh Sharma');
    });

    it('GET /coupons/:id retrieves coupon details', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/coupons/${testCouponId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(testCouponId);
      expect(res.body.data.code).toBe(testCouponCode);
    });

    it('GET /coupons/validate verifies eligibility and computes discount amount', async () => {
      const res = await request(app)
        .get(
          `${HOSPITAL_API}/coupons/validate?code=${testCouponCode}&service=opd_consultation&billAmount=1000`,
        )
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.valid).toBe(true);
      // 15% of 1000 is 150, which is below maxValue 300
      expect(res.body.data.discountAmount).toBe(150);
      expect(res.body.data.netPayable).toBe(850);
    });

    it('GET /coupons/validate caps discount at maxValue when exceeded', async () => {
      const res = await request(app)
        .get(
          `${HOSPITAL_API}/coupons/validate?code=${testCouponCode}&service=lab_test&billAmount=5000`,
        )
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.valid).toBe(true);
      // 15% of 5000 is 750, capped at 300
      expect(res.body.data.discountAmount).toBe(300);
      expect(res.body.data.netPayable).toBe(4700);
    });

    it('GET /coupons/validate rejects coupon for ineligible service', async () => {
      const res = await request(app)
        .get(
          `${HOSPITAL_API}/coupons/validate?code=${testCouponCode}&service=pharmacy_sales&billAmount=1000`,
        )
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.valid).toBe(false);
      expect(res.body.data.reason).toMatch(/not valid for service/i);
    });

    it('POST /coupons/:id/void cancels active voucher', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/coupons/${testCouponId}/void`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          reason: 'Duplicate voucher issued by mistake',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('cancelled');
      expect(res.body.data.cancelReason).toBe('Duplicate voucher issued by mistake');
    });

    it('GET /coupons/validate returns invalid for cancelled coupon', async () => {
      const res = await request(app)
        .get(
          `${HOSPITAL_API}/coupons/validate?code=${testCouponCode}&service=opd_consultation&billAmount=1000`,
        )
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.valid).toBe(false);
      expect(res.body.data.reason).toMatch(/cancelled/i);
    });

    it('POST /coupons/:id/void fails if already cancelled', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/coupons/${testCouponId}/void`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          reason: 'Voiding again',
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_STATUS');
    });
  });

  describe('Referral Twin-Coupons', () => {
    it('POST /coupons/referral creates pair of linked coupons for referrer and referee', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/coupons/referral`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          referringPatientName: 'Amit Verma',
          referredPatientName: 'Deepak Verma',
          discountPercent: 20,
          maxDiscountInr: 500,
          validityDays: 60,
          services: ['opd_consultation'],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);

      const { referredCoupon, referringCoupon } = res.body.data;
      expect(referredCoupon).toBeDefined();
      expect(referringCoupon).toBeDefined();

      expect(referredCoupon.code).toMatch(/-REF$/);
      expect(referredCoupon.patientName).toBe('Deepak Verma');
      expect(referredCoupon.status).toBe('active');
      expect(Number(referredCoupon.value)).toBe(20);

      expect(referringCoupon.code).toMatch(/-REW$/);
      expect(referringCoupon.patientName).toBe('Amit Verma');
      expect(referringCoupon.status).toBe('active');
      expect(Number(referringCoupon.value)).toBe(20);
    });
  });

  describe('Coupon Campaigns', () => {
    it('POST /coupons/campaigns creates a reusable coupon campaign template rule', async () => {
      const today = new Date().toISOString().slice(0, 10);
      const yearEnd = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

      const res = await request(app)
        .post(`${HOSPITAL_API}/coupons/campaigns`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Monsoon Wellness Camp 2026',
          couponType: 'camp',
          valueType: 'amount',
          value: 250,
          services: ['all'],
          validFrom: today,
          validTill: yearEnd,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.ruleType).toBe('coupon_rule');
      expect(res.body.data.params.name).toBe('Monsoon Wellness Camp 2026');
    });

    it('GET /coupons/campaigns lists configured coupon campaign rules', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/coupons/campaigns`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data[0].params.name).toBe('Monsoon Wellness Camp 2026');
    });
  });
});
