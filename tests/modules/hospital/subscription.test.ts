import request from 'supertest';
import app from '../../../src/app';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  HOSPITAL_API,
  PASSWORD,
} from '../../helpers/hospitalTestHelper';

describe('Hospital Subscription & Support API (/api/v1/hospital/subscription & /support)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let adminToken: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'subscription', 'support'],
    });

    const adminLogin = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    adminToken = adminLogin.body.data.accessToken;
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  it('GET /subscription/package returns plan package details and limit utilization', async () => {
    const res = await request(app)
      .get(`${HOSPITAL_API}/subscription/package`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.hospital.name).toBe(fixture.hospital.name);
    expect(res.body.data.package.limits).toBeDefined();
    expect(res.body.data.package.limits.users.used).toBeGreaterThanOrEqual(1);
  });

  it('POST /subscription/upgrade-request creates a support ticket requesting package upgrade', async () => {
    const res = await request(app)
      .post(`${HOSPITAL_API}/subscription/upgrade-request`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        notes: 'Requesting 25 additional beds and MRD module expansion',
        extraBeds: 25,
        modules: ['mrd'],
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.ticketNo).toMatch(/^TKT/);
    expect(res.body.data.category).toBe('billing');
  });

  it('GET /subscription/invoices returns hospital platform invoices list', async () => {
    const res = await request(app)
      .get(`${HOSPITAL_API}/subscription/invoices`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.invoices)).toBe(true);
  });

  it('POST /support/tickets creates a new technical support ticket and appends messages', async () => {
    const ticketRes = await request(app)
      .post(`${HOSPITAL_API}/support/tickets`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        subject: 'Questions regarding statutory compliance reminders',
        description: 'Need guidance on configuring 30-day municipal alert thresholds.',
        category: 'billing',
        priority: 'medium',
      });

    expect(ticketRes.status).toBe(201);
    expect(ticketRes.body.success).toBe(true);
    expect(ticketRes.body.data.ticketNo).toMatch(/^TKT/);
    const ticketId = ticketRes.body.data.id;

    // Add message
    const msgRes = await request(app)
      .post(`${HOSPITAL_API}/support/tickets/${ticketId}/messages`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ text: 'Attaching sample notification preference.' });

    expect(msgRes.status).toBe(201);
    expect(msgRes.body.success).toBe(true);
    expect(msgRes.body.data.message.text).toContain('Attaching sample');

    // List tickets
    const listRes = await request(app)
      .get(`${HOSPITAL_API}/support/tickets`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.tickets.length).toBeGreaterThanOrEqual(1);
  });

  it('GET /support/announcements retrieves platform maintenance alerts', async () => {
    const res = await request(app)
      .get(`${HOSPITAL_API}/support/announcements`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
  });
});
