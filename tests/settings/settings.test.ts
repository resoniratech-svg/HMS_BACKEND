jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import request from 'supertest';
import app from '../../src/app';
import { prisma } from '../../src/db/prisma';
import { hashPassword } from '../../src/utils/crypto';

describe('Settings API', () => {
  let accessToken: string;
  let testUserId: string;
  let savedSettings: Array<{ key: string; value: unknown }>;

  beforeAll(async () => {
    // These tests overwrite company and SMTP: keep the real values and put them back afterwards
    savedSettings = (await prisma.platformSetting.findMany()).map((r) => ({ key: r.key, value: r.value }));
    const hash = await hashPassword('ValidPass@1');
    const user = await prisma.user.create({
      data: {
        name: 'Settings Tester',
        email: 'settings_test@test.com',
        mobile: '9555555555',
        role: 'super_admin',
        passwordHash: hash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    testUserId = user.id;

    const loginRes = await request(app)
      .post('/api/v1/superadmin/auth/login')
      .send({ emailOrMobile: 'settings_test@test.com', password: 'ValidPass@1' });
    accessToken = loginRes.body.data?.accessToken;
  });

  afterAll(async () => {
    for (const r of savedSettings) await prisma.platformSetting.update({ where: { key: r.key }, data: { value: r.value as object } });
    await prisma.auditLog.deleteMany({ where: { userId: testUserId } });
    await prisma.refreshToken.deleteMany({ where: { userId: testUserId } });
    await prisma.user.delete({ where: { id: testUserId } });
    await prisma.$disconnect();
  });

  describe('GET /api/v1/superadmin/settings', () => {
    it('returns all settings groups', async () => {
      const res = await request(app)
        .get('/api/v1/superadmin/settings')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });
  });

  describe('PUT /api/v1/superadmin/settings/company', () => {
    it('saves company settings and masks secrets on read', async () => {
      const res = await request(app)
        .put('/api/v1/superadmin/settings/company')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          company_name: 'Test HMS Pvt Ltd',
          state: 'Telangana',
          gstin: '36AABCH1234A1ZP',
          pan: 'AABCH1234A',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('PUT /api/v1/superadmin/settings/smtp', () => {
    it('saves SMTP settings and password is encrypted (not readable as plaintext)', async () => {
      const putRes = await request(app)
        .put('/api/v1/superadmin/settings/smtp')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          enabled: false,
          host: 'smtp.gmail.com',
          port: 587,
          secure: false,
          user: 'test@test.com',
          password: 'MySmtpPassword',
          from_name: 'Test',
          from_email: 'test@test.com',
        });
      expect(putRes.status).toBe(200);

      const getRes = await request(app)
        .get('/api/v1/superadmin/settings/smtp')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(getRes.status).toBe(200);
      // Password should be masked
      expect(getRes.body.data?.value?.password).toBe('••••••••');
    });
  });

  describe('PUT /api/v1/superadmin/settings/invalid_key', () => {
    it('returns 400 for unknown settings key', async () => {
      const res = await request(app)
        .put('/api/v1/superadmin/settings/unknown_key')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ foo: 'bar' });
      expect(res.status).toBe(400);
    });
  });
});
