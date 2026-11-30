import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import { env } from '../../../src/config/env';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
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

describe('HR Portal - Phase 4 (Leave Governance & Attendance Engine)', () => {
  let fixture: any;
  let hospitalId: string;
  let adminToken: string;

  let hrExecutiveUser: any;
  let hrExecutiveToken: string;

  let payrollOfficerUser: any;
  let payrollOfficerToken: string;

  let doctorAUser: any;
  let doctorAEmp: any;

  let doctorBUser: any;
  let doctorBEmp: any;

  let nurseUser: any;
  let nurseEmp: any;

  let rosterShiftId: string;
  let createdLeaveId: string;
  let attendanceRecordId: string;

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
    const nurseRole = roles.find((r) => r.code === 'ROLE_NURSE' || r.baseRoleCode === 'nurse') || roles[0];
    const accountsRole = roles.find((r) => r.code === 'ROLE_ACCOUNTS' || r.baseRoleCode === 'accounts') || roles[0];

    // Create HR Executive user
    hrExecutiveUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'HR Officer Neha',
        email: `hr.exec.${Date.now()}@test.local`,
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

    // Create Payroll Officer user
    payrollOfficerUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Payroll Officer Ramesh',
        email: `payroll.${Date.now()}@test.local`,
        mobile: randomMobile(),
        passwordHash: fixture.adminUser.passwordHash,
        role: 'accounts',
        subRole: 'payroll_officer',
        roleId: accountsRole.id,
        status: 'active',
        mustChangePassword: false,
      },
    });
    payrollOfficerToken = makeToken(payrollOfficerUser);

    // Create Doctor A (Applicant)
    doctorAUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Vikram Malhotra',
        email: `dr.vikram.${Date.now()}@test.local`,
        mobile: randomMobile(),
        passwordHash: fixture.adminUser.passwordHash,
        role: 'doctor',
        subRole: 'consultant',
        roleId: doctorRole.id,
        status: 'active',
        mustChangePassword: false,
      },
    });
    doctorAEmp = await prisma.employee.create({
      data: {
        hospitalId,
        employeeCode: 'EMP-DOC-101',
        userId: doctorAUser.id,
        fullName: doctorAUser.name,
        email: doctorAUser.email,
        mobile: doctorAUser.mobile,
        status: 'active',
        job: { role_code: 'doctor', department: 'Cardiology' },
      },
    });

    // Create Doctor B (Handover Recipient)
    doctorBUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Ananya Roy',
        email: `dr.ananya.${Date.now()}@test.local`,
        mobile: randomMobile(),
        passwordHash: fixture.adminUser.passwordHash,
        role: 'doctor',
        subRole: 'consultant',
        roleId: doctorRole.id,
        status: 'active',
        mustChangePassword: false,
      },
    });
    doctorBEmp = await prisma.employee.create({
      data: {
        hospitalId,
        employeeCode: 'EMP-DOC-102',
        userId: doctorBUser.id,
        fullName: doctorBUser.name,
        email: doctorBUser.email,
        mobile: doctorBUser.mobile,
        status: 'active',
        job: { role_code: 'doctor', department: 'Cardiology' },
      },
    });

    // Create Nurse
    nurseUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Staff Nurse Sunita',
        email: `nurse.sunita.${Date.now()}@test.local`,
        mobile: randomMobile(),
        passwordHash: fixture.adminUser.passwordHash,
        role: 'nurse',
        subRole: 'staff_nurse',
        roleId: nurseRole.id,
        status: 'active',
        mustChangePassword: false,
      },
    });
    nurseEmp = await prisma.employee.create({
      data: {
        hospitalId,
        employeeCode: 'EMP-NUR-201',
        userId: nurseUser.id,
        fullName: nurseUser.name,
        email: nurseUser.email,
        mobile: nurseUser.mobile,
        status: 'active',
        job: { role_code: 'nurse', department: 'Emergency Ward' },
      },
    });

    // Create a duty roster shift for Doctor A that will conflict with applied leave
    const shift = await prisma.dutyRoster.create({
      data: {
        hospitalId,
        employeeId: doctorAEmp.id,
        userId: doctorAUser.id,
        roleGroup: 'doctor',
        dutyDate: new Date('2026-11-20'),
        shiftName: 'OPD Consultation Shift',
        startsAt: new Date('2026-11-20T09:00:00Z'),
        endsAt: new Date('2026-11-20T17:00:00Z'),
        areaType: 'opd',
        status: 'published',
        absent: false,
      },
    });
    rosterShiftId = shift.id;
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. LEAVE GOVERNANCE WORKFLOW (PART T4, FLOW F4)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('1. Leave Governance Workflow', () => {
    it('1.1 should retrieve employee leave balances with configured statutory defaults', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/leave/balances/${doctorAEmp.id}`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.employeeId).toBe(doctorAEmp.id);

      const balances = res.body.data.balances;
      const cl = balances.find((b: any) => b.leaveType === 'CL');
      const sl = balances.find((b: any) => b.leaveType === 'SL');
      const el = balances.find((b: any) => b.leaveType === 'EL');

      expect(cl.entitlement).toBe(12);
      expect(cl.availableDays).toBe(12);
      expect(sl.entitlement).toBe(12);
      expect(el.entitlement).toBe(15);
    });

    it('1.2 should reject leave application when requested days exceed available balance', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/leave/apply`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          employeeId: doctorAEmp.id,
          leaveType: 'CL',
          fromDate: '2026-11-01',
          toDate: '2026-11-25', // 25 days > 12 CL balance
          halfDay: 'none',
          reason: 'Extended vacation beyond annual allowance',
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INSUFFICIENT_LEAVE_BALANCE');
    });

    it('1.3 should reject Sick Leave of 3 or more days without medical certificate document', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/leave/apply`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          employeeId: doctorAEmp.id,
          leaveType: 'SL',
          fromDate: '2026-11-18',
          toDate: '2026-11-21', // 4 days >= 3 requires_document_days
          halfDay: 'none',
          reason: 'Severe viral flu',
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('DOCUMENT_REQUIRED');
    });

    it('1.4 should successfully submit leave application with attachment, detecting roster conflicts', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/leave/apply`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          employeeId: doctorAEmp.id,
          leaveType: 'SL',
          fromDate: '2026-11-20',
          toDate: '2026-11-22',
          halfDay: 'none',
          reason: 'Viral fever under clinical supervision',
          document: {
            fileName: 'medical_fitness_cert.pdf',
            url: 's3://hms-documents/medical_cert_dr_vikram.pdf',
          },
          handoverTo: doctorBEmp.id,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('pending');
      expect(res.body.data.days).toBe('3');

      createdLeaveId = res.body.data.id;

      // Verify that roster conflict on 2026-11-20 was automatically identified
      const conflicts = res.body.data.rosterConflicts;
      expect(conflicts.length).toBe(1);
      expect(conflicts[0].shiftId).toBe(rosterShiftId);
    });

    it('1.5 should reject overlapping leave application for the same employee', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/leave/apply`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          employeeId: doctorAEmp.id,
          leaveType: 'CL',
          fromDate: '2026-11-21',
          toDate: '2026-11-23',
          halfDay: 'none',
          reason: 'Personal work overlapping viral leave',
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('LEAVE_OVERLAP');
    });

    it('1.6 should approve leave, automatically mark conflicting roster shift absent, and create clinical AccessGrant', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/leave/${createdLeaveId}/decide`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          status: 'approved',
          comment: 'Approved by Medical Superintendent',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('approved');

      // 1. Check conflicting duty roster shift is automatically marked absent
      const updatedShift = await prisma.dutyRoster.findUnique({ where: { id: rosterShiftId } });
      expect(updatedShift?.absent).toBe(true);
      expect(updatedShift?.absentReason).toBe('leave');

      // 2. Check clinical care delegation AccessGrant created between Doctor A and Doctor B
      const grant = await prisma.accessGrant.findFirst({
        where: {
          hospitalId,
          fromUserId: doctorAUser.id,
          toUserId: doctorBUser.id,
          grantType: 'delegation',
        },
      });
      expect(grant).not.toBeNull();
      expect(grant?.status).toBe('active');
    });

    it('1.7 should verify leave balances accurately deducted after approval', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/leave/balances/${doctorAEmp.id}`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`);

      expect(res.status).toBe(200);
      const sl = res.body.data.balances.find((b: any) => b.leaveType === 'SL');
      expect(sl.usedDays).toBe(3);
      expect(sl.availableDays).toBe(9); // 12 - 3 = 9
    });

    it('1.8 should allow cancellation of leave request', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/leave/${createdLeaveId}/cancel`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          reason: 'Doctor recovered early and will report for duties',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('cancelled');
    });

    it('1.9 should restore conflicting roster shifts and revoke clinical access delegation upon cancellation of approved leave', async () => {
      const shift = await prisma.dutyRoster.findUnique({ where: { id: rosterShiftId } });
      expect(shift?.absent).toBe(false);
      expect(shift?.absentReason).toBeNull();

      const grant = await prisma.accessGrant.findFirst({
        where: { hospitalId, reason: { contains: 'Clinical handover for approved leave' } },
      });
      expect(grant?.status).toBe('revoked');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. ATTENDANCE ENGINE, DEVICE IMPORT & AGGREGATION (PART T4, FLOW F8)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('2. Biometric Device Punch Ingestion & Daily Attendance Aggregation', () => {
    it('2.1 should import biometric raw punches in bulk and match employee codes', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/attendance/device-import`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          deviceId: 'BIO-GATE-WARD-1',
          punches: [
            // Nurse punches on 2026-11-25: In at 08:05, Out at 16:30 (8h 25m)
            {
              employeeCode: nurseEmp.employeeCode,
              punchTime: '2026-11-25T02:35:00Z', // 08:05 IST (02:35 UTC)
              direction: 'in',
            },
            {
              employeeCode: nurseEmp.employeeCode,
              punchTime: '2026-11-25T11:00:00Z', // 16:30 IST (11:00 UTC)
              direction: 'out',
            },
            // Doctor B punches on 2026-11-25: In at 09:30 IST (Lateness check against 09:00 shift)
            {
              employeeCode: doctorBEmp.employeeCode,
              punchTime: '2026-11-25T04:00:00Z', // 09:30 IST
              direction: 'in',
            },
            {
              employeeCode: doctorBEmp.employeeCode,
              punchTime: '2026-11-25T14:30:00Z', // 20:00 IST (Overtime check)
              direction: 'out',
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.importedPunches).toBe(4);
      expect(res.body.matchedEmployeesCount).toBe(2);

      // Verify attendance record created for nurse
      const nurseAtt = await prisma.attendance.findFirst({
        where: {
          hospitalId,
          employeeId: nurseEmp.id,
          workDate: new Date('2026-11-25T00:00:00.000Z'),
        },
      });
      expect(nurseAtt).not.toBeNull();
      expect(nurseAtt?.firstIn).not.toBeNull();
      expect(nurseAtt?.lastOut).not.toBeNull();
      expect(nurseAtt?.status).toBe('present');

      attendanceRecordId = nurseAtt!.id;
    });

    it('2.2 should run daily aggregation calculating lateness, early exit, and overtime', async () => {
      // Create scheduled shift for Doctor B on 2026-11-25 (09:00 to 17:00 IST)
      await prisma.dutyRoster.create({
        data: {
          hospitalId,
          employeeId: doctorBEmp.id,
          userId: doctorBUser.id,
          roleGroup: 'doctor',
          dutyDate: new Date('2026-11-25'),
          shiftName: 'General Surgery OPD',
          startsAt: new Date('2026-11-25T03:30:00Z'), // 09:00 IST
          endsAt: new Date('2026-11-25T11:30:00Z'),   // 17:00 IST
          areaType: 'opd',
          status: 'published',
          absent: false,
        },
      });

      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/attendance/process-daily`)
        .set('Authorization', `Bearer ${payrollOfficerToken}`)
        .send({
          date: '2026-11-25',
          employeeIds: [doctorBEmp.id, nurseEmp.id],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.totalProcessed).toBe(2);

      const docBResult = res.body.results.find((r: any) => r.employeeId === doctorBEmp.id);
      expect(docBResult).toBeDefined();
      expect(docBResult.status).toBe('present');
      // Doctor B arrived at 09:30 IST. Shift 09:00 + 15 min grace = 09:15. Lateness = 15 minutes.
      expect(docBResult.lateMinutes).toBe(15);
      // Worked 09:30 to 20:00 = 10h 30m. Scheduled = 8h. Excess = 2h 30m (150m) > 60m threshold. Overtime = 150m.
      expect(docBResult.overtimeMinutes).toBe(150);
    });

    it('2.3 should submit attendance regularisation for missed punches', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/attendance/${attendanceRecordId}/regularise`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          requestedIn: '2026-11-25T02:30:00Z', // 08:00 IST
          requestedOut: '2026-11-25T11:30:00Z', // 17:00 IST
          reason: 'Biometric fingerprint reader error during morning queue',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.regularisation.status).toBe('pending');
    });

    it('2.4 should approve regularisation and update timestamps and present status', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/attendance/${attendanceRecordId}/regularise/decide`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          approved: true,
          notes: 'Verified with CCTV log and shift supervisor',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('present');
      expect(res.body.data.lateMinutes).toBe(0);
      expect(res.body.data.regularisation.status).toBe('approved');
    });

    it('2.5 should lock attendance for the payroll period (Flow F8)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/attendance/lock`)
        .set('Authorization', `Bearer ${payrollOfficerToken}`)
        .send({
          month: '2026-11',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.month).toBe('2026-11');
      expect(res.body.data.lockedRecordsCount).toBeGreaterThanOrEqual(2);
      expect(res.body.data.daysBreakdown.present).toBeGreaterThanOrEqual(2);

      // Verify records are locked in database
      const lockedRecord = await prisma.attendance.findUnique({
        where: { id: attendanceRecordId },
      });
      expect(lockedRecord?.locked).toBe(true);
    });

    it('2.6 should reject modification or regularisation on locked attendance records', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/attendance/${attendanceRecordId}/regularise`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          reason: 'Attempting regularisation after payroll lock',
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('ATTENDANCE_LOCKED');
    });

    it('2.7 should retrieve monthly attendance summary for payroll run input', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/attendance/summary?month=2026-11`)
        .set('Authorization', `Bearer ${payrollOfficerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.month).toBe('2026-11');

      const empSummary = res.body.data.employees.find((e: any) => e.employeeId === nurseEmp.id);
      expect(empSummary).toBeDefined();
      expect(empSummary.presentDays).toBeGreaterThanOrEqual(1);
      expect(empSummary.locked).toBe(true);
    });

    it('2.8 should manually mark daily attendance with audited reason via POST /hr/attendance/manual', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/attendance/manual`)
        .set('Authorization', `Bearer ${hrExecutiveToken}`)
        .send({
          employeeId: doctorAEmp.id,
          workDate: '2026-11-28',
          status: 'present',
          firstIn: '2026-11-28T09:00:00Z',
          lastOut: '2026-11-28T17:00:00Z',
          reason: 'Manual adjustment for on-field CME session approved by Medical Superintendent',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('present');
    });

    it('2.9 should unlock attendance for a payroll period with audited reason (POST /hr/attendance/unlock)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/attendance/unlock`)
        .set('Authorization', `Bearer ${payrollOfficerToken}`)
        .send({
          month: '2026-11',
          reason: 'Unlocking for biometric regularisation adjustments requested by HOD Surgery',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.unlockedRecordsCount).toBeGreaterThanOrEqual(1);

      // Verify records are unlocked in database
      const unlockedRecord = await prisma.attendance.findUnique({
        where: { id: attendanceRecordId },
      });
      expect(unlockedRecord?.locked).toBe(false);
    });

    it('2.10 should record mobile punch via staff self-service (POST /me/hr/attendance/punch)', async () => {
      const nurseToken = makeToken(nurseUser);
      const res = await request(app)
        .post(`${HOSPITAL_API}/me/hr/attendance/punch`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({
          punchType: 'in',
          method: 'mobile',
          coordinates: { latitude: 19.076, longitude: 72.8777 },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.record).toBeDefined();
    });
  });
});
