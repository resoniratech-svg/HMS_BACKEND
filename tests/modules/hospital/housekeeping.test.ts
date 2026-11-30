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

describe('Hospital Housekeeping & Tasks API (/api/v1/hospital/tasks & /housekeeping)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let adminToken: string;
  let testBed: any;
  let staffUser: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'housekeeping'],
    });

    const adminLogin = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    adminToken = adminLogin.body.data.accessToken;

    // Create staff member for assignment
    staffUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        name: 'Ramu Cleaner',
        email: `ramu.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'receptionist',
        passwordHash: fixture.adminUser.passwordHash,
        status: 'active',
        loginChannels: ['web'],
        extraAccess: { housekeeping: ['view', 'create', 'edit', 'approve'] },
      },
    });

    // Create bed for bed turnaround testing
    testBed = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'bed',
        code: `BED-${uniq().slice(0, 4)}`,
        name: 'General Ward Bed 101',
        bedStatus: 'occupied',
        bedStatusAt: new Date(),
        status: 'active',
      },
    });
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Bed Turnaround & Cleaning Workflows', () => {
    let bedCleaningTaskId: string;
    let manualTaskId: string;

    it('POST /housekeeping/bed-released marks bed cleaning and generates housekeeping task', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/housekeeping/bed-released`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          bedId: testBed.id,
          reason: 'Patient discharged from general ward',
          priority: 'high',
          assignedUserId: staffUser.id,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.bed.bedStatus).toBe('cleaning');
      expect(res.body.data.task.taskNo).toMatch(/^TSK-\d+/);
      expect(res.body.data.task.taskType).toBe('housekeeping');
      expect(res.body.data.task.status).toBe('pending');

      bedCleaningTaskId = res.body.data.task.id;
    });

    it('GET /tasks lists housekeeping tasks', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/tasks?type=housekeeping`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.items)).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);

      const found = res.body.data.items.find((t: any) => t.id === bedCleaningTaskId);
      expect(found).toBeDefined();
    });

    it('POST /tasks creates a manual cleaning task', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/tasks`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          taskType: 'housekeeping',
          title: 'OPD Corridor Floor Mopping & Sanitization',
          priority: 'normal',
          comment: 'Routine morning shift floor sanitization',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.taskNo).toMatch(/^TSK-\d+/);
      expect(res.body.data.status).toBe('pending');

      manualTaskId = res.body.data.id;
    });

    it('POST /tasks/:id/assign assigns task to staff member', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/tasks/${manualTaskId}/assign`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          assignedUserId: staffUser.id,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.assignedUserId).toBe(staffUser.id);
    });

    it('POST /tasks/:id/start sets task in progress', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/tasks/${bedCleaningTaskId}/start`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('in_progress');
      expect(res.body.data.startedAt).toBeDefined();
    });

    it('POST /tasks/:id/proof uploads proof photo of completed cleaning', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/tasks/${bedCleaningTaskId}/proof`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          url: 'https://storage.local/proof/bed_sanitized.jpg',
          name: 'Bed sanitized with linen replaced',
          comment: 'Cleaned with quaternary ammonium disinfectant',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.proof)).toBe(true);
      expect(res.body.data.proof.length).toBeGreaterThanOrEqual(1);
    });

    it('POST /tasks/:id/done marks task done and auto-transitions bed to available', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/tasks/${bedCleaningTaskId}/done`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ comment: 'Disinfected, fresh bedsheet and pillow cover placed' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('done');

      // Verify that bed became available
      const updatedBed = await prisma.location.findUnique({
        where: { id: testBed.id },
      });
      expect(updatedBed?.bedStatus).toBe('available');
    });

    it('POST /tasks/:id/verify verifies task completion by supervisor', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/tasks/${bedCleaningTaskId}/verify`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ comment: 'Inspection verified by shift supervisor' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('verified');
      expect(res.body.data.verifiedBy).toBe(fixture.adminUser.id);
    });

    it('POST /tasks/:id/escalate marks task priority urgent with reason', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/tasks/${manualTaskId}/escalate`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'VIP delegation inspection arriving in 15 minutes' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.priority).toBe('urgent');
    });

    it('GET /housekeeping/report aggregates turnaround metrics', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/housekeeping/report`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalTasks).toBeGreaterThanOrEqual(1);
      expect(res.body.data.verified).toBeGreaterThanOrEqual(1);
    });
  });
});
