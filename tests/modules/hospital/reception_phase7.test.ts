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
import { runReceptionNightAudit } from '../../../src/jobs/hospital/receptionNightAudit';
import { runReceptionNoShowMarker } from '../../../src/jobs/hospital/receptionNoShowMarker';

describe('Receptionist Portal Phase 7: Emergency Desk, Handover, Reports & Background Jobs', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let receptionistToken: string;
  let receptionistUser: any;
  let receptionCounter: any;
  let doctorUser: any;
  let erDepartment: any;
  let erBed: any;
  let erPriceItem: any;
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
        name: 'Emergency Receptionist',
        email: `er.recep.${uniq()}@test.local`,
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
        departmentId: erDepartment.id,
        name: 'Dr. Trauma Specialist',
        email: `dr.trauma.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'doctor',
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
      },
    });

    receptionCounter = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'counter',
        code: `CNTR-ER-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Emergency Counter 1',
        status: 'active',
      },
    });

    erBed = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'bed',
        code: `ER-BED-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Trauma Bay 1',
        bedStatus: 'available',
        status: 'active',
        attributes: { bed_type_code: 'icu' },
      },
    });

    erPriceItem = await prisma.priceItem.create({
      data: {
        hospitalId: fixture.hospital.id,
        priceType: 'lab_test',
        itemCode: `STAT-CBC-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'STAT Complete Blood Count & Crossmatch',
        departmentId: erDepartment.id,
        amount: 850.0,
        effectiveFrom: new Date(),
        status: 'active',
      },
    });

    openLedger = await prisma.cashLedger.create({
      data: {
        hospitalId: fixture.hospital.id,
        ledgerNo: `CSH-ER-${uniq().slice(0, 4).toUpperCase()}`,
        counterId: receptionCounter.id,
        userId: receptionistUser.id,
        shiftName: 'Night Shift',
        openingBalance: 3000.0,
        status: 'open',
      },
    });
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  // ──────────────────────────────────────────────────────────────────────────
  // MODULE 9: EMERGENCY DESK
  // ──────────────────────────────────────────────────────────────────────────
  describe('Module 9: Emergency Desk (Pre-Alerts, Triage, MLC, Fast-Track)', () => {
    let createdPreAlert: any;
    let emergencyEncounter: any;

    it('creates an incoming ambulance pre-alert', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/emergency/pre-alerts`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          ambulanceNo: 'DL-01-AMB-108',
          incomingFrom: 'Highway Accident Site KM 42',
          etaMinutes: 12,
          caseType: 'trauma',
          vitals: {
            bp: '90/60',
            pulse: '124',
            spo2: '92%',
            gcs: 'E2V2M4 (8/15)',
          },
          paramedicName: 'Ramesh Singh',
          paramedicMobile: '9876543210',
          notes: 'Severe blunt chest trauma, unconscious male',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.encounterType).toBe('emergency');
      expect(res.body.data.triageLevel).toBe('red');
      expect(res.body.data.preAlert.ambulanceNo).toBe('DL-01-AMB-108');
      createdPreAlert = res.body.data;
    });

    it('lists active incoming emergency pre-alerts', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/emergency/pre-alerts`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      const found = res.body.data.find((p: any) => p.id === createdPreAlert.id);
      expect(found).toBeDefined();
    });

    it('registers an Unknown patient with red triage and MLC details without advance payment block', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/emergency/register`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          isUnknown: true,
          estimatedAge: 32,
          gender: 'male',
          triageLevel: 'red',
          bedId: erBed.id,
          departmentId: erDepartment.id,
          doctorUserId: doctorUser.id,
          chiefComplaint: 'Unconscious vehicular accident with head trauma',
          preAlertId: createdPreAlert.id,
          mlc: true,
          mlcDetails: {
            policeStation: 'Civil Lines Police Station',
            constableName: 'Suresh Kumar',
            constableBeltNo: 'HC-402',
            firGdNo: 'GD-89/2026',
            incidentType: 'rta',
            incidentLocation: 'Highway flyover junction',
            broughtBy: {
              name: '108 Ambulance EMT Ramesh',
              mobile: '9876543210',
              category: '108_ambulance',
            },
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      const { encounter, patient, bed } = res.body.data;

      expect(patient.fullName).toContain('Unknown Male ~32y');
      expect(patient.flags).toContain('unknown');
      expect(patient.flags).toContain('mlc');
      expect(encounter.encounterType).toBe('emergency');
      expect(encounter.triageLevel).toBe('red');
      expect(encounter.mlc).toBe(true);
      expect(encounter.mlcNo).toMatch(/^MLC-/);

      // Verify bed allocation
      expect(bed.id).toBe(erBed.id);
      expect(bed.bedStatus).toBe('occupied');

      emergencyEncounter = encounter;
    });

    it('creates fast-track diagnostic orders without prepayment requirement (Rule 10)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/emergency/orders/fast-track`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: emergencyEncounter.id,
          orders: [
            {
              priceItemId: erPriceItem.id,
              quantity: 1,
              priority: 'stat',
              clinicalInstructions: 'Immediate blood crossmatch and CBC for trauma laparotomy',
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.orders.length).toBe(1);
      expect(res.body.data.orders[0].paymentStatus).toBe('unpaid');
      expect(res.body.data.orders[0].status).toBe('placed');
      expect(res.body.data.orders[0].priority).toBe('stat');
    });

    it('generates printable MLC Intimation form for police authorities', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/emergency/mlc/${emergencyEncounter.id}/intimation`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.mlcNo).toBe(emergencyEncounter.mlcNo);
      expect(res.body.data.mlcDetails.policeStation).toBe('Civil Lines Police Station');
      expect(res.body.data.mlcDetails.constableBeltNo).toBe('HC-402');
      expect(res.body.data.intimationFormattedText).toContain('MEDICO-LEGAL CASE INTIMATION');
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // SHIFT HANDOVER
  // ──────────────────────────────────────────────────────────────────────────
  describe('Shift Handover & Reconciliation', () => {
    it('retrieves shift handover summary with cash and digital collection totals', async () => {
      // Record cash payment and UPI payment under this ledger
      await prisma.payment.create({
        data: {
          hospitalId: fixture.hospital.id,
          paymentNo: `PAY-CSH-${uniq().slice(0, 4)}`,
          paymentType: 'receipt',
          amount: 1500.0,
          cashAmount: 1500.0,
          splits: [{ mode: 'cash', amount: 1500.0 }],
          ledgerId: openLedger.id,
          counterId: receptionCounter.id,
          status: 'done',
        },
      });

      await prisma.payment.create({
        data: {
          hospitalId: fixture.hospital.id,
          paymentNo: `PAY-UPI-${uniq().slice(0, 4)}`,
          paymentType: 'receipt',
          amount: 2200.0,
          cashAmount: 0.0,
          splits: [{ mode: 'upi', amount: 2200.0, reference: 'UPI/123456789' }],
          ledgerId: openLedger.id,
          counterId: receptionCounter.id,
          status: 'done',
        },
      });

      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/cash-ledgers/${openLedger.id}/handover-summary`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const data = res.body.data;
      expect(data.ledger.id).toBe(openLedger.id);
      expect(data.cashDrawer.openingFloat).toBe(3000.0);
      expect(data.collectionsByMode.cash.collected).toBeGreaterThanOrEqual(1500.0);
      expect(data.collectionsByMode.upi.collected).toBeGreaterThanOrEqual(2200.0);
      expect(data.shiftActivity.totalPaymentsProcessed).toBeGreaterThanOrEqual(2);
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // MODULE 10: REPORTS
  // ──────────────────────────────────────────────────────────────────────────
  describe('Module 10: Operational Reports', () => {
    it('generates Daily Collection Register with mode breakdown', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/reports/collections`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.summary.totalCollections).toBeGreaterThan(0);
      expect(res.body.data.records.length).toBeGreaterThan(0);
    });

    it('exports Daily Collection Register as binary Excel spreadsheet', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/reports/collections?format=excel`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      expect(res.headers['content-disposition']).toContain('attachment');
    });

    it('generates OPD Consultation Register with doctor summaries', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/reports/opd-consultations`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.doctorsSummary)).toBe(true);
    });

    it('generates Bed Occupancy Report with category counts and occupancy percentage', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/reports/bed-occupancy`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalBeds).toBeGreaterThanOrEqual(1);
      expect(res.body.data.occupancyPercentage).toBeGreaterThanOrEqual(0);
      expect(res.body.data.statusCounts.occupied).toBeGreaterThanOrEqual(1);
    });

    it('generates Department Billing Summary', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/reports/department-billing`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.categories)).toBe(true);
    });

    it('generates Discount Register', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/reports/discounts`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalDiscountGiven).toBeGreaterThanOrEqual(0);
    });

    it('generates Refund Register', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/reports/refunds`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.records)).toBe(true);
    });

    it('generates Cancellation Register and No-Show Register', async () => {
      const cancelRes = await request(app)
        .get(`${HOSPITAL_API}/reception/reports/cancellations`)
        .set('Authorization', `Bearer ${receptionistToken}`);
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.success).toBe(true);

      const noShowRes = await request(app)
        .get(`${HOSPITAL_API}/reception/reports/no-shows`)
        .set('Authorization', `Bearer ${receptionistToken}`);
      expect(noShowRes.status).toBe(200);
      expect(noShowRes.body.success).toBe(true);
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // SCHEDULED BACKGROUND JOBS
  // ──────────────────────────────────────────────────────────────────────────
  describe('Scheduled Background Jobs (Night Audit & No-Show Marker)', () => {
    it('executes Night Audit job, detecting unclosed ledgers and issuing warnings', async () => {
      const auditResult = await runReceptionNightAudit();
      expect(auditResult.unclosedLedgersCount).toBeGreaterThanOrEqual(1);
      expect(auditResult.warningsIssued).toBeGreaterThanOrEqual(1);

      // Verify notification in database
      const notif = await prisma.notification.findFirst({
        where: {
          hospitalId: fixture.hospital.id,
          userId: receptionistUser.id,
          type: 'ledger_unclosed_warning',
        },
      });
      expect(notif).toBeDefined();
      expect(notif?.title).toContain('Unclosed Cash Ledger');
    });

    it('executes End-of-Day No-Show Marker job, transitioning unattended appointments', async () => {
      // Create past appointment in waiting queue
      const patient = await prisma.patient.create({
        data: {
          hospitalId: fixture.hospital.id,
          patientNo: `PAT-NS-${uniq().slice(0, 4)}`,
          title: 'Mr',
          fullName: 'Unattended Patient',
          gender: 'male',
        },
      });

      const yesterday = new Date(Date.now() - 24 * 3600 * 1000);
      const pastEncounter = await prisma.encounter.create({
        data: {
          hospitalId: fixture.hospital.id,
          patientId: patient.id,
          encounterType: 'opd',
          encounterNo: `OPD-NS-${uniq().slice(0, 4)}`,
          queueStatus: 'booked',
          status: 'open',
          scheduledAt: yesterday,
        },
      });

      const noShowResult = await runReceptionNoShowMarker();
      expect(noShowResult.markedNoShowCount).toBeGreaterThanOrEqual(1);

      // Verify status transitioned to no_show
      const updated = await prisma.encounter.findUnique({ where: { id: pastEncounter.id } });
      expect(updated?.queueStatus).toBe('no_show');
    });
  });
});
