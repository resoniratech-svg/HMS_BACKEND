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
  matchReferralCore,
  manuallyLinkReferral,
} from '../../../src/modules/hospital/core/referral-matching.core';

describe('Marketing Portal - Phase 2 (Referral Partners & Referral Tracking)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;

  let marketingManagerUser: any;
  let managerToken: string;
  let proUser: any;
  let proToken: string;
  let referralCoordUser: any;
  let referralCoordToken: string;
  let doctorUser: any;
  let doctorToken: string;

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

    const passwordHash = await hashPassword(PASSWORD);

    // 1. Marketing Manager
    marketingManagerUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `mgr-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'Manager Marketing Tester',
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
        email: `pro-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'PRO Executive Field Tester',
        role: 'marketing',
        subRole: 'pro',
        passwordHash,
        mustChangePassword: false,
        status: 'active',
        loginChannels: ['web', 'doctor_app'],
      },
    });
    const proLogin = await loginHospital(proUser.email);
    proToken = proLogin.token;

    // 3. Referral Coordinator
    referralCoordUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `refcoord-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'Referral Coordinator Desk Tester',
        role: 'marketing',
        subRole: 'referral_coordinator',
        passwordHash,
        mustChangePassword: false,
        status: 'active',
        loginChannels: ['web'],
      },
    });
    const refCoordLogin = await loginHospital(referralCoordUser.email);
    referralCoordToken = refCoordLogin.token;

    // 4. Non-marketing Doctor
    doctorUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `doc-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'Dr. Non Marketing Tester',
        role: 'doctor',
        subRole: 'senior_consultant',
        passwordHash,
        mustChangePassword: false,
        status: 'active',
        loginChannels: ['web', 'doctor_app'],
      },
    });
    const docLogin = await loginHospital(doctorUser.email);
    doctorToken = docLogin.token;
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
      await prisma.clinicalNote.deleteMany({ where: { hospitalId } });
      await prisma.surgery.deleteMany({ where: { hospitalId } });
      await prisma.bill.deleteMany({ where: { hospitalId } });
      await prisma.encounter.deleteMany({ where: { hospitalId } });
      await prisma.party.deleteMany({ where: { hospitalId } });
      await prisma.patient.deleteMany({ where: { hospitalId } });

      await cleanupHospitalFixture(hospitalId, fixture.plan.id);
    }
  });

  // =========================================================================
  // 1. SHARED CORE REFERRAL MATCHING SERVICE
  // =========================================================================
  describe('1. Shared Core Referral Matching Service', () => {
    it('1.1 should match active referral partner by partner code', async () => {
      const refCode = `REF-P2-${uniq().slice(0, 6)}`;
      const partner = await prisma.party.create({
        data: {
          hospitalId,
          partyType: 'referral_partner',
          name: 'Dr. Arvind Joshi Clinic',
          code: refCode,
          status: 'active',
          attributes: {
            partner_type: 'clinic',
            referral_code: refCode,
            mobile: randomMobile(),
          },
        },
      });

      const patient = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-${uniq().slice(0, 8)}`,
          title: 'Mr',
          fullName: 'Nitin Gadkari',
          mobile: randomMobile(),
          gender: 'male',
        },
      });

      const encounter = await prisma.encounter.create({
        data: {
          hospitalId,
          encounterNo: `ENC-${uniq().slice(0, 8)}`,
          encounterType: 'opd',
          patientId: patient.id,
          status: 'completed',
        },
      });

      const match = await matchReferralCore({
        hospitalId,
        patientId: patient.id,
        encounterId: encounter.id,
        referralCode: refCode,
        actorId: adminUserId,
      });

      expect(match.matched).toBe(true);
      expect(match.type).toBe('partner');
      expect(match.refId).toBe(partner.id);
      expect(match.code).toBe(refCode.toUpperCase());

      // Verify encounter referral was updated
      const updatedEnc = await prisma.encounter.findUnique({ where: { id: encounter.id } });
      expect((updatedEnc?.referral as any).type).toBe('partner');
      expect((updatedEnc?.referral as any).code).toBe(refCode.toUpperCase());

      // Verify partner last_referral_at was updated
      const updatedPartner = await prisma.party.findUnique({ where: { id: partner.id } });
      expect((updatedPartner?.attributes as any).last_referral_at).toBeDefined();
    });

    it('1.2 should match camp participant by camp slip number', async () => {
      const slipNumber = `SLIP-${uniq().slice(0, 6)}`;
      const camp = await prisma.healthCamp.create({
        data: {
          hospitalId,
          campNo: `CMP-${uniq().slice(0, 6)}`,
          campCode: `C${uniq().slice(0, 5).toUpperCase()}`,
          name: 'Rural Diabetes Screening Camp',
          campType: 'diabetes_bp',
          status: 'approved',
          campDate: new Date(), // within 30 days
          venue: { name: 'Community Hall' },
          participants: [
            {
              slip_number: slipNumber,
              name: 'Sunita Rao',
              mobile: randomMobile(),
              converted: false,
            },
          ],
        },
      });

      const patient = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-${uniq().slice(0, 8)}`,
          title: 'Mrs',
          fullName: 'Sunita Rao',
          mobile: randomMobile(),
          gender: 'female',
        },
      });

      const encounter = await prisma.encounter.create({
        data: {
          hospitalId,
          encounterNo: `ENC-${uniq().slice(0, 8)}`,
          encounterType: 'opd',
          patientId: patient.id,
          status: 'completed',
        },
      });

      const match = await matchReferralCore({
        hospitalId,
        patientId: patient.id,
        encounterId: encounter.id,
        campSlipNumber: slipNumber,
        actorId: adminUserId,
      });

      expect(match.matched).toBe(true);
      expect(match.type).toBe('camp');
      expect(match.campId).toBe(camp.id);

      // Verify participant marked converted in healthCamp
      const updatedCamp = await prisma.healthCamp.findUnique({ where: { id: camp.id } });
      const p = (updatedCamp?.participants as any[])[0];
      expect(p.converted).toBe(true);
      expect(p.converted_encounter_id).toBe(encounter.id);
    });

    it('1.3 should match open lead by mobile number', async () => {
      const mobile = randomMobile();
      const lead = await prisma.lead.create({
        data: {
          hospitalId,
          leadNo: `LEAD-${uniq().slice(0, 6)}`,
          name: 'Gaurav Kulkarni',
          mobile,
          source: 'whatsapp',
          status: 'appointment_requested',
        },
      });

      const patient = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-${uniq().slice(0, 8)}`,
          title: 'Mr',
          fullName: 'Gaurav Kulkarni',
          mobile,
          gender: 'male',
        },
      });

      const encounter = await prisma.encounter.create({
        data: {
          hospitalId,
          encounterNo: `ENC-${uniq().slice(0, 8)}`,
          encounterType: 'opd',
          patientId: patient.id,
          status: 'completed',
        },
      });

      const match = await matchReferralCore({
        hospitalId,
        patientId: patient.id,
        encounterId: encounter.id,
        patientMobile: mobile,
        actorId: adminUserId,
      });

      expect(match.matched).toBe(true);
      expect(match.type).toBe('lead');
      expect(match.leadId).toBe(lead.id);

      // Verify lead transitioned to visited
      const updatedLead = await prisma.lead.findUnique({ where: { id: lead.id } });
      expect(updatedLead?.status).toBe('visited');
      expect(updatedLead?.matchedPatientId).toBe(patient.id);
    });

    it('1.4 manuallyLinkReferral links attribution upon reception action', async () => {
      const patient = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-${uniq().slice(0, 8)}`,
          title: 'Mr',
          fullName: 'Prakash Patil',
          mobile: randomMobile(),
          gender: 'male',
        },
      });

      const encounter = await prisma.encounter.create({
        data: {
          hospitalId,
          encounterNo: `ENC-${uniq().slice(0, 8)}`,
          encounterType: 'opd',
          patientId: patient.id,
          status: 'completed',
        },
      });

      await manuallyLinkReferral(
        hospitalId,
        encounter.id,
        {
          type: 'partner',
          refId: 'c0000000-0000-4000-8000-000000000001',
          code: 'REF-MANUAL-01',
          name: 'Dr. Manual Partner',
        },
        adminUserId
      );

      const updatedEnc = await prisma.encounter.findUnique({ where: { id: encounter.id } });
      expect((updatedEnc?.referral as any).type).toBe('partner');
      expect((updatedEnc?.referral as any).matched_by).toBe('manual');
      expect((updatedEnc?.referral as any).code).toBe('REF-MANUAL-01');
    });
  });

  // =========================================================================
  // 2. REFERRAL PARTNERS REST API
  // =========================================================================
  describe('2. Referral Partners REST API (/api/v1/hospital/marketing/partners)', () => {
    let createdPartnerId: string;
    const partnerMobile = randomMobile();

    it('2.1 POST /partners: creates partner, generates REF- code, encrypts payment', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/marketing/partners')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          name: 'Dr. Vikram Seth',
          partnerType: 'clinic',
          qualification: 'MD Medicine',
          clinicName: 'Seth Healthcare PolyClinic',
          village: 'Ambernath',
          mandal: 'Thane',
          district: 'Thane',
          mobile: partnerMobile,
          email: 'vikram.seth@clinic.local',
          geo: { lat: 19.1982, lng: 73.1918 },
          payment: {
            bankAccount: '12345678901234',
            ifsc: 'HDFC0001234',
            pan: 'ABCDE1234F',
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.code).toMatch(/^REF-/);
      expect(res.body.data.paymentConfigured).toBe(true);
      expect(res.body.data.paymentLast4).toBe('1234');
      // Payment details encrypted; plaintext bankAccount/pan never exposed in body
      expect(res.body.data.bankAccount).toBeUndefined();
      expect(res.body.data.paymentEnc).toBeUndefined();

      createdPartnerId = res.body.data.id;
    });

    it('2.2 POST /partners: rejects duplicate mobile number', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/marketing/partners')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          name: 'Another Doctor',
          partnerType: 'rmp',
          mobile: partnerMobile, // duplicate!
        });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('DUPLICATE_PARTNER_MOBILE');
    });

    it('2.3 GET /partners: lists partners with pagination and search', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/partners?search=Vikram&limit=10')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.pagination.total).toBeGreaterThanOrEqual(1);
      expect(res.body.data[0].name).toBe('Dr. Vikram Seth');
    });

    it('2.4 GET /partners/:id: returns partner with masked payment and visit/referral stats', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/marketing/partners/${createdPartnerId}`)
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(createdPartnerId);
      expect(res.body.data.paymentLast4).toBe('1234');
      expect(res.body.data.stats).toBeDefined();
      expect(res.body.data.stats.totalVisits).toBe(0);
      expect(res.body.data.stats.totalReferrals).toBe(0);
    });

    it('2.5 PUT /partners/:id: updates partner basic details', async () => {
      const res = await request(app)
        .put(`/api/v1/hospital/marketing/partners/${createdPartnerId}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          clinicName: 'Seth Advanced Multispeciality Center',
          village: 'Ambernath West',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.clinicName).toBe('Seth Advanced Multispeciality Center');
      expect(res.body.data.village).toBe('Ambernath West');
    });

    it('2.6 PUT /partners/:id/payment: updates encrypted payment credentials (restricted)', async () => {
      const res = await request(app)
        .put(`/api/v1/hospital/marketing/partners/${createdPartnerId}/payment`)
        .set('Authorization', `Bearer ${referralCoordToken}`)
        .send({
          upi: 'drvikram@oksbi',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.paymentLast4).toBe('ksbi');

      // Verify PRO cannot update payment details
      const resPro = await request(app)
        .put(`/api/v1/hospital/marketing/partners/${createdPartnerId}/payment`)
        .set('Authorization', `Bearer ${proToken}`)
        .send({ upi: 'test@upi' });
      expect(resPro.status).toBe(403);
    });

    it('2.7 POST /partners/:id/assign: assigns executive user', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/partners/${createdPartnerId}/assign`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          assignedExecutiveUserId: proUser.id,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.assignedExecutiveUserId).toBe(proUser.id);
    });

    it('2.8 PRO role scoping: PRO can view assigned partner, blocked on unassigned', async () => {
      // Create unassigned partner
      const unassigned = await prisma.party.create({
        data: {
          hospitalId,
          partyType: 'referral_partner',
          name: 'Dr. Unassigned Partner',
          code: `REF-UN-${uniq().slice(0, 6)}`,
          status: 'active',
          attributes: {
            partner_type: 'rmp',
            mobile: randomMobile(),
            assigned_executive_user_id: null,
          },
        },
      });

      // PRO can view assigned partner
      const resAssigned = await request(app)
        .get(`/api/v1/hospital/marketing/partners/${createdPartnerId}`)
        .set('Authorization', `Bearer ${proToken}`);
      expect(resAssigned.status).toBe(200);

      // PRO cannot view unassigned partner
      const resUnassigned = await request(app)
        .get(`/api/v1/hospital/marketing/partners/${unassigned.id}`)
        .set('Authorization', `Bearer ${proToken}`);
      expect(resUnassigned.status).toBe(403);
    });

    it('2.9 POST /partners/:id/deactivate and reactivate', async () => {
      const deact = await request(app)
        .post(`/api/v1/hospital/marketing/partners/${createdPartnerId}/deactivate`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(deact.status).toBe(200);
      expect(deact.body.data.status).toBe('inactive');

      const react = await request(app)
        .post(`/api/v1/hospital/marketing/partners/${createdPartnerId}/reactivate`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(react.status).toBe(200);
      expect(react.body.data.status).toBe('active');
    });

    it('2.10 GET /partners/:id/card: generates printable PDF Partner Card with QR code', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/marketing/partners/${createdPartnerId}/card`)
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.header['content-type']).toBe('application/pdf');
      expect(res.body).toBeInstanceOf(Buffer);
      expect(res.body.length).toBeGreaterThan(1000); // Valid PDF binary

      // Also verify standalone QR image endpoint
      const qrRes = await request(app)
        .get(`/api/v1/hospital/marketing/partners/${createdPartnerId}/qr`)
        .set('Authorization', `Bearer ${managerToken}`);

      expect(qrRes.status).toBe(200);
      expect(qrRes.header['content-type']).toBe('image/png');
      expect(qrRes.body).toBeInstanceOf(Buffer);
      expect(qrRes.body.length).toBeGreaterThan(100);
    });

    it('2.11 GET /partners/map: returns partner pins with coordinates', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/partners/map')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      const pin = res.body.data.find((p: any) => p.id === createdPartnerId);
      expect(pin).toBeDefined();
      expect(pin.lat).toBeCloseTo(19.1982);
      expect(pin.lng).toBeCloseTo(73.1918);
    });

    it('2.12 Non-marketing roles are forbidden with 403', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/partners')
        .set('Authorization', `Bearer ${doctorToken}`);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });
  });

  // =========================================================================
  // 3. REFERRALS TRACKING, FUNNEL & UNMATCHED REFERRALS REST API
  // =========================================================================
  describe('3. Referrals Tracking & Funnel REST API (/api/v1/hospital/marketing/referrals)', () => {
    let testEncounterId: string;
    let unmatchedEncounterId: string;
    const testPartnerCode = `REF-TRK-${uniq().slice(0, 6)}`;

    beforeAll(async () => {
      // Create partner
      const partner = await prisma.party.create({
        data: {
          hospitalId,
          partyType: 'referral_partner',
          name: 'Dr. Neha Kulkarni',
          code: testPartnerCode,
          status: 'active',
          attributes: {
            partner_type: 'clinic',
            referral_code: testPartnerCode,
          },
        },
      });

      // Create referred patient & encounter with surgery
      const patient = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-2026-00004921`,
          title: 'Mrs',
          fullName: 'Rekha Deshmukh',
          mobile: randomMobile(),
          gender: 'female',
        },
      });

      const enc = await prisma.encounter.create({
        data: {
          hospitalId,
          encounterNo: `ENC-2026-00009941`,
          encounterType: 'ipd',
          patientId: patient.id,
          status: 'completed',
          admittedAt: new Date('2026-11-20'),
          dischargedAt: new Date('2026-11-25'),
          referral: {
            type: 'partner',
            ref_id: partner.id,
            code: testPartnerCode,
            name: partner.name,
            matched_by: 'code',
          },
        },
      });
      testEncounterId = enc.id;

      // Completed surgery
      await prisma.surgery.create({
        data: {
          hospitalId,
          patientId: patient.id,
          encounterId: enc.id,
          surgeryNo: `SURG-${uniq().slice(0, 6)}`,
          procedureCode: 'SURG-01',
          procedureName: 'Total Knee Replacement',
          team: { surgeon: 'Dr. Joshi' },
          plannedStart: new Date(),
          status: 'completed',
        },
      });

      // Bill
      await prisma.bill.create({
        data: {
          hospitalId,
          encounterId: enc.id,
          patientId: patient.id,
          billNo: `BIL-${uniq().slice(0, 6)}`,
          billType: 'ipd_final',
          totals: {
            gross: 125000,
            discount: 5000,
            net: 120000,
            paid: 120000,
            balance: 0,
          },
          status: 'paid',
        },
      });

      // Clinical Note (must be shielded!)
      await prisma.clinicalNote.create({
        data: {
          hospitalId,
          encounterId: enc.id,
          patientId: patient.id,
          noteType: 'discharge_summary',
          authorId: doctorUser.id,
          authorRole: 'doctor',
          content: { note: 'Severe degenerative osteoarthritis with severe synovitis.' },
          status: 'signed',
        },
      });

      // Create unmatched encounter
      const unmatchedPatient = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-2026-00004999`,
          title: 'Mr',
          fullName: 'Anand Shinde',
          mobile: randomMobile(),
          gender: 'male',
        },
      });

      const unmatchEnc = await prisma.encounter.create({
        data: {
          hospitalId,
          encounterNo: `ENC-2026-00009999`,
          encounterType: 'opd',
          patientId: unmatchedPatient.id,
          status: 'open',
          referral: { type: 'self' },
        },
      });
      unmatchedEncounterId = unmatchEnc.id;
    });

    it('3.1 GET /referrals: returns shielded list (initials, masked UHID, no clinical notes or diagnoses)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/marketing/referrals?partnerCode=${testPartnerCode}`)
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);

      const refRecord = res.body.data[0];
      expect(refRecord.patientInitials).toBe('R. D.');
      expect(refRecord.patientNoMasked).toBe('PAT-****21');
      expect(refRecord.admitted).toBe(true);
      expect(refRecord.surgeryDone).toBe(true);

      // Sensitive clinical items must NEVER be returned!
      expect((refRecord as any).content).toBeUndefined();
      expect((refRecord as any).diagnosis).toBeUndefined();
      expect((refRecord as any).clinicalNotes).toBeUndefined();
      expect((refRecord as any).prescriptions).toBeUndefined();
      expect((refRecord as any).billLines).toBeUndefined();
    });

    it('3.2 GET /referrals/funnel: calculates conversion funnel and top partners', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/referrals/funnel')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.funnel).toBeDefined();
      expect(res.body.data.funnel.totalReferred).toBeGreaterThanOrEqual(1);
      expect(res.body.data.funnel.admissions).toBeGreaterThanOrEqual(1);
      expect(res.body.data.funnel.surgeriesCompleted).toBeGreaterThanOrEqual(1);
      expect(res.body.data.funnel.conversionRates).toBeDefined();
      expect(Array.isArray(res.body.data.topPartners)).toBe(true);
    });

    it('3.3 GET /referrals/unmatched: lists unmatched encounters within window', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/referrals/unmatched?days=30')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);

      const item = res.body.data.find((e: any) => e.encounterId === unmatchedEncounterId);
      expect(item).toBeDefined();
      expect(item.patientInitials).toBe('A. S.');
      expect(item.patientNoMasked).toBe('PAT-****99');
    });

    it('3.4 POST /referrals/unmatched/:encounterId/link-request: dispatches referral_correction task to Reception', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/referrals/unmatched/${unmatchedEncounterId}/link-request`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          proposedType: 'partner',
          proposedRefId: 'c0000000-0000-4000-8000-000000000001',
          proposedCode: testPartnerCode,
          proposedName: 'Dr. Neha Kulkarni',
          reason: 'Patient confirmed oral referral from Dr. Neha Kulkarni at consultation',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.taskId).toBeDefined();
      expect(res.body.taskNo).toMatch(/^TSK-/);

      // Verify task in database assigned to receptionist
      const task = await prisma.task.findUnique({ where: { id: res.body.taskId } });
      expect(task).toBeDefined();
      expect(task?.taskType).toBe('referral_correction');
      expect(task?.assignedRoleCode).toBe('receptionist');
      expect((task?.details as any).encounterId).toBe(unmatchedEncounterId);
      expect((task?.details as any).proposedCode).toBe(testPartnerCode);
    });

    it('3.5 GET /referrals/employees: lists staff referrals', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/referrals/employees')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });
  });
});
