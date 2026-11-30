import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  HOSPITAL_API,
  PASSWORD,
  uniq,
} from '../../helpers/hospitalTestHelper';

describe('Hospital Dashboard API (/api/v1/hospital/dashboard)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let adminToken: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'dashboard'],
    });

    const adminLogin = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    adminToken = adminLogin.body.data.accessToken;

    // Seed test beds
    await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'bed',
        code: `BED-${uniq()}`,
        name: 'ICU Bed 1',
        bedStatus: 'occupied',
        status: 'active',
      },
    });

    await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'bed',
        code: `BED-${uniq()}`,
        name: 'General Bed 2',
        bedStatus: 'cleaning',
        bedStatusAt: new Date(Date.now() - 45 * 60000), // 45 min ago
        status: 'active',
      },
    });
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  it('GET /dashboard returns aggregated hospital overview metrics and action lists', async () => {
    const res = await request(app)
      .get(`${HOSPITAL_API}/dashboard`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const { metrics, actionLists } = res.body.data;
    expect(metrics).toBeDefined();
    expect(metrics.beds.total).toBeGreaterThanOrEqual(2);
    expect(metrics.beds.distribution.occupied).toBeGreaterThanOrEqual(1);
    expect(metrics.beds.distribution.cleaning).toBeGreaterThanOrEqual(1);
    expect(metrics.packageUsage).toBeDefined();
    expect(metrics.censusTelemetry.notConnected).toBe(true);
    expect(metrics.revenueTelemetry.notConnected).toBe(true);

    expect(actionLists).toBeDefined();
    expect(Array.isArray(actionLists.bedsInCleaning)).toBe(true);
  });
});
