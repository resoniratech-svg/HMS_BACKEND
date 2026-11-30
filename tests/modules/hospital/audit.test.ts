import request from 'supertest';
import app from '../../../src/app';
import { audit } from '../../../src/utils/audit';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  HOSPITAL_API,
  PASSWORD,
} from '../../helpers/hospitalTestHelper';

describe('Hospital Audit Log API (/api/v1/hospital/audit)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let adminToken: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'audit'],
    });

    const adminLogin = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    adminToken = adminLogin.body.data.accessToken;

    // Seed test audit entries
    await audit({
      userId: fixture.adminUser.id,
      userRole: 'hospital_admin',
      hospitalId: fixture.hospital.id,
      action: 'hospital.test.action',
      module: 'audit',
      entityId: 'test-entity-1',
      newValues: { message: 'Integration test audit record' },
    });
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  it('GET /audit lists tenant-scoped audit logs with pagination', async () => {
    const res = await request(app)
      .get(`${HOSPITAL_API}/audit`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.logs)).toBe(true);
    expect(res.body.logs.length).toBeGreaterThanOrEqual(1);
    expect(res.body.total).toBeGreaterThanOrEqual(1);

    const firstLog = res.body.logs[0];
    expect(typeof firstLog.id).toBe('string');
    expect(firstLog.hospitalId).toBe(fixture.hospital.id);
  });

  it('GET /audit/:id retrieves a single audit entry', async () => {
    const listRes = await request(app)
      .get(`${HOSPITAL_API}/audit`)
      .set('Authorization', `Bearer ${adminToken}`);

    const targetId = listRes.body.logs[0].id;

    const res = await request(app)
      .get(`${HOSPITAL_API}/audit/${targetId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBe(targetId);
  });

  it('GET /audit/export exports audit trail to Excel workbook', async () => {
    const res = await request(app)
      .get(`${HOSPITAL_API}/audit/export`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
  });
});
