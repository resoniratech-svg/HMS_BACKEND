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

describe('Receptionist Portal Phase 6: Admissions & Beds (Module 8, Rules 8 & 9)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let adminToken: string;
  let receptionistToken: string;
  let receptionistUser: any;
  let doctorUser: any;
  let department: any;
  let counterLocation: any;
  let openLedgerId: string;
  let wardLocation: any;
  let bed1: any;
  let bed2: any;
  let icuBed: any;
  let testPatient: any;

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
        code: `MED-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Internal Medicine',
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
        name: 'Geeta Verma',
        email: `geeta.${uniq()}@test.local`,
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
        name: 'Dr. Suresh Kumar',
        email: `dr.suresh.${uniq()}@test.local`,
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
        name: 'Admission Desk Counter',
        status: 'active',
      },
    });

    // Create Ward & Room Hierarchy
    wardLocation = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'ward',
        code: `WRD-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'General Male Ward',
        status: 'active',
      },
    });

    const roomLocation = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        parentId: wardLocation.id,
        locationType: 'room',
        code: `RM-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Room 101',
        status: 'active',
      },
    });

    // Create Beds
    bed1 = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        parentId: roomLocation.id,
        locationType: 'bed',
        code: `BED-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'General Bed 1',
        bedStatus: 'available',
        status: 'active',
      },
    });

    bed2 = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        parentId: roomLocation.id,
        locationType: 'bed',
        code: `BED-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'General Bed 2',
        bedStatus: 'available',
        status: 'active',
      },
    });

    icuBed = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'bed',
        code: `ICU-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'ICU Bed 01',
        bedStatus: 'available',
        status: 'active',
      },
    });

    testPatient = await prisma.patient.create({
      data: {
        hospitalId: fixture.hospital.id,
        patientNo: `PAT-${uniq().slice(0, 5).toUpperCase()}`,
        title: 'Mr',
        fullName: 'Vikram Malhotra',
        gender: 'male',
        mobile: randomMobile(),
        city: 'Bengaluru',
        payer: { type: 'cash' },
        status: 'active',
      },
    });

    // Open shift cash ledger for deposit acceptance
    const ledgerRes = await request(app)
      .post(`${HOSPITAL_API}/reception/cash-ledgers/open`)
      .set('Authorization', `Bearer ${receptionistToken}`)
      .send({
        counterId: counterLocation.id,
        shiftName: 'Admissions Desk Shift',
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

  describe('Live Bed Board (Module 8a)', () => {
    it('retrieves live bed board with category statistics and occupancy mapping', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/admissions/bed-board`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.stats).toBeDefined();
      expect(res.body.data.stats.total).toBeGreaterThanOrEqual(3);
      expect(res.body.data.stats.available).toBeGreaterThanOrEqual(3);
      expect(res.body.data.wards.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Bed Reservation Lifecycle', () => {
    let reservationEnc: any;

    beforeAll(async () => {
      reservationEnc = await prisma.encounter.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterNo: `IPD-${uniq().slice(0, 5).toUpperCase()}`,
          encounterType: 'ipd',
          patientId: testPatient.id,
          doctorUserId: doctorUser.id,
          departmentId: department.id,
          status: 'open',
        },
      });
    });

    it('reserves an available bed for an incoming patient', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/reserve`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: reservationEnc.id,
          bedId: bed2.id,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.bed.bedStatus).toBe('reserved');

      // Verify DB status
      const updatedBed = await prisma.location.findUnique({ where: { id: bed2.id } });
      expect(updatedBed?.bedStatus).toBe('reserved');
    });

    it('cancels bed reservation and reverts bed to available', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/cancel-reservation`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: reservationEnc.id,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.bed.bedStatus).toBe('available');
    });
  });

  describe('IPD Patient Admission (Module 8b & Rule 6)', () => {
    let admittedEncounter: any;

    it('successfully admits patient with bed allocation, attendants, and initial deposit', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/admit`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          patientId: testPatient.id,
          doctorId: doctorUser.id,
          departmentId: department.id,
          bedId: bed1.id,
          admissionReason: 'Severe acute pancreatitis',
          admissionType: 'planned',
          payer: { type: 'cash' },
          attendants: [
            {
              name: 'Meena Malhotra',
              relation: 'Spouse',
              mobile: '9876543210',
              passCount: 2,
            },
          ],
          initialDeposit: {
            amount: 5000,
            paymentSplits: [{ mode: 'cash', amount: 5000 }],
            counterId: counterLocation.id,
            ledgerId: openLedgerId,
            remarks: 'Admission advance deposit',
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.encounter).toBeDefined();
      expect(res.body.data.encounter.encounterNo).toMatch(/^IPD-/);
      expect(res.body.data.encounter.status).toBe('admitted');
      expect(res.body.data.bed.bedStatus).toBe('occupied');
      expect(res.body.data.allocation.status).toBe('occupied');
      expect(res.body.data.depositPayment).toBeDefined();
      expect(Number(res.body.data.depositPayment.amount)).toBe(5000);

      admittedEncounter = res.body.data.encounter;
    });

    it('retrieves printable admission form with attendant pass details', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/admissions/admissions/${admittedEncounter.id}/print`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.encounter.ipdNumber).toBe(admittedEncounter.encounterNo);
      expect(res.body.data.encounter.attendants.length).toBe(1);
      expect(res.body.data.patient.fullName).toBe('Vikram Malhotra');
    });

    it('transfers patient to ICU bed, releases old bed to cleaning, and triggers housekeeping task (Rule 9)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/transfer`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: admittedEncounter.id,
          targetBedId: icuBed.id,
          reason: 'Sudden respiratory distress requiring intensive monitoring',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify old bed is set to cleaning
      const oldBed = await prisma.location.findUnique({ where: { id: bed1.id } });
      expect(oldBed?.bedStatus).toBe('cleaning');

      // Verify target bed is allocated
      const updatedEnc = await prisma.encounter.findUnique({ where: { id: admittedEncounter.id } });
      expect(updatedEnc?.currentBedId).toBe(icuBed.id);

      // Verify housekeeping task created for old bed (Rule 9)
      const cleaningTask = await prisma.task.findFirst({
        where: {
          hospitalId: fixture.hospital.id,
          locationId: bed1.id,
          taskType: 'housekeeping',
        },
      });
      expect(cleaningTask).toBeDefined();
      expect(cleaningTask?.status).toBe('pending');
    });
  });

  describe('Bed Maintenance Actions (Block / Unblock / Cleaning Done)', () => {
    it('marks a cleaning bed as clean and returns it to available status', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/beds/${bed1.id}/action`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          action: 'mark_cleaned',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.bedStatus).toBe('available');
    });

    it('blocks a bed for maintenance', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/beds/${bed2.id}/action`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          action: 'block',
          reason: 'Electrical socket repair',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.bedStatus).toBe('blocked');
      expect(res.body.data.blockReason).toBe('Electrical socket repair');
    });

    it('unblocks a bed returning it to available status', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/beds/${bed2.id}/action`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          action: 'unblock',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.bedStatus).toBe('available');
      expect(res.body.data.blockReason).toBeNull();
    });
  });

  describe('Discharge Desk & Bed Release (Module 8d, Rules 8 & 9)', () => {
    let dischargeEncounter: any;
    let dischargeBed: any;

    beforeAll(async () => {
      dischargeBed = await prisma.location.create({
        data: {
          hospitalId: fixture.hospital.id,
          locationType: 'bed',
          code: `BED-${uniq().slice(0, 4).toUpperCase()}`,
          name: 'Discharge Desk Test Bed',
          bedStatus: 'occupied',
          status: 'active',
        },
      });

      dischargeEncounter = await prisma.encounter.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterNo: `IPD-${uniq().slice(0, 5).toUpperCase()}`,
          encounterType: 'ipd',
          patientId: testPatient.id,
          doctorUserId: doctorUser.id,
          departmentId: department.id,
          currentBedId: dischargeBed.id,
          admittedAt: new Date(),
          status: 'admitted',
        },
      });

      await prisma.encounterLocation.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterId: dischargeEncounter.id,
          bedId: dischargeBed.id,
          status: 'occupied',
          occupiedAt: new Date(),
          reason: 'admission',
        },
      });
    });

    it('reports clearance checklist as not ready for release prior to final bill settlement', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/admissions/discharge-checklist/${dischargeEncounter.id}`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.checklist.readyForRelease).toBe(false);
      expect(res.body.data.checklist.isBillSettled).toBe(false);
    });

    it('blocks bed release with 400 when final bill is not settled (Rule 8)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/release-bed`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: dischargeEncounter.id,
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('UNSETTLED_BILL_RELEASE_BLOCKED');
    });

    it('settles final bill and successfully releases bed with housekeeping task generation (Rules 8 & 9)', async () => {
      // 1. Post a bed charge
      const charge = await prisma.charge.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterId: dischargeEncounter.id,
          patientId: testPatient.id,
          sourceType: 'bed_day',
          serviceCode: 'BED-GEN',
          serviceName: 'General Bed 1 Day',
          serviceDate: new Date(),
          qty: 1,
          rate: 1000,
          gross: 1000,
          net: 1000,
          patientShare: 1000,
          status: 'unbilled',
        },
      });

      // 2. Settle final bill
      await request(app)
        .post(`${HOSPITAL_API}/reception/billing/ipd/final`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: dischargeEncounter.id,
          patientId: testPatient.id,
          paymentSplits: [{ mode: 'cash', amount: 1000 }],
          counterId: counterLocation.id,
          ledgerId: openLedgerId,
        });

      // 3. Now bed release must succeed
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/release-bed`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: dischargeEncounter.id,
          clearanceNotes: 'All dues cleared, attendant passes returned',
          gatePassIssued: true,
          attendantPassesReturned: true,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.discharged).toBe(true);

      // Verify encounter status is closed
      const closedEnc = await prisma.encounter.findUnique({ where: { id: dischargeEncounter.id } });
      expect(closedEnc?.status).toBe('closed');
      expect(closedEnc?.dischargedAt).toBeDefined();

      // Verify bed status is cleaning (Rule 9)
      const cleanedBed = await prisma.location.findUnique({ where: { id: dischargeBed.id } });
      expect(cleanedBed?.bedStatus).toBe('cleaning');

      // Verify housekeeping cleaning task created (Rule 9)
      expect(res.body.data.cleaningTask).toBeDefined();
      expect(res.body.data.cleaningTask.taskType).toBe('housekeeping');
    });

    it('retrieves printable gate pass and discharge clearance slip', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/admissions/discharges/${dischargeEncounter.id}/print`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.gatePass.gatePassNo).toBe(`GP-${dischargeEncounter.encounterNo}`);
      expect(res.body.data.gatePass.patientName).toBe('Vikram Malhotra');
      expect(res.body.data.gatePass.gatePassIssued).toBe(true);
    });
  });
});
