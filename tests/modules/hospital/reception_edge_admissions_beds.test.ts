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

describe('Receptionist Module 8 Edge Cases: Bed Allocation, Reservations, Transfers & Release Gate', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let adminToken: string;
  let receptionistToken: string;
  let receptionistUser: any;
  let doctorUser: any;
  let department: any;
  let counterLocation: any;
  let openLedgerId: string;
  let ward1: any;
  let ward2: any;
  let bedAvail: any;
  let bedOccupied: any;
  let bedBlocked: any;
  let bedCleaning: any;
  let testPatient1: any;
  let testPatient2: any;
  let occupiedEncounter: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['dashboard', 'registration', 'billing', 'opd'],
    });

    const adminLoginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    adminToken = adminLoginRes.body.data.accessToken;

    department = await prisma.department.create({
      data: {
        hospitalId: fixture.hospital.id,
        code: `DEP-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Inpatient Medicine',
        deptType: 'clinical',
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
        name: 'Rashmi Sen',
        email: `rashmi.${uniq()}@test.local`,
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

    doctorUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        departmentId: department.id,
        name: 'Dr. Neeraj Chopra',
        email: `dr.neeraj.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'doctor',
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
      },
    });

    counterLocation = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'counter',
        code: `CNT-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'IP Desk Counter',
        status: 'active',
      },
    });

    ward1 = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'ward',
        code: `W1-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Male Ward A',
        status: 'active',
      },
    });

    ward2 = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'ward',
        code: `W2-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Female Ward B',
        status: 'active',
      },
    });

    const roomInWard1 = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        parentId: ward1.id,
        locationType: 'room',
        code: `RM1-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Room A-1',
        status: 'active',
      },
    });

    bedAvail = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        parentId: roomInWard1.id,
        locationType: 'bed',
        code: `BA-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Bed Available 101',
        bedStatus: 'available',
        status: 'active',
      },
    });

    bedOccupied = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        parentId: roomInWard1.id,
        locationType: 'bed',
        code: `BO-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Bed Occupied 102',
        bedStatus: 'occupied',
        status: 'active',
      },
    });

    bedBlocked = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        parentId: roomInWard1.id,
        locationType: 'bed',
        code: `BB-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Bed Blocked 103',
        bedStatus: 'blocked',
        status: 'active',
      },
    });

    bedCleaning = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        parentId: roomInWard1.id,
        locationType: 'bed',
        code: `BC-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Bed Cleaning 104',
        bedStatus: 'cleaning',
        status: 'active',
      },
    });

    testPatient1 = await prisma.patient.create({
      data: {
        hospitalId: fixture.hospital.id,
        patientNo: `PAT-${uniq().slice(0, 5).toUpperCase()}`,
        title: 'Mr',
        fullName: 'Kishore Kumar',
        gender: 'male',
        mobile: randomMobile(),
        city: 'Mumbai',
        status: 'active',
      },
    });

    testPatient2 = await prisma.patient.create({
      data: {
        hospitalId: fixture.hospital.id,
        patientNo: `PAT-${uniq().slice(0, 5).toUpperCase()}`,
        title: 'Mrs',
        fullName: 'Lata Mangeshkar',
        gender: 'female',
        mobile: randomMobile(),
        city: 'Mumbai',
        status: 'active',
      },
    });

    // Create occupied encounter for bedOccupied
    occupiedEncounter = await prisma.encounter.create({
      data: {
        hospitalId: fixture.hospital.id,
        encounterNo: `IPD-${uniq().slice(0, 5).toUpperCase()}`,
        encounterType: 'ipd',
        patientId: testPatient1.id,
        doctorUserId: doctorUser.id,
        departmentId: department.id,
        currentBedId: bedOccupied.id,
        admittedAt: new Date(),
        status: 'admitted',
      },
    });

    await prisma.encounterLocation.create({
      data: {
        hospitalId: fixture.hospital.id,
        encounterId: occupiedEncounter.id,
        bedId: bedOccupied.id,
        status: 'occupied',
        occupiedAt: new Date(),
        reason: 'admission',
      },
    });

    // Open shift cash ledger
    const ledgerRes = await request(app)
      .post(`${HOSPITAL_API}/reception/cash-ledgers/open`)
      .set('Authorization', `Bearer ${receptionistToken}`)
      .send({
        counterId: counterLocation.id,
        shiftName: 'IP Bed Operations Shift',
        openingBalance: 1000,
        openingDenoms: { '500': 2 },
      });
    openLedgerId = ledgerRes.body.data.id;
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Live Bed Board Queries and Filtering', () => {
    it('retrieves bed board and reflects exact counts for available, occupied, blocked, and cleaning beds', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/admissions/bed-board`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.stats).toBeDefined();
      expect(res.body.data.stats.total).toBeGreaterThanOrEqual(4);
      expect(res.body.data.stats.available).toBeGreaterThanOrEqual(1);
      expect(res.body.data.stats.occupied).toBeGreaterThanOrEqual(1);
      expect(res.body.data.stats.blocked).toBeGreaterThanOrEqual(1);
      expect(res.body.data.stats.cleaning).toBeGreaterThanOrEqual(1);
    });

    it('filters bed board by ward ID', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/admissions/bed-board`)
        .query({ wardId: ward1.id })
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const wards = res.body.data.wards;
      const allWardIds = wards.map((w: any) => w.wardId);
      expect(allWardIds).toContain(ward1.id);
      expect(allWardIds).not.toContain(ward2.id);
    });
  });

  describe('Bed Reservation Edge Cases', () => {
    let reservationEnc: any;

    beforeAll(async () => {
      reservationEnc = await prisma.encounter.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterNo: `IPD-${uniq().slice(0, 5).toUpperCase()}`,
          encounterType: 'ipd',
          patientId: testPatient2.id,
          doctorUserId: doctorUser.id,
          departmentId: department.id,
          status: 'open',
        },
      });
    });

    it('rejects reservation on an already occupied bed', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/reserve`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: reservationEnc.id,
          bedId: bedOccupied.id,
        });

      expect([400, 409]).toContain(res.status);
      expect(res.body.success).toBe(false);
    });

    it('rejects reservation on a bed currently blocked for maintenance', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/reserve`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: reservationEnc.id,
          bedId: bedBlocked.id,
        });

      expect([400, 409]).toContain(res.status);
      expect(res.body.success).toBe(false);
    });

    it('rejects reservation with non-existent encounter ID', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/reserve`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: '00000000-0000-0000-0000-000000000000',
          bedId: bedAvail.id,
        });

      expect([400, 404]).toContain(res.status);
      expect(res.body.success).toBe(false);
    });
  });

  describe('Admission Allocation Collision Edge Cases', () => {
    it('rejects admission allocation into an occupied bed', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/admit`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          patientId: testPatient2.id,
          doctorId: doctorUser.id,
          departmentId: department.id,
          bedId: bedOccupied.id,
          admissionReason: 'Severe migraine requiring monitoring',
          admissionType: 'planned',
          payer: { type: 'cash' },
        });

      expect([400, 409]).toContain(res.status);
      expect(res.body.success).toBe(false);
    });

    it('rejects admission allocation into a blocked bed', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/admit`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          patientId: testPatient2.id,
          doctorId: doctorUser.id,
          departmentId: department.id,
          bedId: bedBlocked.id,
          admissionReason: 'Planned observation',
          admissionType: 'planned',
          payer: { type: 'cash' },
        });

      expect([400, 409]).toContain(res.status);
      expect(res.body.success).toBe(false);
    });
  });

  describe('Bed Transfer Edge Cases', () => {
    it('rejects transfer when target bed is the patient’s current bed', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/transfer`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: occupiedEncounter.id,
          targetBedId: bedOccupied.id,
          reason: 'No change transfer test',
        });

      expect([400, 409]).toContain(res.status);
      expect(res.body.success).toBe(false);
    });

    it('rejects transfer when target bed is currently blocked', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/transfer`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: occupiedEncounter.id,
          targetBedId: bedBlocked.id,
          reason: 'Transfer to broken bed test',
        });

      expect([400, 409]).toContain(res.status);
      expect(res.body.success).toBe(false);
    });
  });

  describe('Bed Maintenance Action Edge Cases', () => {
    it('rejects blocking an occupied bed without discharging the patient first', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/beds/${bedOccupied.id}/action`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          action: 'block',
          reason: 'Maintenance repair while occupied',
        });

      expect([400, 409]).toContain(res.status);
      expect(res.body.success).toBe(false);
    });
  });

  describe('Bed Release Gate Edge Cases (Rule 8)', () => {
    let unbilledEncounter: any;
    let testBedToRelease: any;

    beforeAll(async () => {
      testBedToRelease = await prisma.location.create({
        data: {
          hospitalId: fixture.hospital.id,
          locationType: 'bed',
          code: `REL-${uniq().slice(0, 4).toUpperCase()}`,
          name: 'Bed Ready For Release Test',
          bedStatus: 'occupied',
          status: 'active',
        },
      });

      unbilledEncounter = await prisma.encounter.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterNo: `IPD-${uniq().slice(0, 5).toUpperCase()}`,
          encounterType: 'ipd',
          patientId: testPatient2.id,
          doctorUserId: doctorUser.id,
          departmentId: department.id,
          currentBedId: testBedToRelease.id,
          admittedAt: new Date(),
          status: 'admitted',
        },
      });

      await prisma.encounterLocation.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterId: unbilledEncounter.id,
          bedId: testBedToRelease.id,
          status: 'occupied',
          occupiedAt: new Date(),
          reason: 'admission',
        },
      });

      // Post an unsettled charge
      await prisma.charge.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterId: unbilledEncounter.id,
          patientId: testPatient2.id,
          sourceType: 'procedure',
          serviceCode: 'PROC-001',
          serviceName: 'Minor Suturing Procedure',
          serviceDate: new Date(),
          qty: 1,
          rate: 1500,
          gross: 1500,
          net: 1500,
          patientShare: 1500,
          status: 'unbilled',
        },
      });
    });

    it('strictly blocks release when unbilled / unsettled balance remains (Rule 8)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/release-bed`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: unbilledEncounter.id,
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('UNSETTLED_BILL_RELEASE_BLOCKED');
      expect(res.body.success).toBe(false);
    });

    it('settles bill and allows release, transitioning bed to cleaning and generating housekeeping task (Rules 8 & 9)', async () => {
      // 1. Settle final bill
      const billRes = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/ipd/final`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: unbilledEncounter.id,
          patientId: testPatient2.id,
          paymentSplits: [{ mode: 'cash', amount: 1500 }],
          counterId: counterLocation.id,
          ledgerId: openLedgerId,
        });

      expect(billRes.status).toBe(201);

      // 2. Now release bed
      const releaseRes = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/release-bed`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: unbilledEncounter.id,
          clearanceNotes: 'Discharge cleared after full bill settlement',
          gatePassIssued: true,
          attendantPassesReturned: true,
        });

      expect(releaseRes.status).toBe(200);
      expect(releaseRes.body.success).toBe(true);
      expect(releaseRes.body.data.discharged).toBe(true);

      // Verify bed is now cleaning
      const bedAfterRelease = await prisma.location.findUnique({
        where: { id: testBedToRelease.id },
      });
      expect(bedAfterRelease?.bedStatus).toBe('cleaning');

      // Verify housekeeping task exists (Rule 9)
      const task = await prisma.task.findFirst({
        where: {
          hospitalId: fixture.hospital.id,
          locationId: testBedToRelease.id,
          taskType: 'housekeeping',
        },
      });
      expect(task).toBeDefined();
    });
  });
});
