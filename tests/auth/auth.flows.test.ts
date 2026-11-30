jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import { API, app, prisma, request, createUser, login, cleanup, PASSWORD } from '../helpers';
import { sendTemplatedEmail } from '../helpers/mailerMock';

const NEW_PASSWORD = 'NewValid#2026';

describe('Auth flows (spec 3)', () => {
  const userIds: string[] = [];
  afterAll(async () => {
    await cleanup({ userIds });
    await prisma.$disconnect();
  });

  it('locks the account after 5 failed logins and refuses the right password while locked', async () => {
    const user = await createUser('super_admin');
    userIds.push(user.id);

    for (let i = 0; i < 4; i++) {
      const res = await request(app).post(`${API}/auth/login`).send({ emailOrMobile: user.email, password: 'Wrong#Pass1' });
      expect(res.body.code).toBe('INVALID_CREDENTIALS');
    }
    const fifth = await request(app).post(`${API}/auth/login`).send({ emailOrMobile: user.email, password: 'Wrong#Pass1' });
    expect(fifth.body.code).toBe('ACCOUNT_LOCKED');

    const locked = await request(app).post(`${API}/auth/login`).send({ emailOrMobile: user.email, password: PASSWORD });
    expect(locked.status).toBe(401);
    expect(locked.body.code).toBe('ACCOUNT_LOCKED');

    const audit = await prisma.auditLog.findFirst({ where: { userId: user.id, action: 'auth.account_locked' } });
    expect(audit).not.toBeNull();
  });

  it('logs in with mobile number as well as email', async () => {
    const user = await createUser('super_admin');
    userIds.push(user.id);
    const { token } = await login(user.mobile);
    expect(token).toBeTruthy();
  });

  it('forgot password → temporary password login → forced change → normal access', async () => {
    const user = await createUser('super_admin');
    userIds.push(user.id);
    (sendTemplatedEmail as jest.Mock).mockClear();

    // Same generic response for real and unknown accounts
    const real = await request(app).post(`${API}/auth/forgot-password`).send({ emailOrMobile: user.mobile });
    const fake = await request(app).post(`${API}/auth/forgot-password`).send({ emailOrMobile: '9000000001' });
    expect(real.status).toBe(200);
    expect(fake.status).toBe(200);
    const shape = /^If an account exists, a temporary password has been sent to the registered email \(\w•+@[\w.]+\)\. Hospital admin accounts receive it once the platform team approves the request\.$/;
    expect(real.body.message).toMatch(shape);
    expect(fake.body.message).toMatch(shape);
    expect(JSON.stringify(real.body)).not.toContain(user.email);

    // The email went to the registered address with the TEMP_PASSWORD template
    const call = (sendTemplatedEmail as jest.Mock).mock.calls.find((c) => c[0] === 'TEMP_PASSWORD');
    expect(call?.[1]).toBe(user.email);
    const tempPassword = call?.[2].temp_password as string;
    expect(tempPassword).toHaveLength(10);

    // Old password still works until the temporary one is used
    expect((await login(user.email)).token).toBeTruthy();

    const tempLogin = await login(user.email, tempPassword);
    expect(tempLogin.body.data).toMatchObject({ mustChangePassword: true });

    // Everything except change-password, GET /me and logout is blocked
    const blocked = await request(app).get(`${API}/dashboard`).set('Authorization', `Bearer ${tempLogin.token}`);
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    const me = await request(app).get(`${API}/auth/me`).set('Authorization', `Bearer ${tempLogin.token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.permissions).toMatchObject({ dashboard: 'full', settings: 'full' });
    expect(me.body.data.passwordHash).toBeUndefined();

    // The old password stopped working once the temporary password was used
    expect((await login(user.email)).token).toBe('');

    const change = await request(app)
      .post(`${API}/auth/change-password`)
      .set('Authorization', `Bearer ${tempLogin.token}`)
      .set('Cookie', tempLogin.cookie)
      .send({ currentPassword: tempPassword, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });
    expect(change.status).toBe(200);

    const after = await request(app).get(`${API}/dashboard`).set('Authorization', `Bearer ${tempLogin.token}`);
    expect(after.status).toBe(200);
    expect((await login(user.email, NEW_PASSWORD)).token).toBeTruthy();

    const actions = (await prisma.auditLog.findMany({ where: { userId: user.id }, select: { action: true } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['auth.password_reset_requested', 'auth.temp_password_used', 'auth.password_changed']));
  });

  it('rejects a weak new password', async () => {
    const user = await createUser('super_admin');
    userIds.push(user.id);
    const { token } = await login(user.email);
    const res = await request(app).post(`${API}/auth/change-password`).set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: PASSWORD, newPassword: 'weakpass', confirmPassword: 'weakpass' });
    expect(res.status).toBe(400);
  });

  it('rotates the refresh token and revokes every session when an old one is reused', async () => {
    const user = await createUser('super_admin');
    userIds.push(user.id);
    const { cookie } = await login(user.email);

    const first = await request(app).post(`${API}/auth/refresh`).set('Cookie', cookie);
    expect(first.status).toBe(200);
    expect(first.body.data.accessToken).toBeTruthy();
    const rotated = ([] as string[]).concat(first.headers['set-cookie'] ?? []).find((c) => c.startsWith('refresh_token='))!.split(';')[0];
    expect(rotated).not.toBe(cookie);

    // Reusing the old token is treated as theft
    const reuse = await request(app).post(`${API}/auth/refresh`).set('Cookie', cookie);
    expect(reuse.status).toBe(401);
    const stillValid = await request(app).post(`${API}/auth/refresh`).set('Cookie', rotated);
    expect(stillValid.status).toBe(401);
    expect(await prisma.refreshToken.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);
  });

  it('logout revokes the current session', async () => {
    const user = await createUser('super_admin');
    userIds.push(user.id);
    const { token, cookie } = await login(user.email);

    const out = await request(app).post(`${API}/auth/logout`).set('Authorization', `Bearer ${token}`).set('Cookie', cookie);
    expect(out.status).toBe(200);
    const refresh = await request(app).post(`${API}/auth/refresh`).set('Cookie', cookie);
    expect(refresh.status).toBe(401);
  });

  it('logout-all revokes every session', async () => {
    const user = await createUser('super_admin');
    userIds.push(user.id);
    const a = await login(user.email);
    await login(user.email);
    const res = await request(app).post(`${API}/auth/logout-all`).set('Authorization', `Bearer ${a.token}`);
    expect(res.status).toBe(200);
    expect(await prisma.refreshToken.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);
  });
});
