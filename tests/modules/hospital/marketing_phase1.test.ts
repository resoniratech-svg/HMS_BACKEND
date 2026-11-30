import request from 'supertest';
import express, { Request, Response } from 'express';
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
import { requireModule } from '../../../src/modules/hospital/common/requireModule';
import {
  marketingAuthorize,
  requireLiveTrackingEntitlement,
} from '../../../src/modules/hospital/marketing/common/marketingAuthorize';
import {
  serializeReferralOutcome,
  serializePartner,
  auditTrackingView,
} from '../../../src/modules/hospital/marketing/common/marketingSerializers';
import {
  getMarketingConsentStatus,
  setMarketingConsent,
  optOutPatient,
  filterConsentedPatients,
} from '../../../src/modules/hospital/core/consent.core';
import { createPatientCore } from '../../../src/modules/hospital/core/patients.core';
import { getReceptionistDashboard } from '../../../src/modules/hospital/reception/dashboard/dashboard.service';
import { DashboardService } from '../../../src/modules/hospital/accounts/dashboard/dashboard.service';

describe('Marketing Portal - Phase 1 Foundation & Core Infrastructure', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;
  let adminToken: string;

  let marketingManagerUser: any;
  let proUser: any;
  let referralCoordUser: any;
  let campCoordUser: any;
  let doctorUser: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: [
        'dashboard',
        'registration',
        'opd',
        'ipd',
        'billing',
        'accounts',
        'reception',
        'marketing',
        'live_tracking',
      ],
    });
    hospitalId = fixture.hospital.id;
    adminUserId = fixture.adminUser.id;

    const adminLogin = await loginHospital(fixture.adminUser.email);
    adminToken = adminLogin.token;

    const passwordHash = await hashPassword(PASSWORD);

    // Create Marketing Manager
    marketingManagerUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `mkt-mgr-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'Marketing Manager Test',
        role: 'marketing',
        subRole: 'marketing_manager',
        passwordHash,
        mustChangePassword: false,
        status: 'active',
        loginChannels: ['web'],
      },
    });

    // Create PRO (Field Executive)
    proUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `pro-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'PRO Executive Test',
        role: 'marketing',
        subRole: 'pro',
        passwordHash,
        mustChangePassword: false,
        status: 'active',
        loginChannels: ['web', 'doctor_app'],
      },
    });

    // Create Referral Coordinator
    referralCoordUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `refcoord-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'Referral Coordinator Test',
        role: 'marketing',
        subRole: 'referral_coordinator',
        passwordHash,
        mustChangePassword: false,
        status: 'active',
        loginChannels: ['web'],
      },
    });

    // Create Camp Coordinator
    campCoordUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `campcoord-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'Camp Coordinator Test',
        role: 'marketing',
        subRole: 'camp_coordinator',
        passwordHash,
        mustChangePassword: false,
        status: 'active',
        loginChannels: ['web'],
      },
    });

    // Create Doctor (non-marketing user)
    doctorUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `doc-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'Dr. Test NonMarketing',
        role: 'doctor',
        subRole: 'senior_consultant',
        passwordHash,
        mustChangePassword: false,
        status: 'active',
        loginChannels: ['web', 'doctor_app'],
      },
    });
  });

  afterAll(async () => {
    if (fixture) {
      // Clean up marketing tables first to avoid FK constraint violations
      await prisma.feedback.deleteMany({ where: { hospitalId } });
      await prisma.campaign.deleteMany({ where: { hospitalId } });
      await prisma.lead.deleteMany({ where: { hospitalId } });
      await prisma.healthCamp.deleteMany({ where: { hospitalId } });
      await prisma.fieldVisit.deleteMany({ where: { hospitalId } });
      await prisma.locationPoint.deleteMany({ where: { hospitalId } });
      await prisma.fieldDutySession.deleteMany({ where: { hospitalId } });

      await cleanupHospitalFixture(hospitalId, fixture.plan.id);
    }
  });

  // =========================================================================
  // 1. DATABASE SCHEMA & 7 NEW TABLES CRUD
  // =========================================================================
  describe('1. Database Schema & 7 New Tables CRUD', () => {
    it('1.1 should create and query field_duty_sessions with one open session constraint', async () => {
      const session = await prisma.fieldDutySession.create({
        data: {
          hospitalId,
          userId: proUser.id,
          consent: { tracking: true, at: new Date().toISOString() },
          status: 'on_duty',
          startedAt: new Date(),
        },
      });

      expect(session.id).toBeDefined();
      expect(session.status).toBe('on_duty');

      // Verify partial unique index: cannot start another open duty session for same user
      await expect(
        prisma.fieldDutySession.create({
          data: {
            hospitalId,
            userId: proUser.id,
            consent: { tracking: true },
            status: 'on_duty',
            startedAt: new Date(),
          },
        })
      ).rejects.toThrow();

      // End session
      const updated = await prisma.fieldDutySession.update({
        where: { id: session.id },
        data: {
          status: 'ended',
          endMode: 'manual',
          endedAt: new Date(),
          summary: { total_distance_m: 14200, stops_count: 3 },
        },
      });
      expect(updated.status).toBe('ended');
      expect((updated.summary as any).total_distance_m).toBe(14200);
    });

    it('1.2 should create and query location_points', async () => {
      const session = await prisma.fieldDutySession.create({
        data: {
          hospitalId,
          userId: proUser.id,
          consent: { tracking: true },
          status: 'ended',
          endMode: 'manual',
          startedAt: new Date(),
          endedAt: new Date(),
        },
      });

      const pt = await prisma.locationPoint.create({
        data: {
          hospitalId,
          sessionId: session.id,
          userId: proUser.id,
          recordedAt: new Date(),
          lat: 19.076,
          lng: 72.8777,
          accuracyM: 12.5,
          batteryPct: 88,
          isOutlier: false,
        },
      });

      expect(pt.id).toBeDefined();
      expect(Number(pt.lat)).toBeCloseTo(19.076);
      expect(Number(pt.lng)).toBeCloseTo(72.8777);
    });

    it('1.3 should create and query field_visits with client_ref uniqueness', async () => {
      const partner = await prisma.party.create({
        data: {
          hospitalId,
          partyType: 'referral_partner',
          name: 'Dr. R. Sharma Clinic',
          code: `PRT-${uniq().slice(0, 6)}`,
          status: 'active',
          attributes: {
            partner_type: 'clinic',
            referral_code: `REF-${uniq().slice(0, 6)}`,
          },
        },
      });

      const clientRef = `OFFLINE-VISIT-${uniq()}`;

      const visit = await prisma.fieldVisit.create({
        data: {
          hospitalId,
          visitNo: `VIS-${uniq().slice(0, 6)}`,
          userId: proUser.id,
          partnerId: partner.id,
          purpose: 'relationship',
          status: 'done',
          clientRef,
          plannedDate: new Date('2026-11-26'),
          arrivedAt: new Date(),
          leftAt: new Date(),
          notes: 'Met doctor, discussed new oncology wing',
        },
      });

      expect(visit.id).toBeDefined();
      expect(visit.clientRef).toBe(clientRef);

      // Verify client_ref partial unique index: duplicate client_ref for same user fails
      await expect(
        prisma.fieldVisit.create({
          data: {
            hospitalId,
            visitNo: `VIS-${uniq().slice(0, 6)}`,
            userId: proUser.id,
            partnerId: partner.id,
            purpose: 'relationship',
            status: 'done',
            clientRef,
            plannedDate: new Date('2026-11-26'),
          },
        })
      ).rejects.toThrow();
    });

    it('1.4 should create and query health_camps', async () => {
      const camp = await prisma.healthCamp.create({
        data: {
          hospitalId,
          campNo: `CMP-${uniq().slice(0, 6)}`,
          campCode: `C${uniq().slice(0, 5).toUpperCase()}`,
          name: 'Free Cardiac & Diabetes Camp',
          campType: 'diabetes_bp',
          status: 'planned',
          campDate: new Date('2026-12-01'),
          venue: { name: 'Panchayat Hall', village: 'Kalyan' },
          targetParticipants: 100,
          budget: 35000,
        },
      });

      expect(camp.id).toBeDefined();
      expect(camp.status).toBe('planned');
      expect(Number(camp.budget)).toBe(35000);
    });

    it('1.5 should create and query leads', async () => {
      const lead = await prisma.lead.create({
        data: {
          hospitalId,
          leadNo: `LED-${uniq().slice(0, 6)}`,
          name: 'Suresh Patil',
          mobile: randomMobile(),
          source: 'walk_in',
          status: 'contacted',
          interest: 'Cardiology',
          assignedTo: proUser.id,
          consentMessages: true,
        },
      });

      expect(lead.id).toBeDefined();
      expect(lead.source).toBe('walk_in');
      expect(lead.consentMessages).toBe(true);
    });

    it('1.6 should create and query campaigns', async () => {
      const tmpl = await prisma.template.create({
        data: {
          hospitalId,
          code: `TMPL-C-${uniq().slice(0, 6)}`,
          name: 'Health Awareness SMS',
          type: 'sms',
          category: 'marketing',
          providerTemplateId: 'sms_tmpl_01',
          body: 'Stay healthy with our annual checkup.',
          status: 'active',
        },
      });

      const campaign = await prisma.campaign.create({
        data: {
          hospitalId,
          campaignNo: `CAM-${uniq().slice(0, 6)}`,
          name: 'World Heart Day Awareness',
          purpose: 'awareness',
          channel: 'sms',
          templateId: tmpl.id,
          status: 'draft',
          audience: {
            city: 'Mumbai',
            min_age: 40,
          },
        },
      });

      expect(campaign.id).toBeDefined();
      expect(campaign.channel).toBe('sms');
      expect(campaign.status).toBe('draft');
    });

    it('1.7 should create and query feedback', async () => {
      const patient = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-${uniq().slice(0, 8)}`,
          title: 'Ms',
          fullName: 'Anjali Verma',
          mobile: randomMobile(),
          gender: 'female',
          marketingConsent: true,
        },
      });

      const enc = await prisma.encounter.create({
        data: {
          hospitalId,
          encounterNo: `ENC-${uniq().slice(0, 8)}`,
          encounterType: 'opd',
          patientId: patient.id,
          status: 'completed',
        },
      });

      const fb = await prisma.feedback.create({
        data: {
          hospitalId,
          patientId: patient.id,
          encounterId: enc.id,
          trigger: 'opd_completed',
          channel: 'sms',
          ratings: { overall: 5, nps: 10 },
          recommend: true,
          comments: 'Excellent care and smooth registration process!',
          status: 'submitted',
        },
      });

      expect(fb.id).toBeDefined();
      expect((fb.ratings as any).overall).toBe(5);
    });
  });

  // =========================================================================
  // 2. ALTERATIONS TO EXISTING TABLES
  // =========================================================================
  describe('2. Alterations to Existing Tables', () => {
    it('2.1 parties: referral_code unique index, payment_enc/last4, and prospect status', async () => {
      const refCode = `REF-P1-${uniq().slice(0, 6)}`;

      const partner1 = await prisma.party.create({
        data: {
          hospitalId,
          partyType: 'referral_partner',
          name: 'Dr. S. K. Gupta',
          code: `PRT-${uniq().slice(0, 6)}`,
          status: 'active',
          paymentEnc: 'aes256:iv:ciphertext:tag',
          paymentLast4: '4321',
          attributes: {
            partner_type: 'rmp',
            referral_code: refCode,
            qualification: 'MBBS',
            mandal: 'Thane',
          },
        },
      });

      expect(partner1.paymentLast4).toBe('4321');

      // Duplicate referral_code in same hospital must fail unique index
      await expect(
        prisma.party.create({
          data: {
            hospitalId,
            partyType: 'referral_partner',
            name: 'Dr. Another',
            code: `PRT-${uniq().slice(0, 6)}`,
            status: 'active',
            attributes: {
              partner_type: 'clinic',
              referral_code: refCode,
            },
          },
        })
      ).rejects.toThrow();

      // Corporate prospect status and pipeline attributes
      const corporate = await prisma.party.create({
        data: {
          hospitalId,
          partyType: 'corporate',
          name: 'Acme Technologies Ltd',
          code: `CORP-${uniq().slice(0, 6)}`,
          status: 'prospect',
          attributes: {
            pipeline: {
              stage: 'proposal_sent',
              employees_count: 350,
              contact_person: 'HR Director Jane Doe',
            },
          },
        },
      });

      expect(corporate.status).toBe('prospect');
      expect((corporate.attributes as any)?.pipeline?.stage).toBe('proposal_sent');
    });

    it('2.2 patients: marketing_consent boolean and marketing_opt_out_at', async () => {
      const patient = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-${uniq().slice(0, 8)}`,
          title: 'Ms',
          fullName: 'Kavita Menon',
          mobile: randomMobile(),
          gender: 'female',
          marketingConsent: true,
          marketingOptOutAt: null,
          consents: [{ kind: 'marketing', consented: true }],
        },
      });

      expect(patient.marketingConsent).toBe(true);

      const optedOut = await prisma.patient.update({
        where: { id: patient.id },
        data: {
          marketingConsent: false,
          marketingOptOutAt: new Date(),
          consents: [{ kind: 'marketing', consented: false }],
        },
      });

      expect(optedOut.marketingConsent).toBe(false);
      expect(optedOut.marketingOptOutAt).toBeInstanceOf(Date);
    });

    it('2.3 tasks: accept marketing task types (referral_correction, appointment_request, commission_query, corporate_setup)', async () => {
      const taskTypes = [
        'referral_correction',
        'appointment_request',
        'commission_query',
        'corporate_setup',
      ];

      for (const tType of taskTypes) {
        const task = await prisma.task.create({
          data: {
            hospitalId,
            taskNo: `TSK-${uniq().slice(0, 8)}`,
            taskType: tType,
            title: `Test Task ${tType}`,
            priority: 'normal',
            status: 'pending',
          },
        });
        expect(task.id).toBeDefined();
        expect(task.taskType).toBe(tType);
      }
    });

    it('2.4 templates: accept marketing category and providerTemplateId', async () => {
      const tmpl = await prisma.template.create({
        data: {
          hospitalId,
          code: `TMPL-MKT-${uniq().slice(0, 6)}`,
          name: 'WhatsApp Health Camp Invite',
          type: 'whatsapp',
          category: 'marketing',
          providerTemplateId: 'wa_camp_invite_v2',
          body: 'Hello {{patient_name}}, join our free cardiac screening camp on {{date}}.',
          variables: ['patient_name', 'date'],
          status: 'active',
        },
      });

      expect(tmpl.id).toBeDefined();
      expect(tmpl.category).toBe('marketing');
      expect(tmpl.providerTemplateId).toBe('wa_camp_invite_v2');
    });

    it('2.5 hospital_settings: accepts marketing section', async () => {
      const setting = await prisma.hospitalSetting.upsert({
        where: {
          hospitalId_section: {
            hospitalId,
            section: 'marketing',
          },
        },
        create: {
          hospitalId,
          section: 'marketing',
          value: {
            partner_types: ['rmp', 'clinic', 'pharmacy', 'asha', 'other'],
            inactive_partner_days: 60,
            auto_checkout_time: '20:00',
            location_min_accuracy_m: 100,
            max_speed_kmh: 120,
            show_bill_total: false,
            show_procedure_name: false,
          },
        },
        update: {
          value: {
            partner_types: ['rmp', 'clinic', 'pharmacy', 'asha', 'other'],
            inactive_partner_days: 60,
            auto_checkout_time: '20:00',
            location_min_accuracy_m: 100,
            max_speed_kmh: 120,
            show_bill_total: false,
            show_procedure_name: false,
          },
        },
      });

      expect(setting.section).toBe('marketing');
      expect((setting.value as any).inactive_partner_days).toBe(60);
    });
  });

  // =========================================================================
  // 3. NUMBERING SEQUENCES
  // =========================================================================
  describe('3. Numbering Sequences', () => {
    it('3.1 should generate numbers for marketing sequences (partner, field_visit, camp, camp_slip, lead, campaign)', async () => {
      const partnerSeq = await getNextSequenceNumber(hospitalId, 'partner');
      expect(partnerSeq).toMatch(/^REF-/);

      const visitSeq = await getNextSequenceNumber(hospitalId, 'field_visit');
      expect(visitSeq).toMatch(/^VISIT-/);

      const campSeq = await getNextSequenceNumber(hospitalId, 'camp');
      expect(campSeq).toMatch(/^CMP-/);

      const campSlipSeq = await getNextSequenceNumber(hospitalId, 'camp_slip');
      expect(campSlipSeq).toMatch(/^SLIP-/);

      const leadSeq = await getNextSequenceNumber(hospitalId, 'lead');
      expect(leadSeq).toMatch(/^LEAD-/);

      const campaignSeq = await getNextSequenceNumber(hospitalId, 'campaign');
      expect(campaignSeq).toMatch(/^CMPN-/);
    });
  });

  // =========================================================================
  // 4. ACCESS CONTROL & ENTITLEMENT MIDDLEWARE
  // =========================================================================
  describe('4. Access Control & Entitlement Middleware', () => {
    let mockApp: express.Application;

    beforeAll(() => {
      mockApp = express();
      mockApp.use(express.json());

      // Helper mock to attach user context
      mockApp.use((req, res, next) => {
        const userIdHeader = req.headers['x-user-id'] as string;
        const hospIdHeader = req.headers['x-hospital-id'] as string;
        if (userIdHeader) {
          req.hospitalUser = { sub: userIdHeader } as any;
          req.user = { sub: userIdHeader, hospitalId: hospIdHeader || hospitalId } as any;
        }
        req.hospitalId = hospIdHeader || hospitalId;
        next();
      });

      // Test route protected by requireModule('marketing')
      mockApp.get(
        '/test/marketing-module',
        requireModule('marketing'),
        (_req: Request, res: Response) => {
          res.json({ success: true, message: 'marketing enabled' });
        }
      );

      // Test route protected by requireLiveTrackingEntitlement
      mockApp.get(
        '/test/live-tracking-entitlement',
        requireLiveTrackingEntitlement,
        (_req: Request, res: Response) => {
          res.json({ success: true, message: 'live tracking entitled' });
        }
      );

      // Test route for marketing sub-roles
      mockApp.get(
        '/test/manager-only',
        marketingAuthorize('marketing_manager'),
        (_req: Request, res: Response) => {
          res.json({ success: true, message: 'manager access granted' });
        }
      );

      mockApp.get(
        '/test/pro-only',
        marketingAuthorize('pro'),
        (_req: Request, res: Response) => {
          res.json({ success: true, message: 'pro access granted' });
        }
      );

      mockApp.get(
        '/test/referral-coord-only',
        marketingAuthorize('referral_coordinator'),
        (_req: Request, res: Response) => {
          res.json({ success: true, message: 'referral coord access granted' });
        }
      );
    });

    it('4.1 requireModule: allows access when module enabled, blocks when disabled', async () => {
      // Allowed for our test hospital which has 'marketing' enabled
      const resAllowed = await request(mockApp)
        .get('/test/marketing-module')
        .set('x-user-id', marketingManagerUser.id)
        .set('x-hospital-id', hospitalId);
      expect(resAllowed.status).toBe(200);
      expect(resAllowed.body.success).toBe(true);

      // Create hospital without marketing module
      const noMktFixture = await createHospitalFixture({
        enabledModules: ['billing', 'opd'],
      });
      const resBlocked = await request(mockApp)
        .get('/test/marketing-module')
        .set('x-user-id', noMktFixture.adminUser.id)
        .set('x-hospital-id', noMktFixture.hospital.id);
      expect(resBlocked.status).toBe(403);
      expect(resBlocked.body.code).toBe('FORBIDDEN');

      await cleanupHospitalFixture(noMktFixture.hospital.id, noMktFixture.plan.id);
    });

    it('4.2 requireLiveTrackingEntitlement: returns 403 FEATURE_NOT_IN_PACKAGE if feature missing', async () => {
      // By default createHospitalFixture doesn't include live_tracking in accessFeatures
      const res = await request(mockApp)
        .get('/test/live-tracking-entitlement')
        .set('x-user-id', marketingManagerUser.id)
        .set('x-hospital-id', hospitalId);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FEATURE_NOT_IN_PACKAGE');

      // Now grant live_tracking accessFeature in hospital limits
      await prisma.hospital.update({
        where: { id: hospitalId },
        data: {
          limits: {
            access_features: ['live_tracking', 'web_portal'],
          },
        },
      });

      const resWithFeature = await request(mockApp)
        .get('/test/live-tracking-entitlement')
        .set('x-user-id', marketingManagerUser.id)
        .set('x-hospital-id', hospitalId);

      expect(resWithFeature.status).toBe(200);
      expect(resWithFeature.body.success).toBe(true);
    });

    it('4.3 marketingAuthorize: sub-role checks and non-marketing rejection', async () => {
      // Marketing Manager can access manager-only route
      const resMgr = await request(mockApp)
        .get('/test/manager-only')
        .set('x-user-id', marketingManagerUser.id)
        .set('x-hospital-id', hospitalId);
      expect(resMgr.status).toBe(200);

      // Hospital Admin also has access
      const resAdmin = await request(mockApp)
        .get('/test/manager-only')
        .set('x-user-id', adminUserId)
        .set('x-hospital-id', hospitalId);
      expect(resAdmin.status).toBe(200);

      // PRO cannot access manager-only route
      const resProOnMgr = await request(mockApp)
        .get('/test/manager-only')
        .set('x-user-id', proUser.id)
        .set('x-hospital-id', hospitalId);
      expect(resProOnMgr.status).toBe(403);
      expect(resProOnMgr.body.code).toBe('FORBIDDEN');

      // PRO can access pro-only route
      const resPro = await request(mockApp)
        .get('/test/pro-only')
        .set('x-user-id', proUser.id)
        .set('x-hospital-id', hospitalId);
      expect(resPro.status).toBe(200);

      // Referral coordinator can access referral-coord route
      const resRefCoord = await request(mockApp)
        .get('/test/referral-coord-only')
        .set('x-user-id', referralCoordUser.id)
        .set('x-hospital-id', hospitalId);
      expect(resRefCoord.status).toBe(200);

      // Doctor (non-marketing) is forbidden with 403
      const resDoc = await request(mockApp)
        .get('/test/manager-only')
        .set('x-user-id', doctorUser.id)
        .set('x-hospital-id', hospitalId);
      expect(resDoc.status).toBe(403);
      expect(resDoc.body.code).toBe('FORBIDDEN');
    });
  });

  // =========================================================================
  // 5. SERIALIZERS & CLINICAL PRIVACY SHIELDING
  // =========================================================================
  describe('5. Serializers & Clinical Privacy Shielding', () => {
    it('5.1 serializeReferralOutcome: shields clinical notes, diagnoses, bill lines, initials only', () => {
      const rawOutcome = {
        id: 'enc-12345',
        encounterNo: 'ENC-0099',
        encounterType: 'opd',
        status: 'completed',
        patient: {
          id: 'pat-999',
          fullName: 'Rajesh Kumar',
          patientNo: 'PAT-2026-00008452',
        },
        referral: {
          type: 'partner',
          code: 'REF-001',
          name: 'Dr. Sharma',
        },
        arrivedAt: new Date('2026-11-20'),
        surgeries: [
          { id: 'surg-1', status: 'completed', procedureName: 'Coronary Artery Bypass Graft' },
        ],
        bills: [{ id: 'b-1', status: 'posted', net: 285000 }],
        dischargedAt: new Date('2026-11-25'),
        // Clinical sensitive fields that MUST be stripped:
        diagnosis: 'Severe Triple Vessel CAD with Left Ventricular Dysfunction',
        clinicalNotes: 'Patient presented with acute angina; underwent emergency CABG.',
        labResults: [{ test: 'Troponin-I', value: 4.8 }],
        prescriptions: ['Aspirin 75mg', 'Atorvastatin 40mg'],
        billLines: [
          { item: 'ICU Day Charge', amount: 45000 },
          { item: 'OT Consumables', amount: 80000 },
        ],
      };

      // Default settings: showProcedureName = false, showBillTotal = false
      const shieldedDefault = serializeReferralOutcome(rawOutcome, {
        showProcedureName: false,
        showBillTotal: false,
      });

      expect(shieldedDefault.patientInitials).toBe('R. K.');
      expect(shieldedDefault.patientNoMasked).toBe('PAT-****52');
      expect(shieldedDefault.surgeryDone).toBe(true);
      expect(shieldedDefault.dischargeDate).toBeDefined();

      // Clinical fields must NOT exist
      expect((shieldedDefault as any).diagnosis).toBeUndefined();
      expect((shieldedDefault as any).clinicalNotes).toBeUndefined();
      expect((shieldedDefault as any).labResults).toBeUndefined();
      expect((shieldedDefault as any).prescriptions).toBeUndefined();
      expect((shieldedDefault as any).billLines).toBeUndefined();
      expect(shieldedDefault.procedureName).toBeUndefined();
      expect(shieldedDefault.billTotal).toBeUndefined();

      // Enabled procedure name & bill total
      const shieldedEnabled = serializeReferralOutcome(rawOutcome, {
        showProcedureName: true,
        showBillTotal: true,
      });
      expect(shieldedEnabled.procedureName).toBe('Coronary Artery Bypass Graft');
      expect(shieldedEnabled.billTotal).toBe(285000);
      expect((shieldedEnabled as any).diagnosis).toBeUndefined();
    });

    it('5.2 serializePartner: masks payment credentials', () => {
      const partner = {
        id: 'p-1',
        code: 'PRT-001',
        name: 'Dr. Alok Verma',
        paymentEnc: 'aes256:iv:secretencryptedblob',
        paymentLast4: '7890',
        status: 'active',
        attributes: {
          partner_type: 'clinic',
        },
      };

      const serialized = serializePartner(partner);
      expect(serialized.paymentLast4).toBe('7890');
      expect((serialized as any).paymentEnc).toBeUndefined();
    });

    it('5.3 auditTrackingView: records live map view in audit_logs', async () => {
      await auditTrackingView({
        hospitalId,
        userId: marketingManagerUser.id,
        targetExecutiveUserId: proUser.id,
        viewType: 'live_map',
      });

      const auditRecord = await prisma.auditLog.findFirst({
        where: {
          hospitalId,
          userId: marketingManagerUser.id,
          action: 'marketing.tracking.live_map',
        },
      });

      expect(auditRecord).toBeDefined();
      expect((auditRecord?.newValues as any)?.targetExecutiveUserId).toBe(proUser.id);
    });
  });

  // =========================================================================
  // 6. SHARED CORE CONSENT SERVICE
  // =========================================================================
  describe('6. Shared Core Consent Service', () => {
    it('6.1 getMarketingConsentStatus and setMarketingConsent syncs boolean and json', async () => {
      const patient = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-${uniq().slice(0, 8)}`,
          title: 'Mr',
          fullName: 'Deepak Rao',
          mobile: randomMobile(),
          gender: 'male',
          marketingConsent: false,
          consents: [{ kind: 'marketing', consented: false }],
        },
      });

      const initialStatus = await getMarketingConsentStatus(hospitalId, patient.id);
      expect(initialStatus.marketingConsent).toBe(false);

      // Grant consent
      await setMarketingConsent(hospitalId, patient.id, true);

      const statusAfterGrant = await getMarketingConsentStatus(hospitalId, patient.id);
      expect(statusAfterGrant.marketingConsent).toBe(true);

      const dbPatient = await prisma.patient.findUnique({ where: { id: patient.id } });
      expect(dbPatient?.marketingConsent).toBe(true);
      const mktConsent = (dbPatient?.consents as any[])?.find((c) => c.kind === 'marketing');
      expect(mktConsent?.consented).toBe(true);
    });

    it('6.2 optOutPatient propagates to leads and camp participants', async () => {
      const mobile = randomMobile();

      const patient = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-${uniq().slice(0, 8)}`,
          title: 'Ms',
          fullName: 'Meera Sen',
          mobile,
          gender: 'female',
          marketingConsent: true,
          consents: [{ kind: 'marketing', consented: true }],
        },
      });

      // Associated lead with messaging consent
      const lead = await prisma.lead.create({
        data: {
          hospitalId,
          leadNo: `LED-${uniq().slice(0, 6)}`,
          name: 'Meera Sen',
          mobile,
          source: 'social',
          status: 'contacted',
          consentMessages: true,
        },
      });

      // Associated camp with participant
      const camp = await prisma.healthCamp.create({
        data: {
          hospitalId,
          campNo: `CMP-${uniq().slice(0, 6)}`,
          campCode: `C${uniq().slice(0, 5).toUpperCase()}`,
          name: 'Health Check Camp',
          campType: 'diabetes_bp',
          status: 'approved',
          campDate: new Date('2026-12-05'),
          venue: { name: 'Town Hall' },
          participants: [
            {
              slip_number: 'CS-0001',
              name: 'Meera Sen',
              mobile,
              consent: { messages: true },
            },
          ],
        },
      });

      // Execute opt-out by patient ID
      await optOutPatient(hospitalId, patient.id, 'opt_out');

      const updatedPatient = await prisma.patient.findUnique({ where: { id: patient.id } });
      expect(updatedPatient?.marketingConsent).toBe(false);
      expect(updatedPatient?.marketingOptOutAt).toBeInstanceOf(Date);

      const updatedLead = await prisma.lead.findUnique({ where: { id: lead.id } });
      expect(updatedLead?.consentMessages).toBe(false);

      const updatedCamp = await prisma.healthCamp.findUnique({ where: { id: camp.id } });
      const p = (updatedCamp?.participants as any[])[0];
      expect(p.consent.messages).toBe(false);

      // Verify filterConsentedPatients
      const consented = await filterConsentedPatients(hospitalId, [patient.id]);
      expect(consented).toHaveLength(0);
    });

    it('6.3 createPatientCore synchronizes marketingConsent boolean from consents', async () => {
      const mobile = randomMobile();
      const newPatient = await createPatientCore(hospitalId, {
        title: 'Mr',
        fullName: 'Arun Bhatia',
        mobile,
        gender: 'male',
        consents: [
          { kind: 'treatment', consented: true },
          { kind: 'marketing', consented: true },
        ],
      });

      expect(newPatient.marketingConsent).toBe(true);
      const mktConsent = (newPatient.consents as any[])?.find((c) => c.kind === 'marketing');
      expect(mktConsent?.consented).toBe(true);
    });
  });

  // =========================================================================
  // 7. CROSS-PORTAL TASK LIST HOOKS
  // =========================================================================
  describe('7. Cross-Portal Task List Hooks', () => {
    it('7.1 Receptionist dashboard shows marketing tasks (referral_correction, appointment_request)', async () => {
      // Create pending marketing tasks for reception
      await prisma.task.create({
        data: {
          hospitalId,
          taskNo: `TSK-${uniq().slice(0, 8)}`,
          taskType: 'referral_correction',
          title: 'Correct referral code for patient UHID-9921',
          priority: 'high',
          status: 'pending',
        },
      });

      await prisma.task.create({
        data: {
          hospitalId,
          taskNo: `TSK-${uniq().slice(0, 8)}`,
          taskType: 'appointment_request',
          title: 'Camp follow-up appointment for cardiology',
          priority: 'normal',
          status: 'pending',
        },
      });

      const receptionData = await getReceptionistDashboard(hospitalId, adminUserId);
      expect(receptionData.kpis.pendingMarketingTasksCount).toBeGreaterThanOrEqual(2);
      expect(receptionData.quickActionLists.marketingRequests.length).toBeGreaterThanOrEqual(2);

      const correctionTask = receptionData.quickActionLists.marketingRequests.find(
        (t: any) => t.taskType === 'referral_correction'
      );
      expect(correctionTask).toBeDefined();
    });

    it('7.2 Accounts dashboard shows commission queries in alerts', async () => {
      // Create pending commission_query task
      await prisma.task.create({
        data: {
          hospitalId,
          taskNo: `TSK-${uniq().slice(0, 8)}`,
          taskType: 'commission_query',
          title: 'Partner Dr. Sharma disputed October commission calculation',
          priority: 'high',
          status: 'pending',
        },
      });

      const accountsData = await DashboardService.getSummary(hospitalId, {});
      expect(accountsData.alerts.pendingCommissionQueriesCount).toBeGreaterThanOrEqual(1);
    });
  });
});
