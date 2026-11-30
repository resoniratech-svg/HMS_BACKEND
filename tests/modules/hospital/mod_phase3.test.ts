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
import { getActiveHospitalModes, isAmbulanceDiverted } from '../../../src/modules/hospital/core/hospital-modes.service';
import { completeTask } from '../../../src/modules/hospital/housekeeping/housekeeping.service';

describe('Manager on Duty (MOD) Portal - Phase 3 (Beds, Discharges, Ambulance Diversion)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let modUser: any;
  let modToken: string;
  let nonModUser: any;
  let nonModToken: string;

  let wardLocation: any;
  let bedRepair: any;
  let bedInfection: any;
  let bedCleaning: any;
  let bedAvailable: any;

  let testPatient: any;
  let testEncounter: any;
  let department: any;
  let activeShift: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd', 'hr', 'mod_operations', 'housekeeping'],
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
        email: `mod3-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'MOD Officer Phase3',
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

    // 2. Create Non-duty user
    nonModUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `nonmod3-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Non Duty Observer',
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

    // 3. Department
    department = await prisma.department.create({
      data: {
        hospitalId,
        code: `DEP-${uniq().slice(-4)}`,
        name: 'Critical Care Dept',
        deptType: 'clinical',
        status: 'active',
      },
    });

    // 4. Locations: Ward and Beds
    wardLocation = await prisma.location.create({
      data: {
        hospitalId,
        code: `WARD-${uniq().slice(-4)}`,
        name: 'ICU Ward 3A',
        locationType: 'ward',
        status: 'active',
        attributes: { ward_type: 'icu', department_id: department.id },
      },
    });

    bedRepair = await prisma.location.create({
      data: {
        hospitalId,
        parentId: wardLocation.id,
        code: `BED-REP-${uniq().slice(-4)}`,
        name: 'Bed Repair',
        locationType: 'bed',
        bedStatus: 'blocked',
        blockReason: 'repair',
        status: 'active',
        attributes: { ward_type: 'icu' },
      },
    });

    bedInfection = await prisma.location.create({
      data: {
        hospitalId,
        parentId: wardLocation.id,
        code: `BED-INF-${uniq().slice(-4)}`,
        name: 'Bed Infection',
        locationType: 'bed',
        bedStatus: 'blocked',
        blockReason: 'infection_control',
        status: 'active',
        attributes: { ward_type: 'icu' },
      },
    });

    bedCleaning = await prisma.location.create({
      data: {
        hospitalId,
        parentId: wardLocation.id,
        code: `BED-CLN-${uniq().slice(-4)}`,
        name: 'Bed Cleaning',
        locationType: 'bed',
        bedStatus: 'cleaning',
        status: 'active',
        attributes: { ward_type: 'icu' },
      },
    });

    bedAvailable = await prisma.location.create({
      data: {
        hospitalId,
        parentId: wardLocation.id,
        code: `BED-AVL-${uniq().slice(-4)}`,
        name: 'Bed Available',
        locationType: 'bed',
        bedStatus: 'available',
        status: 'active',
        attributes: { ward_type: 'icu' },
      },
    });

    // 5. Patient & Encounter with discharge_advised
    testPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-${uniq().slice(-6)}`,
        title: 'Mr',
        fullName: 'Discharge Flow Patient',
        gender: 'male',
        dob: new Date('1980-01-01'),
        mobile: randomMobile(),
        status: 'active',
      },
    });

    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-${uniq().slice(-6)}`,
        departmentId: department.id,
        doctorUserId: nonModUser.id,
        currentBedId: bedAvailable.id,
        status: 'discharge_advised',
        admittedAt: new Date(Date.now() - 5 * 3600 * 1000),
        updatedAt: new Date(Date.now() - 5 * 3600 * 1000), // 5 hours ago (> 4h threshold)
        discharge: {
          blocker: 'billing',
          blocker_note: 'Awaiting final insurance settlement query',
        },
      },
    });

    // 6. Roster and Shift start for MOD
    const now = new Date();
    await prisma.dutyRoster.create({
      data: {
        hospitalId,
        userId: modUser.id,
        roleGroup: 'mod',
        areaType: 'mod',
        dutyDate: now,
        shiftName: 'Day MOD Shift',
        startsAt: new Date(now.getTime() - 2 * 3600 * 1000),
        endsAt: new Date(now.getTime() + 6 * 3600 * 1000),
        status: 'published',
        absent: false,
      },
    });

    invalidateModOnDutyCache(hospitalId);

    const startRes = await request(app)
      .post('/api/v1/hospital/mod/shift/start')
      .set('Authorization', `Bearer ${modToken}`)
      .send({ note: 'Starting Phase 3 Shift' });
    expect(startRes.status).toBe(200);
    activeShift = startRes.body.data;
  });

  afterAll(async () => {
    try {
      await prisma.$executeRawUnsafe('ALTER TABLE mod_log_entries DISABLE TRIGGER trg_mod_log_append_only;').catch(() => {});
      await prisma.notification.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.modLogEntry.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.approval.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.task.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.encounterLocation.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.encounter.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.patient.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.location.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.modShift.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.dutyRoster.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.employee.deleteMany({ where: { hospitalId } }).catch(() => {});
      await cleanupHospitalFixture(hospitalId);
      await prisma.$executeRawUnsafe('ALTER TABLE mod_log_entries ENABLE TRIGGER trg_mod_log_append_only;').catch(() => {});
    } catch (e) {
      // ignore
    }
  });

  describe('1. Bed Board & Bed Crisis (PART T3.1 / T8 Phase 3)', () => {
    it('GET /api/v1/hospital/mod/beds/board returns live beds grouped by ward', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/beds/board')
        .set('Authorization', `Bearer ${modToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);

      const icuWard = res.body.data.find((w: any) => w.ward_id === wardLocation.id);
      expect(icuWard).toBeDefined();
      expect(icuWard.total_beds).toBeGreaterThanOrEqual(4);
      expect(icuWard.blocked_beds).toBeGreaterThanOrEqual(2);
      expect(icuWard.cleaning_beds).toBeGreaterThanOrEqual(1);
    });

    it('GET /api/v1/hospital/mod/beds/crisis returns crisis index, ICU metrics, demand and recommendations', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/beds/crisis')
        .set('Authorization', `Bearer ${modToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const data = res.body.data;

      expect(data.crisis_status).toBeDefined();
      expect(data.capacity).toBeDefined();
      expect(data.icu_capacity).toBeDefined();
      expect(data.projected_demand).toBeDefined();
      expect(Array.isArray(data.warnings)).toBe(true);
      expect(Array.isArray(data.recommendations)).toBe(true);
    });

    it('POST /api/v1/hospital/mod/beds/expedite-cleaning updates/creates task with urgent priority and logs', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/beds/expedite-cleaning')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          bedId: bedCleaning.id,
          priority: 'urgent',
          note: 'Emergency admission waiting at triage',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.priority).toBe('urgent');

      // Verify log entry
      const log = await prisma.modLogEntry.findFirst({
        where: { hospitalId, entryType: 'bed_action' },
        orderBy: { id: 'desc' },
      });
      expect(log).toBeDefined();
      expect(log?.title).toContain('Expedited Cleaning');
    });

    it('POST /api/v1/hospital/mod/beds/:bedId/temp-release forbids unblocking repair beds (Rule 11)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/beds/${bedRepair.id}/temp-release`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reason: 'Attempting to release broken bed during crisis',
        });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('BLOCKED_REASON_NOT_MOD_RELEASABLE');
    });

    it('POST /api/v1/hospital/mod/beds/:bedId/temp-release requires clearance note for infection_control', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/beds/${bedInfection.id}/temp-release`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reason: 'Need bed for emergency patient',
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INFECTION_CONTROL_CLEARANCE_REQUIRED');
    });

    it('POST /api/v1/hospital/mod/beds/:bedId/temp-release releases bed and marks restore_block: true', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/beds/${bedInfection.id}/temp-release`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reason: 'Negative swab received, terminal UV disinfection completed',
          clearanceNote: 'Dr. Microbiologist clearance note #4491 attached',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const updatedBed = await prisma.location.findUnique({
        where: { id: bedInfection.id },
      });
      expect(updatedBed?.bedStatus).toBe('available');
      const attrs = updatedBed?.attributes as Record<string, any>;
      expect(attrs.temp_release).toBeDefined();
      expect(attrs.temp_release.restore_block).toBe(true);
      expect(attrs.temp_release.original_block_reason).toBe('infection_control');

      // Verify log entry
      const log = await prisma.modLogEntry.findFirst({
        where: { hospitalId, entryType: 'bed_action' },
        orderBy: { id: 'desc' },
      });
      expect(log?.title).toContain('Bed Temporarily Released');
    });

    it('Bed-flow service hook: cleaning completed on temporarily released bed restores to blocked', async () => {
      // Simulate bed going through use: available -> occupied -> cleaning
      await prisma.location.update({
        where: { id: bedInfection.id },
        data: { bedStatus: 'cleaning' },
      });

      // Create a housekeeping task for this bed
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

      // Complete task via housekeeping service
      await completeTask(hospitalId, task.id, modUser.id, 'Cleaning finished');

      // Check bed status: Must automatically restore to 'blocked' with original_block_reason!
      const restoredBed = await prisma.location.findUnique({
        where: { id: bedInfection.id },
      });
      expect(restoredBed?.bedStatus).toBe('blocked');
      expect(restoredBed?.blockReason).toBe('infection_control');
      const attrs = restoredBed?.attributes as Record<string, any>;
      expect(attrs.temp_release.restore_block).toBe(false);
      expect(attrs.temp_release.restored_at).toBeDefined();
    });

    it('POST /api/v1/hospital/mod/beds/release-reserved releases unused reserved bed > 2h', async () => {
      // Create a reserved bed from 3 hours ago
      const threeHoursAgo = new Date(Date.now() - 3 * 3600 * 1000);
      const reservedBed = await prisma.location.create({
        data: {
          hospitalId,
          parentId: wardLocation.id,
          code: `BED-RES-${uniq().slice(-4)}`,
          name: 'Bed Reserved Test',
          locationType: 'bed',
          bedStatus: 'reserved',
          bedStatusAt: threeHoursAgo,
          status: 'active',
          attributes: { ward_type: 'icu' },
        },
      });

      const res = await request(app)
        .post(`/api/v1/hospital/mod/beds/${reservedBed.id}/release-reserved`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reason: 'Patient elective admission cancelled by surgeon',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const checkBed = await prisma.location.findUnique({ where: { id: reservedBed.id } });
      expect(checkBed?.bedStatus).toBe('available');

      const log = await prisma.modLogEntry.findFirst({
        where: { hospitalId, linkedId: reservedBed.id, entryType: 'bed_action' },
        orderBy: { id: 'desc' },
      });
      expect(log?.title).toContain('Reserved Bed Released');
    });

    it('POST /api/v1/hospital/mod/beds/declare-crisis activates crisis mode, logs and notifies admins', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/beds/declare-crisis')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          actionsTaken: ['Expedited terminal cleaning', 'Released unused reserved beds', 'Initiated ambulance diversion triage'],
          notifyAdmin: true,
          note: 'Hospital occupancy reached 96% with zero ICU beds',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const log = await prisma.modLogEntry.findFirst({
        where: { hospitalId, entryType: 'bed_action', title: 'Bed Crisis Mode Declared' },
        orderBy: { id: 'desc' },
      });
      expect(log).toBeDefined();
      expect(log?.status).toBe('done');
    });
  });

  describe('2. Discharges & Flow (PART T8 Phase 3)', () => {
    it('GET /api/v1/hospital/mod/discharges/tracker lists discharge-advised inpatients and detects stuck cases', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/discharges/tracker?status=all')
        .set('Authorization', `Bearer ${modToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.total).toBeGreaterThanOrEqual(1);
      expect(res.body.data.stuck_count).toBeGreaterThanOrEqual(1);

      const item = res.body.data.items.find((i: any) => i.encounter_id === testEncounter.id);
      expect(item).toBeDefined();
      expect(item.is_stuck).toBe(true);
      expect(item.elapsed_hours).toBeGreaterThanOrEqual(4);
      expect(item.blocker).toBe('billing');
    });

    it('POST /api/v1/hospital/mod/discharges/:encounterId/escalate-blocker pushes blocker and logs', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/discharges/${testEncounter.id}/escalate-blocker`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          blocker: 'billing',
          note: 'Please finalize insurance IPD summary immediately to free bed',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify encounter discharge has escalation
      const enc = await prisma.encounter.findUnique({
        where: { id: testEncounter.id },
      });
      const d = enc?.discharge as Record<string, any>;
      expect(Array.isArray(d.blocker_escalations)).toBe(true);
      expect(d.blocker_escalations.length).toBeGreaterThanOrEqual(1);

      // Verify log entry
      const log = await prisma.modLogEntry.findFirst({
        where: { hospitalId, entryType: 'discharge_push' },
        orderBy: { id: 'desc' },
      });
      expect(log).toBeDefined();
      expect(log?.patientId).toBe(testPatient.id);
      expect(log?.encounterId).toBe(testEncounter.id);
    });

    it('POST /api/v1/hospital/mod/discharges/:encounterId/credit-discharge-request approves within MOD limits', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/discharges/${testEncounter.id}/credit-discharge-request`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          amount: 25000, // Within 50,000 limit
          reason: 'Emergency credit discharge approved per family undertaking',
          guarantorName: 'Brother of Patient',
          guarantorContact: '9876543210',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('approved');
      expect(res.body.data.decidedOutOfHours).toBe(true);

      // Verify log
      const log = await prisma.modLogEntry.findFirst({
        where: { hospitalId, entryType: 'approval' },
        orderBy: { id: 'desc' },
      });
      expect(log?.title).toContain('Credit Discharge Approved');
    });

    it('POST /api/v1/hospital/mod/discharges/:encounterId/credit-discharge-request forwards when exceeding MOD limit', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/discharges/${testEncounter.id}/credit-discharge-request`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          amount: 85000, // Exceeds 50,000 limit
          reason: 'High bill credit discharge request',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('forwarded');
      expect(res.body.data.forwardReason).toContain('exceeds MOD limit');

      // Verify log
      const log = await prisma.modLogEntry.findFirst({
        where: { hospitalId, entryType: 'approval' },
        orderBy: { id: 'desc' },
      });
      expect(log?.title).toContain('Credit Discharge Forwarded');
    });

    it('POST /api/v1/hospital/mod/discharges/:encounterId/nudge sends stage nudge and updates blocker', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/discharges/${testEncounter.id}/nudge`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          stage: 'pharmacy',
          note: 'Please prepare discharge medication bundle immediately',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const checkEnc = await prisma.encounter.findUnique({ where: { id: testEncounter.id } });
      const d = checkEnc?.discharge as Record<string, any>;
      expect(d.blocker).toBe('pharmacy');
    });

    it('POST /api/v1/hospital/mod/discharges/:encounterId/expedite sets expedite flag and writes to mod_log_entries', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/discharges/${testEncounter.id}/expedite`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reason: 'Emergency ICU bed turnover needed for ventilated incoming patient',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const checkEnc = await prisma.encounter.findUnique({ where: { id: testEncounter.id } });
      const d = checkEnc?.discharge as Record<string, any>;
      expect(d.expedite).toBe(true);
      expect(d.expedite_reason).toContain('ICU bed turnover');

      const log = await prisma.modLogEntry.findFirst({
        where: { hospitalId, entryType: 'discharge_push', title: { contains: 'Expedited' } },
        orderBy: { id: 'desc' },
      });
      expect(log).toBeDefined();
    });

    it('POST /api/v1/hospital/mod/discharges/:encounterId/record-absconded records police intimation', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/discharges/${testEncounter.id}/record-absconded`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          policeStation: 'Central Police Station',
          officerName: 'Inspector Patil',
          reference: 'DIARY-ABS-2026-99',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const checkEnc = await prisma.encounter.findUnique({ where: { id: testEncounter.id } });
      const d = checkEnc?.discharge as Record<string, any>;
      expect(d.type).toBe('absconded');
      expect(d.absconded_report).toBeDefined();
      expect(d.absconded_report.officer_name).toBe('Inspector Patil');
    });

    it('GET /api/v1/hospital/mod/discharges/tracker returns by_stage breakdown', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/discharges/tracker')
        .set('Authorization', `Bearer ${modToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.by_stage).toBeDefined();
      expect(typeof res.body.data.by_stage.advised).toBe('number');
      expect(typeof res.body.data.by_stage.vacated).toBe('number');
    });
  });

  describe('3. Ambulance Diversion (PART T5 / T8 Phase 3)', () => {
    it('GET /api/v1/hospital/mod/diversion/status returns inactive when normal', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/diversion/status')
        .set('Authorization', `Bearer ${modToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.active).toBe(false);
    });

    it('POST /api/v1/hospital/mod/diversion/declare rejects duration > 4 hours', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/diversion/declare')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reason: 'Severe bed shortage',
          scope: 'all',
          estimatedDurationHours: 6, // Exceeds 4h
          emsNotified: true,
        });

      expect(res.status).toBe(400);
    });

    it('POST /api/v1/hospital/mod/diversion/declare activates diversion mode, updates hospital modes and writes log', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/diversion/declare')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reason: 'Emergency department at maximum capacity, ICU full',
          scope: 'trauma',
          estimatedDurationHours: 3,
          diversionTo: ['City General Hospital', 'Apex Medical Center'],
          emsNotified: true,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.scope).toBe('trauma');

      // Verify status endpoint
      const statusRes = await request(app)
        .get('/api/v1/hospital/mod/diversion/status')
        .set('Authorization', `Bearer ${modToken}`);
      expect(statusRes.body.data.active).toBe(true);
      expect(statusRes.body.data.diversion.scope).toBe('trauma');
      expect(statusRes.body.data.diversion.ems_notified).toBe(true);

      // Verify shared hospital-modes service
      const modes = await getActiveHospitalModes(hospitalId);
      expect(modes.activeDiversion).not.toBeNull();
      expect(modes.activeDiversion?.scope).toBe('trauma');

      const isDivertedTrauma = await isAmbulanceDiverted(hospitalId, null, 'trauma');
      expect(isDivertedTrauma.diverted).toBe(true);

      const isDivertedCardiac = await isAmbulanceDiverted(hospitalId, null, 'cardiac');
      expect(isDivertedCardiac.diverted).toBe(false);

      // Verify active log entry
      const log = await prisma.modLogEntry.findFirst({
        where: { hospitalId, entryType: 'diversion', status: 'active' },
      });
      expect(log).toBeDefined();
    });

    it('POST /api/v1/hospital/mod/diversion/lift concludes active log and restores normal mode', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/diversion/lift')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          outcomeNote: '4 ICU beds freed up after emergency ward transfers and step-downs; intake resumed',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify status endpoint is now false
      const statusRes = await request(app)
        .get('/api/v1/hospital/mod/diversion/status')
        .set('Authorization', `Bearer ${modToken}`);
      expect(statusRes.body.data.active).toBe(false);

      // Verify log entry was concluded
      const log = await prisma.modLogEntry.findFirst({
        where: { hospitalId, entryType: 'diversion' },
        orderBy: { id: 'desc' },
      });
      expect(log?.status).toBe('done');
      expect(log?.outcome).toContain('4 ICU beds freed up');

      // Verify shared service is now normal
      const modes = await getActiveHospitalModes(hospitalId);
      expect(modes.activeDiversion).toBeNull();
    });

    it('POST /api/v1/hospital/mod/hospital-mode/ambulance-diversion declares and lifts via specification path', async () => {
      // 1. Declare via specification path
      const declareRes = await request(app)
        .post('/api/v1/hospital/mod/hospital-mode/ambulance-diversion')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          active: true,
          reason: 'Emergency overload',
          scope: 'all',
          expected_end_at: new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
          divert_to_hospitals: ['St. Jude Memorial'],
        });

      expect(declareRes.status).toBe(200);
      expect(declareRes.body.success).toBe(true);

      const statusRes = await request(app)
        .get('/api/v1/hospital/mod/hospital-mode/ambulance-diversion')
        .set('Authorization', `Bearer ${modToken}`);
      expect(statusRes.body.data.active).toBe(true);

      // 2. Lift via specification path
      const liftRes = await request(app)
        .post('/api/v1/hospital/mod/hospital-mode/ambulance-diversion')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          active: false,
          lift_reason: 'Emergency intake normalized',
        });

      expect(liftRes.status).toBe(200);
      expect(liftRes.body.success).toBe(true);
    });
  });

  describe('4. Access Control (PART T2)', () => {
    it('Enforces 403 NOT_MOD_ON_DUTY on write endpoints when caller is not on duty', async () => {
      const res1 = await request(app)
        .post(`/api/v1/hospital/mod/beds/${bedInfection.id}/temp-release`)
        .set('Authorization', `Bearer ${nonModToken}`)
        .send({ reason: 'Unauthorized try' });
      expect(res1.status).toBe(403);
      expect(res1.body.code).toBe('NOT_MOD_ON_DUTY');

      const res2 = await request(app)
        .post('/api/v1/hospital/mod/diversion/declare')
        .set('Authorization', `Bearer ${nonModToken}`)
        .send({ reason: 'Unauthorized try', estimatedDurationHours: 2 });
      expect(res2.status).toBe(403);
      expect(res2.body.code).toBe('NOT_MOD_ON_DUTY');
    });
  });
});
