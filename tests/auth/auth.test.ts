jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import request from 'supertest';
import app from '../../src/app';
import { prisma } from '../../src/db/prisma';
import { hashPassword } from '../../src/utils/crypto';

// These tests require a real test database
// Run with: TEST_DATABASE_URL=... npm test

describe('Auth API', () => {
  let testUserId: string;

  beforeAll(async () => {
    // Create a test user
    const hash = await hashPassword('ValidPass@1');
    const user = await prisma.user.create({
      data: {
        name: 'Test Admin',
        email: 'testadmin@test.com',
        mobile: '9888888888',
        role: 'super_admin',
        passwordHash: hash,
        status: 'active',
      },
    });
    testUserId = user.id;
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { userId: testUserId } });
    await prisma.refreshToken.deleteMany({ where: { userId: testUserId } });
    await prisma.user.delete({ where: { id: testUserId } });
    await prisma.$disconnect();
  });

  describe('POST /api/v1/superadmin/auth/login', () => {
    it('returns 401 on wrong password', async () => {
      const res = await request(app)
        .post('/api/v1/superadmin/auth/login')
        .send({ emailOrMobile: 'testadmin@test.com', password: 'WrongPass@1' });
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('returns 400 on missing fields', async () => {
      const res = await request(app)
        .post('/api/v1/superadmin/auth/login')
        .send({ emailOrMobile: 'testadmin@test.com' });
      expect(res.status).toBe(400);
    });

    it('returns 200 and accessToken on valid credentials', async () => {
      const res = await request(app)
        .post('/api/v1/superadmin/auth/login')
        .send({ emailOrMobile: 'testadmin@test.com', password: 'ValidPass@1' });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.accessToken).toBeDefined();
      expect(res.headers['set-cookie']).toBeDefined();
    });

    it('returns 401 on non-existent user', async () => {
      const res = await request(app)
        .post('/api/v1/superadmin/auth/login')
        .send({ emailOrMobile: 'nobody@nowhere.com', password: 'AnyPass@1' });
      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/v1/superadmin/auth/forgot-password', () => {
    it('always returns 200 with generic message', async () => {
      const res = await request(app)
        .post('/api/v1/superadmin/auth/forgot-password')
        .send({ emailOrMobile: 'nobody@nowhere.com' });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toContain('temporary password has been sent');
    });
  });

  describe('GET /api/v1/superadmin/auth/me', () => {
    it('returns 401 without token', async () => {
      const res = await request(app).get('/api/v1/superadmin/auth/me');
      expect(res.status).toBe(401);
    });

    it('returns user profile with valid token', async () => {
      const loginRes = await request(app)
        .post('/api/v1/superadmin/auth/login')
        .send({ emailOrMobile: 'testadmin@test.com', password: 'ValidPass@1' });
      const token = loginRes.body.data.accessToken;

      const res = await request(app)
        .get('/api/v1/superadmin/auth/me')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.data.email).toBe('testadmin@test.com');
    });
  });
});
