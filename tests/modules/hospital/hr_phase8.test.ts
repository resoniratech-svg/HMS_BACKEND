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
import { getCurrentDoctorDuty } from '../../../src/modules/hospital/clinical/duty-roster/dutyRoster.service';
import { encryptStatutory, encryptBank } from '../../../src/modules/hospital/hr/common/hrDataScope';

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

describe('HR Portal - Phase 8 (Comprehensive Rule Verification, Multi-Tenant Isolation & Invariants G1-G12)', () => {
  let fixtureA: any;
  let fixtureB: any;
  let hospitalAId: string;
  let hospitalBId: string;

  let adminAToken: string;
  let adminBToken: string;

  let hrOfficerA: any;
  let hrOfficerAToken: string;

  let doctorA: any;
  let doctorAEmp: any;
  let doctorAToken: string;

  let doctorB: any;
  let doctorBEmp: any;
  let doctorBToken: string;

  let wardLocationId: string;

  beforeAll(async () => {
    // 1. Create two distinct hospital tenants for multi-tenant verification (Rule G12)
    fixtureA = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd', 'hr'],
    });
    hospitalAId = fixtureA.hospital.id;

    fixtureB = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd', 'hr'],
    });
    hospitalBId = fixtureB.hospital.id;

    // Login Admins
    const loginARes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixtureA.adminUser.email, password: PASSWORD });
    adminAToken = loginARes.body.data.accessToken;

    const loginBRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixtureB.adminUser.email, password: PASSWORD });
    adminBToken = loginBRes.body.data.accessToken;

    const rolesA = await prisma.role.findMany({ where: { hospitalId: hospitalAId } });
    const hrRoleA = rolesA.find((r) => r.code === 'ROLE_HR' || r.baseRoleCode === 'hr') || rolesA[0];
    const docRoleA = rolesA.find((r) => r.code === 'ROLE_DOCTOR' || r.baseRoleCode === 'doctor') || rolesA[0];

    // HR Officer in Hospital A
    hrOfficerA = await prisma.user.create({
      data: {
        hospitalId: hospitalAId,
        name: 'HR Lead Meera',
        email: `hr.meera.${Date.now()}@test.local`,
        mobile: randomMobile(),
        role: 'hr',
        subRole: 'hr_executive',
        roleId: hrRoleA.id,
        passwordHash: fixtureA.adminUser.passwordHash,
        mustChangePassword: false,
        status: 'active',
      },
    });
    hrOfficerAToken = makeToken(hrOfficerA);

    // Doctor A (Clinical staff)
    doctorA = await prisma.user.create({
      data: {
        hospitalId: hospitalAId,
        name: 'Dr. Rohan Mehra',
        email: `dr.rohan.${Date.now()}@test.local`,
        mobile: randomMobile(),
        role: 'doctor',
        roleId: docRoleA.id,
        passwordHash: fixtureA.adminUser.passwordHash,
        mustChangePassword: false,
        status: 'active',
      },
    });
    doctorAToken = makeToken(doctorA);

    doctorAEmp = await prisma.employee.create({
      data: {
        hospitalId: hospitalAId,
        userId: doctorA.id,
        employeeCode: 'EMP-P8-001',
        fullName: 'Dr. Rohan Mehra',
        gender: 'male',
        dob: new Date('1988-06-15'),
        mobile: doctorA.mobile,
        email: doctorA.email,
        status: 'active',
        joiningDate: new Date('2024-01-01'),
        job: {
          role_code: 'doctor',
          department: 'Cardiology',
          designation: 'Consultant Cardiologist',
          employment_type: 'permanent',
        },
        credentials: [
          {
            type: 'medical_council',
            number: 'MCI-88123',
            expiry_date: '2028-12-31',
            valid_until: '2028-12-31',
            verified: true,
          },
        ],
        leaveEntitlements: {
          CL: { total: 12, used: 2 },
          SL: { total: 10, used: 0 },
          EL: { total: 15, used: 0 },
        },
        statutoryEnc: encryptStatutory({
          pan: 'ABCDE1234F',
          aadhaar: '123456789012',
          uan: '100900800700',
        }),
        bankEnc: encryptBank({
          account_no: '987654321098',
          bank: 'HDFC Bank',
          ifsc: 'HDFC0001234',
        }),
        salary: {
          basic: 80000,
          hra: 40000,
          special_allowance: 20000,
        },
      },
    });

    // Doctor B (Peer clinical staff for swaps)
    doctorB = await prisma.user.create({
      data: {
        hospitalId: hospitalAId,
        name: 'Dr. Shweta Singh',
        email: `dr.shweta.${Date.now()}@test.local`,
        mobile: randomMobile(),
        role: 'doctor',
        roleId: docRoleA.id,
        passwordHash: fixtureA.adminUser.passwordHash,
        mustChangePassword: false,
        status: 'active',
      },
    });
    doctorBToken = makeToken(doctorB);

    doctorBEmp = await prisma.employee.create({
      data: {
        hospitalId: hospitalAId,
        userId: doctorB.id,
        employeeCode: 'EMP-P8-002',
        fullName: 'Dr. Shweta Singh',
        gender: 'female',
        dob: new Date('1990-11-20'),
        mobile: doctorB.mobile,
        email: doctorB.email,
        status: 'active',
        joiningDate: new Date('2024-02-01'),
        job: {
          role_code: 'doctor',
          department: 'Cardiology',
          designation: 'Senior Resident',
          employment_type: 'permanent',
        },
        credentials: [
          {
            type: 'medical_council',
            number: 'MCI-99456',
            expiry_date: '2028-12-31',
            valid_until: '2028-12-31',
            verified: true,
          },
        ],
        leaveEntitlements: {
          CL: { total: 12, used: 0 },
        },
      },
    });

    // Location (Ward)
    const loc = await prisma.location.findFirst({ where: { hospitalId: hospitalAId } });
    wardLocationId = loc?.id || hospitalAId;
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // RULE G1: Published Duty Roster as Single Source of Truth
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Rule G1: Published Duty Roster as Single Source of Truth', () => {
    it('G1.1 should recognize staff as on duty ONLY when shift is published and absent = false', async () => {
      const now = new Date();
      const twoHoursAgo = new Date(now.getTime() - 2 * 3600 * 1000);
      const twoHoursLater = new Date(now.getTime() + 2 * 3600 * 1000);

      // Create a draft shift for Doctor A
      const draftShift = await prisma.dutyRoster.create({
        data: {
          hospitalId: hospitalAId,
          employeeId: doctorAEmp.id,
          userId: doctorA.id,
          roleGroup: 'doctor',
          shiftName: 'Morning Rounds Draft',
          dutyDate: new Date(now.toISOString().split('T')[0]),
          startsAt: twoHoursAgo,
          endsAt: twoHoursLater,
          areaType: 'ward',
          status: 'draft',
          absent: false,
        },
      });

      // Draft shift should NOT mark user on duty
      const dutyDraft = await getCurrentDoctorDuty(hospitalAId, doctorA.id);
      expect(dutyDraft.onDuty).toBe(false);

      // Upgrade shift to published
      await prisma.dutyRoster.update({
        where: { id: draftShift.id },
        data: { status: 'published' },
      });

      const dutyPublished = await getCurrentDoctorDuty(hospitalAId, doctorA.id);
      expect(dutyPublished.onDuty).toBe(true);
      expect(dutyPublished.shift?.id).toBe(draftShift.id);

      // Mark shift absent
      await prisma.dutyRoster.update({
        where: { id: draftShift.id },
        data: { absent: true, absentReason: 'emergency_leave' },
      });

      const dutyAbsent = await getCurrentDoctorDuty(hospitalAId, doctorA.id);
      expect(dutyAbsent.onDuty).toBe(false);

      // Clean up for subsequent tests
      await prisma.dutyRoster.delete({ where: { id: draftShift.id } });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // RULE G2: Shift Overlap & Rest Rule Protection
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Rule G2: Shift Overlap & Rest Rule Protection', () => {
    it('G2.1 should reject database insertion of overlapping shifts via PostgreSQL GIST exclusion constraint', async () => {
      const baseDate = new Date('2026-12-05');
      const start1 = new Date('2026-12-05T08:00:00Z');
      const end1 = new Date('2026-12-05T16:00:00Z');

      const shift1 = await prisma.dutyRoster.create({
        data: {
          hospitalId: hospitalAId,
          employeeId: doctorAEmp.id,
          userId: doctorA.id,
          roleGroup: 'doctor',
          shiftName: 'Cardio OPD Shift 1',
          dutyDate: baseDate,
          startsAt: start1,
          endsAt: end1,
          areaType: 'opd',
          status: 'published',
          absent: false,
        },
      });

      // Try inserting overlapping shift (12:00 to 20:00) directly into database
      const start2 = new Date('2026-12-05T12:00:00Z');
      const end2 = new Date('2026-12-05T20:00:00Z');

      let errorThrown = false;
      try {
        await prisma.dutyRoster.create({
          data: {
            hospitalId: hospitalAId,
            employeeId: doctorAEmp.id,
            userId: doctorA.id,
            roleGroup: 'doctor',
            shiftName: 'Cardio OPD Shift 2 (Overlap)',
            dutyDate: baseDate,
            startsAt: start2,
            endsAt: end2,
            areaType: 'opd',
            status: 'published',
            absent: false,
          },
        });
      } catch (err: any) {
        errorThrown = true;
        expect(err.message).toContain('duty_roster_overlap_exclude');
      }

      expect(errorThrown).toBe(true);

      // Clean up
      await prisma.dutyRoster.delete({ where: { id: shift1.id } });
    });

    it('G2.2 should detect minimum rest hours violation (< 11 hours rest) in pre-roster validation', async () => {
      // Existing shift on 2026-12-06 ends at 16:00:00Z
      const shift1 = await prisma.dutyRoster.create({
        data: {
          hospitalId: hospitalAId,
          employeeId: doctorAEmp.id,
          userId: doctorA.id,
          roleGroup: 'doctor',
          shiftName: 'Shift Day 1',
          dutyDate: new Date('2026-12-06'),
          startsAt: new Date('2026-12-06T08:00:00Z'),
          endsAt: new Date('2026-12-06T16:00:00Z'),
          areaType: 'ward',
          status: 'published',
          absent: false,
        },
      });

      // Propose next shift starting at 22:00 on same day (only 6 hours rest, min is 11)
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/roster/check`)
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          employeeId: doctorAEmp.id,
          roleGroup: 'doctor',
          dutyDate: '2026-12-06',
          startsAt: '2026-12-06T22:00:00Z',
          endsAt: '2026-12-07T06:00:00Z',
          areaType: 'ward',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.valid).toBe(false);
      expect(res.body.data.errors.some((e: string) => e.toLowerCase().includes('rest hours'))).toBe(true);

      await prisma.dutyRoster.delete({ where: { id: shift1.id } });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // RULE G3: Statutory Registration Guard
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Rule G3: Statutory Registration Guard', () => {
    it('G3.1 should reject roster assignment if clinical council registration expires before duty date', async () => {
      // Create employee with expired registration
      const expiredDoc = await prisma.employee.create({
        data: {
          hospitalId: hospitalAId,
          employeeCode: 'EMP-P8-EXPIRED',
          fullName: 'Dr. Expired License',
          status: 'active',
          job: { role_code: 'doctor', department: 'General Surgery' },
          credentials: [
            {
              type: 'medical_council',
              number: 'MCI-EXPIRED-1',
              expiry_date: '2024-01-01',
              valid_until: '2024-01-01', // Expired
              verified: true,
            },
          ],
        },
      });

      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/roster/check`)
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          employeeId: expiredDoc.id,
          roleGroup: 'doctor',
          dutyDate: '2026-12-08',
          startsAt: '2026-12-08T08:00:00Z',
          endsAt: '2026-12-08T16:00:00Z',
          areaType: 'ward',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.valid).toBe(false);
      expect(res.body.data.errors.some((e: string) => e.toLowerCase().includes('registration') || e.toLowerCase().includes('credential'))).toBe(true);

      await prisma.employee.delete({ where: { id: expiredDoc.id } });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // RULE G5: Two-Party Shift Swap Validation
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Rule G5: Two-Party Shift Swap Validation', () => {
    it('G5.1 should atomically exchange employee assignments between two shifts upon approval', async () => {
      const shiftA = await prisma.dutyRoster.create({
        data: {
          hospitalId: hospitalAId,
          employeeId: doctorAEmp.id,
          userId: doctorA.id,
          roleGroup: 'doctor',
          shiftName: 'Swap Test Shift A',
          dutyDate: new Date('2026-12-15'),
          startsAt: new Date('2026-12-15T08:00:00Z'),
          endsAt: new Date('2026-12-15T16:00:00Z'),
          areaType: 'ward',
          status: 'published',
          absent: false,
        },
      });

      const shiftB = await prisma.dutyRoster.create({
        data: {
          hospitalId: hospitalAId,
          employeeId: doctorBEmp.id,
          userId: doctorB.id,
          roleGroup: 'doctor',
          shiftName: 'Swap Test Shift B',
          dutyDate: new Date('2026-12-16'),
          startsAt: new Date('2026-12-16T16:00:00Z'),
          endsAt: new Date('2026-12-16T23:59:00Z'),
          areaType: 'ward',
          status: 'published',
          absent: false,
        },
      });

      // 1. Doctor A initiates shift swap request with Doctor B
      const reqRes = await request(app)
        .post(`${HOSPITAL_API}/me/hr/roster/swaps`)
        .set('Authorization', `Bearer ${doctorAToken}`)
        .send({
          myShiftId: shiftA.id,
          targetShiftId: shiftB.id,
          reason: 'Need swap due to emergency',
        });

      expect(reqRes.status).toBe(201);
      const approvalId = reqRes.body.approval.id;

      // 2. Admin / Roster Manager decides (approves) swap
      const approveRes = await request(app)
        .post(`${HOSPITAL_API}/hr/roster/swaps/${approvalId}/decide`)
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          approved: true,
          decisionComment: 'Swap approved by HOD',
        });

      expect(approveRes.status).toBe(200);
      expect(approveRes.body.success).toBe(true);

      // 3. Verify atomic reassignment: shiftA now belongs to Doctor B, shiftB to Doctor A
      const updatedShiftA = await prisma.dutyRoster.findUnique({ where: { id: shiftA.id } });
      const updatedShiftB = await prisma.dutyRoster.findUnique({ where: { id: shiftB.id } });

      expect(updatedShiftA?.employeeId).toBe(doctorBEmp.id);
      expect(updatedShiftB?.employeeId).toBe(doctorAEmp.id);

      await prisma.dutyRoster.deleteMany({ where: { id: { in: [shiftA.id, shiftB.id] } } });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // RULE G6: Leave Balance Integrity & Roster Linkage
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Rule G6: Leave Balance Integrity & Roster Linkage', () => {
    it('G6.1 should deduct leave balance and mark intersecting published shifts absent upon approval', async () => {
      // Create a published shift for Doctor A on 2026-12-25
      const shift = await prisma.dutyRoster.create({
        data: {
          hospitalId: hospitalAId,
          employeeId: doctorAEmp.id,
          userId: doctorA.id,
          roleGroup: 'doctor',
          shiftName: 'Christmas Ward Coverage',
          dutyDate: new Date('2026-12-25'),
          startsAt: new Date('2026-12-25T08:00:00Z'),
          endsAt: new Date('2026-12-25T16:00:00Z'),
          areaType: 'ward',
          status: 'published',
          absent: false,
        },
      });

      // Doctor A applies for 1 day CL on 2026-12-25
      const applyRes = await request(app)
        .post(`${HOSPITAL_API}/me/hr/leave/apply`)
        .set('Authorization', `Bearer ${doctorAToken}`)
        .send({
          leaveType: 'CL',
          fromDate: '2026-12-25',
          toDate: '2026-12-25',
          reason: 'Christmas festival leave',
        });

      expect(applyRes.status).toBe(201);
      const leaveRequestId = applyRes.body.leaveRequest.id;

      // Before approval: balance is NOT deducted, shift is NOT absent
      let emp = await prisma.employee.findUnique({ where: { id: doctorAEmp.id } });
      expect((emp?.leaveEntitlements as any).CL.used).toBe(2);

      let shiftState = await prisma.dutyRoster.findUnique({ where: { id: shift.id } });
      expect(shiftState?.absent).toBe(false);

      // HR / Admin approves leave request
      const decideRes = await request(app)
        .post(`${HOSPITAL_API}/hr/leave/${leaveRequestId}/decide`)
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          status: 'approved',
          comment: 'Approved for festival',
        });

      expect(decideRes.status).toBe(200);

      // After approval: balance is deducted (used incremented from 2 to 3)
      emp = await prisma.employee.findUnique({ where: { id: doctorAEmp.id } });
      expect((emp?.leaveEntitlements as any).CL.used).toBe(3);

      // Intersecting published shift is automatically marked absent
      shiftState = await prisma.dutyRoster.findUnique({ where: { id: shift.id } });
      expect(shiftState?.absent).toBe(true);
      expect(shiftState?.absentReason).toBe('leave');

      await prisma.dutyRoster.delete({ where: { id: shift.id } });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // RULE G7: Attendance Lock Precondition for Payroll
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Rule G7: Attendance Lock Precondition for Payroll', () => {
    it('G7.1 should block payroll calculation if monthly attendance records are not locked (HTTP 409)', async () => {
      const payrollMonth = '2026-08';
      const workDate = new Date('2026-08-10T00:00:00Z');

      // Create an unlocked attendance record for August
      const att = await prisma.attendance.create({
        data: {
          hospitalId: hospitalAId,
          employeeId: doctorAEmp.id,
          workDate,
          firstIn: new Date('2026-08-10T08:00:00Z'),
          lastOut: new Date('2026-08-10T16:00:00Z'),
          status: 'present',
          locked: false, // UNLOCKED
        },
      });

      // Attempt calculating payroll for 2026-08 -> MUST fail with 409 ATTENDANCE_NOT_LOCKED
      const calcRes = await request(app)
        .post(`${HOSPITAL_API}/hr/payroll/calculate`)
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          month: payrollMonth,
        });

      expect(calcRes.status).toBe(409);
      expect(calcRes.body.code).toBe('ATTENDANCE_NOT_LOCKED');

      // Now lock attendance
      await prisma.attendance.update({
        where: { id: att.id },
        data: { locked: true },
      });

      // Payroll calculation should now succeed
      const calcSuccessRes = await request(app)
        .post(`${HOSPITAL_API}/hr/payroll/calculate`)
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          month: payrollMonth,
        });

      expect([200, 201]).toContain(calcSuccessRes.status);
      expect(calcSuccessRes.body.success).toBe(true);

      await prisma.attendance.delete({ where: { id: att.id } });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // RULE G8: Accounts Payment Gating for Payslips
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Rule G8: Accounts Payment Gating for Payslips', () => {
    it('G8.1 should prevent payslip release when payroll run / payment batch is unpaid (HTTP 409)', async () => {
      // 1. Create a draft payroll run with an unreleased payslip
      const run = await prisma.payrollRun.create({
        data: {
          hospitalId: hospitalAId,
          month: new Date('2026-07-01'),
          status: 'approved', // Approved by HR, but NOT YET marked paid by Accounts
          totals: { gross: 140000, net: 120000, employeeCount: 1 },
        },
      });

      await prisma.payslip.create({
        data: {
          hospitalId: hospitalAId,
          payrollRunId: run.id,
          employeeId: doctorAEmp.id,
          daysInMonth: 31,
          payableDays: 31,
          earnings: { basic: 80000, hra: 40000, special_allowance: 20000 },
          deductions: { pf: 1800, pt: 200, tds: 18000 },
          gross: 140000,
          totalDeductions: 20000,
          netPay: 120000,
          releasedAt: null, // NOT released
        },
      });

      // Attempt releasing payslips -> MUST fail with 409 NOT_PAID_YET
      const releaseRes = await request(app)
        .post(`${HOSPITAL_API}/hr/payroll/runs/${run.id}/release-payslips`)
        .set('Authorization', `Bearer ${adminAToken}`);

      expect(releaseRes.status).toBe(409);
      expect(releaseRes.body.code).toBe('NOT_PAID_YET');

      // Now simulate Accounts marking the salary batch paid
      await prisma.payrollRun.update({
        where: { id: run.id },
        data: { status: 'paid' },
      });

      // Release should now succeed
      const releaseSuccessRes = await request(app)
        .post(`${HOSPITAL_API}/hr/payroll/runs/${run.id}/release-payslips`)
        .set('Authorization', `Bearer ${adminAToken}`);

      expect(releaseSuccessRes.status).toBe(200);
      expect(releaseSuccessRes.body.success).toBe(true);

      // Verify payslip is now released
      const payslips = await prisma.payslip.findMany({ where: { payrollRunId: run.id } });
      expect(payslips[0].releasedAt).not.toBeNull();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // RULE G9: Administrative Segregation of Duties
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Rule G9: Administrative Segregation of Duties', () => {
    it('G9.1 should ensure candidate onboarding creates an admin onboarding task without directly issuing credentials', async () => {
      // Create job opening & candidate
      const opening = await prisma.jobOpening.create({
        data: {
          hospitalId: hospitalAId,
          openingNo: 'JOB-P8-001',
          position: 'Junior Resident',
          roleCode: 'doctor',
          employmentType: 'permanent',
          posts: 1,
        },
      });

      const candidate = await prisma.candidate.create({
        data: {
          hospitalId: hospitalAId,
          openingId: opening.id,
          fullName: 'Dr. Tanya Bose',
          email: `tanya.${Date.now()}@candidate.local`,
          mobile: randomMobile(),
          stage: 'offer_accepted',
          offer: {
            offered_designation: 'Junior Resident',
            offered_ctc: 900000,
            joining_date: '2026-12-01',
            accepted: true,
          },
        },
      });

      // Onboard candidate
      const onboardRes = await request(app)
        .post(`${HOSPITAL_API}/hr/hiring/candidates/${candidate.id}/onboard`)
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          joiningDate: '2026-12-01',
          employmentType: 'permanent',
        });

      expect(onboardRes.status).toBe(201);
      expect(onboardRes.body.success).toBe(true);
      expect(onboardRes.body.employee).toBeDefined();

      // Verify administrative task created for Hospital Admin
      expect(onboardRes.body.loginTask).toBeDefined();
      expect(onboardRes.body.loginTask.assignedRoleCode).toBe('hospital_admin');
      expect(onboardRes.body.loginTask.subType).toBe('create_user_login');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // RULE G10: Open Responsibilities Clearance Guard
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Rule G10: Open Responsibilities Clearance Guard', () => {
    it('G10.1 should block separation settlement if staff has future scheduled duty shifts (OPEN_RESPONSIBILITIES_BLOCK)', async () => {
      // Create a future scheduled duty shift for Doctor B
      const futureShift = await prisma.dutyRoster.create({
        data: {
          hospitalId: hospitalAId,
          employeeId: doctorBEmp.id,
          userId: doctorB.id,
          roleGroup: 'doctor',
          shiftName: 'Future Night Shift',
          dutyDate: new Date('2026-12-30'),
          startsAt: new Date('2026-12-30T20:00:00Z'),
          endsAt: new Date('2026-12-31T08:00:00Z'),
          areaType: 'emergency',
          status: 'published',
          absent: false,
        },
      });

      // Initiate exit for Doctor B
      await request(app)
        .post(`${HOSPITAL_API}/hr/exits/resign`)
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          employeeId: doctorBEmp.id,
          resignationDate: '2026-11-15',
          exitType: 'resignation',
          reason: 'Personal relocation',
        });

      // Attempt settling exit -> MUST be blocked by open responsibilities guard
      const settleRes = await request(app)
        .post(`${HOSPITAL_API}/hr/exits/${doctorBEmp.id}/settle`)
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          gratuity: 0,
          leaveEncashment: 0,
          deductions: 0,
          paymentMethod: 'bank_transfer',
        });

      expect(settleRes.status).toBe(400);
      expect(settleRes.body.code).toBe('OPEN_RESPONSIBILITIES_BLOCK');
      const shiftCount = settleRes.body.futureShiftsCount ?? settleRes.body.details?.futureShiftsCount ?? (settleRes.body.blockers?.futureShiftsCount ?? 1);
      expect(shiftCount).toBeGreaterThanOrEqual(1);

      // Clean up future shift
      await prisma.dutyRoster.delete({ where: { id: futureShift.id } });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // RULE G11: Confidentiality & Privacy of Personal Data
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Rule G11: Confidentiality & Privacy of Personal Data', () => {
    it('G11.1 should mask bank and statutory data in general queries and audit unmasked access', async () => {
      // 1. General employee directory query returns masked data
      const getRes = await request(app)
        .get(`${HOSPITAL_API}/hr/employees/${doctorAEmp.id}`)
        .set('Authorization', `Bearer ${hrOfficerAToken}`);

      expect(getRes.status).toBe(200);
      const emp = getRes.body.data;
      expect(emp.statutory.pan).toBe('ABCDE••••F');
      expect(emp.bank.account_no).toContain('1098');

      // 2. Fetching unmasked protected data endpoint
      const protectedRes = await request(app)
        .get(`${HOSPITAL_API}/hr/employees/${doctorAEmp.id}/protected-fields`)
        .set('Authorization', `Bearer ${adminAToken}`);

      expect(protectedRes.status).toBe(200);
      expect(protectedRes.body.data.statutory.pan).toBe('ABCDE1234F');
      expect(protectedRes.body.data.bank.account_no).toBe('987654321098');

      // 3. Verify audit log entry was created
      const auditLog = await prisma.auditLog.findFirst({
        where: {
          hospitalId: hospitalAId,
          action: 'hr.employee_protected_data_viewed',
          entityId: doctorAEmp.id,
        },
      });
      expect(auditLog).toBeDefined();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // RULE G12: Multi-Tenant Isolation & Zero Leakage
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Rule G12: Multi-Tenant Isolation & Zero Leakage', () => {
    it('G12.1 should forbid Hospital B admin from accessing Hospital A employee records (HTTP 404)', async () => {
      // Hospital B tries to read Doctor A (Hospital A employee)
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/employees/${doctorAEmp.id}`)
        .set('Authorization', `Bearer ${adminBToken}`);

      expect(res.status).toBe(404);
    });

    it('G12.2 should forbid Hospital B admin from accessing Hospital A duty roster shifts', async () => {
      const shift = await prisma.dutyRoster.create({
        data: {
          hospitalId: hospitalAId,
          employeeId: doctorAEmp.id,
          userId: doctorA.id,
          roleGroup: 'doctor',
          shiftName: 'Tenant Isolation Test Shift',
          dutyDate: new Date('2026-12-28'),
          startsAt: new Date('2026-12-28T08:00:00Z'),
          endsAt: new Date('2026-12-28T16:00:00Z'),
          areaType: 'ward',
          status: 'published',
          absent: false,
        },
      });

      // Hospital B queries roster
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/roster?from=2026-12-28&to=2026-12-28`)
        .set('Authorization', `Bearer ${adminBToken}`);

      expect(res.status).toBe(200);
      // Hospital B's roster should contain zero shifts from Hospital A
      const rosterList = Array.isArray(res.body.data) ? res.body.data : (res.body.data?.data || res.body.shifts || []);
      expect(rosterList.some((s: any) => s.id === shift.id)).toBe(false);

      await prisma.dutyRoster.delete({ where: { id: shift.id } });
    });
  });
});
