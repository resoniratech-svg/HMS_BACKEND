import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';

describe('Marketing Postman Automated Verification Suite', () => {
  let execToken = '';
  let managerToken = '';

  const HOSPITAL_ID = 'c0000000-0000-4000-8000-000000000000';
  const PARTNER_ID = 'c0000000-0000-4000-8000-000000000921';
  const CORP_ID = 'c0000000-0000-4000-8000-000000000922';
  const DOCTOR_ID = 'c0000000-0000-4000-8000-000000000201';
  const PATIENT_REF_ID = 'c0000000-0000-4000-8000-000000000501';
  const COUPON_ID = 'c0000000-0000-4000-8000-000000000651';
  const PRICE_ITEM_ID = 'c0000000-0000-4000-8000-000000000881';
  const APPROVAL_ID = 'c0000000-0000-4000-8000-000000000a01';
  const NOTIF_ID = 'c0000000-0000-4000-8000-000000000f01';
  const FIXED_REFRESH_TOKEN = 'd0000000-0000-4000-8000-000000000001';

  beforeAll(async () => {
    // 1. Login as marketing executive
    const execLogin = await request(app)
      .post('/api/v1/hospital/auth/login')
      .send({ email: 'marketing.exec@sunrisehospital.in', password: 'Password@123' });
    execToken = execLogin.body.data?.accessToken;

    // 2. Login as marketing manager
    const mgrLogin = await request(app)
      .post('/api/v1/hospital/auth/login')
      .send({ email: 'marketing.manager@sunrisehospital.in', password: 'Password@123' });
    managerToken = mgrLogin.body.data?.accessToken;
  });

  describe('Module 1: Authentication & Sessions', () => {
    it('1.1 Login as Marketing Executive', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/auth/login')
        .send({ email: 'marketing.manager@sunrisehospital.in', password: 'Password@123' });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.accessToken).toBeDefined();
    });

    it('1.2 Login as Marketing Manager', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/auth/login')
        .send({ email: 'marketing.manager@sunrisehospital.in', password: 'Password@123' });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.accessToken).toBeDefined();
    });

    it('1.4 Get Logged-in Marketing Profile', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/auth/me')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.email).toBe('marketing.manager@sunrisehospital.in');
    });

    it('1.5 Change Password with Current Password', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/auth/change-password')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          currentPassword: 'Password@123',
          newPassword: 'ManagerPass@2026',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Revert back
      await request(app)
        .post('/api/v1/hospital/auth/change-password')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          currentPassword: 'ManagerPass@2026',
          newPassword: 'Password@123',
        });
    });
  });

  describe('Module 2: Referral Partners & Network Onboarding', () => {
    it('2.1 List All Registered Referral Partners', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/parties?partyType=referral_partner&page=1&limit=20')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.items)).toBe(true);
    });

    it('2.2 Search Active Referral Partners by Name', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/parties?partyType=referral_partner&status=active&search=Gupta&page=1&limit=10')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('2.3 Onboard New RMP Doctor / Clinic Referral Partner', async () => {
      const uniqueCode = `REF-RMP-${Date.now()}`;
      const res = await request(app)
        .post('/api/v1/hospital/parties')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          partyType: 'referral_partner',
          code: uniqueCode,
          name: 'Dr. Ramesh Gupta Clinic',
          contact: {
            contact_person: 'Dr. Ramesh Gupta',
            phone: '+919876543210',
            email: 'dr.gupta@cityclinic.in',
            address: 'Opposite Civil Hospital, Bus Stand Road',
            city: 'Hyderabad',
            state: 'Telangana',
            pincode: '500001',
          },
          attributes: {
            qualification: 'BAMS, General Physician',
            registration_no: 'TSMC/2014/9912',
            specialty: 'Family Medicine',
            village: 'Shadnagar',
            commission_tier: 'tier_1_gold',
          },
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.code).toBe(uniqueCode);
    });

    it('2.4 Get Referral Partner Profile by ID', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/parties/${PARTNER_ID}`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(PARTNER_ID);
    });

    it('2.5 Update Referral Partner Details', async () => {
      const res = await request(app)
        .patch(`/api/v1/hospital/parties/${PARTNER_ID}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          name: 'Dr. Ramesh Gupta Multispeciality Clinic',
          status: 'active',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Dr. Ramesh Gupta Multispeciality Clinic');
    });

    it('2.6 Deactivate and 2.7 Reactivate Referral Partner', async () => {
      const deact = await request(app)
        .patch(`/api/v1/hospital/parties/${PARTNER_ID}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ status: 'inactive' });
      expect(deact.status).toBe(200);
      expect(deact.body.data.status).toBe('inactive');

      const react = await request(app)
        .patch(`/api/v1/hospital/parties/${PARTNER_ID}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ status: 'active' });
      expect(react.status).toBe(200);
      expect(react.body.data.status).toBe('active');
    });
  });

  describe('Module 3: Corporate Tie-ups & Institutional Alliances', () => {
    it('3.1 List Corporate Client Empanelments', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/parties?partyType=corporate&page=1&limit=20')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('3.2 Register New Corporate Tie-up Partner', async () => {
      const uniqueCode = `CORP-${Date.now()}`;
      const res = await request(app)
        .post('/api/v1/hospital/parties')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          partyType: 'corporate',
          code: uniqueCode,
          name: 'Zenith Infotech Private Limited',
          gstin: '36AABCZ1234A1Z5',
          contact: {
            contact_person: 'Vikram Seth',
            phone: '+919811223344',
            email: 'wellness@zenithinfo.com',
            address: 'Cyber Heights Tower B, HITEC City',
            city: 'Hyderabad',
            state: 'Telangana',
            pincode: '500081',
          },
          attributes: {
            employee_strength: 1200,
            opd_discount_percentage: 15,
          },
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });

    it('3.3 Get Corporate Client Agreement Details', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/parties/${CORP_ID}`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(CORP_ID);
    });

    it('3.4 Update Corporate Agreement Terms', async () => {
      const res = await request(app)
        .patch(`/api/v1/hospital/parties/${CORP_ID}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          name: 'Zenith Infotech Global Solutions Pvt Ltd',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('3.5 List Health Scheme Partners', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/parties?partyType=scheme&page=1&limit=20')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('3.6 Register Community Health Scheme', async () => {
      const uniqueCode = `SCHEME-${Date.now()}`;
      const res = await request(app)
        .post('/api/v1/hospital/parties')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          partyType: 'scheme',
          code: uniqueCode,
          name: 'Gramin Arogya Seva Foundation',
          contact: {
            phone: '+919948001122',
            city: 'Mahabubnagar',
          },
          attributes: {
            scheme_coverage: 'Rural Maternal & Child Screening',
          },
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });
  });

  describe('Module 4: Patient Referral Source Search & Attribution', () => {
    it('4.1 Search Referral Partner Sources', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/reception/referral-sources?type=partner&search=Gupta')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('4.2 Search Doctor Referral Sources', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/reception/referral-sources?type=doctor&search=Dr')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('4.3 Search Existing Patient Referral Sources', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/reception/referral-sources?type=patient&search=98')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('4.4 Search Employee Referral Sources', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/reception/referral-sources?type=employee&search=Nurse')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('Module 5: Marketing Campaigns & Coupon Management', () => {
    it('5.1 List Active Coupon Campaigns', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/coupons/campaigns')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('5.2 Create New Medical Camp Campaign', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/coupons/campaigns')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          name: `Rural Camp ${Date.now()}`,
          couponType: 'camp',
          valueType: 'percent',
          value: 50,
          maxValue: 1500,
          services: ['all'],
          validFrom: '2026-11-01',
          validTill: '2026-12-31',
          params: { minBillAmount: 200 },
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });

    it('5.3 Issue Single Marketing Coupon Voucher', async () => {
      const uniqueCoupon = `CAMP${Math.floor(1000 + Math.random() * 9000)}`;
      const res = await request(app)
        .post('/api/v1/hospital/coupons')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          couponType: 'camp',
          code: uniqueCoupon,
          valueType: 'percent',
          value: 50,
          maxValue: 1000,
          services: ['all'],
          validFrom: '2026-11-01',
          validTill: '2026-12-31',
          usesAllowed: 20,
          issueReason: 'Camp Distribution',
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });

    it('5.4 Issue Patient Referral Twin Coupons', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/coupons/referral')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          referringPatientId: PATIENT_REF_ID,
          referringPatientName: 'Sanjay Dutt',
          referredPatientName: 'Amitabh Bachchan',
          discountPercent: 20,
          maxDiscountInr: 500,
          validityDays: 30,
          services: ['opd_consultation'],
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.referringCoupon).toBeDefined();
    });

    it('5.5 List Generated Coupons', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/coupons?status=active&page=1&limit=20')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('5.6 Get Specific Coupon Details by ID', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/coupons/${COUPON_ID}`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(COUPON_ID);
    });

    it('5.7 Validate Coupon Code Pre-Redemption Preview', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/coupons/validate?code=CARDIAC50&service=opd_consultation&billAmount=1000')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.valid).toBe(true);
    });

    it('5.8 Void / Invalidate Coupon Voucher', async () => {
      // Issue a disposable coupon to void
      const code = `VOID${Date.now()}`.slice(0, 15);
      const created = await request(app)
        .post('/api/v1/hospital/coupons')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          couponType: 'camp',
          code,
          valueType: 'percent',
          value: 10,
          services: ['all'],
          validFrom: '2026-11-01',
          validTill: '2026-12-31',
          usesAllowed: 5,
          issueReason: 'For Voiding Test',
        });
      const cid = created.body.data.id;

      const res = await request(app)
        .post(`/api/v1/hospital/coupons/${cid}/void`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          reason: 'Promotional campaign budget capped',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('Module 6: Referral Commission Rules & Pricing Catalogs', () => {
    it('6.1 List Active Referral Commission Rules', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/pricing/rules?ruleType=referral_commission')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('6.2 Create Referral Commission Rule for RMP Partners', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pricing/rules')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          ruleType: 'referral_commission',
          subjectType: 'partner_type',
          subjectId: 'referral_partner',
          params: {
            commission_type: 'percentage',
            commission_rate: 10,
            max_commission_cap: 7500,
            min_bill_amount: 5000,
          },
          effectiveFrom: '2026-01-01',
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });

    it('6.3 List Marketing Attribution Channel Rules', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/pricing/rules?ruleType=attribution')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('6.4 Create Digital Campaign Channel Attribution Rule', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pricing/rules')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          ruleType: 'attribution',
          subjectType: 'department',
          subjectId: 'c0000000-0000-4000-8000-000000000901',
          params: {
            source_channel: 'digital_campaign',
            campaign_code: 'CAMP_CARDIAC_2026',
            campaign_roi_tracking: true,
          },
          effectiveFrom: '2026-01-01',
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });

    it('6.5 Browse Master Price Catalog', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/pricing/tariffs?page=1&limit=20')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('6.6 Get Specific Price Item Details by ID', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/pricing/${PRICE_ITEM_ID}`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(PRICE_ITEM_ID);
    });

    it('6.7 Export Master Price Catalog', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/pricing/export')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml');
    });
  });

  describe('Module 7: Doctor Targets & Marketing Performance Quotas', () => {
    it('7.1 List All Doctor Revenue & Patient Targets', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/targets/doctors?periodMonth=2026-11')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('7.2 Set Monthly Performance Targets for Doctor', async () => {
      const res = await request(app)
        .put(`/api/v1/hospital/targets/${DOCTOR_ID}/2026-11`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          doctorId: DOCTOR_ID,
          periodMonth: '2026-11',
          targets: {
            opd_visits_target: 350,
            ipd_admissions_target: 30,
            surgeries_target: 12,
            revenue_target: 1800000,
            incentive_percent: 5,
          },
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('7.3 Create Next Month Doctor Target via POST', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/targets/doctors')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          doctorId: DOCTOR_ID,
          periodMonth: '2026-12',
          targets: {
            opd_visits_target: 400,
            ipd_admissions_target: 35,
            surgeries_target: 15,
            revenue_target: 2200000,
            incentive_percent: 5,
          },
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('7.4 Get Doctor Target Realisation & Actual Progress', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/targets/${DOCTOR_ID}/2026-11/progress`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('7.5 Get Historical Target Achievement for Doctor', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/targets/doctors/${DOCTOR_ID}`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('Module 9: Delegated Financial Approvals', () => {
    it('9.1 List Pending Financial Approvals', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/approvals?status=pending&page=1&limit=20')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('9.2 Get Approval Request Detail by ID', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/approvals/${APPROVAL_ID}`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(APPROVAL_ID);
    });

    it('9.3 Decide Approval Request (Approve)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/approvals/${APPROVAL_ID}/decide`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          decision: 'approve',
          comment: 'Verified against patient discharge and settled IPD invoice. Approved for referral disbursement.',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('Module 10: Field Marketing Live Tracking & Duty Configuration', () => {
    it('10.1 View Field Executive Live Tracking Hospital Settings', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/settings/live_tracking')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.section).toBe('live_tracking');
    });

    it('10.2 Update Field Executive Live Duty Tracking Policy', async () => {
      const res = await request(app)
        .put('/api/v1/hospital/settings/live_tracking')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          only_during_duty: true,
          update_interval_minutes: 2,
          history_days: 90,
          consent_required: true,
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('10.3 Reset Live Tracking Policy to Factory Defaults', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/settings/live_tracking/reset')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('Module 11: Marketing Analytics, Footfall & Performance Reports', () => {
    it('11.1 Fetch Marketing Executive Performance Summary Report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/reports/marketing')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.category).toBe('marketing');
    });

    it('11.2 Export Marketing Performance Report to Excel', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/reports/marketing/export')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml');
    });

    it('11.3 Download Printable Marketing Summary PDF Report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/reports/marketing/print')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('pdf');
    });

    it('11.7 Schedule Automated Email Delivery of Marketing Reports', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/reports/schedules')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          category: 'marketing',
          frequency: 'weekly',
          recipients: ['marketing.head@sunrisehospital.in'],
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });

    it('11.8 List Scheduled Automated Marketing Report Jobs', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/reports/schedules')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('Module 12: Notifications & Marketing Operational Alerts', () => {
    it('12.1 List In-App Marketing Notifications', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/notifications?limit=20')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('12.2 Mark Marketing Alert as Read', async () => {
      const res = await request(app)
        .patch(`/api/v1/hospital/notifications/${NOTIF_ID}/read`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('12.3 Mark All In-App Marketing Notifications as Read', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/notifications/read-all')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });
});
