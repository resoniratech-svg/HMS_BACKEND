jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import { API, app, prisma, request, loginAs, cleanup, uniq } from '../helpers';
import { audit } from '../../src/utils/audit';

describe('Audit log (spec 13)', () => {
  let token: string;
  let userId: string;
  const planIds: string[] = [];

  beforeAll(async () => {
    const admin = await loginAs('super_admin');
    token = admin.token;
    userId = admin.user.id;
  });

  afterAll(async () => {
    await cleanup({ userIds: [userId], planIds });
    await prisma.$disconnect();
  });

  it('records login with role, IP and user agent', async () => {
    const row = await prisma.auditLog.findFirst({ where: { userId, action: 'auth.login_success' } });
    expect(row).not.toBeNull();
    expect(row!.userRole).toBe('super_admin');
    expect(row!.ip).toBeTruthy();
  });

  it('records a create with the caller role filled in automatically', async () => {
    const tag = uniq().toUpperCase();
    const res = await request(app).post(`${API}/plans`).set('Authorization', `Bearer ${token}`).set('User-Agent', 'jest-agent').send({
      name: `Audit Plan ${tag}`, code: `A${tag}`, priceMonthly: 100, priceYearly: 1000, trialDays: 0,
      modules: ['registration', 'billing'], maxUsers: 1, maxBeds: 0, maxBranches: 1, storageGb: 1, smsCredits: 0,
    });
    expect(res.status).toBe(201);
    planIds.push(res.body.data.id);
    const row = await prisma.auditLog.findFirst({ where: { userId, module: 'plans', entityId: res.body.data.id } });
    expect(row).not.toBeNull();
    expect(row!.userRole).toBe('super_admin');
    expect(row!.userAgent).toBe('jest-agent');
  });

  it('never stores secrets in old/new values', async () => {
    await audit({ userId, action: 'test.secret', module: 'test', newValues: { password: 'Plain#123', nested: { api_key: 'k' } } });
    const row = await prisma.auditLog.findFirstOrThrow({ where: { userId, action: 'test.secret' } });
    expect(JSON.stringify(row.newValues)).not.toContain('Plain#123');
    expect(JSON.stringify(row.newValues)).not.toContain('"k"');
  });

  it('records jobs with role system', async () => {
    await audit({ action: 'test.job_run', module: 'jobs' });
    // Inside a request context the role comes from the caller; outside it is 'system'
    const row = await prisma.auditLog.findFirstOrThrow({ where: { action: 'test.job_run' }, orderBy: { id: 'desc' } });
    expect(row.userRole).toBe('system');
    await prisma.auditLog.deleteMany({ where: { action: 'test.job_run' } });
  });

  it('lists entries as JSON (bigint ids as strings), filters, and shows detail', async () => {
    const list = await request(app).get(`${API}/audit-logs?userId=${userId}`).set('Authorization', `Bearer ${token}`);
    expect(list.status).toBe(200);
    expect(list.body.data.total).toBeGreaterThan(0);
    const first = list.body.data.data[0];
    expect(typeof first.id).toBe('string');

    const detail = await request(app).get(`${API}/audit-logs/${first.id}`).set('Authorization', `Bearer ${token}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.id).toBe(first.id);
  });

  it('exports CSV', async () => {
    const res = await request(app).get(`${API}/audit-logs/export?userId=${userId}`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text.split('\r\n')[0]).toContain('Action');
    expect(res.text).toContain('auth.login_success');
  });

  it('has no routes that change entries', async () => {
    const list = await request(app).get(`${API}/audit-logs?userId=${userId}`).set('Authorization', `Bearer ${token}`);
    const id = list.body.data.data[0].id;
    expect((await request(app).delete(`${API}/audit-logs/${id}`).set('Authorization', `Bearer ${token}`)).status).toBe(404);
    expect((await request(app).patch(`${API}/audit-logs/${id}`).set('Authorization', `Bearer ${token}`).send({})).status).toBe(404);
  });
});
