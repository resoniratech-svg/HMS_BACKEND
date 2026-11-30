/* eslint-disable @typescript-eslint/no-explicit-any -- API response bodies are untyped JSON */
import request from 'supertest';
import app from '../../src/app';
import { prisma } from '../../src/db/prisma';
import {
  MODULE_CATALOGUE,
  ALL_MODULE_KEYS,
  CORE_MODULE_KEYS,
  ALWAYS_AVAILABLE_ROLES,
  ACCESS_FEATURES,
} from '../../src/config/constants';
import {
  validateModuleDependencies,
  resolveUnlockedRoles,
  autoRepairModuleDependencies,
} from '../../src/utils/moduleDependencies';
import { hashPassword } from '../../src/utils/crypto';

describe('Phase 1: 13-Role Model Upgrade & V2 Packages — Migrations, Catalogue & Dependencies', () => {
  let accessToken: string;
  let testUserId: string;

  beforeAll(async () => {
    const hash = await hashPassword('ValidPass@123');
    const user = await prisma.user.create({
      data: {
        name: 'Phase1 Tester',
        email: `phase1_${Date.now()}@test.com`,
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
    await prisma.auditLog.deleteMany({ where: { userId: testUserId } });
    await prisma.refreshToken.deleteMany({ where: { userId: testUserId } });
    await prisma.user.delete({ where: { id: testUserId } });
    await prisma.$disconnect();
  });

  describe('1. Module Catalogue Structure & Rules (V2)', () => {
    it('contains exactly 25 modules in V2', () => {
      expect(MODULE_CATALOGUE.length).toBe(25);
      expect(ALL_MODULE_KEYS.length).toBe(25);
    });

    it('every catalogue entry has key, name, description, isCore, dependsOn, rolesUnlocked', () => {
      for (const entry of MODULE_CATALOGUE) {
        expect(entry.key).toBeDefined();
        expect(typeof entry.key).toBe('string');
        expect(entry.name).toBeDefined();
        expect(typeof entry.name).toBe('string');
        expect(entry.description).toBeDefined();
        expect(typeof entry.isCore).toBe('boolean');
        expect(Array.isArray(entry.dependsOn)).toBe(true);
        expect(Array.isArray(entry.rolesUnlocked)).toBe(true);
      }
    });

    it('core modules (registration, opd, billing, reports) have isCore = true', () => {
      const coreKeys = MODULE_CATALOGUE.filter((m) => m.isCore).map((m) => m.key);
      expect(coreKeys.sort()).toEqual([...CORE_MODULE_KEYS].sort());
    });

    it('all V2 module keys are present (inspections, live_tracking)', () => {
      expect(ALL_MODULE_KEYS).toContain('inspections');
      expect(ALL_MODULE_KEYS).toContain('live_tracking');

      const liveTracking = MODULE_CATALOGUE.find((m) => m.key === 'live_tracking');
      expect(liveTracking).toBeDefined();
      expect(liveTracking?.dependsOn).toContain('marketing');

      const billing = MODULE_CATALOGUE.find((m) => m.key === 'billing');
      expect(billing?.description).toContain('receptionist billing');

      const pharmacy = MODULE_CATALOGUE.find((m) => m.key === 'pharmacy');
      expect(pharmacy?.description).toContain('OTC sales');
    });

    it('ACCESS_FEATURES list defines the 5 supported access interfaces', () => {
      expect(ACCESS_FEATURES).toEqual([
        'web_portal',
        'doctor_app',
        'patient_app',
        'live_tracking',
        'api_access',
      ]);
    });
  });

  describe('2. Module Dependency Engine (V2)', () => {
    it('fails if core modules are missing', () => {
      const result = validateModuleDependencies(['registration', 'opd', 'billing']);
      expect(result.valid).toBe(false);
      expect(result.missingCore).toContain('reports');
    });

    it('enforces IPD dependencies (requires nursing, billing, housekeeping)', () => {
      const result = validateModuleDependencies(['registration', 'opd', 'billing', 'reports', 'ipd']);
      expect(result.valid).toBe(false);
      const ipdErr = result.errors.find((e) => e.module === 'ipd');
      expect(ipdErr).toBeDefined();
      expect(ipdErr?.missing).toContain('nursing');
      expect(ipdErr?.missing).toContain('housekeeping');
    });

    it('enforces live_tracking dependency on marketing', () => {
      const result = validateModuleDependencies([
        'registration',
        'opd',
        'billing',
        'reports',
        'live_tracking',
      ]);
      expect(result.valid).toBe(false);
      const trackErr = result.errors.find((e) => e.module === 'live_tracking');
      expect(trackErr).toBeDefined();
      expect(trackErr?.missing).toContain('marketing');
    });

    it('validates a complete, valid set of modules including V2 modules', () => {
      const validModules = [
        'registration',
        'opd',
        'billing',
        'reports',
        'ipd',
        'nursing',
        'housekeeping',
        'marketing',
        'live_tracking',
        'inspections',
      ];
      const result = validateModuleDependencies(validModules);
      expect(result.valid).toBe(true);
      expect(result.errors.length).toBe(0);
    });

    it('autoRepairModuleDependencies correctly resolves missing dependencies including live_tracking -> marketing', () => {
      const repaired = autoRepairModuleDependencies(['registration', 'live_tracking']);
      expect(repaired).toContain('marketing');
      expect(repaired).toContain('billing');
      expect(repaired).toContain('opd');
      expect(repaired).toContain('reports');
    });
  });

  describe('3. Role Unlocking Resolution', () => {
    it('always includes the 4 universal hospital roles', () => {
      const roles = resolveUnlockedRoles(['registration', 'opd', 'billing', 'reports']);
      for (const r of ALWAYS_AVAILABLE_ROLES) {
        expect(roles).toContain(r);
      }
      expect(roles).not.toContain('nurse');
      expect(roles).not.toContain('it');
    });

    it('unlocks nurse when nursing module is enabled', () => {
      const roles = resolveUnlockedRoles(['registration', 'opd', 'billing', 'reports', 'nursing']);
      expect(roles).toContain('nurse');
    });

    it('unlocks lab_technician, radiology, pharmacist, it, mod when respective modules are enabled', () => {
      const roles = resolveUnlockedRoles([
        'registration',
        'opd',
        'billing',
        'reports',
        'lab',
        'radiology',
        'pharmacy',
        'it_management',
        'mod_operations',
        'marketing',
        'hr_payroll',
      ]);
      expect(roles).toContain('lab_technician');
      expect(roles).toContain('radiology');
      expect(roles).toContain('pharmacist');
      expect(roles).toContain('it');
      expect(roles).toContain('manager_on_duty');
      expect(roles).toContain('marketing');
      expect(roles).toContain('hr');
    });
  });

  describe('4. Database Schema & Migration Verification (V2)', () => {
    it('plans table has role_user_caps, access_features, and unlimited_users', async () => {
      const plan = await prisma.plan.create({
        data: {
          name: `Schema Check Plan ${Date.now()}`,
          code: `SCH_${Date.now()}`.slice(0, 15),
          priceMonthly: 100,
          priceYearly: 1000,
          maxUsers: 10,
          maxBeds: 5,
          maxBranches: 1,
          storageGb: 2,
          modules: ['registration', 'opd', 'billing', 'reports'],
          roleUserCaps: { doctor: 5, nurse: 3 },
          accessFeatures: ['web_portal', 'doctor_app'],
          unlimitedUsers: false,
        },
      });

      expect(plan.roleUserCaps).toEqual({ doctor: 5, nurse: 3 });
      expect(plan.accessFeatures).toEqual(['web_portal', 'doctor_app']);
      expect(plan.unlimitedUsers).toBe(false);

      await prisma.plan.delete({ where: { id: plan.id } });
    });

    it('allows V2 master_types in master_items (inspection_checklist, expenditure_category, drug_schedule)', async () => {
      const checklist = await prisma.masterItem.create({
        data: {
          masterType: 'inspection_checklist',
          code: `TEST_CHK_${Date.now()}`,
          name: 'NABH Core Checklist',
          data: { authority: 'nabh', pass_score: 80, items: [] },
        },
      });
      expect(checklist.id).toBeDefined();
      expect(checklist.masterType).toBe('inspection_checklist');
      await prisma.masterItem.delete({ where: { id: checklist.id } });

      const expCat = await prisma.masterItem.create({
        data: {
          masterType: 'expenditure_category',
          code: `TEST_EXP_${Date.now()}`,
          name: 'Stationery',
          data: { approval_needed_above: 500 },
        },
      });
      expect(expCat.id).toBeDefined();
      expect(expCat.masterType).toBe('expenditure_category');
      await prisma.masterItem.delete({ where: { id: expCat.id } });

      const schedule = await prisma.masterItem.create({
        data: {
          masterType: 'drug_schedule',
          code: `SCH_H1_${Date.now()}`.slice(0, 15),
          name: 'Schedule H1',
          data: { prescription_required: true, register_required: true },
        },
      });
      expect(schedule.id).toBeDefined();
      expect(schedule.masterType).toBe('drug_schedule');
      await prisma.masterItem.delete({ where: { id: schedule.id } });
    });

    it('allows V2 ticket categories in support_tickets', async () => {
      const hospital = await prisma.hospital.findFirst();
      if (hospital) {
        const ticket = await prisma.supportTicket.create({
          data: {
            ticketNo: `TKT_V2_${Date.now()}`,
            hospitalId: hospital.id,
            subject: 'Cash ledger issue',
            description: 'Cannot balance register',
            category: 'billing_cash_ledger',
            priority: 'medium',
            slaDueAt: new Date(Date.now() + 86400000),
          },
        });
        expect(ticket.id).toBeDefined();
        expect(ticket.category).toBe('billing_cash_ledger');
        await prisma.supportTicket.delete({ where: { id: ticket.id } });
      }
    });

    it('allows inspections_history in data_imports', async () => {
      const hospital = await prisma.hospital.findFirst();
      if (hospital) {
        const imp = await prisma.dataImport.create({
          data: {
            importNo: `IMP_V2_${Date.now()}`.slice(0, 20),
            hospitalId: hospital.id,
            importType: 'inspections_history',
            fileName: 'inspections.xlsx',
            fileUrl: 'uploads/inspections.xlsx',
            createdBy: testUserId,
          },
        });
        expect(imp.id).toBeDefined();
        expect(imp.importType).toBe('inspections_history');
        await prisma.dataImport.delete({ where: { id: imp.id } });
      }
    });
  });

  describe('5. GET /api/v1/superadmin/modules', () => {
    it('returns full 25-module catalogue with dependencies and unlocked roles', async () => {
      const res = await request(app)
        .get('/api/v1/superadmin/modules')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBe(25);

      const inspections = res.body.data.find((m: any) => m.key === 'inspections');
      expect(inspections).toBeDefined();

      const liveTracking = res.body.data.find((m: any) => m.key === 'live_tracking');
      expect(liveTracking).toBeDefined();
      expect(liveTracking.dependsOn).toContain('marketing');
    });
  });

  describe('6. Plans & Modules API with Dependencies & V2 Packages', () => {
    let createdPlanId: string;

    it('automatically ensures core modules (registration, opd, billing, reports) cannot be disabled', async () => {
      const res = await request(app)
        .post('/api/v1/superadmin/plans')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: `Core Plan ${Date.now()}`,
          code: `COREP_${Date.now()}`.slice(0, 15),
          priceMonthly: 1000,
          priceYearly: 10000,
          maxUsers: 10,
          maxBeds: 20,
          maxBranches: 1,
          storageGb: 5,
          modules: ['registration', 'billing'], // omitted opd & reports
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.modules).toContain('registration');
      expect(res.body.data.modules).toContain('opd');
      expect(res.body.data.modules).toContain('billing');
      expect(res.body.data.modules).toContain('reports');
      await prisma.plan.delete({ where: { id: res.body.data.id } });
    });

    it('rejects plan creation if IPD is included without nursing or housekeeping', async () => {
      const res = await request(app)
        .post('/api/v1/superadmin/plans')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: `Invalid IPD Plan ${Date.now()}`,
          code: `IPDBAD_${Date.now()}`.slice(0, 15),
          priceMonthly: 5000,
          priceYearly: 50000,
          maxUsers: 20,
          maxBeds: 50,
          maxBranches: 1,
          storageGb: 10,
          modules: ['registration', 'opd', 'billing', 'reports', 'ipd'], // missing nursing & housekeeping
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.details?.modules?.[0]).toContain('requires: nursing, housekeeping');
    });

    it('creates a valid plan with V2 modules and returns rolesIncluded and modulesCount', async () => {
      const res = await request(app)
        .post('/api/v1/superadmin/plans')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: `Phase1 Valid Plan ${Date.now()}`,
          code: `P1VAL_${Date.now()}`.slice(0, 15),
          priceMonthly: 5000,
          priceYearly: 50000,
          maxUsers: 20,
          maxBeds: 50,
          maxBranches: 1,
          storageGb: 10,
          modules: [
            'registration',
            'opd',
            'billing',
            'reports',
            'ipd',
            'nursing',
            'housekeeping',
            'inspections',
            'marketing',
            'live_tracking',
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.modulesCount).toBe(10);
      expect(res.body.data.rolesIncluded).toContain('nurse');
      expect(res.body.data.rolesIncluded).toContain('doctor');
      expect(res.body.data.rolesIncluded).toContain('marketing');
      createdPlanId = res.body.data.id;
    });

    it('GET /plans list includes modulesCount and rolesIncluded', async () => {
      const res = await request(app)
        .get('/api/v1/superadmin/plans')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const plansList = res.body.data.data ?? res.body.data;
      const plan = plansList.find((p: any) => p.id === createdPlanId);
      expect(plan).toBeDefined();
      expect(plan.modulesCount).toBe(10);
      expect(Array.isArray(plan.rolesIncluded)).toBe(true);
      expect(plan.rolesIncluded).toContain('nurse');
    });

    afterAll(async () => {
      if (createdPlanId) {
        await prisma.plan.delete({ where: { id: createdPlanId } });
      }
    });
  });
});
