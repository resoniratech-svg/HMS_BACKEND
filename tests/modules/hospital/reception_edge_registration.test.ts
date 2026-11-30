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

describe('Receptionist Module 2 Edge Cases: Patient Registration, EMPI & Aliasing', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let token: string;
  let receptionistUser: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['registration', 'opd', 'billing'],
    });

    const role = await prisma.role.findFirst({
      where: {
        hospitalId: fixture.hospital.id,
        OR: [{ code: 'receptionist' }, { baseRoleCode: 'receptionist' }],
      },
    });

    receptionistUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        name: 'Registration Edge Receptionist',
        email: `recep.reg.edge.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'receptionist',
        roleId: role?.id ?? null,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
      },
    });

    const loginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: receptionistUser.email, password: PASSWORD });
    token = loginRes.body.data.accessToken;
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Search & Duplicate Detection Edge Cases', () => {
    let existingPatient: any;
    const testMobile = randomMobile();

    beforeAll(async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Mr',
          fullName: 'Anand Kumar Varma',
          gender: 'male',
          age: 45,
          mobile: testMobile,
          city: 'Hyderabad',
          payerType: 'cash',
        });
      existingPatient = res.body.data.patient;
    });

    it('returns empty array when search query matches no patient', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/patients/search`)
        .set('Authorization', `Bearer ${token}`)
        .query({ q: 'NonExistentPatientNameXYZ' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items).toHaveLength(0);
    });

    it('flags duplicate match when registering with identical mobile and matching name', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients/duplicate-check`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          fullName: 'Anand Kumar Varma',
          mobile: testMobile,
          age: 45,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.hasDuplicate).toBe(true);
      expect(res.body.data.candidates.length).toBeGreaterThan(0);
      expect(res.body.data.candidates[0].id).toBe(existingPatient.id);
    });

    it('returns false for duplicate-check when mobile is different', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients/duplicate-check`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          fullName: 'Anand Kumar Varma',
          mobile: randomMobile(),
          age: 45,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.hasDuplicate).toBe(false);
    });
  });

  describe('Validation & Field Edge Cases', () => {
    it('rejects registration with missing mandatory fields', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Mr',
          // missing fullName, gender, mobile
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    it('rejects registration with invalid mobile format', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Mr',
          fullName: 'Invalid Mobile Patient',
          gender: 'male',
          mobile: '12345', // invalid length
          city: 'Hyderabad',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('rejects registration with invalid date of birth (future date)', async () => {
      const futureDate = new Date();
      futureDate.setFullYear(futureDate.getFullYear() + 2);

      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Mrs',
          fullName: 'Future DOB Patient',
          gender: 'female',
          dob: futureDate.toISOString().split('T')[0],
          mobile: randomMobile(),
          city: 'Hyderabad',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('Special Registrations Edge Cases', () => {
    let motherPatient: any;

    beforeAll(async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Mrs',
          fullName: 'Kavitha Devi Mother',
          gender: 'female',
          age: 28,
          mobile: randomMobile(),
          city: 'Hyderabad',
        });
      motherPatient = res.body.data.patient;
    });

    it('registers newborn linked to mother with auto-generated title and name', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients/newborn`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          motherPatientId: motherPatient.id,
          gender: 'male',
          birthWeightKg: 3.2,
          timeOfBirth: new Date().toISOString(),
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      const baby = res.body.data;
      expect(baby.fullName).toContain(`Baby of ${motherPatient.fullName}`);
      expect(baby.motherPatientId).toBe(motherPatient.id);
      expect(baby.gender).toBe('male');
    });

    it('rejects newborn registration if mother does not exist', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients/newborn`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          motherPatientId: '00000000-0000-0000-0000-000000000000',
          gender: 'female',
          timeOfBirth: new Date().toISOString(),
        });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    it('registers unknown emergency patient with temporary details and unknown flag', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients/unknown`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          approxAge: 32,
          gender: 'female',
          broughtBy: 'Ambulance 108',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      const unknownPat = res.body.data;
      expect(unknownPat.fullName).toContain('Unknown Female');
      expect(unknownPat.flags).toContain('unknown');
      expect(unknownPat.status).toBe('active');
    });
  });

  describe('EMPI Record Merging Edge Cases (Rule 15)', () => {
    let primaryPat: any;
    let duplicatePat: any;

    beforeEach(async () => {
      const res1 = await request(app)
        .post(`${HOSPITAL_API}/reception/patients`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Mr',
          fullName: 'Original Primary Patient',
          gender: 'male',
          mobile: randomMobile(),
          city: 'Hyderabad',
        });
      primaryPat = res1.body.data.patient;

      const res2 = await request(app)
        .post(`${HOSPITAL_API}/reception/patients`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Mr',
          fullName: 'Duplicate Temporary Patient',
          gender: 'male',
          mobile: randomMobile(),
          city: 'Hyderabad',
        });
      duplicatePat = res2.body.data.patient;
    });

    it('rejects merging a patient into themselves', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients/merge`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          primaryId: primaryPat.id,
          duplicateId: primaryPat.id,
          reason: 'Attempt self merge',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('rejects merging without providing a valid reason', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients/merge`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          primaryId: primaryPat.id,
          duplicateId: duplicatePat.id,
          reason: '',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('successfully merges duplicate into primary, marking duplicate as merged alias', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients/merge`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          primaryId: primaryPat.id,
          duplicateId: duplicatePat.id,
          reason: 'Confirmed duplicate created during emergency triage',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify duplicate patient record has status 'merged' and mergedIntoId set
      const dupDb = await prisma.patient.findUnique({ where: { id: duplicatePat.id } });
      expect(dupDb?.status).toBe('merged');
      expect(dupDb?.mergedIntoId).toBe(primaryPat.id);

      // Verify primary patient record remains active
      const primaryDb = await prisma.patient.findUnique({ where: { id: primaryPat.id } });
      expect(primaryDb?.status).toBe('active');
    });

    it('rejects merging an already merged duplicate into another record', async () => {
      // First merge
      await request(app)
        .post(`${HOSPITAL_API}/reception/patients/merge`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          primaryId: primaryPat.id,
          duplicateId: duplicatePat.id,
          reason: 'Initial merge',
        });

      // Second merge attempting to re-merge duplicatePat
      const res2 = await request(app)
        .post(`${HOSPITAL_API}/reception/patients/merge`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          primaryId: primaryPat.id,
          duplicateId: duplicatePat.id,
          reason: 'Secondary merge attempt',
        });

      expect(res2.status).toBe(400);
      expect(res2.body.success).toBe(false);
    });
  });
});
