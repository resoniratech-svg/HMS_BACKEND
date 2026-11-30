jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import { API, app, prisma, request, loginAs, createUser, login, cleanup, createPlan, createHospital, PASSWORD } from '../helpers';
import { sendTemplatedEmail } from '../helpers/mailerMock';
import { runTempPasswordCleanup } from '../../src/jobs/tempPasswordCleanup';

const NEW_PASSWORD = 'Brand#New2026';

describe('Hospital admin password requests (super admin approval)', () => {
  let saToken: string;
  let saId: string;
  let planId: string;
  let hospitalId: string;
  const userIds: string[] = [];

  beforeAll(async () => {
    const sa = await loginAs('super_admin');
    saToken = sa.token;
    saId = sa.user.id;
    userIds.push(sa.user.id);
    planId = (await createPlan()).id;
    hospitalId = (await createHospital(planId)).id;
  });
  afterAll(async () => {
    await prisma.passwordResetRequest.deleteMany({ where: { hospitalId } });
    await cleanup({ hospitalIds: [hospitalId], userIds, planIds: [planId] });
    await prisma.$disconnect();
  });

  const forgot = (emailOrMobile: string) => request(app).post(`${API}/auth/forgot-password`).send({ emailOrMobile });
  const sa = (method: 'get' | 'post', path: string, body?: Record<string, unknown>) =>
    request(app)[method](`${API}${path}`).set('Authorization', `Bearer ${saToken}`).send(body ?? {});

  it('forgot password → request on the dashboard → approve → admin logs in and sets a new password', async () => {
    const admin = await createUser('hospital_admin', { hospitalId });
    (sendTemplatedEmail as jest.Mock).mockClear();

    const res = await forgot(admin.mobile);
    expect(res.status).toBe(200);
    // No temporary password yet — only the super admins were notified
    expect((sendTemplatedEmail as jest.Mock).mock.calls.map((c) => c[0])).toEqual(expect.arrayContaining(['PASSWORD_RESET_REQUESTED']));
    expect((sendTemplatedEmail as jest.Mock).mock.calls.some((c) => c[0] === 'TEMP_PASSWORD')).toBe(false);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: admin.id } })).tempPasswordHash).toBeNull();

    // Asking again keeps a single pending request
    await forgot(admin.email);
    expect(await prisma.passwordResetRequest.count({ where: { userId: admin.id, status: 'pending' } })).toBe(1);

    const dash = await sa('get', '/dashboard');
    expect(dash.body.data.cards.pendingPasswordRequests).toBeGreaterThanOrEqual(1);
    const item = dash.body.data.lists.passwordRequests.find((r: { adminEmail: string }) => r.adminEmail === admin.email);
    expect(item).toBeDefined();

    (sendTemplatedEmail as jest.Mock).mockClear();
    const approved = await sa('post', `/password-requests/${item.id}/approve`);
    expect(approved.status).toBe(200);
    expect(approved.headers['cache-control']).toBe('no-store');
    const temp = approved.body.data.tempPassword as string;
    expect(temp).toHaveLength(10);
    expect(approved.body.data.emailSent).toBe(true);
    const mail = (sendTemplatedEmail as jest.Mock).mock.calls.find((c) => c[0] === 'TEMP_PASSWORD');
    expect(mail?.[1]).toBe(admin.email);
    expect(mail?.[2].temp_password).toBe(temp);

    // Approving twice is refused; the password is never written to the audit log
    expect((await sa('post', `/password-requests/${item.id}/approve`)).status).toBe(409);
    const auditRow = await prisma.auditLog.findFirstOrThrow({ where: { entityId: item.id, action: 'password_request.approved' } });
    expect(JSON.stringify({ ...auditRow, id: String(auditRow.id) })).not.toContain(temp);

    // Old password still works until the temporary one is used
    expect((await login(admin.email, PASSWORD)).token).toBeTruthy();
    const tempLogin = await login(admin.email, temp);
    // Shows the server's reply if the temporary password is ever refused
    expect(tempLogin.body).toMatchObject({ success: true });
    expect(tempLogin.body.data).toMatchObject({ mustChangePassword: true });
    const change = await request(app).post(`${API}/auth/change-password`).set('Authorization', `Bearer ${tempLogin.token}`)
      .send({ currentPassword: temp, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });
    expect(change.status).toBe(200);
    expect((await login(admin.email, NEW_PASSWORD)).token).toBeTruthy();
  });

  it('reject emails the admin with the reason and leaves the password unchanged', async () => {
    const admin = await createUser('hospital_admin', { hospitalId });
    await forgot(admin.email);
    const req = await prisma.passwordResetRequest.findFirstOrThrow({ where: { userId: admin.id, status: 'pending' } });

    expect((await sa('post', `/password-requests/${req.id}/reject`, {})).status).toBe(400);
    (sendTemplatedEmail as jest.Mock).mockClear();
    const res = await sa('post', `/password-requests/${req.id}/reject`, { reason: 'Please call support to verify' });
    expect(res.status).toBe(200);
    const mail = (sendTemplatedEmail as jest.Mock).mock.calls.find((c) => c[0] === 'PASSWORD_RESET_DECLINED');
    expect(mail?.[1]).toBe(admin.email);
    expect(mail?.[2].reason).toBe('Please call support to verify');
    expect((await login(admin.email, PASSWORD)).token).toBeTruthy();

    const list = await sa('get', `/password-requests?status=rejected&search=${encodeURIComponent(admin.email)}`);
    expect(list.body.data.total).toBe(1);
    expect(list.body.data.data[0].rejectReason).toBe('Please call support to verify');
  });

  it('super admins and platform staff still get the temporary password straight away', async () => {
    const staff = await createUser('support_engineer');
    userIds.push(staff.id);
    (sendTemplatedEmail as jest.Mock).mockClear();
    await forgot(staff.email);
    expect((sendTemplatedEmail as jest.Mock).mock.calls.some((c) => c[0] === 'TEMP_PASSWORD' && c[1] === staff.email)).toBe(true);
    expect(await prisma.passwordResetRequest.count({ where: { userId: staff.id } })).toBe(0);
  });

  it('only super admins can see or decide requests', async () => {
    const eng = await loginAs('support_engineer');
    const fin = await loginAs('platform_finance');
    userIds.push(eng.user.id, fin.user.id);
    for (const t of [eng.token, fin.token]) {
      expect((await request(app).get(`${API}/password-requests`).set('Authorization', `Bearer ${t}`)).status).toBe(403);
      const dash = await request(app).get(`${API}/dashboard`).set('Authorization', `Bearer ${t}`);
      expect(dash.body.data.cards.pendingPasswordRequests).toBeUndefined();
      expect(dash.body.data.lists.passwordRequests).toBeUndefined();
    }
  });

  it('a deactivated admin cannot be approved; unanswered requests expire after 72 hours', async () => {
    const admin = await createUser('hospital_admin', { hospitalId });
    await forgot(admin.email);
    const req = await prisma.passwordResetRequest.findFirstOrThrow({ where: { userId: admin.id } });
    await prisma.user.update({ where: { id: admin.id }, data: { status: 'inactive' } });
    expect((await sa('post', `/password-requests/${req.id}/approve`)).status).toBe(409);

    await prisma.passwordResetRequest.update({ where: { id: req.id }, data: { createdAt: new Date(Date.now() - 73 * 3600000) } });
    const result = await runTempPasswordCleanup();
    expect(result.requestsExpired).toBeGreaterThanOrEqual(1);
    expect((await prisma.passwordResetRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('expired');
    expect(saId).toBeTruthy();
  });
});
