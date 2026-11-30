import request from 'supertest';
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

describe('Hospital Doctor Targets & Realisation API (/api/v1/hospital/targets)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let token: string;
  let doctorId: string;
  let departmentId: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['opd', 'ipd', 'billing', 'reports', 'pricing'],
    });

    const loginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    token = loginRes.body.data.accessToken;

    const dept = await prisma.department.create({
      data: {
        hospitalId: fixture.hospital.id,
        code: `CARD-${uniq().toUpperCase()}`,
        name: 'Cardiology',
        deptType: 'clinical',
      },
    });
    departmentId = dept.id;

    const doc = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        name: 'Dr. Vikram Seth',
        email: `dr.vikram.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'doctor',
        departmentId,
        passwordHash: 'dummy',
        status: 'active',
        employeeCode: 'DOC-CARD-01',
      },
    });
    doctorId = doc.id;
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Doctor Targets Setup & Management (/targets/doctors)', () => {
    it('POST /targets/doctors sets monthly performance targets for a doctor', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/targets/doctors`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          doctorId,
          periodMonth: '2026-10',
          targets: {
            opd_visits_target: 200,
            ipd_admissions_target: 25,
            surgeries_target: 12,
            revenue_target: 600000,
            incentive_percent: 5,
            notes: 'Q4 Cardiology targets',
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.params.revenue_target).toBe(600000);
      expect(res.body.data.doctor.name).toBe('Dr. Vikram Seth');
    });

    it('POST /targets/doctors updates existing targets for the same month', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/targets/doctors`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          doctorId,
          periodMonth: '2026-10-01',
          targets: {
            opd_visits_target: 220,
            ipd_admissions_target: 30,
            surgeries_target: 15,
            revenue_target: 700000,
            incentive_percent: 6,
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.params.revenue_target).toBe(700000);
      expect(res.body.data.params.opd_visits_target).toBe(220);
    });

    it('GET /targets/doctors lists doctor targets for a given month', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/targets/doctors?periodMonth=2026-10`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);

      const target = res.body.data.find((t: any) => t.doctor?.id === doctorId);
      expect(target).toBeDefined();
      expect(target.doctor.name).toBe('Dr. Vikram Seth');
    });

    it('GET /targets/doctors/:doctorId returns target history for a specific doctor', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/targets/doctors/${doctorId}`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.doctor.id).toBe(doctorId);
      expect(Array.isArray(res.body.data.targets)).toBe(true);
      expect(res.body.data.targets.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Target Realisation Tracking (/targets/realisation)', () => {
    it('GET /targets/realisation delivers realization metrics with achievement percentage', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/targets/realisation?periodMonth=2026-10`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.periodMonth).toBe('2026-10');
      expect(res.body.data.notConnected).toBe(true);
      expect(Array.isArray(res.body.data.realisation)).toBe(true);

      const entry = res.body.data.realisation.find((r: any) => r.doctor?.id === doctorId);
      expect(entry).toBeDefined();
      expect(entry.targets.revenue).toBe(700000);
      expect(entry.targets.opdVisits).toBe(220);
      expect(entry.achievementPercent).toBeDefined();
    });
  });
});
