import request from 'supertest';
import app from '../../../src/app';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  HOSPITAL_API,
  PASSWORD,
} from '../../helpers/hospitalTestHelper';

describe('Hospital Reports API (/api/v1/hospital/reports)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let adminToken: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'reports'],
    });

    const adminLogin = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    adminToken = adminLogin.body.data.accessToken;
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  const categories = [
    'hospital',
    'financial',
    'doctors',
    'clinical_quality',
    'pharmacy',
    'lab_radiology',
    'inspections',
    'store',
    'hr',
    'marketing',
    'package_usage',
  ];

  it.each(categories)('GET /reports/%s returns valid report data structure', async (cat) => {
    const res = await request(app)
      .get(`${HOSPITAL_API}/reports/${cat}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.category).toBe(cat);
  });

  it('GET /reports/hospital/export returns Excel sheet', async () => {
    const res = await request(app)
      .get(`${HOSPITAL_API}/reports/hospital/export`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
  });

  it('GET /reports/hospital/print returns PDF document', async () => {
    const res = await request(app)
      .get(`${HOSPITAL_API}/reports/hospital/print`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
  });

  it('POST /reports/schedules and GET /reports/schedules manages email schedules in hospital_settings', async () => {
    const scheduleRes = await request(app)
      .post(`${HOSPITAL_API}/reports/schedules`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        reportCategory: 'financial',
        frequency: 'daily',
        recipientEmails: ['finance@hospital.mock', 'director@hospital.mock'],
        filters: { branchId: undefined },
      });

    expect(scheduleRes.status).toBe(201);
    expect(scheduleRes.body.success).toBe(true);
    expect(scheduleRes.body.data.reportCategory).toBe('financial');

    const listRes = await request(app)
      .get(`${HOSPITAL_API}/reports/schedules`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.success).toBe(true);
    expect(Array.isArray(listRes.body.schedules)).toBe(true);
    expect(listRes.body.schedules.length).toBeGreaterThanOrEqual(1);
  });
});
