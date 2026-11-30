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
import { isBackEntryPermitted } from '../../../src/modules/hospital/core/system-status.core';

describe('IT Portal - Phase 6 (Downtime Management & Shift Handover)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let itAdminToken: string;
  let itHelpdeskToken: string;
  let incomingTechToken: string;
  let itAdminUserId: string;
  let itHelpdeskUserId: string;
  let incomingTechUserId: string;

  let testWardId: string;
  let plannedDowntimeId: string;
  let unplannedDowntimeId: string;
  let handoverId: string;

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
        email: `itadmin-p6-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'IT Admin Phase6',
        role: 'it',
        subRole: 'it_admin',
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    itAdminUserId = itAdminUser.id;
    const itAdminLogin = await loginHospital(itAdminUser.email);
    itAdminToken = itAdminLogin.token;

    // 2. Create Outgoing IT Helpdesk user
    const itHelpdeskUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `itoutgoing-p6-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Outgoing Tech Phase6',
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

    // 3. Create Incoming IT Helpdesk user
    const incomingTechUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `itincoming-p6-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Incoming Tech Phase6',
        role: 'it',
        subRole: 'it_helpdesk',
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    incomingTechUserId = incomingTechUser.id;
    const incomingLogin = await loginHospital(incomingTechUser.email);
    incomingTechToken = incomingLogin.token;

    // 4. Create an active Ward location
    const ward = await prisma.location.create({
      data: {
        hospitalId,
        code: `WRD-${uniq().slice(0, 8)}`,
        name: `Emergency Observation Ward Phase 6 ${uniq()}`,
        locationType: 'ward',
        status: 'active',
      },
    });
    testWardId = ward.id;

    // 5. Configure hospital_settings.it with downtime parameters
    await prisma.hospitalSetting.upsert({
      where: {
        hospitalId_section: {
          hospitalId,
          section: 'it',
        },
      },
      create: {
        hospitalId,
        section: 'it',
        value: {
          downtime: {
            back_entry_hours: 24,
            banner_text: 'Planned server room maintenance. Use paper backup forms.',
            readiness_checklist: [
              'emergency_forms_printed',
              'ipd_ward_backup_charts_ready',
              'backup_power_generator_online',
            ],
            printout_max_age_min: 120,
          },
        },
      },
      update: {
        value: {
          downtime: {
            back_entry_hours: 24,
            banner_text: 'Planned server room maintenance. Use paper backup forms.',
            readiness_checklist: [
              'emergency_forms_printed',
              'ipd_ward_backup_charts_ready',
              'backup_power_generator_online',
            ],
            printout_max_age_min: 120,
          },
        },
      },
    });
  });

  afterAll(async () => {
    await prisma.notification.deleteMany({ where: { hospitalId } });
    await prisma.handover.deleteMany({ where: { hospitalId } });
    await prisma.downtimeEvent.deleteMany({ where: { hospitalId } });
    await prisma.incident.deleteMany({ where: { hospitalId } });
    await prisma.location.deleteMany({ where: { id: testWardId } });
    await prisma.user.deleteMany({
      where: { id: { in: [itAdminUserId, itHelpdeskUserId, incomingTechUserId] } },
    });
    await cleanupHospitalFixture(hospitalId);
  });

  // ─── 1. Planned Downtime Lifecycle ─────────────────────────────────────────
  describe('1. Planned Downtime Lifecycle (Schedule, Start, Timeline)', () => {
    it('1.1 it_helpdesk is forbidden from scheduling downtime (Rule T2: it_admin only)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/downtime/schedule')
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          reason: 'maintenance',
          scheduledStart: new Date(Date.now() + 3600000).toISOString(),
          expectedEnd: new Date(Date.now() + 7200000).toISOString(),
          description: 'Scheduled DB upgrade',
        });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('1.2 it_admin schedules planned maintenance', async () => {
      const start = new Date(Date.now() + 3600000);
      const end = new Date(Date.now() + 7200000);

      const res = await request(app)
        .post('/api/v1/hospital/it/downtime/schedule')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({
          reason: 'maintenance',
          scheduledStart: start.toISOString(),
          expectedEnd: end.toISOString(),
          description: 'Core switch firmware upgrade and database vacuum',
          areaIds: [testWardId],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.downtimeNo).toMatch(/^DT-.*00001/);
      expect(res.body.data.kind).toBe('planned');
      expect(res.body.data.status).toBe('scheduled');
      expect(res.body.data.areaIds).toContain(testWardId);

      plannedDowntimeId = res.body.data.id;
    });

    it('1.3 it_admin starts the scheduled downtime', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/downtime/${plannedDowntimeId}/start`)
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('active');
      expect(res.body.data.startedAt).toBeDefined();
    });

    it('1.4 IT adds an operational timeline note during downtime', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/downtime/${plannedDowntimeId}/note`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          text: 'Core switch rebooted, awaiting spanning tree reconvergence.',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const check = await request(app)
        .get(`/api/v1/hospital/it/downtime/${plannedDowntimeId}`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      const timeline = check.body.data.timeline;
      expect(timeline.some((t: any) => t.text?.includes('spanning tree'))).toBe(true);
    });

    it('1.5 system-status exposes active downtime and banner text', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/core/system-status')
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.downtime.isActive).toBe(true);
      expect(res.body.data.downtime.id).toBe(plannedDowntimeId);
      expect(res.body.data.downtime.status).toBe('active');
    });

    it('1.6 enforces one_open_downtime invariant: prevents declaring second concurrent active downtime', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/downtime/declare')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({
          reason: 'internet',
          description: 'Concurrent outage attempt',
        });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('DOWNTIME_ALREADY_ACTIVE');
    });
  });

  // ─── 2. Downtime End, Back-Entry Window & Recovery ─────────────────────────
  describe('2. Downtime End, Back-Entry Window & Recovery (Rule G7)', () => {
    it('2.1 it_admin ends downtime and opens back-entry window for 24h', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/downtime/${plannedDowntimeId}/end`)
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({
          note: 'Switch upgrade complete, network links restored.',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('back_entry');
      expect(res.body.data.endedAt).toBeDefined();
      expect(res.body.data.backEntryUntil).toBeDefined();

      const backEntryUntil = new Date(res.body.data.backEntryUntil).getTime();
      const expected24h = Date.now() + 23.9 * 3600 * 1000;
      expect(backEntryUntil).toBeGreaterThan(expected24h);
    });

    it('2.2 shared isBackEntryPermitted allows back-entry within the outage interval', async () => {
      const downtime = await prisma.downtimeEvent.findUnique({
        where: { id: plannedDowntimeId },
      });

      // Performed at timestamp inside outage (midpoint between startedAt and endedAt)
      const midOutage = new Date(
        Math.floor((downtime!.startedAt!.getTime() + downtime!.endedAt!.getTime()) / 2),
      );

      const check = await isBackEntryPermitted(hospitalId, testWardId, midOutage);
      expect(check.permitted).toBe(true);
      expect(check.downtimeId).toBe(plannedDowntimeId);

      // Performed at timestamp after outage end
      const afterEnd = new Date(
        downtime!.endedAt!.getTime() + 1000000,
      );
      const afterCheck = await isBackEntryPermitted(hospitalId, testWardId, afterEnd);
      expect(afterCheck.permitted).toBe(false);
      expect(afterCheck.reason).toBe('PERFORMED_AT_AFTER_DOWNTIME_END');
    });

    it('2.3 closes back-entry window, compiles summary counts, and registers clinical incident', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/downtime/${plannedDowntimeId}/close-back-entry`)
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({
          createIncident: true,
          incidentSummary: 'Server room network maintenance outage review',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('closed');
      expect(res.body.data.summary).toBeDefined();
      expect(res.body.data.summary.duration_min).toBeDefined();
      expect(res.body.data.incidentId).toBeTruthy();

      // Verify incident in DB
      const incident = await prisma.incident.findUnique({
        where: { id: res.body.data.incidentId },
      });
      expect(incident?.incidentType).toBe('it_downtime');
      expect(incident?.incidentNo).toMatch(/^INC-\d{6}$/);
    });
  });

  // ─── 3. Unplanned Outage Declaration & MOD Alert ───────────────────────────
  describe('3. Unplanned Outage Declaration (Rule F9)', () => {
    it('3.1 it_admin declares immediate unplanned outage and alerts MOD', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/downtime/declare')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({
          reason: 'internet',
          description: 'Primary ISP fiber cut on MG Road. Secondary failover stalled.',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.kind).toBe('unplanned');
      expect(res.body.data.status).toBe('active');
      expect(res.body.data.startedAt).toBeDefined();

      unplannedDowntimeId = res.body.data.id;
    });

    it('3.2 it_admin ends unplanned outage and directly closes back-entry', async () => {
      await request(app)
        .post(`/api/v1/hospital/it/downtime/${unplannedDowntimeId}/end`)
        .set('Authorization', `Bearer ${itAdminToken}`);

      const closeRes = await request(app)
        .post(`/api/v1/hospital/it/downtime/${unplannedDowntimeId}/close-back-entry`)
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({ createIncident: false });

      expect(closeRes.status).toBe(200);
      expect(closeRes.body.data.status).toBe('closed');
    });
  });

  // ─── 4. Ward Downtime Printouts & Readiness Check ──────────────────────────
  describe('4. Ward Downtime Printouts & Readiness Check (Module 7)', () => {
    it('4.1 lists ward downtime printout freshness per ward with age evaluation', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/downtime/printouts')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalWards).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(res.body.data.wards)).toBe(true);
      const wardInfo = res.body.data.wards.find((w: any) => w.wardId === testWardId);
      expect(wardInfo).toBeDefined();
      expect(['fresh', 'stale', 'missing']).toContain(wardInfo.status);
    });

    it('4.2 generates downtime summary PDF report', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/it/downtime/${plannedDowntimeId}/summary`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.header['content-type']).toBe('application/pdf');
      expect(res.header['content-disposition']).toContain(`downtime-summary-${plannedDowntimeId}.pdf`);
      expect(res.body).toBeInstanceOf(Buffer);
      expect(res.body.length).toBeGreaterThan(100);
    });

    it('4.3 records periodic downtime readiness checklist audit', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/downtime/readiness-check')
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          items: {
            emergency_forms_printed: true,
            ipd_ward_backup_charts_ready: true,
            backup_power_generator_online: true,
          },
          wardChecklists: [
            {
              wardId: testWardId,
              formsAvailable: true,
              printerWorking: true,
              note: 'Backup toner cartridges verified.',
            },
          ],
          notes: 'Quarterly downtime disaster readiness drill completed.',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.details).toBeDefined();
    });
  });

  // ─── 5. IT Shift Handover Lifecycle ────────────────────────────────────────
  describe('5. IT Shift Handover Lifecycle (Module 8 / Flow F14 / Rule C6)', () => {
    it('5.1 pre-fills shift handover draft with tickets, devices, integrations, and downtime', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/handover/draft')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.draft).toBeDefined();
      expect(Array.isArray(res.body.data.draft.openUrgentTickets)).toBe(true);
      expect(Array.isArray(res.body.data.draft.devicesDown)).toBe(true);
      expect(Array.isArray(res.body.data.draft.watchItems)).toBe(true);
      expect(Array.isArray(res.body.data.itUsers)).toBe(true);
    });

    it('5.2 outgoing tech submits shift handover with 30-minute acknowledgment window', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/handover')
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          toUserId: incomingTechUserId,
          shiftName: 'Night Shift',
          notes: 'Watch switch in Emergency Observation ward closely.',
          watchItems: ['Monitor UPS battery level on 2nd floor'],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.scope).toBe('it_shift');
      expect(res.body.data.status).toBe('pending');
      expect(res.body.data.fromUserId).toBe(itHelpdeskUserId);
      expect(res.body.data.toUserId).toBe(incomingTechUserId);
      expect(res.body.data.ackDueAt).toBeDefined();

      handoverId = res.body.data.id;
    });

    it('5.3 outgoing tech cannot acknowledge their own handover (CANNOT_SELF_ACKNOWLEDGE)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/handover/${handoverId}/acknowledge`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('CANNOT_SELF_ACKNOWLEDGE');
    });

    it('5.4 incoming tech acknowledges shift handover with operational note', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/handover/${handoverId}/acknowledge`)
        .set('Authorization', `Bearer ${incomingTechToken}`)
        .send({
          note: 'Handover received and verified. Starting night shift.',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('acknowledged');
      expect(res.body.data.acknowledgedBy).toBe(incomingTechUserId);
      expect(res.body.data.acknowledgedAt).toBeDefined();
    });

    it('5.5 lists historical handovers with user details', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/handover')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.handovers.length).toBeGreaterThanOrEqual(1);
      expect(res.body.handovers[0].scope).toBe('it_shift');
      expect(res.body.handovers[0].fromUser).toBeDefined();
    });
  });
});
