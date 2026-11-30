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

function makeToken(user: { id: string; role: string; subRole?: string | null; hospitalId: string }) {
  return jwt.sign(
    {
      sub: user.id,
      hospitalId: user.hospitalId,
      role: user.role,
      subRole: user.subRole ?? undefined,
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: 3600 },
  );
}

describe('HR Portal - Phase 3 (Duty Roster, Rules Engine, Swaps & On-Call Rota)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminToken: string;
  let rosterManagerToken: string;
  let rosterManagerUser: any;

  let nurseAUser: any;
  let nurseAEmp: any;
  let nurseAToken: string;
  let nurseBUser: any;
  let nurseBEmp: any;

  let doctorAUser: any;
  let doctorAEmp: any;
  let doctorBUser: any;
  let doctorBEmp: any;

  let wardLocationId: string;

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
    const nurseRole = roles.find((r) => r.code === 'ROLE_NURSE' || r.baseRoleCode === 'nurse') || roles[0];
    const doctorRole = roles.find((r) => r.code === 'ROLE_DOCTOR' || r.baseRoleCode === 'doctor') || roles[0];

    // Create Roster Manager user
    rosterManagerUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Matron Kamala Devi',
        email: `roster.mgr.${Date.now()}@test.local`,
        mobile: randomMobile(),
        passwordHash: fixture.adminUser.passwordHash,
        role: 'nurse',
        subRole: 'roster_manager',
        roleId: nurseRole.id,
        status: 'active',
        mustChangePassword: false,
      },
    });
    rosterManagerToken = makeToken(rosterManagerUser);

    // Create Nurse A
    nurseAUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Nurse Sneha K',
        email: `nurse.a.${Date.now()}@test.local`,
        mobile: randomMobile(),
        passwordHash: fixture.adminUser.passwordHash,
        role: 'nurse',
        subRole: 'staff_nurse',
        roleId: nurseRole.id,
        status: 'active',
        mustChangePassword: false,
        profile: {
          clinical: { registration_no: 'SNC-001A', registration_expiry: '2028-12-31' },
        },
      },
    });
    nurseAToken = makeToken(nurseAUser);
    nurseAEmp = await prisma.employee.create({
      data: {
        hospitalId,
        employeeCode: 'EMP-NUR-001',
        userId: nurseAUser.id,
        fullName: nurseAUser.name,
        email: nurseAUser.email,
        mobile: nurseAUser.mobile,
        status: 'active',
        job: { role_code: 'nurse', eligible_areas: ['ward', 'icu'], skills: ['icu_trained'] },
        credentials: [
          {
            id: 'cred-nur-a',
            type: 'nursing_council',
            reg_no: 'SNC-001A',
            council: 'State Nursing Council',
            expiry_date: '2028-12-31',
            verified: true,
          },
        ],
      },
    });

    // Create Nurse B
    nurseBUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Nurse Maya P',
        email: `nurse.b.${Date.now()}@test.local`,
        mobile: randomMobile(),
        passwordHash: fixture.adminUser.passwordHash,
        role: 'nurse',
        subRole: 'staff_nurse',
        roleId: nurseRole.id,
        status: 'active',
        mustChangePassword: false,
        profile: {
          clinical: { registration_no: 'SNC-002B', registration_expiry: '2028-12-31' },
        },
      },
    });
    nurseBEmp = await prisma.employee.create({
      data: {
        hospitalId,
        employeeCode: 'EMP-NUR-002',
        userId: nurseBUser.id,
        fullName: nurseBUser.name,
        email: nurseBUser.email,
        mobile: nurseBUser.mobile,
        status: 'active',
        job: { role_code: 'nurse', eligible_areas: ['ward'] },
        credentials: [
          {
            id: 'cred-nur-b',
            type: 'nursing_council',
            reg_no: 'SNC-002B',
            council: 'State Nursing Council',
            expiry_date: '2028-12-31',
            verified: true,
          },
        ],
      },
    });

    // Create Doctor A (Surgery)
    doctorAUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Arjun Mehta',
        email: `doc.a.${Date.now()}@test.local`,
        mobile: '9820011223',
        passwordHash: fixture.adminUser.passwordHash,
        role: 'doctor',
        subRole: 'consultant',
        roleId: doctorRole.id,
        status: 'active',
        mustChangePassword: false,
        profile: {
          clinical: { registration_no: 'MCI-SURG-01', registration_expiry: '2029-12-31' },
        },
      },
    });
    doctorAEmp = await prisma.employee.create({
      data: {
        hospitalId,
        employeeCode: 'EMP-DOC-SURG1',
        userId: doctorAUser.id,
        fullName: doctorAUser.name,
        email: doctorAUser.email,
        mobile: doctorAUser.mobile,
        status: 'active',
        job: { role_code: 'doctor', designation: 'Senior Consultant Surgeon' },
        credentials: [
          {
            id: 'cred-doc-a',
            type: 'medical_council',
            reg_no: 'MCI-SURG-01',
            council: 'Medical Council of India',
            expiry_date: '2029-12-31',
            verified: true,
          },
        ],
      },
    });

    // Create Doctor B (Surgery Backup)
    doctorBUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Sanjay Gupta',
        email: `doc.b.${Date.now()}@test.local`,
        mobile: '9820022334',
        passwordHash: fixture.adminUser.passwordHash,
        role: 'doctor',
        subRole: 'consultant',
        roleId: doctorRole.id,
        status: 'active',
        mustChangePassword: false,
        profile: {
          clinical: { registration_no: 'MCI-SURG-02', registration_expiry: '2029-12-31' },
        },
      },
    });
    doctorBEmp = await prisma.employee.create({
      data: {
        hospitalId,
        employeeCode: 'EMP-DOC-SURG2',
        userId: doctorBUser.id,
        fullName: doctorBUser.name,
        email: doctorBUser.email,
        mobile: doctorBUser.mobile,
        status: 'active',
        job: { role_code: 'doctor', designation: 'Associate Consultant Surgeon' },
        credentials: [
          {
            id: 'cred-doc-b',
            type: 'medical_council',
            reg_no: 'MCI-SURG-02',
            council: 'Medical Council of India',
            expiry_date: '2029-12-31',
            verified: true,
          },
        ],
      },
    });

    // Create test ward location
    const ward = await prisma.location.create({
      data: {
        hospitalId,
        code: `WARD-GEN-${Date.now()}`,
        name: 'General Ward 3rd Floor',
        locationType: 'ward',
        status: 'active',
      },
    });
    wardLocationId = ward.id;
  });

  afterAll(async () => {
    await cleanupHospitalFixture(fixture.hospital.id);
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. ROSTER VALIDATION ENGINE (11 RULES CHECK)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('1. Roster Rules Validation Engine (POST /roster/check)', () => {
    it('1.1 should pass valid shift when all 11 invariants are satisfied', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/roster/check`)
        .set('Authorization', `Bearer ${rosterManagerToken}`)
        .send({
          employeeId: nurseAEmp.id,
          roleGroup: 'nurse',
          dutyDate: '2026-11-20',
          startsAt: '2026-11-20T08:00:00Z',
          endsAt: '2026-11-20T16:00:00Z',
          areaType: 'ward',
          areaIds: [wardLocationId],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.valid).toBe(true);
      expect(res.body.data.errors.length).toBe(0);
    });

    it('1.2 should detect overlapping shift conflict', async () => {
      // First create shift 08:00 - 16:00
      await prisma.dutyRoster.create({
        data: {
          hospitalId,
          employeeId: nurseAEmp.id,
          userId: nurseAUser.id,
          roleGroup: 'nurse',
          dutyDate: new Date('2026-11-20'),
          shiftName: 'Morning Shift',
          startsAt: new Date('2026-11-20T08:00:00Z'),
          endsAt: new Date('2026-11-20T16:00:00Z'),
          areaType: 'ward',
          areaIds: [wardLocationId],
          status: 'published',
          absent: false,
        },
      });

      // Try validating an overlapping shift 12:00 - 20:00
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/roster/check`)
        .set('Authorization', `Bearer ${rosterManagerToken}`)
        .send({
          employeeId: nurseAEmp.id,
          roleGroup: 'nurse',
          dutyDate: '2026-11-20',
          startsAt: '2026-11-20T12:00:00Z',
          endsAt: '2026-11-20T20:00:00Z',
          areaType: 'ward',
          areaIds: [wardLocationId],
        });

      expect(res.status).toBe(200);
      expect(res.body.data.valid).toBe(false);
      expect(res.body.data.errors.some((e: string) => e.includes('Overlaps with existing shift'))).toBe(true);
    });

    it('1.3 should detect minimum rest hours violation (< 11 hours rest)', async () => {
      // Existing shift on 2026-11-20 ends at 16:00:00Z.
      // Propose next shift starting at 22:00:00Z on same day (only 6 hrs rest, min is 11 hrs).
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/roster/check`)
        .set('Authorization', `Bearer ${rosterManagerToken}`)
        .send({
          employeeId: nurseAEmp.id,
          roleGroup: 'nurse',
          dutyDate: '2026-11-20',
          startsAt: '2026-11-20T22:00:00Z',
          endsAt: '2026-11-21T06:00:00Z',
          areaType: 'ward',
          areaIds: [wardLocationId],
        });

      expect(res.status).toBe(200);
      expect(res.body.data.valid).toBe(false);
      expect(res.body.data.errors.some((e: string) => e.includes('Rest hours violation'))).toBe(true);
    });

    it('1.4 should detect approved leave conflict', async () => {
      // Create an approved leave request for Nurse B on 2026-11-25
      await prisma.leaveRequest.create({
        data: {
          hospitalId,
          requestNo: `LEV-${Date.now().toString().slice(-8)}`,
          employeeId: nurseBEmp.id,
          leaveType: 'CL',
          fromDate: new Date('2026-11-25'),
          toDate: new Date('2026-11-25'),
          days: 1,
          reason: 'Personal emergency',
          status: 'approved',
        },
      });

      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/roster/check`)
        .set('Authorization', `Bearer ${rosterManagerToken}`)
        .send({
          employeeId: nurseBEmp.id,
          roleGroup: 'nurse',
          dutyDate: '2026-11-25',
          startsAt: '2026-11-25T08:00:00Z',
          endsAt: '2026-11-25T16:00:00Z',
          areaType: 'ward',
          areaIds: [wardLocationId],
        });

      expect(res.status).toBe(200);
      expect(res.body.data.valid).toBe(false);
      expect(res.body.data.errors.some((e: string) => e.includes('approved leave'))).toBe(true);
    });

    it('1.5 should detect expired clinical credential', async () => {
      // Create employee with expired medical council registration
      const expiredDoc = await prisma.employee.create({
        data: {
          hospitalId,
          employeeCode: `EMP-EXP-${Date.now().toString().slice(-4)}`,
          fullName: 'Dr. Expired License',
          status: 'active',
          job: { role_code: 'doctor' },
          credentials: [
            {
              id: 'cred-expired',
              type: 'medical_council',
              reg_no: 'EXP-1234',
              expiry_date: '2025-01-01', // Expired
              verified: true,
            },
          ],
        },
      });

      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/roster/check`)
        .set('Authorization', `Bearer ${rosterManagerToken}`)
        .send({
          employeeId: expiredDoc.id,
          roleGroup: 'doctor',
          dutyDate: '2026-11-20',
          startsAt: '2026-11-20T09:00:00Z',
          endsAt: '2026-11-20T17:00:00Z',
          areaType: 'ward',
          areaIds: [wardLocationId],
        });

      expect(res.status).toBe(200);
      expect(res.body.data.valid).toBe(false);
      expect(res.body.data.errors.some((e: string) => e.includes('registration is missing or expired'))).toBe(true);
    });

    it('1.6 should validate emergency area and issue duty doctor warning when none is scheduled', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/roster/check`)
        .set('Authorization', `Bearer ${rosterManagerToken}`)
        .send({
          employeeId: nurseAEmp.id,
          roleGroup: 'nurse',
          dutyDate: '2026-11-20',
          startsAt: '2026-11-20T08:00:00Z',
          endsAt: '2026-11-20T16:00:00Z',
          areaType: 'emergency',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.warnings.some((w: string) => w.includes('Emergency area requires at least one 24/7 duty medical officer'))).toBe(true);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. SHIFT CREATION, PUBLICATION & ABSENCE MANAGEMENT
  // ─────────────────────────────────────────────────────────────────────────────
  describe('2. Shift Creation, Publishing & Absence Workflow', () => {
    let createdShiftId: string;

    it('2.1 should create a draft shift', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/roster`)
        .set('Authorization', `Bearer ${rosterManagerToken}`)
        .send({
          employeeId: nurseBEmp.id,
          roleGroup: 'nurse',
          dutyDate: '2026-11-22',
          shiftName: 'Night Shift',
          startsAt: '2026-11-22T22:00:00Z',
          endsAt: '2026-11-23T06:00:00Z',
          areaType: 'ward',
          areaIds: [wardLocationId],
          status: 'draft',
          periodKey: '2026-11',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('draft');
      expect(res.body.data.absent).toBe(false);
      createdShiftId = res.body.data.id;
    });

    it('2.2 should reject creating conflicting shift without overrideReason', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/roster`)
        .set('Authorization', `Bearer ${rosterManagerToken}`)
        .send({
          employeeId: nurseBEmp.id,
          roleGroup: 'nurse',
          dutyDate: '2026-11-22',
          shiftName: 'Overlapping Shift',
          startsAt: '2026-11-22T23:00:00Z',
          endsAt: '2026-11-23T07:00:00Z',
          areaType: 'ward',
          areaIds: [wardLocationId],
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('ROSTER_RULE_VIOLATION');
    });

    it('2.3 should publish draft shifts and update published timestamp', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/roster/publish`)
        .set('Authorization', `Bearer ${rosterManagerToken}`)
        .send({
          shiftIds: [createdShiftId],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.publishedCount).toBe(1);

      const shift = await prisma.dutyRoster.findUnique({ where: { id: createdShiftId } });
      expect(shift?.status).toBe('published');
      expect(shift?.publishedAt).not.toBeNull();
    });

    it('2.4 should mark shift absent and dispatch coverage gap alert', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/roster/${createdShiftId}/absent`)
        .set('Authorization', `Bearer ${rosterManagerToken}`)
        .send({
          reason: 'Sudden high fever and unable to report',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.absent).toBe(true);
      expect(res.body.data.absentReason).toBe('Sudden high fever and unable to report');
    });

    it('2.5 should assign replacement employee to fill absent shift', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/roster/${createdShiftId}/replace`)
        .set('Authorization', `Bearer ${rosterManagerToken}`)
        .send({
          replacementEmployeeId: nurseAEmp.id,
          reason: 'Emergency replacement agreed by Nurse Sneha',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.employeeId).toBe(nurseAEmp.id);
      expect(res.body.data.status).toBe('published');

      // Verify original shift is linked to new replacement
      const original = await prisma.dutyRoster.findUnique({ where: { id: createdShiftId } });
      expect(original?.replacedById).toBe(res.body.data.id);
    });

    it('2.6 should replicate shifts from one period to another (POST /hr/roster/replicate)', async () => {
      // Replicate shift on 2026-11-22 to 2026-11-29 (+7 days)
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/roster/replicate`)
        .set('Authorization', `Bearer ${rosterManagerToken}`)
        .send({
          sourceFrom: '2026-11-22',
          sourceTo: '2026-11-23',
          targetFrom: '2026-11-29',
          status: 'draft',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.replicatedCount).toBeGreaterThanOrEqual(1);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. SUGGESTION ENGINE & GAP FILLING
  // ─────────────────────────────────────────────────────────────────────────────
  describe('3. Roster Suggestion Engine (POST /roster/suggest)', () => {
    it('3.1 should suggest eligible, unconflicted candidates ranked by least rostered hours', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/roster/suggest`)
        .set('Authorization', `Bearer ${rosterManagerToken}`)
        .send({
          roleGroup: 'nurse',
          startsAt: '2026-11-28T08:00:00Z',
          endsAt: '2026-11-28T16:00:00Z',
          areaType: 'ward',
          areaIds: [wardLocationId],
          limit: 5,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data[0].employeeId).toBeDefined();
      expect(res.body.data[0].eligibleScore).toBeGreaterThanOrEqual(0);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. SHIFT SWAP WORKFLOW & ATOMIC REASSIGNMENT (FLOW F4)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('4. Shift Swap Workflow & Atomic Reassignment', () => {
    let shift1Id: string;
    let shift2Id: string;
    let approvalId: string;

    beforeAll(async () => {
      // Shift 1 for Nurse A
      const s1 = await prisma.dutyRoster.create({
        data: {
          hospitalId,
          employeeId: nurseAEmp.id,
          userId: nurseAUser.id,
          roleGroup: 'nurse',
          dutyDate: new Date('2026-12-05'),
          shiftName: 'Morning Shift',
          startsAt: new Date('2026-12-05T08:00:00Z'),
          endsAt: new Date('2026-12-05T16:00:00Z'),
          areaType: 'ward',
          areaIds: [wardLocationId],
          status: 'published',
          absent: false,
        },
      });
      shift1Id = s1.id;

      // Shift 2 for Nurse B
      const s2 = await prisma.dutyRoster.create({
        data: {
          hospitalId,
          employeeId: nurseBEmp.id,
          userId: nurseBUser.id,
          roleGroup: 'nurse',
          dutyDate: new Date('2026-12-06'),
          shiftName: 'Evening Shift',
          startsAt: new Date('2026-12-06T14:00:00Z'),
          endsAt: new Date('2026-12-06T22:00:00Z'),
          areaType: 'ward',
          areaIds: [wardLocationId],
          status: 'published',
          absent: false,
        },
      });
      shift2Id = s2.id;
    });

    it('4.1 should validate and submit shift swap request (creates Approval)', async () => {
      // Requested by Admin or Nurse A
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/roster/swaps`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          myShiftId: shift1Id,
          targetShiftId: shift2Id,
          reason: 'Family function on the 5th',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.approvalId).toBeDefined();

      approvalId = res.body.data.approvalId;

      const approval = await prisma.approval.findUnique({ where: { id: approvalId } });
      expect(approval?.approvalType).toBe('roster_swap');
      expect(approval?.status).toBe('pending');
    });

    it('4.2 should approve swap and atomically exchange employee assignments', async () => {
      // Decided by Roster Manager (different user from requester, enforcing separation of duties)
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/roster/swaps/${approvalId}/decide`)
        .set('Authorization', `Bearer ${rosterManagerToken}`)
        .send({
          approved: true,
          notes: 'Approved by Matron Kamala Devi',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('approved');

      // CRITICAL VERIFICATION: Check atomic swap of employeeId
      const [updated1, updated2] = await Promise.all([
        prisma.dutyRoster.findUnique({ where: { id: shift1Id } }),
        prisma.dutyRoster.findUnique({ where: { id: shift2Id } }),
      ]);

      // Shift 1 now belongs to Nurse B
      expect(updated1?.employeeId).toBe(nurseBEmp.id);
      expect(updated1?.userId).toBe(nurseBUser.id);
      expect(updated1?.status).toBe('swapped');

      // Shift 2 now belongs to Nurse A
      expect(updated2?.employeeId).toBe(nurseAEmp.id);
      expect(updated2?.userId).toBe(nurseAUser.id);
      expect(updated2?.status).toBe('swapped');
    });

    it('4.3 should allow staff to request shift swap via self-service (POST /me/hr/roster/swaps)', async () => {
      const sa = await prisma.dutyRoster.create({
        data: {
          hospitalId,
          employeeId: nurseAEmp.id,
          userId: nurseAUser.id,
          roleGroup: 'nurse',
          dutyDate: new Date('2026-12-10'),
          shiftName: 'Morning Shift',
          startsAt: new Date('2026-12-10T08:00:00Z'),
          endsAt: new Date('2026-12-10T16:00:00Z'),
          areaType: 'ward',
          areaIds: [wardLocationId],
          status: 'published',
          absent: false,
        },
      });

      const sb = await prisma.dutyRoster.create({
        data: {
          hospitalId,
          employeeId: nurseBEmp.id,
          userId: nurseBUser.id,
          roleGroup: 'nurse',
          dutyDate: new Date('2026-12-11'),
          shiftName: 'Morning Shift',
          startsAt: new Date('2026-12-11T08:00:00Z'),
          endsAt: new Date('2026-12-11T16:00:00Z'),
          areaType: 'ward',
          areaIds: [wardLocationId],
          status: 'published',
          absent: false,
        },
      });

      const res = await request(app)
        .post(`${HOSPITAL_API}/me/hr/roster/swaps`)
        .set('Authorization', `Bearer ${nurseAToken}`)
        .send({
          myShiftId: sa.id,
          targetShiftId: sb.id,
          reason: 'Need 10th off for personal work',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.approvalId).toBeDefined();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. ON-CALL ROTA & EMERGENCY TRIAGE LOOKUP (FLOW F5)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('5. On-Call Rota & Real-Time Emergency Lookup', () => {
    it('5.1 should schedule primary and backup on-call consultants for Surgery', async () => {
      const now = new Date();
      const startsAt = new Date(now.getTime() - 3600 * 1000).toISOString();
      const endsAt = new Date(now.getTime() + 7 * 3600 * 1000).toISOString();
      const dutyDate = now.toISOString().split('T')[0];

      // Primary on-call: Dr. Arjun Mehta
      const resPrimary = await request(app)
        .post(`${HOSPITAL_API}/hr/oncall`)
        .set('Authorization', `Bearer ${rosterManagerToken}`)
        .send({
          employeeId: doctorAEmp.id,
          specialityCode: 'Surgery',
          dutyKind: 'on_call',
          dutyDate,
          startsAt,
          endsAt,
        });

      expect(resPrimary.status).toBe(201);
      expect(resPrimary.body.success).toBe(true);
      expect(resPrimary.body.data.dutyKind).toBe('on_call');

      // Backup on-call: Dr. Sanjay Gupta
      const resBackup = await request(app)
        .post(`${HOSPITAL_API}/hr/oncall`)
        .set('Authorization', `Bearer ${rosterManagerToken}`)
        .send({
          employeeId: doctorBEmp.id,
          specialityCode: 'Surgery',
          dutyKind: 'backup_on_call',
          dutyDate,
          startsAt,
          endsAt,
        });

      expect(resBackup.status).toBe(201);
      expect(resBackup.body.success).toBe(true);
      expect(resBackup.body.data.dutyKind).toBe('backup_on_call');
    });

    it('5.2 GET /oncall/now returns active primary and backup consultant with contact numbers', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/oncall/now?speciality=Surgery`)
        .set('Authorization', `Bearer ${rosterManagerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.available).toBe(true);

      // Primary consultant
      expect(res.body.data.primary).not.toBeNull();
      expect(res.body.data.primary.name).toBe('Dr. Arjun Mehta');
      expect(res.body.data.primary.mobile).toBe('9820011223');
      expect(res.body.data.primary.dutyKind).toBe('on_call');

      // Backup consultant
      expect(res.body.data.backup).not.toBeNull();
      expect(res.body.data.backup.name).toBe('Dr. Sanjay Gupta');
      expect(res.body.data.backup.mobile).toBe('9820022334');
      expect(res.body.data.backup.dutyKind).toBe('backup_on_call');
    });

    it('5.3 should list on-call rota shifts with pagination and speciality filter', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/oncall?speciality=Surgery&page=1&limit=10`)
        .set('Authorization', `Bearer ${rosterManagerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.items)).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(2);
      expect(res.body.data.pagination.total).toBeGreaterThanOrEqual(2);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 6. COVERAGE REPORT & LIVE ON-DUTY NOW
  // ─────────────────────────────────────────────────────────────────────────────
  describe('6. Roster Coverage Report & Live On-Duty View', () => {
    it('6.1 should return coverage breakdown across shifts and areas', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/roster/coverage?from=2026-11-01&to=2026-12-31`)
        .set('Authorization', `Bearer ${rosterManagerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.coverage)).toBe(true);
    });

    it('6.2 should return staff members currently on duty', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/roster/on-duty-now`)
        .set('Authorization', `Bearer ${rosterManagerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.asOf).toBeDefined();
      expect(Array.isArray(res.body.data.duties)).toBe(true);
    });
  });
});
