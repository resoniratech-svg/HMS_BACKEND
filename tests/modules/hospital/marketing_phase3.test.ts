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
import {
  haversineDistanceMeters,
  computeSpeedKmh,
  isSpeedOutlier,
  computeRouteMetrics,
  GeoPoint,
} from '../../../src/modules/hospital/marketing/tracking/tracking.utils';

describe('Marketing Portal - Phase 3 (Field Duty, Field Visits, Live Tracking)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;

  let marketingManagerUser: any;
  let managerToken: string;
  let proUser1: any;
  let proToken1: string;
  let proUser2: any;
  let proToken2: string;

  let testPartner: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: [
        'dashboard',
        'registration',
        'opd',
        'ipd',
        'billing',
        'reception',
        'marketing',
        'live_tracking',
      ],
    });
    hospitalId = fixture.hospital.id;
    adminUserId = fixture.adminUser.id;

    // Enable live_tracking feature in hospital package limits
    await prisma.hospital.update({
      where: { id: hospitalId },
      data: {
        limits: {
          access_features: ['live_tracking', 'web_portal'],
        },
      },
    });

    const passwordHash = await hashPassword(PASSWORD);

    // 1. Marketing Manager
    marketingManagerUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `mgr3-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'Manager Marketing Tester 3',
        role: 'marketing',
        subRole: 'marketing_manager',
        passwordHash,
        mustChangePassword: false,
        status: 'active',
        loginChannels: ['web'],
      },
    });
    const mgrLogin = await loginHospital(marketingManagerUser.email);
    managerToken = mgrLogin.token;

    // 2. PRO User 1 (Field Executive)
    proUser1 = await prisma.user.create({
      data: {
        hospitalId,
        email: `pro1-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'PRO Executive Field Tester 1',
        role: 'marketing',
        subRole: 'pro',
        passwordHash,
        mustChangePassword: false,
        status: 'active',
        loginChannels: ['web', 'doctor_app'],
      },
    });
    const proLogin1 = await loginHospital(proUser1.email);
    proToken1 = proLogin1.token;

    // 3. PRO User 2 (Second Field Executive)
    proUser2 = await prisma.user.create({
      data: {
        hospitalId,
        email: `pro2-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'PRO Executive Field Tester 2',
        role: 'marketing',
        subRole: 'pro',
        passwordHash,
        mustChangePassword: false,
        status: 'active',
        loginChannels: ['web', 'doctor_app'],
      },
    });
    const proLogin2 = await loginHospital(proUser2.email);
    proToken2 = proLogin2.token;

    // Create a referral partner for visit tests
    const refCode = `REF-P3-${uniq().slice(0, 6)}`;
    testPartner = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'referral_partner',
        name: 'Dr. Suresh Rao Clinic',
        code: refCode,
        status: 'active',
        attributes: {
          partner_type: 'clinic',
          referral_code: refCode,
          village: 'Kondapur',
          mobile: randomMobile(),
        },
      },
    });
  });

  afterAll(async () => {
    if (fixture) {
      await prisma.feedback.deleteMany({ where: { hospitalId } });
      await prisma.campaign.deleteMany({ where: { hospitalId } });
      await prisma.lead.deleteMany({ where: { hospitalId } });
      await prisma.healthCamp.deleteMany({ where: { hospitalId } });
      await prisma.fieldVisit.deleteMany({ where: { hospitalId } });
      await prisma.locationPoint.deleteMany({ where: { hospitalId } });
      await prisma.fieldDutySession.deleteMany({ where: { hospitalId } });
      await prisma.task.deleteMany({ where: { hospitalId } });
      await prisma.party.deleteMany({ where: { hospitalId } });
      await prisma.patient.deleteMany({ where: { hospitalId } });

      await cleanupHospitalFixture(hospitalId, fixture.plan.id);
    }
  });

  // =========================================================================
  // 1. GEO UTILITIES & ALGORITHMS (PART T1)
  // =========================================================================
  describe('1. Geo Tracking Utilities & Outlier Detection', () => {
    it('1.1 computes Haversine distance correctly between two GPS coordinates', () => {
      // Charminar to Golconda Fort (~9.4 km)
      // Charminar: 17.3616, 78.4747
      // Golconda: 17.3833, 78.4011
      const distM = haversineDistanceMeters(17.3616, 78.4747, 17.3833, 78.4011);
      expect(distM).toBeGreaterThan(8000);
      expect(distM).toBeLessThan(10000);
    });

    it('1.2 detects speed outlier (> 120 km/h)', () => {
      const t0 = new Date('2026-11-26T10:00:00Z');
      const t1 = new Date('2026-11-26T10:01:00Z'); // 1 minute later

      // 5 km in 1 min = 300 km/h -> outlier!
      const p1 = { lat: 17.3850, lng: 78.4867, recordedAt: t0 };
      const p2 = { lat: 17.4300, lng: 78.4867, recordedAt: t1 };

      const speed = computeSpeedKmh(p1, p2);
      expect(speed).toBeGreaterThan(120);

      const isOutlier = isSpeedOutlier(p1, p2, 120);
      expect(isOutlier).toBe(true);
    });

    it('1.3 does not flag normal vehicle speed as outlier (<= 120 km/h)', () => {
      const t0 = new Date('2026-11-26T10:00:00Z');
      const t1 = new Date('2026-11-26T10:05:00Z'); // 5 minutes later

      // 2.5 km in 5 minutes = 30 km/h -> normal!
      const p1 = { lat: 17.3850, lng: 78.4867, recordedAt: t0 };
      const p2 = { lat: 17.4075, lng: 78.4867, recordedAt: t1 };

      const speed = computeSpeedKmh(p1, p2);
      expect(speed).toBeLessThanOrEqual(120);

      const isOutlier = isSpeedOutlier(p1, p2, 120);
      expect(isOutlier).toBe(false);
    });

    it('1.4 detects stationary stops (>= 5 minutes within 100m)', () => {
      const startTime = new Date('2026-11-26T10:00:00Z');
      const points: GeoPoint[] = [];

      // 8 points over 8 minutes at roughly the same location (within 20m)
      for (let i = 0; i <= 8; i++) {
        points.push({
          lat: 17.3850 + (i * 0.00005), // ~5m shifts
          lng: 78.4867 + (i * 0.00005),
          recordedAt: new Date(startTime.getTime() + i * 60 * 1000),
          accuracyM: 10,
          isOutlier: false,
        });
      }

      // Then move away significantly
      points.push({
        lat: 17.4000,
        lng: 78.5000,
        recordedAt: new Date(startTime.getTime() + 15 * 60 * 1000),
        accuracyM: 12,
        isOutlier: false,
      });

      const metrics = computeRouteMetrics(points);
      expect(metrics.stationaryStopsCount).toBeGreaterThanOrEqual(1);
      expect(metrics.stationaryMinutes).toBeGreaterThanOrEqual(7);
      expect(metrics.totalDistanceKm).toBeGreaterThan(0);
    });
  });

  // =========================================================================
  // 2. FIELD DUTY ("MY DAY") LIFECYCLE
  // =========================================================================
  describe('2. Field Duty ("My Day") Lifecycle', () => {
    it('2.1 fails to start duty without tracking consent', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/marketing/my-day/start')
        .set('Authorization', `Bearer ${proToken1}`)
        .send({
          consent: {
            tracking_consent: false,
          },
        });

      expect(res.status).toBe(400);
    });

    it('2.2 starts duty session successfully with consent and initial location', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/marketing/my-day/start')
        .set('Authorization', `Bearer ${proToken1}`)
        .send({
          consent: {
            tracking_consent: true,
            battery_pct: 95,
          },
          startGeo: {
            lat: 17.4485,
            lng: 78.3742,
            accuracy_m: 12,
            address: 'Hitech City, Hyderabad',
          },
          batteryPct: 95,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('on_duty');
      expect(res.body.data.userId).toBe(proUser1.id);
      expect(res.body.data.startGeo.lat).toBe(17.4485);
    });

    it('2.3 prevents duplicate open duty sessions for the same user (409 DUTY_ALREADY_ACTIVE)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/marketing/my-day/start')
        .set('Authorization', `Bearer ${proToken1}`)
        .send({
          consent: {
            tracking_consent: true,
          },
        });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('DUTY_ALREADY_ACTIVE');
    });

    it('2.4 retrieves current duty status for active executive', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/my-day/status')
        .set('Authorization', `Bearer ${proToken1}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.active).toBe(true);
      expect(res.body.data.session.status).toBe('on_duty');
      expect(res.body.data.metrics).toBeDefined();
    });

    it('2.5 ingests location breadcrumbs during active duty', async () => {
      const now = new Date();
      const res = await request(app)
        .post('/api/v1/hospital/marketing/tracking/points')
        .set('Authorization', `Bearer ${proToken1}`)
        .send({
          points: [
            {
              lat: 17.4490,
              lng: 78.3750,
              accuracyM: 8.5,
              batteryPct: 92,
              recordedAt: new Date(now.getTime() + 60000).toISOString(),
            },
            {
              lat: 17.4520,
              lng: 78.3780,
              accuracyM: 9.0,
              batteryPct: 91,
              recordedAt: new Date(now.getTime() + 120000).toISOString(),
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.inserted).toBe(2);
    });

    it('2.6 marks excessive speed points as outliers during ingestion', async () => {
      const now = new Date();
      // 100km jump in 10 seconds -> definitely an outlier
      const res = await request(app)
        .post('/api/v1/hospital/marketing/tracking/points')
        .set('Authorization', `Bearer ${proToken1}`)
        .send({
          points: [
            {
              lat: 18.4520,
              lng: 79.3780,
              accuracyM: 5.0,
              batteryPct: 90,
              recordedAt: new Date(now.getTime() + 130000).toISOString(),
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);

      const latestPoint = await prisma.locationPoint.findFirst({
        where: { userId: proUser1.id },
        orderBy: { recordedAt: 'desc' },
      });
      expect(latestPoint?.isOutlier).toBe(true);
    });

    it('2.7 ends active duty session and computes summary', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/marketing/my-day/end')
        .set('Authorization', `Bearer ${proToken1}`)
        .send({
          endGeo: {
            lat: 17.4525,
            lng: 78.3785,
            accuracy_m: 10,
          },
          batteryPct: 85,
          endMode: 'manual',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('ended');
      expect(res.body.data.endMode).toBe('manual');
      expect(res.body.data.summary).toBeDefined();
      expect(res.body.data.summary.distance_km).toBeDefined();
    });

    it('2.8 retrieves duty summary after session has ended', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/my-day/summary')
        .set('Authorization', `Bearer ${proToken1}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.session.status).toBe('ended');
    });
  });

  // =========================================================================
  // 3. LIVE TRACKING ENTITLEMENTS & AUDITING (PART T2)
  // =========================================================================
  describe('3. Live Tracking Access Control & Audit Trails', () => {
    it('3.1 blocks live map access if package entitlement is missing (403 FEATURE_NOT_IN_PACKAGE)', async () => {
      // Temporarily strip live_tracking feature
      await prisma.hospital.update({
        where: { id: hospitalId },
        data: {
          limits: {
            access_features: ['web_portal'],
          },
        },
      });

      const res = await request(app)
        .get('/api/v1/hospital/marketing/tracking/live-map')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FEATURE_NOT_IN_PACKAGE');

      // Restore live_tracking feature
      await prisma.hospital.update({
        where: { id: hospitalId },
        data: {
          limits: {
            access_features: ['live_tracking', 'web_portal'],
          },
        },
      });
    });

    it('3.2 blocks PRO from viewing live map (manager only)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/tracking/live-map')
        .set('Authorization', `Bearer ${proToken1}`);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('3.3 allows Manager to view live map and audits view in audit_logs', async () => {
      // Start duty for proUser2 so they appear on live map
      await request(app)
        .post('/api/v1/hospital/marketing/my-day/start')
        .set('Authorization', `Bearer ${proToken2}`)
        .send({
          consent: { tracking_consent: true },
          startGeo: { lat: 17.4399, lng: 78.4983, accuracy_m: 10 },
          batteryPct: 88,
        });

      const res = await request(app)
        .get('/api/v1/hospital/marketing/tracking/live-map')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);

      const pro2Entry = res.body.data.find((e: any) => e.user.id === proUser2.id);
      expect(pro2Entry).toBeDefined();
      expect(pro2Entry.status).toBe('on_duty');

      // Check audit log entry
      const auditLog = await prisma.auditLog.findFirst({
        where: {
          hospitalId,
          userId: marketingManagerUser.id,
          action: 'marketing.tracking.live_map',
        },
      });
      expect(auditLog).toBeDefined();
    });

    it('3.4 allows PRO to view own route history', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/marketing/tracking/routes/${proUser1.id}`)
        .set('Authorization', `Bearer ${proToken1}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.userId).toBe(proUser1.id);
      expect(res.body.data.points).toBeDefined();
    });

    it('3.5 blocks PRO from viewing another PRO route history (403)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/marketing/tracking/routes/${proUser2.id}`)
        .set('Authorization', `Bearer ${proToken1}`);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('3.6 allows Manager to view any PRO route history and audits view', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/marketing/tracking/routes/${proUser1.id}`)
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const auditLog = await prisma.auditLog.findFirst({
        where: {
          hospitalId,
          userId: marketingManagerUser.id,
          action: 'marketing.tracking.route_history',
        },
      });
      expect(auditLog).toBeDefined();
    });
  });

  // =========================================================================
  // 4. FIELD VISITS LIFECYCLE
  // =========================================================================
  describe('4. Field Visits Lifecycle & Offline Sync', () => {
    let visitId: string;

    it('4.1 plans a field visit with partner and purpose', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/marketing/visits/plan')
        .set('Authorization', `Bearer ${proToken2}`)
        .send({
          partnerId: testPartner.id,
          purpose: 'relationship',
          plannedDate: new Date().toISOString().slice(0, 10),
          notes: 'Quarterly relationship meeting with clinic doctor',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.visitNo).toBeDefined();
      expect(res.body.data.status).toBe('planned');
      expect(res.body.data.partnerId).toBe(testPartner.id);

      visitId = res.body.data.id;
    });

    it('4.2 lists visits with role-based scoping (PRO sees own, Manager sees all)', async () => {
      // PRO 2 listing
      const resPro2 = await request(app)
        .get('/api/v1/hospital/marketing/visits')
        .set('Authorization', `Bearer ${proToken2}`);

      expect(resPro2.status).toBe(200);
      expect(resPro2.body.data.items.length).toBeGreaterThanOrEqual(1);
      expect(resPro2.body.data.items.every((v: any) => v.executive.id === proUser2.id)).toBe(true);

      // Manager listing
      const resMgr = await request(app)
        .get('/api/v1/hospital/marketing/visits')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(resMgr.status).toBe(200);
      expect(resMgr.body.data.items.some((v: any) => v.id === visitId)).toBe(true);
    });

    it('4.3 arrives at visit location (check-in)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/visits/${visitId}/arrive`)
        .set('Authorization', `Bearer ${proToken2}`)
        .send({
          geo: {
            lat: 17.4399,
            lng: 78.4983,
            accuracy_m: 8,
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('in_progress');
      expect(res.body.data.arrivedAt).toBeDefined();
    });

    it('4.4 completes visit, updates outcome and partner last_visit_at', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/visits/${visitId}/complete`)
        .set('Authorization', `Bearer ${proToken2}`)
        .send({
          geo: {
            lat: 17.4401,
            lng: 78.4985,
            accuracy_m: 9,
          },
          peopleMet: 'Dr. Suresh Rao and Clinic Admin',
          notes: 'Discussed cardiology and orthopaedics referral packages',
          outcome: 'Agreed to refer 5 patients monthly',
          nextVisitDate: '2026-12-15',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('done');
      expect(res.body.data.peopleMet).toContain('Dr. Suresh Rao');

      // Verify partner's last_visit_at attribute was updated
      const updatedPartner = await prisma.party.findUnique({
        where: { id: testPartner.id },
      });
      const attrs = updatedPartner?.attributes as any;
      expect(attrs.last_visit_at).toBeDefined();
    });

    it('4.5 cancels a planned visit with cancellation reason', async () => {
      // Plan a second visit to cancel
      const planRes = await request(app)
        .post('/api/v1/hospital/marketing/visits/plan')
        .set('Authorization', `Bearer ${proToken2}`)
        .send({
          partnerId: testPartner.id,
          purpose: 'complaint',
          notes: 'Visit to be cancelled',
        });
      const toCancelId = planRes.body.data.id;

      const res = await request(app)
        .post(`/api/v1/hospital/marketing/visits/${toCancelId}/cancel`)
        .set('Authorization', `Bearer ${proToken2}`)
        .send({
          reason: 'Doctor was called for an emergency surgery',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('cancelled');
      expect(res.body.data.notes).toContain('Cancellation Reason: Doctor was called');
    });

    it('4.6 offline syncs field visits idempotently via clientRef', async () => {
      const clientRef1 = `SYNC-REF-${uniq()}`;
      const clientRef2 = `SYNC-REF-${uniq()}`;

      // First sync: creates both visits
      const resSync1 = await request(app)
        .post('/api/v1/hospital/marketing/visits/sync')
        .set('Authorization', `Bearer ${proToken2}`)
        .send({
          visits: [
            {
              clientRef: clientRef1,
              partnerId: testPartner.id,
              purpose: 'new_partner',
              status: 'done',
              peopleMet: 'Staff Nurse Geeta',
              notes: 'Offline completed visit 1',
              outcome: 'Introduced camp program',
            },
            {
              clientRef: clientRef2,
              purpose: 'camp_planning',
              village: 'Madhapur',
              status: 'done',
              notes: 'Offline completed visit 2',
            },
          ],
        });

      expect(resSync1.status).toBe(200);
      expect(resSync1.body.success).toBe(true);
      expect(resSync1.body.data.created).toBe(2);
      expect(resSync1.body.data.updated).toBe(0);

      // Second sync: same payload should update idempotently, not create duplicates
      const resSync2 = await request(app)
        .post('/api/v1/hospital/marketing/visits/sync')
        .set('Authorization', `Bearer ${proToken2}`)
        .send({
          visits: [
            {
              clientRef: clientRef1,
              partnerId: testPartner.id,
              purpose: 'new_partner',
              status: 'done',
              notes: 'Offline completed visit 1 - updated with more notes',
            },
            {
              clientRef: clientRef2,
              purpose: 'camp_planning',
              village: 'Madhapur',
              status: 'done',
              notes: 'Offline completed visit 2 - updated',
            },
          ],
        });

      expect(resSync2.status).toBe(200);
      expect(resSync2.body.data.created).toBe(0);
      expect(resSync2.body.data.updated).toBe(2);

      // Verify records in DB
      const syncedVisit = await prisma.fieldVisit.findUnique({
        where: {
          uq_field_visits_user_client_ref: {
            hospitalId,
            userId: proUser2.id,
            clientRef: clientRef1,
          },
        },
      });
      expect(syncedVisit).toBeDefined();
      expect(syncedVisit?.notes).toContain('updated with more notes');
    });
  });
});
