/* eslint-disable @typescript-eslint/no-explicit-any -- API response bodies are untyped JSON */
import { seedRoleTemplates } from '../../src/scripts/seedRoleTemplates';
import request from 'supertest';
import app from '../../src/app';
import { prisma } from '../../src/db/prisma';
import {
  ALL_ROLE_TEMPLATES,
  buildRoleTree,
  getRoleTemplateByCode,
} from '../../src/config/roleTemplates';
import { hashPassword } from '../../src/utils/crypto';
import {
  hasClinicalWritingPermissions,
  validateClinicalWritingAccess,
} from '../../src/utils/clinicalWriting';

describe('Phase 2: Role Templates & Permission Boundary Segregation (V2)', () => {
  let accessToken: string;
  let testUserId: string;

  beforeAll(async () => {
    // Role templates migration / seed (re-runnable)
    await seedRoleTemplates();
    const hash = await hashPassword('ValidPass@123');
    const user = await prisma.user.create({
      data: {
        name: 'Phase2 Tester',
        email: `phase2_${Date.now()}@test.com`,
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

  describe('1. Role Templates Configuration & Tree Structure', () => {
    it('defines exactly 57 total role templates across the 12 hospital roles and sub-roles', () => {
      expect(ALL_ROLE_TEMPLATES.length).toBe(57);
    });

    it('buildRoleTree returns exactly 12 root hospital roles', () => {
      const tree = buildRoleTree();
      expect(tree.length).toBe(12);

      const rootRoleCodes = tree.map((r) => r.roleCode);
      const expectedRootRoles = [
        'hospital_admin',
        'receptionist',
        'doctor',
        'nurse',
        'lab_technician',
        'radiology',
        'pharmacist',
        'accounts',
        'hr',
        'it',
        'manager_on_duty',
        'marketing',
      ];
      expect(rootRoleCodes).toEqual(expectedRootRoles);
    });

    it('every sub-role references a valid root parent role', () => {
      const tree = buildRoleTree();
      const rootCodes = new Set(tree.map((r) => r.roleCode));

      for (const t of ALL_ROLE_TEMPLATES) {
        if (t.parentRoleCode) {
          expect(rootCodes.has(t.parentRoleCode)).toBe(true);
        }
      }
    });

    it('contains all required sub-roles for nurse, doctor, it, and manager_on_duty', () => {
      const doctor = ALL_ROLE_TEMPLATES.find((t) => t.roleCode === 'doctor')!;
      expect(doctor).toBeDefined();

      const nurse = ALL_ROLE_TEMPLATES.find((t) => t.roleCode === 'nurse')!;
      expect(nurse).toBeDefined();

      const chargeNurse = ALL_ROLE_TEMPLATES.find((t) => t.roleCode === 'charge_nurse')!;
      expect(chargeNurse).toBeDefined();
      expect(chargeNurse.parentRoleCode).toBe('nurse');

      const triageNurse = ALL_ROLE_TEMPLATES.find((t) => t.roleCode === 'triage_nurse')!;
      expect(triageNurse).toBeDefined();
      expect(triageNurse.parentRoleCode).toBe('nurse');

      const itRole = ALL_ROLE_TEMPLATES.find((t) => t.roleCode === 'it')!;
      expect(itRole).toBeDefined();

      const itAdmin = ALL_ROLE_TEMPLATES.find((t) => t.roleCode === 'it_admin')!;
      expect(itAdmin).toBeDefined();
      expect(itAdmin.parentRoleCode).toBe('it');

      const mod = ALL_ROLE_TEMPLATES.find((t) => t.roleCode === 'manager_on_duty')!;
      expect(mod).toBeDefined();

      const shiftMod = ALL_ROLE_TEMPLATES.find((t) => t.roleCode === 'shift_mod')!;
      expect(shiftMod).toBeDefined();
      expect(shiftMod.parentRoleCode).toBe('manager_on_duty');
    });

    it('retrieves role templates by roleCode or uppercase code', () => {
      const byRoleCode = getRoleTemplateByCode('doctor');
      const byCode = getRoleTemplateByCode('ROLE_DOCTOR');
      expect(byRoleCode).toBeDefined();
      expect(byCode).toBeDefined();
      expect(byRoleCode?.code).toBe(byCode?.code);
    });
  });

  describe('2. Boundary Segregation: Doctor vs Nurse vs Admin vs IT vs MOD (V2)', () => {
    it('Doctor role has only view permissions on nursing and icu_nicu (no ward chart writing)', () => {
      const doctor = getRoleTemplateByCode('doctor')!;
      expect(doctor.permissions.nursing).toEqual(['view']);
      expect(doctor.permissions.icu_nicu).toEqual(['view']);
      expect(doctor.permissions.nursing).not.toContain('create');
      expect(doctor.permissions.nursing).not.toContain('edit');
      expect(doctor.permissions.nursing).not.toContain('approve');
    });

    it('Nurse role owns the ward chart and medication administration (view, create, edit, approve, print)', () => {
      const nurse = getRoleTemplateByCode('nurse')!;
      expect(nurse.permissions.nursing).toEqual(['view', 'create', 'edit', 'approve', 'print']);
      expect(nurse.shiftBased).toBe(true);
      expect(nurse.handoverRequired).toBe(true);
    });

    it('Charge Nurse has ward board management and handover oversight', () => {
      const chargeNurse = getRoleTemplateByCode('charge_nurse')!;
      expect(chargeNurse.permissions.nursing).toContain('approve');
      expect(chargeNurse.permissions.housekeeping).toBeDefined();
      expect(chargeNurse.shiftBased).toBe(true);
      expect(chargeNurse.handoverRequired).toBe(true);
    });

    it('Hospital Admin has setup, pricing, housekeeping, MRD, and V2 inspections, but NO IT or MOD permissions', () => {
      const admin = getRoleTemplateByCode('hospital_admin')!;
      expect(admin.permissions.housekeeping).toBeDefined();
      expect(admin.permissions.medical_records).toBeDefined();
      expect(admin.permissions.store).toBeDefined();
      expect(admin.permissions.inspections).toEqual(['view', 'create', 'edit', 'approve', 'export', 'print']);
      // Admin should NOT have IT or MOD permissions
      expect(admin.permissions.it_management).toBeUndefined();
      expect(admin.permissions.mod_operations).toBeUndefined();
    });

    it('Receptionist role owns ALL patient billing and counter cash ledger (view, create, edit, print)', () => {
      const receptionist = getRoleTemplateByCode('receptionist')!;
      expect(receptionist.permissions.billing).toEqual(['view', 'create', 'edit', 'print']);

      const admissionDesk = getRoleTemplateByCode('admission_desk')!;
      expect(admissionDesk.permissions.billing).toEqual(['view', 'create', 'edit', 'print']);

      const regClerk = getRoleTemplateByCode('registration_clerk')!;
      expect(regClerk.permissions.billing).toEqual(['view', 'create', 'print']);
    });

    it('Accounts role owns receptionist-billing verification view and main cash ledger approval', () => {
      const accounts = getRoleTemplateByCode('accounts')!;
      expect(accounts.permissions.billing).toEqual(['view', 'create', 'edit', 'approve', 'export', 'print']);
      expect(accounts.permissions.insurance).toBeDefined();
      expect(accounts.permissions.aarogyasri).toBeDefined();
    });

    it('Pharmacist role owns in-house pharmacy, OTC sales, and stock entry', () => {
      const pharmacist = getRoleTemplateByCode('pharmacist')!;
      expect(pharmacist.permissions.pharmacy).toEqual(['view', 'create', 'edit', 'approve', 'print']);
    });

    it('Marketing role and manager own live tracking of field executives on duty', () => {
      const marketing = getRoleTemplateByCode('marketing')!;
      expect(marketing.permissions.live_tracking).toEqual(['view', 'create', 'edit']);

      const marketingMgr = getRoleTemplateByCode('marketing_manager')!;
      expect(marketingMgr.permissions.live_tracking).toEqual(['view', 'approve', 'export']);

      const pro = getRoleTemplateByCode('pro')!;
      expect(pro.permissions.live_tracking).toEqual(['view', 'create']);
    });

    it('IT role has IT management but NO clinical or billing permissions', () => {
      const itRole = getRoleTemplateByCode('it')!;
      expect(itRole.permissions.it_management).toEqual(['view', 'create', 'edit', 'approve']);
      expect(itRole.permissions.nursing).toBeUndefined();
      expect(itRole.permissions.opd).toBeUndefined();
      expect(itRole.permissions.ipd).toBeUndefined();
      expect(itRole.permissions.billing).toBeUndefined();
    });

    it('Manager on Duty has mod_operations and shift oversight but NO clinical write access', () => {
      const mod = getRoleTemplateByCode('manager_on_duty')!;
      expect(mod.permissions.mod_operations).toEqual(['view', 'create', 'edit', 'approve', 'print']);
      expect(mod.shiftBased).toBe(true);
      expect(mod.handoverRequired).toBe(true);
      expect(mod.permissions.nursing).toEqual(['view']);
    });
  });

  describe('3. Statutory Clinical Writing Enforcement (Rule 15)', () => {
    it('detects when permissions include clinical writing actions on clinical modules', () => {
      expect(hasClinicalWritingPermissions({ opd: ['create'] })).toBe(true);
      expect(hasClinicalWritingPermissions({ ipd: ['edit'] })).toBe(true);
      expect(hasClinicalWritingPermissions({ nursing: ['approve'] })).toBe(true);
      expect(hasClinicalWritingPermissions({ ot: ['create'] })).toBe(true);
      expect(hasClinicalWritingPermissions({ emergency: ['edit'] })).toBe(true);

      expect(hasClinicalWritingPermissions({ opd: ['view'], billing: ['create'] })).toBe(false);
      expect(hasClinicalWritingPermissions({ nursing: ['view'] })).toBe(false);
      expect(hasClinicalWritingPermissions({ reports: ['export'] })).toBe(false);
    });

    it('refuses clinical writing access if staff lacks a statutory council registration number', () => {
      const resWithoutCouncil = validateClinicalWritingAccess({ opd: ['create'] }, false);
      expect(resWithoutCouncil.allowed).toBe(false);
      expect(resWithoutCouncil.reason).toContain('council registration number');

      const resWithCouncil = validateClinicalWritingAccess({ opd: ['create'] }, true);
      expect(resWithCouncil.allowed).toBe(true);

      const resNonClinical = validateClinicalWritingAccess({ billing: ['create'] }, false);
      expect(resNonClinical.allowed).toBe(true);
    });
  });

  describe('4. Database Seeding & System Template Protection', () => {
    it('seeded all 57 role templates in the database with type=role and is_system=true', async () => {
      const count = await prisma.template.count({
        where: { type: 'role', isSystem: true },
      });
      expect(count).toBe(57);
    });

    it('all seeded role templates have valid JSON bodies containing required properties', async () => {
      const templates = await prisma.template.findMany({
        where: { type: 'role' },
      });

      for (const t of templates) {
        expect(t.status).toBe('active');
        expect(t.isSystem).toBe(true);

        const body = JSON.parse(t.body);
        expect(body.roleCode).toBeDefined();
        expect(body.permissions).toBeDefined();
        expect(typeof body.permissions).toBe('object');
        expect(Array.isArray(body.requiredModules)).toBe(true);
      }
    });

    it('system templates cannot be deactivated via updateTemplate', async () => {
      const doctorTemplate = await prisma.template.findFirst({
        where: { code: 'ROLE_DOCTOR', hospitalId: null },
      });
      expect(doctorTemplate).toBeDefined();

      const res = await request(app)
        .patch(`/api/v1/superadmin/templates/${doctorTemplate!.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ status: 'inactive' });

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('SYSTEM_TEMPLATE');
    });

    it('system templates cannot be deactivated via updateStatus endpoint', async () => {
      const nurseTemplate = await prisma.template.findFirst({
        where: { code: 'ROLE_NURSE', hospitalId: null },
      });
      expect(nurseTemplate).toBeDefined();

      const res = await request(app)
        .patch(`/api/v1/superadmin/templates/${nurseTemplate!.id}/status`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ status: 'inactive' });

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('SYSTEM_TEMPLATE');
    });
  });

  describe('5. Role Templates API Endpoints', () => {
    it('GET /api/v1/superadmin/role-templates returns the hierarchical role tree with V2 permissions', async () => {
      const res = await request(app)
        .get('/api/v1/superadmin/role-templates')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.total).toBe(12);
      expect(Array.isArray(res.body.data)).toBe(true);

      const receptionistNode = res.body.data.find((r: any) => r.roleCode === 'receptionist');
      expect(receptionistNode).toBeDefined();
      expect(receptionistNode.permissions.billing).toContain('edit');

      const adminNode = res.body.data.find((r: any) => r.roleCode === 'hospital_admin');
      expect(adminNode).toBeDefined();
      expect(adminNode.permissions.inspections).toBeDefined();
    });

    it('GET /api/v1/superadmin/role-templates?flat=true returns all 57 role templates flat', async () => {
      const res = await request(app)
        .get('/api/v1/superadmin/role-templates?flat=true')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.total).toBe(57);
      expect(res.body.data.length).toBe(57);
    });

    it('GET /api/v1/superadmin/role-templates/:roleCode returns template by roleCode with V2 permissions', async () => {
      const res = await request(app)
        .get('/api/v1/superadmin/role-templates/marketing')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.roleCode).toBe('marketing');
      expect(res.body.data.permissions.live_tracking).toBeDefined();
    });

    it('GET /api/v1/superadmin/role-templates/:roleCode returns template by uppercase code', async () => {
      const res = await request(app)
        .get('/api/v1/superadmin/role-templates/ROLE_HOSPITAL_ADMIN')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.code).toBe('ROLE_HOSPITAL_ADMIN');
      expect(res.body.data.roleCode).toBe('hospital_admin');
      expect(res.body.data.permissions.inspections).toBeDefined();
    });

    it('GET /api/v1/superadmin/role-templates/:roleCode returns 404 for unknown role', async () => {
      const res = await request(app)
        .get('/api/v1/superadmin/role-templates/non_existent_role')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('NOT_FOUND');
    });

    it('GET /api/v1/superadmin/templates?type=role lists role templates from standard templates API', async () => {
      const res = await request(app)
        .get('/api/v1/superadmin/templates?type=role&limit=100')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.data.length).toBe(57);
      expect(res.body.data.total).toBe(57);
    });
  });
});
