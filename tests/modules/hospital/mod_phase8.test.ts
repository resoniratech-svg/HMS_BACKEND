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
import { completeTask } from '../../../src/modules/hospital/housekeeping/housekeeping.service';
import {
  runModMorningSummaryJob,
  runModHandoverTimeoutChecker,
  runModDiversionExpiryChecker,
  runModRoundReminderChecker,
} from '../../../src/jobs/hospital/modScheduledJobs';

describe('Manager on Duty (MOD) Portal - Phase 8 (Invariants, Security Boundaries & End-to-End Operational Flows)', () => {
  let fixture: any;
  let hospitalId: string;

  let modUser: any;
  let modToken: string;
  let activeShiftId: string;

  let incomingModUser: any;
  let incomingModToken: string;

  let nonDutyModUser: any;
  let nonDutyModToken: string;

  let doctorUser: any;
  let doctorToken: string;

  let department: any;
  let wardA: any;
  let wardB: any;
  let bedNormal: any;
  let bedRepair: any;
  let bedInfection: any;

  let restrictedPatient: any;
  let restrictedEncounter: any;

  let standardPatient: any;
  let standardEncounter: any;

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

    // 1. Create Active Rostered MOD Officer
    modUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `mod8-active-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'MOD Officer Phase 8',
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
        employeeCode: `EMP-MOD8-ACT-${uniq().slice(-5)}`,
        fullName: modUser.name,
        gender: 'male',
        joiningDate: new Date('2026-01-01'),
        mobile: modUser.mobile,
        status: 'active',
        job: { eligible_areas: ['mod', 'ward', 'icu'] },
      },
    });

    const modLogin = await loginHospital(modUser.email);
    modToken = modLogin.token;

    // 2. Create Incoming MOD Officer (for Handover tests)
    incomingModUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `mod8-in-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Incoming MOD Officer Phase 8',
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
        userId: incomingModUser.id,
        employeeCode: `EMP-MOD8-IN-${uniq().slice(-5)}`,
        fullName: incomingModUser.name,
        gender: 'female',
        joiningDate: new Date('2026-01-01'),
        mobile: incomingModUser.mobile,
        status: 'active',
        job: { eligible_areas: ['mod', 'ward', 'icu'] },
      },
    });

    const inLogin = await loginHospital(incomingModUser.email);
    incomingModToken = inLogin.token;

    // 3. Create Non-Duty MOD Officer (has MOD role, but no active shift roster)
    nonDutyModUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `mod8-nonduty-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Non Duty MOD Officer Phase 8',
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

    // 4. Create Standard Doctor (lacks mod_operations permissions)
    doctorUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `doctor8-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Regular Doctor Phase 8',
        role: 'doctor',
        status: 'active',
        mustChangePassword: false,
        passwordHash,
      },
    });
    const doctorLogin = await loginHospital(doctorUser.email);
    doctorToken = doctorLogin.token;

    // 5. Structure: Department, Wards & Beds
    department = await prisma.department.create({
      data: {
        hospitalId,
        code: `DEP8-${uniq().slice(-4)}`,
        name: 'Emergency & Acute Care Dept',
        deptType: 'clinical',
        status: 'active',
      },
    });

    wardA = await prisma.location.create({
      data: {
        hospitalId,
        name: 'Ward 8A Acute Care',
        code: `W8A-${uniq().slice(-4)}`,
        locationType: 'ward',
        status: 'active',
      },
    });

    wardB = await prisma.location.create({
      data: {
        hospitalId,
        name: 'Ward 8B Step Down',
        code: `W8B-${uniq().slice(-4)}`,
        locationType: 'ward',
        status: 'active',
      },
    });

    bedNormal = await prisma.location.create({
      data: {
        hospitalId,
        name: 'Bed 8A-01',
        code: `B8A-01-${uniq().slice(-3)}`,
        locationType: 'bed',
        parentId: wardA.id,
        bedStatus: 'occupied',
        status: 'active',
      },
    });

    bedRepair = await prisma.location.create({
      data: {
        hospitalId,
        name: 'Bed 8A-REPAIR',
        code: `B8A-REP-${uniq().slice(-3)}`,
        locationType: 'bed',
        parentId: wardA.id,
        bedStatus: 'blocked',
        blockReason: 'repair',
        status: 'active',
      },
    });

    bedInfection = await prisma.location.create({
      data: {
        hospitalId,
        name: 'Bed 8A-INFECT',
        code: `B8A-INF-${uniq().slice(-3)}`,
        locationType: 'bed',
        parentId: wardA.id,
        bedStatus: 'blocked',
        blockReason: 'infection_control',
        status: 'active',
      },
    });

    // 6. Patients & Encounters
    restrictedPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-VIP-8-${uniq().slice(-4)}`,
        fullName: 'Governor VIP Restricted',
        gender: 'female',
        dob: new Date('1965-03-25'),
        mobile: randomMobile(),
        title: 'Dr',
        flags: ['restricted', 'vip'],
        status: 'active',
      },
    });

    restrictedEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: restrictedPatient.id,
        encounterNo: `ENC-VIP-8-${uniq().slice(-4)}`,
        encounterType: 'ipd',
        departmentId: department.id,
        currentBedId: bedNormal.id,
        status: 'admitted',
        admittedAt: new Date(),
      },
    });

    standardPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-STD-8-${uniq().slice(-4)}`,
        fullName: 'Standard Citizen Patient',
        gender: 'male',
        dob: new Date('1988-11-12'),
        mobile: randomMobile(),
        title: 'Mr',
        status: 'active',
      },
    });

    standardEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: standardPatient.id,
        encounterNo: `ENC-STD-8-${uniq().slice(-4)}`,
        encounterType: 'ipd',
        departmentId: department.id,
        status: 'admitted',
        admittedAt: new Date(),
      },
    });

    // 7. Setup Active MOD Roster & Shift
    const now = new Date();
    const dutyDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const startsAt = new Date(now.getTime() - 2 * 3600 * 1000);
    const endsAt = new Date(now.getTime() + 6 * 3600 * 1000);

    await prisma.dutyRoster.create({
      data: {
        hospitalId,
        userId: modUser.id,
        roleGroup: 'mod',
        shiftName: 'Night Shift Phase 8',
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

    const shiftRes = await request(app)
      .post('/api/v1/hospital/mod/shift/start')
      .set('Authorization', `Bearer ${modToken}`)
      .send({ handoverNotes: 'Phase 8 master test shift started' })
      .expect(200);

    activeShiftId = shiftRes.body.data.id;
    invalidateDashboardCache(hospitalId);
  });

  afterAll(async () => {
    try {
      await prisma.$executeRawUnsafe(`ALTER TABLE mod_log_entries DISABLE TRIGGER trg_mod_log_append_only;`).catch(() => {});
      await prisma.notification.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.accessGrant.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.modShift.updateMany({
        where: { hospitalId },
        data: { incomingHandoverId: null, outgoingHandoverId: null },
      }).catch(() => {});
      await prisma.handover.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.modLogEntry.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.alert.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.approval.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.incident.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.task.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.encounter.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.patient.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.modShift.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.dutyRoster.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.employee.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.location.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.department.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.user.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.$executeRawUnsafe(`ALTER TABLE mod_log_entries ENABLE TRIGGER trg_mod_log_append_only;`).catch(() => {});
    } catch {}
    await cleanupHospitalFixture(hospitalId);
  });

  // ==========================================
  // INVARIANT 1: ROSTERED MOD AUTHORITY & RBAC
  // ==========================================
  describe('Rule 1: Rostered MOD Authority & Role Boundary', () => {
    it('1.1 Allows write operations when caller is actively rostered and on duty', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/rounds/start')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          title: 'Night Clinical Inspection Round',
          roundType: 'clinical',
          areasPlanned: ['Ward 8A Acute Care'],
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('active');
    });

    it('1.2 Blocks mutation with 403 NOT_MOD_ON_DUTY when user has MOD role but is off-duty', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/rounds/start')
        .set('Authorization', `Bearer ${nonDutyModToken}`)
        .send({
          title: 'Off-duty round attempt',
          roundType: 'clinical',
        });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('NOT_MOD_ON_DUTY');
    });

    it('1.3 Blocks user without mod_operations permissions with 403 FORBIDDEN', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/rounds/start')
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({
          title: 'Doctor round attempt',
          roundType: 'clinical',
        });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('1.4 Allows appointed Acting MOD to execute write operations', async () => {
      // Appoint acting MOD
      const now = new Date();
      const startsAt = now.toISOString();
      const endsAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
      const appointRes = await request(app)
        .post('/api/v1/hospital/mod/shifts/acting')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          modUserId: nonDutyModUser.id,
          reason: 'Primary MOD responding to code pink drill in neonatal block',
          startsAt,
          endsAt,
        });
      expect(appointRes.status).toBe(201);
      expect(appointRes.body.data.acting).toBeDefined();

      invalidateModOnDutyCache(hospitalId);

      // Now nonDutyModUser is acting MOD on duty!
      const actingRoundRes = await request(app)
        .post('/api/v1/hospital/mod/rounds/start')
        .set('Authorization', `Bearer ${nonDutyModToken}`)
        .send({
          title: 'Acting MOD Supervised Round',
          roundType: 'operational',
          areasPlanned: ['Ward 8B Step Down'],
        });
      expect(actingRoundRes.status).toBe(200);
      expect(actingRoundRes.body.data.status).toBe('active');
    });
  });

  // ==========================================
  // INVARIANT 2: ACTION NOTE ON ALERT CLOSURE
  // ==========================================
  describe('Rule 2: Action Note Mandatory for Alert Closure', () => {
    let testAlertId: string;

    beforeAll(async () => {
      const alert = await prisma.alert.create({
        data: {
          hospitalId,
          patientId: standardPatient.id,
          encounterId: standardEncounter.id,
          alertType: 'critical_lab_value',
          level: 3,
          message: 'Serum Sodium 112 mmol/L (Severe hyponatremia)',
          toRoleCode: 'manager_on_duty',
          status: 'open',
          modLevelAt: new Date(),
        },
      });
      testAlertId = alert.id;
    });

    it('2.1 Rejects closing escalation without actionNote with 400', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/escalations/${testAlertId}/close`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({ actionNote: '' });

      expect(res.status).toBe(400);
    });

    it('2.2 Enforces database CHECK constraint alerts_mod_closure_check against empty closure', async () => {
      await expect(
        prisma.alert.update({
          where: { id: testAlertId },
          data: {
            status: 'closed',
            actionNote: null,
          },
        }),
      ).rejects.toThrow();
    });

    it('2.3 Successfully closes escalation when mandatory actionNote is provided and writes mod_log_entries', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/escalations/${testAlertId}/close`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({ actionNote: 'Contacted duty nephrologist Dr. Rao; 3% hypertonic saline infusion initiated' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('closed');

      const log = await prisma.modLogEntry.findFirst({
        where: { hospitalId, linkedId: testAlertId, entryType: 'escalation' },
      });
      expect(log).toBeTruthy();
      expect(log?.outcome).toBe('closed');
    });
  });

  // ==========================================
  // INVARIANT 3 & 12: ZERO MUTATION & IMMUTABILITY
  // ==========================================
  describe('Rule 3 & 12: Append-Only Audit Immutability & Zero Deletions', () => {
    it('3.1 Blocks DELETE on mod_log_entries via PostgreSQL trigger trg_mod_log_append_only', async () => {
      const entry = await prisma.modLogEntry.create({
        data: {
          hospitalId,
          entryType: 'note',
          status: 'done',
          title: 'Immutability Test Entry',
          description: 'Testing PostgreSQL trigger blocking deletion',
          createdBy: modUser.id,
        },
      });

      await expect(
        prisma.modLogEntry.delete({
          where: { id: entry.id },
        }),
      ).rejects.toThrow();
    });

    it('3.2 Blocks UPDATE on completed entries via PostgreSQL trigger', async () => {
      const entry = await prisma.modLogEntry.create({
        data: {
          hospitalId,
          entryType: 'note',
          status: 'done',
          title: 'Immutable Title',
          description: 'Completed note',
          createdBy: modUser.id,
        },
      });

      await expect(
        prisma.modLogEntry.update({
          where: { id: entry.id },
          data: { title: 'Hacked Title Modification' },
        }),
      ).rejects.toThrow();
    });
  });

  // ==========================================
  // INVARIANT 4: SEPARATION OF DUTIES & APPROVAL LIMITS
  // ==========================================
  describe('Rule 4: Approval Limits & Separation of Duties (No Self-Approval)', () => {
    it('4.1 Rejects self-approval attempt with 400 (decided_by <> requested_by)', async () => {
      const approval = await prisma.approval.create({
        data: {
          hospitalId,
          approvalNo: `APP-SELF-${uniq().slice(-5)}`,
          approvalType: 'discount',
          sourceType: 'bill',
          amount: 500,
          reason: 'Attendant financial distress concession',
          requestedBy: modUser.id, // Requested by MOD officer
          requestedRole: 'manager_on_duty',
          status: 'pending',
        },
      });

      const res = await request(app)
        .post(`/api/v1/hospital/mod/approvals/${approval.id}/decide`)
        .set('Authorization', `Bearer ${modToken}`) // Attempted decision by same user
        .send({ decision: 'approved', comment: 'Self approving concession' });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('CANNOT_SELF_APPROVE');
    });

    it('4.2 Rejects approval exceeding delegated MOD monetary limit with 403', async () => {
      const approval = await prisma.approval.create({
        data: {
          hospitalId,
          approvalNo: `APP-LIMIT-${uniq().slice(-5)}`,
          approvalType: 'discount',
          sourceType: 'bill',
          amount: 500000, // Exceeds default MOD limit of 5000
          reason: 'Excessive discount request',
          requestedBy: doctorUser.id,
          requestedRole: 'doctor',
          status: 'pending',
        },
      });

      const res = await request(app)
        .post(`/api/v1/hospital/mod/approvals/${approval.id}/decide`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({ decision: 'approved', comment: 'Exceeding limit attempt' });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('APPROVAL_AMOUNT_EXCEEDS_MOD_LIMIT');
    });

    it('4.3 Allows forwarding above-limit approval to Hospital Admin', async () => {
      const approval = await prisma.approval.create({
        data: {
          hospitalId,
          approvalNo: `APP-FWD-${uniq().slice(-5)}`,
          approvalType: 'discount',
          sourceType: 'bill',
          amount: 50000,
          reason: 'High-value cancer chemotherapy waiver',
          requestedBy: doctorUser.id,
          requestedRole: 'doctor',
          status: 'pending',
        },
      });

      const res = await request(app)
        .post(`/api/v1/hospital/mod/approvals/${approval.id}/forward`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({ reason: 'Amount exceeds MOD ceiling of INR 5000; forwarding to MS/Hospital Admin' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('forwarded');

      // Verify in DB
      const dbApp = await prisma.approval.findUnique({
        where: { id: approval.id },
      });
      expect(dbApp?.status).toBe('forwarded');
      expect(dbApp?.forwardedById).toBe(modUser.id);
    });
  });

  // ==========================================
  // INVARIANT 6: BED RELEASE SAFETY & AUTO-RESTORE
  // ==========================================
  describe('Rule 6: Non-Repair Bed Release Safety & Auto-Restore Mechanism', () => {
    it('6.1 Strictly prohibits release of beds blocked for repair or maintenance with 403', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/beds/${bedRepair.id}/temp-release`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({ reason: 'Attempting to release broken bed in crisis' });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('BLOCKED_REASON_NOT_MOD_RELEASABLE');
    });

    it('6.2 Permits release of infection_control blocked bed with valid clearance note', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/beds/${bedInfection.id}/temp-release`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reason: 'Terminal fumigation completed and microbiological swab culture clear',
          clearanceNote: 'Clearance from Infection Control Officer Dr. Shinde #IC-9921',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify attributes set restore_block: true
      const bed = await prisma.location.findUnique({
        where: { id: bedInfection.id },
      });
      expect(bed?.bedStatus).toBe('available');
      expect((bed?.attributes as any)?.temp_release?.restore_block).toBe(true);
      expect((bed?.attributes as any)?.temp_release?.clearance_note).toContain('IC-9921');
    });

    it('6.3 Auto-restores bed to blocked status after cleaning completed by housekeeping', async () => {
      // Simulate bed discharge flow -> bed goes to cleaning
      await prisma.location.update({
        where: { id: bedInfection.id },
        data: { bedStatus: 'cleaning' },
      });

      // Housekeeping creates & marks cleaning completed
      const task = await prisma.task.create({
        data: {
          hospitalId,
          taskNo: `TSK-${uniq().slice(-6)}`,
          taskType: 'housekeeping',
          sourceType: 'bed',
          sourceId: bedInfection.id,
          locationId: bedInfection.id,
          title: 'Post-discharge cleaning',
          status: 'in_progress',
          createdBy: modUser.id,
        },
      });

      await completeTask(hospitalId, task.id, modUser.id, 'Cleaning finished');

      const restoredBed = await prisma.location.findUnique({
        where: { id: bedInfection.id },
      });
      expect(restoredBed?.bedStatus).toBe('blocked');
      expect(restoredBed?.blockReason).toBe('infection_control');
    });
  });

  // ==========================================
  // INVARIANT 8: BREAK-GLASS RESTRICTED PATIENT SHIELD
  // ==========================================
  describe('Rule 8: Restricted Patient Break-Glass Privacy Shield', () => {
    it('8.1 Rejects opening restricted patient without operational reason (400)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/patients/${restrictedPatient.id}/open`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({ reason: 'bad' });

      expect(res.status).toBe(400);
    });

    it('8.2 Unlocks restricted patient with audited justification and records in access_grants and mod_log', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/patients/${restrictedPatient.id}/open`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({ reason: 'Attending to urgent security cordon request from Chief of Protocol' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.grantId).toBeDefined();
      expect(res.body.data.patientId).toBe(restrictedPatient.id);

      // Verify access_grants record
      const grant = await prisma.accessGrant.findFirst({
        where: {
          hospitalId,
          toUserId: modUser.id,
          patientId: restrictedPatient.id,
          grantType: 'break_glass',
        },
      });
      expect(grant).toBeTruthy();

      // Verify mod_log_entries entry
      const log = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          patientId: restrictedPatient.id,
          entryType: 'special_patient',
        },
      });
      expect(log).toBeTruthy();
    });
  });

  // ==========================================
  // INVARIANT 7 & 10: MODES, HANDOVER & BACKGROUND AUTOMATIONS
  // ==========================================
  describe('Rule 7 & 10: Emergency Modes & Handover SLA Alerting', () => {
    it('7.1 Enforces statutory 4-hour ceiling on ambulance diversion via scheduled job', async () => {
      const fiveHoursAgo = new Date(Date.now() - 5 * 3600 * 1000);
      const staleDiversion = await prisma.modLogEntry.create({
        data: {
          hospitalId,
          entryType: 'diversion',
          status: 'active',
          startedAt: fiveHoursAgo,
          title: 'Ambulance Diversion - CT Tube Replacement',
          description: 'Emergency CT scanner tube burnt out',
          details: { reason: 'CT scanner failure' },
          createdBy: modUser.id,
        },
      });

      const res = await runModDiversionExpiryChecker();
      expect(res.diversions_expired).toBeGreaterThanOrEqual(1);

      const reloaded = await prisma.modLogEntry.findUnique({
        where: { id: staleDiversion.id },
      });
      expect(reloaded?.status).toBe('done');
      expect(reloaded?.outcome).toBe('auto_expired');
    });

    it('10.1 Handover SLA timeout checker auto-escalates stale pending handovers to leadership', async () => {
      const staleHandover = await prisma.handover.create({
        data: {
          hospitalId,
          scope: 'mod_shift',
          fromUserId: modUser.id,
          toUserId: incomingModUser.id,
          status: 'pending',
          ackDueAt: new Date(Date.now() - 40 * 60 * 1000), // 40 mins ago (>30 min SLA)
          content: { test: true },
        },
      });

      const res = await runModHandoverTimeoutChecker();
      expect(res.handovers_escalated).toBeGreaterThanOrEqual(1);

      const reloaded = await prisma.handover.findUnique({
        where: { id: staleHandover.id },
      });
      expect(reloaded?.status).toBe('escalated');
    });

    it('10.2 Executive morning summary job compiles overnight metrics and dispatches alerts', async () => {
      const res = await runModMorningSummaryJob();
      expect(res.summaries_compiled).toBeGreaterThanOrEqual(1);
    });

    it('10.3 Inspection round reminder checker sends alerts to on-duty MOD', async () => {
      const res = await runModRoundReminderChecker();
      expect(res.reminders_sent).toBeGreaterThanOrEqual(1);
    });
  });
});
