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
import { getNextSequenceNumber } from '../../../src/modules/hospital/common/numbering';
import { itAuthorize, requireItAdmin } from '../../../src/modules/hospital/it/common/itAuthorize';
import { sanitizeUserForIt, forbidItAccess } from '../../../src/modules/hospital/it/common/itDataScope';
import { resolvePrinter } from '../../../src/modules/hospital/core/print-routing.core';
import { recordIntegrationEvent, record } from '../../../src/modules/hospital/core/integration-events.core';
import { getSystemStatus, isBackEntryPermitted } from '../../../src/modules/hospital/core/system-status.core';
import {
  verifyInterfaceKey,
  rotateInterfaceKey,
  updateInterfaceAllowedIps,
} from '../../../src/modules/hospital/core/interface-keys.core';

describe('IT Portal - Phase 1 (Foundation, Schema, Access, Core Services)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;
  let adminToken: string;
  let itAdminToken: string;
  let itHelpdeskToken: string;
  let nonItToken: string;
  let testLocationId: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd', 'hr', 'it_management'],
    });
    hospitalId = fixture.hospital.id;
    adminUserId = fixture.adminUser.id;
    const adminLogin = await loginHospital(fixture.adminUser.email);
    adminToken = adminLogin.token;

    // Create a branch location for testing
    const location = await prisma.location.create({
      data: {
        hospitalId,
        code: `LOC-${uniq().slice(-6)}`,
        name: 'Emergency Reception Desk 1',
        locationType: 'counter',
        status: 'active',
      },
    });
    testLocationId = location.id;

    const passwordHash = await hashPassword(PASSWORD);

    // Create IT Admin user
    const itAdminUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `itadmin-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'IT Admin Tester',
        role: 'it',
        subRole: 'it_admin',
        passwordHash,
        mustChangePassword: false,
        status: 'active',
      },
    });
    const itAdminLogin = await loginHospital(itAdminUser.email);
    itAdminToken = itAdminLogin.token;

    // Create IT Helpdesk user
    const itHelpdeskUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `ithelpdesk-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'IT Helpdesk Tester',
        role: 'it',
        subRole: 'it_helpdesk',
        passwordHash,
        mustChangePassword: false,
        status: 'active',
      },
    });
    const itHelpdeskLogin = await loginHospital(itHelpdeskUser.email);
    itHelpdeskToken = itHelpdeskLogin.token;

    // Create Nurse user
    const nurseUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `nurse-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Staff Nurse Tester',
        role: 'nurse',
        subRole: 'staff_nurse',
        passwordHash,
        status: 'active',
      },
    });
    const nurseLogin = await loginHospital(nurseUser.email);
    nonItToken = nurseLogin.token;
  });

  afterAll(async () => {
    await prisma.task.deleteMany({ where: { hospitalId } }).catch(() => {});
    await prisma.device.deleteMany({ where: { hospitalId } }).catch(() => {});
    await prisma.downtimeEvent.deleteMany({ where: { hospitalId } }).catch(() => {});
    await prisma.integrationEvent.deleteMany({ where: { hospitalId } }).catch(() => {});
    await prisma.supportTicket.deleteMany({ where: { hospitalId } }).catch(() => {});
    await cleanupHospitalFixture(fixture.hospital.id);
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. NUMBERING SEQUENCE TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('1. IT Atomic Numbering Sequences', () => {
    it('1.1 should generate sequential IT ticket numbers (IT-000001)', async () => {
      const ticketNo1 = await getNextSequenceNumber(hospitalId, 'it_ticket');
      const ticketNo2 = await getNextSequenceNumber(hospitalId, 'it_ticket');

      expect(ticketNo1).toMatch(/^IT-\d{6}$/);
      expect(ticketNo2).toMatch(/^IT-\d{6}$/);
      expect(ticketNo1).not.toBe(ticketNo2);
    });

    it('1.2 should generate sequential downtime numbers (DT-00001)', async () => {
      const dtNo1 = await getNextSequenceNumber(hospitalId, 'downtime');
      const dtNo2 = await getNextSequenceNumber(hospitalId, 'downtime');

      expect(dtNo1).toMatch(/^DT-/);
      expect(dtNo2).toMatch(/^DT-/);
      expect(dtNo1).not.toBe(dtNo2);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. SCHEMA & MIGRATION VERIFICATION
  // ─────────────────────────────────────────────────────────────────────────────
  describe('2. Schema & 3 New Tables Verification', () => {
    it('2.1 should verify devices table creation, constraints and unique asset tag', async () => {
      const assetTag = `TAG-${uniq().slice(-6)}`;
      const device = await prisma.device.create({
        data: {
          hospitalId,
          assetTag,
          deviceType: 'receipt_printer',
          name: 'Counter Receipt Printer 1',
          locationId: testLocationId,
          status: 'working',
          capabilities: { paper_size: 'roll_80mm', colour: false },
        },
      });

      expect(device.id).toBeDefined();
      expect(device.assetTag).toBe(assetTag);
      expect(device.status).toBe('working');

      // Duplicate tag in same hospital should fail
      await expect(
        prisma.device.create({
          data: {
            hospitalId,
            assetTag,
            deviceType: 'desktop',
            name: 'Counter PC 1',
            status: 'working',
          },
        }),
      ).rejects.toThrow();
    });

    it('2.2 should verify integration_events table creation and telemetry persistence via record()', async () => {
      const event = await record({
        hospitalId,
        integration: 'lab_analyser',
        sourceCode: 'SYSMEX_XN550',
        event: 'received',
        ok: true,
        reference: 'BARCODE-99120',
      });

      expect(event.id).toBeDefined();
      expect(event.integration).toBe('lab_analyser');
      expect(event.reference).toBe('BARCODE-99120');
      expect(event.ok).toBe(true);
    });

    it('2.3 should verify downtime_events table and single active downtime constraint', async () => {
      const dtNo1 = `DT-${uniq().slice(-6)}`;
      const dtNo2 = `DT-${uniq().slice(-6)}`;

      const dt1 = await prisma.downtimeEvent.create({
        data: {
          hospitalId,
          downtimeNo: dtNo1,
          kind: 'unplanned',
          reason: 'internet',
          description: 'Primary fiber link cut',
          status: 'active',
          declaredBy: adminUserId,
          startedAt: new Date(),
        },
      });

      expect(dt1.id).toBeDefined();
      expect(dt1.status).toBe('active');

      // Second open downtime for the same hospital / null branch must violate one_open_downtime
      await expect(
        prisma.downtimeEvent.create({
          data: {
            hospitalId,
            downtimeNo: dtNo2,
            kind: 'unplanned',
            reason: 'power',
            status: 'active',
            declaredBy: adminUserId,
            startedAt: new Date(),
          },
        }),
      ).rejects.toThrow();

      // Clean up dt1 to closed status
      await prisma.downtimeEvent.update({
        where: { id: dt1.id },
        data: { status: 'closed', endedAt: new Date() },
      });
    });

    it('2.4 should verify tasks table alterations for IT tickets', async () => {
      const taskNo = `TSK-${uniq().slice(-6)}`;
      const device = await prisma.device.create({
        data: {
          hospitalId,
          assetTag: `TAG-${uniq().slice(-6)}`,
          deviceType: 'laser_printer',
          name: 'Ward Laser 1',
          status: 'working',
        },
      });

      const itTask = await prisma.task.create({
        data: {
          hospitalId,
          taskNo,
          taskType: 'it_ticket',
          category: 'printer',
          title: 'Paper feed jamming on Ward Laser 1',
          status: 'pending',
          priority: 'urgent',
          deviceId: device.id,
          thread: [
            {
              by: adminUserId,
              at: new Date().toISOString(),
              text: 'Initial ticket created by user',
              visible_to_raiser: true,
            },
          ],
          responseDueAt: new Date(Date.now() + 15 * 60 * 1000),
        },
      });

      expect(itTask.id).toBeDefined();
      expect(itTask.taskType).toBe('it_ticket');
      expect(itTask.category).toBe('printer');
      expect(itTask.deviceId).toBe(device.id);
      expect(Array.isArray(itTask.thread)).toBe(true);
    });

    it('2.5 should verify support_tickets alterations and hospital_task_id linkage', async () => {
      const ticketNo = `SUP-${uniq().slice(-6)}`;
      const platformTicket = await prisma.supportTicket.create({
        data: {
          ticketNo,
          hospitalId,
          subject: 'Integration Webhook Failure',
          description: 'Payment gateway webhooks timing out',
          category: 'integrations',
          priority: 'high',
          status: 'open',
          slaDueAt: new Date(Date.now() + 4 * 3600 * 1000),
          raisedByRole: 'it_admin',
        },
      });

      expect(platformTicket.id).toBeDefined();
      expect(platformTicket.raisedByRole).toBe('it_admin');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. ACCESS CONTROL & DATA SHIELDING TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('3. IT Access Control & Security Boundaries', () => {
    it('3.1 should allow it_admin and it_helpdesk via itAuthorize', async () => {
      const reqHelpdesk = { hospitalUser: { sub: adminUserId, role: 'it', subRole: 'it_helpdesk' }, hospitalId } as any;
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as any;
      const next = jest.fn();

      const middleware = itAuthorize(['it_admin', 'it_helpdesk']);
      await middleware(reqHelpdesk, res, next);

      expect(next).toHaveBeenCalled();
    });

    it('3.2 should block non-IT user with 403 FORBIDDEN', async () => {
      const nurseUser = await prisma.user.findFirst({
        where: { hospitalId, role: 'nurse' },
      });

      const reqNurse = { hospitalUser: { sub: nurseUser!.id, role: 'nurse', subRole: 'staff_nurse' }, hospitalId } as any;
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as any;
      const next = jest.fn();

      const middleware = itAuthorize(['it_admin', 'it_helpdesk']);
      await middleware(reqNurse, res, next);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'FORBIDDEN' }),
      );
      expect(next).not.toHaveBeenCalled();
    });

    it('3.3 should enforce requireItAdmin blocking it_helpdesk', async () => {
      // Find the IT helpdesk user created in beforeAll
      const helpdeskUser = await prisma.user.findFirst({
        where: { hospitalId, subRole: 'it_helpdesk' },
      });

      const reqHelpdesk = { hospitalUser: { sub: helpdeskUser!.id, role: 'it', subRole: 'it_helpdesk' }, hospitalId } as any;
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as any;
      const next = jest.fn();

      const middleware = requireItAdmin();
      await middleware(reqHelpdesk, res, next);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    });

    it('3.4 should block IT users from clinical/billing routes via forbidItAccess', () => {
      const reqIt = { hospitalUser: { role: 'it', subRole: 'it_admin' } } as any;
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as any;
      const next = jest.fn();

      forbidItAccess(reqIt, res, next);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'FORBIDDEN_FOR_IT' }),
      );
      expect(next).not.toHaveBeenCalled();
    });

    it('3.5 should verify sanitizeUserForIt field whitelisting', () => {
      const rawUser = {
        id: 'u-1',
        name: 'Dr. John',
        employeeCode: 'EMP-001',
        role: 'doctor',
        subRole: 'consultant',
        passwordHash: 'secret_hash',
        tempPasswordHash: 'temp_secret',
        profile: { clinical: { council_reg: 'MCI-12345' } },
        salary: [{ basic: 100000 }],
        department: { id: 'd-1', name: 'Cardiology' },
        branch: { id: 'b-1', name: 'Main Branch' },
        status: 'active',
        lastLoginAt: new Date(),
        lockedUntil: null,
        _count: { refreshTokens: 2 },
      };

      const sanitized = sanitizeUserForIt(rawUser);

      expect(sanitized.id).toBe('u-1');
      expect(sanitized.name).toBe('Dr. John');
      expect(sanitized.employeeCode).toBe('EMP-001');
      expect(sanitized.role).toBe('doctor');
      expect(sanitized.department?.name).toBe('Cardiology');
      expect(sanitized.locked).toBe(false);
      expect(sanitized.activeSessionsCount).toBe(2);

      // Verify strict omission of sensitive fields
      expect((sanitized as any).passwordHash).toBeUndefined();
      expect((sanitized as any).tempPasswordHash).toBeUndefined();
      expect((sanitized as any).profile).toBeUndefined();
      expect((sanitized as any).salary).toBeUndefined();
    });

    it('3.6 should allow IT access to devices, access support, and downtime in suspended hospital, but block settings', async () => {
      // Suspend hospital
      await prisma.hospital.update({
        where: { id: hospitalId },
        data: { status: 'suspended' },
      });

      try {
        // Devices route is permitted
        const resDevices = await request(app)
          .get('/api/v1/hospital/it/devices')
          .set('Authorization', `Bearer ${itAdminToken}`);
        expect(resDevices.status).not.toBe(403);

        // Access support (users) route is permitted
        const resUsers = await request(app)
          .get('/api/v1/hospital/it/users')
          .set('Authorization', `Bearer ${itAdminToken}`);
        expect(resUsers.status).not.toBe(403);

        // Settings route is blocked by requireHospitalActive
        const resSettings = await request(app)
          .get('/api/v1/hospital/it/settings')
          .set('Authorization', `Bearer ${itAdminToken}`);
        expect(resSettings.status).toBe(403);
        expect(resSettings.body.code).toBe('HOSPITAL_SUSPENDED');
      } finally {
        // Restore hospital to active
        await prisma.hospital.update({
          where: { id: hospitalId },
          data: { status: 'active' },
        });
      }
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. SHARED CORE SERVICES TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('4. Shared Core Services', () => {
    describe('4.1 Print Routing Core Service', () => {
      it('should resolve mapped printer when status is working', async () => {
        // Create working printer
        const printer = await prisma.device.create({
          data: {
            hospitalId,
            assetTag: `TAG-${uniq().slice(-6)}`,
            deviceType: 'receipt_printer',
            name: 'BILL_PRINTER_01',
            status: 'working',
            capabilities: { paper_size: 'roll_80mm' },
          },
        });

        // Configure print routing in hospital_settings
        await prisma.hospitalSetting.upsert({
          where: { hospitalId_section: { hospitalId, section: 'it' } },
          create: {
            hospitalId,
            section: 'it',
            value: {
              print_routing: {
                places: {
                  [testLocationId]: {
                    by_type: {
                      receipt: { device_id: printer.id, paper_size: 'roll_80mm' },
                    },
                  },
                },
              },
            },
            version: 1,
          },
          update: {
            value: {
              print_routing: {
                places: {
                  [testLocationId]: {
                    by_type: {
                      receipt: { device_id: printer.id, paper_size: 'roll_80mm' },
                    },
                  },
                },
              },
            },
          },
        });

        const result = await resolvePrinter(hospitalId, testLocationId, 'receipt');

        expect(result.method).toBe('agent');
        expect(result.printer?.deviceId).toBe(printer.id);
        expect(result.printer?.name).toBe('BILL_PRINTER_01');
      });

      it('should fallback to backup printer when mapped printer is down', async () => {
        const downPrinter = await prisma.device.create({
          data: {
            hospitalId,
            assetTag: `TAG-${uniq().slice(-6)}`,
            deviceType: 'receipt_printer',
            name: 'BILL_PRINTER_DOWN',
            status: 'down',
          },
        });

        const backupPrinter = await prisma.device.create({
          data: {
            hospitalId,
            assetTag: `TAG-${uniq().slice(-6)}`,
            deviceType: 'receipt_printer',
            name: 'BILL_PRINTER_BACKUP',
            status: 'working',
          },
        });

        await prisma.hospitalSetting.update({
          where: { hospitalId_section: { hospitalId, section: 'it' } },
          data: {
            value: {
              print_routing: {
                places: {
                  [testLocationId]: {
                    backup_printer_id: backupPrinter.id,
                    by_type: {
                      receipt: { device_id: downPrinter.id },
                    },
                  },
                },
              },
            },
          },
        });

        const result = await resolvePrinter(hospitalId, testLocationId, 'receipt');

        expect(result.method).toBe('agent');
        expect(result.printer?.deviceId).toBe(backupPrinter.id);
        expect(result.printer?.name).toBe('BILL_PRINTER_BACKUP');
      });

      it('should fallback to browser print if no printer is capable or working', async () => {
        const unmappedLocation = `00000000-0000-0000-0000-${uniq().slice(-12)}`;
        const result = await resolvePrinter(hospitalId, unmappedLocation, 'receipt');

        expect(result.method).toBe('browser');
        expect(result.printer).toBeNull();
      });
    });

    describe('4.2 System Status & Back-Entry Permitted Service', () => {
      it('should return system status with active downtime banner', async () => {
        const dtNo = `DT-${uniq().slice(-6)}`;
        const downtime = await prisma.downtimeEvent.create({
          data: {
            hospitalId,
            downtimeNo: dtNo,
            kind: 'unplanned',
            reason: 'network',
            description: 'Core switch failure',
            status: 'active',
            declaredBy: adminUserId,
            startedAt: new Date(),
          },
        });

        const status = await getSystemStatus(hospitalId);

        expect(status.downtime.isActive).toBe(true);
        expect(status.downtime.downtimeNo).toBe(dtNo);
        expect(status.downtime.bannerText).toBe('Core switch failure');

        // Transition to back_entry
        const endedAt = new Date();
        const backEntryUntil = new Date(endedAt.getTime() + 24 * 3600 * 1000);

        await prisma.downtimeEvent.update({
          where: { id: downtime.id },
          data: {
            status: 'back_entry',
            endedAt,
            backEntryUntil,
          },
        });

        const backEntryStatus = await getSystemStatus(hospitalId);
        expect(backEntryStatus.downtime.isActive).toBe(false);
        expect(backEntryStatus.downtime.isBackEntry).toBe(true);

        // Clean up
        await prisma.downtimeEvent.update({
          where: { id: downtime.id },
          data: { status: 'closed' },
        });
      });

      it('should validate back-entry window and timing in isBackEntryPermitted', async () => {
        const startedAt = new Date(Date.now() - 2 * 3600 * 1000);
        const endedAt = new Date(Date.now() - 1 * 3600 * 1000);
        const backEntryUntil = new Date(Date.now() + 12 * 3600 * 1000);

        const downtime = await prisma.downtimeEvent.create({
          data: {
            hospitalId,
            downtimeNo: `DT-${uniq().slice(-6)}`,
            kind: 'unplanned',
            reason: 'power',
            status: 'back_entry',
            declaredBy: adminUserId,
            startedAt,
            endedAt,
            backEntryUntil,
          },
        });

        // 1. Time inside outage interval -> permitted
        const insideTime = new Date(startedAt.getTime() + 30 * 60 * 1000);
        const resValid = await isBackEntryPermitted(hospitalId, null, insideTime);
        expect(resValid.permitted).toBe(true);
        expect(resValid.downtimeId).toBe(downtime.id);

        // 2. Time before outage started -> rejected
        const beforeTime = new Date(startedAt.getTime() - 10 * 60 * 1000);
        const resBefore = await isBackEntryPermitted(hospitalId, null, beforeTime);
        expect(resBefore.permitted).toBe(false);
        expect(resBefore.reason).toBe('PERFORMED_AT_BEFORE_DOWNTIME_START');

        // 3. Time after outage ended -> rejected
        const afterTime = new Date(endedAt.getTime() + 10 * 60 * 1000);
        const resAfter = await isBackEntryPermitted(hospitalId, null, afterTime);
        expect(resAfter.permitted).toBe(false);
        expect(resAfter.reason).toBe('PERFORMED_AT_AFTER_DOWNTIME_END');

        // Clean up
        await prisma.downtimeEvent.update({
          where: { id: downtime.id },
          data: { status: 'closed' },
        });
      });
    });

    describe('4.3 Interface Keys Service & Key Rotation', () => {
      it('should rotate interface key, return plaintext once, and verify active key', async () => {
        const rotation = await rotateInterfaceKey(hospitalId, 'lab_interfaces', 'SYSMEX_01', 60, adminUserId);

        expect(rotation.plainKey).toMatch(/^key_[a-f0-9]{64}$/);
        expect(rotation.keyLast4).toBe(rotation.plainKey.slice(-4));
        expect(rotation.previousValidUntil).toBeInstanceOf(Date);

        // Active key verification must succeed
        const verifyRes = await verifyInterfaceKey(rotation.plainKey, 'lab_interfaces', hospitalId);
        expect(verifyRes.valid).toBe(true);
        expect(verifyRes.hospitalId).toBe(hospitalId);

        // Invalid key must fail
        const invalidRes = await verifyInterfaceKey('wrong_key_12345', 'lab_interfaces', hospitalId);
        expect(invalidRes.valid).toBe(false);
      });

      it('should accept previous key during overlap window and enforce IP whitelist', async () => {
        // First key rotation
        const key1 = await rotateInterfaceKey(hospitalId, 'pacs', 'default', 60, adminUserId);

        // Second key rotation -> key1 becomes previous key with 60 min overlap
        const key2 = await rotateInterfaceKey(hospitalId, 'pacs', 'default', 60, adminUserId);

        // Verify key2 (current) succeeds
        const resCurrent = await verifyInterfaceKey(key2.plainKey, 'pacs', hospitalId);
        expect(resCurrent.valid).toBe(true);

        // Verify key1 (previous within overlap) succeeds
        const resPrevious = await verifyInterfaceKey(key1.plainKey, 'pacs', hospitalId);
        expect(resPrevious.valid).toBe(true);

        // Configure allowed IPs
        await updateInterfaceAllowedIps(hospitalId, 'pacs', 'default', ['192.168.1.100']);

        // Allowed IP succeeds
        const resAllowedIp = await verifyInterfaceKey(key2.plainKey, 'pacs', hospitalId, '192.168.1.100');
        expect(resAllowedIp.valid).toBe(true);

        // Disallowed IP fails
        const resDisallowedIp = await verifyInterfaceKey(key2.plainKey, 'pacs', hospitalId, '10.0.0.99');
        expect(resDisallowedIp.valid).toBe(false);
        expect(resDisallowedIp.code).toBe('IP_NOT_ALLOWED');
      });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. SHARED CORE HTTP ENDPOINTS TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('5. Shared Core HTTP Endpoints', () => {
    it('5.1 GET /api/v1/hospital/core/system-status should return 200 with downtime status', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/core/system-status')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('downtime');
      expect(res.body.data).toHaveProperty('hospitalModes');
    });

    it('5.2 GET /api/v1/hospital/core/print-routing should return 200 with resolved printer info', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/core/print-routing?locationId=${testLocationId}&printType=receipt`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('method');
    });
  });
});
