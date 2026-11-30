import request from 'supertest';
import path from 'path';
import fs from 'fs/promises';
import app from '../../src/app';
import { prisma } from '../../src/db/prisma';
import { env } from '../../src/config/env';
import { hashPassword } from '../../src/utils/crypto';

describe('Phase 6A: Package Entitlements Engine (GET /entitlements & POST /entitlements/check)', () => {
  let accessToken: string;
  let testUserId: string;
  let testHospitalId: string;
  let testPlanId: string;
  let smallPlanId: string;
  let staffImportId: string;

  beforeAll(async () => {
    const hash = await hashPassword('ValidPass@123');
    const user = await prisma.user.create({
      data: {
        name: 'Phase 6A Tester',
        email: `phase6a_${Date.now()}@test.com`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'super_admin',
        passwordHash: hash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    testUserId = user.id;

    // Plan with 3 max users, doctor cap: 1, access features: web_portal, doctor_app
    const plan = await prisma.plan.create({
      data: {
        code: `P6A_${Date.now()}`,
        name: 'Phase 6A Test Plan',
        priceMonthly: 5000,
        priceYearly: 50000,
        maxUsers: 3,
        maxBeds: 10,
        maxBranches: 1,
        storageGb: 10,
        modules: ['registration', 'opd', 'billing', 'reports', 'pharmacy', 'nursing'],
        roleUserCaps: { doctor: 1, nurse: 2 },
        accessFeatures: ['web_portal', 'doctor_app'],
        unlimitedUsers: false,
        status: 'active',
      },
    });
    testPlanId = plan.id;

    // Small Plan with 1 max user for downgrade testing
    const smallPlan = await prisma.plan.create({
      data: {
        code: `P6A_SM_${Date.now()}`,
        name: 'Phase 6A Small Plan',
        priceMonthly: 1000,
        priceYearly: 10000,
        maxUsers: 1,
        maxBeds: 0,
        maxBranches: 1,
        storageGb: 5,
        modules: ['registration', 'opd', 'billing', 'reports'],
        roleUserCaps: {},
        accessFeatures: ['web_portal'],
        unlimitedUsers: false,
        status: 'active',
      },
    });
    smallPlanId = smallPlan.id;

    // Hospital on testPlanId
    const hospital = await prisma.hospital.create({
      data: {
        code: `H6A_${Math.floor(1000 + Math.random() * 9000)}`,
        name: 'Phase 6A Test Hospital',
        legalName: 'Phase 6A Test Hospital Pvt Ltd',
        hospitalType: 'clinic',
        email: `hosp6a_${Date.now()}@test.com`,
        phone: '9876543210',
        addressLine1: 'Test Address 1',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500001',
        subdomain: `hosp6a-${Date.now()}`,
        planId: testPlanId,
        billingCycle: 'monthly',
        status: 'active',
        enabledModules: ['registration', 'opd', 'billing', 'reports', 'pharmacy', 'nursing'],
        limits: {
          max_users: 3,
          max_beds: 10,
          max_branches: 1,
          storage_gb: 10,
          sms_credits: 100,
          role_user_caps: { doctor: 1, nurse: 2 },
          access_features: ['web_portal', 'doctor_app'],
          unlimited_users: false,
        },
        config: { defaultTariff: 'cash' },
      },
    });
    testHospitalId = hospital.id;

    // Create 1 active hospital admin user (totalUsers becomes 1)
    await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Admin One',
        email: `admin1_${Date.now()}@test.com`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'hospital_admin',
        passwordHash: hash,
        status: 'active',
        mustChangePassword: false,
      },
    });

    const loginRes = await request(app)
      .post('/api/v1/superadmin/auth/login')
      .send({ emailOrMobile: user.email, password: 'ValidPass@123' });
    accessToken = loginRes.body.data.accessToken;
  });

  afterAll(async () => {
    if (staffImportId) {
      const importDir = path.resolve(process.cwd(), env.UPLOAD_DIR, 'imports');
      await fs.rm(path.join(importDir, `${staffImportId}.valid.json`), { force: true });
    }
    await prisma.dataImport.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.auditLog.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.auditLog.deleteMany({ where: { userId: testUserId } });
    await prisma.user.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.hospital.deleteMany({ where: { id: testHospitalId } });
    if (testPlanId) await prisma.plan.delete({ where: { id: testPlanId } }).catch(() => {});
    if (smallPlanId) await prisma.plan.delete({ where: { id: smallPlanId } }).catch(() => {});
    await prisma.refreshToken.deleteMany({ where: { userId: testUserId } });
    await prisma.user.delete({ where: { id: testUserId } });
    await prisma.$disconnect();
  });

  describe('1. GET /api/v1/superadmin/hospitals/:id/entitlements', () => {
    it('returns full package entitlements, limits and live usage metrics', async () => {
      const res = await request(app)
        .get(`/api/v1/superadmin/hospitals/${testHospitalId}/entitlements`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const ent = res.body.data;
      expect(ent.hospitalId).toBe(testHospitalId);
      expect(Array.isArray(ent.enabledModules)).toBe(true);
      expect(ent.enabledModules).toContain('pharmacy');
      expect(ent.enabledModules).toContain('nursing');

      expect(ent.limits).toBeDefined();
      expect(ent.limits.maxUsers).toBe(3);
      expect(ent.roleUserCaps).toEqual({ doctor: 1, nurse: 2 });
      expect(ent.accessFeatures).toEqual(['web_portal', 'doctor_app']);
      expect(ent.unlimitedUsers).toBe(false);

      expect(ent.currentUsage).toBeDefined();
      expect(ent.currentUsage.totalUsers).toBe(1); // 1 admin
      expect(ent.currentUsage.maxUsers).toBe(3);
      expect(ent.currentUsage.usersByRole.hospital_admin).toBe(1);
    });
  });

  describe('2. POST /api/v1/superadmin/hospitals/:id/entitlements/check', () => {
    it('action: assign_module - allows package modules and refuses out-of-package modules', async () => {
      // Allowed module (in package)
      const allowedRes = await request(app)
        .post(`/api/v1/superadmin/hospitals/${testHospitalId}/entitlements/check`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ action: 'assign_module', module: 'pharmacy' });

      expect(allowedRes.status).toBe(200);
      expect(allowedRes.body.data.allowed).toBe(true);
      expect(allowedRes.body.data.module).toBe('pharmacy');

      // Refused module (out of package)
      const refusedRes = await request(app)
        .post(`/api/v1/superadmin/hospitals/${testHospitalId}/entitlements/check`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ action: 'assign_module', module: 'inspections' });

      expect(refusedRes.status).toBe(200);
      expect(refusedRes.body.data.allowed).toBe(false);
      expect(refusedRes.body.data.reason).toBe('MODULE_NOT_IN_PACKAGE');

      // Verify audit trail logged refusal
      const auditLog = await prisma.auditLog.findFirst({
        where: { hospitalId: testHospitalId, action: 'ENTITLEMENT_REFUSED' },
        orderBy: { createdAt: 'desc' },
      });
      expect(auditLog).toBeDefined();
      expect((auditLog?.newValues as { reason?: string } | null)?.reason).toBe('MODULE_NOT_IN_PACKAGE');
    });

    it('action: enable_feature - allows package features and refuses out-of-package features', async () => {
      // Allowed feature (doctor_app)
      const allowedRes = await request(app)
        .post(`/api/v1/superadmin/hospitals/${testHospitalId}/entitlements/check`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ action: 'enable_feature', feature: 'doctor_app' });

      expect(allowedRes.status).toBe(200);
      expect(allowedRes.body.data.allowed).toBe(true);

      // Refused feature (live_tracking)
      const refusedRes = await request(app)
        .post(`/api/v1/superadmin/hospitals/${testHospitalId}/entitlements/check`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ action: 'enable_feature', feature: 'live_tracking' });

      expect(refusedRes.status).toBe(200);
      expect(refusedRes.body.data.allowed).toBe(false);
      expect(refusedRes.body.data.reason).toBe('FEATURE_NOT_IN_PACKAGE');
    });

    it('action: create_user - enforces roleUserCaps and maxUsers limit', async () => {
      // Check create doctor when 0 exist (cap is 1): allowed
      const doctor1 = await request(app)
        .post(`/api/v1/superadmin/hospitals/${testHospitalId}/entitlements/check`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ action: 'create_user', role: 'doctor' });

      expect(doctor1.status).toBe(200);
      expect(doctor1.body.data.allowed).toBe(true);

      // Simulate 1 doctor in the hospital via completed staff dataImport
      const staffImport = await prisma.dataImport.create({
        data: {
          importNo: `IMP-${Date.now()}`,
          hospitalId: testHospitalId,
          importType: 'staff',
          fileName: 'staff.xlsx',
          fileUrl: 'imports/staff.xlsx',
          totalRows: 1,
          validRows: 1,
          failedRows: 0,
          status: 'completed',
          createdBy: testUserId,
        },
      });
      staffImportId = staffImport.id;

      const importDir = path.resolve(process.cwd(), env.UPLOAD_DIR, 'imports');
      await fs.mkdir(importDir, { recursive: true });
      await fs.writeFile(path.join(importDir, `${staffImport.id}.valid.json`), JSON.stringify([
        { name: 'Dr. Arjun', mobile: '9123456781', role_code: 'doctor' },
      ]));

      // Now 1 doctor exists; checking create second doctor (cap is 1): refused with ROLE_CAP_EXCEEDED
      const doctor2 = await request(app)
        .post(`/api/v1/superadmin/hospitals/${testHospitalId}/entitlements/check`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ action: 'create_user', role: 'doctor' });

      expect(doctor2.status).toBe(200);
      expect(doctor2.body.data.allowed).toBe(false);
      expect(doctor2.body.data.reason).toBe('ROLE_CAP_EXCEEDED');

      // Check create nurse (cap is 2, current nurse: 0, total users: 2 [1 admin, 1 doctor]): allowed
      const nurse1 = await request(app)
        .post(`/api/v1/superadmin/hospitals/${testHospitalId}/entitlements/check`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ action: 'create_user', role: 'nurse' });

      expect(nurse1.status).toBe(200);
      expect(nurse1.body.data.allowed).toBe(true);

      // Add a nurse and a receptionist to the valid imported rows (total users becomes 3: 1 admin + 1 doctor + 1 nurse)
      await fs.writeFile(path.join(importDir, `${staffImport.id}.valid.json`), JSON.stringify([
        { name: 'Dr. Arjun', mobile: '9123456781', role_code: 'doctor' },
        { name: 'Nurse Priya', mobile: '9123456782', role_code: 'nurse' },
      ]));

      // Total users is now 3 (1 admin + 2 staff; maxUsers is 3). Attempt to create another user: refused with TOTAL_USER_LIMIT_EXCEEDED
      const user4 = await request(app)
        .post(`/api/v1/superadmin/hospitals/${testHospitalId}/entitlements/check`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ action: 'create_user', role: 'receptionist' });

      expect(user4.status).toBe(200);
      expect(user4.body.data.allowed).toBe(false);
      expect(user4.body.data.reason).toBe('TOTAL_USER_LIMIT_EXCEEDED');
    });

    it('downgrade semantics: existing users stay intact; new creation is blocked beyond new limits', async () => {
      // Currently hospital has 3 users (1 admin + 2 staff)
      // Downgrade hospital to smallPlanId (maxUsers: 1)
      const changePlanRes = await request(app)
        .patch(`/api/v1/superadmin/hospitals/${testHospitalId}/plan`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          planId: smallPlanId,
          billingCycle: 'monthly',
        });

      expect(changePlanRes.status).toBe(200);

      // Live usage shows all 3 users are still intact
      const entRes = await request(app)
        .get(`/api/v1/superadmin/hospitals/${testHospitalId}/entitlements`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(entRes.body.data.currentUsage.totalUsers).toBe(3);
      expect(entRes.body.data.limits.maxUsers).toBe(1);

      // Attempting to create another user is strictly blocked because 3 >= 1
      const checkRes = await request(app)
        .post(`/api/v1/superadmin/hospitals/${testHospitalId}/entitlements/check`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ action: 'create_user' });

      expect(checkRes.status).toBe(200);
      expect(checkRes.body.data.allowed).toBe(false);
      expect(checkRes.body.data.reason).toBe('TOTAL_USER_LIMIT_EXCEEDED');
      expect(checkRes.body.data.currentUsage).toBe(3);
      expect(checkRes.body.data.limit).toBe(1);
    });
  });
});
