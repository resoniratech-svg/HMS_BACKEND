jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import { API, app, prisma, request, loginAs, createPlan, createHospital, createUser, cleanup, uniq, randomMobile } from '../helpers';
import { sendTemplatedEmail, isSmtpConfigured } from '../helpers/mailerMock';

function hospitalBody(planId: string, overrides: Record<string, unknown> = {}) {
  const tag = uniq();
  return {
    name: `Sunrise Clinic ${tag}`,
    legalName: `Sunrise Clinic ${tag} Pvt Ltd`,
    hospitalType: 'clinic',
    email: `sunrise.${tag}@test.local`,
    phone: randomMobile(),
    addressLine1: '12 MG Road',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500001',
    subdomain: `sunrise-${tag}`,
    planId,
    billingCycle: 'monthly',
    startAsTrial: true,
    adminName: 'Dr Admin',
    adminEmail: `admin.${tag}@test.local`,
    adminMobile: randomMobile(),
    ...overrides,
  };
}

describe('Hospitals (spec 5)', () => {
  let token: string;
  const userIds: string[] = [];
  const hospitalIds: string[] = [];
  const planIds: string[] = [];
  let planId: string;

  beforeAll(async () => {
    const admin = await loginAs('super_admin');
    token = admin.token;
    userIds.push(admin.user.id);
    const plan = await createPlan({ trialDays: 14 });
    planId = plan.id;
    planIds.push(plan.id);
  });

  afterAll(async () => {
    await cleanup({ hospitalIds, userIds, planIds });
    await prisma.$disconnect();
  });

  it('creates the hospital and its first Admin in one go, then emails the Admin', async () => {
    (sendTemplatedEmail as jest.Mock).mockClear();
    const body = hospitalBody(planId);
    const res = await request(app).post(`${API}/hospitals`).set('Authorization', `Bearer ${token}`).send(body);
    expect(res.status).toBe(201);
    const id = (res.body.data.id ?? res.body.data.hospital?.id) as string;
    hospitalIds.push(id);

    const hospital = await prisma.hospital.findUniqueOrThrow({ where: { id } });
    expect(hospital.code).toMatch(/^HSP\d{4,}$/);
    expect(hospital.status).toBe('trial');
    // 13-role model: core modules (registration, opd, billing, reports) are always enabled
    expect([...hospital.enabledModules].sort()).toEqual(['billing', 'opd', 'registration', 'reports']);
    expect(hospital.trialEndsAt).not.toBeNull();

    const admin = await prisma.user.findFirstOrThrow({ where: { hospitalId: id } });
    expect(admin.role).toBe('hospital_admin');
    expect(admin.email).toBe(body.adminEmail);
    expect(admin.mustChangePassword).toBe(true);

    const welcome = (sendTemplatedEmail as jest.Mock).mock.calls.find((c) => c[0] === 'HOSPITAL_ADMIN_WELCOME');
    expect(welcome?.[1]).toBe(body.adminEmail);
  });

  it('rolls back the hospital when creating the Admin fails', async () => {
    const existing = await createUser('support_engineer');
    userIds.push(existing.id);
    const body = hospitalBody(planId, { adminMobile: existing.mobile }); // duplicate mobile → admin insert fails
    const res = await request(app).post(`${API}/hospitals`).set('Authorization', `Bearer ${token}`).send(body);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await prisma.hospital.count({ where: { subdomain: body.subdomain } })).toBe(0);
  });

  it('is blocked until SMTP has been tested', async () => {
    (isSmtpConfigured as jest.Mock).mockResolvedValueOnce(false);
    const res = await request(app).post(`${API}/hospitals`).set('Authorization', `Bearer ${token}`).send(hospitalBody(planId));
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('SMTP_NOT_CONFIGURED');
  });

  it('rejects a duplicate subdomain', async () => {
    const h = await createHospital(planId);
    hospitalIds.push(h.id);
    const check = await request(app).get(`${API}/hospitals/check-subdomain?value=${h.subdomain}`).set('Authorization', `Bearer ${token}`);
    expect(check.status).toBe(200);
    expect(JSON.stringify(check.body.data)).toContain('false');
    const res = await request(app).post(`${API}/hospitals`).set('Authorization', `Bearer ${token}`).send(hospitalBody(planId, { subdomain: h.subdomain }));
    expect(res.status).toBe(409);
  });

  it('requires a subscription start date when not starting as a trial', async () => {
    const res = await request(app).post(`${API}/hospitals`).set('Authorization', `Bearer ${token}`)
      .send(hospitalBody(planId, { startAsTrial: false }));
    expect(res.status).toBe(400);
    expect(res.body.details.subscriptionStartDate).toBeDefined();
  });

  it('rejects a duplicate admin mobile with 409', async () => {
    const existing = await createUser('platform_finance');
    userIds.push(existing.id);
    const res = await request(app).post(`${API}/hospitals`).set('Authorization', `Bearer ${token}`)
      .send(hospitalBody(planId, { adminMobile: existing.mobile }));
    expect(res.status).toBe(409);
  });

  it('detail shows usage against limits and the plan modules', async () => {
    const h = await createHospital(planId);
    hospitalIds.push(h.id);
    await createUser('hospital_admin', { hospitalId: h.id });
    const res = await request(app).get(`${API}/hospitals/${h.id}`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.usage.users).toEqual({ used: 1, limit: 10 });
    expect(res.body.data.usage.beds.limit).toBe(20);
    expect(res.body.data.planModules).toEqual(['registration', 'billing', 'opd', 'reports']);
  });

  it('list shows the admin email; edit can change the hospital email', async () => {
    const h = await createHospital(planId);
    hospitalIds.push(h.id);
    const admin = await createUser('hospital_admin', { hospitalId: h.id });
    const list = await request(app).get(`${API}/hospitals?search=${h.code}`).set('Authorization', `Bearer ${token}`);
    expect(list.body.data.data[0].adminEmail).toBe(admin.email);

    const email = `changed.${h.code.toLowerCase()}@test.local`;
    const edit = await request(app).patch(`${API}/hospitals/${h.id}`).set('Authorization', `Bearer ${token}`).send({ email });
    expect(edit.status).toBe(200);
    expect((await prisma.hospital.findUniqueOrThrow({ where: { id: h.id } })).email).toBe(email);
  });

  it('modules: save overrides, then reset to plan; changing plan brings the new plan modules', async () => {
    const h = await createHospital(planId);
    hospitalIds.push(h.id);
    const save = await request(app).patch(`${API}/hospitals/${h.id}/modules`).set('Authorization', `Bearer ${token}`)
      .send({ enabledModules: ['registration', 'opd', 'billing', 'reports', 'lab'] });
    expect(save.status).toBe(200);
    // core modules cannot be switched off
    const noCore = await request(app).patch(`${API}/hospitals/${h.id}/modules`).set('Authorization', `Bearer ${token}`)
      .send({ enabledModules: ['registration', 'lab'] });
    expect(noCore.status).toBe(400);
    const bad = await request(app).patch(`${API}/hospitals/${h.id}/modules`).set('Authorization', `Bearer ${token}`)
      .send({ enabledModules: ['not_a_module'] });
    expect(bad.status).toBe(400);
    const reset = await request(app).patch(`${API}/hospitals/${h.id}/modules`).set('Authorization', `Bearer ${token}`).send({ resetToPlan: true });
    expect([...reset.body.data.enabledModules].sort()).toEqual(['billing', 'opd', 'registration', 'reports']);

    const other = await createPlan();
    planIds.push(other.id);
    await prisma.plan.update({ where: { id: other.id }, data: { modules: ['registration', 'opd', 'billing', 'reports', 'ipd', 'nursing', 'housekeeping'] } });
    const change = await request(app).patch(`${API}/hospitals/${h.id}/plan`).set('Authorization', `Bearer ${token}`)
      .send({ planId: other.id, billingCycle: 'yearly', overrides: { maxUsers: 50 } });
    expect(change.status).toBe(200);
    const after = await prisma.hospital.findUniqueOrThrow({ where: { id: h.id } });
    expect([...after.enabledModules].sort()).toEqual(['billing', 'housekeeping', 'ipd', 'nursing', 'opd', 'registration', 'reports']);
    expect((after.limits as Record<string, number>).max_users).toBe(50);
    expect(after.billingCycle).toBe('yearly');
  });

  it('deactivates a hospital admin but never the last active one', async () => {
    const h = await createHospital(planId);
    hospitalIds.push(h.id);
    const a1 = await createUser('hospital_admin', { hospitalId: h.id });
    const a2 = await createUser('hospital_admin', { hospitalId: h.id });
    const set = (id: string, status: string) =>
      request(app).patch(`${API}/hospitals/${h.id}/admins/${id}/status`).set('Authorization', `Bearer ${token}`).send({ status });
    expect((await set(a1.id, 'inactive')).status).toBe(200);
    const last = await set(a2.id, 'inactive');
    expect(last.status).toBe(422);
    expect(last.body.code).toBe('LAST_HOSPITAL_ADMIN');
    const login = await request(app).post(`${API}/auth/login`).send({ emailOrMobile: a1.email, password: 'ValidPass@1' });
    expect(login.status).toBe(401);
  });

  describe('status transitions (spec 5.4)', () => {
    const setStatus = (id: string, body: Record<string, unknown>) =>
      request(app).patch(`${API}/hospitals/${id}/status`).set('Authorization', `Bearer ${token}`).send(body);

    it('suspend needs a reason', async () => {
      const h = await createHospital(planId);
      hospitalIds.push(h.id);
      expect((await setStatus(h.id, { status: 'suspended' })).status).toBe(400);
      expect((await setStatus(h.id, { status: 'suspended', reason: 'Non-payment' })).status).toBe(200);
      expect((await prisma.hospital.findUniqueOrThrow({ where: { id: h.id } })).status).toBe('suspended');
    });

    it('active cannot be terminated directly', async () => {
      const h = await createHospital(planId);
      hospitalIds.push(h.id);
      const res = await setStatus(h.id, { status: 'terminated', reason: 'Closed', confirmCode: h.code });
      expect(res.status).toBe(422);
    });

    it('terminate needs the hospital code typed to confirm', async () => {
      const h = await createHospital(planId, { status: 'suspended' });
      hospitalIds.push(h.id);
      expect((await setStatus(h.id, { status: 'terminated', reason: 'Closed', confirmCode: 'WRONG' })).status).toBe(400);
      expect((await setStatus(h.id, { status: 'terminated', reason: 'Closed', confirmCode: h.code })).status).toBe(200);
      const after = await prisma.hospital.findUniqueOrThrow({ where: { id: h.id } });
      expect(after.status).toBe('terminated');
      expect(after.terminatedAt).not.toBeNull();
    });

    it('suspended can be reactivated, and the change is audited', async () => {
      const h = await createHospital(planId, { status: 'suspended' });
      hospitalIds.push(h.id);
      expect((await setStatus(h.id, { status: 'reactivated' })).status).toBe(200);
      expect((await prisma.hospital.findUniqueOrThrow({ where: { id: h.id } })).status).toBe('active');
      expect(await prisma.auditLog.count({ where: { entityId: h.id, action: 'hospital.active' } })).toBe(1);
    });

    it('admins of a suspended hospital cannot log in', async () => {
      const h = await createHospital(planId, { status: 'suspended' });
      hospitalIds.push(h.id);
      const admin = await createUser('hospital_admin', { hospitalId: h.id });
      const res = await request(app).post(`${API}/auth/login`).send({ emailOrMobile: admin.email, password: 'ValidPass@1' });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('HOSPITAL_SUSPENDED');
    });
  });
});
