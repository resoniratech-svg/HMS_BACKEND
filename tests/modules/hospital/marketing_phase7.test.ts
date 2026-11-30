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
  runMarketingAutoCheckout,
  runMarketingNoUpdateAlerts,
  runMarketingInactivePartners,
  runMarketingLocationRetentionPurge,
  runMarketingFeedbackTriggers,
} from '../../../src/jobs/hospital/marketingScheduledJobs';

jest.setTimeout(60000);

describe('Marketing Portal - Phase 7 (Dashboard, Reports, Settings & Cron Jobs)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let hospitalCode: string;
  let adminUserId: string;

  let marketingManagerUser: any;
  let managerToken: string;
  let proUser: any;
  let proToken: string;

  let testPartner: any;
  let testLead: any;
  let testCamp: any;
  let testDutySession: any;
  let testVisit: any;
  let testPatient: any;
  let testEncounter: any;
  let testFeedback: any;
  let testIncident: any;
  let testPaymentOut: any;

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
    hospitalCode = fixture.hospital.code;
    adminUserId = fixture.adminUser.id;

    const passwordHash = await hashPassword(PASSWORD);

    // 1. Marketing Manager
    marketingManagerUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `mgr7-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'Manager Marketing Tester 7',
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

    // 2. PRO (Field Executive)
    proUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `pro7-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'PRO Tester 7',
        role: 'marketing',
        subRole: 'pro',
        passwordHash,
        mustChangePassword: false,
        status: 'active',
        loginChannels: ['web'],
      },
    });
    const proLogin = await loginHospital(proUser.email);
    proToken = proLogin.token;

    // 3. Referral Partner
    testPartner = await prisma.party.create({
      data: {
        hospitalId,
        name: 'Dr. Partner Tester 7',
        code: `REF-P7-${uniq()}`,
        partyType: 'referral_partner',
        status: 'active',
        attributes: {
          referral_code: `REF-P7-${uniq()}`,
          partner_type: 'rmp',
          village: 'Kondapur',
          district: 'Rangareddy',
          mobile: '9876543201',
          last_referral_at: new Date().toISOString(),
        },
      },
    });

    // 4. Field Duty Session
    testDutySession = await prisma.fieldDutySession.create({
      data: {
        hospitalId,
        userId: proUser.id,
        status: 'on_duty',
        startedAt: new Date(),
        consent: { tracking_consent: true },
        summary: {
          distance_km: 12.5,
          stationary_stops_count: 3,
        },
      },
    });

    // 5. Field Visit
    testVisit = await prisma.fieldVisit.create({
      data: {
        hospitalId,
        userId: proUser.id,
        partnerId: testPartner.id,
        visitNo: `VIS-P7-${uniq()}`,
        village: 'Kondapur',
        plannedDate: new Date(),
        status: 'done',
        purpose: 'relationship',
        arrivedAt: new Date(),
        leftAt: new Date(),
      },
    });

    // 6. Lead
    testLead = await prisma.lead.create({
      data: {
        hospitalId,
        leadNo: `LEAD-P7-${uniq()}`,
        source: 'walk_in',
        name: 'Prospective Patient 7',
        mobile: '9876543202',
        status: 'new',
        assignedTo: proUser.id,
      },
    });

    // 7. Health Camp
    testCamp = await prisma.healthCamp.create({
      data: {
        hospitalId,
        campNo: `CAMP-P7-${uniq()}`,
        campCode: `CP7-${uniq().slice(0, 4)}`,
        name: 'Community Wellness Camp 7',
        campType: 'general',
        campDate: new Date(),
        venue: { address: 'Kondapur Community Hall', village: 'Kondapur' },
        status: 'done',
        budget: 15000,
        participants: [
          { name: 'Participant 1', screened: true, followUp: true },
          { name: 'Participant 2', screened: true, followUp: false },
        ],
      },
    });

    // 8. Patient with marketing consent
    testPatient = await prisma.patient.create({
      data: {
        hospitalId,
        title: 'Ms',
        patientNo: `PAT-P7-${uniq()}`,
        fullName: 'Consented Patient 7',
        mobile: '9876543203',
        gender: 'female',
        marketingConsent: true,
      },
    });

    // 9. Encounter with referral
    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterNo: `ENC-P7-${uniq()}`,
        encounterType: 'opd',
        status: 'completed',
        referral: {
          type: 'partner',
          ref_id: testPartner.id,
          code: (testPartner.attributes as any).referral_code,
          name: testPartner.name,
        },
      },
    });

    // 10. Feedback
    testFeedback = await prisma.feedback.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterId: testEncounter.id,
        trigger: 'opd_completed',
        channel: 'sms',
        status: 'submitted',
        ratings: { overall: 4, cleanliness: 5, staff_behavior: 4 },
        recommend: true,
        submittedAt: new Date(),
      },
    });

    // 11. Incident Complaint
    testIncident = await prisma.incident.create({
      data: {
        hospitalId,
        incidentNo: `INC-P7-${uniq()}`,
        incidentType: 'complaint',
        occurredAt: new Date(),
        description: 'Wait time exceeded 30 mins at billing desk',
        harmLevel: 'none',
        reportedBy: marketingManagerUser.id,
        status: 'under_review',
        complaint: {
          complainant_name: 'Aggrieved Relative',
          category: 'billing',
        },
        review: {
          corrective_action: 'Additional billing clerk deployed during peak hours',
        },
      },
    });

    // 12. Payment Out (Commission Statement)
    testPaymentOut = await prisma.paymentOut.create({
      data: {
        hospitalId,
        voucherNo: `VCH-P7-${uniq()}`,
        payeeType: 'referral_partner',
        payeePartyId: testPartner.id,
        gross: 5000,
        tdsAmount: 500,
        net: 4500,
        status: 'paid',
        paidOn: new Date(),
        statement: {
          kind: 'referral_partner',
          period: '2026-11',
          referral_count: 5,
        },
      },
    });
  });

  afterAll(async () => {
    await prisma.feedback.deleteMany({ where: { hospitalId } });
    await prisma.encounter.deleteMany({ where: { hospitalId } });
    await prisma.patient.deleteMany({ where: { hospitalId } });
    await prisma.locationPoint.deleteMany({ where: { hospitalId } });
    await prisma.fieldVisit.deleteMany({ where: { hospitalId } });
    await prisma.fieldDutySession.deleteMany({ where: { hospitalId } });
    await prisma.healthCamp.deleteMany({ where: { hospitalId } });
    await prisma.lead.deleteMany({ where: { hospitalId } });
    await prisma.paymentOut.deleteMany({ where: { hospitalId } });
    await prisma.downtimeEvent.deleteMany({ where: { hospitalId } });
    await prisma.incident.deleteMany({ where: { hospitalId } });
    await prisma.party.deleteMany({ where: { hospitalId } });
    await prisma.hospitalSetting.deleteMany({ where: { hospitalId, section: 'marketing' } });
    await prisma.notification.deleteMany({ where: { hospitalId } });
    await prisma.user.deleteMany({ where: { hospitalId } });
    await cleanupHospitalFixture(fixture.hospital.id);
  });

  // =========================================================================
  // 1. DASHBOARD TESTS
  // =========================================================================
  describe('Marketing Dashboard', () => {
    it('returns dashboard KPI metrics successfully', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/dashboard/kpis')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('activeExecutives');
      expect(res.body.data.activeExecutives).toBeGreaterThanOrEqual(1);
      expect(res.body.data).toHaveProperty('visitsToday');
      expect(res.body.data.visitsToday.completed).toBeGreaterThanOrEqual(1);
      expect(res.body.data).toHaveProperty('campsThisMonth');
      expect(res.body.data).toHaveProperty('activeLeads');
      expect(res.body.data).toHaveProperty('feedbackSatisfactionAvg');
      expect(res.body.data.feedbackSatisfactionAvg).toBe(4);
      expect(Array.isArray(res.body.data.recentActivity)).toBe(true);
    });

    it('returns real-time delta polling updates since ISO timestamp', async () => {
      const pastTime = new Date(Date.now() - 3600 * 1000).toISOString();
      const res = await request(app)
        .get(`/api/v1/hospital/marketing/dashboard/updates?since=${encodeURIComponent(pastTime)}`)
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('serverTime');
      expect(Array.isArray(res.body.data.sessions)).toBe(true);
      expect(Array.isArray(res.body.data.visits)).toBe(true);
      expect(Array.isArray(res.body.data.leads)).toBe(true);
      expect(Array.isArray(res.body.data.camps)).toBe(true);
    });

    it('returns 400 when delta polling is missing since parameter', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/dashboard/updates')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INVALID_QUERY');
    });
  });

  // =========================================================================
  // 2. REPORTS TESTS (11 reports)
  // =========================================================================
  describe('Marketing Reports', () => {
    it('1. generates partner-referrals report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/reports/partner-referrals')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toContain('Partner Referral');
      expect(res.body.data.rows.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.rows[0]).toHaveProperty('partner_name');
      expect(res.body.data.rows[0]).toHaveProperty('total_referrals');
    });

    it('2. generates commissions-summary report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/reports/commissions-summary')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toContain('Commission');
      expect(res.body.data.rows.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.rows[0]).toHaveProperty('amount');
    });

    it('3. generates duty-travel report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/reports/duty-travel')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toContain('Duty & Travel');
      expect(res.body.data.rows.length).toBeGreaterThanOrEqual(1);
    });

    it('4. generates visit-productivity report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/reports/visit-productivity')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toContain('Productivity');
      expect(res.body.data.rows.length).toBeGreaterThanOrEqual(1);
    });

    it('5. generates camp-screenings report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/reports/camp-screenings')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toContain('Camp Screening');
      expect(res.body.data.rows.length).toBeGreaterThanOrEqual(1);
    });

    it('6. generates camp-expenses report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/reports/camp-expenses')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toContain('Camp Expense');
      expect(res.body.data.rows.length).toBeGreaterThanOrEqual(1);
    });

    it('7. generates leads-funnel report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/reports/leads-funnel')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toContain('Funnel');
      expect(res.body.data.rows.length).toBeGreaterThanOrEqual(1);
    });

    it('8. generates corporate-utilization report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/reports/corporate-utilization')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toContain('Corporate');
    });

    it('9. generates campaign-telemetry report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/reports/campaign-telemetry')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toContain('Campaign');
    });

    it('10. generates feedback-ratings report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/reports/feedback-ratings')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toContain('Feedback');
      expect(res.body.data.rows.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.rows[0].avg_rating).toBe(4);
    });

    it('11. generates grievances-escalations report', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/reports/grievances-escalations')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toContain('Grievances');
      expect(res.body.data.rows.length).toBeGreaterThanOrEqual(1);
    });

    it('exports report in Excel format via /export endpoint and query parameter', async () => {
      // 1. Via /export
      const exportRes = await request(app)
        .get('/api/v1/hospital/marketing/reports/partner-referrals/export')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(exportRes.status).toBe(200);
      expect(exportRes.headers['content-type']).toContain('spreadsheetml');
      expect(exportRes.headers['content-disposition']).toContain('attachment');

      // 2. Via ?format=excel
      const paramRes = await request(app)
        .get('/api/v1/hospital/marketing/reports/partner-referrals?format=excel')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(paramRes.status).toBe(200);
      expect(paramRes.headers['content-type']).toContain('spreadsheetml');
      expect(paramRes.headers['content-disposition']).toContain('attachment');
    });

    it('returns 404 for unknown report category', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/reports/non-existent-report')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('REPORT_NOT_FOUND');
    });
  });

  // =========================================================================
  // 3. SETTINGS TESTS
  // =========================================================================
  describe('Marketing Settings', () => {
    it('retrieves default marketing settings when none saved yet', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/settings')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.inactive_partner_days).toBe(60);
      expect(res.body.data.auto_check_out_time).toBe('20:00');
      expect(res.body.data.show_bill_total).toBe(false);
    });

    it('updates marketing settings successfully', async () => {
      const res = await request(app)
        .put('/api/v1/hospital/marketing/settings')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          inactive_partner_days: 45,
          auto_check_out_time: '19:45',
          no_update_alert_minutes: 45,
          show_bill_total: true,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.inactive_partner_days).toBe(45);
      expect(res.body.data.auto_check_out_time).toBe('19:45');
      expect(res.body.data.no_update_alert_minutes).toBe(45);
      expect(res.body.data.show_bill_total).toBe(true);

      // Verify persisted in DB
      const getRes = await request(app)
        .get('/api/v1/hospital/marketing/settings')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(getRes.body.data.inactive_partner_days).toBe(45);
      expect(getRes.body.data.auto_check_out_time).toBe('19:45');
    });

    it('rejects invalid settings with validation error', async () => {
      const res = await request(app)
        .put('/api/v1/hospital/marketing/settings')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          auto_check_out_time: '25:99', // invalid time format
          inactive_partner_days: -5,    // invalid negative days
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  // =========================================================================
  // 4. BACKGROUND SCHEDULED CRON JOBS
  // =========================================================================
  describe('Background Scheduled Cron Jobs', () => {
    it('runMarketingAutoCheckout: automatically checks out overdue sessions', async () => {
      const autoCheckoutUser = await prisma.user.create({
        data: {
          hospitalId,
          email: `auto-checkout-${uniq()}@test.local`,
          mobile: randomMobile(),
          name: 'Auto Checkout User',
          role: 'marketing',
          subRole: 'pro',
          passwordHash: await hashPassword(PASSWORD),
          mustChangePassword: false,
          status: 'active',
          loginChannels: ['web'],
        },
      });

      // Create session from yesterday that is still on_duty
      const yesterday = new Date(Date.now() - 25 * 3600 * 1000);
      const staleSession = await prisma.fieldDutySession.create({
        data: {
          hospitalId,
          userId: autoCheckoutUser.id,
          status: 'on_duty',
          startedAt: yesterday,
          consent: { tracking_consent: true },
        },
      });

      const result = await runMarketingAutoCheckout();
      expect(result.checkedOutSessions).toBeGreaterThanOrEqual(1);

      // Verify session status updated to 'ended'
      const updated = await prisma.fieldDutySession.findUnique({
        where: { id: staleSession.id },
      });
      expect(updated?.status).toBe('ended');
      expect(updated?.endMode).toBe('auto');
      expect((updated?.summary as any).auto_checkout).toBe(true);
    });

    it('runMarketingNoUpdateAlerts: dispatches alerts for active sessions with no recent points', async () => {
      const noUpdateUser = await prisma.user.create({
        data: {
          hospitalId,
          email: `no-update-${uniq()}@test.local`,
          mobile: randomMobile(),
          name: 'No Update User',
          role: 'marketing',
          subRole: 'pro',
          passwordHash: await hashPassword(PASSWORD),
          mustChangePassword: false,
          status: 'active',
          loginChannels: ['web'],
        },
      });

      // Stale active session with no location points for 2 hours
      const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000);
      const unupdatedSession = await prisma.fieldDutySession.create({
        data: {
          hospitalId,
          userId: noUpdateUser.id,
          status: 'on_duty',
          startedAt: twoHoursAgo,
          consent: { tracking_consent: true },
        },
      });

      const result = await runMarketingNoUpdateAlerts();
      expect(result.alertsSent).toBeGreaterThanOrEqual(1);

      // Verify notification created for manager
      const notification = await prisma.notification.findFirst({
        where: {
          hospitalId,
          type: 'marketing_no_update_alert',
        },
        orderBy: { createdAt: 'desc' },
      });
      expect(notification).not.toBeNull();
      expect(notification?.title).toContain('No Location Update');

      // Cleanup
      await prisma.fieldDutySession.delete({ where: { id: unupdatedSession.id } });
    });

    it('runMarketingInactivePartners: flags partners with no referrals in 60 days', async () => {
      // Create partner with last referral 75 days ago
      const seventyFiveDaysAgo = new Date(Date.now() - 75 * 24 * 3600 * 1000);
      const dormantPartner = await prisma.party.create({
        data: {
          hospitalId,
          name: 'Dormant Partner 7',
          code: `REF-DOR-${uniq()}`,
          partyType: 'referral_partner',
          status: 'active',
          attributes: {
            referral_code: `REF-DOR-${uniq()}`,
            last_referral_at: seventyFiveDaysAgo.toISOString(),
          },
        },
      });

      const result = await runMarketingInactivePartners();
      expect(result.inactiveFlagged).toBeGreaterThanOrEqual(1);

      const updated = await prisma.party.findUnique({
        where: { id: dormantPartner.id },
      });
      expect((updated?.attributes as any).is_inactive).toBe(true);

      // Cleanup
      await prisma.party.delete({ where: { id: dormantPartner.id } });
    });

    it('runMarketingLocationRetentionPurge: purges expired location points', async () => {
      // Create point 100 days old
      const hundredDaysAgo = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000);
      const oldPoint = await prisma.locationPoint.create({
        data: {
          hospitalId,
          sessionId: testDutySession.id,
          userId: proUser.id,
          recordedAt: hundredDaysAgo,
          lat: 17.44,
          lng: 78.38,
        },
      });

      const result = await runMarketingLocationRetentionPurge();
      expect(result.purgedPoints).toBeGreaterThanOrEqual(1);

      const exists = await prisma.locationPoint.findUnique({
        where: { id: oldPoint.id },
      });
      expect(exists).toBeNull();
    });

    it('runMarketingFeedbackTriggers: generates feedback requests for eligible encounters', async () => {
      // Encounter completed 4 hours ago for consented patient
      const fourHoursAgo = new Date(Date.now() - 4 * 3600 * 1000);
      const eligibleEncounter = await prisma.encounter.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterNo: `ENC-P7-ELIG-${uniq()}`,
          encounterType: 'opd',
          status: 'completed',
          updatedAt: fourHoursAgo,
        },
      });

      const result = await runMarketingFeedbackTriggers();
      expect(result.feedbackRequestsCreated).toBeGreaterThanOrEqual(1);

      const createdFeedback = await prisma.feedback.findFirst({
        where: {
          hospitalId,
          encounterId: eligibleEncounter.id,
        },
      });
      expect(createdFeedback).not.toBeNull();
      expect(createdFeedback?.tokenHash).toBeDefined();

      // Cleanup
      await prisma.feedback.deleteMany({ where: { encounterId: eligibleEncounter.id } });
      await prisma.encounter.delete({ where: { id: eligibleEncounter.id } });
    });
  });
});
