// Nurse router authorization (PART T2): per-route 'nursing' / area module and action, package and role checks.
jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));

import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture } from '../../helpers/nurseHttpFixture';
import { nurseModuleAction } from '../../../src/modules/hospital/nurse/common/nurseAuthorize';

describe('nurseModuleAction mapping', () => {
  test.each([
    ['GET', '/encounters/e1/vitals', 'nursing', 'view'],
    ['POST', '/encounters/e1/vitals', 'nursing', 'create'],
    ['PATCH', '/transfusions/a1', 'nursing', 'edit'],
    ['GET', '/reports/mar-compliance', 'nursing', 'print'],
    ['GET', '/encounters/e1/prints/mar', 'nursing', 'print'],
    ['GET', '/downtime/ward-list', 'nursing', 'print'],
    ['POST', '/downtime/back-entry', 'nursing', 'create'],
    ['POST', '/indents/i1/approve', 'nursing', 'approve'],
    ['POST', '/incidents/i1/review', 'nursing', 'view'],
    ['PATCH', '/incidents/i1/review', 'nursing', 'view'],
    ['POST', '/assignments', 'nursing', 'view'],
    ['PATCH', '/assignments/a1/end', 'nursing', 'view'],
    ['POST', '/staffing/absent', 'nursing', 'view'],
    ['POST', '/auth/confirm', 'nursing', 'view'],
    ['POST', '/surgeries/s1/preop-checklist', 'nursing', 'create'],
    ['POST', '/surgeries/s1/ot/sign-in', 'ot', 'create'],
    ['POST', '/surgeries/s1/recovery', 'ot', 'create'],
    ['GET', '/ot/today', 'ot', 'view'],
    ['GET', '/icu/chart/e1', 'icu_nicu', 'view'],
    ['POST', '/nicu/chart/e1', 'icu_nicu', 'create'],
    ['POST', '/emergency/e1/triage', 'emergency', 'create'],
    ['GET', '/emergency/crash-cart/inspections', 'emergency', 'view'],
    ['POST', '/encounters/e1/code-blue', 'nursing', 'create'],
  ])('%s %s -> %s:%s', (method, path, moduleKey, action) => {
    expect(nurseModuleAction(method, path)).toEqual({ moduleKey, action });
  });
});

describe('Nurse router authorization over HTTP', () => {
  let ctx: NurseFixture;

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
    await ctx.makeUser('admin', 'hospital_admin', 'hospital_admin', { credentialDays: null });
  });
  afterAll(async () => ctx.cleanup());

  // The fixture gives nurses the generic 'nurse' role; these tests need the specific role templates
  async function useRole(key: string, roleCode: string) {
    const role = await prisma.role.findFirstOrThrow({ where: { hospitalId: ctx.hospitalId, baseRoleCode: roleCode } });
    await prisma.user.update({ where: { id: ctx.users[key].id }, data: { roleId: role.id } });
  }

  test('ward nurse can view her patient vitals (nursing:view)', async () => {
    const res = await ctx.api.get(`/encounters/${ctx.encounter.id}/vitals`, 'nurseA');
    expect(res.status).toBe(200);
  });

  test('generic nurse role reaches area routes when the package has the module (access is per roster)', async () => {
    const res = await ctx.api.get(`/icu/chart/${ctx.encounter.id}`, 'nurseA');
    expect(res.status).not.toBe(403);
  });

  test('staff nurse cannot approve an indent (nursing:approve)', async () => {
    await useRole('nurseB', 'staff_nurse_ward');
    const res = await ctx.api.post(`/indents/00000000-0000-0000-0000-000000000000/approve`, 'nurseB', {});
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/"approve"/);
  });

  test('charge nurse passes the approve permission (reaches the service)', async () => {
    const res = await ctx.api.post(`/indents/00000000-0000-0000-0000-000000000000/approve`, 'charge', {});
    expect(res.status).not.toBe(403);
  });

  test('hospital admin without a council registration can still manage assignments', async () => {
    const res = await ctx.api.post('/assignments', 'admin', {});
    expect(res.body.code).not.toBe('CREDENTIAL_INVALID');
    expect(res.status).not.toBe(403);
  });

});

describe('Hospital package without an area module', () => {
  let ctx: NurseFixture;

  beforeAll(async () => {
    ctx = await createNurseHttpFixture({ enabledModules: ['dashboard', 'registration', 'opd', 'ipd', 'billing', 'pharmacy', 'reports', 'settings', 'nursing'] });
  });
  afterAll(async () => ctx.cleanup());

  test.each([
    ['ot', '/surgeries/00000000-0000-0000-0000-000000000000/ot/sign-in', 'post'],
    ['icu_nicu', '/icu/chart/00000000-0000-0000-0000-000000000000', 'get'],
    ['emergency', '/emergency/crash-cart/inspections', 'get'],
  ])('%s route is refused when the package lacks it', async (moduleKey, path, method) => {
    const res = method === 'get' ? await ctx.api.get(path, 'nurseA') : await ctx.api.post(path, 'nurseA', {});
    expect(res.status).toBe(403);
    expect(res.body.message).toContain(`"${moduleKey}" is not included`);
  });

  test('ward routes still work', async () => {
    const res = await ctx.api.get(`/encounters/${ctx.encounter.id}/vitals`, 'nurseA');
    expect(res.status).toBe(200);
  });
});

describe('Hospital package without the nursing module', () => {
  let ctx: NurseFixture;

  beforeAll(async () => {
    ctx = await createNurseHttpFixture({ enabledModules: ['dashboard', 'registration', 'opd', 'ipd', 'billing', 'pharmacy', 'reports', 'settings'] });
  });
  afterAll(async () => ctx.cleanup());

  test('every nurse route is refused with 403', async () => {
    const res = await ctx.api.get(`/encounters/${ctx.encounter.id}/vitals`, 'nurseA');
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/module "nursing" is not included/i);
  });
});
