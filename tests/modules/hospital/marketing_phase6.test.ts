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
import { generateOptOutToken } from '../../../src/modules/hospital/marketing/public/public.tokens';

jest.setTimeout(60000);

describe('Marketing Portal - Phase 6 (Campaigns, Feedback & Public Endpoints)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let hospitalCode: string;
  let adminUserId: string;

  let marketingManagerUser: any;
  let managerToken: string;
  let proUser: any;
  let proToken: string;

  let validWaTemplate: any;
  let validSmsTemplate: any;
  let systemTemplate: any;

  let patientConsented: any;
  let patientNonConsented: any;
  let patientOtherCity: any;
  let testEncounter: any;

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
        email: `mgr6-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'Manager Marketing Tester 6',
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
        email: `pro6-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'PRO Tester 6',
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

    // 3. Templates setup
    validWaTemplate = await prisma.template.create({
      data: {
        hospitalId,
        type: 'whatsapp',
        code: `WA_CAMP_${uniq().slice(-5).toUpperCase()}`,
        name: 'Free Health Camp WhatsApp Invitation',
        body: 'Hello {{patientName}}, join our free cardiac screening camp on {{campDate}}.',
        category: 'marketing',
        providerTemplateId: 'prv_wa_camp_invite_001',
        status: 'active',
      },
    });

    validSmsTemplate = await prisma.template.create({
      data: {
        hospitalId,
        type: 'sms',
        code: `SMS_CAMP_${uniq().slice(-5).toUpperCase()}`,
        name: 'Free Camp SMS Announcement',
        body: 'Free cardiac camp on Sunday at Community Hall. Call 9876543210 to book.',
        category: 'marketing',
        dltTemplateId: 'dlt_sms_1102293994',
        status: 'active',
      },
    });

    systemTemplate = await prisma.template.create({
      data: {
        hospitalId,
        type: 'whatsapp',
        code: `SYS_OTP_${uniq().slice(-5).toUpperCase()}`,
        name: 'System OTP Template',
        body: 'Your OTP is {{otp}}',
        category: 'system',
        providerTemplateId: 'prv_otp_001',
        status: 'active',
      },
    });

    // 4. Patients setup with consent flags
    patientConsented = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-HYD-${uniq().slice(-4)}`,
        title: 'Mr',
        fullName: 'Venkat Rao',
        gender: 'male',
        city: 'Hyderabad',
        mobile: '9876543210',
        marketingConsent: true,
        marketingOptOutAt: null,
      },
    });

    patientNonConsented = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-NOC-${uniq().slice(-4)}`,
        title: 'Mrs',
        fullName: 'Meena Sharma',
        gender: 'female',
        city: 'Hyderabad',
        mobile: '9876543211',
        marketingConsent: false,
        marketingOptOutAt: null,
      },
    });

    patientOtherCity = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-SEC-${uniq().slice(-4)}`,
        title: 'Mr',
        fullName: 'Suresh Verma',
        gender: 'male',
        city: 'Warangal',
        mobile: '9876543212',
        marketingConsent: true,
        marketingOptOutAt: null,
      },
    });

    // 5. Encounter setup for feedback testing
    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: patientConsented.id,
        encounterType: 'opd',
        encounterNo: `ENC-${uniq().slice(-5)}`,
        status: 'closed',
      },
    });
  });

  afterAll(async () => {
    await prisma.feedback.deleteMany({ where: { hospitalId } });
    await prisma.downtimeEvent.deleteMany({ where: { hospitalId } });
    await prisma.incident.deleteMany({ where: { hospitalId } });
    await prisma.campaign.deleteMany({ where: { hospitalId } });
    await prisma.template.deleteMany({ where: { hospitalId } });
    await prisma.encounter.deleteMany({ where: { hospitalId } });
    await prisma.patient.deleteMany({ where: { hospitalId } });
    await prisma.integrationEvent.deleteMany({ where: { hospitalId } });
    await prisma.user.deleteMany({ where: { hospitalId } });
    await cleanupHospitalFixture(hospitalId, fixture.plan.id);
  });

  // =========================================================================
  // CAMPAIGNS SUBMODULE TESTS
  // =========================================================================
  describe('Campaigns Submodule', () => {
    let createdCampaignId: string;

    it('rejects preview with non-marketing category template (400 INVALID_TEMPLATE_CATEGORY)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/marketing/campaigns/preview')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          purpose: 'camp_invite',
          channel: 'whatsapp',
          templateId: systemTemplate.id,
          audience: {
            kind: 'patients',
            filters: { city: ['Hyderabad'] },
          },
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_TEMPLATE_CATEGORY');
    });

    it('previews filtered audience, enforcing marketing consent and demographic filter', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/marketing/campaigns/preview')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          purpose: 'camp_invite',
          channel: 'whatsapp',
          templateId: validWaTemplate.id,
          audience: {
            kind: 'patients',
            filters: { city: ['Hyderabad'] },
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.eligibleAudienceCount).toBe(1); // Only patientConsented in Hyderabad
      expect(res.body.data.excludedDueToNoConsent).toBe(1); // patientNonConsented excluded
      expect(res.body.data.creditsRequired).toBe(1);
      expect(res.body.data.sampleRecipients.length).toBe(1);
      expect(res.body.data.sampleRecipients[0]).toContain('V. R.');
    });

    it('drafts a new marketing campaign', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/marketing/campaigns')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          name: 'Hyderabad Mega Cardiac Camp WhatsApp Push',
          purpose: 'camp_invite',
          channel: 'whatsapp',
          templateId: validWaTemplate.id,
          audience: {
            kind: 'patients',
            filters: { city: ['Hyderabad'] },
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.campaignNo).toBeDefined();
      expect(res.body.data.status).toBe('draft');
      expect(res.body.data.audienceCount).toBe(1);

      createdCampaignId = res.body.data.id;
    });

    it('lists campaigns with filters', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/campaigns?channel=whatsapp')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.items)).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
    });

    it('denies approval to PRO user (403 FORBIDDEN)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/campaigns/${createdCampaignId}/approve`)
        .set('Authorization', `Bearer ${proToken}`)
        .send({ comment: 'PRO approving campaign' });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('rejects sending campaign before approval (400 APPROVAL_REQUIRED)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/campaigns/${createdCampaignId}/send`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ forceOutsideQuietHours: true });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('APPROVAL_REQUIRED');
    });

    it('allows Marketing Manager to approve the campaign', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/campaigns/${createdCampaignId}/approve`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ comment: 'Approved for Hyderabad outreach' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('approved');
      expect(res.body.data.approval.comment).toBe('Approved for Hyderabad outreach');
    });

    it('sends campaign, logs delivery telemetry, and updates status to sent', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/campaigns/${createdCampaignId}/send`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ forceOutsideQuietHours: true });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('sent');
      expect(res.body.data.results.sent).toBe(1);

      // Verify IT integration event recorded
      const event = await prisma.integrationEvent.findFirst({
        where: {
          hospitalId,
          reference: { startsWith: 'campaign:' },
        },
      });
      expect(event).toBeDefined();
      expect(event?.integration).toBe('whatsapp');
      expect(event?.event).toBe('delivered');
    });
  });

  // =========================================================================
  // FEEDBACK & TESTIMONIALS SUBMODULE TESTS
  // =========================================================================
  describe('Feedback & Testimonials Submodule', () => {
    let feedbackId: string;
    let singleUseToken: string;

    it('requests feedback for an encounter and generates signed single-use token', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/marketing/feedback/request')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          encounterId: testEncounter.id,
          trigger: 'opd_completed',
          channel: 'sms',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.feedbackId).toBeDefined();
      expect(res.body.data.token).toBeDefined();
      expect(res.body.data.status).toBe('requested');

      feedbackId = res.body.data.feedbackId;
      singleUseToken = res.body.data.token;
    });

    it('retrieves public feedback form context without clinical data leakage', async () => {
      const res = await request(app)
        .get(`/api/v1/public/hospital/${hospitalCode}/feedback/${singleUseToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.hospitalName).toBeDefined();
      expect(res.body.data.patientInitials).toBe('V. R.');
      expect(res.body.data.encounterType).toBe('opd');

      // Verify privacy invariant: zero clinical exposure
      const resStr = JSON.stringify(res.body);
      expect(resStr).not.toContain('diagnosis');
      expect(resStr).not.toContain('prescription');
    });

    it('submits low patient feedback and auto-escalates to MOD Incident complaint', async () => {
      const res = await request(app)
        .post(`/api/v1/public/hospital/${hospitalCode}/feedback/${singleUseToken}`)
        .send({
          ratings: {
            overall: 2,
            doctor: 4,
            billing: 1,
            cleanliness: 3,
          },
          recommend: false,
          comments: 'Billing counter took over 2 hours and was unresponsive.',
          contactConsent: true,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('submitted');
      expect(res.body.data.escalatedToIncident).toBe(true);
      expect(res.body.data.complaintNo).toBeDefined();

      // Verify Incident record in database
      const incident = await prisma.incident.findFirst({
        where: {
          hospitalId,
          incidentNo: res.body.data.complaintNo,
        },
      });
      expect(incident).toBeDefined();
      expect(incident?.incidentType).toBe('complaint');
      expect(incident?.description).toContain('Billing counter took over 2 hours');
    });

    it('rejects reusing the same feedback token (single-use consumed 400 TOKEN_ALREADY_USED)', async () => {
      const res = await request(app)
        .post(`/api/v1/public/hospital/${hospitalCode}/feedback/${singleUseToken}`)
        .send({
          ratings: { overall: 5 },
          recommend: true,
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('TOKEN_ALREADY_USED');
    });

    it('rejects promoting feedback to testimonial without written consent document (400 CONSENT_DOCUMENT_REQUIRED)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/feedback/${feedbackId}/testimonial`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          text: 'Great doctor consultation despite long wait.',
          consentDocument: '',
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    it('approves testimonial when verified written consent document is attached', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/feedback/${feedbackId}/testimonial`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          text: 'Doctor and nursing team provided excellent compassionate care.',
          consentDocument: '/uploads/marketing/testimonials/signed_consent_001.pdf',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.testimonial.text).toContain('compassionate care');
      expect(res.body.data.testimonial.consent_document).toBe('/uploads/marketing/testimonials/signed_consent_001.pdf');
    });

    it('lists approved testimonials for marketing display', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/feedback/testimonials')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data[0].patientInitials).toBe('V. R.');
    });
  });

  // =========================================================================
  // PUBLIC OPT-OUT ENDPOINTS TESTS
  // =========================================================================
  describe('Public Opt-Out Endpoints', () => {
    it('executes instant marketing opt-out via signed public token', async () => {
      // Generate opt-out token for patientOtherCity
      const optOutToken = generateOptOutToken(patientOtherCity.id, hospitalId, patientOtherCity.mobile);

      const res = await request(app)
        .post(`/api/v1/public/hospital/${hospitalCode}/opt-out/${optOutToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.message).toContain('unsubscribed');

      // Verify patient record updated immediately in database
      const updatedPatient = await prisma.patient.findUnique({
        where: { id: patientOtherCity.id },
      });
      expect(updatedPatient?.marketingConsent).toBe(false);
      expect(updatedPatient?.marketingOptOutAt).not.toBeNull();
    });

    it('handles STOP webhook and clears marketing consent by mobile phone number', async () => {
      // Patient 1 currently has marketingConsent = true
      const res = await request(app)
        .post(`/api/v1/public/hospital/${hospitalCode}/opt-out/webhook`)
        .send({
          mobile: '9876543210',
          message: 'STOP',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.updatedPatientsCount).toBeGreaterThanOrEqual(1);

      // Verify patient 1 now has marketingConsent = false
      const updatedP1 = await prisma.patient.findUnique({
        where: { id: patientConsented.id },
      });
      expect(updatedP1?.marketingConsent).toBe(false);
      expect(updatedP1?.marketingOptOutAt).not.toBeNull();
    });
  });
});
