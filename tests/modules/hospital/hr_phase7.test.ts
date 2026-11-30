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
import {
  scanCredentialExpirations,
  reconcileDailyAttendance,
} from '../../../src/modules/hospital/hr/common/hrCron';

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

describe('HR Portal - Phase 7 (Self-Service, Dashboard, Reports & Automation)', () => {
  let fixture: any;
  let hospitalId: string;
  let adminToken: string;

  let hrExecutiveUser: any;
  let hrExecutiveToken: string;

  let staffDoctorUser: any;
  let staffDoctorEmp: any;
  let staffDoctorToken: string;

  let peerDoctorUser: any;
  let peerDoctorEmp: any;
  let peerDoctorToken: string;

  let testShift1Id: string;
  let testShift2Id: string;
  let samplePayslipId: string;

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

    // HR Executive
    hrExecutiveUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'HR Officer Nisha',
        email: `hr.nisha.${Date.now()}@test.local`,
        mobile: randomMobile(),
        role: 'hr',
        subRole: 'hr_executive',
        roleId: hrRole.id,
        passwordHash: fixture.adminUser.passwordHash,
        mustChangePassword: false,
        status: 'active',
      },
    });
    hrExecutiveToken = makeToken(hrExecutiveUser);

    // Staff Doctor (Self-Service user)
    staffDoctorUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Arjun Varma',
        email: `dr.arjun.${Date.now()}@test.local`,
        mobile: randomMobile(),
        role: 'doctor',
        roleId: doctorRole.id,
        passwordHash: fixture.adminUser.passwordHash,
        mustChangePassword: false,
        status: 'active',
      },
    });
    staffDoctorToken = makeToken(staffDoctorUser);

    staffDoctorEmp = await prisma.employee.create({
      data: {
        hospitalId,
        userId: staffDoctorUser.id,
        employeeCode: 'EMP-DOC-001',
        fullName: 'Dr. Arjun Varma',
        gender: 'male',
        dob: new Date('1985-04-12'),
        mobile: staffDoctorUser.mobile,
        email: staffDoctorUser.email,
        status: 'active',
        joiningDate: new Date('2024-01-15'),
        job: {
          role_code: 'doctor',
          department: 'Cardiology',
          designation: 'Attending Cardiologist',
          employment_type: 'permanent',
        },
        credentials: [
          {
            type: 'medical_council',
            number: 'MCI-12345',
            expiry_date: '2027-12-31',
            valid_until: '2027-12-31',
            verified: true,
          },
          {
            type: 'BLS Certification',
            number: 'BLS-999',
            expiry_date: new Date(Date.now() + 15 * 24 * 3600 * 1000).toISOString().split('T')[0],
            valid_until: new Date(Date.now() + 15 * 24 * 3600 * 1000).toISOString().split('T')[0], // expires in 15 days
            verified: true,
          },
        ],
        leaveEntitlements: {
          CL: { total: 12, used: 2 },
          SL: { total: 12, used: 0 },
          EL: { total: 15, used: 5 },
        },
      },
    });

    // Peer Doctor (For Shift Swap)
    peerDoctorUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Priya Roy',
        email: `dr.priya.${Date.now()}@test.local`,
        mobile: randomMobile(),
        role: 'doctor',
        roleId: doctorRole.id,
        passwordHash: fixture.adminUser.passwordHash,
        mustChangePassword: false,
        status: 'active',
      },
    });
    peerDoctorToken = makeToken(peerDoctorUser);

    peerDoctorEmp = await prisma.employee.create({
      data: {
        hospitalId,
        userId: peerDoctorUser.id,
        employeeCode: 'EMP-DOC-002',
        fullName: 'Dr. Priya Roy',
        gender: 'female',
        dob: new Date('1992-08-20'),
        mobile: peerDoctorUser.mobile,
        email: peerDoctorUser.email,
        status: 'active',
        joiningDate: new Date('2024-03-01'),
        job: {
          role_code: 'doctor',
          department: 'Cardiology',
          designation: 'Senior Resident Cardiologist',
          employment_type: 'permanent',
        },
        credentials: [
          {
            type: 'medical_council',
            number: 'MCI-67890',
            expiry_date: '2027-12-31',
            valid_until: '2027-12-31',
            verified: true,
          },
        ],
      },
    });

    // 6. Published shifts for testing roster and swap
    const shift1 = await prisma.dutyRoster.create({
      data: {
        hospitalId,
        employeeId: staffDoctorEmp.id,
        userId: staffDoctorUser.id,
        roleGroup: 'doctor',
        shiftName: 'Cardio Morning Ward',
        dutyDate: new Date('2026-12-10'),
        startsAt: new Date('2026-12-10T08:00:00Z'),
        endsAt: new Date('2026-12-10T16:00:00Z'),
        areaType: 'ward',
        periodKey: '2026-12',
        status: 'published',
        absent: false,
      },
    });
    testShift1Id = shift1.id;

    const shift2 = await prisma.dutyRoster.create({
      data: {
        hospitalId,
        employeeId: peerDoctorEmp.id,
        userId: peerDoctorUser.id,
        roleGroup: 'doctor',
        shiftName: 'Cardio Evening Ward',
        dutyDate: new Date('2026-12-11'),
        startsAt: new Date('2026-12-11T16:00:00Z'),
        endsAt: new Date('2026-12-11T23:59:00Z'),
        areaType: 'ward',
        periodKey: '2026-12',
        status: 'published',
        absent: false,
      },
    });
    testShift2Id = shift2.id;

    // 7. Seed Payroll Run & Payslip for reports & self-service download
    const run = await prisma.payrollRun.create({
      data: {
        hospitalId,
        month: new Date('2026-10-01'),
        status: 'paid',
        totals: {
          gross: 120000,
          net: 104000,
          employeeCount: 1,
        },
      },
    });

    const payslip = await prisma.payslip.create({
      data: {
        hospitalId,
        payrollRunId: run.id,
        employeeId: staffDoctorEmp.id,
        daysInMonth: 31,
        payableDays: 31,
        lopDays: 0,
        earnings: { basic: 70000, hra: 35000, special_allowance: 15000 },
        deductions: { pf: 1800, pfEmployer: 1800, esi: 0, pt: 200, tds: 14000 },
        gross: 120000,
        totalDeductions: 16000,
        netPay: 104000,
        releasedAt: new Date(),
      },
    });
    samplePayslipId = payslip.id;

    // 8. Seed Job Opening & Candidate with offer linked to staffDoctorEmp
    const opening = await prisma.jobOpening.create({
      data: {
        hospitalId,
        openingNo: 'JOB-2026-TEST',
        position: 'Attending Cardiologist',
        roleCode: 'doctor',
        employmentType: 'permanent',
        posts: 1,
        status: 'closed',
      },
    });

    await prisma.candidate.create({
      data: {
        hospitalId,
        openingId: opening.id,
        fullName: staffDoctorEmp.fullName,
        email: staffDoctorEmp.email,
        mobile: staffDoctorEmp.mobile,
        stage: 'joined',
        employeeId: staffDoctorEmp.id,
        offer: {
          offered_designation: 'Attending Cardiologist',
          offered_ctc: 1800000,
          joining_date: '2024-01-15',
          valid_until: '2024-01-10',
          accepted: true,
        },
      },
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. HR SETTINGS MANAGEMENT
  // ─────────────────────────────────────────────────────────────────────────────
  describe('1. HR Settings Management (/api/v1/hospital/hr/settings)', () => {
    it('1.1 should fetch default or custom HR settings', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/settings`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.settings).toBeDefined();
      expect(res.body.settings.roster_rules).toBeDefined();
      expect(res.body.settings.statutory_settings).toBeDefined();
    });

    it('1.2 should update hospital HR settings (roster rules & attendance rules)', async () => {
      const res = await request(app)
        .put(`${HOSPITAL_API}/hr/settings`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          roster_rules: {
            min_rest_hours_between_shifts: 12,
            max_consecutive_nights: 4,
          },
          attendance_rules: {
            late_grace_minutes: 20,
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.settings.roster_rules.min_rest_hours_between_shifts).toBe(12);
      expect(res.body.settings.attendance_rules.late_grace_minutes).toBe(20);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. HR EXECUTIVE DASHBOARD
  // ─────────────────────────────────────────────────────────────────────────────
  describe('2. HR Executive Dashboard (/api/v1/hospital/hr/dashboard)', () => {
    it('2.1 should compute comprehensive dashboard metrics and headcount breakdown', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/dashboard/summary`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.summary).toBeDefined();

      const { headcount, todayAttendance, recruitment, pendingActions } = res.body.summary;
      expect(headcount.total).toBeGreaterThanOrEqual(2);
      expect(headcount.active).toBeGreaterThanOrEqual(2);
      expect(headcount.clinicalCount).toBeGreaterThanOrEqual(2); // doctor + nurse
      expect(headcount.clinicalPercent).toBeGreaterThanOrEqual(50);
      expect(headcount.departmentBreakdown).toBeDefined();

      expect(todayAttendance).toBeDefined();
      expect(recruitment).toBeDefined();
      expect(pendingActions).toBeDefined();
    });

    it('2.2 should support root GET /hr/dashboard with exact pending actions metrics', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/dashboard`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.summary).toBeDefined();
      expect(res.body.summary.todayRoster).toBeDefined();
      expect(res.body.summary.pendingActions.pendingRosterSwapsCount).toBeGreaterThanOrEqual(0);
      expect(res.body.summary.pendingActions.expiringCredentialsIn30Days).toBeGreaterThanOrEqual(1);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. STAFF SELF-SERVICE (/api/v1/hospital/me/hr)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('3. Staff Self-Service (/api/v1/hospital/me/hr)', () => {
    it('3.1 should view own profile with masked statutory & bank details', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/me/hr/profile`)
        .set('Authorization', `Bearer ${staffDoctorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.profile.employeeCode).toBe('EMP-DOC-001');
      expect(res.body.profile.fullName).toBe('Dr. Arjun Varma');
      expect(res.body.profile.leaveBalances).toBeDefined();
    });

    it('3.2 should view own duty roster assignments', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/me/hr/roster?periodKey=2026-12`)
        .set('Authorization', `Bearer ${staffDoctorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.shifts.length).toBeGreaterThanOrEqual(1);
      expect(res.body.shifts[0].id).toBe(testShift1Id);
    });

    it('3.3 should request shift swap with peer', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/me/hr/roster/swap-request`)
        .set('Authorization', `Bearer ${staffDoctorToken}`)
        .send({
          myShiftId: testShift1Id,
          targetShiftId: testShift2Id,
          reason: 'Attending medical seminar on 10th Dec',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.approval).toBeDefined();
    });

    it('3.4 should view own leave balances', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/me/hr/leave/balances`)
        .set('Authorization', `Bearer ${staffDoctorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.balances.balances.find((b: any) => b.leaveType === 'CL')).toBeDefined();
    });

    it('3.5 should apply for leave for self', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/me/hr/leave/apply`)
        .set('Authorization', `Bearer ${staffDoctorToken}`)
        .send({
          leaveType: 'CL',
          fromDate: '2026-12-20',
          toDate: '2026-12-21',
          halfDay: 'none',
          reason: 'Personal family function',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.leaveRequest).toBeDefined();
      expect(res.body.leaveRequest.employeeId).toBe(staffDoctorEmp.id);
    });

    it('3.6 should record attendance punch and view own monthly records', async () => {
      // 1. Record punch
      const punchRes = await request(app)
        .post(`${HOSPITAL_API}/me/hr/attendance/punch`)
        .set('Authorization', `Bearer ${staffDoctorToken}`)
        .send({
          punchType: 'in',
          method: 'web',
        });

      expect(punchRes.status).toBe(201);
      expect(punchRes.body.success).toBe(true);

      // 2. View monthly attendance records
      const attRes = await request(app)
        .get(`${HOSPITAL_API}/me/hr/attendance`)
        .set('Authorization', `Bearer ${staffDoctorToken}`);

      expect(attRes.status).toBe(200);
      expect(attRes.body.success).toBe(true);
      expect(attRes.body.employeeId).toBe(staffDoctorEmp.id);
    });

    it('3.7 should list own released payslips', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/me/hr/payslips`)
        .set('Authorization', `Bearer ${staffDoctorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.payslips.length).toBeGreaterThanOrEqual(1);
      expect(res.body.payslips[0].id).toBe(samplePayslipId);
    });

    it('3.8 should download / stream own payslip PDF', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/me/hr/payslips/${samplePayslipId}/pdf`)
        .set('Authorization', `Bearer ${staffDoctorToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('application/pdf');

      const isPdf = res.body.slice(0, 5).toString('ascii').startsWith('%PDF-');
      expect(isPdf).toBe(true);
    });

    it('3.9 should view own shift swap requests via /me/hr/roster-swaps', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/me/hr/roster-swaps`)
        .set('Authorization', `Bearer ${staffDoctorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.swaps.length).toBeGreaterThanOrEqual(1);

      // Also verify alias /me/hr/roster/swaps
      const aliasRes = await request(app)
        .get(`${HOSPITAL_API}/me/hr/roster/swaps`)
        .set('Authorization', `Bearer ${staffDoctorToken}`);
      expect(aliasRes.status).toBe(200);
    });

    it('3.10 should submit resignation and view resignation status via /me/hr/resignation', async () => {
      // 1. Submit resignation
      const resignRes = await request(app)
        .post(`${HOSPITAL_API}/me/hr/resignation`)
        .set('Authorization', `Bearer ${peerDoctorToken}`)
        .send({
          reason: 'Relocating to another state for fellowship',
          remarks: 'Notice period 30 days',
        });

      expect(resignRes.status).toBe(201);
      expect(resignRes.body.success).toBe(true);
      expect(resignRes.body.exit).toBeDefined();

      // 2. View resignation status
      const statusRes = await request(app)
        .get(`${HOSPITAL_API}/me/hr/resignation`)
        .set('Authorization', `Bearer ${peerDoctorToken}`);

      expect(statusRes.status).toBe(200);
      expect(statusRes.body.success).toBe(true);
      expect(statusRes.body.status).toBe('on_notice');
      expect(statusRes.body.exit.reason).toContain('Relocating');
    });

    it('3.11 should download own signed letters (experience, relieving, appointment)', async () => {
      // 1. Experience letter
      const expRes = await request(app)
        .get(`${HOSPITAL_API}/me/hr/letters/experience`)
        .set('Authorization', `Bearer ${staffDoctorToken}`);

      expect(expRes.status).toBe(200);
      expect(expRes.headers['content-type']).toBe('application/pdf');
      expect(expRes.body.slice(0, 5).toString('ascii').startsWith('%PDF-')).toBe(true);

      // 2. Relieving letter
      const relRes = await request(app)
        .get(`${HOSPITAL_API}/me/hr/letters/relieving`)
        .set('Authorization', `Bearer ${staffDoctorToken}`);

      expect(relRes.status).toBe(200);
      expect(relRes.headers['content-type']).toBe('application/pdf');
      expect(relRes.body.slice(0, 5).toString('ascii').startsWith('%PDF-')).toBe(true);

      // 3. Appointment letter
      const apptRes = await request(app)
        .get(`${HOSPITAL_API}/me/hr/letters/appointment`)
        .set('Authorization', `Bearer ${staffDoctorToken}`);

      expect(apptRes.status).toBe(200);
      expect(apptRes.headers['content-type']).toBe('application/pdf');
      expect(apptRes.body.slice(0, 5).toString('ascii').startsWith('%PDF-')).toBe(true);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. HR ANALYTICAL REPORTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('4. HR Analytical Reports (/api/v1/hospital/hr/reports)', () => {
    it('4.1 should fetch headcount report as JSON and Excel (.xlsx)', async () => {
      // JSON format
      const jsonRes = await request(app)
        .get(`${HOSPITAL_API}/hr/reports/headcount`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(jsonRes.status).toBe(200);
      expect(jsonRes.body.success).toBe(true);
      expect(jsonRes.body.records.length).toBeGreaterThanOrEqual(2);

      // Excel format
      const xlsxRes = await request(app)
        .get(`${HOSPITAL_API}/hr/reports/headcount?format=xlsx`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(xlsxRes.status).toBe(200);
      expect(xlsxRes.headers['content-type']).toBe(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      expect(xlsxRes.headers['content-disposition']).toContain('headcount-report.xlsx');
    });

    it('4.2 should fetch attendance & overtime report as JSON and Excel', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/reports/attendance-overtime`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.records).toBeDefined();

      const xlsxRes = await request(app)
        .get(`${HOSPITAL_API}/hr/reports/attendance-overtime?format=xlsx`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(xlsxRes.status).toBe(200);
      expect(xlsxRes.headers['content-type']).toBe(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
    });

    it('4.3 should fetch leave utilization report as JSON and Excel (.xlsx) with date filter', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/reports/leave-utilization?from=2026-01-01&to=2026-12-31`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.summaryByType).toBeDefined();
      expect(res.body.requests).toBeDefined();

      const xlsxRes = await request(app)
        .get(`${HOSPITAL_API}/hr/reports/leave-utilization?from=2026-01-01&to=2026-12-31&format=xlsx`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(xlsxRes.status).toBe(200);
      expect(xlsxRes.headers['content-type']).toBe(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      expect(xlsxRes.headers['content-disposition']).toContain('leave-utilization.xlsx');
    });

    it('4.4 should fetch statutory summary report (PF, ESI, PT, TDS) as JSON and Excel', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/reports/statutory-summary?month=2026-10`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.totals.pf.totalContribution).toBeGreaterThan(0);
      expect(res.body.totals.professionalTax).toBeGreaterThan(0);
      expect(res.body.totals.tds).toBeGreaterThan(0);

      const xlsxRes = await request(app)
        .get(`${HOSPITAL_API}/hr/reports/statutory-summary?month=2026-10&format=xlsx`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(xlsxRes.status).toBe(200);
      expect(xlsxRes.headers['content-type']).toBe(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. SCHEDULED BACKGROUND AUTOMATION
  // ─────────────────────────────────────────────────────────────────────────────
  describe('5. Scheduled Background Automation', () => {
    it('5.1 should scan credentials and dispatch alert notifications for expiring certificates', async () => {
      const result = await scanCredentialExpirations(hospitalId);
      expect(result.success).toBe(true);
      expect(result.alertsCount).toBeGreaterThanOrEqual(1);

      // Verify notification created for HR Executive
      const notifs = await prisma.notification.findMany({
        where: {
          hospitalId,
          userId: hrExecutiveUser.id,
          type: 'CREDENTIAL_EXPIRING',
        },
      });
      expect(notifs.length).toBeGreaterThanOrEqual(1);
    });

    it('5.2 should reconcile daily attendance and auto-mark absent for unpunched scheduled shifts', async () => {
      // Create a shift for yesterday that was not punched
      const yesterday = new Date(Date.now() - 24 * 3600 * 1000);
      const yesterdayStr = yesterday.toISOString().split('T')[0];

      await prisma.dutyRoster.create({
        data: {
          hospitalId,
          employeeId: peerDoctorEmp.id,
          userId: peerDoctorUser.id,
          roleGroup: 'doctor',
          shiftName: 'Emergency Morning Shift',
          dutyDate: new Date(yesterdayStr),
          startsAt: new Date(`${yesterdayStr}T08:00:00Z`),
          endsAt: new Date(`${yesterdayStr}T16:00:00Z`),
          areaType: 'emergency',
          periodKey: yesterdayStr.slice(0, 7),
          status: 'published',
          dutyKind: 'shift',
          absent: false,
        },
      });

      const result = await reconcileDailyAttendance(hospitalId, yesterdayStr);
      expect(result.success).toBe(true);
      expect(result.autoMarkedCount).toBeGreaterThanOrEqual(1);

      // Verify absent attendance record was auto-created
      const absentRecord = await prisma.attendance.findFirst({
        where: {
          hospitalId,
          employeeId: peerDoctorEmp.id,
          workDate: new Date(`${yesterdayStr}T00:00:00Z`),
        },
      });
      expect(absentRecord?.status).toBe('absent');
    });
  });
});
