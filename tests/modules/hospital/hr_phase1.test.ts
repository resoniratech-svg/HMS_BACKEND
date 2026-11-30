import { Request, Response } from 'express';
import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import { getNextSequenceNumber } from '../../../src/modules/hospital/common/numbering';
import { hrAuthorize, HrSubRole } from '../../../src/modules/hospital/hr/common/hrAuthorize';
import {
  encryptStatutory,
  decryptStatutory,
  encryptBank,
  decryptBank,
  maskPan,
  maskAadhaar,
  maskBankAccount,
  sanitizeEmployeeRecord,
  auditProtectedDataView,
} from '../../../src/modules/hospital/hr/common/hrDataScope';
import { getHrSettings, DEFAULT_HR_SETTINGS } from '../../../src/modules/hospital/hr/common/hrSettings';
import { getCurrentDoctorDuty, listDutyRoster } from '../../../src/modules/hospital/clinical/duty-roster/dutyRoster.service';

describe('HR Portal - Phase 1 (Foundation, Schema, Access, Numbering & Duty Roster Upgrade)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd', 'hr'],
    });
    hospitalId = fixture.hospital.id;
    adminUserId = fixture.adminUser.id;
  });

  afterAll(async () => {
    await cleanupHospitalFixture(fixture.hospital.id);
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. NUMBERING SEQUENCE TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('1. HR Atomic Numbering Sequences', () => {
    it('1.1 should generate sequential employee codes (EMP-00001)', async () => {
      const code1 = await getNextSequenceNumber(hospitalId, 'employee');
      const code2 = await getNextSequenceNumber(hospitalId, 'employee');

      expect(code1).toMatch(/^EMP-\d{5}$/);
      expect(code2).toMatch(/^EMP-\d{5}$/);
      expect(code1).not.toBe(code2);
    });

    it('1.2 should generate sequential job opening numbers (JOB-YYYY-YY/0001)', async () => {
      const job1 = await getNextSequenceNumber(hospitalId, 'job_opening');
      expect(job1).toMatch(/^JOB-\d{4}-\d{2}\/\d{4}$/);
    });

    it('1.3 should generate sequential leave request numbers (LEV-YYYY-YY/00001)', async () => {
      const lev1 = await getNextSequenceNumber(hospitalId, 'leave_request');
      expect(lev1).toMatch(/^LEV-\d{4}-\d{2}\/\d{5}$/);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. ENCRYPTION & DATA SCOPE TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('2. Field-Level AES-256-GCM Encryption & Data Scope', () => {
    it('2.1 should encrypt and decrypt statutory details accurately', () => {
      const statutory = {
        pan: 'ABCDE1234F',
        aadhaar: '123456789012',
        uan: '100123456789',
        pf_no: 'AP/HYD/12345',
        esi_no: '52000123450000001',
      };

      const ciphertext = encryptStatutory(statutory);
      expect(ciphertext).not.toContain('ABCDE1234F');
      expect(ciphertext).toMatch(/^[0-9a-f]+:[0-9a-f]+:[0-9a-f]+$/);

      const decrypted = decryptStatutory(ciphertext);
      expect(decrypted).toEqual(statutory);
    });

    it('2.2 should encrypt and decrypt bank details accurately', () => {
      const bank = {
        account_no: '98765432101234',
        ifsc: 'HDFC0001234',
        bank: 'HDFC Bank',
        holder_name: 'Dr. John Doe',
        branch: 'Banjara Hills',
      };

      const ciphertext = encryptBank(bank);
      expect(ciphertext).not.toContain('98765432101234');
      expect(ciphertext).toMatch(/^[0-9a-f]+:[0-9a-f]+:[0-9a-f]+$/);

      const decrypted = decryptBank(ciphertext);
      expect(decrypted).toEqual(bank);
    });

    it('2.3 should correctly mask PAN, Aadhaar, and Bank Account numbers', () => {
      expect(maskPan('ABCDE1234F')).toBe('ABCDE••••F');
      expect(maskAadhaar('1234 5678 9012')).toBe('•••• •••• 9012');
      expect(maskBankAccount('98765432101234')).toBe('••••••••1234');
    });

    it('2.4 should sanitize employee record shielding sensitive data for non-HR viewers', () => {
      const employee = {
        id: 'emp-123',
        userId: 'user-456',
        fullName: 'Jane Nurse',
        statutoryEnc: encryptStatutory({ pan: 'ABCDE1234F', aadhaar: '123456789012' }),
        bankEnc: encryptBank({ account_no: '1122334455' }),
        salary: [{ ctc: 500000 }],
      };

      // General viewer (e.g. colleague)
      const sanitizedColleague = sanitizeEmployeeRecord(employee, 'other-user', 'nurse');
      expect(sanitizedColleague.statutory).toBeUndefined();
      expect(sanitizedColleague.bank).toBeUndefined();
      expect(sanitizedColleague.salary).toEqual([]);

      // Employee self-view
      const sanitizedSelf = sanitizeEmployeeRecord(employee, 'user-456', 'nurse');
      expect(sanitizedSelf.statutory.pan).toBe('ABCDE••••F');
      expect(sanitizedSelf.bank.account_no).toBe('••••••••4455');
      expect(sanitizedSelf.salary).toHaveLength(1);

      // Payroll officer view
      const sanitizedPayroll = sanitizeEmployeeRecord(employee, 'payroll-user', 'hr', 'payroll_officer');
      expect(sanitizedPayroll.statutory.pan).toBe('ABCDE••••F');
      expect(sanitizedPayroll.bank.account_no).toBe('••••••••4455');
      expect(sanitizedPayroll.salary).toHaveLength(1);
    });

    it('2.5 should audit viewing of protected data in audit_logs', async () => {
      await auditProtectedDataView(hospitalId, adminUserId, 'emp-test-audit', ['statutory', 'bank']);

      const log = await prisma.auditLog.findFirst({
        where: {
          hospitalId,
          action: 'hr.employee_protected_data_viewed',
          entityId: 'emp-test-audit',
        },
      });

      expect(log).not.toBeNull();
      expect((log?.newValues as any)?.fields).toContain('statutory');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. HR AUTHORIZATION MIDDLEWARE TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('3. HR Sub-Role Access Control (hrAuthorize)', () => {
    it('3.1 should allow hospital_admin unrestricted HR access', async () => {
      const req = {
        hospitalId,
        user: { sub: adminUserId, hospitalId },
      } as unknown as Request;
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as unknown as Response;
      const next = jest.fn();

      const middleware = hrAuthorize('payroll_officer');
      await middleware(req, res, next);

      expect(next).toHaveBeenCalled();
    });

    it('3.2 should block unauthorized roles from HR operations with HTTP 403', async () => {
      // Create regular receptionist user
      const receptionist = await prisma.user.create({
        data: {
          hospitalId,
          name: 'Receptionist Test',
          email: `rec_${uniq()}@hospital.test`,
          mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
          role: 'receptionist',
          passwordHash: 'dummy',
          status: 'active',
        },
      });

      const req = {
        hospitalId,
        user: { sub: receptionist.id, hospitalId },
      } as unknown as Request;
      let statusCode = 0;
      let responseBody: any = null;
      const res = {
        status: (code: number) => {
          statusCode = code;
          return {
            json: (body: any) => {
              responseBody = body;
            },
          };
        },
      } as unknown as Response;
      const next = jest.fn();

      const middleware = hrAuthorize('hr_executive');
      await middleware(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(statusCode).toBe(403);
      expect(responseBody?.code).toBe('FORBIDDEN');
    });

    it('3.3 should allow authorized HR sub-roles for their designated scope', async () => {
      const hrExec = await prisma.user.create({
        data: {
          hospitalId,
          name: 'HR Exec Test',
          email: `hrexec_${uniq()}@hospital.test`,
          mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
          role: 'hr',
          subRole: 'hr_executive',
          passwordHash: 'dummy',
          status: 'active',
        },
      });

      const req = {
        hospitalId,
        user: { sub: hrExec.id, hospitalId },
      } as unknown as Request;
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as unknown as Response;
      const next = jest.fn();

      const middleware = hrAuthorize('hr_executive');
      await middleware(req, res, next);

      expect(next).toHaveBeenCalled();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. DATABASE SCHEMA & 7 NEW TABLES TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('4. Database Schema, 7 New Tables & RLS', () => {
    it('4.1 should successfully create and query an Employee record', async () => {
      const emp = await prisma.employee.create({
        data: {
          hospitalId,
          employeeCode: `EMP-${uniq().slice(0, 5).toUpperCase()}`,
          fullName: 'Dr. Sarah Connor',
          gender: 'female',
          joiningDate: new Date('2026-01-01'),
          job: { role_code: 'doctor', sub_role: 'consultant' },
          status: 'active',
        },
      });

      expect(emp.id).toBeDefined();
      expect(emp.fullName).toBe('Dr. Sarah Connor');

      const found = await prisma.employee.findUnique({ where: { id: emp.id } });
      expect(found).not.toBeNull();
    });

    it('4.2 should create JobOpening and Candidate records with proper relations', async () => {
      const opening = await prisma.jobOpening.create({
        data: {
          hospitalId,
          openingNo: `JOB-2026/${uniq().slice(0, 4)}`,
          position: 'Staff Nurse ICU',
          posts: 3,
          employmentType: 'permanent',
          status: 'open',
        },
      });

      const candidate = await prisma.candidate.create({
        data: {
          hospitalId,
          openingId: opening.id,
          fullName: 'Michael Biehn',
          mobile: '9876543210',
          email: 'michael@candidate.test',
          stage: 'applied',
        },
      });

      expect(candidate.id).toBeDefined();
      expect(candidate.openingId).toBe(opening.id);
    });

    it('4.3 should create LeaveRequest, Attendance, PayrollRun, and Payslip records', async () => {
      const emp = await prisma.employee.create({
        data: {
          hospitalId,
          employeeCode: `EMP-${uniq().slice(0, 5).toUpperCase()}`,
          fullName: 'Leave Test Staff',
          status: 'active',
        },
      });

      // LeaveRequest
      const leave = await prisma.leaveRequest.create({
        data: {
          hospitalId,
          requestNo: `LEV-2026/${uniq().slice(0, 4)}`,
          employeeId: emp.id,
          leaveType: 'CL',
          fromDate: new Date('2026-11-20'),
          toDate: new Date('2026-11-21'),
          days: 2,
          reason: 'Personal work',
          status: 'pending',
        },
      });
      expect(leave.id).toBeDefined();

      // Attendance
      const attendance = await prisma.attendance.create({
        data: {
          hospitalId,
          employeeId: emp.id,
          workDate: new Date('2026-11-13'),
          status: 'present',
          lateMinutes: 10,
        },
      });
      expect(attendance.id).toBeDefined();

      // PayrollRun
      const payrollRun = await prisma.payrollRun.create({
        data: {
          hospitalId,
          month: new Date('2026-11-01'),
          runNo: 1,
          status: 'draft',
          totals: { gross: 50000, net: 45000 },
        },
      });
      expect(payrollRun.id).toBeDefined();

      // Payslip
      const payslip = await prisma.payslip.create({
        data: {
          hospitalId,
          payrollRunId: payrollRun.id,
          employeeId: emp.id,
          daysInMonth: 30,
          payableDays: 30,
          lopDays: 0,
          earnings: [{ code: 'BASIC', amount: 30000 }],
          deductions: [{ code: 'PF', amount: 3600 }],
          gross: 30000,
          totalDeductions: 3600,
          netPay: 26400,
        },
      });
      expect(payslip.id).toBeDefined();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. EXCLUSION CONSTRAINT & SHARED DUTY ROSTER TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('5. Duty Roster Exclusion Constraint & Shared Reader Upgrade', () => {
    it('5.1 should prevent overlapping shifts for the same employee via btree_gist exclusion constraint', async () => {
      const emp = await prisma.employee.create({
        data: {
          hospitalId,
          employeeCode: `EMP-${uniq().slice(0, 5).toUpperCase()}`,
          fullName: 'Exclusion Staff Test',
          status: 'active',
        },
      });

      const startsAt1 = new Date('2026-12-01T08:00:00Z');
      const endsAt1 = new Date('2026-12-01T16:00:00Z');

      // First shift succeeds
      const shift1 = await prisma.dutyRoster.create({
        data: {
          hospitalId,
          employeeId: emp.id,
          roleGroup: 'ward_nurse',
          dutyDate: new Date('2026-12-01'),
          shiftName: 'Morning',
          startsAt: startsAt1,
          endsAt: endsAt1,
          status: 'published',
          absent: false,
        },
      });
      expect(shift1.id).toBeDefined();

      // Overlapping shift (12:00 to 20:00) for same employee must be rejected by PostgreSQL exclusion constraint
      const startsAt2 = new Date('2026-12-01T12:00:00Z');
      const endsAt2 = new Date('2026-12-01T20:00:00Z');

      await expect(
        prisma.dutyRoster.create({
          data: {
            hospitalId,
            employeeId: emp.id,
            roleGroup: 'ward_nurse',
            dutyDate: new Date('2026-12-01'),
            shiftName: 'Evening',
            startsAt: startsAt2,
            endsAt: endsAt2,
            status: 'published',
            absent: false,
          },
        }),
      ).rejects.toThrow();
    });

    it('5.2 should allow overlapping shift if the first shift is marked absent or cancelled', async () => {
      const emp = await prisma.employee.create({
        data: {
          hospitalId,
          employeeCode: `EMP-${uniq().slice(0, 5).toUpperCase()}`,
          fullName: 'Absent Staff Test',
          status: 'active',
        },
      });

      const startsAt1 = new Date('2026-12-02T08:00:00Z');
      const endsAt1 = new Date('2026-12-02T16:00:00Z');

      // First shift is cancelled/absent
      await prisma.dutyRoster.create({
        data: {
          hospitalId,
          employeeId: emp.id,
          roleGroup: 'ward_nurse',
          dutyDate: new Date('2026-12-02'),
          shiftName: 'Morning',
          startsAt: startsAt1,
          endsAt: endsAt1,
          status: 'published',
          absent: true, // Absent = true relaxes exclusion constraint
        },
      });

      // Replacement shift for same employee at overlapping time succeeds because absent = true
      const shift2 = await prisma.dutyRoster.create({
        data: {
          hospitalId,
          employeeId: emp.id,
          roleGroup: 'ward_nurse',
          dutyDate: new Date('2026-12-02'),
          shiftName: 'Morning Alt',
          startsAt: startsAt1,
          endsAt: endsAt1,
          status: 'published',
          absent: false,
        },
      });
      expect(shift2.id).toBeDefined();
    });

    it('5.3 shared getCurrentDoctorDuty reader must only read published, non-absent rows', async () => {
      const doctor = await prisma.user.create({
        data: {
          hospitalId,
          name: 'Dr. Duty Reader Test',
          email: `duty_${uniq()}@hospital.test`,
          mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
          role: 'doctor',
          passwordHash: 'dummy',
          status: 'active',
        },
      });

      const now = new Date();
      const past1h = new Date(now.getTime() - 3600000);
      const future1h = new Date(now.getTime() + 3600000);

      // Create an absent shift
      await prisma.dutyRoster.create({
        data: {
          hospitalId,
          userId: doctor.id,
          roleGroup: 'doctor',
          dutyDate: now,
          shiftName: 'Active Shift',
          startsAt: past1h,
          endsAt: future1h,
          status: 'published',
          absent: true, // marked absent!
        },
      });

      // getCurrentDoctorDuty must return onDuty = false because absent = true
      const duty = await getCurrentDoctorDuty(hospitalId, doctor.id);
      expect(duty.onDuty).toBe(false);
    });

    it('5.4 shared listDutyRoster reader must only return published, non-absent rows by default', async () => {
      const nurse = await prisma.user.create({
        data: {
          hospitalId,
          name: 'Nurse Reader Test',
          email: `nurse_${uniq()}@hospital.test`,
          mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
          role: 'nurse',
          passwordHash: 'dummy',
          status: 'active',
        },
      });

      const today = new Date();

      // Create a draft shift and an absent shift
      await prisma.dutyRoster.create({
        data: {
          hospitalId,
          userId: nurse.id,
          roleGroup: 'nurse',
          dutyDate: today,
          shiftName: 'Draft Shift',
          startsAt: new Date(today.getTime() + 7200000),
          endsAt: new Date(today.getTime() + 14400000),
          status: 'draft',
          absent: false,
        },
      });

      await prisma.dutyRoster.create({
        data: {
          hospitalId,
          userId: nurse.id,
          roleGroup: 'nurse',
          dutyDate: today,
          shiftName: 'Absent Shift',
          startsAt: new Date(today.getTime() + 18000000),
          endsAt: new Date(today.getTime() + 25200000),
          status: 'published',
          absent: true,
        },
      });

      const list = await listDutyRoster(hospitalId, { userId: nurse.id });
      expect(list).toHaveLength(0);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 6. HR SETTINGS TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('6. HR Settings Configuration', () => {
    it('6.1 should return complete default HR settings when section hr is absent', async () => {
      const settings = await getHrSettings(hospitalId);

      expect(settings.leave_types.length).toBeGreaterThanOrEqual(8);
      expect(settings.roster_rules.min_rest_hours_between_shifts).toBe(11);
      expect(settings.statutory_settings.pf_enabled).toBe(true);
      expect(settings.statutory_settings.esi_wage_ceiling).toBe(21000);
      expect(settings.notice_periods_days.permanent).toBe(60);
    });
  });
});
