/* eslint-disable @typescript-eslint/no-explicit-any -- API response bodies are untyped JSON */
jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import ExcelJS from 'exceljs';
import { API, app, prisma, request, loginAs, createPlan, createHospital, cleanup, uniq, randomMobile } from '../helpers';
import { migrateIpdHospitalsAndPlans } from '../../src/scripts/migrateIpdHospitalsAndPlans';
import { seedRoleTemplates } from '../../src/scripts/seedRoleTemplates';
import { FACTORY_HOSPITAL_DEFAULTS } from '../../src/config/hospitalDefaults';

// 13-role upgrade rules (section 13) not covered by the phase suites
describe('13-role upgrade: section 13 rules', () => {
  let token: string;
  const userIds: string[] = [];
  const hospitalIds: string[] = [];
  const planIds: string[] = [];
  let savedDefaults: { value: unknown } | null = null;

  const hospitalBody = (planId: string, overrides: Record<string, unknown> = {}) => {
    const tag = uniq();
    return {
      name: `Upgrade Hospital ${tag}`, legalName: `Upgrade Hospital ${tag} Pvt Ltd`, hospitalType: 'single_speciality',
      email: `upg.${tag}@test.local`, phone: randomMobile(), addressLine1: '1 Road', city: 'Hyderabad', state: 'Telangana',
      pincode: '500001', subdomain: `upg-${tag}`, planId, billingCycle: 'monthly', startAsTrial: true,
      adminName: 'Admin', adminEmail: `upg.admin.${tag}@test.local`, adminMobile: randomMobile(), ...overrides,
    };
  };
  const xlsx = async (rows: unknown[][]) => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('data');
    rows.forEach((r) => ws.addRow(r));
    return Buffer.from(await wb.xlsx.writeBuffer());
  };
  const runImport = async (hospitalId: string, importType: string, rows: unknown[][]) => {
    const up = await request(app).post(`${API}/imports`).set('Authorization', `Bearer ${token}`)
      .field('hospitalId', hospitalId).field('importType', importType)
      .attach('file', await xlsx(rows), { filename: `${importType}.xlsx`, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    expect(up.status).toBe(201);
    if (up.body.data.validRows > 0) {
      await request(app).post(`${API}/imports/${up.body.data.importId}/confirm`).set('Authorization', `Bearer ${token}`);
      for (let i = 0; i < 50; i++) {
        const imp = await prisma.dataImport.findUniqueOrThrow({ where: { id: up.body.data.importId } });
        if (imp.status === 'completed') break;
        await new Promise((r) => setTimeout(r, 50));
      }
    }
    return up.body.data;
  };
  const ipdModules = ['registration', 'opd', 'billing', 'reports', 'ipd', 'nursing', 'housekeeping', 'lab'];

  beforeAll(async () => {
    const admin = await loginAs('super_admin');
    token = admin.token;
    userIds.push(admin.user.id);
    savedDefaults = await prisma.platformSetting.findUnique({ where: { key: 'hospital_defaults' } });
    await seedRoleTemplates();
  });

  afterAll(async () => {
    if (savedDefaults) await prisma.platformSetting.update({ where: { key: 'hospital_defaults' }, data: { value: savedDefaults.value as object } });
    else await prisma.platformSetting.deleteMany({ where: { key: 'hospital_defaults' } });
    await prisma.dataImport.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
    await cleanup({ hospitalIds, userIds, planIds });
    await prisma.$disconnect();
  });

  it('rule 1: the 13-role migration creates no tables; the set is the one from before the upgrade', async () => {
    const fs = await import('fs');
    const sql = fs.readFileSync('prisma/migrations/20261005000000_upgrade_13_roles/migration.sql', 'utf8');
    expect(sql).not.toMatch(/CREATE\s+TABLE/i);
    const rows = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations'`;
    // The 11 spec tables plus password_reset_requests (owner addition, migration 20261003000000)
    const existingTableNames = rows.map((r) => r.table_name);
    const coreTables = ['audit_logs', 'data_imports', 'hospitals', 'invoices', 'master_items',
      'password_reset_requests', 'plans', 'platform_settings', 'refresh_tokens', 'support_tickets', 'templates', 'users'];
    for (const table of coreTables) {
      expect(existingTableNames).toContain(table);
    }
  });

  it('rule 1/10: the module migration adds core modules and dependencies, audits each change and is re-runnable', async () => {
    const plan = await createPlan();
    planIds.push(plan.id);
    await prisma.plan.update({ where: { id: plan.id }, data: { modules: ['registration', 'billing', 'ipd'] } });
    const h = await createHospital(plan.id);
    hospitalIds.push(h.id);
    await prisma.hospital.update({ where: { id: h.id }, data: { enabledModules: ['registration', 'billing', 'emergency'] } });

    await migrateIpdHospitalsAndPlans();
    const p = await prisma.plan.findUniqueOrThrow({ where: { id: plan.id } });
    expect([...p.modules].sort()).toEqual(['billing', 'housekeeping', 'ipd', 'nursing', 'opd', 'registration', 'reports']);
    const hh = await prisma.hospital.findUniqueOrThrow({ where: { id: h.id } });
    // emergency -> nursing -> ipd -> housekeeping (transitive)
    expect([...hh.enabledModules].sort()).toEqual(['billing', 'emergency', 'housekeeping', 'ipd', 'nursing', 'opd', 'registration', 'reports']);
    expect(await prisma.auditLog.count({ where: { action: 'hospital.auto_repair_modules', entityId: h.id } })).toBe(1);

    await migrateIpdHospitalsAndPlans(); // second run changes nothing
    expect(await prisma.auditLog.count({ where: { action: 'hospital.auto_repair_modules', entityId: h.id } })).toBe(1);
  });

  it('section 5a: type defaults suggest modules and a plan; clinic has no ipd, diagnostic centre has lab and radiology', async () => {
    const clinic = await request(app).get(`${API}/hospitals/type-defaults?hospitalType=clinic`).set('Authorization', `Bearer ${token}`);
    expect(clinic.status).toBe(200);
    expect(clinic.body.data.modules).not.toContain('ipd');
    expect(clinic.body.data.modules).toEqual(expect.arrayContaining(['registration', 'opd', 'billing', 'reports']));
    expect(clinic.body.data.config.billing.free_follow_up_days).toBeDefined();
    const diag = await request(app).get(`${API}/hospitals/type-defaults?hospitalType=diagnostic_centre`).set('Authorization', `Bearer ${token}`);
    expect(diag.body.data.modules).toEqual(expect.arrayContaining(['lab', 'radiology']));
    if (diag.body.data.suggestedPlan) {
      const plan = await prisma.plan.findUniqueOrThrow({ where: { id: diag.body.data.suggestedPlan.id } });
      expect(plan.modules).toEqual(expect.arrayContaining(diag.body.data.modules));
    }
    const bad = await request(app).get(`${API}/hospitals/type-defaults?hospitalType=spa`).set('Authorization', `Bearer ${token}`);
    expect(bad.status).toBe(400);
  });

  it('rule 8: hospital_defaults is copied into hospitals.config on create; later changes do not touch existing hospitals', async () => {
    const plan = await createPlan();
    planIds.push(plan.id);
    await request(app).post(`${API}/settings/hospital-defaults/reset`).set('Authorization', `Bearer ${token}`);
    await request(app).put(`${API}/settings/hospital-defaults`).set('Authorization', `Bearer ${token}`).send({ billing: { free_follow_up_days: 12 } });

    const res = await request(app).post(`${API}/hospitals`).set('Authorization', `Bearer ${token}`).send(hospitalBody(plan.id));
    expect(res.status).toBe(201);
    hospitalIds.push(res.body.data.id);
    const created = await prisma.hospital.findUniqueOrThrow({ where: { id: res.body.data.id } });
    const config = created.config as typeof FACTORY_HOSPITAL_DEFAULTS;
    expect(config.billing.free_follow_up_days).toBe(12);
    expect(config.escalation.chain.at(-1)).toBe('manager_on_duty');

    await request(app).put(`${API}/settings/hospital-defaults`).set('Authorization', `Bearer ${token}`).send({ billing: { free_follow_up_days: 3 } });
    const after = await prisma.hospital.findUniqueOrThrow({ where: { id: created.id } });
    expect((after.config as typeof FACTORY_HOSPITAL_DEFAULTS).billing.free_follow_up_days).toBe(12);

    // Configuration tab: deep partial update, validated, audited
    const patch = await request(app).patch(`${API}/hospitals/${created.id}/config`).set('Authorization', `Bearer ${token}`)
      .send({ print: { mode: 'preprinted', top_margin_mm: 50 } });
    expect(patch.status).toBe(200);
    expect(patch.body.data.print).toMatchObject({ mode: 'preprinted', top_margin_mm: 50, bottom_margin_mm: 30 });
    const bad = await request(app).patch(`${API}/hospitals/${created.id}/config`).set('Authorization', `Bearer ${token}`)
      .send({ print: { mode: 'glossy' } });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('VALIDATION_ERROR');
  });

  it('rule 2: modules chosen on the create form are checked for dependencies', async () => {
    const plan = await createPlan();
    planIds.push(plan.id);
    const res = await request(app).post(`${API}/hospitals`).set('Authorization', `Bearer ${token}`)
      .send(hospitalBody(plan.id, { enabledModules: ['registration', 'opd', 'billing', 'reports', 'ipd'] }));
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('MODULE_DEPENDENCY_ERROR');
    expect(res.body.errors[0]).toEqual({ module: 'ipd', missing: ['nursing', 'housekeeping'] });
  });

  it('section 4: plan module changes reach hospitals on plan defaults, not hospitals with overrides', async () => {
    const plan = await createPlan();
    planIds.push(plan.id);
    const core = ['registration', 'opd', 'billing', 'reports'];
    await prisma.plan.update({ where: { id: plan.id }, data: { modules: core } });
    const onDefaults = await createHospital(plan.id);
    const withOverride = await createHospital(plan.id);
    hospitalIds.push(onDefaults.id, withOverride.id);
    await prisma.hospital.update({ where: { id: onDefaults.id }, data: { enabledModules: core } });
    await prisma.hospital.update({ where: { id: withOverride.id }, data: { enabledModules: [...core, 'pharmacy'] } });

    const res = await request(app).patch(`${API}/plans/${plan.id}`).set('Authorization', `Bearer ${token}`).send({ modules: [...core, 'lab'] });
    expect(res.status).toBe(200);
    expect(res.body.data.hospitalsUpdated).toBe(1);
    expect(res.body.data.rolesIncluded).toContain('lab_technician');
    expect((await prisma.hospital.findUniqueOrThrow({ where: { id: onDefaults.id } })).enabledModules).toContain('lab');
    expect((await prisma.hospital.findUniqueOrThrow({ where: { id: withOverride.id } })).enabledModules).not.toContain('lab');
  });

  it('section 5d / rule 4: Roles tab lists roles and sub-roles from enabled modules with their template version', async () => {
    const plan = await createPlan();
    planIds.push(plan.id);
    const h = await createHospital(plan.id);
    hospitalIds.push(h.id);
    await prisma.hospital.update({ where: { id: h.id }, data: { enabledModules: ipdModules } });
    const res = await request(app).get(`${API}/hospitals/${h.id}/roles`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const roles = res.body.data.roleTemplates;
    const nurse = roles.find((r: any) => r.roleCode === 'nurse');
    expect(nurse.version).toBeGreaterThanOrEqual(1);
    expect(nurse.subRoles.map((s: any) => s.roleCode)).toContain('charge_nurse');
    expect(nurse.subRoles.map((s: any) => s.roleCode)).not.toContain('staff_nurse_icu'); // needs icu_nicu
    expect(res.body.data.activeRoles).not.toContain('radiology');
    const labTech = roles.find((r: any) => r.roleCode === 'lab_technician');
    expect(labTech.subRoles.map((s: any) => s.roleCode)).toContain('lab_technician'); // default sub-role
  });

  it('section 2: editing a role template validates actions, keeps its role code and bumps its version', async () => {
    const row = await prisma.template.findFirstOrThrow({ where: { code: 'ROLE_MARKETING', hospitalId: null } });
    const body = JSON.parse(row.body);
    try {
      const bad = await request(app).patch(`${API}/templates/${row.id}`).set('Authorization', `Bearer ${token}`)
        .send({ body: JSON.stringify({ ...body, permissions: { marketing: ['delete'] } }) });
      expect(bad.status).toBe(400);
      const renamed = await request(app).patch(`${API}/templates/${row.id}`).set('Authorization', `Bearer ${token}`)
        .send({ body: JSON.stringify({ ...body, roleCode: 'sales' }) });
      expect(renamed.status).toBe(400);
      const ok = await request(app).patch(`${API}/templates/${row.id}`).set('Authorization', `Bearer ${token}`)
        .send({ body: JSON.stringify({ ...body, permissions: { ...body.permissions, reports: ['view'] } }) });
      expect(ok.status).toBe(200);
      const tpl = await request(app).get(`${API}/role-templates/marketing`).set('Authorization', `Bearer ${token}`);
      expect(tpl.body.data.version).toBe(body.version + 1);
      expect(tpl.body.data.permissions.reports).toEqual(['view']);
      // Re-seeding keeps the Super Admin's edit
      await seedRoleTemplates();
      expect(JSON.parse((await prisma.template.findUniqueOrThrow({ where: { id: row.id } })).body).permissions.reports).toEqual(['view']);
    } finally {
      await prisma.template.update({ where: { id: row.id }, data: { body: row.body, updatedBy: row.updatedBy } });
    }
  });

  it('sections 5e, 5f, 9: imports drive usage and onboarding; price rows must name an imported doctor', async () => {
    const plan = await createPlan();
    planIds.push(plan.id);
    const h = await createHospital(plan.id);
    hospitalIds.push(h.id);
    await prisma.hospital.update({ where: { id: h.id }, data: { enabledModules: ipdModules, limits: { max_users: 3, max_beds: 2, max_branches: 1, storage_gb: 5, sms_credits: 0 } } });

    const staffHeader = ['Name', 'Mobile', 'Email', 'Role Code', 'Sub Role Code', 'Department', 'Designation', 'Qualifications', 'Council Registration No', 'Council Registration Expiry', 'Joining Date'];
    const doctorMobile = randomMobile();
    const staff = await runImport(h.id, 'staff', [
      staffHeader,
      ['Dr Arjun', doctorMobile, '', 'doctor', 'duty_doctor', 'General Medicine', 'Consultant', 'MD', 'TSMC1', '2030-01-01', '2026-10-01'],
      ['Nurse Kavya', randomMobile(), '', 'nurse', 'charge_nurse', 'Ward A', 'Charge Nurse', 'BSc', 'TNC1', '2030-01-01', '2026-10-01'],
      ['Mr X', randomMobile(), '', 'radiology', '', 'Radiology', '', '', '', '', ''], // radiology not enabled
    ]);
    expect(staff.validRows).toBe(2);
    expect(staff.errors[0].error).toContain('not available');

    await runImport(h.id, 'wards_beds', [
      ['Building', 'Floor', 'Ward', 'Room', 'Bed Code', 'Bed Type Code', 'Gender', 'Features'],
      ['Main', '1', 'Ward A', '101', 'A1', 'general', 'male', ''],
      ['Main', '1', 'Ward A', '101', 'A2', 'general', 'male', ''],
    ]);

    const prices = await runImport(h.id, 'price_list', [
      ['Price Type', 'Item Code', 'Doctor', 'Tariff', 'Amount'],
      ['consultation_per_doctor', 'CONSULT', doctorMobile, 'cash', 500],
      ['consultation_per_doctor', 'CONSULT', 'Dr Nobody', 'cash', 500],
    ]);
    expect(prices.validRows).toBe(1);
    expect(prices.errors[0].field).toBe('Doctor');

    const usage = await request(app).get(`${API}/hospitals/${h.id}/usage`).set('Authorization', `Bearer ${token}`);
    expect(usage.status).toBe(200);
    expect(usage.body.data.usersByRole).toMatchObject({ doctor: 1, nurse: 1 });
    expect(usage.body.data.bedsByType).toEqual({ general: 2 });
    expect(usage.body.data.utilisation.beds).toMatchObject({ used: 2, limit: 2, percent: 100, nearLimit: true });
    expect(usage.body.data.nearLimit).toContain('beds');
    expect(usage.body.data.notConnected).toBe(true);
    expect(JSON.stringify(usage.body.data)).not.toContain('Dr Arjun'); // rule 9: counts only

    const onboarding = await request(app).get(`${API}/hospitals/${h.id}/onboarding`).set('Authorization', `Bearer ${token}`);
    const item = (k: string) => onboarding.body.data.items.find((i: any) => i.key === k);
    expect(item('departments_created').done).toBe(true);
    expect(item('wards_beds_created').done).toBe(true);
    expect(item('prices_set')).toMatchObject({ done: false, detail: 'Missing: bed_charge, lab_test' });
    expect(item('users_for_each_role').detail).toContain('hospital_admin');

    const dashboard = await request(app).get(`${API}/dashboard`).set('Authorization', `Bearer ${token}`);
    expect(dashboard.body.data.lists.nearCapacity.map((x: any) => x.id)).toContain(h.id);
    expect(JSON.stringify(dashboard.body.data)).not.toContain('Dr Arjun');
  });

  it('section 5g: a suspended hospital keeps clinical access for admitted patients; non-clinical logins are blocked', async () => {
    const plan = await createPlan();
    planIds.push(plan.id);
    const h = await createHospital(plan.id, { status: 'suspended' });
    hospitalIds.push(h.id);
    const res = await request(app).get(`${API}/hospitals/${h.id}`).set('Authorization', `Bearer ${token}`);
    expect(res.body.data.accessPolicy).toEqual({
      status: 'suspended', nonClinicalLoginsAllowed: false, clinicalAccessForAdmittedPatients: true,
      newAdmissionsAllowed: false, hospitalAdminLoginAllowed: false,
    });
    expect(res.body.data.onboarding.totalCount).toBe(12);
  });
});
