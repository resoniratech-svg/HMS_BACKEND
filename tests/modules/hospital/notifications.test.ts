import request from 'supertest';
import app from '../../../src/app';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  HOSPITAL_API,
  PASSWORD,
} from '../../helpers/hospitalTestHelper';
import { createNotification } from '../../../src/modules/hospital/notifications/notifications.service';

describe('Hospital Notifications API (/api/v1/hospital/notifications)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let adminToken: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'notifications'],
    });

    const adminLogin = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    adminToken = adminLogin.body.data.accessToken;

    // Seed test notifications
    await createNotification(fixture.hospital.id, fixture.adminUser.id, {
      type: 'test_alert',
      title: 'Welcome to Hospital Administration',
      body: 'Your administrative portal has been provisioned.',
    });

    await createNotification(fixture.hospital.id, fixture.adminUser.id, {
      type: 'security_alert',
      title: 'Shift Log Completed',
      body: 'Evening shift cash ledger reconciled.',
    });
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  it('GET /notifications lists user in-app notifications and unread count', async () => {
    const res = await request(app)
      .get(`${HOSPITAL_API}/notifications`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.notifications.length).toBeGreaterThanOrEqual(2);
    expect(res.body.unreadCount).toBeGreaterThanOrEqual(2);
  });

  it('PATCH /notifications/:id/read marks single notification as read', async () => {
    const listRes = await request(app)
      .get(`${HOSPITAL_API}/notifications`)
      .set('Authorization', `Bearer ${adminToken}`);

    const targetId = listRes.body.notifications[0].id;

    const readRes = await request(app)
      .patch(`${HOSPITAL_API}/notifications/${targetId}/read`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(readRes.status).toBe(200);
    expect(readRes.body.success).toBe(true);
    expect(readRes.body.data.readAt).toBeDefined();
  });

  it('PATCH /notifications/read-all marks all unread notifications as read', async () => {
    const res = await request(app)
      .patch(`${HOSPITAL_API}/notifications/read-all`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.updatedCount).toBeGreaterThanOrEqual(1);

    const checkRes = await request(app)
      .get(`${HOSPITAL_API}/notifications?unreadOnly=true`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(checkRes.body.notifications.length).toBe(0);
    expect(checkRes.body.unreadCount).toBe(0);
  });

  it('GET and PATCH /notifications/preferences manages notification channel settings', async () => {
    const getRes = await request(app)
      .get(`${HOSPITAL_API}/notifications/preferences`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(getRes.status).toBe(200);
    expect(getRes.body.data.inApp).toBe(true);

    const updateRes = await request(app)
      .patch(`${HOSPITAL_API}/notifications/preferences`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ inApp: true, email: true, sms: false, whatsapp: true });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.whatsapp).toBe(true);
  });
});
