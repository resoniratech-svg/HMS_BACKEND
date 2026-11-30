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
import { getModOnDuty, getModOnDutyPublicInfo, invalidateModOnDutyCache } from '../../../src/modules/hospital/core/mod-on-duty.service';
import { getActiveHospitalModes, isAmbulanceDiverted } from '../../../src/modules/hospital/core/hospital-modes.service';
import { writeModLog, endActiveModLog } from '../../../src/modules/hospital/core/mod-log.service';

describe('Manager on Duty (MOD) Portal - Phase 1 (Foundation, Schema, Access, Core Services)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;
  let adminToken: string;
  let modUser: any;
  let modToken: string;
  let nonModUser: any;
  let nonModToken: string;
  let testPatientId: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd', 'hr', 'mod_operations'],
    });
    hospitalId = fixture.hospital.id;
    adminUserId = fixture.adminUser.id;
    const adminLogin = await loginHospital(fixture.adminUser.email);
    adminToken = adminLogin.token;

    const passwordHash = await hashPassword(PASSWORD);

    // Retrieve MOD role
    const modRole = await prisma.role.findFirst({
      where: {
        hospitalId,
        OR: [{ code: 'ROLE_MANAGER_ON_DUTY' }, { code: 'manager_on_duty' }],
      },
    });

    // Create a user with manager_on_duty role
    modUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `mod-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'MOD Officer Tester',
        role: 'manager_on_duty',
        subRole: 'shift_mod',
        roleId: modRole?.id ?? null,
        passwordHash,
        mustChangePassword: false,
        status: 'active',
      },
    });
    const modLogin = await loginHospital(modUser.email);
    modToken = modLogin.token;

    // Create an employee record for the MOD user
    await prisma.employee.create({
      data: {
        hospitalId,
        userId: modUser.id,
        employeeCode: `EMP-${uniq().slice(-6)}`,
        fullName: modUser.name,
        gender: 'female',
        joiningDate: new Date('2026-01-01'),
        mobile: modUser.mobile,
        status: 'active',
        job: { eligible_areas: ['mod', 'ward', 'icu'] },
      },
    });

    // Create a non-duty user with mod_operations permission
    nonModUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `nonmod-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Non Duty Staff',
        role: 'manager_on_duty',
        subRole: 'shift_mod',
        roleId: modRole?.id ?? null,
        passwordHash,
        mustChangePassword: false,
        status: 'active',
      },
    });
    const nonModLogin = await loginHospital(nonModUser.email);
    nonModToken = nonModLogin.token;

    // Create a test patient with restricted VIP flag
    const patient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-${uniq().slice(-6)}`,
        title: 'Mr',
        fullName: 'VIP Minister Patient',
        gender: 'male',
        dob: new Date('1970-01-01'),
        mobile: randomMobile(),
        status: 'active',
        flags: ['vip', 'restricted'],
      },
    });
    testPatientId = patient.id;
  });

  afterAll(async () => {
    invalidateModOnDutyCache(hospitalId);
    await prisma.$executeRawUnsafe('ALTER TABLE mod_log_entries DISABLE TRIGGER trg_mod_log_append_only').catch(() => {});
    await prisma.$executeRawUnsafe('DELETE FROM mod_log_entries WHERE hospital_id = $1::uuid', hospitalId).catch(() => {});
    await prisma.$executeRawUnsafe('ALTER TABLE mod_log_entries ENABLE TRIGGER trg_mod_log_append_only').catch(() => {});
    await prisma.alert.deleteMany({ where: { hospitalId } }).catch(() => {});
    await prisma.incident.deleteMany({ where: { hospitalId } }).catch(() => {});
    await prisma.modShift.deleteMany({ where: { hospitalId } }).catch(() => {});
    await prisma.dutyRoster.deleteMany({ where: { hospitalId } }).catch(() => {});
    await prisma.accessGrant.deleteMany({ where: { hospitalId } }).catch(() => {});
    await cleanupHospitalFixture(hospitalId, fixture.plan.id);
  });

  describe('1. Database Constraints & Schema Invariants (PART T3)', () => {
    it('1.1 Should enforce append-only trigger on mod_log_entries: forbid DELETE', async () => {
      const entry = await writeModLog({
        hospitalId,
        entryType: 'note',
        title: 'Immutable Note',
        createdBy: modUser.id,
      });

      await expect(
        prisma.modLogEntry.delete({
          where: { id: entry.id },
        }),
      ).rejects.toThrow();
    });

    it('1.2 Should forbid unauthorized UPDATE on done mod_log_entries', async () => {
      const entry = await writeModLog({
        hospitalId,
        entryType: 'note',
        title: 'Original Title',
        createdBy: modUser.id,
      });

      await expect(
        prisma.modLogEntry.update({
          where: { id: entry.id },
          data: { title: 'Modified Title' },
        }),
      ).rejects.toThrow();
    });

    it('1.3 Should allow UPDATE only on active code, diversion, or emergency_mode entries to conclude them', async () => {
      const activeDiversion = await writeModLog({
        hospitalId,
        entryType: 'diversion',
        title: 'Emergency Diverted',
        status: 'active',
        details: { reason: 'CT machine maintenance', scope: 'trauma' },
        createdBy: modUser.id,
      });

      const concluded = await endActiveModLog(hospitalId, activeDiversion.id, {
        outcome: 'CT machine repaired; diversion lifted',
        details: { duration_minutes: 45 },
      });

      expect(concluded.status).toBe('done');
      expect(concluded.outcome).toContain('CT machine repaired');
      expect(concluded.endedAt).toBeDefined();
    });

    it('1.4 Should enforce partial unique index: at most one active emergency_mode per branch', async () => {
      // Create first active emergency mode
      await writeModLog({
        hospitalId,
        entryType: 'emergency_mode',
        title: 'Mass Casualty Disaster Active',
        status: 'active',
        details: { mode: 'mass_casualty', holdElectives: true },
        createdBy: modUser.id,
      });

      // Attempting to create a second active emergency mode for the same hospital/branch must violate unique index
      await expect(
        writeModLog({
          hospitalId,
          entryType: 'emergency_mode',
          title: 'Duplicate Mass Casualty',
          status: 'active',
          details: { mode: 'mass_casualty' },
          createdBy: modUser.id,
        }),
      ).rejects.toThrow();

      // Conclude it so other tests can run cleanly
      const active = await prisma.modLogEntry.findFirst({
        where: { hospitalId, entryType: 'emergency_mode', status: 'active' },
      });
      if (active) {
        await endActiveModLog(hospitalId, active.id, { outcome: 'Disaster mode ended' });
      }
    });

    it('1.5 Should enforce CHECK constraint on alerts: closure at MOD level requires action_note', async () => {
      const alert = await prisma.alert.create({
        data: {
          hospitalId,
          alertType: 'critical_lab_value',
          message: 'Potassium 6.9 mmol/L',
          level: 3,
          modLevelAt: new Date(),
          status: 'escalated',
        },
      });

      // Attempting to close without action_note must violate check constraint
      await expect(
        prisma.alert.update({
          where: { id: alert.id },
          data: { status: 'closed', actionNote: null },
        }),
      ).rejects.toThrow();

      // Closing with action_note must succeed
      const closed = await prisma.alert.update({
        where: { id: alert.id },
        data: { status: 'closed', actionNote: 'Informed treating intensivist; calcium gluconate ordered' },
      });
      expect(closed.status).toBe('closed');
      expect(closed.actionNote).toContain('calcium gluconate');
    });
  });

  describe('2. Core Shared Services (PART T1, T5)', () => {
    it('2.1 getModOnDuty should resolve fallback users when no rostered or acting MOD is present', async () => {
      invalidateModOnDutyCache(hospitalId);
      const mod = await getModOnDuty(hospitalId);
      expect(mod.source).toBe('fallback');
      expect(mod.userId).toBe(adminUserId);
    });

    it('2.2 getModOnDuty should resolve rostered MOD when duty_roster row with area_type = mod exists', async () => {
      const now = new Date();
      const startsAt = new Date(now.getTime() - 2 * 60 * 60 * 1000);
      const endsAt = new Date(now.getTime() + 6 * 60 * 60 * 1000);

      await prisma.dutyRoster.create({
        data: {
          hospitalId,
          userId: modUser.id,
          roleGroup: 'mod',
          dutyDate: startsAt,
          shiftName: 'Night MOD Shift',
          startsAt,
          endsAt,
          areaType: 'mod',
          dutyKind: 'shift',
          status: 'published',
          absent: false,
        },
      });

      invalidateModOnDutyCache(hospitalId);
      const mod = await getModOnDuty(hospitalId);

      expect(mod.source).toBe('roster');
      expect(mod.userId).toBe(modUser.id);
      expect(mod.user?.name).toBe('MOD Officer Tester');
    });

    it('2.3 getActiveHospitalModes and isAmbulanceDiverted should report active states correctly', async () => {
      // 1. Initial state: clean
      let modes = await getActiveHospitalModes(hospitalId);
      expect(modes.activeDiversion).toBeNull();
      expect(modes.activeEmergencyMode).toBeNull();
      expect(modes.bulkRegistrationEnabled).toBe(false);

      // 2. Start diversion
      const divEntry = await writeModLog({
        hospitalId,
        entryType: 'diversion',
        title: 'Trauma Diversion Active',
        status: 'active',
        details: { reason: 'ICU Bed Crisis', scope: 'trauma' },
        createdBy: modUser.id,
      });

      modes = await getActiveHospitalModes(hospitalId);
      expect(modes.activeDiversion).toBeDefined();
      expect(modes.activeDiversion?.scope).toBe('trauma');

      const traumaCheck = await isAmbulanceDiverted(hospitalId, null, 'trauma');
      expect(traumaCheck.diverted).toBe(true);
      const strokeCheck = await isAmbulanceDiverted(hospitalId, null, 'stroke');
      expect(strokeCheck.diverted).toBe(false);

      // Clean up diversion
      await endActiveModLog(hospitalId, divEntry.id, { outcome: 'Diversion concluded' });
    });

    it('2.4 Shared core endpoints /hospital-modes and /mod-on-duty should be accessible', async () => {
      const modesRes = await request(app)
        .get('/api/v1/hospital/core/hospital-modes')
        .set('Authorization', `Bearer ${modToken}`);

      expect(modesRes.status).toBe(200);
      expect(modesRes.body.success).toBe(true);
      expect(modesRes.body.data.bulkRegistrationEnabled).toBeDefined();

      const modOnDutyRes = await request(app)
        .get('/api/v1/hospital/core/mod-on-duty')
        .set('Authorization', `Bearer ${modToken}`);

      expect(modOnDutyRes.status).toBe(200);
      expect(modOnDutyRes.body.success).toBe(true);
      expect(modOnDutyRes.body.data.onDuty).toBe(true);
      expect(modOnDutyRes.body.data.name).toBe('MOD Officer Tester');
    });
  });

  describe('3. Shift Lifecycle & Acting MOD Endpoints (PART T4)', () => {
    it('3.1 GET /shift/current should load active shift for rostered MOD', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/shift/current')
        .set('Authorization', `Bearer ${modToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.onDuty).toBe(true);
      expect(res.body.data.isCurrentUserMod).toBe(true);
      expect(res.body.data.shift).toBeDefined();
      expect(res.body.data.shift.shiftNo).toMatch(/^MOD-/);
    });

    it('3.2 POST /shift/start should acknowledge incoming handover and mark shift started', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/shift/start')
        .set('Authorization', `Bearer ${modToken}`)
        .send({ handoverAckComment: 'Reviewed previous shift events. All normal.' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.startedAt).toBeDefined();
      expect(res.body.data.status).toBe('open');

      // Verify log entry was created
      const log = await prisma.modLogEntry.findFirst({
        where: { hospitalId, entryType: 'handover' },
        orderBy: { createdAt: 'desc' },
      });
      expect(log).toBeDefined();
      expect(log?.title).toContain('started');
    });

    it('3.3 POST /shifts/acting should allow Admin/Superintendent to appoint acting MOD', async () => {
      const now = new Date();
      const startsAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
      const endsAt = new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString();

      const res = await request(app)
        .post('/api/v1/hospital/mod/shifts/acting')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          modUserId: nonModUser.id,
          reason: 'Scheduled MOD delayed due to traffic emergency',
          startsAt,
          endsAt,
          shiftName: 'Emergency Acting MOD',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.acting).toBeDefined();
      expect(res.body.data.acting.reason).toContain('traffic emergency');
      expect(res.body.data.modUserId).toBe(nonModUser.id);
    });

    it('3.4 GET /shifts should list past and current shifts with pagination', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/shifts?page=1&limit=10')
        .set('Authorization', `Bearer ${modToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.pagination).toBeDefined();
    });

    it('3.5 Non-duty staff should be rejected with 403 NOT_MOD_ON_DUTY on write endpoints', async () => {
      // nonModUser currently has no active shift covering *now* (acting starts in future)
      // Attempting to invoke a write endpoint like /shift/start must be blocked
      const res = await request(app)
        .post('/api/v1/hospital/mod/shift/start')
        .set('Authorization', `Bearer ${nonModToken}`)
        .send({});

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('NOT_MOD_ON_DUTY');
    });
  });

  describe('4. Operational Data Shield & Restricted Patient Access (Rule 8, PART T2)', () => {
    it('4.1 POST /patients/:id/open should require reason >= 5 chars', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/patients/${testPatientId}/open`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({ reason: 'abc' });

      expect(res.status).toBe(400);
    });

    it('4.2 POST /patients/:id/open should grant break-glass access, create access_grant, and log entry', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/patients/${testPatientId}/open`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({ reason: 'VIP Security and protocol arrangements review for shift' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.grantId).toBeDefined();
      expect(res.body.data.validTo).toBeDefined();

      // Verify access_grants record was created
      const grant = await prisma.accessGrant.findFirst({
        where: {
          hospitalId,
          patientId: testPatientId,
          toUserId: modUser.id,
          grantType: 'break_glass',
        },
      });
      expect(grant).toBeDefined();
      expect(grant?.reason).toContain('VIP Security');

      // Verify logged in mod_log_entries
      const log = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          patientId: testPatientId,
          entryType: 'special_patient',
        },
      });
      expect(log).toBeDefined();
      expect(log?.title).toContain('Break-glass');
    });

    it('4.3 Should allow MOD access in suspended hospital for patient-safety operations (PART T2)', async () => {
      // Temporarily mark hospital as suspended
      await prisma.hospital.update({
        where: { id: hospitalId },
        data: { status: 'suspended' },
      });

      try {
        // MOD portal access must remain functional for patient-safety operations
        const modRes = await request(app)
          .get('/api/v1/hospital/mod/shift/current')
          .set('Authorization', `Bearer ${modToken}`);

        expect(modRes.status).toBe(200);
        expect(modRes.body.success).toBe(true);

        // General non-exempt admin route should be blocked with 403 HOSPITAL_SUSPENDED
        const adminRes = await request(app)
          .get('/api/v1/hospital/locations')
          .set('Authorization', `Bearer ${adminToken}`);

        expect(adminRes.status).toBe(403);
        expect(adminRes.body.code).toBe('HOSPITAL_SUSPENDED');
      } finally {
        // Restore hospital status to active
        await prisma.hospital.update({
          where: { id: hospitalId },
          data: { status: 'active' },
        });
      }
    });

    it('4.4 Should block users with mustChangePassword = true on MOD routes (PART T2)', async () => {
      // Temporarily set mustChangePassword to true for nonModUser
      await prisma.user.update({
        where: { id: nonModUser.id },
        data: { mustChangePassword: true },
      });

      try {
        const res = await request(app)
          .get('/api/v1/hospital/mod/shift/current')
          .set('Authorization', `Bearer ${nonModToken}`);

        expect(res.status).toBe(403);
        expect(res.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
      } finally {
        await prisma.user.update({
          where: { id: nonModUser.id },
          data: { mustChangePassword: false },
        });
      }
    });
  });
});
