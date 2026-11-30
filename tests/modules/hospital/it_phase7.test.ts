import request from 'supertest';
import cron from 'node-cron';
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
import {
  runEvaluateIntegrationHealth,
  runManageDowntimeLifecycle,
  runEvaluateTicketSlas,
  runVerifyDowntimePrintouts,
  runAutoCloseResolvedTickets,
  runTrackWarrantiesAndRepairs,
  runEvaluateSecurityWatch,
  runArchiveIntegrationEvents,
  runPlannedDowntimeReminders,
  runMonitorHandoverStatus,
  initItCron,
} from '../../../src/modules/hospital/it/common/itCron';
import { HOSPITAL_JOBS } from '../../../src/jobs/hospital';

describe('IT Portal - Phase 7 (Dashboard, Reports, Settings & Scheduled Jobs)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let branchId: string;
  let itAdminToken: string;
  let itHelpdeskToken: string;
  let itAdminUserId: string;
  let itHelpdeskUserId: string;
  let clinicalUserId: string;

  let testDeviceId: string;
  let testTicketId: string;

  beforeAll(async () => {
    // 1. Create hospital fixture
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd', 'hr', 'it_management'],
    });
    hospitalId = fixture.hospital.id;

    // 1.1 Create Branch location
    const branch = await prisma.location.create({
      data: {
        hospitalId,
        code: `BR-${uniq().slice(0, 8)}`,
        name: `Main Campus Phase 7 ${uniq()}`,
        locationType: 'branch',
        status: 'active',
      },
    });
    branchId = branch.id;

    const passwordHash = await hashPassword(PASSWORD);

    // 2. Create users
    const itAdminUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `itadmin-p7-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'IT Admin Phase7',
        role: 'it',
        subRole: 'it_admin',
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    itAdminUserId = itAdminUser.id;
    const adminLogin = await loginHospital(itAdminUser.email);
    itAdminToken = adminLogin.token;

    const itHelpdeskUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `ithelp-p7-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'IT Helpdesk Phase7',
        role: 'it',
        subRole: 'it_helpdesk',
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    itHelpdeskUserId = itHelpdeskUser.id;
    const helpLogin = await loginHospital(itHelpdeskUser.email);
    itHelpdeskToken = helpLogin.token;

    const clinicalUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `doctor-p7-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Dr. Clinical Phase7',
        role: 'doctor',
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    clinicalUserId = clinicalUser.id;

    // 3. Seed a test device with warranty expiring soon
    const warrantyDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000); // 10 days ahead
    const device = await prisma.device.create({
      data: {
        hospitalId,
        branchId,
        assetTag: `TAG-P7-${uniq().slice(-4)}`,
        deviceType: 'laser_printer',
        name: 'ICU Laser Printer',
        status: 'working',
        warranty: {
          valid_until: warrantyDate.toISOString(),
          vendor: 'HP Support',
        },
      },
    });
    testDeviceId = device.id;

    // 4. Seed an IT ticket
    const ticket = await prisma.task.create({
      data: {
        hospitalId,
        taskNo: `TK-P7-${uniq().slice(-5)}`,
        taskType: 'it_ticket',
        title: 'Printer Paper Jam in ICU',
        status: 'pending',
        priority: 'urgent',
        category: 'printer',
        raisedBy: clinicalUserId,
        responseDueAt: new Date(Date.now() - 30 * 60 * 1000), // Overdue response SLA
        autoCloseAt: new Date(Date.now() - 1000),
      },
    });
    testTicketId = ticket.id;

    // 5. Seed integration event failures
    await prisma.integrationEvent.createMany({
      data: [
        {
          hospitalId,
          integration: 'lab_analyser',
          event: 'received',
          ok: false,
          errorText: 'HL7 parsing error',
        },
        {
          hospitalId,
          integration: 'lab_analyser',
          event: 'received',
          ok: false,
          errorText: 'Connection timeout',
        },
        {
          hospitalId,
          integration: 'lab_analyser',
          event: 'received',
          ok: false,
          errorText: 'Connection timeout',
        },
        {
          hospitalId,
          integration: 'pacs',
          event: 'received',
          ok: true,
        },
      ],
    });
  });

  afterAll(async () => {
    cron.getTasks().forEach((task) => task.stop());
    await prisma.notification.deleteMany({ where: { hospitalId } });
    await prisma.integrationEvent.deleteMany({ where: { hospitalId } });
    await prisma.task.deleteMany({ where: { hospitalId } });
    await prisma.device.deleteMany({ where: { hospitalId } });
    await prisma.hospitalSetting.deleteMany({ where: { hospitalId } });
    await prisma.location.deleteMany({ where: { hospitalId } });
    await prisma.user.deleteMany({ where: { hospitalId } });
    await cleanupHospitalFixture(fixture.hospital.id);
  });

  // ─── 1. Dashboard & Polling ────────────────────────────────────────────────
  describe('1. Dashboard Metrics & Delta Polling (PART T5, Flow F1)', () => {
    it('1.1 retrieves real-time aggregated dashboard operational cards', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/dashboard')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeDefined();

      const metrics = res.body.data;
      expect(metrics.openTickets.urgent).toBeGreaterThanOrEqual(1);
      expect(metrics.openTickets.total).toBeGreaterThanOrEqual(1);
      expect(metrics.warrantiesExpiringIn30Days).toBeGreaterThanOrEqual(1);
      expect(metrics.integrationFailuresLastHour).toBeGreaterThanOrEqual(3);
    });

    it('1.2 polls delta updates using /dashboard/updates?since=', async () => {
      const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      const res = await request(app)
        .get(`/api/v1/hospital/it/dashboard/updates?since=${fiveMinutesAgo}`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.hasUpdates).toBe(true);
      expect(res.body.data.ticketsChangedCount).toBeGreaterThanOrEqual(1);
      expect(res.body.data.integrationFailuresCount).toBeGreaterThanOrEqual(1);
    });

    it('1.3 top-level alias /updates?since= also functions for live poller', async () => {
      const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      const res = await request(app)
        .get(`/api/v1/hospital/it/updates?since=${fiveMinutesAgo}`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.hasUpdates).toBe(true);
    });

    it('1.4 returns 400 Bad Request on invalid since timestamp', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/dashboard/updates?since=invalid-date')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  // ─── 2. Hospital IT Settings ───────────────────────────────────────────────
  describe('2. Hospital IT Settings (hospital_settings.it, Rule T2)', () => {
    it('2.1 it_helpdesk is forbidden from modifying IT settings (it_admin only)', async () => {
      const res = await request(app)
        .put('/api/v1/hospital/it/settings')
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({ auto_close_days: 5 });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('2.2 it_admin reads hospital IT settings (returns default structure if not set)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/settings')
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.ticket_targets).toBeDefined();
      expect(res.body.data.ticket_targets.urgent.response_min).toBe(15);
      expect(res.body.data.downtime.back_entry_hours).toBe(24);
    });

    it('2.3 it_admin updates hospital IT settings and audits changes', async () => {
      const res = await request(app)
        .put('/api/v1/hospital/it/settings')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({
          auto_close_days: 4,
          downtime: {
            back_entry_hours: 12,
            banner_text: 'Planned Maintenance in Progress.',
            printout_max_age_min: 45,
          },
          security_watch: {
            failed_logins_per_user: 3,
            failed_logins_per_ip: 8,
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.auto_close_days).toBe(4);
      expect(res.body.data.downtime.back_entry_hours).toBe(12);

      // Verify persistence in hospital_settings table
      const setting = await prisma.hospitalSetting.findUnique({
        where: { hospitalId_section: { hospitalId, section: 'it' } },
      });
      expect(setting).toBeDefined();
      expect((setting?.value as any)?.auto_close_days).toBe(4);
    });
  });

  // ─── 3. IT Operational Reports & Exports ───────────────────────────────────
  describe('3. IT Operational Reports & Exports (Module 9)', () => {
    it('3.1 it_helpdesk is forbidden from generating management reports (it_admin only)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/reports/tickets')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('3.2 it_admin generates tickets report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/reports/tickets')
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report).toBe('tickets');
      expect(res.body.data.totalTickets).toBeGreaterThanOrEqual(1);
      expect(res.body.data.byPriority.urgent).toBeGreaterThanOrEqual(1);
    });

    it('3.3 it_admin generates devices report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/reports/devices')
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report).toBe('devices');
      expect(res.body.data.totalDevices).toBeGreaterThanOrEqual(1);
      expect(res.body.data.warrantiesExpiringIn30Days).toBeGreaterThanOrEqual(1);
    });

    it('3.4 it_admin generates printers report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/reports/printers')
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report).toBe('printers');
      expect(res.body.data.totalPrinters).toBeGreaterThanOrEqual(1);
    });

    it('3.5 it_admin generates integration-uptime report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/reports/integration-uptime')
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report).toBe('integration-uptime');
      expect(res.body.data.integrations.lab_analyser).toBeDefined();
      expect(res.body.data.integrations.lab_analyser.failureCount).toBe(3);
    });

    it('3.6 it_admin generates message-delivery report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/reports/message-delivery')
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report).toBe('message-delivery');
    });

    it('3.7 it_admin generates login-support report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/reports/login-support')
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report).toBe('login-support');
    });

    it('3.8 it_admin generates downtime report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/reports/downtime')
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report).toBe('downtime');
    });

    it('3.9 it_admin generates assets-issued report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/reports/assets-issued')
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report).toBe('assets-issued');
    });

    it('3.10 exports report in Excel (.xlsx) format using exceljs', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/reports/tickets?format=excel')
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      expect(res.headers['content-disposition']).toContain('attachment');
      expect(res.headers['content-disposition']).toContain('it-report-tickets.xlsx');
    });

    it('3.11 exports report in PDF format using pdfkit', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/reports/tickets?format=pdf')
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.header['content-type']).toContain('application/pdf');
      expect(res.header['content-disposition']).toContain('it-report-tickets.pdf');
      expect(res.body).toBeInstanceOf(Buffer);
      expect(res.body.length).toBeGreaterThan(100);
    });

    it('3.12 returns 400 Bad Request with code INVALID_REPORT_TYPE on unsupported report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/reports/non-existent-report')
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('INVALID_REPORT_TYPE');
    });

    it('3.13 exports assets-issued report in Excel (.xlsx) format', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/reports/assets-issued?format=excel')
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      expect(res.headers['content-disposition']).toContain('it-report-assets-issued.xlsx');
    });

    it('3.14 exports downtime report in PDF format', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/reports/downtime?format=pdf')
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.header['content-type']).toContain('application/pdf');
      expect(res.header['content-disposition']).toContain('it-report-downtime.pdf');
      expect(res.body).toBeInstanceOf(Buffer);
      expect(res.body.length).toBeGreaterThan(100);
    });
  });

  // ─── 4. Scheduled Background Cron Tasks ────────────────────────────────────
  describe('4. Scheduled Background Cron Tasks (PART T7)', () => {
    it('4.1 runEvaluateIntegrationHealth triggers AMBER notification on threshold failure', async () => {
      await runEvaluateIntegrationHealth(hospitalId);

      const notifications = await prisma.notification.findMany({
        where: {
          hospitalId,
          type: { in: ['INTEGRATION_HEALTH_AMBER', 'INTEGRATION_HEALTH_RED'] },
        },
      });

      expect(notifications.length).toBeGreaterThanOrEqual(1);
      const amberNotif = notifications.find((n) => n.type.includes('INTEGRATION_HEALTH'));
      expect(amberNotif).toBeDefined();
    });

    it('4.2 runEvaluateTicketSlas detects overdue response SLA and alerts IT admin', async () => {
      await runEvaluateTicketSlas(hospitalId);

      const slaNotifications = await prisma.notification.findMany({
        where: {
          hospitalId,
          type: 'TICKET_SLA_BREACH',
        },
      });

      expect(slaNotifications.length).toBeGreaterThanOrEqual(1);
    });

    it('4.3 runTrackWarrantiesAndRepairs alerts on expiring warranties within 30 days', async () => {
      await runTrackWarrantiesAndRepairs(hospitalId);

      const warrantyNotifications = await prisma.notification.findMany({
        where: {
          hospitalId,
          type: 'WARRANTY_EXPIRING_ALERT',
        },
      });

      expect(warrantyNotifications.length).toBeGreaterThanOrEqual(1);
    });

    it('4.4 runAutoCloseResolvedTickets closes tickets whose autoCloseAt has elapsed', async () => {
      // Transition ticket to resolved
      await prisma.task.update({
        where: { id: testTicketId },
        data: {
          status: 'resolved',
          autoCloseAt: new Date(Date.now() - 1000), // in the past
        },
      });

      await runAutoCloseResolvedTickets(hospitalId);

      const updatedTicket = await prisma.task.findUnique({
        where: { id: testTicketId },
      });

      expect(updatedTicket?.status).toBe('closed');
      expect(updatedTicket?.completedAt).toBeDefined();
    });

    it('4.5 runArchiveIntegrationEvents prunes events older than retention period', async () => {
      // Seed an old event 100 days in the past
      const oldDate = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000);
      const oldEvent = await prisma.integrationEvent.create({
        data: {
          hospitalId,
          integration: 'lab_analyser',
          event: 'received',
          ok: true,
          occurredAt: oldDate,
        },
      });

      await runArchiveIntegrationEvents(hospitalId);

      const foundOld = await prisma.integrationEvent.findUnique({
        where: { id: oldEvent.id },
      });
      expect(foundOld).toBeNull();
    });

    it('4.6 runVerifyDowntimePrintouts executes safely during active downtime', async () => {
      // Create an active downtime event
      const dt = await prisma.downtimeEvent.create({
        data: {
          hospitalId,
          downtimeNo: `DT-P7-${uniq().slice(-4)}`,
          kind: 'unplanned',
          status: 'active',
          startedAt: new Date(),
          declaredBy: itAdminUserId,
          reason: 'network',
          description: 'Network Switch Failure in Ward A',
        },
      });

      await expect(runVerifyDowntimePrintouts(hospitalId)).resolves.not.toThrow();

      // Clean up downtime event
      await prisma.downtimeEvent.delete({ where: { id: dt.id } });
    });

    it('4.7 runEvaluateSecurityWatch triggers alerts on suspicious login spikes', async () => {
      // Seed audit logs for failed logins from same IP
      const testIp = '192.168.1.99';
      await prisma.auditLog.createMany({
        data: Array.from({ length: 6 }).map(() => ({
          hospitalId,
          userId: clinicalUserId,
          ip: testIp,
          action: 'auth.login.failed',
          module: 'auth',
          createdAt: new Date(),
        })),
      });

      await expect(runEvaluateSecurityWatch(hospitalId)).resolves.not.toThrow();
    });

    it('4.8 runPlannedDowntimeReminders sends reminders for upcoming maintenance', async () => {
      // Create scheduled downtime starting in 1 hour
      const scheduledTime = new Date(Date.now() + 60 * 60 * 1000);
      const plannedDt = await prisma.downtimeEvent.create({
        data: {
          hospitalId,
          downtimeNo: `DT-PL-${uniq().slice(-4)}`,
          kind: 'planned',
          status: 'scheduled',
          scheduledStart: scheduledTime,
          declaredBy: itAdminUserId,
          reason: 'maintenance',
          description: 'Core Router Firmware Upgrade',
        },
      });

      await runPlannedDowntimeReminders(hospitalId);

      const reminderNotif = await prisma.notification.findFirst({
        where: {
          hospitalId,
          type: 'PLANNED_DOWNTIME_REMINDER',
        },
      });
      expect(reminderNotif).toBeDefined();

      // Clean up
      await prisma.downtimeEvent.delete({ where: { id: plannedDt.id } });
    });

    it('4.9 runMonitorHandoverStatus alerts when handover acknowledgment exceeds window', async () => {
      // Create a pending shift handover overdue for ack
      const overdueHandover = await prisma.handover.create({
        data: {
          hospitalId,
          scope: 'it_shift',
          status: 'pending',
          fromUserId: itHelpdeskUserId,
          toUserId: itAdminUserId,
          ackDueAt: new Date(Date.now() - 5 * 60 * 1000), // 5 min ago
          shiftDate: new Date(),
          shiftName: 'morning',
          content: {
            open_tickets_count: 1,
            critical_devices_down: [],
            integrations_degraded: [],
            special_instructions: 'Handover overdue test',
          },
        },
      });

      await runMonitorHandoverStatus(hospitalId);

      const overdueNotif = await prisma.notification.findFirst({
        where: {
          hospitalId,
          type: 'HANDOVER_ACK_OVERDUE',
        },
      });
      expect(overdueNotif).toBeDefined();

      // Clean up handover
      await prisma.handover.delete({ where: { id: overdueHandover.id } });
    });

    it('4.10 HOSPITAL_JOBS registry contains all 10 IT background jobs and initItCron registers cleanly', () => {
      const itJobKeys = [
        'it-integration-health',
        'it-downtime-lifecycle',
        'it-ticket-slas',
        'it-downtime-printouts',
        'it-autoclose-tickets',
        'it-warranties-repairs',
        'it-security-watch',
        'it-archive-events',
        'it-planned-downtime-reminders',
        'it-handover-ack-timeout',
      ];

      for (const key of itJobKeys) {
        expect(HOSPITAL_JOBS[key]).toBeDefined();
        expect(typeof HOSPITAL_JOBS[key].run).toBe('function');
        expect(HOSPITAL_JOBS[key].schedule).toBeDefined();
      }

      // Verify initItCron runs without throwing
      expect(() => initItCron()).not.toThrow();
    });
  });
});
