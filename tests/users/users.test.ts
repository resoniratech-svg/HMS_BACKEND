jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import { API, app, prisma, request, loginAs, createUser, login, cleanup, createPlan, createHospital, PASSWORD } from '../helpers';
import { sendTemplatedEmail } from '../helpers/mailerMock';

describe('Platform users (spec 12)', () => {
  let token: string;
  let me: { id: string };
  const userIds: string[] = [];

  beforeAll(async () => {
    const a = await loginAs('super_admin');
    token = a.token;
    me = a.user;
    userIds.push(a.user.id);
  });
  afterAll(async () => {
    await cleanup({ userIds });
    await prisma.$disconnect();
  });

  const call = (method: 'get' | 'post' | 'patch', path: string, body?: Record<string, unknown>) =>
    request(app)[method](`${API}${path}`).set('Authorization', `Bearer ${token}`).send(body ?? {});

  it('shows locked users as locked and filters by it', async () => {
    const u = await createUser('platform_finance');
    userIds.push(u.id);
    await prisma.user.update({ where: { id: u.id }, data: { lockedUntil: new Date(Date.now() + 600000) } });
    const locked = await call('get', `/users?status=locked&search=${u.email}`);
    expect(locked.body.data.total).toBe(1);
    expect(locked.body.data.data[0].displayStatus).toBe('locked');
    const active = await call('get', `/users?status=active&search=${u.email}`);
    expect(active.body.data.total).toBe(0);

    expect((await call('post', `/users/${u.id}/unlock`)).status).toBe(200);
    expect((await call('get', `/users/${u.id}`)).body.data.displayStatus).toBe('active');
  });

  it('edits email with uniqueness; cannot change own role or deactivate self', async () => {
    const u = await createUser('support_engineer');
    const other = await createUser('support_engineer');
    userIds.push(u.id, other.id);
    expect((await call('patch', `/users/${u.id}`, { email: other.email.toUpperCase() })).status).toBe(409);
    expect((await call('patch', `/users/${u.id}`, { email: `new.${u.email}` })).status).toBe(200);
    expect((await call('patch', `/users/${me.id}`, { role: 'platform_finance' })).status).toBe(422);
    expect((await call('patch', `/users/${me.id}/status`, { status: 'inactive' })).status).toBe(422);
  });

  it('only acts on platform users: hospital admins and unknown ids are 404', async () => {
    const plan = await createPlan();
    const h = await createHospital(plan.id);
    const admin = await createUser('hospital_admin', { hospitalId: h.id });
    for (const [m, p] of [['patch', `/users/${admin.id}/status`], ['post', `/users/${admin.id}/logout-all`], ['post', `/users/${admin.id}/unlock`], ['patch', `/users/00000000-0000-0000-0000-000000000000/status`]] as const) {
      expect((await call(m, p, { status: 'inactive' })).status).toBe(404);
    }
    await cleanup({ hospitalIds: [h.id], planIds: [plan.id] });
  });

  it('deactivating signs the user out everywhere', async () => {
    const u = await createUser('support_engineer');
    userIds.push(u.id);
    const { cookie } = await login(u.email);
    expect((await call('patch', `/users/${u.id}/status`, { status: 'inactive' })).status).toBe(200);
    expect(await prisma.refreshToken.count({ where: { userId: u.id, revokedAt: null } })).toBe(0);
    expect((await request(app).post(`${API}/auth/refresh`).set('Cookie', cookie)).status).toBe(401);
  });

  it('reset password works like forgot password: old password still works until the temp one is used', async () => {
    const u = await createUser('support_engineer');
    userIds.push(u.id);
    (sendTemplatedEmail as jest.Mock).mockClear();
    const res = await call('post', `/users/${u.id}/reset-password`);
    expect(res.body.data.emailSent).toBe(true);
    const temp = (sendTemplatedEmail as jest.Mock).mock.calls.find((c) => c[0] === 'TEMP_PASSWORD')![2].temp_password as string;

    const old = await login(u.email, PASSWORD);
    expect(old.body.data).toMatchObject({ mustChangePassword: false });
    const viaTemp = await login(u.email, temp);
    expect(viaTemp.body.data).toMatchObject({ mustChangePassword: true });
  });

  it('create returns emailSent so a failed welcome email is visible', async () => {
    (sendTemplatedEmail as jest.Mock).mockResolvedValueOnce(false);
    const res = await call('post', '/users', { name: 'New Finance', email: `nf.${Date.now()}@test.local`, mobile: `8${String(Date.now()).slice(-9)}`, role: 'platform_finance' });
    expect(res.status).toBe(201);
    userIds.push(res.body.data.id);
    expect(res.body.data.emailSent).toBe(false);
  });
});
