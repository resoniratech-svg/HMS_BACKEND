import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  HOSPITAL_API,
  PASSWORD,
  uniq,
  randomMobile,
} from '../../helpers/hospitalTestHelper';
import { hashPassword } from '../../../src/utils/crypto';

describe('Hospital Auth API (/api/v1/hospital/auth)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;

  beforeAll(async () => {
    fixture = await createHospitalFixture();
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('POST /auth/login', () => {
    it('returns 401 on incorrect password', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/auth/login`)
        .send({ emailOrMobile: fixture.adminUser.email, password: 'WrongPassword@123' });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('INVALID_CREDENTIALS');
    });

    it('returns 401 on non-existent staff', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/auth/login`)
        .send({ emailOrMobile: 'nobody@hospital.local', password: PASSWORD });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('INVALID_CREDENTIALS');
    });

    it('allows login for suspended hospital (to access Subscription/Support) per PART T2', async () => {
      const suspendedFix = await createHospitalFixture({ hospitalStatus: 'suspended' });
      try {
        const res = await request(app)
          .post(`${HOSPITAL_API}/auth/login`)
          .send({ emailOrMobile: suspendedFix.adminUser.email, password: PASSWORD });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.hospital.status).toBe('suspended');
      } finally {
        await cleanupHospitalFixture(suspendedFix.hospital.id, suspendedFix.plan.id);
      }
    });

    it('returns 403 HOSPITAL_TERMINATED if hospital is terminated', async () => {
      const terminatedFix = await createHospitalFixture({ hospitalStatus: 'terminated' });
      try {
        const res = await request(app)
          .post(`${HOSPITAL_API}/auth/login`)
          .send({ emailOrMobile: terminatedFix.adminUser.email, password: PASSWORD });

        expect(res.status).toBe(403);
        expect(res.body.code).toBe('HOSPITAL_TERMINATED');
      } finally {
        await cleanupHospitalFixture(terminatedFix.hospital.id, terminatedFix.plan.id);
      }
    });

    it('returns 403 CHANNEL_NOT_ALLOWED if user login channel is restricted', async () => {
      const docUser = await prisma.user.create({
        data: {
          hospitalId: fixture.hospital.id,
          name: 'Dr App Only',
          email: `doc.${uniq()}@test.local`,
          mobile: randomMobile(),
          role: 'doctor',
          passwordHash: await hashPassword(PASSWORD),
          loginChannels: ['doctor_app'],
        },
      });

      const res = await request(app)
        .post(`${HOSPITAL_API}/auth/login`)
        .send({ emailOrMobile: docUser.email, password: PASSWORD, channel: 'web' });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('CHANNEL_NOT_ALLOWED');
    });

    it('returns 200 with JWT access token and refresh cookie on valid login', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/auth/login`)
        .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD, channel: 'web' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.accessToken).toBeDefined();
      expect(res.body.data.user.id).toBe(fixture.adminUser.id);
      expect(res.body.data.user.hospitalId).toBe(fixture.hospital.id);

      // Verify JWT payload includes sub, hospitalId, role, roleId, branchId
      const decoded = jwt.decode(res.body.data.accessToken) as Record<string, any>;
      expect(decoded.sub).toBe(fixture.adminUser.id);
      expect(decoded.hospitalId).toBe(fixture.hospital.id);
      expect(decoded.role).toBe(fixture.adminUser.role);
      expect(decoded.roleId).toBe(fixture.adminRole?.id);

      // Verify refresh token cookie
      const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
      const refreshCookie = cookies.find((c) => c.startsWith('refresh_token='));
      expect(refreshCookie).toBeDefined();
      expect(refreshCookie).toContain('HttpOnly');
    });
  });

  describe('POST /auth/refresh and /auth/logout', () => {
    it('rotates refresh token and returns new access token', async () => {
      // Login first
      const loginRes = await request(app)
        .post(`${HOSPITAL_API}/auth/login`)
        .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });

      const cookies = ([] as string[]).concat(loginRes.headers['set-cookie'] ?? []);
      const cookieHeader = cookies.find((c) => c.startsWith('refresh_token='))?.split(';')[0];

      // Refresh
      const refreshRes = await request(app)
        .post(`${HOSPITAL_API}/auth/refresh`)
        .set('Cookie', cookieHeader || '');

      expect(refreshRes.status).toBe(200);
      expect(refreshRes.body.data.accessToken).toBeDefined();

      const newCookies = ([] as string[]).concat(refreshRes.headers['set-cookie'] ?? []);
      const newCookie = newCookies.find((c) => c.startsWith('refresh_token='));
      expect(newCookie).toBeDefined();
    });

    it('logs out and invalidates refresh token', async () => {
      const loginRes = await request(app)
        .post(`${HOSPITAL_API}/auth/login`)
        .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });

      const token = loginRes.body.data.accessToken;
      const cookies = ([] as string[]).concat(loginRes.headers['set-cookie'] ?? []);
      const cookieHeader = cookies.find((c) => c.startsWith('refresh_token='))?.split(';')[0];

      const logoutRes = await request(app)
        .post(`${HOSPITAL_API}/auth/logout`)
        .set('Authorization', `Bearer ${token}`)
        .set('Cookie', cookieHeader || '');

      expect(logoutRes.status).toBe(200);

      // Trying refresh with the invalidated cookie should fail
      const subsequentRefresh = await request(app)
        .post(`${HOSPITAL_API}/auth/refresh`)
        .set('Cookie', cookieHeader || '');

      expect(subsequentRefresh.status).toBe(401);
    });
  });

  describe('GET & PATCH /auth/me', () => {
    it('returns current user profile on GET /auth/me', async () => {
      const loginRes = await request(app)
        .post(`${HOSPITAL_API}/auth/login`)
        .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });

      const token = loginRes.body.data.accessToken;

      const meRes = await request(app)
        .get(`${HOSPITAL_API}/auth/me`)
        .set('Authorization', `Bearer ${token}`);

      expect(meRes.status).toBe(200);
      expect(meRes.body.data.id).toBe(fixture.adminUser.id);
      expect(meRes.body.data.email).toBe(fixture.adminUser.email);
      expect(meRes.body.data.hospital.id).toBe(fixture.hospital.id);
    });

    it('updates current user profile on PATCH /auth/me', async () => {
      const loginRes = await request(app)
        .post(`${HOSPITAL_API}/auth/login`)
        .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });

      const token = loginRes.body.data.accessToken;
      const newName = `Updated Admin ${uniq()}`;

      const patchRes = await request(app)
        .patch(`${HOSPITAL_API}/auth/me`)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: newName });

      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.name).toBe(newName);
    });
  });
});
