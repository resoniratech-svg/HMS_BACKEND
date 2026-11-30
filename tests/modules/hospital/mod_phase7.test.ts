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
import { invalidateModOnDutyCache } from '../../../src/modules/hospital/core/mod-on-duty.service';
import { invalidateDashboardCache } from '../../../src/modules/hospital/mod/dashboard/dashboard.service';
import {
  runModMorningSummaryJob,
  runModHandoverTimeoutChecker,
  runModDiversionExpiryChecker,
  runModRoundReminderChecker,
} from '../../../src/jobs/hospital/modScheduledJobs';

describe('Manager on Duty (MOD) Portal - Phase 7 (Log Exports, Handover, Morning Summary & Cron)', () => {
  let fixture: any;
  let hospitalId: string;

  let modUserOutgoing: any;
  let modTokenOutgoing: string;
  let outgoingShiftId: string;

  let modUserIncoming: any;
  let modTokenIncoming: string;
  let incomingShiftId: string;

  let nonDutyModUser: any;
  let nonDutyModToken: string;
  let nonModUser: any;
  let nonModToken: string;

  let submittedHandoverId: string;
  let sampleLogEntryId: string;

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

    // 1. Create Outgoing MOD Officer
    modUserOutgoing = await prisma.user.create({
      data: {
        hospitalId,
        email: `mod7-out-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'MOD Outgoing Officer',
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
        userId: modUserOutgoing.id,
        employeeCode: `EMP-MOD7-OUT-${uniq().slice(-5)}`,
        fullName: modUserOutgoing.name,
        gender: 'male',
        joiningDate: new Date('2026-01-01'),
        mobile: modUserOutgoing.mobile,
        status: 'active',
        job: { eligible_areas: ['mod', 'ward', 'icu'] },
      },
    });

    const outLogin = await loginHospital(modUserOutgoing.email);
    modTokenOutgoing = outLogin.token;

    // 2. Create Incoming MOD Officer
    modUserIncoming = await prisma.user.create({
      data: {
        hospitalId,
        email: `mod7-in-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'MOD Incoming Officer',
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
        userId: modUserIncoming.id,
        employeeCode: `EMP-MOD7-IN-${uniq().slice(-5)}`,
        fullName: modUserIncoming.name,
        gender: 'female',
        joiningDate: new Date('2026-01-01'),
        mobile: modUserIncoming.mobile,
        status: 'active',
        job: { eligible_areas: ['mod', 'ward', 'icu'] },
      },
    });

    const inLogin = await loginHospital(modUserIncoming.email);
    modTokenIncoming = inLogin.token;

    // Non-duty MOD officer (has role manager_on_duty but no active shift roster)
    nonDutyModUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `nondutymod7-${uniq()}@test.com`,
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
        email: `doctor7-${uniq()}@test.com`,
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

    // 3. Setup Outgoing Shift in Duty Roster & Start Shift
    const now = new Date();
    const dutyDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const startsAt = new Date(now.getTime() - 8 * 3600 * 1000);
    const endsAt = new Date(now.getTime() + 1 * 3600 * 1000);

    await prisma.dutyRoster.create({
      data: {
        hospitalId,
        userId: modUserOutgoing.id,
        roleGroup: 'mod',
        shiftName: 'Night Shift Phase 7',
        startsAt,
        endsAt,
        dutyDate,
        areaType: 'mod',
        dutyKind: 'shift',
        status: 'published',
        publishedAt: startsAt,
        publishedBy: modUserOutgoing.id,
      },
    });

    invalidateModOnDutyCache(hospitalId);

    const shiftRes = await request(app)
      .post('/api/v1/hospital/mod/shift/start')
      .set('Authorization', `Bearer ${modTokenOutgoing}`)
      .send({ handoverNotes: 'Night shift Phase 7 starting' })
      .expect(200);

    outgoingShiftId = shiftRes.body.data.id;

    // Create a sample emergency code & diversion to enrich the shift log
    const codeRes = await request(app)
      .post('/api/v1/hospital/mod/codes/activate')
      .set('Authorization', `Bearer ${modTokenOutgoing}`)
      .send({
        codeType: 'blue',
        areaName: 'ICU Ground Floor',
        details: 'Adult male in cardiac arrest, CPR started by duty nurse',
        priority: 'stat',
      })
      .expect(200);

    sampleLogEntryId = codeRes.body.data.code_id;

    invalidateDashboardCache(hospitalId);
  });

  afterAll(async () => {
    try {
      await prisma.$executeRawUnsafe(`ALTER TABLE mod_log_entries DISABLE TRIGGER trg_mod_log_append_only;`);
      await prisma.notification.deleteMany({ where: { hospitalId } });
      await prisma.modShift.updateMany({
        where: { hospitalId },
        data: { incomingHandoverId: null, outgoingHandoverId: null },
      });
      await prisma.handover.deleteMany({ where: { hospitalId } });
      await prisma.modLogEntry.deleteMany({ where: { hospitalId } });
      await prisma.incident.deleteMany({ where: { hospitalId } });
      await prisma.modShift.deleteMany({ where: { hospitalId } });
      await prisma.dutyRoster.deleteMany({ where: { hospitalId } });
      await prisma.employee.deleteMany({ where: { hospitalId } });
      await prisma.user.deleteMany({ where: { hospitalId } });
      await prisma.$executeRawUnsafe(`ALTER TABLE mod_log_entries ENABLE TRIGGER trg_mod_log_append_only;`);
    } catch {
      // ignore
    }
  });

  // ==========================================
  // SECTION 1: OPERATIONAL LOG & EXPORTS
  // ==========================================

  describe('MOD Operational Log & Reporting Exports', () => {
    it('1. GET /api/v1/hospital/mod/log - lists chronological operational log entries', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/log?limit=10')
        .set('Authorization', `Bearer ${modTokenOutgoing}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);

      const found = res.body.data.items.find((i: any) => i.id === sampleLogEntryId);
      expect(found).toBeTruthy();
      expect(found.entry_type).toBe('code');
    });

    it('2. GET /api/v1/hospital/mod/log/:id - retrieves single log entry detail with audit metadata', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/log/${sampleLogEntryId}`)
        .set('Authorization', `Bearer ${modTokenOutgoing}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(sampleLogEntryId);
      expect(res.body.data.entry_type).toBe('code');
      expect(res.body.data.created_by).toHaveProperty('name');
    });

    it('3. GET /api/v1/hospital/mod/log/export/csv - exports operational chronicle in CSV format', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/log/export/csv')
        .set('Authorization', `Bearer ${modTokenOutgoing}`)
        .expect(200);

      expect(res.header['content-type']).toContain('text/csv');
      expect(res.header['content-disposition']).toContain('attachment');
      expect(res.text).toContain('Log ID,Timestamp (IST),Shift No,Entry Type');
      expect(res.text).toContain('code');
    });

    it('4. GET /api/v1/hospital/mod/log/export/pdf - exports official audit chronicle in landscape PDF format', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/log/export/pdf')
        .set('Authorization', `Bearer ${modTokenOutgoing}`)
        .expect(200);

      expect(res.header['content-type']).toContain('application/pdf');
      expect(res.header['content-disposition']).toContain('attachment');
      expect(res.body).toBeInstanceOf(Buffer);
      expect(res.body.length).toBeGreaterThan(100);
    });
  });

  // ==========================================
  // SECTION 2: SHIFT HANDOVER WORKFLOW
  // ==========================================

  describe('Shift Handover Lifecycle', () => {
    it('5. GET /api/v1/hospital/mod/handover/draft - compiles live shift operational briefing draft', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/handover/draft')
        .set('Authorization', `Bearer ${modTokenOutgoing}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('shift');
      expect(res.body.data.shift.id).toBe(outgoingShiftId);
      expect(res.body.data).toHaveProperty('operational_snapshot');
      expect(res.body.data).toHaveProperty('special_patients_on_watch');
    });

    it('6. POST /api/v1/hospital/mod/handover/submit - outgoing MOD submits shift handover', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/handover/submit')
        .set('Authorization', `Bearer ${modTokenOutgoing}`)
        .send({
          toUserId: modUserIncoming.id,
          notes: 'Night shift handed over. Code Blue in ICU resolved, oxygen pressure normal after task #1.',
          keyIssues: ['Oxygen line monitored in ICU', '1 MLC intimation sent to local police'],
          criticalFollowups: [
            {
              item: 'Check secondary oxygen line gauge reading with biomedical engineer at 09:00',
              priority: 'urgent',
              area: 'ICU Ground Floor',
              deadline: '09:30 AM',
            },
          ],
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('handover_id');
      expect(res.body.data.status).toBe('pending');
      expect(res.body.data.ack_due_at).toBeTruthy();
      submittedHandoverId = res.body.data.handover_id;

      // Verify outgoing shift transitioned to 'handed_over'
      const shift = await prisma.modShift.findUnique({
        where: { id: outgoingShiftId },
      });
      expect(shift?.status).toBe('handed_over');
      expect(shift?.outgoingHandoverId).toBe(submittedHandoverId);

      // Verify log entry created
      const handoverLog = await prisma.modLogEntry.findFirst({
        where: { hospitalId, entryType: 'handover', linkedId: submittedHandoverId },
      });
      expect(handoverLog).toBeTruthy();
    });

    it('7. GET /api/v1/hospital/mod/handover - lists shift handovers', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/handover')
        .set('Authorization', `Bearer ${modTokenOutgoing}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
      const found = res.body.data.items.find((h: any) => h.id === submittedHandoverId);
      expect(found).toBeTruthy();
      expect(found.status).toBe('pending');
    });

    it('8. GET /api/v1/hospital/mod/handover/:id - retrieves full handover dossier', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/handover/${submittedHandoverId}`)
        .set('Authorization', `Bearer ${modTokenIncoming}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(submittedHandoverId);
      expect(res.body.data.from_user.name).toBe('MOD Outgoing Officer');
      expect(res.body.data.content.briefing_notes).toContain('Night shift handed over');
    });

    it('9. GET /api/v1/hospital/mod/handover/:id/pdf - generates printable shift handover dossier PDF', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/handover/${submittedHandoverId}/pdf`)
        .set('Authorization', `Bearer ${modTokenIncoming}`)
        .expect(200);

      expect(res.header['content-type']).toContain('application/pdf');
      expect(res.body).toBeInstanceOf(Buffer);
      expect(res.body.length).toBeGreaterThan(100);
    });

    it('10. POST /api/v1/hospital/mod/handover/:id/acknowledge - incoming MOD accepts shift handover', async () => {
      // First, create published roster & shift for incoming MOD so they have an active shift
      const now = new Date();
      const dutyDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      const startsAt = now;
      const endsAt = new Date(now.getTime() + 8 * 3600 * 1000);

      await prisma.dutyRoster.create({
        data: {
          hospitalId,
          userId: modUserIncoming.id,
          roleGroup: 'mod',
          shiftName: 'Morning Shift Phase 7',
          startsAt,
          endsAt,
          dutyDate,
          areaType: 'mod',
          dutyKind: 'shift',
          status: 'published',
          publishedAt: startsAt,
          publishedBy: modUserIncoming.id,
        },
      });

      invalidateModOnDutyCache(hospitalId);

      const inShiftRes = await request(app)
        .post('/api/v1/hospital/mod/shift/start')
        .set('Authorization', `Bearer ${modTokenIncoming}`)
        .send({ handoverNotes: 'Incoming morning shift taking over' })
        .expect(200);

      incomingShiftId = inShiftRes.body.data.id;

      // Acknowledge handover
      const res = await request(app)
        .post(`/api/v1/hospital/mod/handover/${submittedHandoverId}/acknowledge`)
        .set('Authorization', `Bearer ${modTokenIncoming}`)
        .send({ notes: 'Handover accepted. All points reviewed and verified.' })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('acknowledged');
      expect(res.body.data.acknowledged_by.id).toBe(modUserIncoming.id);

      // Verify outgoing shift is closed
      const outShift = await prisma.modShift.findUnique({
        where: { id: outgoingShiftId },
      });
      expect(outShift?.status).toBe('closed');

      // Verify incoming shift linked incomingHandoverId
      const inShift = await prisma.modShift.findUnique({
        where: { id: incomingShiftId },
      });
      expect(inShift?.incomingHandoverId).toBe(submittedHandoverId);
    });

    it('11. POST /api/v1/hospital/mod/handover/:id/acknowledge - rejects duplicate acknowledgment with 409', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/handover/${submittedHandoverId}/acknowledge`)
        .set('Authorization', `Bearer ${modTokenIncoming}`)
        .send({ notes: 'Trying again' })
        .expect(409);

      expect(res.body.code).toBe('ALREADY_ACKNOWLEDGED');
    });
  });

  // ==========================================
  // SECTION 3: OPERATIONAL REPORTS & MORNING SUMMARY
  // ==========================================

  describe('Operational Reports & Morning Executive Summary', () => {
    it('12. GET /api/v1/hospital/mod/reports/morning-summary - compiles 00:00 to 08:00 executive summary metrics', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/reports/morning-summary')
        .set('Authorization', `Bearer ${modTokenIncoming}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('census_and_bed_status');
      expect(res.body.data).toHaveProperty('clinical_movement');
      expect(res.body.data).toHaveProperty('emergencies_and_modes');
      expect(res.body.data).toHaveProperty('operational_governance');
      expect(res.body.data.census_and_bed_status).toHaveProperty('occupancy_percent');
    });

    it('13. GET /api/v1/hospital/mod/reports/morning-summary/pdf - generates printable morning executive briefing PDF', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/reports/morning-summary/pdf')
        .set('Authorization', `Bearer ${modTokenIncoming}`)
        .expect(200);

      expect(res.header['content-type']).toContain('application/pdf');
      expect(res.header['content-disposition']).toContain('attachment');
      expect(res.body).toBeInstanceOf(Buffer);
      expect(res.body.length).toBeGreaterThan(100);
    });
  });

  // ==========================================
  // SECTION 4: SCHEDULED BACKGROUND JOBS
  // ==========================================

  describe('Scheduled Background Jobs (node-cron)', () => {
    it('14. runModMorningSummaryJob - compiles morning summaries and notifies leadership', async () => {
      const result = await runModMorningSummaryJob();
      expect(result).toHaveProperty('summaries_compiled');
      expect(result.summaries_compiled).toBeGreaterThanOrEqual(1);

      // Verify notification created
      const notif = await prisma.notification.findFirst({
        where: { hospitalId, type: 'mod_morning_summary_ready' },
      });
      expect(notif).toBeTruthy();
      expect(notif?.title).toContain('Morning Executive Summary Ready');
    });

    it('15. runModHandoverTimeoutChecker - escalates unacknowledged handovers past 30-min SLA', async () => {
      // Create a stale pending handover with ackDueAt in the past
      const staleHandover = await prisma.handover.create({
        data: {
          hospitalId,
          scope: 'mod_shift',
          fromUserId: modUserOutgoing.id,
          toUserId: modUserIncoming.id,
          status: 'pending',
          ackDueAt: new Date(Date.now() - 45 * 60 * 1000), // 45 mins ago
          content: { test: true },
        },
      });

      const result = await runModHandoverTimeoutChecker();
      expect(result.handovers_escalated).toBeGreaterThanOrEqual(1);

      // Verify handover transitioned to 'escalated'
      const reloaded = await prisma.handover.findUnique({
        where: { id: staleHandover.id },
      });
      expect(reloaded?.status).toBe('escalated');

      // Verify escalation notification was created
      const notif = await prisma.notification.findFirst({
        where: { hospitalId, type: 'mod_handover_timeout_escalation' },
      });
      expect(notif).toBeTruthy();
    });

    it('16. runModDiversionExpiryChecker - auto-expires ambulance diversion exceeding 4-hour statutory ceiling', async () => {
      // Create an active diversion log entry started 5 hours ago
      const fiveHoursAgo = new Date(Date.now() - 5 * 3600 * 1000);
      const staleDiversion = await prisma.modLogEntry.create({
        data: {
          hospitalId,
          entryType: 'diversion',
          status: 'active',
          startedAt: fiveHoursAgo,
          title: 'Ambulance Diversion - ICU Full',
          description: 'Diversion active past 4-hour ceiling',
          details: { reason: 'Full ICU' },
          createdBy: modUserOutgoing.id,
        },
      });

      const result = await runModDiversionExpiryChecker();
      expect(result.diversions_expired).toBeGreaterThanOrEqual(1);

      // Verify diversion was marked done and auto-expired
      const reloaded = await prisma.modLogEntry.findUnique({
        where: { id: staleDiversion.id },
      });
      expect(reloaded?.status).toBe('done');
      expect(reloaded?.outcome).toBe('auto_expired');
      expect((reloaded?.details as any)?.auto_expired).toBe(true);
    });

    it('17. runModRoundReminderChecker - sends round due reminder notifications to active MOD', async () => {
      const result = await runModRoundReminderChecker();
      expect(result.reminders_sent).toBeGreaterThanOrEqual(1);

      const notif = await prisma.notification.findFirst({
        where: { hospitalId, type: 'mod_round_due_reminder' },
      });
      expect(notif).toBeTruthy();
      expect(notif?.title).toContain('Inspection Round Scheduled');
    });
  });

  // ==========================================
  // SECTION 5: ACCESS CONTROL & ROUTE ALIASES
  // ==========================================

  describe('Access Control & Route Aliases', () => {
    it('18. Enforces 403 NOT_MOD_ON_DUTY on handover submit when caller is not on duty, and FORBIDDEN for non-MOD role', async () => {
      // Non-duty MOD officer -> NOT_MOD_ON_DUTY
      const resNonDuty = await request(app)
        .post('/api/v1/hospital/mod/handover/submit')
        .set('Authorization', `Bearer ${nonDutyModToken}`)
        .send({
          notes: 'Non-duty handover submit attempt',
          keyIssues: [],
          criticalFollowups: [],
        });
      expect(resNonDuty.status).toBe(403);
      expect(resNonDuty.body.code).toBe('NOT_MOD_ON_DUTY');

      // Doctor without MOD permission -> FORBIDDEN
      const resForbidden = await request(app)
        .post('/api/v1/hospital/mod/handover/submit')
        .set('Authorization', `Bearer ${nonModToken}`)
        .send({
          notes: 'Doctor handover submit attempt',
          keyIssues: [],
          criticalFollowups: [],
        });
      expect(resForbidden.status).toBe(403);
      expect(resForbidden.body.code).toBe('FORBIDDEN');
    });

    it('19. Enforces 403 FORBIDDEN on log & reports read endpoints for non-MOD role', async () => {
      const logRes = await request(app)
        .get('/api/v1/hospital/mod/log')
        .set('Authorization', `Bearer ${nonModToken}`);
      expect(logRes.status).toBe(403);
      expect(logRes.body.code).toBe('FORBIDDEN');

      const repRes = await request(app)
        .get('/api/v1/hospital/mod/reports/morning-summary')
        .set('Authorization', `Bearer ${nonModToken}`);
      expect(repRes.status).toBe(403);
      expect(repRes.body.code).toBe('FORBIDDEN');
    });

    it('20. Verifies route aliases for morning summary (/summary/morning, /reports/morning, /summary/morning/pdf)', async () => {
      // 1. Summary alias via /summary/morning
      const summaryRes = await request(app)
        .get('/api/v1/hospital/mod/summary/morning')
        .set('Authorization', `Bearer ${modTokenIncoming}`)
        .expect(200);
      expect(summaryRes.body.success).toBe(true);
      expect(summaryRes.body.data).toHaveProperty('census_and_bed_status');

      // 2. Summary alias via /reports/morning
      const reportsRes = await request(app)
        .get('/api/v1/hospital/mod/reports/morning')
        .set('Authorization', `Bearer ${modTokenIncoming}`)
        .expect(200);
      expect(reportsRes.body.success).toBe(true);
      expect(reportsRes.body.data).toHaveProperty('census_and_bed_status');

      // 3. Summary PDF alias via /summary/morning/pdf
      const pdfRes = await request(app)
        .get('/api/v1/hospital/mod/summary/morning/pdf')
        .set('Authorization', `Bearer ${modTokenIncoming}`)
        .expect(200);
      expect(pdfRes.header['content-type']).toContain('application/pdf');
    });
  });
});
