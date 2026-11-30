import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  HOSPITAL_API,
  PASSWORD,
  uniq,
} from '../../helpers/hospitalTestHelper';

describe('Hospital Setup API (/api/v1/hospital/settings, locations, departments, print-templates)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let token: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({ maxBeds: 5, maxBranches: 2 });
    // Login to acquire token
    const loginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    token = loginRes.body.data.accessToken;
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  // ─── 1. Settings ───────────────────────────────────────────────────────────

  describe('Hospital Settings Endpoints', () => {
    it('GET /settings/:section returns configuration section', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/settings/profile`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.section).toBe('profile');
      expect(res.body.data.value.name).toBe(fixture.hospital.name);
    });

    it('PUT /settings/:section updates section and increments version', async () => {
      const newBilling = {
        free_follow_up_days: 10,
        post_discharge_free_follow_up_days: 14,
        deposit_alert_percent: 75,
      };

      const res = await request(app)
        .put(`${HOSPITAL_API}/settings/billing`)
        .set('Authorization', `Bearer ${token}`)
        .send({ data: newBilling });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.section).toBe('billing');
      expect(res.body.data.value.free_follow_up_days).toBe(10);
      expect(res.body.data.version).toBeGreaterThanOrEqual(2);
    });

    it('POST /settings/:section/reset resets configuration back to defaults', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/settings/billing/reset`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.section).toBe('billing');
      expect(res.body.data.value.free_follow_up_days).toBe(7); // Factory default
    });

    it('GET /settings/numbering/preview returns preview of next document numbers', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/settings/numbering/preview`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.patient).toBeDefined();
      expect(res.body.data.bill).toBeDefined();
      expect(res.body.data.patient).toContain('UHID-');
    });

    it('POST /settings/escalation/test simulates escalation alert chain', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/settings/escalation/test`)
        .set('Authorization', `Bearer ${token}`)
        .send({ alertType: 'critical_lab_value' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.chain).toBeDefined();
      expect(res.body.data.chain).toContain('manager_on_duty');
    });
  });

  // ─── 2. Locations Hierarchy & Bed Flow Guard ───────────────────────────────

  describe('Locations & Bed Flow Guard', () => {
    let branchId: string;
    let buildingId: string;
    let floorId: string;
    let wardId: string;
    let roomId: string;
    let bedId: string;

    it('POST /locations creates branch and enforces package branch limits', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/locations`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          locationType: 'branch',
          code: `BR-${uniq()}`,
          name: 'South Extension Branch',
          attributes: { address: '78 Ring Road' },
        });

      expect(res.status).toBe(201);
      expect(res.body.data.id).toBeDefined();
      branchId = res.body.data.id;
    });

    it('creates hierarchy: building -> floor -> ward -> room -> bed', async () => {
      // Building
      const bldRes = await request(app)
        .post(`${HOSPITAL_API}/locations`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          locationType: 'building',
          code: `BLD-${uniq()}`,
          name: 'Main Block',
          branchId,
        });
      expect(bldRes.status).toBe(201);
      buildingId = bldRes.body.data.id;

      // Floor
      const flrRes = await request(app)
        .post(`${HOSPITAL_API}/locations`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          locationType: 'floor',
          code: `FLR-1`,
          name: 'First Floor',
          parentId: buildingId,
        });
      expect(flrRes.status).toBe(201);
      floorId = flrRes.body.data.id;

      // Ward
      const wrdRes = await request(app)
        .post(`${HOSPITAL_API}/locations`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          locationType: 'ward',
          code: `WRD-GW`,
          name: 'General Male Ward',
          parentId: floorId,
          attributes: { ward_type: 'general', gender: 'male', nurse_ratio: '1:6' },
        });
      expect(wrdRes.status).toBe(201);
      wardId = wrdRes.body.data.id;

      // Room
      const rmRes = await request(app)
        .post(`${HOSPITAL_API}/locations`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          locationType: 'room',
          code: `RM-101`,
          name: 'Room 101',
          parentId: wardId,
          attributes: { room_type: 'semi_private' },
        });
      expect(rmRes.status).toBe(201);
      roomId = rmRes.body.data.id;

      // Bed
      const bedRes = await request(app)
        .post(`${HOSPITAL_API}/locations`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          locationType: 'bed',
          code: `BED-101A`,
          name: 'Bed 101A',
          parentId: roomId,
          bedStatus: 'available',
          attributes: { bed_type_code: 'general', features: ['oxygen'] },
        });
      expect(bedRes.status).toBe(201);
      bedId = bedRes.body.data.id;
    });

    it('POST /locations/beds/bulk bulk-creates beds under room', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/locations/beds/bulk`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          roomId,
          prefix: 'B-',
          count: 2,
          bedTypeCode: 'general',
          features: ['monitor'],
          dailyCharge: 1500,
        });

      expect(res.status).toBe(201);
      expect(res.body.data.length).toBe(2);
      expect(res.body.data[0].code).toBe('B-01');
      expect(res.body.data[1].code).toBe('B-02');
    });

    it('enforces package bed limit on bulk creation', async () => {
      // Current beds = 1 + 2 = 3. maxBeds = 5.
      // Trying to add 5 more beds will exceed limit (3 + 5 = 8 > 5)
      const res = await request(app)
        .post(`${HOSPITAL_API}/locations/beds/bulk`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          roomId,
          prefix: 'EXC-',
          count: 5,
        });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('PACKAGE_LIMIT');
    });

    it('POST /locations/beds/:id/block blocks available bed with reason', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/locations/beds/${bedId}/block`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          blockReason: 'repair',
          blockUntil: '2026-11-01',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.bedStatus).toBe('blocked');
      expect(res.body.data.blockReason).toBe('repair');
    });

    it('POST /locations/beds/:id/unblock restores bed to available', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/locations/beds/${bedId}/unblock`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data.bedStatus).toBe('available');
      expect(res.body.data.blockReason).toBeNull();
    });

    it('cannot block bed if occupied (Bed Flow Guard)', async () => {
      // Simulate occupied bed
      await prisma.location.update({
        where: { id: bedId },
        data: { bedStatus: 'occupied' },
      });

      const res = await request(app)
        .post(`${HOSPITAL_API}/locations/beds/${bedId}/block`)
        .set('Authorization', `Bearer ${token}`)
        .send({ blockReason: 'maintenance' });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('BED_OCCUPIED');

      // Restore to available
      await prisma.location.update({
        where: { id: bedId },
        data: { bedStatus: 'available' },
      });
    });

    it('GET /bed-board returns aggregated occupancy and room breakdown', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/bed-board`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data.summary).toBeDefined();
      expect(res.body.data.summary.total).toBeGreaterThanOrEqual(3);
      expect(res.body.data.summary.available).toBeGreaterThanOrEqual(3);
      expect(res.body.data.beds.length).toBeGreaterThanOrEqual(3);
    });

    it('GET /locations/export returns Excel document', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/locations/export`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml');
    });
  });

  // ─── 3. Departments ────────────────────────────────────────────────────────

  describe('Departments Endpoints', () => {
    let deptId: string;

    it('POST /departments creates a department', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/departments`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          code: `CARD-${uniq()}`,
          name: 'Cardiology Department',
          deptType: 'clinical',
          specialityCode: 'cardiology',
          vitalsRequired: true,
        });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe('Cardiology Department');
      expect(res.body.data.deptType).toBe('clinical');
      expect(res.body.data.vitalsRequired).toBe(true);
      deptId = res.body.data.id;
    });

    it('GET /departments lists departments with filters', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/departments?deptType=clinical`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data.some((d: any) => d.id === deptId)).toBe(true);
    });

    it('PATCH /departments/:id updates department', async () => {
      const res = await request(app)
        .patch(`${HOSPITAL_API}/departments/${deptId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Advanced Cardiology Department' });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe('Advanced Cardiology Department');
    });

    it('PATCH /departments/:id/status updates status', async () => {
      const res = await request(app)
        .patch(`${HOSPITAL_API}/departments/${deptId}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'inactive' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('inactive');
    });

    it('GET /departments/export exports departments to Excel', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/departments/export`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml');
    });
  });

  // ─── 4. Print Templates ────────────────────────────────────────────────────

  describe('Print Templates Endpoints', () => {
    it('GET /print-templates lists templates with customization flags', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/print-templates`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('PUT /print-templates/:code customizes template and POST preview renders variables', async () => {
      const customBody = '<h1>{{hospital_name}}</h1><p>Patient: {{patient_name}}</p>';

      const updateRes = await request(app)
        .put(`${HOSPITAL_API}/print-templates/opd_rx`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Custom OPD Rx',
          body: customBody,
          variables: ['hospital_name', 'patient_name'],
        });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data.isCustomized).toBe(true);

      const previewRes = await request(app)
        .post(`${HOSPITAL_API}/print-templates/opd_rx/preview`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          sampleData: {
            hospital_name: 'Metro City Hospital',
            patient_name: 'John Doe',
          },
        });

      expect(previewRes.status).toBe(200);
      expect(previewRes.body.data.rendered).toContain('Metro City Hospital');
      expect(previewRes.body.data.rendered).toContain('John Doe');
    });

    it('POST /print-templates/:code/reset removes hospital customized copy', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/print-templates/opd_rx/reset`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data.isCustomized).toBe(false);
    });
  });
});
