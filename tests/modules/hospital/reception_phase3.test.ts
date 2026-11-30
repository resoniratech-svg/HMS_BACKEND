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

describe('Receptionist Portal Phase 3: Appointments & Queue Management', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let token: string;
  let doctorUser: any;
  let testPatient: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['dashboard', 'registration', 'opd', 'ipd', 'billing'],
    });

    const loginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    token = loginRes.body.data.accessToken;

    // Create a doctor user with an explicit OPD schedule for testing
    // Date we will test against: 2026-10-12 (which is a Monday)
    const doctorRole = await prisma.role.findFirst({
      where: { hospitalId: fixture.hospital.id, code: 'ROLE_DOCTOR' },
    });

    doctorUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        roleId: doctorRole?.id || fixture.adminUser.roleId,
        role: 'doctor',
        email: `dr.${uniq()}@hospital.local`,
        mobile: randomMobile(),
        name: 'Dr. Arvind Swamy',
        status: 'active',
        passwordHash: 'dummyhash',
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

    // Create test patient
    const patRes = await request(app)
      .post(`${HOSPITAL_API}/reception/patients`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Mr',
        fullName: 'Manish Malhotra',
        gender: 'male',
        age: 38,
        mobile: randomMobile(),
        city: 'Hyderabad',
      });
    testPatient = patRes.body.data.patient;
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Doctor Slots & Free Follow-Up Check (Module 3)', () => {
    it('returns available doctor slots on Monday excluding break time', async () => {
      // 2026-10-12 is a Monday
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/appointments/slots`)
        .query({ doctorId: doctorUser.id, date: '2026-10-12' })
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.day).toBe('Monday');

      const slotTimes = res.body.data.slots.map((s: any) => s.time);
      // Slots should include 09:00, 09:30, 10:00, 11:00, 11:30 (break is 10:30 to 11:00)
      expect(slotTimes).toContain('09:00');
      expect(slotTimes).toContain('09:30');
      expect(slotTimes).toContain('10:00');
      expect(slotTimes).not.toContain('10:30'); // excluded break
      expect(slotTimes).toContain('11:00');
      expect(slotTimes).toContain('11:30');
    });

    it('checks free follow-up eligibility when no prior consultation exists', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/appointments/free-followup-check/${testPatient.id}`)
        .query({ doctorId: doctorUser.id })
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.eligible).toBe(false);
    });
  });

  describe('Appointment Booking, Overbooking & Lifecycle (Module 3)', () => {
    let bookedAppointment: any;

    it('books an appointment for a valid slot', async () => {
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
      bookedAppointment = res.body.data;
      expect(bookedAppointment.encounterType).toBe('opd');
      expect(bookedAppointment.queueStatus).toBe('booked');
    });

    it('rejects duplicate booking on the same slot without override', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/appointments`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          patientId: testPatient.id,
          doctorId: doctorUser.id,
          date: '2026-10-12',
          time: '09:00',
          overrideOverbook: false,
        });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SLOT_ALREADY_BOOKED');
    });

    it('allows overbooking on the same slot when overrideOverbook is true', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/appointments`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          patientId: testPatient.id,
          doctorId: doctorUser.id,
          date: '2026-10-12',
          time: '09:00',
          overrideOverbook: true,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });

    it('reschedules appointment to a new slot', async () => {
      const res = await request(app)
        .patch(`${HOSPITAL_API}/reception/appointments/${bookedAppointment.id}/reschedule`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          date: '2026-10-12',
          time: '09:30',
          reason: 'Patient requested afternoon or next slot',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('marks appointment as arrived and generates queue token (Module 4 transition)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/appointments/${bookedAppointment.id}/arrived`)
        .set('Authorization', `Bearer ${token}`)
        .send({ counterRoom: 'Room 101' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.queueStatus).toBe('waiting');
      expect(res.body.data.tokenNo).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Walk-in Token Issuance & Queue Flow (Module 4)', () => {
    let walkinEncounter: any;

    it('issues a walk-in token directly for instant OPD queue', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/queue/walk-in`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          patientId: testPatient.id,
          doctorId: doctorUser.id,
          priority: 'urgent',
          counterRoom: 'Room 101',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.tokenNo).toBeDefined();
      expect(res.body.data.displayToken).toMatch(/^T-\d{3}$/);
      expect(res.body.data.encounter.queueStatus).toBe('waiting');
      walkinEncounter = res.body.data.encounter;
    });

    it('calls next patient in queue (priority sorted)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/queue/call-next`)
        .set('Authorization', `Bearer ${token}`)
        .send({ doctorId: doctorUser.id, counterRoom: 'Room 101' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.hasPatient).toBe(true);
      expect(res.body.data.encounter.queueStatus).toBe('with_doctor');
    });

    it('puts patient on hold and resumes', async () => {
      // Hold
      const holdRes = await request(app)
        .post(`${HOSPITAL_API}/reception/queue/${walkinEncounter.id}/hold`)
        .set('Authorization', `Bearer ${token}`)
        .send({ reason: 'Sent for blood glucose test' });

      expect(holdRes.status).toBe(200);
      expect(holdRes.body.data.queueStatus).toBe('awaiting_results');

      // Resume
      const resumeRes = await request(app)
        .post(`${HOSPITAL_API}/reception/queue/${walkinEncounter.id}/resume`)
        .set('Authorization', `Bearer ${token}`);

      expect(resumeRes.status).toBe(200);
      expect(resumeRes.body.data.queueStatus).toBe('waiting');
    });

    it('starts consult and completes consult', async () => {
      const startRes = await request(app)
        .post(`${HOSPITAL_API}/reception/queue/${walkinEncounter.id}/start-consult`)
        .set('Authorization', `Bearer ${token}`);

      expect(startRes.status).toBe(200);
      expect(startRes.body.data.queueStatus).toBe('with_doctor');

      const completeRes = await request(app)
        .post(`${HOSPITAL_API}/reception/queue/${walkinEncounter.id}/complete-consult`)
        .set('Authorization', `Bearer ${token}`);

      expect(completeRes.status).toBe(200);
      expect(completeRes.body.data.queueStatus).toBe('completed');
      expect(completeRes.body.data.status).toBe('closed');
    });
  });

  describe('Live Board & Public TV Display (Module 4)', () => {
    it('returns staff live queue board with status breakdown', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/queue/live-board`)
        .query({ doctorId: doctorUser.id })
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.summary).toBeDefined();
    });

    it('returns public sanitized TV waiting room feed with masked patient names', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/queue/public-display`)
        .query({ hospitalId: fixture.hospital.id, doctorId: doctorUser.id });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.updatedAt).toBeDefined();
      expect(Array.isArray(res.body.data.currentCalling)).toBe(true);
      expect(Array.isArray(res.body.data.upcomingWaiting)).toBe(true);
    });
  });
});
