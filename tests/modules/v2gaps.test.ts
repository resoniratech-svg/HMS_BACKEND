jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import ExcelJS from 'exceljs';
import { API, app, prisma, request, loginAs, uniq, cleanup, createUser } from '../helpers';
import { sendTemplatedEmail } from '../helpers/mailerMock';
import { ALL_ROLE_TEMPLATES, getRoleTemplateByCode } from '../../src/config/roleTemplates';
import { exportMasterItems, validateImport } from '../../src/modules/masters/masters.service';

// V2 checks added after the V2 audit: merged plan validation, per-hospital package overrides,
// downgrade read-only modules, entitlement checks (roles, clinical writing, near-limit email),
// drug schedule master, checklist items in Excel, role template capabilities.

const BASE_MODULES = ['registration', 'opd', 'billing', 'reports'];

async function makePlan(data: Partial<{
  modules: string[]; maxUsers: number; maxBeds: number; roleUserCaps: Record<string, number>;
  accessFeatures: string[]; unlimitedUsers: boolean; priceMonthly: number;
}>) {
  const tag = uniq().toUpperCase();
  return prisma.plan.create({
    data: {
      name: `V2 Gap Plan ${tag}`, code: `VG${tag}`, priceMonthly: data.priceMonthly ?? 1000, priceYearly: 10000,
      modules: data.modules ?? BASE_MODULES, maxUsers: data.maxUsers ?? 10, maxBeds: data.maxBeds ?? 10,
      maxBranches: 1, storageGb: 5, smsCredits: 0,
      roleUserCaps: data.roleUserCaps ?? {}, accessFeatures: data.accessFeatures ?? ['web_portal'],
      unlimitedUsers: data.unlimitedUsers ?? false,
    },
  });
}

async function makeHospital(planId: string, modules: string[], limits: Record<string, unknown>) {
  const tag = uniq();
  return prisma.hospital.create({
    data: {
      code: `VG${tag.slice(0, 6).toUpperCase()}`, name: `V2 Gap Hospital ${tag}`, legalName: `V2 Gap ${tag} Pvt Ltd`,
      hospitalType: 'multi_speciality', email: `vg.${tag}@test.local`, phone: '9876543210',
      addressLine1: '1 Test Road', city: 'Hyderabad', state: 'Telangana', pincode: '500001',
      subdomain: `vg-${tag}`, planId, billingCycle: 'monthly', status: 'active',
      enabledModules: modules, limits: limits as object,
    },
  });
}

describe('V2 gaps', () => {
  let token: string;
  const userIds: string[] = [];
  const hospitalIds: string[] = [];
  const planIds: string[] = [];

  beforeAll(async () => {
    const { user, token: t } = await loginAs('super_admin');
    token = t;
    userIds.push(user.id);
  });

  afterAll(async () => {
    await cleanup({ hospitalIds, userIds, planIds });
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  describe('plan update validates the plan as stored plus the change', () => {
    it('refuses the live_tracking feature when only accessFeatures is sent and the plan lacks the module', async () => {
      const plan = await makePlan({});
      planIds.push(plan.id);
      const res = await request(app).patch(`${API}/plans/${plan.id}`).set(auth()).send({ accessFeatures: ['live_tracking'] });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/live_tracking module/);
    });

    it('refuses removing the live_tracking module while the stored features still include it', async () => {
      const plan = await makePlan({
        modules: [...BASE_MODULES, 'marketing', 'live_tracking'], accessFeatures: ['web_portal', 'live_tracking'],
      });
      planIds.push(plan.id);
      const res = await request(app).patch(`${API}/plans/${plan.id}`).set(auth()).send({ modules: [...BASE_MODULES, 'marketing'] });
      expect(res.status).toBe(400);
    });

    it('a PATCH without package fields keeps the stored role caps and access features', async () => {
      const plan = await makePlan({ maxUsers: 20, roleUserCaps: { doctor: 5 }, accessFeatures: ['web_portal', 'doctor_app'] });
      planIds.push(plan.id);
      const res = await request(app).patch(`${API}/plans/${plan.id}`).set(auth()).send({ priceMonthly: 1500 });
      expect(res.status).toBe(200);
      const stored = await prisma.plan.findUniqueOrThrow({ where: { id: plan.id } });
      expect(stored.roleUserCaps).toEqual({ doctor: 5 });
      expect(stored.accessFeatures).toEqual(['web_portal', 'doctor_app']);
    });

    it('refuses role caps above the stored max users when only roleUserCaps is sent', async () => {
      const plan = await makePlan({ maxUsers: 5 });
      planIds.push(plan.id);
      const res = await request(app).patch(`${API}/plans/${plan.id}`).set(auth()).send({ roleUserCaps: { doctor: 4, receptionist: 3 } });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/cannot exceed total max users \(5\)/);
      const ok = await request(app).patch(`${API}/plans/${plan.id}`).set(auth()).send({ roleUserCaps: { doctor: 3 } });
      expect(ok.status).toBe(200);
    });
  });

  describe('hospital package (Plan & limits, downgrade)', () => {
    let bigPlanId: string;
    let smallPlanId: string;
    let hospitalId: string;

    beforeAll(async () => {
      const big = await makePlan({ modules: [...BASE_MODULES, 'lab', 'pharmacy'], maxUsers: 20, accessFeatures: ['web_portal', 'doctor_app'] });
      const small = await makePlan({ modules: BASE_MODULES, maxUsers: 5 });
      bigPlanId = big.id;
      smallPlanId = small.id;
      planIds.push(big.id, small.id);
      const h = await makeHospital(big.id, [...BASE_MODULES, 'lab', 'pharmacy'], {
        max_users: 20, max_beds: 10, max_branches: 1, storage_gb: 5, sms_credits: 0,
        role_user_caps: {}, access_features: ['web_portal', 'doctor_app'], unlimited_users: false,
      });
      hospitalId = h.id;
      hospitalIds.push(h.id);
    });

    it('refuses an unknown access feature or role code in the overrides', async () => {
      const badFeature = await request(app).patch(`${API}/hospitals/${hospitalId}/plan`).set(auth())
        .send({ planId: bigPlanId, billingCycle: 'monthly', overrides: { accessFeatures: ['teleport'] } });
      expect(badFeature.status).toBe(400);
      const badRole = await request(app).patch(`${API}/hospitals/${hospitalId}/plan`).set(auth())
        .send({ planId: bigPlanId, billingCycle: 'monthly', overrides: { roleUserCaps: { wizard: 2 } } });
      expect(badRole.status).toBe(400);
      const liveTracking = await request(app).patch(`${API}/hospitals/${hospitalId}/plan`).set(auth())
        .send({ planId: bigPlanId, billingCycle: 'monthly', overrides: { accessFeatures: ['live_tracking'] } });
      expect(liveTracking.status).toBe(400);
    });

    it('keeps earlier overrides when the same plan is saved again', async () => {
      await request(app).patch(`${API}/hospitals/${hospitalId}/plan`).set(auth())
        .send({ planId: bigPlanId, billingCycle: 'monthly', overrides: { maxUsers: 25 } }).expect(200);
      await request(app).patch(`${API}/hospitals/${hospitalId}/plan`).set(auth())
        .send({ planId: bigPlanId, billingCycle: 'monthly', overrides: { roleUserCaps: { doctor: 4 } } }).expect(200);
      const ent = await request(app).get(`${API}/hospitals/${hospitalId}/entitlements`).set(auth());
      expect(ent.body.data.limits.maxUsers).toBe(25);
      expect(ent.body.data.roleUserCaps).toEqual({ doctor: 4 });
    });

    it('downgrade: removed modules become read-only, are refused for assignment, and come back on upgrade', async () => {
      const down = await request(app).patch(`${API}/hospitals/${hospitalId}/plan`).set(auth())
        .send({ planId: smallPlanId, billingCycle: 'monthly' });
      expect(down.status).toBe(200);

      const auditRow = await prisma.auditLog.findFirst({
        where: { hospitalId, action: 'hospital.plan_change' }, orderBy: { createdAt: 'desc' },
      });
      expect((auditRow?.newValues as { direction?: string }).direction).toBe('downgrade');

      const ent = await request(app).get(`${API}/hospitals/${hospitalId}/entitlements`).set(auth());
      expect(ent.body.data.readOnlyModules).toEqual(expect.arrayContaining(['lab', 'pharmacy']));
      expect(ent.body.data.accessFeatures).toEqual(['web_portal']);

      const assign = await request(app).post(`${API}/hospitals/${hospitalId}/entitlements/check`).set(auth())
        .send({ action: 'assign_module', module: 'pharmacy', role: 'receptionist' });
      expect(assign.body.data).toMatchObject({ allowed: false, reason: 'MODULE_READ_ONLY' });

      // Viewing the old data is still allowed, writing is not
      const viewOnly = await request(app).post(`${API}/hospitals/${hospitalId}/entitlements/check`).set(auth())
        .send({ action: 'grant_user_access', permissions: { lab: ['view', 'export'] } });
      expect(viewOnly.body.data.allowed).toBe(true);
      const write = await request(app).post(`${API}/hospitals/${hospitalId}/entitlements/check`).set(auth())
        .send({ action: 'grant_user_access', permissions: { lab: ['create'] } });
      expect(write.body.data).toMatchObject({ allowed: false, reason: 'MODULE_READ_ONLY' });

      // Upgrading back makes them writable again
      await request(app).patch(`${API}/hospitals/${hospitalId}/plan`).set(auth())
        .send({ planId: bigPlanId, billingCycle: 'monthly' }).expect(200);
      const after = await request(app).get(`${API}/hospitals/${hospitalId}/entitlements`).set(auth());
      expect(after.body.data.readOnlyModules).toEqual([]);
    });

    it('modules tab cannot drop live_tracking while the feature is on', async () => {
      const plan = await makePlan({
        modules: [...BASE_MODULES, 'marketing', 'live_tracking'], accessFeatures: ['web_portal', 'live_tracking'],
      });
      planIds.push(plan.id);
      const h = await makeHospital(plan.id, [...BASE_MODULES, 'marketing', 'live_tracking'], { access_features: ['web_portal', 'live_tracking'] });
      hospitalIds.push(h.id);
      const res = await request(app).patch(`${API}/hospitals/${h.id}/modules`).set(auth())
        .send({ enabledModules: [...BASE_MODULES, 'marketing'] });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/live_tracking/);
    });
  });

  describe('entitlement checks', () => {
    let hospitalId: string;

    beforeAll(async () => {
      const plan = await makePlan({ modules: [...BASE_MODULES, 'ipd', 'nursing', 'housekeeping'], maxUsers: 10, roleUserCaps: { doctor: 10 } });
      planIds.push(plan.id);
      const h = await makeHospital(plan.id, [...BASE_MODULES, 'ipd', 'nursing', 'housekeeping'], {
        max_users: 10, role_user_caps: { doctor: 10 }, access_features: ['web_portal'], unlimited_users: false,
      });
      hospitalId = h.id;
      hospitalIds.push(h.id);
    });

    const check = (body: Record<string, unknown>) =>
      request(app).post(`${API}/hospitals/${hospitalId}/entitlements/check`).set(auth()).send(body);

    it('refuses a user for a role whose modules are not in the package (rule 4)', async () => {
      const res = await check({ action: 'create_user', role: 'pharmacist' });
      expect(res.body.data).toMatchObject({ allowed: false, reason: 'ROLE_NOT_AVAILABLE' });
      const nurse = await check({ action: 'create_user', role: 'nurse' });
      expect(nurse.body.data.allowed).toBe(true);
    });

    it('clinical writing as extra access needs a council registration number (rule 15)', async () => {
      const without = await check({ action: 'grant_user_access', userId: 'u1', permissions: { nursing: ['view', 'create'] } });
      expect(without.body.data).toMatchObject({ allowed: false, reason: 'COUNCIL_REGISTRATION_REQUIRED' });
      const withReg = await check({
        action: 'grant_user_access', userId: 'u1', permissions: { nursing: ['view', 'create'] }, councilRegistrationNumber: 'TSNC-12345',
      });
      expect(withReg.body.data.allowed).toBe(true);
      const viewOnly = await check({ action: 'grant_user_access', userId: 'u1', permissions: { ipd: ['view'] } });
      expect(viewOnly.body.data.allowed).toBe(true);
      const outside = await check({ action: 'grant_user_access', userId: 'u1', permissions: { pharmacy: ['view'] } });
      expect(outside.body.data).toMatchObject({ allowed: false, reason: 'MODULE_NOT_IN_PACKAGE' });

      const refusals = await prisma.auditLog.count({ where: { hospitalId, action: 'ENTITLEMENT_REFUSED' } });
      expect(refusals).toBeGreaterThanOrEqual(2);
    });

    it('requires module / feature / permissions for their actions', async () => {
      expect((await check({ action: 'assign_module' })).status).toBe(400);
      expect((await check({ action: 'enable_feature' })).status).toBe(400);
      expect((await check({ action: 'grant_user_access' })).status).toBe(400);
    });

    it('emails HOSPITAL_NEAR_LIMIT once a day per limit at 90 percent (rule 12)', async () => {
      // 9 active users of 10: the next one takes the hospital to 100 percent
      for (let i = 0; i < 9; i++) userIds.push((await createUser('hospital_admin', { hospitalId })).id);
      (sendTemplatedEmail as jest.Mock).mockClear();

      await check({ action: 'create_user', role: 'doctor' });
      await check({ action: 'create_user', role: 'doctor' });

      const notified = await prisma.auditLog.findMany({ where: { hospitalId, action: 'hospital.near_limit_notified' } });
      expect(notified.map((n) => (n.newValues as { limitType: string }).limitType)).toEqual(['users']);
      const calls = (sendTemplatedEmail as jest.Mock).mock.calls.filter((c) => c[0] === 'HOSPITAL_NEAR_LIMIT');
      const superAdmins = await prisma.user.count({ where: { role: 'super_admin', status: 'active' } });
      expect(calls.length).toBe(superAdmins);
    });
  });

  describe('masters', () => {
    it('a drug schedule must be an active drug_schedule master code; "none" and no schedule are fine', async () => {
      const ensured =
        (await prisma.masterItem.findFirst({ where: { masterType: 'drug_schedule', code: 'H1', hospitalId: null } })) ??
        (await prisma.masterItem.create({
          data: { masterType: 'drug_schedule', code: 'H1', name: 'Schedule H1', data: { prescription_required: true, register_required: true } },
        }));
      const created: string[] = [];
      const post = (code: string, schedule?: string) => request(app).post(`${API}/masters/drug`).set(auth())
        .send({ code, name: `Drug ${code}`, data: { ...(schedule && { schedule }) } });

      const bad = await prisma.masterItem.findFirst({ where: { masterType: 'drug_schedule', code: 'G' } });
      if (bad) await prisma.masterItem.update({ where: { id: bad.id }, data: { status: 'inactive' } });
      try {
        const refused = await post(`VGD${uniq()}`, 'G');
        expect(refused.status).toBe(400);
        expect(refused.body.message).toMatch(/drug_schedule/);
        for (const schedule of ['H1', 'none', undefined]) {
          const res = await post(`VGD${uniq()}`, schedule);
          expect(res.status).toBe(201);
          created.push(res.body.data.id);
        }
      } finally {
        if (bad) await prisma.masterItem.update({ where: { id: bad.id }, data: { status: bad.status } });
        await prisma.masterItem.deleteMany({ where: { id: { in: created } } });
        void ensured;
      }
    });

    it('inspection checklist items survive Excel export and re-import', async () => {
      const code = `VGCHK${uniq()}`.toUpperCase();
      const items = [{ question: 'Fire extinguishers serviced', expected: 'yes', weight: 10 }, { question: 'Exit signs lit', weight: 5 }];
      const created = await request(app).post(`${API}/masters/inspection_checklist`).set(auth())
        .send({ code, name: 'Fire checklist', data: { authority: 'fire_safety', items, pass_score: 70 } });
      expect(created.status).toBe(201);
      try {
        const buffer = await exportMasterItems('inspection_checklist');
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(buffer as unknown as ArrayBuffer);
        const ws = wb.worksheets[0];
        // Keep only the header and our row, upper-case the authority to check it is normalised
        const header = (ws.getRow(1).values as unknown[]).map(String);
        const authorityCol = header.findIndex((h) => h === 'Authority');
        ws.eachRow((row, n) => {
          if (n > 1 && row.getCell(1).text !== code) ws.spliceRows(n, 1);
        });
        let ourRow = 0;
        ws.eachRow((row, n) => { if (row.getCell(1).text === code) ourRow = n; });
        ws.getRow(ourRow).getCell(authorityCol).value = 'FIRE_SAFETY';
        const out = Buffer.from(await wb.xlsx.writeBuffer());

        const result = await validateImport('inspection_checklist', out, userIds[0]);
        const row = result.tempData.find((r) => r.code === code) as { data: { items: unknown; authority: string } };
        expect(row).toBeDefined();
        expect(row.data.authority).toBe('fire_safety');
        expect(row.data.items).toEqual(items);
      } finally {
        await prisma.masterItem.deleteMany({ where: { masterType: 'inspection_checklist', code } });
      }
    });

    it('GET /lookups lists the access features', async () => {
      const res = await request(app).get(`${API}/lookups`).set(auth());
      expect(res.body.data.access_features).toEqual(['web_portal', 'doctor_app', 'patient_app', 'live_tracking', 'api_access']);
    });
  });

  describe('role template V2 defaults (rule 17)', () => {
    const caps = (code: string) => getRoleTemplateByCode(code)?.capabilities ?? [];

    it('billing: receptionist bills and keeps the counter ledger; accounts verifies and keeps the main ledger', () => {
      expect(caps('receptionist')).toEqual(expect.arrayContaining(['opd_billing', 'ipd_billing', 'lab_billing', 'radiology_billing', 'counter_cash_ledger']));
      expect(caps('accounts')).toEqual(expect.arrayContaining(['receptionist_billing_verify', 'main_cash_ledger', 'deposits', 'payments', 'bank_deposits']));
      expect(caps('accounts')).not.toContain('counter_cash_ledger');
      expect(caps('receptionist')).not.toContain('main_cash_ledger');
      // verify = approve, flag back = edit on billing
      expect(getRoleTemplateByCode('accounts')?.permissions.billing).toEqual(expect.arrayContaining(['approve', 'edit']));
    });

    it('pharmacy, module access, inspections and live tracking go to their owners', () => {
      expect(caps('pharmacist')).toEqual(['inhouse_pharmacy', 'otc_sales', 'stock_entry']);
      expect(caps('hospital_admin')).toEqual(expect.arrayContaining(['module_access', 'custom_roles', 'user_extra_access', 'inspections']));
      expect(getRoleTemplateByCode('hospital_admin')?.permissions.inspections).toBeDefined();
      expect(caps('marketing_manager')).toEqual(expect.arrayContaining(['live_tracking_map', 'live_tracking_own']));
      for (const exec of ['pro', 'referral_coordinator', 'camp_coordinator']) expect(caps(exec)).toEqual(['live_tracking_own']);
    });

    it('clinical roles require a council registration; front desk roles do not', () => {
      for (const t of ALL_ROLE_TEMPLATES) {
        const root = t.parentRoleCode ?? t.roleCode;
        if (['doctor', 'nurse', 'pharmacist'].includes(root)) expect(t.requiresCouncilRegistration).toBe(true);
        if (['receptionist', 'accounts', 'marketing', 'it', 'hr', 'manager_on_duty'].includes(root)) expect(t.requiresCouncilRegistration).toBe(false);
      }
    });

    it('GET /role-templates returns capabilities and requiresCouncilRegistration', async () => {
      const res = await request(app).get(`${API}/role-templates/receptionist`).set(auth());
      expect(res.status).toBe(200);
      const body = res.body.data;
      expect(body.capabilities).toEqual(expect.arrayContaining(['counter_cash_ledger']));
      expect(body.requiresCouncilRegistration).toBe(false);
    });
  });

  describe('dashboard', () => {
    it('counts per-hospital access feature overrides and suggests an upgrade plan', async () => {
      const plan = await makePlan({ modules: BASE_MODULES, maxUsers: 2, accessFeatures: ['web_portal'] });
      const bigger = await makePlan({ modules: [...BASE_MODULES, 'lab'], maxUsers: 50, priceMonthly: 1 });
      planIds.push(plan.id, bigger.id);
      const h = await makeHospital(plan.id, BASE_MODULES, { max_users: 2, access_features: ['web_portal', 'api_access'] });
      hospitalIds.push(h.id);
      for (let i = 0; i < 2; i++) userIds.push((await createUser('hospital_admin', { hospitalId: h.id })).id);

      const before = await prisma.hospital.count({ where: { status: { not: 'terminated' } } });
      const res = await request(app).get(`${API}/dashboard`).set(auth());
      expect(res.status).toBe(200);
      expect(res.body.data.charts.accessFeatureAdoption.api_access.count).toBeGreaterThanOrEqual(1);
      expect(before).toBeGreaterThan(0);
      const near = res.body.data.lists.nearCapacity.find((x: { id: string }) => x.id === h.id);
      expect(near).toBeDefined();
      expect(near.suggestedPlan).toMatchObject({ id: expect.any(String) });
      expect(near.suggestedPlan.id).not.toBe(plan.id);
    });
  });
});
