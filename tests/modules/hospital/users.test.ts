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

describe('Hospital Users API (/api/v1/hospital/users)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let token: string;
  let doctorRoleId: string;
  let receptionistRoleId: string;

  beforeAll(async () => {
    // maxUsers: 3 to easily test package limits
    fixture = await createHospitalFixture({ maxUsers: 3 });

    const loginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    token = loginRes.body.data.accessToken;

    const roles = await prisma.role.findMany({
      where: { hospitalId: fixture.hospital.id },
    });
    const doctorRole = roles.find((r) => r.code === 'ROLE_DOCTOR' || r.baseRoleCode === 'doctor');
    const receptionistRole = roles.find((r) => r.code === 'ROLE_RECEPTIONIST' || r.baseRoleCode === 'receptionist');

    doctorRoleId = doctorRole?.id ?? '';
    receptionistRoleId = receptionistRole?.id ?? '';
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Staff Listing and Querying', () => {
    it('GET /users returns paginated list of staff members', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/users`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.items)).toBe(true);
      expect(res.body.data.total).toBeGreaterThanOrEqual(1);
    });

    it('GET /users filters by status and role', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/users?status=active&role=hospital_admin`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.items[0].role).toBe('hospital_admin');
    });
  });

  describe('Staff Creation & Role-Specific Profiles', () => {
    it('POST /users creates a doctor with OPD schedule and council registration', async () => {
      const docEmail = `dr.${uniq()}@test.local`;
      const res = await request(app)
        .post(`${HOSPITAL_API}/users`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Dr. A. Sharma',
          email: docEmail,
          mobile: randomMobile(),
          role: 'doctor',
          roleId: doctorRoleId,
          profile: {
            gender: 'male',
            designation: 'Senior Consultant Physician',
            clinical: {
              qualifications: 'MBBS, MD (Medicine)',
              council: 'Maharashtra Medical Council',
              registration_no: 'MMC-98765',
              registration_expiry: '2028-12-31',
              specialities: ['General Medicine', 'Diabetology'],
            },
            doctor: {
              on_letterhead: true,
              consultation_fee: 800,
              discount_limits: { opd: 20, ipd: 10, surgery: 0 },
              opd_schedule: [
                {
                  day: 'Monday',
                  start: '09:00',
                  end: '13:00',
                  slot_minutes: 15,
                  room: 'OPD-101',
                  breaks: [],
                },
              ],
            },
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Dr. A. Sharma');
      expect(res.body.data.tempPassword).toBeDefined();
      expect(res.body.data.profile.clinical.registration_no).toBe('MMC-98765');
      expect(res.body.data.profile.doctor.opd_schedule).toHaveLength(1);
    });

    it('POST /users creates a receptionist with counter privileges', async () => {
      const recepEmail = `frontdesk.${uniq()}@test.local`;
      const res = await request(app)
        .post(`${HOSPITAL_API}/users`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Ramesh Patel',
          email: recepEmail,
          mobile: randomMobile(),
          role: 'receptionist',
          roleId: receptionistRoleId,
          profile: {
            gender: 'male',
            designation: 'Front Desk Executive',
            counter: {
              counters_allowed: ['BILLING-01', 'EMERGENCY-BILLING'],
              refund_limit: 5000,
              discount_limit: 1000,
            },
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.profile.counter.refund_limit).toBe(5000);
    });

    it('POST /users enforces package user limits (maxUsers = 3 reached)', async () => {
      // 1 admin + 1 doctor + 1 receptionist = 3 active users
      const extraEmail = `extra.${uniq()}@test.local`;
      const res = await request(app)
        .post(`${HOSPITAL_API}/users`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Extra Staff',
          email: extraEmail,
          mobile: randomMobile(),
          role: 'receptionist',
          roleId: receptionistRoleId,
        });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('PACKAGE_LIMIT');
      expect(res.body.limit).toBe(3);
      expect(res.body.used).toBe(3);
    });
  });

  describe('Staff Details & Profile Updates', () => {
    let testStaffId: string;

    beforeAll(async () => {
      const staff = await prisma.user.findFirst({
        where: { hospitalId: fixture.hospital.id, role: 'receptionist' },
      });
      testStaffId = staff!.id;
    });

    it('GET /users/:id retrieves full staff details', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/users/${testStaffId}`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(testStaffId);
    });

    it('PATCH /users/:id updates profile and employee code', async () => {
      const res = await request(app)
        .patch(`${HOSPITAL_API}/users/${testStaffId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          employeeCode: 'EMP-BILL-001',
          profile: {
            gender: 'male',
            designation: 'Senior Billing Officer',
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.employeeCode).toBe('EMP-BILL-001');
      expect(res.body.data.profile.designation).toBe('Senior Billing Officer');
    });

    it('PUT /users/:id/extra-access assigns extra permissions to user', async () => {
      const res = await request(app)
        .put(`${HOSPITAL_API}/users/${testStaffId}/extra-access`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          extraAccess: {
            reports: ['view', 'export'],
          },
          reason: 'Authorized for monthly revenue reporting',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.extraAccess.reports).toContain('export');
    });

    it('POST /users/:id/change-role changes user role with audit reason', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/users/${testStaffId}/change-role`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          role: 'receptionist',
          roleId: receptionistRoleId,
          subRole: 'registration_clerk',
          reason: 'Assigned to IPD admission desk registration role',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.subRole).toBe('registration_clerk');
    });

    it('POST /users/:id/reset-password resets credentials and returns temp password', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/users/${testStaffId}/reset-password`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.tempPassword).toBeDefined();

      const userDb = await prisma.user.findUnique({ where: { id: testStaffId } });
      expect(userDb?.mustChangePassword).toBe(true);
    });
  });

  describe('Doctor OPD Schedules', () => {
    it('PATCH /users/:id updates doctor OPD schedule', async () => {
      const doctor = await prisma.user.findFirst({
        where: { hospitalId: fixture.hospital.id, role: 'doctor' },
      });

      const res = await request(app)
        .patch(`${HOSPITAL_API}/users/${doctor!.id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          profile: {
            ...(doctor!.profile as any),
            doctor: {
              ...((doctor!.profile as any)?.doctor ?? {}),
              opd_schedule: [
                {
                  day: 'Tuesday',
                  start: '10:00',
                  end: '14:00',
                  slot_minutes: 20,
                  room: 'OPD-204',
                  breaks: [{ start: '12:00', end: '12:30' }],
                },
              ],
            },
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.profile.doctor.opd_schedule[0].day).toBe('Tuesday');
    });
  });

  describe('Safe Staff Deactivation Guards', () => {
    it('PATCH /users/:id/status prevents admin from deactivating themselves', async () => {
      const res = await request(app)
        .patch(`${HOSPITAL_API}/users/${fixture.adminUser.id}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'inactive' });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/cannot deactivate.*account/i);
    });

    it('PATCH /users/:id/status allows deactivating non-admin staff', async () => {
      const recep = await prisma.user.findFirst({
        where: { hospitalId: fixture.hospital.id, role: 'receptionist' },
      });

      const res = await request(app)
        .patch(`${HOSPITAL_API}/users/${recep!.id}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'inactive' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('inactive');
    });
  });

  describe('Staff Excel Export', () => {
    it('GET /users/export generates Excel sheet', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/users/export`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml');
      expect(res.headers['content-disposition']).toMatch(/filename="staff-/i);
    });
  });
});
