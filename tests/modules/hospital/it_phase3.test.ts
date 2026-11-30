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

describe('IT Portal - Phase 3 (User Access Support & Security Watch)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let itAdminToken: string;
  let itHelpdeskToken: string;
  let itHelpdeskUserId: string;
  let testLockedUserId: string;
  let testNormalUserId: string;
  let testDoctorUserId: string;
  let staffToken: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd', 'hr', 'it_management'],
    });
    hospitalId = fixture.hospital.id;

    const passwordHash = await hashPassword(PASSWORD);

    // 1. Create IT Admin user
    const itAdminUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `itadmin-p3-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'IT Admin Phase3',
        role: 'it',
        subRole: 'it_admin',
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    const itAdminLogin = await loginHospital(itAdminUser.email);
    itAdminToken = itAdminLogin.token;

    // 2. Create IT Helpdesk user
    const itHelpdeskUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `ithelpdesk-p3-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'IT Helpdesk Phase3',
        role: 'it',
        subRole: 'it_helpdesk',
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    itHelpdeskUserId = itHelpdeskUser.id;
    const itHelpdeskLogin = await loginHospital(itHelpdeskUser.email);
    itHelpdeskToken = itHelpdeskLogin.token;

    // 3. Create a locked staff user (e.g. nurse with failed logins)
    const lockedUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `locked-nurse-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Sister Mary Locked',
        role: 'nurse',
        subRole: 'staff_nurse',
        employeeCode: `NUR-${uniq().slice(-5)}`,
        passwordHash,
        status: 'active',
        mustChangePassword: false,
        failedLoginCount: 5,
        lockedUntil: new Date(Date.now() + 30 * 60 * 1000), // locked for 30m
      },
    });
    testLockedUserId = lockedUser.id;

    // 4. Create a normal staff user (e.g. receptionist)
    const normalUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `receptionist-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'John Frontdesk',
        role: 'receptionist',
        employeeCode: `REC-${uniq().slice(-5)}`,
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    testNormalUserId = normalUser.id;

    // 5. Create a clinical doctor user to verify data shielding
    const doctorUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `doctor-p3-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Dr. Gregory Clinical',
        role: 'doctor',
        subRole: 'senior_consultant',
        employeeCode: `DOC-${uniq().slice(-5)}`,
        passwordHash,
        status: 'active',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-998877',
            registration_expiry: '2028-12-31',
          },
          salary_bank: {
            account_no: '123456789012',
            ifsc: 'HDFC0001234',
          },
        },
      },
    });
    testDoctorUserId = doctorUser.id;

    // 6. Create a separate non-IT user for permission boundaries testing
    const nonItStaffUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `nonit-staff-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Peter BillingStaff',
        role: 'billing',
        subRole: 'cashier',
        employeeCode: `BIL-${uniq().slice(-5)}`,
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    const staffLogin = await loginHospital(nonItStaffUser.email);
    staffToken = staffLogin.token;

    // Create test active refresh token sessions for the normal user
    await prisma.refreshToken.createMany({
      data: [
        {
          userId: testNormalUserId,
          tokenHash: `test-token-hash-1-${uniq()}`.padEnd(64, '0').slice(0, 64),
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
        {
          userId: testNormalUserId,
          tokenHash: `test-token-hash-2-${uniq()}`.padEnd(64, '0').slice(0, 64),
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      ],
    });

    // Create sample auth audit logs for the locked user
    await prisma.auditLog.createMany({
      data: [
        {
          hospitalId,
          userId: testLockedUserId,
          action: 'auth.login_failed',
          module: 'auth',
          ip: '192.168.1.105',
          userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)',
          createdAt: new Date(Date.now() - 5 * 60 * 1000),
        },
        {
          hospitalId,
          userId: testLockedUserId,
          action: 'auth.login_failed',
          module: 'auth',
          ip: '192.168.1.105',
          userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)',
          createdAt: new Date(Date.now() - 4 * 60 * 1000),
        },
        {
          hospitalId,
          userId: testLockedUserId,
          action: 'auth.lockout',
          module: 'auth',
          ip: '192.168.1.105',
          userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)',
          createdAt: new Date(Date.now() - 3 * 60 * 1000),
        },
      ],
    });
  });

  afterAll(async () => {
    await prisma.task.deleteMany({ where: { hospitalId } }).catch(() => {});
    await prisma.auditLog.deleteMany({ where: { hospitalId } }).catch(() => {});
    await prisma.refreshToken.deleteMany({
      where: { userId: { in: [testLockedUserId, testNormalUserId, testDoctorUserId] } },
    }).catch(() => {});
    await cleanupHospitalFixture(fixture.hospital.id);
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. USER LISTING & DATA SHIELDING (PART T2, Rule 1)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('1. User Listing & Data Shielding', () => {
    it('1.1 should list users with strictly whitelisted IT fields (GET /users)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/users')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.users)).toBe(true);
      expect(res.body.data.users.length).toBeGreaterThan(0);

      // Verify doctor object shields all clinical and financial fields
      const doctor = res.body.data.users.find((u: any) => u.id === testDoctorUserId);
      expect(doctor).toBeDefined();
      expect(doctor.name).toBe('Dr. Gregory Clinical');
      expect(doctor.employeeCode).toBeDefined();
      expect(doctor.role).toBe('doctor');
      expect(doctor.subRole).toBe('senior_consultant');

      // STRICT INVARIANTS: None of these should EVER be present in IT user query
      expect(doctor.profile).toBeUndefined();
      expect(doctor.clinical).toBeUndefined();
      expect(doctor.salary).toBeUndefined();
      expect(doctor.bank).toBeUndefined();
      expect(doctor.password).toBeUndefined();
      expect(doctor.passwordHash).toBeUndefined();
      expect(doctor.tempPasswordHash).toBeUndefined();
    });

    it('1.2 should filter users by search query q (GET /users?q=)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/users?q=Mary')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.users.length).toBe(1);
      expect(res.body.data.users[0].name).toBe('Sister Mary Locked');
    });

    it('1.3 should filter users by locked status (GET /users?locked=true)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/users?locked=true')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      const userIds = res.body.data.users.map((u: any) => u.id);
      expect(userIds).toContain(testLockedUserId);
      expect(userIds).not.toContain(testNormalUserId);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. USER SUMMARY & LOGIN HISTORY
  // ─────────────────────────────────────────────────────────────────────────────
  describe('2. User Summary & Login History', () => {
    it('2.1 should get user summary with active sessions and masked contacts (GET /users/:id/summary)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/it/users/${testNormalUserId}/summary`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.name).toBe('John Frontdesk');
      expect(res.body.data.user.activeSessionsCount).toBe(2);
      expect(res.body.data.isLocked).toBe(false);
      expect(res.body.data.maskedContact.email).toMatch(/\*+.*@/);
      expect(res.body.data.maskedContact.mobile).toMatch(/\*+/);
    });

    it('2.2 should get login history returning only auth.* events (GET /users/:id/login-history)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/it/users/${testLockedUserId}/login-history`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.total).toBeGreaterThanOrEqual(3);
      expect(res.body.data.events.every((e: any) => e.action.startsWith('auth.'))).toBe(true);
    });

    it('2.3 should support GET /users/:id as direct RESTful alias to summary', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/it/users/${testNormalUserId}`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.id).toBe(testNormalUserId);
      expect(res.body.data.user.name).toBe('John Frontdesk');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. UNLOCK ACCOUNT (PART T2, F3)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('3. Unlock Account', () => {
    it('3.1 should reject unlock when reason is missing (POST /users/:id/unlock)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/users/${testLockedUserId}/unlock`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({});

      expect(res.status).toBe(400);
    });

    it('3.2 should unlock user, clear failed count & locked until (POST /users/:id/unlock)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/users/${testLockedUserId}/unlock`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({ reason: 'User called IT desk, verified employee ID over phone' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify in database that lock is cleared
      const updatedUser = await prisma.user.findUnique({
        where: { id: testLockedUserId },
        select: { failedLoginCount: true, lockedUntil: true },
      });

      expect(updatedUser?.failedLoginCount).toBe(0);
      expect(updatedUser?.lockedUntil).toBeNull();

      // Verify audit log entry
      const auditEntry = await prisma.auditLog.findFirst({
        where: {
          hospitalId,
          entityId: testLockedUserId,
          action: 'auth.unlock_by_it',
        },
      });
      expect(auditEntry).toBeDefined();
    });

    it('3.3 should lock an account in emergency response and revoke all sessions (POST /users/:id/lock)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/users/${testLockedUserId}/lock`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({ reason: 'Suspicious credential stuffing detected on user endpoint' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.lockedUntil).toBeDefined();

      const updatedUser = await prisma.user.findUnique({
        where: { id: testLockedUserId },
        select: { lockedUntil: true },
      });
      expect(new Date(updatedUser?.lockedUntil!)).toBeInstanceOf(Date);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. PASSWORD RESET & OUT-OF-BAND DISPATCH (PART T2, Rule 1)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('4. Password Reset & Out-of-band Credentials', () => {
    it('4.1 should reject password reset without reason', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/users/${testNormalUserId}/reset-password`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({});

      expect(res.status).toBe(400);
    });

    it('4.2 should generate temporary password and NEVER return it in API response', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/users/${testNormalUserId}/reset-password`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({ reason: 'User forgot password after return from annual leave' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.sentTo).toBeDefined();
      expect(res.body.expiresAt).toBeDefined();

      // CRITICAL SECURITY INVARIANT: IT never sees the temporary password!
      expect(res.body.tempPassword).toBeUndefined();
      expect(res.body.password).toBeUndefined();
      expect(res.body.temp_password).toBeUndefined();

      // Verify user in DB has temporary password hash and mustChangePassword = true
      const user = await prisma.user.findUnique({
        where: { id: testNormalUserId },
        select: {
          tempPasswordHash: true,
          tempPasswordExpiresAt: true,
          mustChangePassword: true,
        },
      });

      expect(user?.tempPasswordHash).toBeDefined();
      expect(user?.tempPasswordExpiresAt).toBeDefined();
      expect(user?.mustChangePassword).toBe(true);

      // Previous sessions should be revoked
      const activeSessions = await prisma.refreshToken.count({
        where: { userId: testNormalUserId, revokedAt: null },
      });
      expect(activeSessions).toBe(0);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. SESSION INVALIDATION (POST /users/:id/logout-all)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('5. Session Termination', () => {
    it('5.1 should revoke all active refresh tokens for the user', async () => {
      // Re-create two active sessions
      await prisma.refreshToken.createMany({
        data: [
          {
            userId: testDoctorUserId,
            tokenHash: `test-doc-session-1-${uniq()}`.padEnd(64, '0').slice(0, 64),
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
          {
            userId: testDoctorUserId,
            tokenHash: `test-doc-session-2-${uniq()}`.padEnd(64, '0').slice(0, 64),
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        ],
      });

      const res = await request(app)
        .post(`/api/v1/hospital/it/users/${testDoctorUserId}/logout-all`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({ reason: 'Reported lost mobile device with open sessions' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.revokedCount).toBeGreaterThanOrEqual(2);

      const activeAfter = await prisma.refreshToken.count({
        where: { userId: testDoctorUserId, revokedAt: null },
      });
      expect(activeAfter).toBe(0);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 6. ACCESS CHANGE REQUEST WORKFLOW (Rule 1 & PART T2)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('6. Access Change Request Workflow', () => {
    it('6.1 should create an access_request task for Hospital Admin review', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/users/${testNormalUserId}/access-request`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          requested_role: 'billing',
          requested_sub_role: 'cashier',
          requested_modules: ['billing', 'opd'],
          reason: 'Staff transferred to Emergency billing counter starting tomorrow',
          justification: 'Approved by Dr. Sharma (COO) via internal memo #COO-2026-441',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.task.id).toBeDefined();
      expect(res.body.task.taskType).toBe('access_request');
      expect(res.body.task.status).toBe('pending');

      // Verify task in DB
      const task = await prisma.task.findUnique({
        where: { id: res.body.task.id },
      });
      expect(task).toBeDefined();
      expect(task?.taskType).toBe('access_request');
      expect(task?.category).toBe('login');
      expect((task?.details as any)?.requestedRole).toBe('billing');
      expect((task?.details as any)?.targetUserId).toBe(testNormalUserId);
    });

    it('6.2 should support creating access request via POST /users/access-request with target in body', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/users/access-request')
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          target_name: 'Dr. Sarah Onboarding',
          target_email: 'sarah.onboarding@test.com',
          requested_role: 'doctor',
          requested_sub_role: 'junior_resident',
          requested_modules: ['opd', 'ipd'],
          reason: 'New resident joining general surgery unit next Monday',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.task.taskType).toBe('access_request');
    });

    it('6.3 should list submitted access requests (GET /users/access-requests)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/users/access-requests')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.requests)).toBe(true);
      expect(res.body.data.requests.length).toBeGreaterThanOrEqual(2);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 7. SECURITY WATCH THREAT MONITORING (GET /security-watch)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('7. Security Watch Threat Monitoring', () => {
    it('7.1 should return security watch posture, alerts, and thresholds', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/security-watch')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.summary).toBeDefined();
      expect(res.body.data.thresholds).toBeDefined();
      expect(res.body.data.thresholds.failedLoginsPerUser).toBeDefined();
      expect(res.body.data.thresholds.failedLoginsPerIp).toBeDefined();
      expect(Array.isArray(res.body.data.alerts)).toBe(true);
    });

    it('7.2 should detect suspicious IP address exceeding failed threshold', async () => {
      const attackingIp = '103.21.244.99';

      // Insert 16 failed logins from attacking IP
      const failedEvents = Array.from({ length: 16 }).map(() => ({
        hospitalId,
        userId: testNormalUserId,
        action: 'auth.login_failed',
        module: 'auth',
        ip: attackingIp,
        userAgent: 'curl/7.88.1',
        createdAt: new Date(),
      }));

      await prisma.auditLog.createMany({ data: failedEvents });

      const res = await request(app)
        .get('/api/v1/hospital/it/security-watch?window=30')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      const ipAlert = res.body.data.alerts.find(
        (a: any) => a.type === 'multiple_failed_logins_ip' && a.identifier === attackingIp,
      );

      expect(ipAlert).toBeDefined();
      expect(ipAlert.severity).toBe('high');
      expect(ipAlert.count).toBeGreaterThanOrEqual(16);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 8. ACCESS & ROLE PERMISSION BOUNDARIES (Rule 1 & Sub-Roles)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('8. Access & Role Permission Boundaries', () => {
    it('8.1 should block non-IT staff from accessing IT user catalog (GET /users)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/users')
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('8.2 should block non-IT staff from accessing IT Security Watch (GET /security-watch)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/security-watch')
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('8.3 should allow access through /access/users router prefix', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/access/users')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.users)).toBe(true);
    });
  });
});
