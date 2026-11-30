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
import { recordIntegrationEvent } from '../../../src/modules/hospital/core/integration-events.core';
import { verifyInterfaceKey } from '../../../src/modules/hospital/core/interface-keys.core';

describe('IT Portal - Phase 4 (Integration Health, Telemetry, Interface Keys & Platform Escalation)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let itAdminToken: string;
  let itHelpdeskToken: string;
  let itAdminUserId: string;
  let retryableEventId: string;
  let nonRetryableEventId: string;
  let linkedItTaskId: string;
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
        email: `itadmin-p4-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'IT Admin Phase4',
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
        email: `ithelpdesk-p4-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'IT Helpdesk Phase4',
        role: 'it',
        subRole: 'it_helpdesk',
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    const itHelpdeskLogin = await loginHospital(itHelpdeskUser.email);
    itHelpdeskToken = itHelpdeskLogin.token;

    // 2b. Create non-IT staff user for permission checks
    const nonItUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `reception-p4-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Staff Receptionist P4',
        role: 'receptionist',
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    const nonItLogin = await loginHospital(nonItUser.email);
    staffToken = nonItLogin.token;

    // 3. Configure initial lab interface key in hospital_settings
    await prisma.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId, section: 'lab_interfaces' } },
      create: {
        hospitalId,
        section: 'lab_interfaces',
        value: {
          key_hash: 'initial-dummy-hash-for-testing',
          key_last4: '1111',
          created_at: new Date().toISOString(),
          allowed_ips: ['192.168.10.50'],
          sources: {
            sysmex_xn550: {
              key_hash: 'sysmex-dummy-hash',
              key_last4: '5501',
              created_at: new Date().toISOString(),
              allowed_ips: ['192.168.10.51'],
            },
          },
        },
      },
      update: {},
    });

    // 4. Seed sample integration events
    // A. Successful lab event
    await recordIntegrationEvent({
      hospitalId,
      integration: 'lab_analyser',
      sourceCode: 'sysmex_xn550',
      event: 'received',
      ok: true,
      reference: 'SMPL-998811',
    });

    // B. Failed retryable lab event
    const failedRetryable = await recordIntegrationEvent({
      hospitalId,
      integration: 'lab_analyser',
      sourceCode: 'sysmex_xn550',
      event: 'failed',
      ok: false,
      errorCode: 'HL7_PARSER_TIMEOUT',
      errorText: 'Connection timed out while waiting for ACK from LIS middleware',
      reference: 'SMPL-998812',
      retryable: true,
    });
    retryableEventId = failedRetryable.id.toString();

    // C. Non-retryable notification event
    const nonRetryable = await recordIntegrationEvent({
      hospitalId,
      integration: 'sms',
      sourceCode: 'dlt_gateway',
      event: 'failed',
      ok: false,
      errorCode: 'INVALID_DESTINATION_NUMBER',
      errorText: 'Number format rejected by telecom operator gateway',
      reference: 'MSG-334411',
      retryable: false,
    });
    nonRetryableEventId = nonRetryable.id.toString();

    // 5. Create a local IT Task to test platform ticket linkage
    const itTask = await prisma.task.create({
      data: {
        hospitalId,
        taskNo: `IT-${uniq().slice(-6)}`,
        taskType: 'it_ticket',
        title: 'PACS Bridge Service Down after OS Update',
        status: 'pending',
        priority: 'high',
        category: 'integration',
        thread: [],
      },
    });
    linkedItTaskId = itTask.id;
  });

  afterAll(async () => {
    await prisma.task.deleteMany({ where: { hospitalId } }).catch(() => {});
    await prisma.supportTicket.deleteMany({ where: { hospitalId } }).catch(() => {});
    await prisma.integrationEvent.deleteMany({ where: { hospitalId } }).catch(() => {});
    await prisma.auditLog.deleteMany({ where: { hospitalId } }).catch(() => {});
    await cleanupHospitalFixture(fixture.hospital.id);
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. INTEGRATION HEALTH DASHBOARD (GET /integrations/health)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('1. Integration Health Dashboard', () => {
    it('1.1 should return operational health status for all integrations (GET /integrations/health)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/integrations/health')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.integrations).toBeDefined();
      expect(Array.isArray(res.body.data.integrations)).toBe(true);

      const lab = res.body.data.integrations.find((i: any) => i.integration === 'lab_interfaces');
      expect(lab).toBeDefined();
      expect(lab.isConfigured).toBe(true);
      expect(lab.metrics.events24hCount).toBeGreaterThanOrEqual(2);

      const abdm = res.body.data.integrations.find((i: any) => i.integration === 'abdm');
      expect(abdm).toBeDefined();
    });

    it('1.2 should compute down status when failures exceed threshold in window', async () => {
      // Record 6 rapid failures for pacs
      for (let i = 0; i < 6; i++) {
        await recordIntegrationEvent({
          hospitalId,
          integration: 'pacs',
          sourceCode: 'orthanc_router',
          event: 'failed',
          ok: false,
          errorCode: 'DICOM_ASSOCIATION_REJECTED',
          errorText: 'Called AE title unknown',
          reference: `DICOM-FAIL-${i}`,
        });
      }

      const res = await request(app)
        .get('/api/v1/hospital/it/integrations/health')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      const pacs = res.body.data.integrations.find((i: any) => i.integration === 'pacs');
      expect(pacs).toBeDefined();
      expect(pacs.status).toBe('down');
      expect(pacs.metrics.windowFailuresCount).toBeGreaterThanOrEqual(6);
      expect(res.body.data.healthy).toBe(false);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. INTEGRATION EVENTS TELEMETRY & DATA SHIELDING (Rule 1)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('2. Integration Events Telemetry & Data Shielding', () => {
    it('2.1 should list integration events with filters (GET /integrations/:integration/events)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/integrations/lab_interfaces/events?status=failure')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.events)).toBe(true);
      expect(res.body.data.events.length).toBeGreaterThanOrEqual(1);

      const failureEvent = res.body.data.events[0];
      expect(failureEvent.ok).toBe(false);
      expect(failureEvent.errorCode).toBe('HL7_PARSER_TIMEOUT');

      // STRICT INVARIANTS: Technical properties only, zero clinical or patient values
      expect(failureEvent.patientName).toBeUndefined();
      expect(failureEvent.clinicalData).toBeUndefined();
      expect(failureEvent.results).toBeUndefined();
    });

    it('2.2 should filter events by source code (GET /integrations/:integration/events?source=)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/integrations/lab_interfaces/events?source=sysmex')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.events.every((e: any) => e.sourceCode.includes('sysmex'))).toBe(true);
    });

    it('2.3 should list events across all integrations (GET /integrations/events)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/integrations/events')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.events)).toBe(true);
      expect(res.body.data.events.length).toBeGreaterThanOrEqual(3);
    });

    it('2.4 should get single event by ID (GET /integrations/events/:id)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/it/integrations/events/${retryableEventId}`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(retryableEventId);
      expect(res.body.data.errorCode).toBe('HL7_PARSER_TIMEOUT');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. EVENT RETRY OPERATION (POST /integrations/events/:id/retry)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('3. Event Retry Operations', () => {
    it('3.1 should reject retry on non-retryable event with 400', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/integrations/events/${nonRetryableEventId}/retry`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('EVENT_NOT_RETRYABLE');
    });

    it('3.2 should successfully queue retry for retryable event', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/integrations/events/${retryableEventId}/retry`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.retryCount).toBeGreaterThanOrEqual(1);
      expect(res.body.retryEventId).toBeDefined();

      // Verify audit log
      const auditLog = await prisma.auditLog.findFirst({
        where: {
          hospitalId,
          action: 'it.integration_event_retried',
          entityId: retryableEventId,
        },
      });
      expect(auditLog).toBeDefined();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. INTERFACE KEYS REGISTRY & ROTATION (PART T1, T2, Rule G5)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('4. Interface Keys Registry & Rotation', () => {
    it('4.1 should list key metadata and never expose plaintext or hashes (GET /integrations/keys)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/integrations/keys')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);

      const sysmexKey = res.body.data.find((k: any) => k.source === 'sysmex_xn550');
      expect(sysmexKey).toBeDefined();
      expect(sysmexKey.keyLast4).toBe('5501');
      expect(sysmexKey.allowedIps).toContain('192.168.10.51');

      // CRITICAL INVARIANT: Plaintext and hashes are strictly forbidden
      expect(sysmexKey.key).toBeUndefined();
      expect(sysmexKey.plainKey).toBeUndefined();
      expect(sysmexKey.key_hash).toBeUndefined();
      expect(sysmexKey.keyHash).toBeUndefined();
    });

    it('4.2 should block it_helpdesk from rotating keys (requires it_admin)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/integrations/keys/lab_interfaces/sysmex_xn550/rotate')
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({ overlap_minutes: 60 });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('4.3 should allow it_admin to rotate key and return plaintext key EXACTLY ONCE', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/integrations/keys/lab_interfaces/sysmex_xn550/rotate')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({ overlap_minutes: 45 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.plainKey).toBeDefined();
      expect(res.body.plainKey.startsWith('key_')).toBe(true);
      expect(res.body.keyLast4).toBe(res.body.plainKey.slice(-4));
      expect(res.body.previousValidUntil).toBeDefined();

      // Check subsequent GET /keys: plaintext is NEVER retrievable again!
      const checkRes = await request(app)
        .get('/api/v1/hospital/it/integrations/keys')
        .set('Authorization', `Bearer ${itAdminToken}`);

      const rotatedKey = checkRes.body.data.find((k: any) => k.source === 'sysmex_xn550');
      expect(rotatedKey.keyLast4).toBe(res.body.keyLast4);
      expect(rotatedKey.plainKey).toBeUndefined();
      expect(rotatedKey.key_hash).toBeUndefined();
    });

    it('4.4 should rotate key using default source when :source param is omitted', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/integrations/keys/pacs/rotate')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({ overlap_minutes: 30 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.plainKey).toBeDefined();

      // Verify interface verification with the generated PACS key
      const verifyResult = await verifyInterfaceKey(res.body.plainKey, 'pacs', hospitalId);
      expect(verifyResult.valid).toBe(true);
      expect(verifyResult.sourceCode).toBe('default');
    });

    it('4.5 should verifyInterfaceKey with active key and reject invalid keys or unallowed IPs', async () => {
      // 1. Generate key with specific allowed IP
      const rotateRes = await request(app)
        .post('/api/v1/hospital/it/integrations/keys/hr/biometric_main/rotate')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({ overlap_minutes: 60 });

      expect(rotateRes.status).toBe(200);
      const plainKey = rotateRes.body.plainKey;

      await request(app)
        .put('/api/v1/hospital/it/integrations/keys/hr/biometric_main/allowed-ips')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({ allowed_ips: ['192.168.1.200'] });

      // Valid key with valid IP
      const validCheck = await verifyInterfaceKey(plainKey, 'hr', hospitalId, '192.168.1.200');
      expect(validCheck.valid).toBe(true);

      // Valid key with unallowed IP
      const invalidIpCheck = await verifyInterfaceKey(plainKey, 'hr', hospitalId, '192.168.1.99');
      expect(invalidIpCheck.valid).toBe(false);
      expect(invalidIpCheck.code).toBe('IP_NOT_ALLOWED');

      // Invalid key
      const invalidKeyCheck = await verifyInterfaceKey('invalid_key_xyz', 'hr', hospitalId);
      expect(invalidKeyCheck.valid).toBe(false);
      expect(invalidKeyCheck.code).toBe('INVALID_KEY');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. ALLOWED IP WHITELIST (PUT /integrations/keys/:integration/:source/allowed-ips)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('5. Allowed IP Allowlist Management', () => {
    it('5.1 should block it_helpdesk from updating IP whitelist (requires it_admin)', async () => {
      const res = await request(app)
        .put('/api/v1/hospital/it/integrations/keys/lab_interfaces/sysmex_xn550/allowed-ips')
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({ allowed_ips: ['10.0.0.1'] });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('5.2 should allow it_admin to update IP whitelist', async () => {
      const newIps = ['192.168.10.99', '192.168.10.100'];

      const res = await request(app)
        .put('/api/v1/hospital/it/integrations/keys/lab_interfaces/sysmex_xn550/allowed-ips')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({ allowed_ips: newIps });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.allowedIps).toEqual(newIps);

      // Verify in settings query
      const checkRes = await request(app)
        .get('/api/v1/hospital/it/integrations/keys')
        .set('Authorization', `Bearer ${itAdminToken}`);

      const key = checkRes.body.data.find((k: any) => k.source === 'sysmex_xn550');
      expect(key.allowedIps).toEqual(newIps);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 6. PLATFORM SUPPORT TICKET ESCALATION (PART T3.1, F4)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('6. Platform Ticket Escalation', () => {
    it('6.1 should block it_helpdesk from creating platform ticket (requires it_admin)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/integrations/pacs/platform-ticket')
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          subject: 'PACS cloud sync failed',
          description: 'Cannot push DICOM series to cloud archive',
        });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('6.2 should allow it_admin to raise platform ticket linked to local IT task', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/integrations/pacs/platform-ticket')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({
          subject: 'PACS Cloud Bridge Association Rejected',
          description: 'Vendor router rejects TLS handshake with cloud imaging store',
          priority: 'urgent',
          hospital_task_id: linkedItTaskId,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.ticket.id).toBeDefined();
      expect(res.body.ticket.ticketNo).toMatch(/^TKT\d{6}$/);
      expect(['urgent', 'critical']).toContain(res.body.ticket.priority);

      // Verify support_ticket record in DB
      const supportTicket = await prisma.supportTicket.findUnique({
        where: { id: res.body.ticket.id },
      });
      expect(supportTicket).toBeDefined();
      expect(supportTicket?.hospitalTaskId).toBe(linkedItTaskId);
      expect(supportTicket?.raisedByRole).toBe('it_admin');
      expect(supportTicket?.category).toBe('integrations');

      // Verify linked local IT task was updated to waiting_platform
      const updatedTask = await prisma.task.findUnique({
        where: { id: linkedItTaskId },
      });
      expect(updatedTask?.platformTicketId).toBe(res.body.ticket.id);
      expect(updatedTask?.status).toBe('waiting_platform');
      expect(JSON.stringify(updatedTask?.thread)).toContain(res.body.ticket.ticketNo);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 7. SUB-ROLE & NON-IT PERMISSION BOUNDARIES (Rule 1 & Sub-Roles)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('7. Sub-Role & Non-IT Permission Boundaries', () => {
    it('7.1 should block non-IT staff from accessing integration health (GET /integrations/health)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/integrations/health')
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('7.2 should block non-IT staff from accessing interface keys registry (GET /integrations/keys)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/integrations/keys')
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('7.3 should block non-IT staff from querying integration telemetry (GET /integrations/events)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/integrations/events')
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('FORBIDDEN');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 8. SECONDARY KEY IMMEDIATE REVOCATION & KEY FILTERING (PART T5)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('8. Secondary Key Immediate Revocation, Key Filtering & Aliases', () => {
    let activeKey: string;
    let oldKey: string;

    it('8.1 should rotate key with 24-hour default overlap when overlap_minutes is omitted', async () => {
      // 1. Initial rotation
      const firstRotate = await request(app)
        .post('/api/v1/hospital/it/integrations/keys/lab_analyser/biochemistry/rotate')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({});

      expect(firstRotate.status).toBe(200);
      expect(firstRotate.body.success).toBe(true);
      oldKey = firstRotate.body.plainKey;

      // 2. Second rotation with empty body (defaults to 1440 min = 24h)
      const secondRotate = await request(app)
        .post('/api/v1/hospital/it/integrations/keys/lab_analyser/biochemistry/rotate')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({});

      expect(secondRotate.status).toBe(200);
      activeKey = secondRotate.body.plainKey;

      const validUntil = new Date(secondRotate.body.previousValidUntil).getTime();
      const expected24h = Date.now() + 23.9 * 60 * 60 * 1000;
      expect(validUntil).toBeGreaterThan(expected24h);

      // Verify both active key and old key work during overlap
      const checkActive = await verifyInterfaceKey(activeKey, 'lab_interfaces', hospitalId);
      expect(checkActive.valid).toBe(true);
      expect(checkActive.sourceCode).toBe('biochemistry');

      const checkOld = await verifyInterfaceKey(oldKey, 'lab_interfaces', hospitalId);
      expect(checkOld.valid).toBe(true);
      expect(checkOld.sourceCode).toBe('biochemistry');
    });

    it('8.2 should filter keys by integration section (GET /integrations/keys/:integration)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/integrations/keys/lab_interfaces')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.every((k: any) => k.integration === 'lab_interfaces')).toBe(true);

      const biochemKey = res.body.data.find((k: any) => k.source === 'biochemistry');
      expect(biochemKey).toBeDefined();
      expect(biochemKey.hasPreviousKey).toBe(true);
    });

    it('8.3 should allow it_admin to immediately revoke secondary key', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/integrations/keys/lab_analyser/biochemistry/revoke-secondary')
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toContain('revoked immediately');

      // Now old key must fail verification immediately
      const checkOldAfterRevoke = await verifyInterfaceKey(oldKey, 'lab_interfaces', hospitalId);
      expect(checkOldAfterRevoke.valid).toBe(false);
      expect(checkOldAfterRevoke.code).toBe('INVALID_KEY');

      // Active key continues to work
      const checkActiveStillWorks = await verifyInterfaceKey(activeKey, 'lab_interfaces', hospitalId);
      expect(checkActiveStillWorks.valid).toBe(true);
    });

    it('8.4 should reject revoke-secondary when no secondary key is active', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/integrations/keys/lab_analyser/biochemistry/revoke-secondary')
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('NO_SECONDARY_KEY');
    });

    it('8.5 should support PATCH method alias for updating allowed IPs', async () => {
      const res = await request(app)
        .patch('/api/v1/hospital/it/integrations/keys/lab_interfaces/biochemistry/allowed-ips')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({ allowed_ips: ['10.10.10.1', '10.10.10.2'] });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.allowedIps).toEqual(['10.10.10.1', '10.10.10.2']);
    });
  });
});

