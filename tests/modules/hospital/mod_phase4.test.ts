import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  loginHospital,
  randomMobile,
  PASSWORD,
  uniq,
} from '../../helpers/hospitalTestHelper';
import { hashPassword } from '../../../src/utils/crypto';
import { invalidateDashboardCache } from '../../../src/modules/hospital/mod/dashboard/dashboard.service';
import { invalidateModOnDutyCache } from '../../../src/modules/hospital/core/mod-on-duty.service';

describe('Manager on Duty (MOD) Portal - Phase 4 (Staffing & Approvals)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let modUser: any;
  let modToken: string;
  let nonModUser: any;
  let nonModToken: string;
  let nonDutyModUser: any;
  let nonDutyModToken: string;

  let wardA: any;
  let wardB: any;

  let nurseUser1: any;
  let nurseEmp1: any;
  let nurseUser2: any;
  let nurseEmp2: any;
  let doctorUser: any;
  let doctorEmp: any;

  let nurseShift1: any;
  let nurseShift2: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd', 'hr', 'mod_operations'],
    });
    hospitalId = fixture.hospital.id;

    const passwordHash = await hashPassword(PASSWORD);

    const modRole = await prisma.role.findFirst({
      where: {
        hospitalId,
        OR: [{ code: 'ROLE_MANAGER_ON_DUTY' }, { code: 'manager_on_duty' }],
      },
    });

    // 1. Create MOD Officer user
    modUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `mod4-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'MOD Officer Phase4',
        role: 'manager_on_duty',
        subRole: 'shift_mod',
        roleId: modRole?.id ?? null,
        status: 'active',
        mustChangePassword: false,
        passwordHash,
      },
    });

    await prisma.employee.create({
      data: {
        hospitalId,
        userId: modUser.id,
        employeeCode: `EMP-MOD-${uniq().slice(-6)}`,
        fullName: modUser.name,
        gender: 'female',
        joiningDate: new Date('2026-01-01'),
        mobile: modUser.mobile,
        status: 'active',
        job: { eligible_areas: ['mod', 'ward', 'icu'] },
      },
    });

    // 2. Create Non-MOD user (Doctor)
    nonModUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `doctor4-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Dr. Requester',
        role: 'doctor',
        status: 'active',
        mustChangePassword: false,
        passwordHash,
      },
    });

    // 2b. Create Non-Duty MOD user (has MOD role/permission, but not rostered on duty)
    nonDutyModUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `nonduty4-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Non Duty MOD Observer',
        role: 'manager_on_duty',
        subRole: 'shift_mod',
        roleId: modRole?.id ?? null,
        status: 'active',
        mustChangePassword: false,
        passwordHash,
      },
    });
    const nonDutyLogin = await loginHospital(nonDutyModUser.email);
    nonDutyModToken = nonDutyLogin.token;

    // 3. Create Staff Nurse 1 & Employee 1
    nurseUser1 = await prisma.user.create({
      data: {
        hospitalId,
        email: `nurse1-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Nurse One',
        role: 'nurse',
        status: 'active',
        mustChangePassword: false,
        passwordHash,
      },
    });
    nurseEmp1 = await prisma.employee.create({
      data: {
        hospitalId,
        employeeCode: `EMP-N1-${uniq().substring(0, 8)}`,
        fullName: 'Nurse One',
        userId: nurseUser1.id,
        status: 'active',
      },
    });

    // 4. Create Staff Nurse 2 & Employee 2
    nurseUser2 = await prisma.user.create({
      data: {
        hospitalId,
        email: `nurse2-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Nurse Two',
        role: 'nurse',
        status: 'active',
        mustChangePassword: false,
        passwordHash,
      },
    });
    nurseEmp2 = await prisma.employee.create({
      data: {
        hospitalId,
        employeeCode: `EMP-N2-${uniq().substring(0, 8)}`,
        fullName: 'Nurse Two',
        userId: nurseUser2.id,
        status: 'active',
      },
    });

    // 5. Create Doctor Employee
    doctorEmp = await prisma.employee.create({
      data: {
        hospitalId,
        employeeCode: `EMP-DOC-${uniq().substring(0, 8)}`,
        fullName: 'Dr. Requester',
        userId: nonModUser.id,
        status: 'active',
      },
    });

    // 6. Logins
    const modLogin = await loginHospital(modUser.email);
    modToken = modLogin.token;

    const nonModLogin = await loginHospital(nonModUser.email);
    nonModToken = nonModLogin.token;

    // 7. Create Wards
    wardA = await prisma.location.create({
      data: {
        hospitalId,
        name: 'Ward 4A Acute',
        code: `W4A-${uniq().substring(0, 5)}`,
        locationType: 'ward',
        status: 'active',
      },
    });

    wardB = await prisma.location.create({
      data: {
        hospitalId,
        name: 'Ward 4B Recovery',
        code: `W4B-${uniq().substring(0, 5)}`,
        locationType: 'ward',
        status: 'active',
      },
    });

    // 8. Setup MOD Roster & Shift
    const now = new Date();
    const dutyDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const startsAt = new Date(now.getTime() - 2 * 3600 * 1000);
    const endsAt = new Date(now.getTime() + 6 * 3600 * 1000);

    const modRoster = await prisma.dutyRoster.create({
      data: {
        hospitalId,
        userId: modUser.id,
        roleGroup: 'mod',
        shiftName: 'Night Shift',
        startsAt,
        endsAt,
        dutyDate,
        areaType: 'mod',
        dutyKind: 'shift',
        status: 'published',
        publishedAt: startsAt,
        publishedBy: modUser.id,
      },
    });

    invalidateModOnDutyCache(hospitalId);

    // Start shift via API
    await request(app)
      .post('/api/v1/hospital/mod/shift/start')
      .set('Authorization', `Bearer ${modToken}`)
      .send({ handoverNotes: 'Taking over night shift' })
      .expect(200);

    // 9. Create active nurse shifts in Ward A
    nurseShift1 = await prisma.dutyRoster.create({
      data: {
        hospitalId,
        userId: nurseUser1.id,
        employeeId: nurseEmp1.id,
        roleGroup: 'nurse',
        shiftName: 'Night Duty',
        startsAt,
        endsAt,
        dutyDate,
        areaType: 'ward',
        wardIds: [wardA.id],
        dutyKind: 'shift',
        status: 'published',
        publishedAt: startsAt,
        publishedBy: modUser.id,
      },
    });

    nurseShift2 = await prisma.dutyRoster.create({
      data: {
        hospitalId,
        userId: nurseUser2.id,
        employeeId: nurseEmp2.id,
        roleGroup: 'nurse',
        shiftName: 'Night Duty',
        startsAt,
        endsAt,
        dutyDate,
        areaType: 'ward',
        wardIds: [wardA.id],
        dutyKind: 'shift',
        status: 'published',
        publishedAt: startsAt,
        publishedBy: modUser.id,
      },
    });

    invalidateDashboardCache(hospitalId);
  });

  afterAll(async () => {
    try {
      await prisma.$executeRawUnsafe('ALTER TABLE mod_log_entries DISABLE TRIGGER trg_mod_log_append_only;').catch(() => {});
      await prisma.notification.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.modLogEntry.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.approval.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.modShift.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.dutyRoster.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.employee.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.location.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.$executeRawUnsafe('ALTER TABLE mod_log_entries ENABLE TRIGGER trg_mod_log_append_only;').catch(() => {});
    } catch {}
    await cleanupHospitalFixture(hospitalId);
  });

  // ==========================================
  // SECTION 1: STAFFING OUT-OF-HOURS OPERATIONS
  // ==========================================

  describe('Staffing Management', () => {
    it('1. GET /api/v1/hospital/mod/staffing/on-duty-now - lists active staff and ward ratios', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/staffing/on-duty-now')
        .set('Authorization', `Bearer ${modToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('staff');
      expect(res.body.data).toHaveProperty('by_role_group');
      expect(res.body.data).toHaveProperty('ward_ratios');
      expect(res.body.data).toHaveProperty('unfilled_absences');

      // Check nurses appear in staff list
      const nurseEntries = res.body.data.staff.filter((s: any) => s.roleGroup === 'nurse');
      expect(nurseEntries.length).toBeGreaterThanOrEqual(2);
    });

    it('2. POST /api/v1/hospital/mod/staffing/record-absence - marks staff absent and logs action', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/staffing/record-absence')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          dutyRosterId: nurseShift1.id,
          reason: 'Severe food poisoning',
          reportedBy: 'Nurse One called at 22:00',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('suggested_candidates');

      // Verify DB update
      const updatedRoster = await prisma.dutyRoster.findUnique({
        where: { id: nurseShift1.id },
      });
      expect(updatedRoster?.absent).toBe(true);
      expect(updatedRoster?.absentReason).toContain('Severe food poisoning');

      // Verify MOD Log Entry
      const logEntry = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          entryType: 'staffing',
          linkedId: nurseShift1.id,
        },
      });
      expect(logEntry).toBeTruthy();
      expect(logEntry?.title).toContain('Absence Recorded');
    });

    it('3. POST /api/v1/hospital/mod/staffing/call-in-replacement - replaces absent shift with backup staff', async () => {
      // Create a third nurse who is available as replacement
      const nurseUser3 = await prisma.user.create({
        data: {
          hospitalId,
          email: `nurse3-${uniq()}@test.com`,
          mobile: randomMobile(),
          name: 'Nurse Three Replacement',
          role: 'nurse',
          status: 'active',
          mustChangePassword: false,
          passwordHash: await hashPassword(PASSWORD),
        },
      });
      const nurseEmp3 = await prisma.employee.create({
        data: {
          hospitalId,
          employeeCode: `EMP-N3-${uniq().substring(0, 8)}`,
          fullName: 'Nurse Three Replacement',
          userId: nurseUser3.id,
          status: 'active',
          job: { eligible_areas: ['ward', 'icu'] },
        },
      });

      const res = await request(app)
        .post('/api/v1/hospital/mod/staffing/call-in-replacement')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          originalShiftId: nurseShift1.id,
          replacementEmployeeId: nurseEmp3.id,
          reason: 'Emergency replacement for sick staff',
          note: 'Called in via telephone by MOD',
        })
        .expect(200);

      expect(res.body.success).toBe(true);

      // Verify replacement shift created
      const replacementShift = await prisma.dutyRoster.findFirst({
        where: {
          hospitalId,
          employeeId: nurseEmp3.id,
          status: 'published',
        },
      });
      expect(replacementShift).toBeTruthy();

      // Verify original shift has replacedById set
      const reloadedOriginal = await prisma.dutyRoster.findUnique({
        where: { id: nurseShift1.id },
      });
      expect(reloadedOriginal?.replacedById).toBe(replacementShift?.id);

      // Verify MOD Log entry
      const logEntry = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          entryType: 'staffing',
          linkedId: replacementShift?.id,
        },
      });
      expect(logEntry).toBeTruthy();
      expect(logEntry?.title).toContain('Replacement Called In');
    });

    it('4. POST /api/v1/hospital/mod/staffing/temporary-move - temporarily reassigns staff between wards', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/staffing/temporary-move')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          dutyRosterId: nurseShift2.id,
          targetWardId: wardB.id,
          reason: 'Ward 4B acute nurse shortage',
          note: 'Approved for remainder of night shift',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('moved_shift');
      expect(res.body.data.moved_shift.dutyKind).toBe('temp_move');
      expect(res.body.data.moved_shift.wardIds).toContain(wardB.id);

      // Verify original shift was shortened and linked
      const originalShortened = await prisma.dutyRoster.findUnique({
        where: { id: nurseShift2.id },
      });
      expect(originalShortened?.replacedById).toBe(res.body.data.moved_shift.id);

      // Verify MOD Log Entry
      const logEntry = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          entryType: 'staffing',
          linkedId: res.body.data.moved_shift.id,
        },
      });
      expect(logEntry).toBeTruthy();
      expect(logEntry?.title).toContain('Staff Temporary Move');
    });
  });

  // ==========================================
  // SECTION 2: APPROVALS WITHIN MOD LIMITS
  // ==========================================

  describe('Approvals within Delegated Limits', () => {
    let approvalWithinLimit: any;
    let approvalExceedsLimit: any;
    let approvalSelfRequested: any;

    beforeAll(async () => {
      // Set MOD limits in hospital settings
      await prisma.hospitalSetting.upsert({
        where: { hospitalId_section: { hospitalId, section: 'mod' } },
        create: {
          hospitalId,
          section: 'mod',
          value: {
            limits: {
              discount: 5000,
              refund: 10000,
              credit_discharge: 50000,
              write_off: 15000,
              emergency_purchase: 25000,
              roster_override: 0,
              cash_difference: 2000,
              bed_release: 0,
            },
          },
          updatedBy: modUser.id,
        },
        update: {
          value: {
            limits: {
              discount: 5000,
              refund: 10000,
              credit_discharge: 50000,
              write_off: 15000,
              emergency_purchase: 25000,
              roster_override: 0,
              cash_difference: 2000,
              bed_release: 0,
            },
          },
          updatedBy: modUser.id,
        },
      });

      // 1. Approval within limit (Discount 3000 <= 5000) requested by Doctor
      approvalWithinLimit = await prisma.approval.create({
        data: {
          hospitalId,
          approvalNo: `APP-${uniq().substring(0, 8)}`,
          approvalType: 'discount',
          sourceType: 'bill',
          amount: 3000,
          reason: 'Senior citizen discount request',
          requestedBy: nonModUser.id,
          requestedRole: 'doctor',
          status: 'pending',
        },
      });

      // 2. Approval exceeding limit (Discount 8000 > 5000) requested by Doctor
      approvalExceedsLimit = await prisma.approval.create({
        data: {
          hospitalId,
          approvalNo: `APP-${uniq().substring(0, 8)}`,
          approvalType: 'discount',
          sourceType: 'bill',
          amount: 8000,
          reason: 'Large concession request',
          requestedBy: nonModUser.id,
          requestedRole: 'doctor',
          status: 'pending',
        },
      });

      // 3. Approval requested by MOD user themselves (Self-approval test)
      approvalSelfRequested = await prisma.approval.create({
        data: {
          hospitalId,
          approvalNo: `APP-${uniq().substring(0, 8)}`,
          approvalType: 'discount',
          sourceType: 'bill',
          amount: 1000,
          reason: 'MOD personal referral concession',
          requestedBy: modUser.id,
          requestedRole: 'manager_on_duty',
          status: 'pending',
        },
      });
    });

    it('5. GET /api/v1/hospital/mod/approvals/pending - lists pending approvals with MOD limit calculations', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/approvals/pending')
        .set('Authorization', `Bearer ${modToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      expect(res.body.data).toHaveProperty('mod_limits');

      const appWithin = res.body.data.items.find((a: any) => a.id === approvalWithinLimit.id);
      expect(appWithin).toBeTruthy();
      expect(appWithin.within_mod_limit).toBe(true);
      expect(appWithin.can_decide).toBe(true);

      const appExceed = res.body.data.items.find((a: any) => a.id === approvalExceedsLimit.id);
      expect(appExceed).toBeTruthy();
      expect(appExceed.within_mod_limit).toBe(false);
      expect(appExceed.can_decide).toBe(false);

      const appSelf = res.body.data.items.find((a: any) => a.id === approvalSelfRequested.id);
      expect(appSelf).toBeTruthy();
      expect(appSelf.can_decide).toBe(false); // cannot self approve
    });

    it('6. GET /api/v1/hospital/mod/approvals/:approvalId - gets single approval details', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/approvals/${approvalWithinLimit.id}`)
        .set('Authorization', `Bearer ${modToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(approvalWithinLimit.id);
      expect(res.body.data.within_mod_limit).toBe(true);
      expect(res.body.data.can_decide).toBe(true);
    });

    it('7. POST /api/v1/hospital/mod/approvals/:approvalId/decide - rejects self-approval attempt (400)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/approvals/${approvalSelfRequested.id}/decide`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          decision: 'approved',
          comment: 'Approving my own discount',
        })
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Separation of duties');
    });

    it('8. POST /api/v1/hospital/mod/approvals/:approvalId/decide - rejects approval exceeding limit (403)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/approvals/${approvalExceedsLimit.id}/decide`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          decision: 'approved',
          comment: 'Approved special waiver',
        })
        .expect(403);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('exceeds the Manager on Duty limit');
    });

    it('9. POST /api/v1/hospital/mod/approvals/:approvalId/decide - successfully approves within delegated limit', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/approvals/${approvalWithinLimit.id}/decide`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          decision: 'approved',
          comment: 'Discount approved within MOD night threshold',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('approved');
      expect(res.body.data.decidedRole).toBe('manager_on_duty');

      // Verify in DB
      const reloaded = await prisma.approval.findUnique({
        where: { id: approvalWithinLimit.id },
      });
      expect(reloaded?.status).toBe('approved');
      expect(reloaded?.decidedOutOfHours).toBe(true);

      // Verify MOD Log entry
      const logEntry = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          entryType: 'approval',
          linkedId: approvalWithinLimit.id,
        },
      });
      expect(logEntry).toBeTruthy();
      expect(logEntry?.title).toContain('MOD approved approval');
    });

    it('10. POST /api/v1/hospital/mod/approvals/:approvalId/forward - forwards above-limit approval to Hospital Admin', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/approvals/${approvalExceedsLimit.id}/forward`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reason: 'Amount exceeds MOD INR 5000 limit. Forwarding to Medical Superintendent / Admin.',
          targetRole: 'hospital_admin',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('forwarded');

      // Verify in DB
      const reloaded = await prisma.approval.findUnique({
        where: { id: approvalExceedsLimit.id },
      });
      expect(reloaded?.status).toBe('forwarded');
      expect(reloaded?.forwardReason).toContain('exceeds MOD INR 5000 limit');

      // Verify MOD Log entry
      const logEntry = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          entryType: 'approval',
          linkedId: approvalExceedsLimit.id,
        },
      });
      expect(logEntry).toBeTruthy();
      expect(logEntry?.title).toContain('MOD forwarded approval');
    });

    it('11. POST /api/v1/hospital/mod/approvals/:approvalId/decide - allows MOD rejection of unjustified request', async () => {
      // Create another pending approval
      const approvalToReject = await prisma.approval.create({
        data: {
          hospitalId,
          approvalNo: `APP-${uniq().substring(0, 8)}`,
          approvalType: 'emergency_purchase',
          sourceType: 'purchase',
          amount: 15000,
          reason: 'Emergency purchase without vendor quote',
          requestedBy: nonModUser.id,
          requestedRole: 'doctor',
          status: 'pending',
        },
      });

      const res = await request(app)
        .post(`/api/v1/hospital/mod/approvals/${approvalToReject.id}/decide`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          decision: 'rejected',
          comment: 'Vendor quote missing; non-urgent item can wait for morning procurement',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('rejected');

      const reloaded = await prisma.approval.findUnique({
        where: { id: approvalToReject.id },
      });
      expect(reloaded?.status).toBe('rejected');
    });
  });

  // ==========================================
  // SECTION 3: ACCESS CONTROL (PART T2)
  // ==========================================

  describe('Staffing & Approvals Access Control Enforcement', () => {
    it('12. Enforces 403 NOT_MOD_ON_DUTY on approvals write endpoints when caller is not on duty and FORBIDDEN for non-MOD role', async () => {
      const testApproval = await prisma.approval.create({
        data: {
          hospitalId,
          approvalNo: `APP-GUARD-${uniq().substring(0, 6)}`,
          approvalType: 'discount',
          sourceType: 'bill',
          amount: 500,
          reason: 'Test non-duty guard',
          requestedBy: modUser.id,
          requestedRole: 'doctor',
          status: 'pending',
        },
      });

      // User with manager_on_duty role but not currently rostered/active on duty -> NOT_MOD_ON_DUTY
      const decideRes = await request(app)
        .post(`/api/v1/hospital/mod/approvals/${testApproval.id}/decide`)
        .set('Authorization', `Bearer ${nonDutyModToken}`)
        .send({ decision: 'approved', comment: 'Unauthorized attempt' });

      expect(decideRes.status).toBe(403);
      expect(decideRes.body.code).toBe('NOT_MOD_ON_DUTY');

      const forwardRes = await request(app)
        .post(`/api/v1/hospital/mod/approvals/${testApproval.id}/forward`)
        .set('Authorization', `Bearer ${nonDutyModToken}`)
        .send({ reason: 'Unauthorized forward attempt' });

      expect(forwardRes.status).toBe(403);
      expect(forwardRes.body.code).toBe('NOT_MOD_ON_DUTY');

      // User without MOD operations permission (doctor) -> FORBIDDEN
      const nonModDecideRes = await request(app)
        .post(`/api/v1/hospital/mod/approvals/${testApproval.id}/decide`)
        .set('Authorization', `Bearer ${nonModToken}`)
        .send({ decision: 'approved', comment: 'Doctor attempt' });

      expect(nonModDecideRes.status).toBe(403);
      expect(nonModDecideRes.body.code).toBe('FORBIDDEN');
    });

    it('13. Enforces 403 NOT_MOD_ON_DUTY on staffing write endpoints when caller is not on duty and FORBIDDEN for non-MOD role', async () => {
      // User with manager_on_duty role but not on duty -> NOT_MOD_ON_DUTY
      const absenceRes = await request(app)
        .post('/api/v1/hospital/mod/staffing/record-absence')
        .set('Authorization', `Bearer ${nonDutyModToken}`)
        .send({ dutyRosterId: nurseShift1.id, reason: 'Unauthorized absence call' });

      expect(absenceRes.status).toBe(403);
      expect(absenceRes.body.code).toBe('NOT_MOD_ON_DUTY');

      const moveRes = await request(app)
        .post('/api/v1/hospital/mod/staffing/temporary-move')
        .set('Authorization', `Bearer ${nonDutyModToken}`)
        .send({ dutyRosterId: nurseShift1.id, targetWardId: wardB.id, reason: 'Unauthorized move' });

      expect(moveRes.status).toBe(403);
      expect(moveRes.body.code).toBe('NOT_MOD_ON_DUTY');

      // User without MOD operations permission -> FORBIDDEN
      const nonModAbsenceRes = await request(app)
        .post('/api/v1/hospital/mod/staffing/record-absence')
        .set('Authorization', `Bearer ${nonModToken}`)
        .send({ dutyRosterId: nurseShift1.id, reason: 'Doctor absence attempt' });

      expect(nonModAbsenceRes.status).toBe(403);
      expect(nonModAbsenceRes.body.code).toBe('FORBIDDEN');
    });
  });
});
