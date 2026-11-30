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

describe('Receptionist Portal Phase 2: Patient Registration & Profile', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let token: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['dashboard', 'registration', 'opd', 'ipd', 'billing', 'coupons'],
    });

    const loginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    token = loginRes.body.data.accessToken;
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Quick & Full Registration', () => {
    it('successfully creates a patient with Quick Registration and generates UHID', async () => {
      const mobile = randomMobile();
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Mr',
          fullName: 'Ramesh Kumar',
          gender: 'male',
          age: 42,
          ageUnit: 'years',
          mobile,
          city: 'Hyderabad',
          payerType: 'cash',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.patient).toBeDefined();
      expect(res.body.data.patient.patientNo).toMatch(/UHID-|PAT-|P\d+/);
      expect(res.body.data.patient.fullName).toBe('Ramesh Kumar');
      expect(res.body.data.patient.dobEstimated).toBe(true);
      expect(res.body.data.patient.mobile).toBe(mobile);
    });

    it('successfully creates a patient with Full Registration', async () => {
      const mobile = randomMobile();
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Mrs',
          fullName: 'Sunita Sharma',
          gender: 'female',
          dob: '1988-04-12',
          mobile,
          city: 'Hyderabad',
          email: 'sunita.sharma@example.com',
          bloodGroup: 'B+',
          address: {
            line1: 'Flat 402, Lotus Apts',
            district: 'Hyderabad',
            state: 'Telangana',
            pincode: '500081',
          },
          idProof: {
            type: 'aadhaar',
            number: 'XXXX-XXXX-1234',
          },
          guardian: {
            name: 'Anil Sharma',
            relation: 'Spouse',
            mobile: randomMobile(),
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.patient.fullName).toBe('Sunita Sharma');
      expect(res.body.data.patient.dob).toContain('1988-04-12');
      expect(res.body.data.patient.dobEstimated).toBe(false);
      expect(res.body.data.patient.bloodGroup).toBe('B+');
    });
  });

  describe('Search & Duplicate Check (Rule 1)', () => {
    let testMobile: string;
    let registeredPatient: any;

    beforeAll(async () => {
      testMobile = randomMobile();
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Mr',
          fullName: 'Vikramaditya Rao',
          gender: 'male',
          age: 35,
          mobile: testMobile,
          city: 'Secunderabad',
        });
      registeredPatient = res.body.data.patient;
    });

    it('finds patient by mobile search', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/patients/search`)
        .query({ mobile: testMobile })
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].id).toBe(registeredPatient.id);
    });

    it('finds patient by query string matching partial name', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/patients/search`)
        .query({ q: 'Vikramaditya' })
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items.some((p: any) => p.id === registeredPatient.id)).toBe(true);
    });

    it('identifies exact mobile duplicate match on duplicate-check', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients/duplicate-check`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          fullName: 'Vikramaditya Rao',
          mobile: testMobile,
          age: 35,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.hasDuplicate).toBe(true);
      expect(res.body.data.candidates.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Special Registrations: Unknown Patient & Newborn', () => {
    it('creates an unknown emergency patient with temporary details and emergency flag', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients/unknown`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          gender: 'male',
          approxAge: 40,
          broughtBy: 'Traffic Police 108 Ambulance',
          notes: 'Found unconscious on Outer Ring Road',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.fullName).toBe('Unknown Male ~40y');
      expect(res.body.data.flags).toContain('unknown');
      expect(res.body.data.flags).toContain('emergency');
    });

    it('creates a newborn linked to mother patient record', async () => {
      // Create mother first
      const motherMobile = randomMobile();
      const motherRes = await request(app)
        .post(`${HOSPITAL_API}/reception/patients`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Mrs',
          fullName: 'Pooja Reddy',
          gender: 'female',
          age: 28,
          mobile: motherMobile,
          city: 'Hyderabad',
        });
      const mother = motherRes.body.data.patient;

      // Register newborn
      const newbornRes = await request(app)
        .post(`${HOSPITAL_API}/reception/patients/newborn`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          motherPatientId: mother.id,
          gender: 'female',
          birthWeightKg: 3.1,
          timeOfBirth: new Date().toISOString(),
        });

      expect(newbornRes.status).toBe(201);
      expect(newbornRes.body.success).toBe(true);
      expect(newbornRes.body.data.fullName).toBe('Baby of Pooja Reddy');
      expect(newbornRes.body.data.motherPatientId).toBe(mother.id);
      expect(newbornRes.body.data.flags).toContain('newborn');
    });
  });

  describe('Patient Profile, Summary & Merge (Rule 15)', () => {
    it('returns patient summary and patient card data', async () => {
      const reg = await request(app)
        .post(`${HOSPITAL_API}/reception/patients`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Dr',
          fullName: 'Ananya Deshmukh',
          gender: 'female',
          age: 32,
          mobile: randomMobile(),
          city: 'Pune',
        });
      const patientId = reg.body.data.patient.id;

      const summaryRes = await request(app)
        .get(`${HOSPITAL_API}/reception/patients/${patientId}/summary`)
        .set('Authorization', `Bearer ${token}`);

      expect(summaryRes.status).toBe(200);
      expect(summaryRes.body.success).toBe(true);
      expect(summaryRes.body.data.patient.fullName).toBe('Ananya Deshmukh');
      expect(summaryRes.body.data.recentEncounters).toBeDefined();

      const cardRes = await request(app)
        .get(`${HOSPITAL_API}/reception/patients/${patientId}/card`)
        .set('Authorization', `Bearer ${token}`);

      expect(cardRes.status).toBe(200);
      expect(cardRes.body.success).toBe(true);
      expect(cardRes.body.data.hospitalName).toBe(fixture.hospital.name);
      expect(cardRes.body.data.patientNo).toBe(reg.body.data.patient.patientNo);
    });

    it('merges duplicate patient record into primary record (Rule 15)', async () => {
      // Create primary patient
      const p1Res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Mr',
          fullName: 'Kishore Kumar Verma',
          gender: 'male',
          age: 50,
          mobile: randomMobile(),
          city: 'Hyderabad',
        });
      const primary = p1Res.body.data.patient;

      // Create duplicate patient
      const p2Res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Mr',
          fullName: 'Kishore K Verma',
          gender: 'male',
          age: 50,
          mobile: randomMobile(),
          city: 'Hyderabad',
        });
      const duplicate = p2Res.body.data.patient;

      // Merge
      const mergeRes = await request(app)
        .post(`${HOSPITAL_API}/reception/patients/merge`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          primaryId: primary.id,
          duplicateId: duplicate.id,
          reason: 'Duplicate registration identified during OPD follow-up',
        });

      expect(mergeRes.status).toBe(200);
      expect(mergeRes.body.success).toBe(true);
      expect(mergeRes.body.data.duplicate.status).toBe('merged');

      // Verify duplicate is marked as merged
      const checkDup = await prisma.patient.findUnique({ where: { id: duplicate.id } });
      expect(checkDup?.status).toBe('merged');
      expect(checkDup?.mergedIntoId).toBe(primary.id);
    });
  });
});
