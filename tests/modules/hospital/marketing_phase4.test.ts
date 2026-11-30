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
import { buildExcelBuffer } from '../../../src/utils/excel';

describe('Marketing Portal - Phase 4 (Health Camps & Leads Pipeline)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;

  let marketingManagerUser: any;
  let managerToken: string;
  let campCoordUser: any;
  let campCoordToken: string;
  let proUser: any;
  let proToken: string;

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

    const passwordHash = await hashPassword(PASSWORD);

    // 1. Marketing Manager
    marketingManagerUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `mgr4-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'Manager Marketing Tester 4',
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

    // 2. Camp Coordinator
    campCoordUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `campcoord-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'Camp Coordinator Tester',
        role: 'marketing',
        subRole: 'camp_coordinator',
        passwordHash,
        mustChangePassword: false,
        status: 'active',
        loginChannels: ['web'],
      },
    });
    const campLogin = await loginHospital(campCoordUser.email);
    campCoordToken = campLogin.token;

    // 3. PRO User
    proUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `pro4-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'PRO Executive Field Tester 4',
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

    // Partner for camp collaboration
    const refCode = `REF-P4-${uniq().slice(0, 6)}`;
    testPartner = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'referral_partner',
        name: 'Gram Panchayat Hall Kondapur',
        code: refCode,
        status: 'active',
        attributes: {
          partner_type: 'sarpanch',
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
      await prisma.paymentOut.deleteMany({ where: { hospitalId } });
      await prisma.bill.deleteMany({ where: { hospitalId } });
      await prisma.encounter.deleteMany({ where: { hospitalId } });
      await prisma.party.deleteMany({ where: { hospitalId } });
      await prisma.patient.deleteMany({ where: { hospitalId } });

      await cleanupHospitalFixture(hospitalId, fixture.plan.id);
    }
  });

  // =========================================================================
  // 1. HEALTH CAMPS LIFECYCLE
  // =========================================================================
  describe('1. Health Camps Lifecycle', () => {
    let createdCampId: string;
    let participantSlipNo: string;

    it('1.1 creates a planned health camp with venue, team, and budget', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/marketing/camps')
        .set('Authorization', `Bearer ${campCoordToken}`)
        .send({
          name: 'Free Mega Diabetes & Cardiac Health Camp',
          campType: 'diabetes_bp',
          campDate: '2026-12-05',
          venue: {
            village: 'Kondapur',
            mandal: 'Serilingampally',
            district: 'Rangareddy',
            address: 'Community Center, Main Road',
            geo: { lat: 17.465, lng: 78.365 },
          },
          organisedWith: {
            partnerId: testPartner.id,
            partnerName: testPartner.name,
            contactPerson: 'Sarpanch Venkat Rao',
            mobile: '9876500111',
          },
          team: [
            { name: 'Dr. Ramesh Reddy', role: 'Physician' },
            { name: 'Nurse Anita', role: 'Screening Nurse' },
          ],
          services: ['bp', 'rbs', 'ecg', 'bmi', 'doctor_consultation'],
          targetParticipants: 150,
          budget: 15000,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.campNo).toBeDefined();
      expect(res.body.data.campCode).toBeDefined();
      expect(res.body.data.status).toBe('planned');
      expect(Number(res.body.data.budget)).toBe(15000);

      createdCampId = res.body.data.id;
    });

    it('1.2 lists camps with filters and search', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/camps')
        .query({
          campType: 'diabetes_bp',
          status: 'planned',
          search: 'Mega Diabetes',
        })
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.items[0].id).toBe(createdCampId);
    });

    it('1.3 updates camp details', async () => {
      const res = await request(app)
        .put(`/api/v1/hospital/marketing/camps/${createdCampId}`)
        .set('Authorization', `Bearer ${campCoordToken}`)
        .send({
          targetParticipants: 200,
          budget: 18000,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.targetParticipants).toBe(200);
      expect(Number(res.body.data.budget)).toBe(18000);
    });

    it('1.4 Manager approves health camp (dual approval gate)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/camps/${createdCampId}/approve`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          action: 'approve',
          notes: 'Approved with sanctioned budget of Rs 18,000',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('approved');
      expect(res.body.data.approval.status).toBe('approved');
    });

    it('1.5 registers a participant and generates camp referral slip', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/camps/${createdCampId}/participants`)
        .set('Authorization', `Bearer ${campCoordToken}`)
        .send({
          name: 'Venkatesh Rao',
          mobile: '9876543210',
          age: 54,
          gender: 'male',
          screeningData: {
            bp: '145/95',
            rbs: '210',
            bmi: '27.4',
            symptoms: 'Polyuria, frequent fatigue',
          },
          referredForHospital: true,
          specialtyRecommended: 'Endocrinology / Cardiology',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.slipNo).toBeDefined();
      expect(res.body.data.name).toBe('Venkatesh Rao');

      participantSlipNo = res.body.data.slipNo;
    });

    it('1.6 downloads participant referral slip as PDF with QR code', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/marketing/camps/${createdCampId}/participants/${encodeURIComponent(participantSlipNo)}/slip`)
        .set('Authorization', `Bearer ${campCoordToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toContain(`CampSlip-`);
      expect(res.body.length).toBeGreaterThan(1000);
    });

    it('1.7 downloads participant Excel template', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/camps/template')
        .set('Authorization', `Bearer ${campCoordToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
    });

    it('1.8 imports bulk participants via Excel file', async () => {
      // Build a test workbook buffer
      const excelBuffer = await buildExcelBuffer(
        'Participants',
        [
          { header: 'Name', key: 'name' },
          { header: 'Mobile', key: 'mobile' },
          { header: 'Age', key: 'age' },
          { header: 'Gender', key: 'gender' },
          { header: 'BP', key: 'bp' },
          { header: 'RBS', key: 'rbs' },
          { header: 'Complaints', key: 'complaints' },
          { header: 'Referred', key: 'referred' },
          { header: 'Specialty', key: 'specialty' },
        ],
        [
          {
            name: 'Sunita Devi',
            mobile: '9848011223',
            age: 46,
            gender: 'female',
            bp: '135/88',
            rbs: '160',
            complaints: 'Joint aches',
            referred: true,
            specialty: 'Orthopaedics',
          },
          {
            name: 'Anil Kumar',
            mobile: '9848099887',
            age: 38,
            gender: 'male',
            bp: '120/80',
            rbs: '105',
            complaints: 'General checkup',
            referred: false,
            specialty: null,
          },
        ]
      );

      const res = await request(app)
        .post(`/api/v1/hospital/marketing/camps/${createdCampId}/participants/import`)
        .set('Authorization', `Bearer ${campCoordToken}`)
        .attach('file', excelBuffer, 'participants.xlsx');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.imported).toBe(2);
      expect(res.body.data.totalParticipants).toBe(3); // 1 manual + 2 imported
    });

    it('1.9 records camp expenses and creates draft PaymentOut for Accounts', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/camps/${createdCampId}/expenses`)
        .set('Authorization', `Bearer ${campCoordToken}`)
        .send({
          payeeName: 'Kondapur Tent & Sound Vendors',
          notes: 'Logistics, banners, glucose strips, sound system',
          items: [
            { category: 'tent_and_chairs', description: 'Tent, table & chair setup', amount: 6500 },
            { category: 'medical_consumables', description: 'Accu-Chek strips & lancets', amount: 4200 },
            { category: 'refreshments', description: 'Tea, water and snacks for team', amount: 1800 },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.paymentOutDraft).toBeDefined();
      expect(res.body.data.paymentOutDraft.status).toBe('draft');
      expect(res.body.data.paymentOutDraft.gross).toBe(12500);

      // Verify draft in database
      const draft = await prisma.paymentOut.findUnique({
        where: { id: res.body.data.paymentOutDraft.id },
      });
      expect(draft?.payeeType).toBe('other');
      const statement = draft?.statement as any;
      expect(statement.kind).toBe('camp_expense');
      expect(statement.camp_id).toBe(createdCampId);
    });

    it('1.10 completes health camp with final summary report', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/camps/${createdCampId}/complete`)
        .set('Authorization', `Bearer ${campCoordToken}`)
        .send({
          report: {
            summary: 'Mega camp successfully screened 3 participants; high hypertension incidence noted.',
            participantsScreened: 3,
            referralsCount: 2,
            notes: 'Follow-up camp requested by Gram Panchayat for next quarter.',
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('done');
      expect(res.body.data.report.participantsScreened).toBe(3);
    });

    it('1.11 tracks camp conversion outcomes when participant visits hospital', async () => {
      // Create a converted patient and encounter linked to this camp
      const patient = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-P4-${uniq().slice(0, 6)}`,
          title: 'Mr',
          fullName: 'Venkatesh Rao',
          gender: 'male',
          mobile: '9876543210',
          marketingConsent: true,
        },
      });

      const encounter = await prisma.encounter.create({
        data: {
          hospitalId,
          patientId: patient.id,
          encounterNo: `ENC-P4-${uniq().slice(0, 6)}`,
          encounterType: 'opd',
          status: 'completed',
          referral: {
            type: 'camp',
            camp_id: createdCampId,
            name: 'Mega Diabetes Camp',
            matched_by: 'code',
            matched_at: new Date().toISOString(),
          },
        },
      });

      const res = await request(app)
        .get(`/api/v1/hospital/marketing/camps/${createdCampId}/conversions`)
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.metrics.converted).toBe(1);
      expect(res.body.data.conversions.length).toBe(1);
      // Verify clinical shielding (never clinical notes or full patient details)
      expect(res.body.data.conversions[0].patientInitials).toBe('V. R.');
    });
  });

  // =========================================================================
  // 2. LEADS PIPELINE
  // =========================================================================
  describe('2. Leads Pipeline across 9 Sources', () => {
    let createdLeadId: string;

    it('2.1 creates a lead across source channels with consent flag', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/marketing/leads')
        .set('Authorization', `Bearer ${proToken}`)
        .send({
          name: 'Rajesh Sharma',
          mobile: '9876599887',
          villageCity: 'Gachibowli',
          interest: 'Knee Replacement / Orthopaedics',
          source: 'social',
          sourceRef: {
            platform: 'facebook_ad',
            campaign: 'ortho_knee_camp_2026',
          },
          consentMessages: true,
          notes: 'Inquired about minimally invasive robotic knee replacement surgery.',
          nextFollowupAt: '2026-11-28T10:00:00Z',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.leadNo).toBeDefined();
      expect(res.body.data.status).toBe('new');
      expect(res.body.data.consentMessages).toBe(true);
      expect(res.body.data.source).toBe('social');

      createdLeadId = res.body.data.id;
    });

    it('2.2 lists leads with PRO role scoping (PRO sees assigned or created leads)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/leads')
        .set('Authorization', `Bearer ${proToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.items.some((l: any) => l.id === createdLeadId)).toBe(true);
    });

    it('2.3 records a followup interaction and updates stage to interested', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/leads/${createdLeadId}/followup`)
        .set('Authorization', `Bearer ${proToken}`)
        .send({
          contactMode: 'phone',
          notes: 'Spoke with patient son. Very interested in consulting senior orthopaedic surgeon this Saturday.',
          newStatus: 'interested',
          nextFollowupAt: '2026-11-29T11:00:00Z',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('interested');

      const lead = await prisma.lead.findUnique({ where: { id: createdLeadId } });
      const followups = lead?.followups as any[];
      expect(followups.length).toBe(2); // initial note + this followup
      expect(followups[1].contactMode).toBe('phone');
    });

    it('2.4 creates an appointment_request task for Receptionist queue', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/leads/${createdLeadId}/appointment-request`)
        .set('Authorization', `Bearer ${proToken}`)
        .send({
          preferredDate: '2026-11-30',
          notes: 'Morning slot preferred for Orthopaedics consultation',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.lead.status).toBe('appointment_requested');
      expect(res.body.data.receptionTask).toBeDefined();
      expect(res.body.data.receptionTask.taskType).toBe('appointment_request');
      expect(res.body.data.receptionTask.assignedRoleCode).toBe('receptionist');

      // Verify task in DB
      const task = await prisma.task.findUnique({
        where: { id: res.body.data.receptionTask.id },
      });
      expect(task).toBeDefined();
      expect((task?.details as any).leadId).toBe(createdLeadId);
      expect((task?.details as any).preferredDate).toBe('2026-11-30');
    });

    it('2.5 closes lead with status and reason', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/leads/${createdLeadId}/close`)
        .set('Authorization', `Bearer ${proToken}`)
        .send({
          status: 'closed',
          reason: 'Patient attended hospital appointment and enrolled for surgery',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('closed');
      expect(res.body.data.closeReason).toContain('Patient attended hospital appointment');
    });

    it('2.6 aggregates funnel metrics across pipeline stages and sources', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/leads/funnel')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalLeads).toBeGreaterThanOrEqual(1);
      expect(res.body.data.stages).toBeDefined();
      expect(res.body.data.stages.closed).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(res.body.data.bySource)).toBe(true);
    });
  });
});
