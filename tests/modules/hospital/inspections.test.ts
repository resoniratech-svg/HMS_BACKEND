import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  HOSPITAL_API,
  PASSWORD,
  uniq,
  randomMobile,
} from '../../helpers/hospitalTestHelper';

describe('Hospital Inspections & Compliance API (/api/v1/hospital/compliance)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let adminToken: string;
  let testDepartment: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'inspections'],
    });

    const adminLogin = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    adminToken = adminLogin.body.data.accessToken;

    testDepartment = await prisma.department.create({
      data: {
        hospitalId: fixture.hospital.id,
        code: `QA-${uniq()}`,
        name: 'Quality Assurance & Infection Control',
        deptType: 'clinical',
        status: 'active',
      },
    });
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Inspections & Action Items Lifecycle', () => {
    let testInspectionId: string;
    let testLicenceId: string;

    it('POST /compliance creates an inspection record with INS- prefix', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/compliance`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          recordType: 'inspection',
          category: 'external',
          authority: 'Fire Safety & Disaster Dept',
          departmentId: testDepartment.id,
          title: 'Annual Fire Safety & Emergency Evacuation Audit',
          inspector: { name: 'Officer Sharma', designation: 'Chief Fire Inspector' },
          eventDate: '2026-10-01',
          checklistCode: 'FIRE-SAF-01',
          scorePercent: 88.5,
          result: 'passed_with_observations',
          findings: [
            {
              finding: 'Basement fire extinguisher pressure pin loose',
              severity: 'minor',
              recommendation: 'Replace pin and test discharge nozzle',
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.recordNo).toMatch(/^INS-\d+/);
      expect(res.body.data.status).toBe('open');
      expect(res.body.data.result).toBe('passed_with_observations');

      testInspectionId = res.body.data.id;
    });

    it('POST /compliance creates a statutory licence record with LIC- prefix', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/compliance`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          recordType: 'licence',
          authority: 'State Pollution Control Board',
          title: 'Bio-Medical Waste Authorization Certificate',
          licenceNumber: 'BMW-AUTH-2026-99',
          expiryDate: '2027-10-01',
          nextDueDate: '2027-08-01',
          reminderDays: [60, 30, 7],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.recordNo).toMatch(/^LIC-\d+/);
      expect(res.body.data.status).toBe('active');
      expect(res.body.data.licenceNumber).toBe('BMW-AUTH-2026-99');

      testLicenceId = res.body.data.id;
    });

    it('GET /compliance lists records with filtering and pagination', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/compliance?type=inspection`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.items)).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);

      const found = res.body.data.items.find((i: any) => i.id === testInspectionId);
      expect(found).toBeDefined();
      expect(found.title).toContain('Fire Safety');
    });

    it('GET /compliance/:id retrieves inspection record details', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/compliance/${testInspectionId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(testInspectionId);
      expect(res.body.data.department).toBeDefined();
    });

    it('POST /compliance/:id/actions creates a remediation task in tasks table', async () => {
      const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

      const res = await request(app)
        .post(`${HOSPITAL_API}/compliance/${testInspectionId}/actions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Replace pressure pin on basement fire extinguisher',
          description: 'Procure and fit manufacturer certified pin before re-inspection',
          priority: 'high',
          dueAt: futureDate,
          findingIndex: 0,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.taskNo).toMatch(/^TSK-\d+/);
      expect(res.body.data.taskType).toBe('inspection_action');
      expect(res.body.data.sourceId).toBe(testInspectionId);
      expect(res.body.data.priority).toBe('high');
    });

    it('POST /compliance/:id/attachments uploads an audit evidence document', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/compliance/${testInspectionId}/attachments`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Fire_Audit_Report_Signed.pdf',
          url: 'https://storage.local/uploads/fire_audit.pdf',
          fileType: 'application/pdf',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.attachments)).toBe(true);
      expect(res.body.data.attachments.length).toBeGreaterThanOrEqual(1);
    });

    it('POST /compliance/:id/close marks inspection as closed', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/compliance/${testInspectionId}/close`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ comment: 'All observations reviewed and corrective tasks tracked' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('closed');
    });

    it('GET /compliance/export generates Excel spreadsheet', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/compliance/export`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml');
    });

    it('GET /compliance/:id/print generates printable PDF report', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/compliance/${testInspectionId}/print`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('application/pdf');
    });
  });
});
