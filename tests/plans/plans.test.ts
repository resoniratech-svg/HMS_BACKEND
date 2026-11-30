jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import request from 'supertest';
import app from '../../src/app';
import { prisma } from '../../src/db/prisma';
import { hashPassword } from '../../src/utils/crypto';

let accessToken: string;

async function getToken(): Promise<string> {
  if (accessToken) return accessToken;
  const loginRes = await request(app)
    .post('/api/v1/superadmin/auth/login')
    .send({ emailOrMobile: 'billingtest@test.com', password: 'ValidPass@1' });
  accessToken = loginRes.body.data?.accessToken;
  return accessToken;
}

describe('Plans API', () => {
  let testUserId: string;
  let planId: string;

  beforeAll(async () => {
    const hash = await hashPassword('ValidPass@1');
    const user = await prisma.user.create({
      data: {
        name: 'Billing Test Admin',
        email: 'billingtest@test.com',
        mobile: '9777777777',
        role: 'super_admin',
        passwordHash: hash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    testUserId = user.id;
  });

  afterAll(async () => {
    if (planId) await prisma.plan.deleteMany({ where: { id: planId } });
    await prisma.auditLog.deleteMany({ where: { userId: testUserId } });
    await prisma.refreshToken.deleteMany({ where: { userId: testUserId } });
    await prisma.user.delete({ where: { id: testUserId } });
    await prisma.$disconnect();
  });

  describe('GET /api/v1/superadmin/modules', () => {
    it('returns module catalogue', async () => {
      const token = await getToken();
      const res = await request(app)
        .get('/api/v1/superadmin/modules')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.data[0]).toHaveProperty('key');
      expect(res.body.data[0]).toHaveProperty('label');
    });
  });

  describe('POST /api/v1/superadmin/plans', () => {
    it('creates a plan successfully', async () => {
      const token = await getToken();
      const res = await request(app)
        .post('/api/v1/superadmin/plans')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Test Plan',
          code: 'TESTPLAN',
          priceMonthly: 999,
          priceYearly: 9999,
          modules: ['registration', 'billing'],
          maxUsers: 5,
          maxBeds: 10,
          maxBranches: 1,
          storageGb: 2,
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      planId = res.body.data.id;
    });

    it('returns 409 on duplicate code', async () => {
      const token = await getToken();
      const res = await request(app)
        .post('/api/v1/superadmin/plans')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Another Plan',
          code: 'TESTPLAN',
          priceMonthly: 1999,
          priceYearly: 19999,
          modules: ['registration', 'billing'],
          maxUsers: 10,
          maxBeds: 20,
          maxBranches: 1,
          storageGb: 5,
        });
      expect(res.status).toBe(409);
    });

    it('returns 403 for support_engineer', async () => {
      const hash = await hashPassword('SuppPass@1');
      const supportUser = await prisma.user.create({
        data: {
          name: 'Support Eng',
          email: 'support_plans_test@test.com',
          mobile: '9666666666',
          role: 'support_engineer',
          passwordHash: hash,
          status: 'active',
          mustChangePassword: false,
        },
      });
      const loginRes = await request(app)
        .post('/api/v1/superadmin/auth/login')
        .send({ emailOrMobile: 'support_plans_test@test.com', password: 'SuppPass@1' });
      const suppToken = loginRes.body.data?.accessToken;

      const res = await request(app)
        .post('/api/v1/superadmin/plans')
        .set('Authorization', `Bearer ${suppToken}`)
        .send({ name: 'Blocked', code: 'BLOCKED', priceMonthly: 0, priceYearly: 0, modules: ['registration', 'billing'], maxUsers: 1, maxBeds: 1, maxBranches: 1, storageGb: 1 });
      expect(res.status).toBe(403);

      await prisma.auditLog.deleteMany({ where: { userId: supportUser.id } });
      await prisma.refreshToken.deleteMany({ where: { userId: supportUser.id } });
      await prisma.user.delete({ where: { id: supportUser.id } });
    });
  });

  describe('GET /api/v1/superadmin/plans', () => {
    it('returns paginated list', async () => {
      const token = await getToken();
      const res = await request(app)
        .get('/api/v1/superadmin/plans')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveProperty('data');
      expect(res.body.data).toHaveProperty('total');
    });
  });
});

describe('Plans rules (spec 6)', () => {
  let token: string;
  let userId: string;
  const planIds: string[] = [];

  beforeAll(async () => {
    const { loginAs } = await import('../helpers');
    const a = await loginAs('super_admin');
    token = a.token;
    userId = a.user.id;
  });
  afterAll(async () => {
    const { cleanup } = await import('../helpers');
    await cleanup({ userIds: [userId], planIds });
  });

  const body = (tag: string, modules: string[]) => ({
    name: `Rule Plan ${tag}`, code: `R${tag}`, priceMonthly: 10, priceYearly: 100, modules,
    maxUsers: 1, maxBeds: 0, maxBranches: 1, storageGb: 1,
  });

  it('rejects module keys outside the catalogue', async () => {
    const tag = Date.now().toString().slice(-6);
    const res = await request(app).post('/api/v1/superadmin/plans').set('Authorization', `Bearer ${token}`)
      .send(body(tag, ['registration', 'billing', 'labb']));
    expect(res.status).toBe(400);
  });

  it('duplicates the same plan twice with unique names and codes', async () => {
    const tag = (Date.now() + 1).toString().slice(-6);
    const created = await request(app).post('/api/v1/superadmin/plans').set('Authorization', `Bearer ${token}`)
      .send(body(tag, ['registration', 'billing']));
    expect(created.status).toBe(201);
    planIds.push(created.body.data.id);
    const d1 = await request(app).post(`/api/v1/superadmin/plans/${created.body.data.id}/duplicate`).set('Authorization', `Bearer ${token}`);
    const d2 = await request(app).post(`/api/v1/superadmin/plans/${created.body.data.id}/duplicate`).set('Authorization', `Bearer ${token}`);
    expect(d1.status).toBe(201);
    expect(d2.status).toBe(201);
    planIds.push(d1.body.data.id, d2.body.data.id);
    expect(d2.body.data.name).toBe(`Copy of Rule Plan ${tag} (2)`);
    expect(d1.body.data.status).toBe('inactive');
  });
});
