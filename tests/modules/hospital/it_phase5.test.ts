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
import { updateTicket } from '../../../src/modules/support/support.service';
import { autoCloseResolvedTickets } from '../../../src/modules/hospital/it/tickets/tickets.service';
import { runEvaluateTicketSlas } from '../../../src/modules/hospital/it/common/itCron';

describe('IT Portal - Phase 5 (IT Tickets & Staff Self-Service)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let itAdminToken: string;
  let itHelpdeskToken: string;
  let staffToken: string;
  let otherStaffToken: string;
  let itAdminUserId: string;
  let itHelpdeskUserId: string;
  let staffUserId: string;
  let otherStaffUserId: string;

  let patientCareLocationId: string;
  let normalLocationId: string;
  let testDeviceId: string;

  let createdTicketId: string;
  let createdTicketNo: string;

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
        email: `itadmin-p5-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'IT Admin Phase5',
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

    // 2. Create IT Helpdesk user
    const itHelpdeskUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `ithelpdesk-p5-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'IT Helpdesk Phase5',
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

    // 3. Create General Staff User (e.g. Nurse/Receptionist)
    const staffUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `staff-p5-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Nurse Alice Phase5',
        role: 'nurse',
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    staffUserId = staffUser.id;
    const staffLogin = await loginHospital(staffUser.email);
    staffToken = staffLogin.token;

    // 4. Create Another Staff User (for privacy/access checks)
    const otherStaffUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `staff2-p5-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Doctor Bob Phase5',
        role: 'doctor',
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    otherStaffUserId = otherStaffUser.id;
    const otherStaffLogin = await loginHospital(otherStaffUser.email);
    otherStaffToken = otherStaffLogin.token;

    // 5. Create test locations (ICU patient-care vs Backoffice normal)
    const icuLocation = await prisma.location.create({
      data: {
        hospitalId,
        code: `LOC-${uniq().slice(0, 8)}`,
        name: `ICU Ward Phase 5 ${uniq()}`,
        locationType: 'ward',
        status: 'active',
      },
    });
    patientCareLocationId = icuLocation.id;

    const officeLocation = await prisma.location.create({
      data: {
        hospitalId,
        code: `LOC-${uniq().slice(0, 8)}`,
        name: `Back Office Phase 5 ${uniq()}`,
        locationType: 'room',
        status: 'active',
      },
    });
    normalLocationId = officeLocation.id;

    // 6. Set hospital_settings.it with SLA targets and patient_care_location_ids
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
          ticket_targets: {
            urgent: { response_min: 15, resolve_min: 60 },
            high: { response_min: 30, resolve_min: 240 },
            normal: { response_min: 120, resolve_min: 720 },
            low: { response_min: 240, resolve_min: 1440 },
          },
          patient_care_location_ids: [patientCareLocationId],
          auto_close_days: 3,
        },
      },
      update: {
        value: {
          ticket_targets: {
            urgent: { response_min: 15, resolve_min: 60 },
            high: { response_min: 30, resolve_min: 240 },
            normal: { response_min: 120, resolve_min: 720 },
            low: { response_min: 240, resolve_min: 1440 },
          },
          patient_care_location_ids: [patientCareLocationId],
          auto_close_days: 3,
        },
      },
    });

    // 7. Create a hardware device for linking tests
    const device = await prisma.device.create({
      data: {
        hospitalId,
        assetTag: `AST-P5-${uniq().slice(0, 10)}`,
        name: 'ICU Label Printer 01',
        deviceType: 'label_printer',
        status: 'working',
        locationId: patientCareLocationId,
      },
    });
    testDeviceId = device.id;
  });

  afterAll(async () => {
    // Clean up created records
    await prisma.notification.deleteMany({ where: { hospitalId } });
    await prisma.task.deleteMany({ where: { hospitalId } });
    await prisma.supportTicket.deleteMany({ where: { hospitalId } });
    await prisma.device.deleteMany({ where: { hospitalId } });
    await prisma.location.deleteMany({
      where: { id: { in: [patientCareLocationId, normalLocationId] } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [itAdminUserId, itHelpdeskUserId, staffUserId, otherStaffUserId] } },
    });
    await cleanupHospitalFixture(hospitalId);
  });

  // ─── 1. Staff Self-Service Ticket Creation ─────────────────────────────────
  describe('1. Staff Self-Service Ticket Creation (/api/v1/hospital/me/it/tickets)', () => {
    it('1.1 allows any active staff user to create a ticket with normal priority in standard areas', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/me/it/tickets')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          category: 'computer',
          title: 'Workstation monitor flickering',
          description: 'Screen goes black periodically in back office',
          locationId: normalLocationId,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeDefined();
      expect(res.body.data.taskNo).toMatch(/^IT-\d{6}$/);
      expect(res.body.data.category).toBe('computer');
      expect(res.body.data.priority).toBe('normal');
      expect(res.body.data.status).toBe('pending');
      expect(res.body.data.raisedBy).toBe(staffUserId);

      // Verify SLA targets calculated
      expect(res.body.data.responseDueAt).toBeDefined();
      const responseDue = new Date(res.body.data.responseDueAt).getTime();
      const expectedMinResponse = Date.now() + 115 * 60 * 1000;
      expect(responseDue).toBeGreaterThan(expectedMinResponse);

      createdTicketId = res.body.data.id;
      createdTicketNo = res.body.data.taskNo;
    });

    it('1.2 automatically forces priority to urgent when location is in patient_care_location_ids', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/me/it/tickets')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          category: 'printer',
          title: 'Wristband printer jammed in ICU',
          description: 'Cannot admit emergency patients due to wristband printer failure',
          locationId: patientCareLocationId,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.priority).toBe('urgent');

      // Urgent SLA: 15 minutes response
      const responseDue = new Date(res.body.data.responseDueAt).getTime();
      const expectedUrgentWindow = Date.now() + 16 * 60 * 1000;
      expect(responseDue).toBeLessThanOrEqual(expectedUrgentWindow);
    });

    it('1.3 allows IT staff to create tickets with explicitly chosen priority via /api/v1/hospital/it/tickets', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/tickets')
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          category: 'network',
          title: 'Switch replacement scheduled',
          description: 'Core switch firmware upgrade and port audit',
          priority: 'high',
          locationId: normalLocationId,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.priority).toBe('high');
      expect(res.body.data.category).toBe('network');
    });
  });

  // ─── 2. IT Helpdesk Queue & Search ─────────────────────────────────────────
  describe('2. IT Queue & Analytical Counters (/api/v1/hospital/it/tickets)', () => {
    it('2.1 lists tickets with analytical counters (total, openCount, urgentCount)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/tickets')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.tickets)).toBe(true);
      expect(res.body.tickets.length).toBeGreaterThanOrEqual(3);
      expect(res.body.meta).toBeDefined();
      expect(res.body.meta.openCount).toBeGreaterThanOrEqual(3);
      expect(res.body.meta.urgentCount).toBeGreaterThanOrEqual(1);
    });

    it('2.2 supports filtering by status, priority, and category', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/tickets?priority=urgent&category=printer')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.tickets.length).toBeGreaterThanOrEqual(1);
      expect(res.body.tickets[0].priority).toBe('urgent');
      expect(res.body.tickets[0].category).toBe('printer');
    });

    it('2.3 supports searching by ticket number or title keyword via q param', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/it/tickets?q=${createdTicketNo}`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.tickets.length).toBe(1);
      expect(res.body.tickets[0].taskNo).toBe(createdTicketNo);
    });
  });

  // ─── 3. Scoping & Privacy Enforcement (Rule G1 / C5) ───────────────────────
  describe('3. Privacy & Self-Service Scoping', () => {
    it('3.1 staff member only sees tickets they created in self-service list', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/me/it/tickets')
        .set('Authorization', `Bearer ${otherStaffToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      // Other staff member has raised 0 tickets so far
      expect(res.body.tickets.length).toBe(0);
    });

    it('3.2 staff member cannot view details of a ticket raised by another user', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/me/it/tickets/${createdTicketId}`)
        .set('Authorization', `Bearer ${otherStaffToken}`);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('3.3 raiser can view their own ticket details and visible thread', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/me/it/tickets/${createdTicketId}`)
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(createdTicketId);
      expect(Array.isArray(res.body.data.thread)).toBe(true);
      expect(res.body.data.thread.length).toBeGreaterThanOrEqual(1);
    });
  });

  // ─── 4. Assignment & Device Linking ────────────────────────────────────────
  describe('4. Ticket Assignment & Device Linking', () => {
    it('4.1 helpdesk assigns ticket to an IT user and transitions status from pending to assigned', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/tickets/${createdTicketId}/assign`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({ userId: itHelpdeskUserId });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.assignedUserId).toBe(itHelpdeskUserId);
      expect(res.body.data.status).toBe('assigned');
    });

    it('4.2 links hardware device to ticket and optionally marks device down', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/tickets/${createdTicketId}/link-device`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          deviceId: testDeviceId,
          markDown: true,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.deviceId).toBe(testDeviceId);
      expect(res.body.data.markDown).toBe(true);

      // Verify device status in DB changed to 'down'
      const device = await prisma.device.findUnique({ where: { id: testDeviceId } });
      expect(device?.status).toBe('down');
      expect(device?.statusReason).toContain(`Reported down via ticket ${createdTicketNo}`);
    });
  });

  // ─── 5. Thread Comments & Visibility Shielding ─────────────────────────────
  describe('5. Two-Way Thread Comments & Privacy Shielding', () => {
    it('5.1 IT adds an internal note (visibleToRaiser: false)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/tickets/${createdTicketId}/comment`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          text: 'Internal diagnostic note: checked capacitor on GPU board, suspect driver issue.',
          visibleToRaiser: false,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('5.2 IT adds a note visible to the raiser', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/tickets/${createdTicketId}/comment`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          text: 'We are investigating your screen flickering. Please try tightening the HDMI cable.',
          visibleToRaiser: true,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('5.3 IT views ticket and sees both internal and visible comments', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/it/tickets/${createdTicketId}`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      const thread = res.body.data.thread;
      const internalNote = thread.find((m: any) => m.text?.includes('Internal diagnostic note'));
      const publicNote = thread.find((m: any) => m.text?.includes('HDMI cable'));
      expect(internalNote).toBeDefined();
      expect(publicNote).toBeDefined();
    });

    it('5.4 staff user views their ticket and internal note is stripped away', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/me/it/tickets/${createdTicketId}`)
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      const thread = res.body.data.thread;
      const internalNote = thread.find((m: any) => m.text?.includes('Internal diagnostic note'));
      const publicNote = thread.find((m: any) => m.text?.includes('HDMI cable'));
      expect(internalNote).toBeUndefined(); // STRIPPED OUT
      expect(publicNote).toBeDefined();
    });

    it('5.5 staff user adds reply via self-service portal', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/me/it/tickets/${createdTicketId}/comment`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          text: 'I tightened the cable but the screen still flashes black every 5 minutes.',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  // ─── 6. Platform Ticket Escalation & Two-Way Sync ──────────────────────────
  describe('6. Platform Ticket Escalation & Synchronisation', () => {
    let platformTicketNo: string;

    it('6.1 it_helpdesk is forbidden from escalating to platform support (Rule T2)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/tickets/${createdTicketId}/escalate-platform`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          summary: 'Graphics firmware crash on hospital terminals',
        });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('6.2 it_admin successfully escalates ticket, creates platform support ticket and sets waiting_platform', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/tickets/${createdTicketId}/escalate-platform`)
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({
          summary: 'Graphics driver crash causing screen blackout on Windows 11 terminals',
          description: 'Multiple users affected in ward workstations.',
          priority: 'high',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.platformTicket).toBeDefined();
      expect(res.body.data.platformTicket.ticketNo).toBeDefined();
      expect(res.body.data.ticket.status).toBe('waiting_platform');

      platformTicketNo = res.body.data.platformTicket.ticketNo;

      // Verify DB links
      const task = await prisma.task.findUnique({ where: { id: createdTicketId } });
      expect(task?.platformTicketId).toBe(res.body.data.platformTicket.id);
      expect(task?.status).toBe('waiting_platform');
    });

    it('6.3 when platform support resolves the support ticket, status changes propagate back to IT ticket thread', async () => {
      const task = await prisma.task.findUnique({ where: { id: createdTicketId } });
      expect(task?.platformTicketId).toBeTruthy();

      // Platform admin updates ticket to resolved
      await updateTicket(
        task!.platformTicketId!,
        { status: 'resolved' },
        fixture.adminUser.id,
      );

      // Verify IT task status and thread
      const updatedTask = await prisma.task.findUnique({ where: { id: createdTicketId } });
      expect(updatedTask?.status).toBe('in_progress'); // Moved out of waiting_platform
      const thread = updatedTask?.thread as any[];
      const syncMsg = thread.find((m) => m.text?.includes('Platform support ticket'));
      expect(syncMsg).toBeDefined();
      expect(syncMsg.text).toContain('status changed to resolved');
    });
  });

  // ─── 7. Resolve, Confirm & Auto-Close Lifecycle ────────────────────────────
  describe('7. Resolve, Confirm, Reopen & Auto-Close Lifecycle', () => {
    it('7.1 IT resolves ticket with resolution note and sets auto_close_at timer', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/tickets/${createdTicketId}/resolve`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          resolution: 'Replaced faulty HDMI adapter cable and reconfigured GPU display scaling.',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('resolved');
      expect(res.body.data.resolvedAt).toBeDefined();
      expect(res.body.data.autoCloseAt).toBeDefined();

      const autoClose = new Date(res.body.data.autoCloseAt).getTime();
      const expected3Days = Date.now() + 2.9 * 24 * 60 * 60 * 1000;
      expect(autoClose).toBeGreaterThan(expected3Days);
    });

    it('7.2 non-raiser staff member cannot confirm resolution', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/me/it/tickets/${createdTicketId}/confirm-resolved`)
        .set('Authorization', `Bearer ${otherStaffToken}`);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('7.3 ticket raiser confirms resolution and closes the ticket', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/me/it/tickets/${createdTicketId}/confirm-resolved`)
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('closed');
      expect(res.body.data.completedAt).toBeDefined();
    });

    it('7.4 IT can reopen a closed ticket when user reports recurrence', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/tickets/${createdTicketId}/reopen`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          reason: 'Flickering recurred when running high-resolution PACS viewer.',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('reopened');
      expect(res.body.data.resolvedAt).toBeNull();
      expect(res.body.data.autoCloseAt).toBeNull();
    });

    it('7.5 autoCloseResolvedTickets background job automatically closes tickets past auto_close_at', async () => {
      // Create a ticket and set status resolved with autoCloseAt in the past
      const pastTicket = await prisma.task.create({
        data: {
          hospitalId,
          taskNo: 'IT-999999',
          taskType: 'it_ticket',
          title: 'Past resolved ticket',
          status: 'resolved',
          resolvedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
          autoCloseAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000), // 1 day ago
          raisedBy: staffUserId,
        },
      });

      const { closedCount } = await autoCloseResolvedTickets(hospitalId);
      expect(closedCount).toBeGreaterThanOrEqual(1);

      const check = await prisma.task.findUnique({ where: { id: pastTicket.id } });
      expect(check?.status).toBe('closed');
      expect(check?.completedAt).toBeDefined();

      await prisma.task.delete({ where: { id: pastTicket.id } });
    });
  });

  // ─── 8. Ticket Updates, Self-Service Cancellation & Aliases ────────────────
  describe('8. Ticket Updates, Self-Service Cancellation & Aliases', () => {
    let cancelTestTicketId: string;

    beforeAll(async () => {
      // Create a ticket for cancellation tests
      const res = await request(app)
        .post('/api/v1/hospital/me/it/tickets')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          category: 'software',
          title: 'Accidental ticket submission',
          description: 'Clicked submit by mistake while testing',
          locationId: normalLocationId,
        });
      cancelTestTicketId = res.body.data.id;
    });

    it('8.1 IT updates ticket details via PATCH /it/tickets/:id (changing priority & recalculating SLA)', async () => {
      const res = await request(app)
        .patch(`/api/v1/hospital/it/tickets/${createdTicketId}`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          title: 'Workstation monitor flickering - Critical diagnostic update',
          priority: 'urgent',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toContain('Critical diagnostic update');
      expect(res.body.data.priority).toBe('urgent');
    });

    it('8.2 IT updates ticket details via PUT /it/tickets/:id', async () => {
      const res = await request(app)
        .put(`/api/v1/hospital/it/tickets/${createdTicketId}`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          category: 'computer',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.category).toBe('computer');
    });

    it('8.3 non-IT staff is forbidden from accessing /it/tickets directly (Permission boundary)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/tickets')
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('8.4 non-raiser staff cannot comment on someone else ticket via /me/it/tickets/:id/comment', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/me/it/tickets/${createdTicketId}/comment`)
        .set('Authorization', `Bearer ${otherStaffToken}`)
        .send({ text: 'Intruding into another persons ticket' });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('8.5 non-raiser staff cannot cancel someone else ticket via /me/it/tickets/:id/cancel', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/me/it/tickets/${cancelTestTicketId}/cancel`)
        .set('Authorization', `Bearer ${otherStaffToken}`)
        .send({ reason: 'Malicious cancellation attempt' });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('8.6 raiser can cancel their own pending ticket via /me/it/tickets/:id/cancel', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/me/it/tickets/${cancelTestTicketId}/cancel`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ reason: 'Issue resolved on its own after reboot' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('cancelled');
      expect(res.body.data.completedAt).toBeDefined();
    });

    it('8.7 cannot cancel an already cancelled or closed ticket', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/me/it/tickets/${cancelTestTicketId}/cancel`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ reason: 'Second cancellation' });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_STATUS');
    });

    it('8.8 supports PATCH method aliases for status, assignment, and resolution confirmation', async () => {
      // 1. PATCH status
      const statusRes = await request(app)
        .patch(`/api/v1/hospital/it/tickets/${createdTicketId}/status`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({ status: 'in_progress', note: 'Technician on-site' });
      expect(statusRes.status).toBe(200);
      expect(statusRes.body.data.status).toBe('in_progress');

      // 2. PATCH assign
      const assignRes = await request(app)
        .patch(`/api/v1/hospital/it/tickets/${createdTicketId}/assign`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({ userId: itAdminUserId });
      expect(assignRes.status).toBe(200);
      expect(assignRes.body.data.assignedUserId).toBe(itAdminUserId);

      // 3. Resolve again
      await request(app)
        .patch(`/api/v1/hospital/it/tickets/${createdTicketId}/resolve`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({ resolution: 'Final screen cable replacement complete' });

      // 4. PATCH confirm-resolved from self-service
      const confirmRes = await request(app)
        .patch(`/api/v1/hospital/me/it/tickets/${createdTicketId}/confirm-resolved`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(confirmRes.status).toBe(200);
      expect(confirmRes.body.data.status).toBe('closed');
    });
  });

  // ─── 9. Location Enriched Payloads & SLA Monitoring ────────────────────────
  describe('9. Location Enriched Payloads, Status Transitions & SLA Breach Monitoring', () => {
    let testLocationTicketId: string;

    it('9.1 returns populated location details in self-service list and ticket details', async () => {
      // 1. Create ticket tied to normalLocationId
      const createRes = await request(app)
        .post('/api/v1/hospital/me/it/tickets')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          category: 'computer',
          title: 'Location test workstation',
          description: 'Testing location payload enrichment',
          locationId: normalLocationId,
        });

      expect(createRes.status).toBe(201);
      expect(createRes.body.data.location).toBeDefined();
      expect(createRes.body.data.location.id).toBe(normalLocationId);
      testLocationTicketId = createRes.body.data.id;

      // 2. Fetch ticket details via self-service
      const detailsRes = await request(app)
        .get(`/api/v1/hospital/me/it/tickets/${testLocationTicketId}`)
        .set('Authorization', `Bearer ${staffToken}`);

      expect(detailsRes.status).toBe(200);
      expect(detailsRes.body.data.location).toBeDefined();
      expect(detailsRes.body.data.location.id).toBe(normalLocationId);

      // 3. Fetch IT queue
      const queueRes = await request(app)
        .get(`/api/v1/hospital/it/tickets?location=${normalLocationId}`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(queueRes.status).toBe(200);
      const match = queueRes.body.tickets.find((t: any) => t.id === testLocationTicketId);
      expect(match).toBeDefined();
      expect(match.location).toBeDefined();
      expect(match.location.id).toBe(normalLocationId);
    });

    it('9.2 transitioning status to resolved via /status sets resolvedAt and autoCloseAt', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/tickets/${testLocationTicketId}/status`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({ status: 'resolved', note: 'Resolved via general status transition' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('resolved');
      expect(res.body.data.resolvedAt).toBeDefined();
      expect(res.body.data.autoCloseAt).toBeDefined();
    });

    it('9.3 transitioning status to reopened via /status resets resolvedAt and autoCloseAt', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/tickets/${testLocationTicketId}/status`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({ status: 'reopened', note: 'Reopened by technician' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('reopened');
      expect(res.body.data.resolvedAt).toBeNull();
      expect(res.body.data.autoCloseAt).toBeNull();
    });

    it('9.4 runEvaluateTicketSlas background job evaluates response and resolution SLA breaches', async () => {
      // Create a ticket with responseDueAt in the past
      const breachedTicket = await prisma.task.create({
        data: {
          hospitalId,
          taskNo: 'IT-BREACH-1',
          taskType: 'it_ticket',
          title: 'SLA breach test ticket',
          status: 'pending',
          responseDueAt: new Date(Date.now() - 30 * 60 * 1000), // 30 mins ago
          dueAt: new Date(Date.now() - 10 * 60 * 1000), // 10 mins ago
          raisedBy: staffUserId,
        },
      });

      // Run SLA evaluation job
      await runEvaluateTicketSlas(hospitalId);

      // Verify breach notifications created for IT admin
      const notifications = await prisma.notification.findMany({
        where: {
          hospitalId,
          userId: itAdminUserId,
          type: 'TICKET_SLA_BREACH',
        },
      });

      expect(notifications.length).toBeGreaterThanOrEqual(1);
      const breachNotif = notifications.find((n) => n.title.includes('IT-BREACH-1'));
      expect(breachNotif).toBeDefined();

      await prisma.task.delete({ where: { id: breachedTicket.id } });
    });
  });
});


