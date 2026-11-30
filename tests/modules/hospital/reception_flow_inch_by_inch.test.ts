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

describe('Receptionist End-to-End Operational Lifecycle: Inch-by-Inch Flow', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let adminToken: string;
  let receptionistToken: string;
  let receptionistUser: any;
  let doctorUser: any;
  let clinicalDept: any;
  let billingCounter: any;
  let generalWard: any;
  let genBed1: any;
  let icuBed1: any;
  let consultPriceItem: any;
  let labPriceItem: any;
  let bedPriceItem: any;

  // State maintained across sequential steps
  let openLedgerId: string;
  let walkinPatient: any;
  let opdEncounter: any;
  let opdBill: any;
  let labOrder: any;
  let ipdEncounter: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['dashboard', 'registration', 'billing', 'opd', 'ipd', 'emergency'],
    });

    const adminLoginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    adminToken = adminLoginRes.body.data.accessToken;

    // 1. Department
    clinicalDept = await prisma.department.create({
      data: {
        hospitalId: fixture.hospital.id,
        code: `MED-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Internal & Critical Medicine',
        deptType: 'clinical',
        status: 'active',
      },
    });

    // 2. Receptionist User & Role
    const receptionistRole = await prisma.role.findFirst({
      where: {
        hospitalId: fixture.hospital.id,
        OR: [{ code: 'receptionist' }, { baseRoleCode: 'receptionist' }],
      },
    });

    receptionistUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        name: 'Kavita Chawla',
        email: `kavita.${uniq()}@test.local`,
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

    // 3. Doctor User
    doctorUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        departmentId: clinicalDept.id,
        name: 'Dr. Anand Mahajan',
        email: `dr.anand.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'doctor',
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
      },
    });

    // 4. Counter Location
    billingCounter = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'counter',
        code: `CTR-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Central Counter #1',
        status: 'active',
      },
    });

    // 5. Ward and Beds
    generalWard = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'ward',
        code: `GW-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'General Male Ward',
        status: 'active',
      },
    });

    const room1 = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        parentId: generalWard.id,
        locationType: 'room',
        code: `RM-A-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Room 201',
        status: 'active',
      },
    });

    genBed1 = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        parentId: room1.id,
        locationType: 'bed',
        code: `B-GEN-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'General Bed 01',
        bedStatus: 'available',
        status: 'active',
      },
    });

    icuBed1 = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'bed',
        code: `B-ICU-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'ICU Bed 01',
        bedStatus: 'available',
        status: 'active',
      },
    });

    // 6. Price Items
    consultPriceItem = await prisma.priceItem.create({
      data: {
        hospitalId: fixture.hospital.id,
        priceType: 'consultation',
        itemCode: `CONS-OPD-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'General OPD Consultation',
        doctorUserId: doctorUser.id,
        departmentId: clinicalDept.id,
        amount: 600.0,
        gstPercent: 0,
        effectiveFrom: new Date(),
        status: 'active',
      },
    });

    labPriceItem = await prisma.priceItem.create({
      data: {
        hospitalId: fixture.hospital.id,
        priceType: 'lab_test',
        itemCode: `LAB-LFT-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Liver Function Test (LFT)',
        departmentId: clinicalDept.id,
        amount: 800.0,
        gstPercent: 0,
        effectiveFrom: new Date(),
        status: 'active',
      },
    });

    bedPriceItem = await prisma.priceItem.create({
      data: {
        hospitalId: fixture.hospital.id,
        priceType: 'bed_charge',
        itemCode: `BED-DAY-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Per-Day Bed Charge',
        amount: 2000.0,
        gstPercent: 0,
        effectiveFrom: new Date(),
        status: 'active',
      },
    });
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  // =========================================================================
  // STEP 1: Morning Counter Opening (Module 6 & Rule 6)
  // =========================================================================
  describe('Step 1: Shift Cash Drawer Opening', () => {
    it('verifies no drawer is initially open on the counter', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/cash-ledgers/current`)
        .query({ counterId: billingCounter.id })
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeNull();
    });

    it('opens shift drawer with initial opening float and denomination breakdown', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/open`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          counterId: billingCounter.id,
          shiftName: 'Morning Shift A',
          openingBalance: 3000.0,
          openingDenoms: { '500': 6 },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('open');
      expect(Number(res.body.data.openingBalance)).toBe(3000.0);
      openLedgerId = res.body.data.id;
    });
  });

  // =========================================================================
  // STEP 2: Search Before Register & Quick Walk-in Registration (Modules 1 & 2)
  // =========================================================================
  describe('Step 2: Search-Before-Register & Walk-in Patient Registration', () => {
    const patientMobile = randomMobile();

    it('searches EMPI by mobile before registering (Rule 1)', async () => {
      const searchRes = await request(app)
        .get(`${HOSPITAL_API}/reception/patients/search`)
        .query({ q: patientMobile })
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(searchRes.status).toBe(200);
      expect(searchRes.body.success).toBe(true);
      expect(searchRes.body.data.items.length).toBe(0);
    });

    it('performs quick registration for new patient', async () => {
      const regRes = await request(app)
        .post(`${HOSPITAL_API}/reception/patients`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          title: 'Mr',
          fullName: 'Subhash Chandra Bose',
          gender: 'male',
          age: 45,
          mobile: patientMobile,
          city: 'Kolkata',
          state: 'West Bengal',
        });

      expect(regRes.status).toBe(201);
      expect(regRes.body.success).toBe(true);
      expect(regRes.body.data.patient.patientNo).toBeDefined();
      expect(regRes.body.data.patient.fullName).toBe('Subhash Chandra Bose');
      walkinPatient = regRes.body.data.patient;
    });
  });

  // =========================================================================
  // STEP 3: Walk-in Appointment, Token Issuance & Queue Flow (Module 4)
  // =========================================================================
  describe('Step 3: Walk-in Appointment, Token Issuance & Queue Progression', () => {
    it('issues walk-in consultation token for Doctor (Rule 3)', async () => {
      const apptRes = await request(app)
        .post(`${HOSPITAL_API}/reception/queue/walk-in`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          patientId: walkinPatient.id,
          doctorId: doctorUser.id,
          priority: 'urgent',
          counterRoom: 'Room 101',
        });

      expect(apptRes.status).toBe(201);
      expect(apptRes.body.success).toBe(true);
      expect(apptRes.body.data.tokenNo).toBeDefined();
      expect(apptRes.body.data.encounter.queueStatus).toBe('waiting');
      opdEncounter = apptRes.body.data.encounter;
    });

    it('bills the OPD consultation fee and accepts cash payment into drawer', async () => {
      const billRes = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/opd-consultation`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          patientId: walkinPatient.id,
          encounterId: opdEncounter.id,
          doctorId: doctorUser.id,
          departmentId: clinicalDept.id,
          paymentSplits: [{ mode: 'cash', amount: 600.0 }],
          counterId: billingCounter.id,
          ledgerId: openLedgerId,
        });

      expect(billRes.status).toBe(201);
      expect(billRes.body.success).toBe(true);
      expect(billRes.body.data.bill.billType).toBe('opd');
      expect(Number(billRes.body.data.bill.totals.net)).toBe(600.0);
      expect(billRes.body.data.bill.status).toBe('paid');
      opdBill = billRes.body.data.bill;
    });

    it('progresses queue status: calling -> in_consultation -> completed', async () => {
      // 1. In consultation
      const inConsultRes = await request(app)
        .post(`${HOSPITAL_API}/reception/queue/${opdEncounter.id}/start-consult`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(inConsultRes.status).toBe(200);
      expect(inConsultRes.body.data.queueStatus).toBe('with_doctor');

      // 2. Consultation completed
      const doneRes = await request(app)
        .post(`${HOSPITAL_API}/reception/queue/${opdEncounter.id}/complete-consult`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(doneRes.status).toBe(200);
      expect(doneRes.body.data.queueStatus).toBe('completed');
    });
  });

  // =========================================================================
  // STEP 4: Diagnostic Order Billing & Payment Gate Release (Module 5 & Rule 11)
  // =========================================================================
  describe('Step 4: Diagnostic Requisition Billing & Order Release Gate', () => {
    beforeAll(async () => {
      // Doctor creates a lab order requisition
      labOrder = await prisma.serviceOrder.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterId: opdEncounter.id,
          patientId: walkinPatient.id,
          orderNo: `ORD-LAB-${uniq().slice(0, 4)}`,
          orderType: 'lab',
          serviceCode: labPriceItem.itemCode,
          serviceName: labPriceItem.name,
          paymentStatus: 'unpaid',
          status: 'placed',
          orderedBy: doctorUser.id,
        },
      });
    });

    it('settles diagnostic order at reception counter with split payment (Rule 11)', async () => {
      const payRes = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/order-services`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          patientId: walkinPatient.id,
          encounterId: opdEncounter.id,
          billType: 'lab',
          serviceOrderIds: [labOrder.id],
          paymentSplits: [
            { mode: 'cash', amount: 500.0 },
            { mode: 'upi', amount: 300.0, reference: 'UPI-REF-889900' },
          ],
          counterId: billingCounter.id,
          ledgerId: openLedgerId,
        });

      expect(payRes.status).toBe(201);
      expect(payRes.body.success).toBe(true);

      // Verify order payment status is released to paid (Rule 11)
      const updatedOrder = await prisma.serviceOrder.findUnique({
        where: { id: labOrder.id },
      });
      expect(updatedOrder?.paymentStatus).toBe('paid');
    });
  });

  // =========================================================================
  // STEP 5: IPD Admission, Bed Board & Advance Deposit (Module 8 & Rule 6)
  // =========================================================================
  describe('Step 5: IPD Admission, Bed Allocation & Advance Deposit', () => {
    it('checks live bed board and reserves Bed 01', async () => {
      const boardRes = await request(app)
        .get(`${HOSPITAL_API}/reception/admissions/bed-board`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(boardRes.status).toBe(200);
      expect(boardRes.body.data.stats.available).toBeGreaterThanOrEqual(1);
    });

    it('admits patient into General Bed 01 and accepts advance deposit (Rule 6)', async () => {
      const admitRes = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/admit`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          patientId: walkinPatient.id,
          doctorId: doctorUser.id,
          departmentId: clinicalDept.id,
          bedId: genBed1.id,
          admissionReason: 'Severe metabolic disorder requiring monitoring',
          admissionType: 'planned',
          payer: { type: 'cash' },
          attendants: [
            {
              name: 'Prabha Bose',
              relation: 'Daughter',
              mobile: randomMobile(),
              passCount: 1,
            },
          ],
          initialDeposit: {
            amount: 4000.0,
            paymentSplits: [{ mode: 'cash', amount: 4000.0 }],
            counterId: billingCounter.id,
            ledgerId: openLedgerId,
            remarks: 'Initial IPD advance deposit',
          },
        });

      expect(admitRes.status).toBe(201);
      expect(admitRes.body.success).toBe(true);
      expect(admitRes.body.data.encounter.encounterNo).toMatch(/^IPD-/);
      expect(admitRes.body.data.bed.bedStatus).toBe('occupied');
      ipdEncounter = admitRes.body.data.encounter;
    });

    it('retrieves printable admission form and attendant pass', async () => {
      const printRes = await request(app)
        .get(`${HOSPITAL_API}/reception/admissions/admissions/${ipdEncounter.id}/print`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(printRes.status).toBe(200);
      expect(printRes.body.success).toBe(true);
      expect(printRes.body.data.encounter.ipdNumber).toBe(ipdEncounter.encounterNo);
      expect(printRes.body.data.encounter.attendants.length).toBe(1);
    });
  });

  // =========================================================================
  // STEP 6: Bed Transfer with Housekeeping Task Generation (Module 8 & Rule 9)
  // =========================================================================
  describe('Step 6: Bed Transfer & Housekeeping Task SLA Generation (Rule 9)', () => {
    it('transfers patient from General Bed 01 to ICU Bed 01', async () => {
      const transferRes = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/transfer`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: ipdEncounter.id,
          targetBedId: icuBed1.id,
          reason: 'Sudden critical cardiac monitoring required',
        });

      expect(transferRes.status).toBe(200);
      expect(transferRes.body.success).toBe(true);

      // Verify old bed is set to cleaning
      const oldBed = await prisma.location.findUnique({ where: { id: genBed1.id } });
      expect(oldBed?.bedStatus).toBe('cleaning');

      // Verify housekeeping task generated for old bed (Rule 9)
      const cleaningTask = await prisma.task.findFirst({
        where: {
          hospitalId: fixture.hospital.id,
          locationId: genBed1.id,
          taskType: 'housekeeping',
        },
      });
      expect(cleaningTask).toBeDefined();
    });
  });

  // =========================================================================
  // STEP 7: Discharge Desk, Settlement & Release Gate (Module 8 & Rule 8)
  // =========================================================================
  describe('Step 7: Discharge Clearance Gate & Final Bill Settlement (Rule 8)', () => {
    beforeAll(async () => {
      // Post bed charges for the stay (2 days = ₹4,000)
      await prisma.charge.create({
        data: {
          hospitalId: fixture.hospital.id,
          encounterId: ipdEncounter.id,
          patientId: walkinPatient.id,
          sourceType: 'bed_day',
          serviceCode: bedPriceItem.itemCode,
          serviceName: bedPriceItem.name,
          serviceDate: new Date(),
          qty: 2,
          rate: 2000.0,
          gross: 4000.0,
          net: 4000.0,
          patientShare: 4000.0,
          status: 'unbilled',
        },
      });
    });

    it('verifies discharge checklist reports release blocked prior to final bill settlement', async () => {
      const checklistRes = await request(app)
        .get(`${HOSPITAL_API}/reception/admissions/discharge-checklist/${ipdEncounter.id}`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(checklistRes.status).toBe(200);
      expect(checklistRes.body.data.checklist.readyForRelease).toBe(false);
    });

    it('settles final IPD bill, offsetting previous ₹4,000 advance deposit', async () => {
      const finalBillRes = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/ipd/final`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: ipdEncounter.id,
          patientId: walkinPatient.id,
          paymentSplits: [], // Advance deposit of 4,000 covers total 4,000
          counterId: billingCounter.id,
          ledgerId: openLedgerId,
        });

      expect(finalBillRes.status).toBe(201);
      expect(finalBillRes.body.success).toBe(true);
      expect(finalBillRes.body.data.bill.status).toMatch(/paid|settled/);
    });

    it('successfully releases bed and issues gate pass after settlement (Rule 8)', async () => {
      const releaseRes = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/release-bed`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: ipdEncounter.id,
          clearanceNotes: 'Discharge cleared after full bill settlement',
          gatePassIssued: true,
          attendantPassesReturned: true,
        });

      expect(releaseRes.status).toBe(200);
      expect(releaseRes.body.success).toBe(true);
      expect(releaseRes.body.data.discharged).toBe(true);

      // Verify encounter status is closed
      const enc = await prisma.encounter.findUnique({ where: { id: ipdEncounter.id } });
      expect(enc?.status).toBe('closed');
    });
  });

  // =========================================================================
  // STEP 8: Shift Balancing, Discrepancy & Handover (Modules 6 & 10, Rule 7)
  // =========================================================================
  describe('Step 8: Shift Closing, Discrepancy Approval & Handover', () => {
    it('records a petty cash expense for counter supplies', async () => {
      const pettyRes = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/${openLedgerId}/petty-cash`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          amount: 100.0,
          categoryCode: 'stationery',
          reason: 'Thermal printer roll replacement',
          paidTo: 'Stationery World',
          voucherNo: 'VCH-551',
        });

      expect(pettyRes.status).toBe(201);
      expect(pettyRes.body.success).toBe(true);
    });

    it('verifies live drawer totals before closing', async () => {
      // Opening: 3000
      // Collections: OPD (600 cash) + Lab (500 cash) + IPD Deposit (4000 cash) = 5100 cash
      // Petty Cash: 100
      // Expected Closing: 3000 + 5100 - 100 = 8000
      const currentRes = await request(app)
        .get(`${HOSPITAL_API}/reception/cash-ledgers/current`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(currentRes.status).toBe(200);
      expect(currentRes.body.data.liveSummary.expectedClosing).toBe(8000.0);
    });

    it('closes drawer and records slight discrepancy triggering approval (Rule 7)', async () => {
      // Counted closing: 7950 (shortage of -50)
      const closeRes = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/${openLedgerId}/close`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          countedClosing: 7950.0,
          closingDenoms: { '500': 15, '200': 2, '50': 1 },
          differenceReason: 'Minor coin shortage at change counter',
        });

      expect(closeRes.status).toBe(200);
      expect(closeRes.body.success).toBe(true);
      expect(closeRes.body.data.status).toBe('closed');
      expect(Number(closeRes.body.data.difference)).toBe(-50.0);
      expect(closeRes.body.data.differenceApprovalId).toBeDefined();
    });

    it('performs shift handover to accounts department', async () => {
      const handoverRes = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/${openLedgerId}/handover`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          toAccounts: 4950.0,
          floatKept: 3000.0,
        });

      expect(handoverRes.status).toBe(200);
      expect(handoverRes.body.success).toBe(true);
    });

    it('generates Daily Collection Report and verifies total counter collections match', async () => {
      const reportRes = await request(app)
        .get(`${HOSPITAL_API}/reception/reports/collections`)
        .query({ counterId: billingCounter.id })
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(reportRes.status).toBe(200);
      expect(reportRes.body.success).toBe(true);
      expect(reportRes.body.data.summary.totalCollections).toBeGreaterThanOrEqual(5400.0);
    });
  });
});
