import request from 'supertest';
import ExcelJS from 'exceljs';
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

describe('IT Portal - Phase 2 (Devices & Assets, Excel Import, Exit Collections, Printer Mapping)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;
  let adminToken: string;
  let itAdminToken: string;
  let itHelpdeskToken: string;
  let testCounterId: string;
  let testWardId: string;
  let testEmployeeId: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd', 'hr', 'it_management'],
    });
    hospitalId = fixture.hospital.id;
    adminUserId = fixture.adminUser.id;

    const adminLogin = await loginHospital(fixture.adminUser.email);
    adminToken = adminLogin.token;

    // Create test locations
    const counter = await prisma.location.create({
      data: {
        hospitalId,
        code: `CTR-${uniq().slice(-5)}`,
        name: 'Billing Counter 1',
        locationType: 'counter',
        status: 'active',
      },
    });
    testCounterId = counter.id;

    const ward = await prisma.location.create({
      data: {
        hospitalId,
        code: `WRD-${uniq().slice(-5)}`,
        name: 'General Ward 2',
        locationType: 'ward',
        status: 'active',
      },
    });
    testWardId = ward.id;

    const passwordHash = await hashPassword(PASSWORD);

    // Create IT Admin user
    const itAdminUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `itadmin-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'IT Admin Officer',
        role: 'it',
        subRole: 'it_admin',
        passwordHash,
        status: 'active',
        mustChangePassword: false,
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
        name: 'IT Helpdesk Officer',
        role: 'it',
        subRole: 'it_helpdesk',
        passwordHash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    const itHelpdeskLogin = await loginHospital(itHelpdeskUser.email);
    itHelpdeskToken = itHelpdeskLogin.token;

    // Create an employee for device assignment and exit testing
    const employee = await prisma.employee.create({
      data: {
        hospitalId,
        employeeCode: `EMP-${uniq().slice(-5)}`,
        fullName: 'Leaving Staff Tester',
        mobile: randomMobile(),
        email: `leaving-${uniq()}@test.com`,
        status: 'active',
        exit: {
          status: 'notice_period',
          last_working_day: '2026-11-30',
          checklist: {
            handover_completed: true,
            it_assets_returned: false,
          },
        },
      },
    });
    testEmployeeId = employee.id;
  });

  afterAll(async () => {
    await prisma.task.deleteMany({ where: { hospitalId } }).catch(() => {});
    await prisma.device.deleteMany({ where: { hospitalId } }).catch(() => {});
    await prisma.incident.deleteMany({ where: { hospitalId } }).catch(() => {});
    await prisma.employee.deleteMany({ where: { hospitalId } }).catch(() => {});
    await cleanupHospitalFixture(fixture.hospital.id);
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. DEVICES CRUD & QUERIES
  // ─────────────────────────────────────────────────────────────────────────────
  describe('1. Devices & Assets Register', () => {
    let createdDeviceId: string;
    const assetTag = `PC-${uniq().slice(-6)}`;

    it('1.1 should create a new device asset (POST /devices)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/devices')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({
          asset_tag: assetTag,
          device_type: 'desktop',
          make: 'Dell',
          model: 'OptiPlex 7090',
          serial_no: 'SN-998811',
          name: 'Counter 1 Desktop',
          location_id: testCounterId,
          status: 'working',
          capabilities: { ram_gb: 16, os: 'Windows 11' },
          purchase_date: '2025-06-15',
          warranty: { vendor: 'Dell Care', expiry_date: '2028-06-15' },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.assetTag).toBe(assetTag);
      expect(res.body.data.location.name).toBe('Billing Counter 1');
      createdDeviceId = res.body.data.id;
    });

    it('1.2 should reject duplicate asset tag with 409', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/devices')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({
          asset_tag: assetTag,
          device_type: 'desktop',
          name: 'Duplicate Tag PC',
        });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('DUPLICATE_ASSET_TAG');
    });

    it('1.3 should list devices with filters and search (GET /devices)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/it/devices?type=desktop&status=working&q=OptiPlex`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.items)).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.items[0].assetTag).toBe(assetTag);
    });

    it('1.4 should get single device by ID with full details (GET /devices/:id)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/it/devices/${createdDeviceId}`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(createdDeviceId);
      expect(res.body.data.make).toBe('Dell');
      expect(res.body.data.locationId).toBe(testCounterId);
    });

    it('1.5 should update device general attributes (PATCH /devices/:id)', async () => {
      const res = await request(app)
        .patch(`/api/v1/hospital/it/devices/${createdDeviceId}`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          name: 'Counter 1 Primary PC (Updated)',
          model: 'OptiPlex 7090 Plus',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Counter 1 Primary PC (Updated)');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. DEVICE LIFECYCLE OPERATIONS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('2. Device Lifecycle Transitions', () => {
    let lifecycleDeviceId: string;

    beforeAll(async () => {
      const device = await prisma.device.create({
        data: {
          hospitalId,
          assetTag: `TAB-${uniq().slice(-6)}`,
          deviceType: 'tablet',
          name: 'Nurse Rounding Tablet 3',
          locationId: testWardId,
          status: 'working',
        },
      });
      lifecycleDeviceId = device.id;
    });

    it('2.1 should move device to a new location (POST /devices/:id/move)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/devices/${lifecycleDeviceId}/move`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          locationId: testCounterId,
          reason: 'Transferred to billing counter for discharge documentation',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.locationId).toBe(testCounterId);
    });

    it('2.2 should issue personal device to staff member (POST /devices/:id/issue)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/devices/${lifecycleDeviceId}/issue`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          employeeId: testEmployeeId,
          notes: 'Issued for ward rounds',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.issuedTo).toBe(testEmployeeId);
      expect(res.body.data.issuedEmployee.fullName).toBe('Leaving Staff Tester');
    });

    it('2.3 should return issued device to IT store (POST /devices/:id/return)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/devices/${lifecycleDeviceId}/return`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          condition: 'Good working condition, screen intact',
          status: 'spare',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.issuedTo).toBeNull();
      expect(res.body.data.status).toBe('spare');
    });

    it('2.4 should change device status to lost and create an incident (POST /devices/:id/status)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/devices/${lifecycleDeviceId}/status`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          status: 'lost',
          reason: 'Missing from ward nursing station after night shift',
          createIncident: true,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('lost');
      expect(res.body.data.incidentId).toBeDefined();

      // Verify incident created in incidents table
      const incident = await prisma.incident.findUnique({
        where: { id: res.body.data.incidentId },
      });
      expect(incident).toBeDefined();
      expect(incident?.incidentType).toBe('device_loss');
    });

    it('2.5 should send device to repair and receive it back (POST /devices/:id/repair & /repair/return)', async () => {
      // 1. Send to repair (Admin only)
      const resRepair = await request(app)
        .post(`/api/v1/hospital/it/devices/${lifecycleDeviceId}/repair`)
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({
          vendor: 'Apple Authorized Service',
          reason: 'Cracked screen glass replacement',
          expectedBack: '2026-11-25',
          note: 'Service ticket #APP-99881',
        });

      expect(resRepair.status).toBe(200);
      expect(resRepair.body.data.status).toBe('in_repair');
      expect(resRepair.body.data.repairs.length).toBeGreaterThanOrEqual(1);

      // 2. Return from repair
      const resReturn = await request(app)
        .post(`/api/v1/hospital/it/devices/${lifecycleDeviceId}/repair/return`)
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({
          note: 'Screen replaced, device fully functional',
          status: 'working',
        });

      expect(resReturn.status).toBe(200);
      expect(resReturn.body.data.status).toBe('working');
      const latestRepair = resReturn.body.data.repairs[resReturn.body.data.repairs.length - 1];
      expect(latestRepair.returned_at).toBeDefined();
    });

    it('2.6 should retire a device permanently (POST /devices/:id/retire)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/devices/${lifecycleDeviceId}/retire`)
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({
          reason: 'Beyond economic repair, decommissioned for e-waste',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('retired');
    });

    it('2.7 should get complete chronological history log (GET /devices/:id/history)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/it/devices/${lifecycleDeviceId}/history`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(4);
      const changes = res.body.data.map((h: any) => h.change);
      expect(changes).toContain('move');
      expect(changes).toContain('issue');
      expect(changes).toContain('return');
      expect(changes).toContain('retire');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. EXCEL BULK DEVICE IMPORT
  // ─────────────────────────────────────────────────────────────────────────────
  describe('3. Excel Bulk Device Import', () => {
    let importId: string;
    const tag1 = `EX-${uniq().slice(-6)}`;
    const tag2 = `EX-${uniq().slice(-6)}`;

    it('3.1 should upload and parse Excel sheet for dry run (POST /devices/import)', async () => {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Devices');
      sheet.addRow(['asset_tag', 'device_type', 'name', 'make', 'model', 'serial_no', 'status', 'location_code']);
      sheet.addRow([tag1, 'laser_printer', 'OPD Laser Printer 1', 'HP', 'LaserJet Pro', 'HP-001', 'working', 'CTR-001']);
      sheet.addRow([tag2, 'barcode_scanner', 'Pharmacy Handheld Scanner', 'Honeywell', 'Voyager 1200g', 'HW-002', 'working', 'WRD-001']);

      const buffer = await workbook.xlsx.writeBuffer();

      const res = await request(app)
        .post('/api/v1/hospital/it/devices/import')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .attach('file', Buffer.from(buffer), 'devices.xlsx');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalRows).toBe(2);
      expect(res.body.data.validCount).toBe(2);
      expect(res.body.data.importId).toBeDefined();
      importId = res.body.data.importId;
    });

    it('3.2 should confirm staged Excel import (POST /devices/import/:id/confirm)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/devices/import/${importId}/confirm`)
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.importedCount).toBe(2);

      // Verify devices in database
      const created = await prisma.device.findMany({
        where: { hospitalId, assetTag: { in: [tag1, tag2] } },
      });
      expect(created.length).toBe(2);
    });

    it('3.3 should download device import template (GET /devices/import/template)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/devices/import/template')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
      expect(res.headers['content-disposition']).toContain('devices-import-template.xlsx');
    });

    it('3.4 should export devices to Excel with filters (GET /devices/export)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/devices/export?status=working')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
      expect(res.headers['content-disposition']).toContain('devices-export.xlsx');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. HR EXIT COLLECTIONS & CHECKLIST INTEGRATION
  // ─────────────────────────────────────────────────────────────────────────────
  describe('4. HR Exit Collections & Asset Recovery', () => {
    let exitLaptopId: string;

    beforeAll(async () => {
      const laptop = await prisma.device.create({
        data: {
          hospitalId,
          assetTag: `LAP-${uniq().slice(-6)}`,
          deviceType: 'laptop',
          name: 'Staff ThinkPad X1',
          issuedTo: testEmployeeId,
          status: 'working',
        },
      });
      exitLaptopId = laptop.id;
    });

    it('4.1 should list leaving staff with issued devices (GET /devices/exit-collections)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/it/devices/exit-collections')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);

      const staffItem = res.body.data.find((item: any) => item.employee.id === testEmployeeId);
      expect(staffItem).toBeDefined();
      expect(staffItem.devices.length).toBeGreaterThanOrEqual(1);
      expect(staffItem.devices[0].id).toBe(exitLaptopId);
    });

    it('4.2 should complete exit collection and update HR checklist (POST /devices/exit-collections/:employeeId/complete)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/devices/exit-collections/${testEmployeeId}/complete`)
        .set('Authorization', `Bearer ${itAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.itAssetsReturned).toBe(true);

      // Verify device was restored to pool
      const laptop = await prisma.device.findUnique({
        where: { id: exitLaptopId },
      });
      expect(laptop?.issuedTo).toBeNull();
      expect(laptop?.status).toBe('spare');

      // Verify HR checklist was updated
      const employee = await prisma.employee.findUnique({
        where: { id: testEmployeeId },
      });
      const exitData = employee?.exit as any;
      expect(exitData?.checklist?.it_assets_returned).toBe(true);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. PRINTER & DEVICE MAPPING
  // ─────────────────────────────────────────────────────────────────────────────
  describe('5. Printer & Device Mapping Engine', () => {
    let receiptPrinterId: string;
    let backupPrinterId: string;

    beforeAll(async () => {
      const p1 = await prisma.device.create({
        data: {
          hospitalId,
          assetTag: `PRN-${uniq().slice(-6)}`,
          deviceType: 'receipt_printer',
          name: 'POS Thermal Printer 1',
          status: 'working',
          capabilities: { paper_size: 'roll_80mm' },
        },
      });
      receiptPrinterId = p1.id;

      const p2 = await prisma.device.create({
        data: {
          hospitalId,
          assetTag: `PRN-${uniq().slice(-6)}`,
          deviceType: 'receipt_printer',
          name: 'Backup POS Printer 2',
          status: 'working',
          capabilities: { paper_size: 'roll_80mm' },
        },
      });
      backupPrinterId = p2.id;
    });

    it('5.1 should update place mapping (PUT /mapping/places/:locationId)', async () => {
      const res = await request(app)
        .put(`/api/v1/hospital/it/mapping/places/${testCounterId}`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          default_printer_id: receiptPrinterId,
          backup_printer_id: backupPrinterId,
          by_type: {
            receipt: { device_id: receiptPrinterId, paper_size: 'roll_80mm' },
            bill: { device_id: backupPrinterId, paper_size: 'A4' },
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.routing.default_printer_id).toBe(receiptPrinterId);
      expect(res.body.data.routing.backup_printer_id).toBe(backupPrinterId);
    });

    it('5.2 should get place mapping configuration (GET /mapping/places/:locationId)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/it/mapping/places/${testCounterId}`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.place.id).toBe(testCounterId);
      expect(res.body.data.routing.default_printer_id).toBe(receiptPrinterId);
      expect(Array.isArray(res.body.data.availablePrinters)).toBe(true);
    });

    it('5.3 should bulk copy mapping from one place to another (POST /mapping/copy)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/mapping/copy')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({
          fromLocationId: testCounterId,
          toLocationIds: [testWardId],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.copiedCount).toBe(1);

      // Verify copied configuration on testWardId
      const checkWard = await request(app)
        .get(`/api/v1/hospital/it/mapping/places/${testWardId}`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(checkWard.body.data.routing.default_printer_id).toBe(receiptPrinterId);
    });

    it('5.4 should execute test print and generate test page PDF (POST /mapping/places/:locationId/test-print)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/it/mapping/places/${testCounterId}/test-print`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({ printType: 'receipt' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.pdfBase64).toBeDefined();
      expect(res.body.data.resolvedPrinter?.deviceId).toBe(receiptPrinterId);
      expect(res.body.data.method).toBe('agent');
    });

    it('5.5 should check resolution via GET /mapping/resolve', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/it/mapping/resolve?locationId=${testCounterId}&printType=receipt`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.method).toBe('agent');
      expect(res.body.data.printer?.name).toBe('POS Thermal Printer 1');
    });

    it('5.6 should support RESTful aliases for mapping routes (GET /mapping, PUT /mapping/:id, POST /mapping/bulk-copy)', async () => {
      // GET /mapping
      const resList = await request(app)
        .get('/api/v1/hospital/it/mapping')
        .set('Authorization', `Bearer ${itHelpdeskToken}`);
      expect(resList.status).toBe(200);
      expect(resList.body.success).toBe(true);

      // GET /mapping/:locationId
      const resGet = await request(app)
        .get(`/api/v1/hospital/it/mapping/${testCounterId}`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`);
      expect(resGet.status).toBe(200);
      expect(resGet.body.data.place.id).toBe(testCounterId);

      // POST /mapping/bulk-copy
      const resCopy = await request(app)
        .post('/api/v1/hospital/it/mapping/bulk-copy')
        .set('Authorization', `Bearer ${itAdminToken}`)
        .send({
          fromLocationId: testCounterId,
          toLocationIds: [testWardId],
        });
      expect(resCopy.status).toBe(200);
      expect(resCopy.body.data.copiedCount).toBe(1);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 6. SUB-ROLE PERMISSION BOUNDARIES
  // ─────────────────────────────────────────────────────────────────────────────
  describe('6. Sub-role Permission Boundaries', () => {
    it('6.1 should block it_helpdesk from retiring devices (requires it_admin)', async () => {
      const device = await prisma.device.create({
        data: {
          hospitalId,
          assetTag: `PC-PERM-${uniq().slice(-5)}`,
          deviceType: 'desktop',
          name: 'Permission Test PC',
          status: 'working',
        },
      });

      const res = await request(app)
        .post(`/api/v1/hospital/it/devices/${device.id}/retire`)
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({ reason: 'Attempted retire by helpdesk' });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('6.2 should block it_helpdesk from bulk copy mapping (requires it_admin)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/it/mapping/copy')
        .set('Authorization', `Bearer ${itHelpdeskToken}`)
        .send({
          fromLocationId: testCounterId,
          toLocationIds: [testWardId],
        });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });
  });
});
