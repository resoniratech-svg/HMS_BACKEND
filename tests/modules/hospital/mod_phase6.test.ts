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

describe('Manager on Duty (MOD) Portal - Phase 6 (Emergency Codes, Mass Casualty & Physical Rounds)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let modUser: any;
  let modToken: string;
  let nonDutyModUser: any;
  let nonDutyModToken: string;
  let nonModUser: any;
  let nonModToken: string;
  let activeShiftId: string;

  let wardLocation: any;
  let department: any;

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
        email: `mod6-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'MOD Officer Phase6',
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
        employeeCode: `EMP-MOD6-${uniq().slice(-6)}`,
        fullName: modUser.name,
        gender: 'female',
        joiningDate: new Date('2026-01-01'),
        mobile: modUser.mobile,
        status: 'active',
        job: { eligible_areas: ['mod', 'ward', 'icu'] },
      },
    });

    const modLogin = await loginHospital(modUser.email);
    modToken = modLogin.token;

    // Non-duty MOD officer (has role manager_on_duty but no active shift roster)
    nonDutyModUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `nondutymod6-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Non Duty MOD Officer',
        role: 'manager_on_duty',
        subRole: 'shift_mod',
        roleId: modRole?.id ?? null,
        status: 'active',
        mustChangePassword: false,
        passwordHash,
      },
    });
    const nonDutyModLogin = await loginHospital(nonDutyModUser.email);
    nonDutyModToken = nonDutyModLogin.token;

    // Regular doctor (without mod_operations permissions)
    nonModUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `doctor6-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Regular Ward Doctor',
        role: 'doctor',
        status: 'active',
        mustChangePassword: false,
        passwordHash,
      },
    });
    const nonModLogin = await loginHospital(nonModUser.email);
    nonModToken = nonModLogin.token;

    // 2. Department & Ward
    department = await prisma.department.create({
      data: {
        hospitalId,
        code: `DEP6-${uniq().slice(-4)}`,
        name: 'Critical Care Services',
        deptType: 'clinical',
        status: 'active',
      },
    });

    wardLocation = await prisma.location.create({
      data: {
        hospitalId,
        name: 'ICU Ground Floor',
        code: `ICU-${uniq().substring(0, 5)}`,
        locationType: 'ward',
        status: 'active',
      },
    });

    // 3. Setup MOD Roster & Shift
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
    const shiftRes = await request(app)
      .post('/api/v1/hospital/mod/shift/start')
      .set('Authorization', `Bearer ${modToken}`)
      .send({ handoverNotes: 'Taking over night shift - Phase 6' })
      .expect(200);

    activeShiftId = shiftRes.body.data.id;

    invalidateDashboardCache(hospitalId);
  });

  afterAll(async () => {
    try {
      await prisma.$executeRawUnsafe('ALTER TABLE mod_log_entries DISABLE TRIGGER trg_mod_log_append_only;').catch(() => {});
      await prisma.notification.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.modLogEntry.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.task.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.incident.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.modShift.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.dutyRoster.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.employee.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.location.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.department.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.$executeRawUnsafe('ALTER TABLE mod_log_entries ENABLE TRIGGER trg_mod_log_append_only;').catch(() => {});
    } catch {}
    await cleanupHospitalFixture(hospitalId);
  });

  // ==========================================
  // SECTION 1: EMERGENCY CODES
  // ==========================================

  describe('Emergency Codes Management', () => {
    let createdCodeId: string;

    it('1. POST /api/v1/hospital/mod/codes/activate - activates Code Blue and records to mod_log', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/codes/activate')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          codeType: 'blue',
          areaName: 'ICU Bed 4',
          locationId: wardLocation.id,
          details: 'Sudden cardiac arrest, CPR initiated by primary nurse, crash cart deployed',
          priority: 'stat',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('code_id');
      expect(res.body.data.code_type).toBe('blue');
      expect(res.body.data.status).toBe('active');
      createdCodeId = res.body.data.code_id;

      // Verify DB incident created
      const incident = await prisma.incident.findUnique({
        where: { id: res.body.data.incident_id },
      });
      expect(incident).toBeTruthy();
      expect(incident?.incidentType).toBe('code_event');

      // Verify mod_log_entries has active entry
      const logEntry = await prisma.modLogEntry.findUnique({
        where: { id: BigInt(createdCodeId) },
      });
      expect(logEntry).toBeTruthy();
      expect(logEntry?.status).toBe('active');
      expect(logEntry?.entryType).toBe('code');
    });

    it('2. GET /api/v1/hospital/mod/codes - lists emergency codes with active status', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/codes?status=active')
        .set('Authorization', `Bearer ${modToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      const found = res.body.data.items.find((c: any) => c.id === createdCodeId);
      expect(found).toBeTruthy();
      expect(found.code_type).toBe('blue');
    });

    it('3. GET /api/v1/hospital/mod/codes/:id - retrieves code details', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/codes/${createdCodeId}`)
        .set('Authorization', `Bearer ${modToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(createdCodeId);
      expect(res.body.data.code_type).toBe('blue');
    });

    it('4. POST /api/v1/hospital/mod/codes/:id/responders - records responder team arrivals', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/codes/${createdCodeId}/responders`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          name: 'Dr. Anand Mehta',
          role: 'Intensivist / Code Team Leader',
          notes: 'Arrived within 90 seconds, secured advanced airway',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.responders_count).toBeGreaterThanOrEqual(1);

      // Verify in DB
      const reloaded = await prisma.modLogEntry.findUnique({
        where: { id: BigInt(createdCodeId) },
      });
      const responders = (reloaded?.details as any).responders;
      expect(responders.length).toBeGreaterThanOrEqual(1);
      expect(responders[0].name).toBe('Dr. Anand Mehta');
    });

    it('5. POST /api/v1/hospital/mod/codes/:id/deactivate - deactivates code and announces all-clear', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/codes/${createdCodeId}/deactivate`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          outcome: 'resolved',
          summary: 'ROSC achieved at 04:12 mins, patient stabilized on inotropic support, code stood down',
          allClearAnnounced: true,
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('done');
      expect(res.body.data.outcome).toBe('resolved');

      // Verify in DB
      const reloaded = await prisma.modLogEntry.findUnique({
        where: { id: BigInt(createdCodeId) },
      });
      expect(reloaded?.status).toBe('done');
      expect(reloaded?.endedAt).toBeTruthy();
    });
  });

  // ==========================================
  // SECTION 2: MASS CASUALTY MODE
  // ==========================================

  describe('Mass Casualty Mode', () => {
    it('6. POST /api/v1/hospital/mod/codes/mass-casualty/declare - declares mass casualty mode and activates surge capacity', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/codes/mass-casualty/declare')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          declaredBy: 'District Collector & Medical Superintendent',
          reason: 'Major expressway multivehicle collision; estimated 30+ blunt trauma casualties inbound',
          expectedCasualties: 30,
          surgeWards: [wardLocation.id],
          holdElectives: true,
          actionsTaken: [
            'Elective OT lists suspended',
            'Disaster triage area set up in Emergency portico',
            'Additional blood units crossmatched',
          ],
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.active).toBe(true);
      expect(res.body.data.hold_electives).toBe(true);

      // Verify hospital_settings updated
      const setting = await prisma.hospitalSetting.findFirst({
        where: { hospitalId, section: 'mod' },
      });
      const massCasualty = (setting?.value as any)?.hospital_modes?.mass_casualty_mode;
      expect(massCasualty?.active).toBe(true);
      expect(massCasualty?.expected_casualties).toBe(30);
    });

    it('7. GET /api/v1/hospital/mod/codes/mass-casualty/status - returns active emergency mode state', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/codes/mass-casualty/status')
        .set('Authorization', `Bearer ${modToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.active).toBe(true);
      expect(res.body.data.bulk_registration_enabled).toBe(true);
      expect(res.body.data.elective_admissions_hold).toBe(true);
    });

    it('8. GET /api/v1/hospital/core/hospital-modes - shared core reader reflects mass casualty mode', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/core/hospital-modes')
        .set('Authorization', `Bearer ${modToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.activeEmergencyMode).toBeTruthy();
      expect(res.body.data.activeEmergencyMode.mode).toBe('mass_casualty');
      expect(res.body.data.bulkRegistrationEnabled).toBe(true);
    });

    it('9. POST /api/v1/hospital/mod/codes/mass-casualty/deactivate - stands down mass casualty mode', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/codes/mass-casualty/deactivate')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reason: 'All 28 casualties processed, triaged, operated, or stabilized in ICU. Disaster mode stood down.',
          casualtiesHandled: 28,
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.active).toBe(false);

      // Verify hospital_settings updated
      const setting = await prisma.hospitalSetting.findFirst({
        where: { hospitalId, section: 'mod' },
      });
      const massCasualty = (setting?.value as any)?.hospital_modes?.mass_casualty_mode;
      expect(massCasualty?.active).toBe(false);
    });
  });

  // ==========================================
  // SECTION 3: MOD PHYSICAL ROUNDS & ISSUE TASKS
  // ==========================================

  describe('MOD Physical Rounds', () => {
    let activeRoundId: string;
    let createdTaskId: string;

    it('10. POST /api/v1/hospital/mod/rounds/start - initiates physical round and logs to mod_log', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/rounds/start')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          roundType: 'night',
          title: '02:00 AM Comprehensive Night Safety & Clinical Round',
          areasPlanned: ['Emergency Dept', 'ICU', 'Main Pharmacy', 'Central Sterile Supply (CSSD)'],
          notes: 'Focus on night staffing vigilance and emergency medication stock levels',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('round_id');
      expect(res.body.data.status).toBe('active');
      activeRoundId = res.body.data.round_id;

      // Verify in DB
      const shift = await prisma.modShift.findUnique({
        where: { id: activeShiftId },
      });
      const rounds = shift?.rounds as any[];
      const foundRound = rounds.find((r: any) => r.id === activeRoundId);
      expect(foundRound).toBeTruthy();
      expect(foundRound?.status).toBe('active');
      expect(foundRound?.round_type).toBe('night');

      const logEntry = await prisma.modLogEntry.findFirst({
        where: { hospitalId, modShiftId: activeShiftId, entryType: 'round' },
      });
      expect(logEntry).toBeTruthy();
      expect(logEntry?.entryType).toBe('round');
    });

    it('11. GET /api/v1/hospital/mod/rounds - lists rounds with active status', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/rounds?status=active')
        .set('Authorization', `Bearer ${modToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      const found = res.body.data.items.find((r: any) => r.id === activeRoundId);
      expect(found).toBeTruthy();
      expect(found.round_type).toBe('night');
    });

    it('12. POST /api/v1/hospital/mod/rounds/:roundId/checkpoint - records checkpoint observation', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/rounds/${activeRoundId}/checkpoint`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          areaName: 'Main Pharmacy Dispensing Counter',
          status: 'ok',
          observation: 'Pharmacist on duty, Schedule X safe locked, no backlogs in STAT orders',
          photos: ['s3://hms-docs/rounds/pharmacy_check.jpg'],
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.checkpoints_count).toBeGreaterThanOrEqual(1);

      // Verify in DB
      const shift = await prisma.modShift.findUnique({
        where: { id: activeShiftId },
      });
      const rounds = shift?.rounds as any[];
      const foundRound = rounds.find((r: any) => r.id === activeRoundId);
      expect(foundRound.checkpoints.length).toBeGreaterThanOrEqual(1);
      expect(foundRound.checkpoints[0].area_name).toBe('Main Pharmacy Dispensing Counter');
    });

    it('13. POST /api/v1/hospital/mod/rounds/:roundId/issue-task - creates urgent task with task_type = round_issue', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/rounds/${activeRoundId}/issue-task`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          locationId: wardLocation.id,
          departmentId: department.id,
          title: 'Oxygen manifold secondary line pressure dropping below 3.8 bar',
          description: 'Observed manifold gauge fluctuating. Requires immediate biomedical engineer inspection.',
          priority: 'urgent',
          dueInMinutes: 60,
          photos: ['s3://hms-docs/rounds/oxygen_gauge.jpg'],
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.task_type).toBe('round_issue');
      expect(res.body.data.priority).toBe('urgent');
      createdTaskId = res.body.data.task_id;

      // Verify Task in DB
      const dbTask = await prisma.task.findUnique({
        where: { id: createdTaskId },
      });
      expect(dbTask).toBeTruthy();
      expect(dbTask?.taskType).toBe('round_issue');
      expect(dbTask?.priority).toBe('urgent');

      // Verify round has issue linked
      const shift = await prisma.modShift.findUnique({
        where: { id: activeShiftId },
      });
      const rounds = shift?.rounds as any[];
      const foundRound = rounds.find((r: any) => r.id === activeRoundId);
      expect(foundRound.issues.length).toBeGreaterThanOrEqual(1);
      expect(foundRound.issues[0].task_id).toBe(createdTaskId);

      // Verify separate mod_log_entries entry created for the task
      const taskLog = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          entryType: 'round',
          linkedType: 'task',
          linkedId: createdTaskId,
        },
      });
      expect(taskLog).toBeTruthy();
      expect(taskLog?.title).toContain('Round Issue Task Raised');
    });

    it('14. POST /api/v1/hospital/mod/rounds/:roundId/complete - concludes round and marks done', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/rounds/${activeRoundId}/complete`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          summary: 'Night round completed across planned zones. 1 urgent oxygen line issue raised with Biomedical team.',
          recommendations: 'Ensure morning shift re-verifies manifold pressure before elective procedures start.',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('done');
      expect(res.body.data.outcome).toBe('completed');

      // Verify in DB
      const shift = await prisma.modShift.findUnique({
        where: { id: activeShiftId },
      });
      const rounds = shift?.rounds as any[];
      const foundRound = rounds.find((r: any) => r.id === activeRoundId);
      expect(foundRound.status).toBe('done');
      expect(foundRound.ended_at).toBeTruthy();
    });

    it('15. GET /api/v1/hospital/mod/rounds/:roundId - retrieves full summary with checkpoints and issues', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/rounds/${activeRoundId}`)
        .set('Authorization', `Bearer ${modToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(activeRoundId);
      expect(res.body.data.checkpoints_count).toBeGreaterThanOrEqual(1);
      expect(res.body.data.issues_count).toBeGreaterThanOrEqual(1);
      expect(res.body.data.status).toBe('done');
    });
  });

  // ==========================================
  // SECTION 4: ACCESS CONTROL & ROUTE ALIASES
  // ==========================================

  describe('Access Control & Route Aliases', () => {
    it('16. Enforces 403 NOT_MOD_ON_DUTY on emergency codes write endpoints when caller is not on duty, and FORBIDDEN for non-MOD role', async () => {
      // Non-duty MOD -> NOT_MOD_ON_DUTY
      const resNonDuty = await request(app)
        .post('/api/v1/hospital/mod/codes')
        .set('Authorization', `Bearer ${nonDutyModToken}`)
        .send({
          codeType: 'red',
          areaName: 'Kitchen Storage',
          details: 'Non-duty smoke detection test',
        });
      expect(resNonDuty.status).toBe(403);
      expect(resNonDuty.body.code).toBe('NOT_MOD_ON_DUTY');

      // Doctor without MOD permission -> FORBIDDEN
      const resForbidden = await request(app)
        .post('/api/v1/hospital/mod/codes')
        .set('Authorization', `Bearer ${nonModToken}`)
        .send({
          codeType: 'red',
          areaName: 'Kitchen Storage',
          details: 'Doctor code test',
        });
      expect(resForbidden.status).toBe(403);
      expect(resForbidden.body.code).toBe('FORBIDDEN');
    });

    it('17. Enforces 403 NOT_MOD_ON_DUTY on mass casualty write endpoints when caller is not on duty, and FORBIDDEN for non-MOD role', async () => {
      const resNonDuty = await request(app)
        .post('/api/v1/hospital/mod/codes/mass-casualty/declare')
        .set('Authorization', `Bearer ${nonDutyModToken}`)
        .send({
          declaredBy: 'Non-duty Officer',
          reason: 'Unauthorized test disaster declaration',
        });
      expect(resNonDuty.status).toBe(403);
      expect(resNonDuty.body.code).toBe('NOT_MOD_ON_DUTY');

      const resForbidden = await request(app)
        .post('/api/v1/hospital/mod/codes/mass-casualty/declare')
        .set('Authorization', `Bearer ${nonModToken}`)
        .send({
          declaredBy: 'Doctor',
          reason: 'Doctor test disaster declaration',
        });
      expect(resForbidden.status).toBe(403);
      expect(resForbidden.body.code).toBe('FORBIDDEN');
    });

    it('18. Enforces 403 NOT_MOD_ON_DUTY on physical rounds write endpoints when caller is not on duty, and FORBIDDEN for non-MOD role', async () => {
      const resNonDuty = await request(app)
        .post('/api/v1/hospital/mod/rounds')
        .set('Authorization', `Bearer ${nonDutyModToken}`)
        .send({
          title: 'Non-duty round attempt',
          roundType: 'clinical',
          areasPlanned: ['General Ward'],
        });
      expect(resNonDuty.status).toBe(403);
      expect(resNonDuty.body.code).toBe('NOT_MOD_ON_DUTY');

      const resForbidden = await request(app)
        .post('/api/v1/hospital/mod/rounds')
        .set('Authorization', `Bearer ${nonModToken}`)
        .send({
          title: 'Doctor round attempt',
          roundType: 'clinical',
          areasPlanned: ['General Ward'],
        });
      expect(resForbidden.status).toBe(403);
      expect(resForbidden.body.code).toBe('FORBIDDEN');
    });

    it('19. Verifies route aliases for emergency codes (POST /codes, /start, /arrival, /end) and rounds (POST /rounds, /area, /end)', async () => {
      // 1. Activate code via POST /api/v1/hospital/mod/codes (direct route)
      const activateRes = await request(app)
        .post('/api/v1/hospital/mod/codes')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          codeType: 'pink',
          areaName: 'Maternity Ward 2nd Floor',
          details: 'Security drill: missing infant alert',
        });
      expect(activateRes.status).toBe(200);
      const codeId = activateRes.body.data.code_id;

      // 2. Responder arrival via POST /:codeId/arrival alias
      const arrivalRes = await request(app)
        .post(`/api/v1/hospital/mod/codes/${codeId}/arrival`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          name: 'Security Officer Vikram',
          role: 'Perimeter Lockdown Guard',
          notes: 'All hospital exits sealed within 60 seconds',
        });
      expect(arrivalRes.status).toBe(200);
      expect(arrivalRes.body.data.responders_count).toBeGreaterThanOrEqual(1);

      // 3. Deactivate code via POST /:codeId/end alias
      const endCodeRes = await request(app)
        .post(`/api/v1/hospital/mod/codes/${codeId}/end`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          outcome: 'false_alarm',
          summary: 'Security drill completed successfully; child located in phototherapy unit with mother',
          allClearAnnounced: true,
        });
      expect(endCodeRes.status).toBe(200);
      expect(endCodeRes.body.data.outcome).toBe('false_alarm');

      // 4. Start round via POST /api/v1/hospital/mod/rounds (direct route)
      const startRoundRes = await request(app)
        .post('/api/v1/hospital/mod/rounds')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          title: 'Morning Clinical & Infection Control Round',
          roundType: 'clinical',
          areasPlanned: ['OT Complex', 'CSSD'],
        });
      expect(startRoundRes.status).toBe(200);
      const roundId = startRoundRes.body.data.round_id;

      // 5. Checkpoint via POST /:roundId/area alias
      const areaRes = await request(app)
        .post(`/api/v1/hospital/mod/rounds/${roundId}/area`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          areaName: 'OT Air Handling Unit Room',
          status: 'ok',
          observation: 'Positive pressure differential verified at 15 Pa; HEPA filter status normal',
        });
      expect(areaRes.status).toBe(200);
      expect(areaRes.body.data.checkpoints_count).toBeGreaterThanOrEqual(1);

      // 6. Complete round via POST /:roundId/end alias
      const endRoundRes = await request(app)
        .post(`/api/v1/hospital/mod/rounds/${roundId}/end`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          summary: 'OT and CSSD inspection fully completed. All sterilizers within validation cycle.',
        });
      expect(endRoundRes.status).toBe(200);
      expect(endRoundRes.body.data.status).toBe('done');
    });
  });
});
