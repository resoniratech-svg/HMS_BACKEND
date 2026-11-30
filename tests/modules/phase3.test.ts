/* eslint-disable @typescript-eslint/no-explicit-any -- API response bodies are untyped JSON */
import request from 'supertest';
import app from '../../src/app';
import { prisma } from '../../src/db/prisma';
import { hashPassword } from '../../src/utils/crypto';

describe('Phase 3: Plans (Packages) & Hospitals Enhancements', () => {
  let accessToken: string;
  let testUserId: string;
  const createdPlanIds: string[] = [];
  const createdHospitalIds: string[] = [];

  beforeAll(async () => {
    const hash = await hashPassword('ValidPass@123');
    const user = await prisma.user.create({
      data: {
        name: 'Phase3 Tester',
        email: `phase3_${Date.now()}@test.com`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'super_admin',
        passwordHash: hash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    testUserId = user.id;

    const loginRes = await request(app)
      .post('/api/v1/superadmin/auth/login')
      .send({ emailOrMobile: user.email, password: 'ValidPass@123' });
    accessToken = loginRes.body.data.accessToken;
  });

  afterAll(async () => {
    for (const hid of createdHospitalIds) {
      await prisma.user.deleteMany({ where: { hospitalId: hid } });
      await prisma.auditLog.deleteMany({ where: { hospitalId: hid } });
      await prisma.hospital.deleteMany({ where: { id: hid } });
    }
    for (const pid of createdPlanIds) {
      await prisma.auditLog.deleteMany({ where: { entityId: pid } });
      await prisma.plan.deleteMany({ where: { id: pid } });
    }
    await prisma.auditLog.deleteMany({ where: { userId: testUserId } });
    await prisma.refreshToken.deleteMany({ where: { userId: testUserId } });
    await prisma.user.deleteMany({ where: { id: testUserId } });
    await prisma.$disconnect();
  });

  describe('1. Plan Schema & Package Validation Rules (V2)', () => {
    it('fails if role_user_caps uses an invalid role code', async () => {
      const res = await request(app)
        .post('/api/v1/superadmin/plans')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: 'Invalid Role Plan',
          code: 'INV_ROLE_P',
          priceMonthly: 1000,
          priceYearly: 10000,
          maxUsers: 10,
          maxBeds: 10,
          maxBranches: 1,
          storageGb: 5,
          modules: ['registration', 'opd', 'billing', 'reports'],
          roleUserCaps: { non_existent_role: 5 },
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      expect(JSON.stringify(res.body)).toContain('roleUserCaps');
    });

    it('fails if sum of roleUserCaps exceeds maxUsers when unlimitedUsers is false', async () => {
      const res = await request(app)
        .post('/api/v1/superadmin/plans')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: 'Caps Exceeding Max Users Plan',
          code: 'CAPS_EXCEED_P',
          priceMonthly: 1000,
          priceYearly: 10000,
          maxUsers: 10,
          maxBeds: 10,
          maxBranches: 1,
          storageGb: 5,
          modules: ['registration', 'opd', 'billing', 'reports'],
          roleUserCaps: { doctor: 8, receptionist: 5 }, // 13 > 10
          unlimitedUsers: false,
        });

      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body)).toContain('cannot exceed total max users');
    });

    it('allows sum of roleUserCaps exceeding maxUsers if unlimitedUsers is true', async () => {
      const res = await request(app)
        .post('/api/v1/superadmin/plans')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: 'Unlimited Caps Plan',
          code: 'UNL_CAPS_P',
          priceMonthly: 1000,
          priceYearly: 10000,
          maxUsers: 10,
          maxBeds: 10,
          maxBranches: 1,
          storageGb: 5,
          modules: ['registration', 'opd', 'billing', 'reports'],
          roleUserCaps: { doctor: 50, receptionist: 50 },
          unlimitedUsers: true,
        });

      expect(res.status).toBe(201);
      createdPlanIds.push(res.body.data.id);
      expect(res.body.data.unlimitedUsers).toBe(true);
      expect(res.body.data.roleUserCaps).toEqual({ doctor: 50, receptionist: 50 });
    });

    it('fails if live_tracking access feature is enabled without live_tracking module', async () => {
      const res = await request(app)
        .post('/api/v1/superadmin/plans')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: 'Missing Live Tracking Module Plan',
          code: 'NO_LIVE_MOD_P',
          priceMonthly: 1000,
          priceYearly: 10000,
          maxUsers: 10,
          maxBeds: 10,
          maxBranches: 1,
          storageGb: 5,
          modules: ['registration', 'opd', 'billing', 'reports', 'marketing'],
          accessFeatures: ['web_portal', 'live_tracking'],
        });

      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body)).toContain('live_tracking access feature requires the live_tracking module');
    });

    it('automatically ensures web_portal is in accessFeatures even if omitted', async () => {
      const res = await request(app)
        .post('/api/v1/superadmin/plans')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: 'Doctor App Plan',
          code: 'DOC_APP_P',
          priceMonthly: 2000,
          priceYearly: 20000,
          maxUsers: 10,
          maxBeds: 10,
          maxBranches: 1,
          storageGb: 5,
          modules: ['registration', 'opd', 'billing', 'reports'],
          accessFeatures: ['doctor_app'],
        });

      expect(res.status).toBe(201);
      createdPlanIds.push(res.body.data.id);
      expect(res.body.data.accessFeatures).toContain('web_portal');
      expect(res.body.data.accessFeatures).toContain('doctor_app');
    });
  });

  describe('2. Plans CRUD & Duplicate Package Operations (V2)', () => {
    let testPlanId: string;

    it('creates a complete V2 plan and returns roleCapsSummary and accessFeatures', async () => {
      const res = await request(app)
        .post('/api/v1/superadmin/plans')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: 'Super Clinic V2',
          code: 'SUPER_CLINIC_V2',
          priceMonthly: 4999,
          priceYearly: 49999,
          trialDays: 14,
          maxUsers: 25,
          maxBeds: 10,
          maxBranches: 2,
          storageGb: 20,
          smsCredits: 2000,
          modules: ['registration', 'opd', 'billing', 'reports', 'lab', 'pharmacy', 'inspections'],
          roleUserCaps: { doctor: 10, nurse: 5, receptionist: 4 },
          accessFeatures: ['web_portal', 'doctor_app', 'patient_app'],
          unlimitedUsers: false,
        });

      expect(res.status).toBe(201);
      testPlanId = res.body.data.id;
      createdPlanIds.push(testPlanId);

      expect(res.body.data.roleUserCaps).toEqual({ doctor: 10, nurse: 5, receptionist: 4 });
      expect(res.body.data.roleCapsSummary).toContain('doctor: 10');
      expect(res.body.data.roleCapsSummary).toContain('nurse: 5');
      expect(res.body.data.roleCapsSummary).toContain('receptionist: 4');
      expect(res.body.data.accessFeatures).toEqual(expect.arrayContaining(['web_portal', 'doctor_app', 'patient_app']));
      expect(res.body.data.unlimitedUsers).toBe(false);
    });

    it('GET /plans/:id returns all V2 package fields', async () => {
      const res = await request(app)
        .get(`/api/v1/superadmin/plans/${testPlanId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(testPlanId);
      expect(res.body.data.roleUserCaps).toEqual({ doctor: 10, nurse: 5, receptionist: 4 });
      expect(res.body.data.roleCapsSummary).toBeDefined();
      expect(res.body.data.accessFeatures).toEqual(expect.arrayContaining(['web_portal', 'doctor_app', 'patient_app']));
      expect(res.body.data.unlimitedUsers).toBe(false);
    });

    it('PATCH /plans/:id updates roleUserCaps and accessFeatures', async () => {
      const res = await request(app)
        .patch(`/api/v1/superadmin/plans/${testPlanId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          roleUserCaps: { doctor: 12, nurse: 6 },
          accessFeatures: ['web_portal', 'patient_app'],
        });

      expect(res.status).toBe(200);
      expect(res.body.data.roleUserCaps).toEqual({ doctor: 12, nurse: 6 });
      expect(res.body.data.roleCapsSummary).toContain('doctor: 12');
      expect(res.body.data.accessFeatures).toEqual(['web_portal', 'patient_app']);
    });

    it('POST /plans/:id/duplicate duplicates the plan while preserving V2 features and roleUserCaps', async () => {
      const res = await request(app)
        .post(`/api/v1/superadmin/plans/${testPlanId}/duplicate`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(201);
      createdPlanIds.push(res.body.data.id);

      expect(res.body.data.name).toContain('Copy of Super Clinic V2');
      expect(res.body.data.roleUserCaps).toEqual({ doctor: 12, nurse: 6 });
      expect(res.body.data.accessFeatures).toEqual(['web_portal', 'patient_app']);
      expect(res.body.data.unlimitedUsers).toBe(false);
    });
  });

  describe('3. Seeded Sample Plans Verification (Clinic, Hospital, Premium)', () => {
    it('verifies Clinic plan (BASIC) has correct V2 specifications', async () => {
      const plan = await prisma.plan.findUnique({ where: { code: 'BASIC' } });
      expect(plan).toBeDefined();
      expect(plan?.maxUsers).toBe(15);
      expect(plan?.unlimitedUsers).toBe(false);
      expect(plan?.roleUserCaps).toEqual({ doctor: 5, receptionist: 3 });
      expect((plan?.accessFeatures as string[])).toContain('web_portal');
    });

    it('verifies Hospital plan (STANDARD) has correct V2 specifications', async () => {
      const plan = await prisma.plan.findUnique({ where: { code: 'STANDARD' } });
      expect(plan).toBeDefined();
      expect(plan?.maxUsers).toBe(100);
      expect(plan?.unlimitedUsers).toBe(false);
      expect(plan?.roleUserCaps).toEqual({ doctor: 30, nurse: 40 });
      expect((plan?.accessFeatures as string[])).toEqual(expect.arrayContaining(['web_portal', 'doctor_app', 'patient_app']));
    });

    it('verifies Premium plan (PREMIUM) has correct V2 specifications', async () => {
      const plan = await prisma.plan.findUnique({ where: { code: 'PREMIUM' } });
      expect(plan).toBeDefined();
      expect(plan?.unlimitedUsers).toBe(true);
      expect(plan?.modules).toContain('inspections');
      expect(plan?.modules).toContain('live_tracking');
      expect((plan?.accessFeatures as string[])).toEqual(
        expect.arrayContaining(['web_portal', 'doctor_app', 'patient_app', 'live_tracking', 'api_access'])
      );
    });
  });

  describe('4. Hospital Type Defaults & Package Preview (V2)', () => {
    it('returns suggested plan with V2 fields and packagePreview object', async () => {
      const res = await request(app)
        .get('/api/v1/superadmin/hospitals/type-defaults?hospitalType=clinic')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.suggestedPlan).toBeDefined();
      expect(res.body.data.suggestedPlan).toHaveProperty('roleUserCaps');
      expect(res.body.data.suggestedPlan).toHaveProperty('accessFeatures');
      expect(res.body.data.suggestedPlan).toHaveProperty('unlimitedUsers');

      expect(res.body.data.packagePreview).toBeDefined();
      expect(res.body.data.packagePreview).toHaveProperty('modules');
      expect(res.body.data.packagePreview).toHaveProperty('maxUsers');
      expect(res.body.data.packagePreview).toHaveProperty('roleUserCaps');
      expect(res.body.data.packagePreview).toHaveProperty('accessFeatures');
    });
  });

  describe('5. Hospital Creation & Limits with Role Caps', () => {
    let standardPlan: any;
    let hospitalId: string;

    beforeAll(async () => {
      standardPlan = await prisma.plan.findUniqueOrThrow({ where: { code: 'STANDARD' } });
    });

    it('creates hospital and inherits role_user_caps and access_features in hospitals.limits', async () => {
      const sub = `hosp${Date.now().toString().slice(-6)}`;
      const res = await request(app)
        .post('/api/v1/superadmin/hospitals')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: 'Apex City Hospital',
          legalName: 'Apex Healthcare Pvt Ltd',
          hospitalType: 'multi_speciality',
          email: `${sub}@apexhospital.com`,
          phone: '9876543210',
          addressLine1: '456 Ring Road',
          city: 'Hyderabad',
          state: 'Telangana',
          pincode: '500034',
          subdomain: sub,
          planId: standardPlan.id,
          billingCycle: 'yearly',
          startAsTrial: true,
          adminName: 'Dr Apex Admin',
          adminEmail: `admin_${sub}@apexhospital.com`,
          adminMobile: '9876543211',
        });

      expect(res.status).toBe(201);
      hospitalId = res.body.data.id;
      createdHospitalIds.push(hospitalId);

      const dbHospital = await prisma.hospital.findUniqueOrThrow({ where: { id: hospitalId } });
      const limits = dbHospital.limits as Record<string, any>;

      expect(limits.role_user_caps).toEqual({ doctor: 30, nurse: 40 });
      expect(limits.access_features).toEqual(expect.arrayContaining(['web_portal', 'doctor_app', 'patient_app']));
      expect(limits.unlimited_users).toBe(false);
    });

    it('creates hospital with custom limits override for role caps and access features', async () => {
      const sub = `cust${Date.now().toString().slice(-6)}`;
      const res = await request(app)
        .post('/api/v1/superadmin/hospitals')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: 'Custom Cap Hospital',
          legalName: 'Custom Care Ltd',
          hospitalType: 'clinic',
          email: `${sub}@customcare.com`,
          phone: '9876543220',
          addressLine1: '12 Green Way',
          city: 'Bangalore',
          state: 'Karnataka',
          pincode: '560001',
          subdomain: sub,
          planId: standardPlan.id,
          billingCycle: 'monthly',
          startAsTrial: true,
          limits: {
            maxUsers: 50,
            roleUserCaps: { doctor: 15, nurse: 20 },
            accessFeatures: ['web_portal', 'api_access'],
          },
          adminName: 'Custom Admin',
          adminEmail: `admin_${sub}@customcare.com`,
          adminMobile: '9876543221',
        });

      expect(res.status).toBe(201);
      createdHospitalIds.push(res.body.data.id);

      const dbHospital = await prisma.hospital.findUniqueOrThrow({ where: { id: res.body.data.id } });
      const limits = dbHospital.limits as Record<string, any>;

      expect(limits.max_users).toBe(50);
      expect(limits.role_user_caps).toEqual({ doctor: 15, nurse: 20 });
      expect(limits.access_features).toEqual(['web_portal', 'api_access']);
    });

    it('PATCH /hospitals/:id/plan overrides roleUserCaps and accessFeatures', async () => {
      const res = await request(app)
        .patch(`/api/v1/superadmin/hospitals/${hospitalId}/plan`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          planId: standardPlan.id,
          billingCycle: 'yearly',
          overrides: {
            roleUserCaps: { doctor: 45, nurse: 55 },
            accessFeatures: ['web_portal', 'doctor_app', 'patient_app', 'api_access'],
          },
        });

      expect(res.status).toBe(200);
      const dbHospital = await prisma.hospital.findUniqueOrThrow({ where: { id: hospitalId } });
      const limits = dbHospital.limits as Record<string, any>;
      expect(limits.role_user_caps).toEqual({ doctor: 45, nurse: 55 });
      expect(limits.access_features).toEqual(['web_portal', 'doctor_app', 'patient_app', 'api_access']);
    });
  });

  describe('6. Roles Tab with Custom Roles & Out-of-Package Module Flags (V2)', () => {
    let hospitalId: string;

    beforeAll(async () => {
      const sub = `roles${Date.now().toString().slice(-6)}`;
      const basicPlan = await prisma.plan.findUniqueOrThrow({ where: { code: 'BASIC' } });
      const h = await prisma.hospital.create({
        data: {
          code: `H${Date.now().toString().slice(-6)}`,
          name: 'Roles Test Hospital',
          legalName: 'Roles Test Ltd',
          hospitalType: 'clinic',
          email: `${sub}@roles.com`,
          phone: '9876543300',
          addressLine1: 'Street 1',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          subdomain: sub,
          planId: basicPlan.id,
          billingCycle: 'monthly',
          status: 'active',
          enabledModules: ['registration', 'opd', 'billing', 'reports'], // basic clinic
          limits: { max_users: 15, role_user_caps: { doctor: 5 } },
          config: {
            custom_roles: ['chief_triage_officer', 'patient_advocate'],
            module_role_mappings: {
              patient_advocate: ['opd'],
              chief_triage_officer: ['opd', 'icu_nicu'], // icu_nicu is outside active modules
            },
          },
        },
      });
      hospitalId = h.id;
      createdHospitalIds.push(hospitalId);
    });

    it('GET /hospitals/:id/roles returns activeRoles, customRoles, and flags out-of-package module mappings', async () => {
      const res = await request(app)
        .get(`/api/v1/superadmin/hospitals/${hospitalId}/roles`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.activeRoles).toBeDefined();
      expect(res.body.data.customRoles).toEqual(['chief_triage_officer', 'patient_advocate']);

      const mappings = res.body.data.moduleRoleMappings;
      expect(mappings).toBeDefined();

      const advocate = mappings.find((m: any) => m.role === 'patient_advocate');
      expect(advocate).toBeDefined();
      expect(advocate.hasOutOfPackage).toBe(false);
      expect(advocate.outOfPackageModules).toEqual([]);

      const triage = mappings.find((m: any) => m.role === 'chief_triage_officer');
      expect(triage).toBeDefined();
      expect(triage.hasOutOfPackage).toBe(true);
      expect(triage.outOfPackageModules).toContain('icu_nicu');
    });
  });

  describe('7. Hospital Usage Tab with Role Cap Metering & Zero PHI (V2)', () => {
    let hospitalId: string;

    beforeAll(async () => {
      const sub = `usage${Date.now().toString().slice(-6)}`;
      const basicPlan = await prisma.plan.findUniqueOrThrow({ where: { code: 'BASIC' } });
      const h = await prisma.hospital.create({
        data: {
          code: `H${Date.now().toString().slice(-6)}`,
          name: 'Usage Test Hospital',
          legalName: 'Usage Test Ltd',
          hospitalType: 'clinic',
          email: `${sub}@usage.com`,
          phone: '9876543400',
          addressLine1: 'Street 2',
          city: 'Chennai',
          state: 'Tamil Nadu',
          pincode: '600001',
          subdomain: sub,
          planId: basicPlan.id,
          billingCycle: 'monthly',
          status: 'active',
          enabledModules: ['registration', 'opd', 'billing', 'reports'],
          limits: {
            max_users: 10,
            role_user_caps: { doctor: 5, hospital_admin: 1 },
            access_features: ['web_portal'],
            unlimited_users: false,
          },
        },
      });
      hospitalId = h.id;
      createdHospitalIds.push(hospitalId);

      // Create 1 hospital admin (which is 100% of hospital_admin cap = 1)
      const hash = await hashPassword('AdminPass@123');
      await prisma.user.create({
        data: {
          hospitalId: h.id,
          name: 'Usage Admin',
          email: `admin_${sub}@usage.com`,
          mobile: '9876543401',
          role: 'hospital_admin',
          passwordHash: hash,
          status: 'active',
          mustChangePassword: false,
        },
      });
    });

    it('GET /hospitals/:id/usage returns role caps utilization and flags nearLimit on caps', async () => {
      const res = await request(app)
        .get(`/api/v1/superadmin/hospitals/${hospitalId}/usage`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.limits.roleUserCaps).toEqual({ doctor: 5, hospital_admin: 1 });
      expect(res.body.data.utilisation).toHaveProperty('roleCaps');

      const adminCapUtil = res.body.data.utilisation.roleCaps.hospital_admin;
      expect(adminCapUtil).toBeDefined();
      expect(adminCapUtil.used).toBe(1);
      expect(adminCapUtil.limit).toBe(1);
      expect(adminCapUtil.percent).toBe(100);
      expect(adminCapUtil.nearLimit).toBe(true);

      expect(res.body.data.nearLimit).toContain('role_cap:hospital_admin');
    });
  });

  describe('8. Hospital Onboarding Checklist (V2 4 new items)', () => {
    let hospitalId: string;

    beforeAll(async () => {
      const sub = `onb${Date.now().toString().slice(-6)}`;
      const premiumPlan = await prisma.plan.findUniqueOrThrow({ where: { code: 'PREMIUM' } });
      const h = await prisma.hospital.create({
        data: {
          code: `H${Date.now().toString().slice(-6)}`,
          name: 'Onboarding Test Hospital',
          legalName: 'Onboarding Ltd',
          hospitalType: 'multi_speciality',
          email: `${sub}@onb.com`,
          phone: '9876543500',
          addressLine1: 'Street 3',
          city: 'Kolkata',
          state: 'West Bengal',
          pincode: '700001',
          subdomain: sub,
          planId: premiumPlan.id,
          billingCycle: 'yearly',
          status: 'active',
          enabledModules: ['registration', 'opd', 'billing', 'reports', 'pharmacy', 'inspections'],
          limits: { max_users: 100 },
        },
      });
      hospitalId = h.id;
      createdHospitalIds.push(hospitalId);
    });

    it('GET /hospitals/:id/onboarding includes all 4 V2 onboarding items in checklist', async () => {
      const res = await request(app)
        .get(`/api/v1/superadmin/hospitals/${hospitalId}/onboarding`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      const items = res.body.data.items;
      const keys = items.map((i: any) => i.key);

      expect(keys).toContain('module_access_reviewed');
      expect(keys).toContain('counter_cash_ledger_setup');
      expect(keys).toContain('pharmacy_opening_stock');
      expect(keys).toContain('inspection_licences_entered');

      // Also present in the simplified checklist response
      const checklistKeys = res.body.data.checklist.map((c: any) => c.key);
      expect(checklistKeys).toContain('module_access_reviewed');
      expect(checklistKeys).toContain('counter_cash_ledger_setup');
      expect(checklistKeys).toContain('pharmacy_opening_stock');
      expect(checklistKeys).toContain('inspection_licences_entered');
    });
  });
});
