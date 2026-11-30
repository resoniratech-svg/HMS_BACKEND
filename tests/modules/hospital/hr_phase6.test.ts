import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import { env } from '../../../src/config/env';
import {
  createHospitalFixture,
  HOSPITAL_API,
  PASSWORD,
  randomMobile,
} from '../../helpers/hospitalTestHelper';

function makeToken(user: { id: string; hospitalId: string; role: string; subRole?: string | null }) {
  return jwt.sign(
    {
      sub: user.id,
      hospitalId: user.hospitalId,
      role: user.role,
      subRole: user.subRole || undefined,
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: 3600 },
  );
}

describe('HR Portal - Phase 6 (Hiring Pipeline & Separation / Exit Engine)', () => {
  let fixture: any;
  let hospitalId: string;
  let adminToken: string;

  let hrExecutiveUser: any;
  let hrExecutiveToken: string;

  let interviewerUser: any;

  let createdOpeningId: string;
  let createdCandidateId: string;
  let onboardedEmployeeId: string;

  let exitingDoctorUser: any;
  let exitingDoctorEmp: any;
  let activeEncounterId: string;
  let futureShiftId: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd', 'hr'],
    });
    hospitalId = fixture.hospital.id;

    // Login admin
    const loginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    adminToken = loginRes.body.data.accessToken;

    const roles = await prisma.role.findMany({ where: { hospitalId } });
    const hrRole = roles.find((r) => r.code === 'ROLE_HR' || r.baseRoleCode === 'hr') || roles[0];
    const doctorRole = roles.find((r) => r.code === 'ROLE_DOCTOR' || r.baseRoleCode === 'doctor') || roles[0];

    // Create HR Executive user
    hrExecutiveUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'HR Lead Sunita Verma',
        email: `hr.lead.${Date.now()}@test.local`,
        mobile: randomMobile(),
        passwordHash: fixture.adminUser.passwordHash,
        role: 'hr',
        subRole: 'hr_executive',
        roleId: hrRole.id,
        status: 'active',
        mustChangePassword: false,
      },
    });
    hrExecutiveToken = makeToken(hrExecutiveUser);

    // Create Doctor interviewer
    interviewerUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Alok Nath (HOD Cardiology)',
        email: `dr.alok.${Date.now()}@test.local`,
        mobile: randomMobile(),
        passwordHash: fixture.adminUser.passwordHash,
        role: 'doctor',
        subRole: 'consultant',
        roleId: doctorRole.id,
        status: 'active',
        mustChangePassword: false,
      },
    });

    // Create Doctor who will resign / exit
    exitingDoctorUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Siddharth Sen',
        email: `dr.siddharth.${Date.now()}@test.local`,
        mobile: randomMobile(),
        passwordHash: fixture.adminUser.passwordHash,
        role: 'doctor',
        subRole: 'consultant',
        roleId: doctorRole.id,
        status: 'active',
        mustChangePassword: false,
      },
    });

    exitingDoctorEmp = await prisma.employee.create({
      data: {
        hospitalId,
        employeeCode: 'EMP-EXIT-001',
        userId: exitingDoctorUser.id,
        fullName: exitingDoctorUser.name,
        email: exitingDoctorUser.email,
        mobile: exitingDoctorUser.mobile,
        status: 'active',
        job: {
          role_code: 'doctor',
          designation: 'Senior Resident',
          department: 'General Medicine',
          employment_type: 'permanent',
          joining_date: '2024-01-01',
        },
        salary: [
          {
            effective_from: '2024-01-01',
            basic: 60000,
            hra: 30000,
            conveyance: 5000,
            special_allowance: 25000,
            ctc: 1440000,
          },
        ],
      },
    });

    // Create active patient encounter where Dr. Siddharth is admitting doctor (Safety Guard Blocker 1)
    const patient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-EXIT-${Date.now().toString().slice(-6)}`,
        title: 'Mr',
        fullName: 'Inpatient Mr. Sharma',
        gender: 'male',
        dob: new Date('1980-05-15'),
        mobile: randomMobile(),
      },
    });

    const enc = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: patient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-EXIT-${Date.now().toString().slice(-6)}`,
        status: 'open',
        doctorUserId: exitingDoctorUser.id,
      },
    });
    activeEncounterId = enc.id;

    // Create future duty roster shift for Dr. Siddharth (Safety Guard Blocker 2)
    const futureShift = await prisma.dutyRoster.create({
      data: {
        hospitalId,
        employeeId: exitingDoctorEmp.id,
        userId: exitingDoctorUser.id,
        roleGroup: 'doctor',
        dutyDate: new Date('2026-12-15'),
        shiftName: 'IPD Night Ward Coverage',
        startsAt: new Date('2026-12-15T14:30:00Z'),
        endsAt: new Date('2026-12-15T22:30:00Z'),
        areaType: 'ward',
        status: 'published',
        absent: false,
      },
    });
    futureShiftId = futureShift.id;
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. HIRING PIPELINE & CANDIDATE ONBOARDING (FLOW F7)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('1. Hiring Pipeline & Candidate Onboarding', () => {
    it('1.1 should create a new Job Opening', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/hiring/openings`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          position: 'Consultant Interventional Cardiologist',
          roleCode: 'doctor',
          posts: 1,
          employmentType: 'permanent',
          requirements: {
            qualification: 'DM Cardiology / DNB',
            experienceYears: 5,
          },
          salaryRange: { min: 200000, max: 300000 },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.openingNo).toBeDefined();
      expect(res.body.data.status).toBe('open');

      createdOpeningId = res.body.data.id;
    });

    it('1.2 should register a candidate application for the opening', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/hiring/candidates`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          openingId: createdOpeningId,
          fullName: 'Dr. Meera Iyer',
          email: `dr.meera.${Date.now()}@test.local`,
          mobile: '9845012345',
          source: 'referral',
          details: { experienceYears: 6, currentHospital: 'Apex Heart Institute' },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.stage).toBe('applied');

      createdCandidateId = res.body.data.id;
    });

    it('1.3 should schedule an interview for the candidate', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/hiring/candidates/${createdCandidateId}/schedule-interview`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          round: 'Technical Clinical Assessment',
          interviewerUserId: interviewerUser.id,
          scheduledAt: '2026-11-20T10:00:00Z',
          mode: 'in_person',
          locationOrLink: 'Board Room 2, Block A',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.stage).toBe('interview_scheduled');
      expect(res.body.data.interviews.length).toBe(1);
    });

    it('1.3b should submit interview feedback and evaluation score transitioning candidate to selected', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/hiring/candidates/${createdCandidateId}/interview-feedback`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          round: 'Technical Clinical Assessment',
          rating: 9,
          recommendation: 'hire',
          technicalScore: 92,
          notes: 'Strong interventional cardiology and cath lab skills. Highly recommended for hire.',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.stage).toBe('selected');
      const interview = res.body.data.interviews[0];
      expect(interview.status).toBe('completed');
      expect(interview.rating).toBe(9);
      expect(interview.recommendation).toBe('hire');
    });

    it('1.4 should issue formal job offer to candidate', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/hiring/candidates/${createdCandidateId}/offer`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          ctc: 2400000,
          basic: 100000,
          joiningDate: '2026-12-01',
          validUntil: '2026-11-28',
          terms: { probationMonths: 6, noticePeriodDays: 60 },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.stage).toBe('offered');
      expect(res.body.data.offer.ctc).toBe(2400000);
    });

    it('1.5 should download / stream formal Offer Letter PDF', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/hiring/candidates/${createdCandidateId}/offer-letter`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      const isPdf = res.body.slice(0, 5).toString('ascii').startsWith('%PDF-');
      expect(isPdf).toBe(true);
    });

    it('1.6 should onboard candidate to Employee, close opening, and create login Task for Admin', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/hiring/candidates/onboard`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          candidateId: createdCandidateId,
          gender: 'female',
          dob: '1988-08-20',
          roleCode: 'doctor',
          designation: 'Consultant Interventional Cardiologist',
          createUserLogin: true,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.employee).toBeDefined();
      expect(res.body.employee.employeeCode).toBeDefined();
      expect(res.body.employee.status).toBe('active');

      onboardedEmployeeId = res.body.employee.id;

      // Verify Candidate stage is 'joined'
      const candidate = await prisma.candidate.findUnique({ where: { id: createdCandidateId } });
      expect(candidate?.stage).toBe('joined');
      expect(candidate?.employeeId).toBe(onboardedEmployeeId);

      // Verify JobOpening posts filled
      const opening = await prisma.jobOpening.findUnique({ where: { id: createdOpeningId } });
      expect(opening?.status).toBe('filled');

      // Verify administrative Task created for Hospital Admin to provision user login
      expect(res.body.loginTask).toBeDefined();
      expect(res.body.loginTask.subType).toBe('create_user_login');
      expect(res.body.loginTask.status).toBe('pending');
    });

    it('1.7 should download / stream formal Appointment Letter PDF (/hr/hiring/candidates/:id/appointment-letter)', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/hiring/candidates/${createdCandidateId}/appointment-letter`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.body.length).toBeGreaterThan(0);
    });

    it('1.8 should support updating candidate stage via PUT and onboarding via /candidates/:id/onboard', async () => {
      // Create another candidate to test PUT /stage and POST /candidates/:id/onboard
      const cand = await prisma.candidate.create({
        data: {
          hospitalId,
          openingId: createdOpeningId,
          fullName: 'Dr. Neha Sen',
          email: 'neha.sen@test.local',
          stage: 'applied',
          offer: {
            ctc: 1500000,
            basic: 50000,
            joiningDate: '2026-12-01',
            validUntil: '2026-11-28',
          },
        },
      });

      // Update stage via PUT
      const putRes = await request(app)
        .put(`${HOSPITAL_API}/hr/hiring/candidates/${cand.id}/stage`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({ stage: 'offered', notes: 'Offer extended' });

      expect(putRes.status).toBe(200);
      expect(putRes.body.data.stage).toBe('offered');

      // Onboard candidate via POST /candidates/:id/onboard
      const onboardRes = await request(app)
        .post(`${HOSPITAL_API}/hr/hiring/candidates/${cand.id}/onboard`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          roleCode: 'doctor',
          gender: 'female',
        });

      expect(onboardRes.status).toBe(201);
      expect(onboardRes.body.success).toBe(true);
      expect(onboardRes.body.employee).toBeDefined();
      expect(onboardRes.body.employee.fullName).toBe('Dr. Neha Sen');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. SEPARATION & EXIT GOVERNANCE (RULE G10, FLOW F9)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('2. Separation / Exit Governance & Safety Guards', () => {
    it('2.1 should initiate employee resignation with automatic notice period calculation', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/exits/initiate`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          employeeId: exitingDoctorEmp.id,
          resignationDate: '2026-11-01',
          exitType: 'resignation',
          reason: 'Pursuing higher clinical fellowship overseas',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('on_notice');
      expect(res.body.data.exitDate).not.toBeNull();

      const job = res.body.data.job;
      expect(job.exit_details).toBeDefined();
      expect(job.exit_details.notice_period_days).toBe(60);
      expect(job.exit_details.status).toBe('pending_clearance');

      // Verify user login exit_date synchronized
      const user = await prisma.user.findUnique({ where: { id: exitingDoctorUser.id } });
      expect(user?.exitDate).not.toBeNull();
    });

    it('2.2 should detect open hospital responsibilities and block exit clearance (Rule G10)', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/exits/${exitingDoctorEmp.id}/responsibilities`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.cleared).toBe(false);

      // Verify blockers caught
      const blockers = res.body.blockers;
      expect(blockers.activePatientsCount).toBe(1); // 1 active inpatient
      expect(blockers.futureShiftsCount).toBe(1);   // 1 scheduled shift on 2026-12-15
    });

    it('2.3 should reject settlement handover while responsibilities or checklist are open', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/exits/${exitingDoctorEmp.id}/settle-handover`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          mode: 'bank_transfer',
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('OPEN_RESPONSIBILITIES_BLOCK');
    });

    it('2.4 should clear open responsibilities and mark all checklist items', async () => {
      // 1. Discharge active inpatient
      await prisma.encounter.update({
        where: { id: activeEncounterId },
        data: { status: 'discharged' },
      });

      // 2. Reallocate or cancel future shift
      await prisma.dutyRoster.update({
        where: { id: futureShiftId },
        data: { status: 'cancelled' },
      });

      // Verify responsibilities now show cleared = true
      const respCheck = await request(app)
        .get(`${HOSPITAL_API}/hr/exits/${exitingDoctorEmp.id}/responsibilities`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(respCheck.body.cleared).toBe(true);
      expect(respCheck.body.blockers.activePatientsCount).toBe(0);
      expect(respCheck.body.blockers.futureShiftsCount).toBe(0);

      // 3. Complete all exit checklist items
      const items = [
        'id_card_returned',
        'uniform_scrubs_returned',
        'access_keys_fobs_returned',
        'hospital_devices_returned',
        'department_handover_signed',
        'pharmacy_narcotics_cleared',
        'accounts_cash_cleared',
        'it_credentials_cleared',
      ];

      for (const itemKey of items) {
        await request(app)
          .post(`${HOSPITAL_API}/hr/exits/${exitingDoctorEmp.id}/checklist`)
          .set('Authorization', `Bearer ${hrExecutiveToken}`)
          .send({
            itemKey,
            cleared: true,
            notes: 'Verified and returned in good condition',
          });
      }
    });

    it('2.5 should calculate Full & Final (F&F) settlement dues', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/exits/${exitingDoctorEmp.id}/settlement`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          leaveEncashmentDays: 10, // 10 days * (60,000 / 30) = 20,000
          gratuityAmount: 0,
          bonusOrExGratia: 5000,
          deductions: 2000, // asset damage or uniform wear
          notes: 'F&F settlement approved by Finance Manager',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const s = res.body.data;
      expect(s.leaveEncashmentAmount).toBe(20000);
      expect(s.grossSettlement).toBe(25000); // 20000 + 5000
      expect(s.netSettlement).toBe(23000);   // 25000 - 2000
    });

    it('2.6 should settle and hand over F&F payment voucher to Accounts (payee_type = employee_settlement)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/exits/${exitingDoctorEmp.id}/settle-handover`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          mode: 'bank_transfer',
          bankAccountCode: 'HDFC-SETTLEMENT-01',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.paymentOut).toBeDefined();

      const payoutId = res.body.paymentOut.id;
      const payout = await prisma.paymentOut.findUnique({ where: { id: payoutId } });
      expect(payout?.payeeType).toBe('employee_settlement');
      expect(payout?.employeeId).toBe(exitingDoctorEmp.id);
      expect(Number(payout?.net)).toBe(23000);
    });

    it('2.7 should run automated exit deactivations job when exit_date is reached', async () => {
      // Set exit_date to yesterday to simulate arrival of last working day
      const yesterday = new Date(Date.now() - 24 * 3600 * 1000);
      const yesterdayStr = yesterday.toISOString().split('T')[0];
      await prisma.user.update({
        where: { id: exitingDoctorUser.id },
        data: { exitDate: yesterday },
      });
      await prisma.employee.update({
        where: { id: exitingDoctorEmp.id },
        data: {
          exit: {
            last_working_day: yesterdayStr,
          },
        },
      });

      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/exits/process-deactivations`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.deactivatedCount).toBeGreaterThanOrEqual(1);

      // Verify employee status is exited
      const emp = await prisma.employee.findUnique({ where: { id: exitingDoctorEmp.id } });
      expect(emp?.status).toBe('exited');

      // Verify user login status is inactive
      const user = await prisma.user.findUnique({ where: { id: exitingDoctorUser.id } });
      expect(user?.status).toBe('inactive');
    });

    it('2.8 should download / stream Relieving & Experience Certificate PDF', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/exits/${exitingDoctorEmp.id}/experience-letter`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('application/pdf');

      const isPdf = res.body.slice(0, 5).toString('ascii').startsWith('%PDF-');
      expect(isPdf).toBe(true);
    });

    it('2.9 should download / stream Official Relieving Order PDF', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/exits/${exitingDoctorEmp.id}/relieving-letter`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('application/pdf');

      const isPdf = res.body.slice(0, 5).toString('ascii').startsWith('%PDF-');
      expect(isPdf).toBe(true);
    });

    it('2.10 should verify active nurse bed assignment is flagged as blocker in checkOpenResponsibilities', async () => {
      // Create a nurse user and employee with active nurse assignment
      const roles = await prisma.role.findMany({ where: { hospitalId } });
      const nurseRole = roles.find((r) => r.code === 'ROLE_NURSE' || r.baseRoleCode === 'nurse') || roles[0];

      const nurseUser = await prisma.user.create({
        data: {
          hospitalId,
          name: 'Nurse Ananya Das',
          email: `nurse.ananya.${Date.now()}@test.local`,
          mobile: randomMobile(),
          passwordHash: fixture.adminUser.passwordHash,
          role: 'nurse',
          subRole: 'staff_nurse',
          roleId: nurseRole.id,
          status: 'active',
          mustChangePassword: false,
        },
      });

      const nurseEmp = await prisma.employee.create({
        data: {
          hospitalId,
          employeeCode: `EMP-NURSE-${Date.now().toString().slice(-4)}`,
          userId: nurseUser.id,
          fullName: nurseUser.name,
          status: 'active',
          job: { role_code: 'nurse', designation: 'Staff Nurse' },
        },
      });

      const location = await prisma.location.create({
        data: {
          hospitalId,
          code: `WARD-ICU-${Date.now().toString().slice(-4)}`,
          name: 'ICU Ward B',
          locationType: 'ward',
          status: 'active',
        },
      });

      // Assign active nurse assignment
      await prisma.nurseAssignment.create({
        data: {
          hospitalId,
          wardId: location.id,
          nurseUserId: nurseUser.id,
          bedIds: [],
          shiftDate: new Date(),
          shiftName: 'Morning Ward',
          validFrom: new Date(),
          validTo: new Date(Date.now() + 8 * 3600 * 1000),
          assignedBy: fixture.adminUser.id,
          status: 'active',
        },
      });

      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/exits/${nurseEmp.id}/responsibilities`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(res.status).toBe(200);
      expect(res.body.cleared).toBe(false);
      expect(res.body.blockers.activeNurseAssignmentsCount).toBe(1);
    });

    it('2.11 should deduct outstanding salary advance in F&F settlement and mark advance recovered upon settlement', async () => {
      // Create an employee with an outstanding disbursed salary advance
      const empWithLoan = await prisma.employee.create({
        data: {
          hospitalId,
          employeeCode: `EMP-LOAN-${Date.now().toString().slice(-4)}`,
          fullName: 'Staff Vikram Sharma',
          status: 'active',
          job: {
            role_code: 'other',
            designation: 'Lab Technician',
            exit_details: {
              checklist: {
                id_card: { cleared: true },
              },
            },
          },
          salary: [
            {
              effective_from: '2026-01-01',
              basic: 30000,
            },
          ],
          advances: [
            {
              id: 'adv-exit-001',
              amount: 10000,
              recoveredAmount: 4000,
              remainingAmount: 6000,
              status: 'recovering',
            },
          ],
        },
      });

      // Calculate settlement: leave encashment (6 days * 1000 = 6000)
      // Advance recovery should be 6000. Net settlement = 6000 - 6000 = 0 (or with bonus)
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/exits/${empWithLoan.id}/settlement`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          leaveEncashmentDays: 6, // 6 * 1000 = 6,000
          bonusOrExGratia: 2000, // +2,000 = 8,000 gross
          deductions: 500, // +500 standard deduction
        });

      expect(res.status).toBe(200);
      const s = res.body.data;
      expect(s.grossSettlement).toBe(8000);
      expect(s.advanceRecovery).toBe(6000);
      // Deductions = 500 + 6000 = 6500
      expect(s.deductions).toBe(6500);
      // Net = 8000 - 6500 = 1500
      expect(s.netSettlement).toBe(1500);

      // Settle and hand over to accounts
      const handoverRes = await request(app)
        .post(`${HOSPITAL_API}/hr/exits/${empWithLoan.id}/settle-handover`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({ mode: 'bank_transfer' });

      expect(handoverRes.status).toBe(200);
      expect(handoverRes.body.success).toBe(true);

      // Verify advance on employee is now marked recovered
      const empInDb = await prisma.employee.findUnique({ where: { id: empWithLoan.id } });
      const advs = empInDb?.advances as any[];
      expect(advs[0].status).toBe('recovered');
      expect(advs[0].remainingAmount).toBe(0);
    });

    it('2.12 should list exits and filter by status (/api/v1/hospital/hr/exits)', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/exits`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);

      // Verify filtered query by status=exited
      const filteredRes = await request(app)
        .get(`${HOSPITAL_API}/hr/exits?status=exited`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(filteredRes.status).toBe(200);
      expect(filteredRes.body.success).toBe(true);
      expect(filteredRes.body.data.some((e: any) => e.status === 'exited')).toBe(true);
    });

    it('2.13 should get single exit details with open responsibilities summary (/api/v1/hospital/hr/exits/:id)', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/exits/${exitingDoctorEmp.id}`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.employee).toBeDefined();
      expect(res.body.employee.id).toBe(exitingDoctorEmp.id);
      expect(res.body.responsibilities).toBeDefined();
    });

    it('2.14 should compute notice shortfall deduction when employee leaves before notice period expires', async () => {
      const shortEmp = await prisma.employee.create({
        data: {
          hospitalId,
          employeeCode: 'EMP-SHORT-001',
          fullName: 'Staff Nurse Rohit',
          status: 'active',
          job: {
            role_code: 'nurse',
            employment_type: 'permanent',
          },
          salary: [{ basic: 30000 }], // daily wage = 1000
        },
      });

      // Initiate exit
      await request(app)
        .post(`${HOSPITAL_API}/hr/exits/initiate`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          employeeId: shortEmp.id,
          resignationDate: '2026-11-01',
          reason: 'Relocating to home town',
        });

      // Calculate settlement with 10 days notice shortfall (10 * 1000 = 10,000 deduction)
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/exits/${shortEmp.id}/settlement`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          leaveEncashmentDays: 15, // 15,000 gross
          noticeShortfallDays: 10, // 10,000 shortfall deduction
        });

      expect(res.status).toBe(200);
      const s = res.body.data;
      expect(s.grossSettlement).toBe(15000);
      expect(s.noticeShortfallDays).toBe(10);
      expect(s.noticeShortfallAmount).toBe(10000);
      expect(s.deductions).toBe(10000);
      expect(s.netSettlement).toBe(5000); // 15,000 - 10,000 = 5,000
    });

    it('2.15 should initiate resignation via /hr/exits/resign and update clearance via PUT /hr/exits/:id/clearance', async () => {
      const exitEmp = await prisma.employee.create({
        data: {
          hospitalId,
          employeeCode: 'EMP-CLEAR-001',
          fullName: 'Pharmacist Meera',
          status: 'active',
          job: { role_code: 'pharmacist', employment_type: 'permanent' },
          salary: [{ basic: 24000 }],
        },
      });

      // 1. Resign via /hr/exits/resign
      const resignRes = await request(app)
        .post(`${HOSPITAL_API}/hr/exits/resign`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          employeeId: exitEmp.id,
          resignationDate: '2026-11-05',
          reason: 'Personal reasons',
        });

      expect(resignRes.status).toBe(201);
      expect(resignRes.body.success).toBe(true);
      expect(resignRes.body.data.status).toBe('on_notice');

      // 2. Update clearance via PUT /hr/exits/:id/clearance with checklist object
      const clearRes = await request(app)
        .put(`${HOSPITAL_API}/hr/exits/${exitEmp.id}/clearance`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          checklist: {
            id_card_returned: true,
            uniform_scrubs_returned: true,
            access_keys_fobs_returned: true,
            hospital_devices_returned: true,
            department_handover_signed: true,
            pharmacy_narcotics_cleared: true,
            accounts_cash_cleared: true,
            it_credentials_cleared: true,
          },
        });

      expect(clearRes.status).toBe(200);
      expect(clearRes.body.allCleared).toBe(true);
    });

    it('2.16 should settle exit via /hr/exits/:id/settle and download letter via /hr/exits/:id/letters/:letterType', async () => {
      const exitEmp = await prisma.employee.findFirst({
        where: { employeeCode: 'EMP-CLEAR-001', hospitalId },
      });

      // Calculate settlement
      await request(app)
        .post(`${HOSPITAL_API}/hr/exits/${exitEmp!.id}/settlement`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          leaveEncashmentDays: 5, // 5 * 800 = 4000
          bonusOrExGratia: 1000,
        });

      // Settle via POST /hr/exits/:id/settle
      const settleRes = await request(app)
        .post(`${HOSPITAL_API}/hr/exits/${exitEmp!.id}/settle`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({ mode: 'bank_transfer' });

      expect(settleRes.status).toBe(200);
      expect(settleRes.body.success).toBe(true);
      expect(settleRes.body.paymentOut).toBeDefined();

      // Download relieving letter via /hr/exits/:id/letters/relieving
      const relLetterRes = await request(app)
        .get(`${HOSPITAL_API}/hr/exits/${exitEmp!.id}/letters/relieving`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(relLetterRes.status).toBe(200);
      expect(relLetterRes.headers['content-type']).toBe('application/pdf');

      // Download experience letter via /hr/exits/:id/letters/experience
      const expLetterRes = await request(app)
        .get(`${HOSPITAL_API}/hr/exits/${exitEmp!.id}/letters/experience`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(expLetterRes.status).toBe(200);
      expect(expLetterRes.headers['content-type']).toBe('application/pdf');
    });

    it('2.17 should include unpaid working days in F&F settlement calculation', async () => {
      const unpaidEmp = await prisma.employee.create({
        data: {
          hospitalId,
          employeeCode: 'EMP-UNPAID-001',
          fullName: 'Dr. Karan Seth',
          status: 'active',
          job: { role_code: 'doctor', employment_type: 'permanent' },
          salary: [{ basic: 60000 }], // daily wage = 2000
        },
      });

      // Calculate settlement with 10 unpaid working days (10 * 2000 = 20,000)
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/exits/${unpaidEmp.id}/settlement`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          unpaidDays: 10,
          leaveEncashmentDays: 5, // 5 * 2000 = 10,000
          bonusOrExGratia: 0,
        });

      expect(res.status).toBe(200);
      const s = res.body.data;
      expect(s.unpaidDays).toBe(10);
      expect(s.unpaidSalaryAmount).toBe(20000);
      expect(s.leaveEncashmentAmount).toBe(10000);
      expect(s.grossSettlement).toBe(30000); // 20000 + 10000
      expect(s.netSettlement).toBe(30000);
    });
  });
});
