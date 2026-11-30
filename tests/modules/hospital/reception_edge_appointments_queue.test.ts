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
import { hashPassword } from '../../../src/utils/crypto';

describe('Receptionist Modules 3 & 4 Edge Cases: Appointments, Doctor Slots & Queue Engine', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let token: string;
  let receptionistUser: any;
  let doctorUser: any;
  let department: any;
  let testPatient: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['registration', 'opd', 'billing'],
    });

    department = await prisma.department.create({
      data: {
        hospitalId: fixture.hospital.id,
        code: `OPD-${uniq().slice(0, 4)}`,
        name: 'Cardiology OPD',
        deptType: 'clinical',
        status: 'active',
      },
    });

    const recepRole = await prisma.role.findFirst({
      where: {
        hospitalId: fixture.hospital.id,
        OR: [{ code: 'receptionist' }, { baseRoleCode: 'receptionist' }],
      },
    });

    const docRole = await prisma.role.findFirst({
      where: {
        hospitalId: fixture.hospital.id,
        OR: [{ code: 'doctor' }, { baseRoleCode: 'doctor' }],
      },
    });

    receptionistUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        name: 'Appointment Edge Receptionist',
        email: `recep.appt.edge.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'receptionist',
        roleId: recepRole?.id ?? null,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
      },
    });

    doctorUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        departmentId: department.id,
        name: 'Dr. Arvind Swamy',
        email: `dr.arvind.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'doctor',
        roleId: docRole?.id ?? null,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
        profile: {
          doctor: {
            opd_schedule: [
              {
                day: 'Monday',
                start: '09:00',
                end: '12:00',
                slot_minutes: 30,
                room: 'OPD-101',
                breaks: [{ start: '10:30', end: '11:00' }],
              },
            ],
          },
        },
      },
    });

    const loginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: receptionistUser.email, password: PASSWORD });
    token = loginRes.body.data.accessToken;

    const patRes = await request(app)
      .post(`${HOSPITAL_API}/reception/patients`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Mr',
        fullName: 'Kiran Patel',
        gender: 'male',
        age: 38,
        mobile: randomMobile(),
        city: 'Mumbai',
        payerType: 'cash',
      });
    testPatient = patRes.body.data.patient;
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Module 3: Doctor Slots & Appointments Edge Cases', () => {
    it('returns 404 when doctor ID is non-existent', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/appointments/slots`)
        .set('Authorization', `Bearer ${token}`)
        .query({
          doctorId: '00000000-0000-0000-0000-000000000000',
          date: '2026-10-12',
        });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    it('rejects booking appointment with non-existent patient ID', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/appointments`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          patientId: '00000000-0000-0000-0000-000000000000',
          doctorId: doctorUser.id,
          date: '2026-10-12',
          time: '09:00',
          slotMinutes: 30,
        });

      expect([400, 404, 500]).toContain(res.status);
      expect(res.body.success).toBe(false);
    });

    it('successfully books a valid appointment for Monday 09:00', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/appointments`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          patientId: testPatient.id,
          doctorId: doctorUser.id,
          date: '2026-10-12',
          time: '09:00',
          slotMinutes: 30,
          channel: 'front_desk',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.encounterType).toBe('opd');
      expect(res.body.data.queueStatus).toBe('booked');
    });

    it('rejects duplicate slot booking when overrideOverbook is false (409 Conflict)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/appointments`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          patientId: testPatient.id,
          doctorId: doctorUser.id,
          date: '2026-10-12',
          time: '09:00',
          slotMinutes: 30,
          overrideOverbook: false,
        });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SLOT_ALREADY_BOOKED');
    });

    it('reschedules appointment to next available slot (09:30)', async () => {
      const listRes = await request(app)
        .get(`${HOSPITAL_API}/reception/appointments`)
        .set('Authorization', `Bearer ${token}`)
        .query({ doctorId: doctorUser.id, date: '2026-10-12' });

      const apptId = listRes.body.data.items[0].id;

      const res = await request(app)
        .patch(`${HOSPITAL_API}/reception/appointments/${apptId}/reschedule`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          date: '2026-10-12',
          time: '09:30',
          reason: 'Patient requested reschedule',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('cancels appointment with reason enum', async () => {
      const bookRes = await request(app)
        .post(`${HOSPITAL_API}/reception/appointments`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          patientId: testPatient.id,
          doctorId: doctorUser.id,
          date: '2026-10-12',
          time: '11:30',
          slotMinutes: 30,
          channel: 'front_desk',
        });

      const apptId = bookRes.body.data.id;

      const cancelRes = await request(app)
        .post(`${HOSPITAL_API}/reception/appointments/${apptId}/cancel`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          reason: 'patient_request',
          notes: 'Patient cancelled due to fever',
        });

      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.success).toBe(true);
      expect(cancelRes.body.data.queueStatus).toBe('cancelled');
    });
  });

  describe('Module 4: Queue & Tokens Edge Cases', () => {
    let walkinEncounter: any;

    it('issues walk-in token and enqueues patient immediately with priority', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/queue/walk-in`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          patientId: testPatient.id,
          doctorId: doctorUser.id,
          priority: 'urgent',
          counterRoom: 'OPD-101',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.tokenNo).toBeDefined();
      expect(res.body.data.displayToken).toMatch(/^T-\d{3}$/);
      expect(res.body.data.encounter.queueStatus).toBe('waiting');
      walkinEncounter = res.body.data.encounter;
    });

    it('retrieves live queue board showing waiting summary', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/queue/live-board`)
        .set('Authorization', `Bearer ${token}`)
        .query({
          doctorId: doctorUser.id,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.summary).toBeDefined();
    });

    it('holds and resumes patient in queue', async () => {
      const holdRes = await request(app)
        .post(`${HOSPITAL_API}/reception/queue/${walkinEncounter.id}/hold`)
        .set('Authorization', `Bearer ${token}`)
        .send({ reason: 'Patient stepped out for lab tests' });

      expect(holdRes.status).toBe(200);
      expect(holdRes.body.data.queueStatus).toBe('awaiting_results');

      const resumeRes = await request(app)
        .post(`${HOSPITAL_API}/reception/queue/${walkinEncounter.id}/resume`)
        .set('Authorization', `Bearer ${token}`)
        .send({});

      expect(resumeRes.status).toBe(200);
      expect(resumeRes.body.data.queueStatus).toBe('waiting');
    });

    it('starts consultation with doctor', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/queue/${walkinEncounter.id}/start-consult`)
        .set('Authorization', `Bearer ${token}`)
        .send({});

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.queueStatus).toBe('with_doctor');
    });

    it('completes consultation with doctor and closes encounter', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/queue/${walkinEncounter.id}/complete-consult`)
        .set('Authorization', `Bearer ${token}`)
        .send({});

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.queueStatus).toBe('completed');
      expect(res.body.data.status).toBe('closed');
    });

    it('retrieves public TV display feed without requiring staff JWT', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/queue/public-display`)
        .query({
          hospitalId: fixture.hospital.id,
          doctorId: doctorUser.id,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.updatedAt).toBeDefined();
      expect(Array.isArray(res.body.data.currentCalling)).toBe(true);
      expect(Array.isArray(res.body.data.upcomingWaiting)).toBe(true);
    });
  });
});
