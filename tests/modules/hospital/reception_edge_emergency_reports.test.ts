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

describe('Receptionist Modules 9 & 10 Edge Cases: Emergency Triage, Pre-alerts, Merges & Operational Reports', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let receptionistToken: string;
  let receptionistUser: any;
  let receptionCounter1: any;
  let receptionCounter2: any;
  let doctor1: any;
  let doctor2: any;
  let erDepartment: any;
  let erBed1: any;
  let erBed2: any;
  let statPriceItem: any;
  let openLedger: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['dashboard', 'registration', 'billing', 'opd', 'ipd', 'emergency'],
    });

    erDepartment = await prisma.department.create({
      data: {
        hospitalId: fixture.hospital.id,
        code: `ER-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Emergency & Trauma Care',
        deptType: 'clinical',
        status: 'active',
      },
    });

    const receptionistRole = await prisma.role.findFirst({
      where: {
        hospitalId: fixture.hospital.id,
        OR: [{ code: 'receptionist' }, { baseRoleCode: 'receptionist' }],
      },
    });

    receptionistUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        name: 'ER Shift Receptionist',
        email: `er.desk.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'receptionist',
        roleId: receptionistRole?.id ?? null,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
      },
    });

    const recepLoginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: receptionistUser.email, password: PASSWORD });
    receptionistToken = recepLoginRes.body.data.accessToken;

    doctor1 = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        departmentId: erDepartment.id,
        name: 'Dr. Anita Roy',
        email: `dr.anita.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'doctor',
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
      },
    });

    doctor2 = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        departmentId: erDepartment.id,
        name: 'Dr. Vikram Seth',
        email: `dr.vikram.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'doctor',
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
      },
    });

    receptionCounter1 = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'counter',
        code: `CNTR-1-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Main Emergency Counter',
        status: 'active',
      },
    });

    receptionCounter2 = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'counter',
        code: `CNTR-2-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Secondary Triage Desk',
        status: 'active',
      },
    });

    erBed1 = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'bed',
        code: `ER-B1-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Emergency Bay 01',
        bedStatus: 'available',
        status: 'active',
        attributes: { bed_type_code: 'icu' },
      },
    });

    erBed2 = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'bed',
        code: `ER-B2-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Emergency Bay 02',
        bedStatus: 'occupied',
        status: 'active',
        attributes: { bed_type_code: 'icu' },
      },
    });

    statPriceItem = await prisma.priceItem.create({
      data: {
        hospitalId: fixture.hospital.id,
        priceType: 'lab_test',
        itemCode: `STAT-CARDIAC-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'STAT Cardiac Troponin T',
        departmentId: erDepartment.id,
        amount: 1200.0,
        effectiveFrom: new Date(),
        status: 'active',
      },
    });

    openLedger = await prisma.cashLedger.create({
      data: {
        hospitalId: fixture.hospital.id,
        ledgerNo: `CSH-RPT-${uniq().slice(0, 4).toUpperCase()}`,
        counterId: receptionCounter1.id,
        userId: receptionistUser.id,
        shiftName: 'Morning Reports Shift',
        openingBalance: 5000.0,
        status: 'open',
      },
    });
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Emergency Pre-Alert Validation Edge Cases', () => {
    it('rejects pre-alert creation with invalid ETA (negative value)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/emergency/pre-alerts`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          ambulanceNo: 'KA-01-E-9999',
          incomingFrom: 'City Ring Road',
          etaMinutes: -15,
          caseType: 'trauma',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('rejects pre-alert creation with invalid caseType enum value', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/emergency/pre-alerts`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          ambulanceNo: 'KA-01-E-9999',
          incomingFrom: 'City Ring Road',
          etaMinutes: 10,
          caseType: 'invalid_case_type_enum',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('Emergency Registration & Post-Stabilization Identity Merge', () => {
    let unknownPatient: any;
    let emergencyEncounter: any;
    let verifiedMasterPatient: any;

    it('rejects emergency registration allocating an already occupied bed', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/emergency/register`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          isUnknown: true,
          estimatedAge: 40,
          gender: 'female',
          triageLevel: 'red',
          bedId: erBed2.id, // erBed2 is already occupied
          departmentId: erDepartment.id,
          doctorUserId: doctor1.id,
          chiefComplaint: 'Acute chest pain and collapse',
        });

      expect([400, 409]).toContain(res.status);
      expect(res.body.success).toBe(false);
    });

    it('registers unknown emergency patient in available bay', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/emergency/register`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          isUnknown: true,
          estimatedAge: 28,
          gender: 'male',
          triageLevel: 'red',
          bedId: erBed1.id,
          departmentId: erDepartment.id,
          doctorUserId: doctor1.id,
          chiefComplaint: 'Unconscious roadside trauma',
          mlc: true,
          mlcDetails: {
            policeStation: 'Koramangala Police Station',
            constableName: 'Govind Rao',
            constableBeltNo: 'PC-102',
            incidentType: 'rta',
            incidentLocation: 'Inner Ring Road',
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      unknownPatient = res.body.data.patient;
      emergencyEncounter = res.body.data.encounter;
      expect(unknownPatient.flags).toContain('unknown');
    });

    it('rejects fast-track orders on a non-existent encounter ID', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/emergency/orders/fast-track`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: '00000000-0000-0000-0000-000000000000',
          orders: [
            {
              priceItemId: statPriceItem.id,
              quantity: 1,
              priority: 'stat',
            },
          ],
        });

      expect([400, 404]).toContain(res.status);
      expect(res.body.success).toBe(false);
    });

    it('posts fast-track STAT lab orders with deferred payment (Rule 10)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/emergency/orders/fast-track`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: emergencyEncounter.id,
          orders: [
            {
              priceItemId: statPriceItem.id,
              quantity: 1,
              priority: 'stat',
              clinicalInstructions: 'Immediate troponin for suspected infarction',
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.orders[0].paymentStatus).toBe('unpaid');
    });

    it('merges unknown emergency patient into verified identity once relatives identify him', async () => {
      // 1. Create the verified master patient
      verifiedMasterPatient = await prisma.patient.create({
        data: {
          hospitalId: fixture.hospital.id,
          patientNo: `PAT-VER-${uniq().slice(0, 4)}`,
          title: 'Mr',
          fullName: 'Arjun Rampal',
          gender: 'male',
          dob: new Date('1998-05-15'),
          mobile: randomMobile(),
          city: 'Bengaluru',
          status: 'active',
        },
      });

      // 2. Perform merge
      const mergeRes = await request(app)
        .post(`${HOSPITAL_API}/reception/patients/merge`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          primaryId: verifiedMasterPatient.id,
          duplicateId: unknownPatient.id,
          reason: 'Emergency unknown patient verified by family and Aadhaar',
        });

      expect(mergeRes.status).toBe(200);
      expect(mergeRes.body.success).toBe(true);

      // Verify that encounter is repointed to primaryPatientId
      const repointedEnc = await prisma.encounter.findUnique({
        where: { id: emergencyEncounter.id },
      });
      expect(repointedEnc?.patientId).toBe(verifiedMasterPatient.id);

      // Verify secondary patient is merged/inactive
      const mergedPatient = await prisma.patient.findUnique({
        where: { id: unknownPatient.id },
      });
      expect(mergedPatient?.status).toBe('merged');
    });
  });

  describe('Operational Reports Date Range & Filter Edge Cases', () => {
    it('returns empty collections when querying far future date range', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/reports/collections`)
        .query({
          fromDate: '2099-01-01',
          toDate: '2099-01-02',
        })
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.records.length).toBe(0);
      expect(res.body.data.summary.totalCollections).toBe(0);
    });

    it('filters collections by counter ID', async () => {
      // Record payment on counter 1
      await prisma.payment.create({
        data: {
          hospitalId: fixture.hospital.id,
          paymentNo: `PAY-C1-${uniq().slice(0, 4)}`,
          paymentType: 'receipt',
          amount: 800.0,
          cashAmount: 800.0,
          splits: [{ mode: 'cash', amount: 800.0 }],
          ledgerId: openLedger.id,
          counterId: receptionCounter1.id,
          status: 'done',
        },
      });

      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/reports/collections`)
        .query({ counterId: receptionCounter1.id })
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.summary.totalCollections).toBeGreaterThanOrEqual(800.0);
    });

    it('generates bed occupancy report correctly reflecting occupied vs available beds', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/reports/bed-occupancy`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalBeds).toBeGreaterThanOrEqual(2);
      expect(res.body.data.statusCounts.occupied).toBeGreaterThanOrEqual(1);
    });
  });
});
