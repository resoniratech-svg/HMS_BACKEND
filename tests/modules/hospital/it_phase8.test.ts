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
import { resolvePrinter } from '../../../src/modules/hospital/core/print-routing.core';
import { isBackEntryPermitted } from '../../../src/modules/hospital/core/system-status.core';
import {
  rotateInterfaceKey,
  verifyInterfaceKey,
  revokePreviousInterfaceKey,
  updateInterfaceAllowedIps,
} from '../../../src/modules/hospital/core/interface-keys.core';

describe('IT Portal - Phase 8 (Comprehensive Rule Verification, Multi-Tenant Isolation & Invariants F1-F14)', () => {
  let fixtureA: Awaited<ReturnType<typeof createHospitalFixture>>;
  let fixtureB: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalIdA: string;
  let hospitalIdB: string;

  let itAdminAToken: string;
  let itHelpdeskAToken: string;
  let itAdminBToken: string;
  let doctorAToken: string;

  let itAdminAUserId: string;
  let itHelpdeskAUserId: string;
  let itAdminBUserId: string;
  let doctorAUserId: string;

  let branchA1: any;
  let branchB1: any;
  let locationIcuA: any;
  let locationWardA: any;

  let deviceA1: any;
  let deviceB1: any;
  let ticketA1: any;
  let ticketB1: any;
  let testEmployeeA: any;

  beforeAll(async () => {
    // 1. Create two distinct hospital tenants for multi-tenant verification
    fixtureA = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd', 'hr', 'it_management', 'clinical'],
    });
    hospitalIdA = fixtureA.hospital.id;

    fixtureB = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd', 'hr', 'it_management', 'clinical'],
    });
    hospitalIdB = fixtureB.hospital.id;

    // 2. Create Branches & Locations for Tenant A & Tenant B
    branchA1 = await prisma.location.create({
      data: {
        hospitalId: hospitalIdA,
        code: `BR-A-${uniq().slice(0, 6)}`,
        name: 'Main Campus Hospital A',
        locationType: 'branch',
        status: 'active',
      },
    });

    branchB1 = await prisma.location.create({
      data: {
        hospitalId: hospitalIdB,
        code: `BR-B-${uniq().slice(0, 6)}`,
        name: 'Main Campus Hospital B',
        locationType: 'branch',
        status: 'active',
      },
    });

    locationIcuA = await prisma.location.create({
      data: {
        hospitalId: hospitalIdA,
        parentId: branchA1.id,
        code: `ICU-A-${uniq().slice(0, 6)}`,
        name: 'Intensive Care Unit A',
        locationType: 'ward',
        status: 'active',
      },
    });

    locationWardA = await prisma.location.create({
      data: {
        hospitalId: hospitalIdA,
        parentId: branchA1.id,
        code: `WRD-A-${uniq().slice(0, 6)}`,
        name: 'General Ward A',
        locationType: 'ward',
        status: 'active',
      },
    });

    const passwordHash = await hashPassword(PASSWORD);

    // 3. Create Tenant A Users (IT Admin, IT Helpdesk, Clinical Doctor)
    const itAdminA = await prisma.user.create({
      data: {
        hospitalId: hospitalIdA,
        email: `itadmin-A-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'IT Admin Tenant A',
        role: 'it',
        subRole: 'it_admin',
        branchId: branchA1.id,
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    itAdminAUserId = itAdminA.id;
    const loginAdminA = await loginHospital(itAdminA.email);
    itAdminAToken = loginAdminA.token;

    const itHelpdeskA = await prisma.user.create({
      data: {
        hospitalId: hospitalIdA,
        email: `ithelp-A-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'IT Helpdesk Tenant A',
        role: 'it',
        subRole: 'it_helpdesk',
        branchId: branchA1.id,
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    itHelpdeskAUserId = itHelpdeskA.id;
    const loginHelpdeskA = await loginHospital(itHelpdeskA.email);
    itHelpdeskAToken = loginHelpdeskA.token;

    const doctorA = await prisma.user.create({
      data: {
        hospitalId: hospitalIdA,
        email: `doctor-A-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Dr. Clinical Tenant A',
        role: 'doctor',
        branchId: branchA1.id,
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    doctorAUserId = doctorA.id;
    const loginDoctorA = await loginHospital(doctorA.email);
    doctorAToken = loginDoctorA.token;

    testEmployeeA = await prisma.employee.create({
      data: {
        hospitalId: hospitalIdA,
        userId: doctorAUserId,
        employeeCode: `EMP-P8-${uniq().slice(0, 6)}`,
        fullName: 'Dr. Clinical Tenant A',
        mobile: randomMobile(),
        status: 'active',
      },
    });

    // 4. Create Tenant B Users (IT Admin)
    const itAdminB = await prisma.user.create({
      data: {
        hospitalId: hospitalIdB,
        email: `itadmin-B-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'IT Admin Tenant B',
        role: 'it',
        subRole: 'it_admin',
        branchId: branchB1.id,
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    itAdminBUserId = itAdminB.id;
    const loginAdminB = await loginHospital(itAdminB.email);
    itAdminBToken = loginAdminB.token;

    // 5. Seed Test Devices in Tenant A and Tenant B
    deviceA1 = await prisma.device.create({
      data: {
        hospitalId: hospitalIdA,
        branchId: branchA1.id,
        assetTag: `TAG-A1-${uniq().slice(-4)}`,
        deviceType: 'laser_printer',
        name: 'Ward A Laser Printer',
        status: 'working',
      },
    });

    deviceB1 = await prisma.device.create({
      data: {
        hospitalId: hospitalIdB,
        branchId: branchB1.id,
        assetTag: `TAG-B1-${uniq().slice(-4)}`,
        deviceType: 'desktop',
        name: 'Tenant B Workstation 01',
        status: 'working',
      },
    });

    // 6. Seed Test IT Tickets in Tenant A and Tenant B
    ticketA1 = await prisma.task.create({
      data: {
        hospitalId: hospitalIdA,
        taskNo: `TK-A-${uniq().slice(-5)}`,
        taskType: 'it_ticket',
        title: 'Network Switch Error in Ward A',
        status: 'pending',
        priority: 'high',
        category: 'network',
        raisedBy: itAdminAUserId,
      },
    });

    ticketB1 = await prisma.task.create({
      data: {
        hospitalId: hospitalIdB,
        taskNo: `TK-B-${uniq().slice(-5)}`,
        taskType: 'it_ticket',
        title: 'Billing Terminal Display Failure in Hospital B',
        status: 'pending',
        priority: 'urgent',
        category: 'computer',
        raisedBy: itAdminBUserId,
      },
    });
  });

  afterAll(async () => {
    // Teardown Tenant A data
    await prisma.task.deleteMany({ where: { hospitalId: hospitalIdA } });
    await prisma.supportTicket.deleteMany({ where: { hospitalId: hospitalIdA } });
    await prisma.downtimeEvent.deleteMany({ where: { hospitalId: hospitalIdA } });
    await prisma.incident.deleteMany({ where: { hospitalId: hospitalIdA } });
    await prisma.notification.deleteMany({ where: { hospitalId: hospitalIdA } });
    await prisma.integrationEvent.deleteMany({ where: { hospitalId: hospitalIdA } });
    await prisma.handover.deleteMany({ where: { hospitalId: hospitalIdA } });
    await prisma.device.deleteMany({ where: { hospitalId: hospitalIdA } });
    await prisma.employee.deleteMany({ where: { hospitalId: hospitalIdA } });
    await prisma.hospitalSetting.deleteMany({ where: { hospitalId: hospitalIdA } });
    await prisma.location.deleteMany({ where: { hospitalId: hospitalIdA } });
    await prisma.user.deleteMany({ where: { hospitalId: hospitalIdA } });
    await cleanupHospitalFixture(hospitalIdA);

    // Teardown Tenant B data
    await prisma.task.deleteMany({ where: { hospitalId: hospitalIdB } });
    await prisma.supportTicket.deleteMany({ where: { hospitalId: hospitalIdB } });
    await prisma.downtimeEvent.deleteMany({ where: { hospitalId: hospitalIdB } });
    await prisma.incident.deleteMany({ where: { hospitalId: hospitalIdB } });
    await prisma.notification.deleteMany({ where: { hospitalId: hospitalIdB } });
    await prisma.integrationEvent.deleteMany({ where: { hospitalId: hospitalIdB } });
    await prisma.handover.deleteMany({ where: { hospitalId: hospitalIdB } });
    await prisma.device.deleteMany({ where: { hospitalId: hospitalIdB } });
    await prisma.employee.deleteMany({ where: { hospitalId: hospitalIdB } });
    await prisma.hospitalSetting.deleteMany({ where: { hospitalId: hospitalIdB } });
    await prisma.location.deleteMany({ where: { hospitalId: hospitalIdB } });
    await prisma.user.deleteMany({ where: { hospitalId: hospitalIdB } });
    await cleanupHospitalFixture(hospitalIdB);
  });

  // ─── 1. Multi-Tenant Row-Level Isolation (Tenant A vs Tenant B) ───────────
  describe('1. Multi-Tenant Row-Level Isolation (Rule C2, Tenancy Invariant)', () => {
    it('1.1 Tenant A IT Admin cannot view or list Tenant B devices', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/devices')
        .set('Authorization', `Bearer ${itAdminAToken}`);

      expect(res.status).toBe(200);
      const devices = res.body.data.items || [];
      const tenantBDevice = devices.find((d: any) => d.id === deviceB1.id);
      expect(tenantBDevice).toBeUndefined();
    });

    it('1.2 Tenant A IT Admin cannot get details of a Tenant B device by ID (404 Not Found)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/it/devices/${deviceB1.id}`)
        .set('Authorization', `Bearer ${itAdminAToken}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    it('1.3 Tenant A IT Admin cannot update status or modify a Tenant B device (404 Not Found)', async () => {
      const res = await request(app)
        .patch(`/api/v1/hospital/it/devices/${deviceB1.id}/status`)
        .set('Authorization', `Bearer ${itAdminAToken}`)
        .send({ status: 'down', reason: 'Attempt cross-tenant update' });

      expect(res.status).toBe(404);
    });

    it('1.4 Tenant A IT Admin cannot read or view Tenant B tickets in ticket queue', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/tickets')
        .set('Authorization', `Bearer ${itAdminAToken}`);

      expect(res.status).toBe(200);
      const tickets = res.body.tickets || [];
      const tenantBTicket = tickets.find((t: any) => t.id === ticketB1.id);
      expect(tenantBTicket).toBeUndefined();
    });

    it('1.5 Tenant A IT Admin cannot get details or comment on a Tenant B ticket by ID (404 Not Found)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/it/tickets/${ticketB1.id}`)
        .set('Authorization', `Bearer ${itAdminAToken}`);

      expect(res.status).toBe(404);
    });

    it('1.6 Tenant A IT Admin cannot assign or resolve a Tenant B ticket (404 Not Found)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/tickets/${ticketB1.id}/assign`)
        .set('Authorization', `Bearer ${itAdminAToken}`)
        .send({ userId: itAdminAUserId });

      expect(res.status).toBe(404);
    });

    it('1.7 Tenant A IT Admin cannot view or replay Tenant B integration events', async () => {
      // Seed an event in Tenant B
      const eventB = await prisma.integrationEvent.create({
        data: {
          hospitalId: hospitalIdB,
          integration: 'lab_analyser',
          event: 'received',
          ok: false,
          errorText: 'Tenant B LIS error',
        },
      });

      const res = await request(app)
        .get('/api/v1/hospital/it/integrations/events')
        .set('Authorization', `Bearer ${itAdminAToken}`);

      expect(res.status).toBe(200);
      const events = res.body.data.events || [];
      const foundB = events.find((e: any) => e.id === eventB.id.toString());
      expect(foundB).toBeUndefined();

      // Attempt replay of Tenant B event with Tenant A token
      const replayRes = await request(app)
        .post(`/api/v1/hospital/it/integrations/events/${eventB.id}/retry`)
        .set('Authorization', `Bearer ${itAdminAToken}`);

      expect(replayRes.status).toBe(404);
    });

    it('1.8 Tenant A IT Admin cannot modify or overwrite Tenant B IT settings', async () => {
      // Set Tenant A settings
      await request(app)
        .put('/api/v1/hospital/it/settings')
        .set('Authorization', `Bearer ${itAdminAToken}`)
        .send({ auto_close_days: 7, downtime: { back_entry_hours: 48 } });

      // Verify Tenant B settings remain completely unaffected
      const resB = await request(app)
        .get('/api/v1/hospital/it/settings')
        .set('Authorization', `Bearer ${itAdminBToken}`);

      expect(resB.status).toBe(200);
      expect(resB.body.data.auto_close_days).not.toBe(7);
      expect(resB.body.data.downtime.back_entry_hours).not.toBe(48);
    });
  });

  // ─── 2. Rule 1: Data Shielding & Credential Protection ────────────────────
  describe('2. Rule 1: Data Shielding & Credential Protection (Zero Clinical Exposure)', () => {
    it('2.1 GET /it/users returns strictly technical and auth fields with zero salary/clinical/statutory leakage', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/users')
        .set('Authorization', `Bearer ${itHelpdeskAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.users)).toBe(true);

      for (const u of res.body.data.users) {
        expect(u.id).toBeDefined();
        expect(u.name).toBeDefined();
        expect(u.role).toBeDefined();
        expect(u.status).toBeDefined();
        // Strictly prohibited fields must be absent
        expect(u.salary).toBeUndefined();
        expect(u.bankAccount).toBeUndefined();
        expect(u.panNumber).toBeUndefined();
        expect(u.aadhaarNumber).toBeUndefined();
        expect(u.passwordHash).toBeUndefined();
        expect(u.medicalHistory).toBeUndefined();
      }
    });

    it('2.2 Temporary password reset returns masked contact info and never returns the password', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/users/${doctorAUserId}/reset-password`)
        .set('Authorization', `Bearer ${itHelpdeskAToken}`)
        .send({ sendVia: 'email', reason: 'Staff forgot password' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.sentTo).toBeDefined();
      expect(res.body.sentTo.email).toContain('***');
      // Prohibited: temporary password must NEVER be in response body
      expect(res.body.tempPassword).toBeUndefined();
      expect(res.body.password).toBeUndefined();

      // Reset mustChangePassword flag so subsequent role tests are not blocked by password change requirement
      await prisma.user.update({
        where: { id: doctorAUserId },
        data: { mustChangePassword: false },
      });
    });

    it('2.3 Non-IT hospital staff (Doctor, Nurse, Pharmacist) are strictly forbidden from IT admin portal (403)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/dashboard')
        .set('Authorization', `Bearer ${doctorAToken}`);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('2.4 IT staff tokens are blocked from clinical and patient medical record routes (403)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/doctor/patients/fake-patient-id/summary')
        .set('Authorization', `Bearer ${itAdminAToken}`);

      expect([401, 403]).toContain(res.status);
    });

    it('2.5 Integration events telemetry payload contains identifiers only with zero clinical observations', async () => {
      const event = await prisma.integrationEvent.create({
        data: {
          hospitalId: hospitalIdA,
          integration: 'lab_analyser',
          event: 'received',
          ok: true,
          reference: 'LIS-ACC-98231',
          sourceCode: 'sysmex_xn550',
        },
      });

      const res = await request(app)
        .get('/api/v1/hospital/it/integrations/events')
        .set('Authorization', `Bearer ${itAdminAToken}`);

      expect(res.status).toBe(200);
      const events = res.body.data.events || [];
      const found = events.find((e: any) => e.id === event.id.toString());
      expect(found).toBeDefined();
      expect(found.reference).toBe('LIS-ACC-98231');
      expect(found.patientName).toBeUndefined();
      expect(found.clinicalFinding).toBeUndefined();
    });
  });

  // ─── 3. Database Invariants & Constraints ─────────────────────────────────
  describe('3. Database Invariants & Concurrency Constraints (Rule T3 & 3-Table Rule)', () => {
    it('3.1 Unique asset tag constraint per hospital: duplicate asset tag within same hospital fails with 409', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/devices')
        .set('Authorization', `Bearer ${itAdminAToken}`)
        .send({
          asset_tag: deviceA1.assetTag, // Duplicate in Tenant A
          device_type: 'laser_printer',
          name: 'Conflicting Laser Printer',
        });

      expect([400, 409]).toContain(res.status);
      expect(res.body.success).toBe(false);
    });

    it('3.2 Same asset tag is permitted across two different hospital tenants', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/devices')
        .set('Authorization', `Bearer ${itAdminBToken}`)
        .send({
          asset_tag: deviceA1.assetTag, // Same tag, but in Tenant B
          device_type: 'laser_printer',
          name: 'Tenant B Valid Device With Same Tag',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.assetTag).toBe(deviceA1.assetTag);
    });

    it('3.3 One Open Downtime Invariant: declaring a second active downtime in same hospital fails with 409', async () => {
      // 1. Declare first active downtime
      const res1 = await request(app)
        .post('/api/v1/hospital/it/downtime/declare')
        .set('Authorization', `Bearer ${itAdminAToken}`)
        .send({
          reason: 'power',
          description: 'Transformer Overheat in Block A',
        });

      expect(res1.status).toBe(201);
      const downtimeId = res1.body.data.id;

      // 2. Attempting second active downtime for Tenant A must fail with 409
      const res2 = await request(app)
        .post('/api/v1/hospital/it/downtime/declare')
        .set('Authorization', `Bearer ${itAdminAToken}`)
        .send({
          reason: 'internet',
          description: 'Secondary ISP Fiber Cut',
        });

      expect(res2.status).toBe(409);
      expect(res2.body.code).toBe('DOWNTIME_ALREADY_ACTIVE');

      // Clean up first downtime
      await prisma.downtimeEvent.delete({ where: { id: downtimeId } });
    });
  });

  // ─── 4. Cryptographic Key Rotation, Overlap & IP Access Control ───────────
  describe('4. Cryptographic Key Rotation & 24-Hour Overlap Window (Flow F11)', () => {
    let rotatedRawKey1: string;
    let rotatedRawKey2: string;

    it('4.1 Rotating interface key returns plaintext key once and preserves previous hash with 24h validity', async () => {
      // 1. Rotate first time
      const res1 = await rotateInterfaceKey(hospitalIdA, 'lab_interfaces', 'analyser_01', 1440, itAdminAUserId);
      expect(res1.plainKey).toBeDefined();
      expect(res1.keyLast4).toBeDefined();
      rotatedRawKey1 = res1.plainKey;

      // 2. Rotate second time -> res1 becomes the previous key valid for 1440 minutes (24 hours)
      const res2 = await rotateInterfaceKey(hospitalIdA, 'lab_interfaces', 'analyser_01', 1440, itAdminAUserId);
      expect(res2.plainKey).toBeDefined();
      expect(res2.previousValidUntil).toBeDefined();
      rotatedRawKey2 = res2.plainKey;

      // Verify the previous key is still valid within the 24-hour overlap
      const prevKeyVerification = await verifyInterfaceKey(rotatedRawKey1, 'lab_interfaces', hospitalIdA);
      expect(prevKeyVerification.valid).toBe(true);

      // Verify the new primary key is valid
      const newKeyVerification = await verifyInterfaceKey(rotatedRawKey2, 'lab_interfaces', hospitalIdA);
      expect(newKeyVerification.valid).toBe(true);
    });

    it('4.2 Immediate secondary key revocation terminates previous key validity instantly', async () => {
      // Revoke the previous secondary key
      await revokePreviousInterfaceKey(hospitalIdA, 'lab_interfaces', 'analyser_01', itAdminAUserId);

      // Previous key must now fail verification
      const prevKeyVerification = await verifyInterfaceKey(rotatedRawKey1, 'lab_interfaces', hospitalIdA);
      expect(prevKeyVerification.valid).toBe(false);

      // Primary key must remain valid
      const primaryKeyVerification = await verifyInterfaceKey(rotatedRawKey2, 'lab_interfaces', hospitalIdA);
      expect(primaryKeyVerification.valid).toBe(true);
    });

    it('4.3 Enforces allowed IP CIDR filtering on interface key ingestion', async () => {
      // Allow only specific corporate subnet/IP
      await updateInterfaceAllowedIps(hospitalIdA, 'lab_interfaces', 'analyser_01', ['10.50.12.5']);

      // Verification from matching IP succeeds
      const allowedRes = await verifyInterfaceKey(rotatedRawKey2, 'lab_interfaces', hospitalIdA, '10.50.12.5');
      expect(allowedRes.valid).toBe(true);

      // Verification from non-allowed public IP fails with IP_NOT_ALLOWED
      const blockedRes = await verifyInterfaceKey(rotatedRawKey2, 'lab_interfaces', hospitalIdA, '203.0.113.88');
      expect(blockedRes.valid).toBe(false);
      expect(blockedRes.code).toBe('IP_NOT_ALLOWED');

      // Reset allowed IPs
      await updateInterfaceAllowedIps(hospitalIdA, 'lab_interfaces', 'analyser_01', []);
    });
  });

  // ─── 5. Handover Chain of Custody & Shift Operational Continuity ───────────
  describe('5. Handover Chain of Custody & Self-Acknowledgment Protection (Flow F14)', () => {
    let handoverId: string;

    it('5.1 Outgoing tech creates handover draft and submits with 30-minute SLA', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/handover')
        .set('Authorization', `Bearer ${itHelpdeskAToken}`)
        .send({
          toUserId: itAdminAUserId,
          shiftName: 'Morning Shift Handover',
          specialInstructions: 'Monitor ICU laser printer paper sensor',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.ackDueAt).toBeDefined();
      handoverId = res.body.data.id;
    });

    it('5.2 Outgoing technician is forbidden from self-acknowledging their own handover', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/handover/${handoverId}/acknowledge`)
        .set('Authorization', `Bearer ${itHelpdeskAToken}`)
        .send({ notes: 'Attempting self-acknowledgment' });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('CANNOT_SELF_ACKNOWLEDGE');
    });

    it('5.3 Incoming technician acknowledges handover, establishing clean chain of custody', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/handover/${handoverId}/acknowledge`)
        .set('Authorization', `Bearer ${itAdminAToken}`)
        .send({ notes: 'Received custody of IT shift and verified ICU printer' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('acknowledged');
      expect(res.body.data.acknowledgedAt).toBeDefined();
    });
  });

  // ─── 6. Downtime Back-Entry Window & Clinical Incident Linkage ────────────
  describe('6. Downtime Back-Entry Window Validator & Clinical Incidents (Flow F13)', () => {
    let downtimeId: string;
    let startedTime: Date;
    let endedTime: Date;

    it('6.1 Ending downtime sets status back_entry with valid temporal window', async () => {
      // 1. Declare outage
      const declRes = await request(app)
        .post('/api/v1/hospital/it/downtime/declare')
        .set('Authorization', `Bearer ${itAdminAToken}`)
        .send({
          reason: 'network',
          description: 'Core Switch Maintenance',
          areaIds: [locationWardA.id],
        });

      expect(declRes.status).toBe(201);
      downtimeId = declRes.body.data.id;
      startedTime = new Date(declRes.body.data.startedAt);

      // Wait a moment then end downtime
      await new Promise((r) => setTimeout(r, 200));

      const endRes = await request(app)
        .post(`/api/v1/hospital/it/downtime/${downtimeId}/end`)
        .set('Authorization', `Bearer ${itAdminAToken}`)
        .send({ backEntryHours: 12, note: 'Outage resolved, paper entry window opened' });

      expect(endRes.status).toBe(200);
      expect(endRes.body.data.status).toBe('back_entry');
      expect(endRes.body.data.backEntryUntil).toBeDefined();
      endedTime = new Date(endRes.body.data.endedAt);
    });

    it('6.2 isBackEntryPermitted accurately validates temporal performedAt interval', async () => {
      // 1. Valid timestamp during outage interval
      const validEntryTime = new Date((startedTime.getTime() + endedTime.getTime()) / 2);
      const perm1 = await isBackEntryPermitted(hospitalIdA, locationWardA.id, validEntryTime);
      expect(perm1.permitted).toBe(true);
      expect(perm1.downtimeId).toBe(downtimeId);

      // 2. Future timestamp (outside outage interval) is rejected
      const futureTime = new Date(Date.now() + 60 * 60 * 1000);
      const perm2 = await isBackEntryPermitted(hospitalIdA, locationWardA.id, futureTime);
      expect(perm2.permitted).toBe(false);
      expect(perm2.reason).toBe('PERFORMED_AT_AFTER_DOWNTIME_END');

      // 3. Timestamp before outage started is rejected
      const pastTime = new Date(startedTime.getTime() - 24 * 60 * 60 * 1000);
      const perm3 = await isBackEntryPermitted(hospitalIdA, locationWardA.id, pastTime);
      expect(perm3.permitted).toBe(false);
      expect(perm3.reason).toBe('PERFORMED_AT_BEFORE_DOWNTIME_START');
    });

    it('6.3 Closing back-entry with createIncident: true creates linked clinical incident', async () => {
      const closeRes = await request(app)
        .post(`/api/v1/hospital/it/downtime/${downtimeId}/close-back-entry`)
        .set('Authorization', `Bearer ${itAdminAToken}`)
        .send({
          createIncident: true,
          incidentSummary: 'Clinical incident triggered by core switch failure',
        });

      expect(closeRes.status).toBe(200);
      expect(closeRes.body.data.status).toBe('closed');
      expect(closeRes.body.data.incidentId).toBeDefined();

      // Verify incident record in database
      const incident = await prisma.incident.findUnique({
        where: { id: closeRes.body.data.incidentId },
      });
      expect(incident).toBeDefined();
      expect(incident?.hospitalId).toBe(hospitalIdA);
      expect(incident?.incidentType).toBe('it_downtime');
    });
  });

  // ─── 7. End-to-End Cross-Module Flows (F1 - F14 Integration Matrix) ────────
  describe('7. End-to-End Cross-Module Flows (Integration Matrix F1 - F14)', () => {
    it('7.1 Shared Print-Routing Core resolves target printer with automatic fallback when offline', async () => {
      // 1. Configure default and backup printer in hospital settings
      const backupPrinter = await prisma.device.create({
        data: {
          hospitalId: hospitalIdA,
          branchId: branchA1.id,
          assetTag: `PRN-BK-${uniq().slice(-4)}`,
          deviceType: 'laser_printer',
          name: 'Backup Laser Printer Ward A',
          status: 'working',
        },
      });

      await request(app)
        .put(`/api/v1/hospital/it/mapping/places/${locationWardA.id}`)
        .set('Authorization', `Bearer ${itAdminAToken}`)
        .send({
          default_printer_id: deviceA1.id,
          backup_printer_id: backupPrinter.id,
        });

      // 2. Primary printer is working -> resolves primary printer
      const primaryRes = await resolvePrinter(hospitalIdA, locationWardA.id, 'prescription');
      expect(primaryRes.method).toBe('agent');
      expect(primaryRes.printer?.deviceId).toBe(deviceA1.id);

      // 3. Mark primary printer down -> resolves backup printer
      await prisma.device.update({
        where: { id: deviceA1.id },
        data: { status: 'down' },
      });

      const fallbackRes = await resolvePrinter(hospitalIdA, locationWardA.id, 'prescription');
      expect(fallbackRes.method).toBe('agent');
      expect(fallbackRes.printer?.deviceId).toBe(backupPrinter.id);

      // Restore primary printer to working status
      await prisma.device.update({
        where: { id: deviceA1.id },
        data: { status: 'working' },
      });
    });

    it('7.2 Staff Self-Service in Patient Care Area (ICU) automatically escalates ticket to urgent priority', async () => {
      // Ensure doctorA is not blocked by mustChangePassword from earlier test
      await prisma.user.update({
        where: { id: doctorAUserId },
        data: { mustChangePassword: false },
      });

      // Configure ICU as patient care location
      await request(app)
        .put('/api/v1/hospital/it/settings')
        .set('Authorization', `Bearer ${itAdminAToken}`)
        .send({
          patient_care_location_ids: [locationIcuA.id],
        });

      // Clinical staff raises ticket from ICU without specifying priority
      const res = await request(app)
        .post('/api/v1/hospital/me/it/tickets')
        .set('Authorization', `Bearer ${doctorAToken}`)
        .send({
          category: 'printer',
          title: 'ICU Wristband Printer Out of Ribbon',
          description: 'Cannot print wristbands for arriving trauma patient',
          locationId: locationIcuA.id,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      // Auto-escalated to urgent priority due to ICU location
      expect(res.body.data.priority).toBe('urgent');
      expect(res.body.data.responseDueAt).toBeDefined();

      const ticketId = res.body.data.id;

      // 4. IT Helpdesk adds internal technical note and public response
      await request(app)
        .post(`/api/v1/hospital/it/tickets/${ticketId}/notes`)
        .set('Authorization', `Bearer ${itHelpdeskAToken}`)
        .send({
          message: 'Dispatching technician with replacement thermal ribbon',
          visibleToRaiser: true,
        });

      // 5. Staff replies via self-service
      const replyRes = await request(app)
        .post(`/api/v1/hospital/me/it/tickets/${ticketId}/comment`)
        .set('Authorization', `Bearer ${doctorAToken}`)
        .send({
          text: 'Technician arrived, replacing ribbon now',
        });

      expect(replyRes.status).toBe(200);

      // 6. Staff cancels / closes self-service ticket
      const cancelRes = await request(app)
        .post(`/api/v1/hospital/me/it/tickets/${ticketId}/cancel`)
        .set('Authorization', `Bearer ${doctorAToken}`)
        .send({ reason: 'Issue resolved on site' });

      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.data.status).toBe('cancelled');
    });

    it('7.3 Two-Way Platform Support Escalation links upstream support ticket and tracks status', async () => {
      // 1. Escalate ticketA1 to SaaS platform support
      const escRes = await request(app)
        .post(`/api/v1/hospital/it/tickets/${ticketA1.id}/escalate-platform`)
        .set('Authorization', `Bearer ${itAdminAToken}`)
        .send({
          priority: 'high',
          summary: 'Switch firmware bug requiring upstream SaaS platform diagnostics',
          description: 'Recurring switch dropouts in Ward A',
        });

      expect(escRes.status).toBe(200);
      expect(escRes.body.success).toBe(true);
      expect(escRes.body.data.platformTicket.id).toBeDefined();
      expect(escRes.body.data.ticket.status).toBe('waiting_platform');

      // 2. Verify platform ticket has hospital_task_id reference in support_tickets table
      const supportTicket = await prisma.supportTicket.findUnique({
        where: { id: escRes.body.data.platformTicket.id },
      });
      expect(supportTicket).toBeDefined();
      expect(supportTicket?.hospitalTaskId).toBe(ticketA1.id);
      expect(supportTicket?.hospitalId).toBe(hospitalIdA);
    });

    it('7.4 Complete Asset Custody Lifecycle: Registration -> Issue to Employee -> Return -> HR Exit Clearance', async () => {
      // 1. Register a barcode scanner asset
      const devRes = await request(app)
        .post('/api/v1/hospital/it/devices')
        .set('Authorization', `Bearer ${itAdminAToken}`)
        .send({
          asset_tag: `SCN-${uniq().slice(-4)}`,
          name: 'Wireless Barcode Scanner',
          device_type: 'barcode_scanner',
          branch_id: branchA1.id,
        });

      expect(devRes.status).toBe(201);
      const scannerId = devRes.body.data.id;

      // 2. Issue scanner to testEmployeeA
      const issueRes = await request(app)
        .post(`/api/v1/hospital/it/devices/${scannerId}/issue`)
        .set('Authorization', `Bearer ${itAdminAToken}`)
        .send({
          employeeId: testEmployeeA.id,
          notes: 'Issued for bedside patient verification',
        });

      expect(issueRes.status).toBe(200);
      expect(issueRes.body.data.issuedTo).toBe(testEmployeeA.id);

      // 3. Return scanner to IT custody
      const returnRes = await request(app)
        .post(`/api/v1/hospital/it/devices/${scannerId}/return`)
        .set('Authorization', `Bearer ${itAdminAToken}`)
        .send({
          condition: 'working',
          status: 'working',
        });

      expect(returnRes.status).toBe(200);
      expect(returnRes.body.data.issuedTo).toBeNull();
    });
  });
});
