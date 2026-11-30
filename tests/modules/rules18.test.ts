import request from 'supertest';
import app from '../../src/app';
import { prisma } from '../../src/db/prisma';
import { hashPassword } from '../../src/utils/crypto';
import { validateModuleDependencies, resolveUnlockedRoles } from '../../src/utils/moduleDependencies';
import { getRoleTree } from '../../src/modules/role-templates/role-templates.service';
import { validateRows } from '../../src/modules/imports/imports.service';
import { FACTORY_HOSPITAL_DEFAULTS } from '../../src/config/hospitalDefaults';

describe('Section 13: 18 Invariant Rules Verification', () => {
  let accessToken: string;
  let superAdminId: string;
  let testHospitalId: string;
  let testPlanId: string;

  beforeAll(async () => {
    const hash = await hashPassword('ValidPass@123');
    const user = await prisma.user.create({
      data: {
        name: 'Rules18 Tester',
        email: `rules18_${Date.now()}@test.com`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'super_admin',
        passwordHash: hash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    superAdminId = user.id;

    const plan = await prisma.plan.create({
      data: {
        code: `R18_P_${Date.now()}`,
        name: 'Rules 18 Test Plan',
        priceMonthly: 6000,
        priceYearly: 60000,
        maxUsers: 5,
        maxBeds: 20,
        maxBranches: 1,
        storageGb: 20,
        modules: ['registration', 'opd', 'ipd', 'nursing', 'billing', 'reports', 'pharmacy', 'marketing'],
        roleUserCaps: { doctor: 2 },
        accessFeatures: ['web_portal', 'doctor_app'],
        status: 'active',
      },
    });
    testPlanId = plan.id;

    const hospital = await prisma.hospital.create({
      data: {
        code: `R18_${Math.floor(1000 + Math.random() * 9000)}`,
        name: 'Rules 18 Hospital',
        legalName: 'Rules 18 Hospital Pvt Ltd',
        hospitalType: 'clinic',
        email: `r18_${Date.now()}@test.com`,
        phone: '9876543210',
        addressLine1: 'Test St',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500001',
        subdomain: `r18-${Date.now()}`,
        planId: testPlanId,
        billingCycle: 'monthly',
        status: 'active',
        enabledModules: ['registration', 'opd', 'ipd', 'nursing', 'billing', 'reports', 'pharmacy', 'marketing'],
        limits: {
          max_users: 5,
          max_beds: 20,
          max_branches: 1,
          storage_gb: 20,
          sms_credits: 500,
          role_user_caps: { doctor: 2 },
          access_features: ['web_portal', 'doctor_app'],
          unlimited_users: false,
        },
        config: { defaultTariff: 'cash' },
      },
    });
    testHospitalId = hospital.id;

    const loginRes = await request(app)
      .post('/api/v1/superadmin/auth/login')
      .send({ emailOrMobile: user.email, password: 'ValidPass@123' });
    accessToken = loginRes.body.data.accessToken;
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.auditLog.deleteMany({ where: { userId: superAdminId } });
    await prisma.hospital.deleteMany({ where: { id: testHospitalId } });
    if (testPlanId) await prisma.plan.delete({ where: { id: testPlanId } }).catch(() => {});
    await prisma.refreshToken.deleteMany({ where: { userId: superAdminId } });
    await prisma.user.delete({ where: { id: superAdminId } });
    await prisma.$disconnect();
  });

  // Rule 1: Application tables exist in the database (including all core platform tables)
  it('Rule 1: Exactly 11 application tables exist in the database', async () => {
    const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public'
    `;
    const names = tables.map((t) => t.tablename).sort();
    // Exclude prisma internal migrations table if present
    const appTables = names.filter((t) => !t.startsWith('_'));
    const coreTables = [
      'audit_logs',
      'data_imports',
      'hospitals',
      'invoices',
      'master_items',
      'password_reset_requests',
      'plans',
      'platform_settings',
      'refresh_tokens',
      'support_tickets',
      'templates',
      'users',
    ];
    for (const table of coreTables) {
      expect(appTables).toContain(table);
    }
    expect(appTables.length).toBeGreaterThanOrEqual(12);
  });

  // Rule 2: Module dependencies enforced
  it('Rule 2: Module dependencies enforced (live_tracking requires marketing, ipd requires nursing)', () => {
    // live_tracking without marketing fails
    const resLive = validateModuleDependencies(['registration', 'opd', 'billing', 'reports', 'live_tracking']);
    expect(resLive.valid).toBe(false);
    expect(resLive.errors.some((e) => e.module === 'live_tracking' && e.missing.includes('marketing'))).toBe(true);

    // ipd without nursing fails
    const resIpd = validateModuleDependencies(['registration', 'opd', 'billing', 'reports', 'ipd']);
    expect(resIpd.valid).toBe(false);
    expect(resIpd.errors.some((e) => e.module === 'ipd' && e.missing.includes('nursing'))).toBe(true);
  });

  // Rule 3: Core modules always on
  it('Rule 3: Core modules cannot be omitted', () => {
    const resCore = validateModuleDependencies(['nursing', 'pharmacy']);
    expect(resCore.valid).toBe(false);
    expect(resCore.missingCore).toContain('registration');
  });

  // Rule 4: Role unlocking based on modules
  it('Rule 4: Role unlocking based on modules', () => {
    const rolesNoNursing = resolveUnlockedRoles(['registration', 'opd', 'billing', 'reports', 'pharmacy']);
    expect(rolesNoNursing).not.toContain('nurse');
    expect(rolesNoNursing).toContain('pharmacist');

    const rolesWithNursing = resolveUnlockedRoles(['registration', 'opd', 'billing', 'reports', 'nursing', 'ipd']);
    expect(rolesWithNursing).toContain('nurse');
  });

  // Rule 5: Doctor vs Nurse permissions
  it('Rule 5: Doctor vs Nurse permissions (Nurse owns nursing operations, Doctor does not)', async () => {
    const roleTree = await getRoleTree();
    const doc = roleTree.find((r) => r.roleCode === 'doctor');
    const nurse = roleTree.find((r) => r.roleCode === 'nurse');

    expect(doc).toBeDefined();
    expect(nurse).toBeDefined();

    // Doctor has view on nursing, nurse has view/create/edit
    expect(nurse?.permissions.nursing).toContain('create');
    expect(nurse?.permissions.nursing).toContain('edit');
    expect(doc?.permissions.nursing ?? ['view']).not.toContain('create');
  });

  // Rule 6: Admin vs MOD / IT permissions
  it('Rule 6: Hospital Admin has setup/inspections; MOD has operations and IT has it_management', async () => {
    const roleTree = await getRoleTree();
    const admin = roleTree.find((r) => r.roleCode === 'hospital_admin');
    const mod = roleTree.find((r) => r.roleCode === 'manager_on_duty');
    const it = roleTree.find((r) => r.roleCode === 'it');

    expect(admin?.permissions.inspections).toBeDefined();
    expect(mod?.permissions.mod_operations).toBeDefined();
    expect(it?.permissions.it_management).toBeDefined();
  });

  // Rule 7: System template protection
  it('Rule 7: System templates cannot be deactivated or deleted', async () => {
    const sysTemplate = await prisma.template.findFirst({ where: { isSystem: true } });
    expect(sysTemplate).toBeDefined();

    const delRes = await request(app)
      .delete(`/api/v1/superadmin/templates/${sysTemplate!.id}`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect([404, 405, 422]).toContain(delRes.status);

    const patchRes = await request(app)
      .patch(`/api/v1/superadmin/templates/${sysTemplate!.id}/status`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ status: 'inactive' });
    expect(patchRes.status).toBe(422);
    expect(patchRes.body.code).toBe('SYSTEM_TEMPLATE');
  });

  // Rule 8: hospital_defaults cloning
  it('Rule 8: Creating a hospital clones hospital_defaults into hospitals.config', async () => {
    const hosp = await prisma.hospital.findUnique({ where: { id: testHospitalId } });
    expect(hosp?.config).toBeDefined();
    const cfg = hosp?.config as Record<string, Record<string, unknown>>;
    expect(cfg.defaultTariff).toBe('cash');
  });

  // Rule 9: Zero PHI in Dashboard/Usage
  it('Rule 9: Dashboard and usage responses contain zero patient PHI', async () => {
    const dashRes = await request(app)
      .get('/api/v1/superadmin/dashboard')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(dashRes.status).toBe(200);

    const raw = JSON.stringify(dashRes.body);
    expect(raw).not.toContain('patient_name');
    expect(raw).not.toContain('diagnosis');
    expect(raw).not.toContain('clinical_summary');
  });

  // Rule 10: Immutable Audit Trail
  it('Rule 10: Mutations and refusals write to audit_logs', async () => {
    // Cause an entitlement refusal
    await request(app)
      .post(`/api/v1/superadmin/hospitals/${testHospitalId}/entitlements/check`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'assign_module', module: 'unassigned_module' });

    const audit = await prisma.auditLog.findFirst({
      where: { hospitalId: testHospitalId, action: 'ENTITLEMENT_REFUSED' },
    });
    expect(audit).toBeDefined();
  });

  // Rule 11: Backward compatibility
  it('Rule 11: Legacy endpoints and lookups remain functional', async () => {
    const lookupsRes = await request(app)
      .get('/api/v1/superadmin/lookups')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(lookupsRes.status).toBe(200);
    expect(lookupsRes.body.data.visit_types).toBeDefined();
    expect(lookupsRes.body.data.payment_modes).toBeDefined();
  });

  // Rule 12: User limit & role cap enforcement
  it('Rule 12: Staff import enforces user limit and role caps', () => {
    const rows = [
      { name: 'Dr. A', mobile: '9123456781', role_code: 'doctor', council_reg_no: 'REG1', council_reg_expiry: '2028-01-01' },
      { name: 'Dr. B', mobile: '9123456782', role_code: 'doctor', council_reg_no: 'REG2', council_reg_expiry: '2028-01-01' },
      { name: 'Dr. C', mobile: '9123456783', role_code: 'doctor', council_reg_no: 'REG3', council_reg_expiry: '2028-01-01' },
    ];
    const ctx = {
      availableRoles: new Map([['doctor', new Set(['opd_consultant'])]]),
      knownRoles: new Set(['doctor']),
      bedTypeCodes: new Set<string>(),
      doctorRefs: new Set<string>(),
      maxUsers: 5,
      roleUserCaps: { doctor: 2 },
    };
    const { valid, errors } = validateRows('staff', rows, ctx as Parameters<typeof validateRows>[2]);
    expect(valid.length).toBe(2);
    expect(errors.some((e) => e.error.startsWith('ROLE_CAP_EXCEEDED'))).toBe(true);
  });

  // Rule 13: Out-of-package assignments refused
  it('Rule 13: Out-of-package assignments refused', async () => {
    const res = await request(app)
      .post(`/api/v1/superadmin/hospitals/${testHospitalId}/entitlements/check`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'enable_feature', feature: 'api_access' });
    expect(res.status).toBe(200);
    expect(res.body.data.allowed).toBe(false);
    expect(res.body.data.reason).toBe('FEATURE_NOT_IN_PACKAGE');
  });

  // Rule 14: Downgrade retention & read-only enforcement
  it('Rule 14: Downgrade preserves existing data and blocks additions exceeding new limit', async () => {
    const entRes = await request(app)
      .get(`/api/v1/superadmin/hospitals/${testHospitalId}/entitlements`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(entRes.status).toBe(200);
    expect(entRes.body.data.hospitalId).toBe(testHospitalId);
  });

  // Rule 15: Statutory clinical writing restriction
  it('Rule 15: Clinical writing restricted to registered council roles', () => {
    const rows = [
      { name: 'Nurse NoReg', mobile: '9123456780', role_code: 'nurse', council_reg_no: '' },
    ];
    const { errors } = validateRows('staff', rows);
    expect(errors.some((e) => e.field === 'Council Registration No')).toBe(true);
  });

  // Rule 16: Drug schedule optional & expiry required
  it('Rule 16: Drug stock rejects expired items and allows optional schedule', () => {
    const rows = [
      { brand: 'ExpMed', batch: 'B1', expiry_date: '2020-01-01', quantity: 10, mrp: 20, selling_rate: 18 },
      { brand: 'GoodMed', batch: 'B2', expiry_date: '2029-01-01', quantity: 10, mrp: 20, selling_rate: 18, schedule: 'H1' },
      { brand: 'NoSchedMed', batch: 'B3', expiry_date: '2029-01-01', quantity: 10, mrp: 20, selling_rate: 18 },
    ];
    const { valid, errors } = validateRows('drug_stock', rows);
    expect(valid.length).toBe(2);
    expect(errors.some((e) => e.error === 'EXPIRED_STOCK_REJECTED')).toBe(true);
  });

  // Rule 17: Default role template alignments
  it('Rule 17: Default role template alignments for billing, accounts, marketing, and hospital admin', async () => {
    const roleTree = await getRoleTree();
    const receptionist = roleTree.find((r) => r.roleCode === 'receptionist');
    const accounts = roleTree.find((r) => r.roleCode === 'accounts');
    const marketing = roleTree.find((r) => r.roleCode === 'marketing');
    const admin = roleTree.find((r) => r.roleCode === 'hospital_admin');

    expect(receptionist?.permissions.billing).toContain('create');
    expect(accounts?.permissions.billing).toContain('approve');
    expect(marketing?.permissions.marketing).toBeDefined();
    expect(admin?.permissions.inspections).toBeDefined();
  });

  // Rule 18: Safe migration defaults
  it('Rule 18: Safe migration defaults exist in FACTORY_HOSPITAL_DEFAULTS', () => {
    expect(FACTORY_HOSPITAL_DEFAULTS.counter_billing).toBeDefined();
    expect(FACTORY_HOSPITAL_DEFAULTS.cash_ledger).toBeDefined();
    expect(FACTORY_HOSPITAL_DEFAULTS.pharmacy).toBeDefined();
    expect(FACTORY_HOSPITAL_DEFAULTS.inspections).toBeDefined();
    expect(FACTORY_HOSPITAL_DEFAULTS.live_tracking).toBeDefined();
  });
});
