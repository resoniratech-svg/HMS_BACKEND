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
import { getNextSequenceNumber } from '../../../src/modules/hospital/common/numbering';

describe('Marketing Portal - Phase 5 (Commissions & Corporate Tie-ups)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;

  let marketingManagerUser: any;
  let managerToken: string;
  let referralCoordUser: any;
  let referralCoordToken: string;
  let proUser: any;
  let proToken: string;

  let testPartner: any;
  let draftPayment: any;
  let approvedPayment: any;
  let paidPayment: any;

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
        email: `mgr5-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'Manager Marketing Tester 5',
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

    // 2. Referral Coordinator
    referralCoordUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `refcoord5-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'Referral Coord Tester 5',
        role: 'marketing',
        subRole: 'referral_coordinator',
        passwordHash,
        mustChangePassword: false,
        status: 'active',
        loginChannels: ['web'],
      },
    });
    const coordLogin = await loginHospital(referralCoordUser.email);
    referralCoordToken = coordLogin.token;

    // 3. PRO (Field Executive)
    proUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `pro5-${uniq()}@test.local`,
        mobile: randomMobile(),
        name: 'PRO Tester 5',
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

    // 4. Create Referral Partner Party
    const partnerCode = `REF-${uniq().slice(-5).toUpperCase()}`;
    testPartner = await prisma.party.create({
      data: {
        hospitalId,
        name: 'Dr. Ramesh Partner Clinic',
        partyType: 'referral_partner',
        code: partnerCode,
        status: 'active',
        attributes: {
          partner_type: 'clinic',
          referral_code: partnerCode,
          district: 'Kurnool',
          assigned_executive_user_id: proUser.id,
          mobile: randomMobile(),
          email: `ramesh-${uniq()}@partner.local`,
        },
      },
    });

    // 5. Seed PaymentsOut for commissions
    const draftVoucherNo = await getNextSequenceNumber(hospitalId, 'payment_out');
    draftPayment = await prisma.paymentOut.create({
      data: {
        hospitalId,
        voucherNo: draftVoucherNo,
        payeeType: 'referral_partner',
        payeePartyId: testPartner.id,
        status: 'draft',
        gross: 3000,
        tdsAmount: 300,
        net: 2700,
        statement: {
          lines: [
            {
              patient_initials: 'P.K.',
              patient_no: 'UHID-001',
              encounter_type: 'opd',
              bill_amount: 1500,
              commission_amount: 150,
            },
          ],
        },
      },
    });

    const appVoucherNo = await getNextSequenceNumber(hospitalId, 'payment_out');
    approvedPayment = await prisma.paymentOut.create({
      data: {
        hospitalId,
        voucherNo: appVoucherNo,
        payeeType: 'referral_partner',
        payeePartyId: testPartner.id,
        status: 'approved',
        gross: 5000,
        tdsAmount: 500,
        net: 4500,
        statement: {
          period_from: '2026-10-01',
          period_to: '2026-10-31',
          lines: [
            {
              patient_initials: 'A.R.',
              patient_no: 'UHID-002',
              encounter_type: 'ipd',
              bill_amount: 25000,
              commission_amount: 2500,
            },
            {
              patient_initials: 'S.V.',
              patient_no: 'UHID-003',
              encounter_type: 'opd',
              bill_amount: 25000,
              commission_amount: 2500,
            },
          ],
        },
      },
    });

    const paidVoucherNo = await getNextSequenceNumber(hospitalId, 'payment_out');
    paidPayment = await prisma.paymentOut.create({
      data: {
        hospitalId,
        voucherNo: paidVoucherNo,
        payeeType: 'referral_partner',
        payeePartyId: testPartner.id,
        status: 'paid',
        gross: 8000,
        tdsAmount: 800,
        net: 7200,
        paidOn: new Date(),
        statement: {
          lines: [
            {
              patient_initials: 'V.M.',
              patient_no: 'UHID-004',
              encounter_type: 'surgery',
              bill_amount: 80000,
              commission_amount: 8000,
            },
          ],
        },
      },
    });
  });

  afterAll(async () => {
    await prisma.integrationEvent.deleteMany({ where: { hospitalId } });
    await prisma.paymentOut.deleteMany({ where: { hospitalId } });
    await prisma.party.deleteMany({ where: { hospitalId } });
    await prisma.task.deleteMany({ where: { hospitalId } });
    await prisma.user.deleteMany({ where: { hospitalId } });
    await cleanupHospitalFixture(hospitalId, fixture.plan.id);
  });

  // =========================================================================
  // COMMISSIONS SUBMODULE (Read-only, Statement, PDF, Share, Query)
  // =========================================================================
  describe('Commissions Submodule', () => {
    it('denies access to PRO user without commissions permission (403)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/commissions')
        .set('Authorization', `Bearer ${proToken}`);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('allows referral_coordinator to list commission statements with NMC statutory notice', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/commissions')
        .set('Authorization', `Bearer ${referralCoordToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.nmcNotice).toBeDefined();
      expect(res.body.data.nmcNotice).toContain('NMC');
      expect(Array.isArray(res.body.data.items)).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(3);
    });

    it('filters commission statements by status', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/commissions?status=approved')
        .set('Authorization', `Bearer ${referralCoordToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
      for (const item of res.body.data.items) {
        expect(item.status).toBe('approved');
      }
    });

    it('retrieves single commission statement details with lines and NMC notice', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/marketing/commissions/${approvedPayment.id}`)
        .set('Authorization', `Bearer ${referralCoordToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.nmcNotice).toBeDefined();
      expect(res.body.data.id).toBe(approvedPayment.id);
      expect(res.body.data.voucherNo).toBe(approvedPayment.voucherNo);
      expect(res.body.data.statement.lines).toHaveLength(2);
      expect(res.body.data.statement.lines[0].patient_initials).toBe('A.R.');
    });

    it('generates and streams PDF statement with application/pdf content type', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/marketing/commissions/${approvedPayment.id}/pdf`)
        .set('Authorization', `Bearer ${referralCoordToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toContain('.pdf');
      expect(Buffer.isBuffer(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(500);
    });

    it('rejects sharing an unapproved/draft statement (400 CANNOT_SHARE_UNAPPROVED)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/commissions/${draftPayment.id}/share`)
        .set('Authorization', `Bearer ${referralCoordToken}`)
        .send({
          channel: 'whatsapp',
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('CANNOT_SHARE_UNAPPROVED');
    });

    it('shares approved statement and records IT integration event', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/commissions/${approvedPayment.id}/share`)
        .set('Authorization', `Bearer ${referralCoordToken}`)
        .send({
          channel: 'email',
          recipient: 'partner@example.com',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.voucherNo).toBe(approvedPayment.voucherNo);

      // Verify integration event was recorded
      const event = await prisma.integrationEvent.findFirst({
        where: {
          hospitalId,
          reference: `statement:${approvedPayment.voucherNo}`,
        },
      });
      expect(event).toBeDefined();
      expect(event?.integration).toBe('email');
      expect(event?.event).toBe('delivered');
    });

    it('dispatches commission_query task to Accounts queue', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/commissions/${approvedPayment.id}/query`)
        .set('Authorization', `Bearer ${referralCoordToken}`)
        .send({
          notes: 'Discrepancy in patient encounter count for October batch',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.taskType).toBe('commission_query');

      // Verify task in database
      const createdTask = await prisma.task.findUnique({
        where: { id: res.body.data.id },
      });
      expect(createdTask).toBeDefined();
      expect(createdTask?.taskType).toBe('commission_query');
      expect(createdTask?.assignedRoleCode).toBe('accountant');
      expect(createdTask?.title).toContain(approvedPayment.voucherNo);
    });
  });

  // =========================================================================
  // CORPORATE TIE-UPS SUBMODULE (Prospects, Pipeline, Meetings, Agreement, Utilization)
  // =========================================================================
  describe('Corporate Tie-ups Submodule', () => {
    let createdCorporateId: string;

    it('creates a new corporate prospect with pipeline stage lead', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/marketing/corporate')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          name: 'Tech Mahindra Regional Branch',
          code: `CORP-${uniq().slice(-4).toUpperCase()}`,
          contactPerson: 'Sunil Verma (HR Head)',
          mobile: '9876543210',
          email: 'sunil.v@techm.com',
          employeesCount: 450,
          interest: ['Executive Health Checkup', 'Emergency OPD Coverage', 'Cashless IPD'],
          address: 'Mindspace Cyber City, Hyderabad',
          notes: 'Initial pitch call conducted by PRO',
          nextActionAt: new Date(Date.now() + 86400000).toISOString(),
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.partyType).toBe('corporate');
      expect(res.body.data.status).toBe('prospect');
      expect(res.body.data.attributes.pipeline.stage).toBe('lead');
      expect(res.body.data.attributes.pipeline.employees_count).toBe(450);

      createdCorporateId = res.body.data.id;
    });

    it('lists corporate tie-up accounts and filters by status prospect', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/marketing/corporate?status=prospect')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.items)).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);

      const found = res.body.data.items.find((c: any) => c.id === createdCorporateId);
      expect(found).toBeDefined();
      expect(found.stage).toBe('lead');
    });

    it('retrieves single corporate prospect details and pipeline history', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/marketing/corporate/${createdCorporateId}`)
        .set('Authorization', `Bearer ${proToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(createdCorporateId);
      expect(res.body.data.attributes.pipeline.stage).toBe('lead');
    });

    it('updates corporate details and advances pipeline stage to proposal_sent', async () => {
      const res = await request(app)
        .put(`/api/v1/hospital/marketing/corporate/${createdCorporateId}`)
        .set('Authorization', `Bearer ${proToken}`)
        .send({
          stage: 'proposal_sent',
          employeesCount: 500,
          notes: 'Shared tariff sheet and executive health plan',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.attributes.pipeline.stage).toBe('proposal_sent');
      expect(res.body.data.attributes.pipeline.employees_count).toBe(500);
    });

    it('records a meeting pitch interaction and updates next action date', async () => {
      const nextDate = new Date(Date.now() + 172800000).toISOString();
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/corporate/${createdCorporateId}/meetings`)
        .set('Authorization', `Bearer ${proToken}`)
        .send({
          meetingDate: new Date().toISOString(),
          discussionNotes: 'Presented corporate wellness packages to MD & HR Committee.',
          attendees: 'Sunil Verma, Priya Sharma (MD), PRO Rajesh',
          nextActionAt: nextDate,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.attributes.pipeline.next_action_at).toBe(nextDate);
      expect(res.body.data.attributes.pipeline.notes).toBeDefined();
      expect(res.body.data.attributes.pipeline.notes.some((n: any) => (typeof n === 'string' ? n : n.text).includes('Presented corporate wellness'))).toBe(true);
    });

    it('denies agreement signing to PRO user (403 sub-role check)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/corporate/${createdCorporateId}/agreement`)
        .set('Authorization', `Bearer ${proToken}`)
        .send({
          agreementDate: '2026-11-01',
          renewalDate: '2027-12-31',
          creditLimit: 500000,
          creditPeriodDays: 30,
        });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('allows marketing_manager to sign agreement, transitions status to active and dispatches corporate_setup task', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/marketing/corporate/${createdCorporateId}/agreement`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          agreementDate: '2026-11-01',
          renewalDate: '2027-12-31',
          creditLimit: 500000,
          creditPeriodDays: 30,
          notes: 'Signed 2-year MoU for all regional employees',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.party.status).toBe('active');
      expect(res.body.data.party.attributes.pipeline.stage).toBe('agreement_signed');
      expect(res.body.data.setupTask.id).toBeDefined();

      // Verify corporate_setup task in database for hospital_admin
      const setupTask = await prisma.task.findUnique({
        where: { id: res.body.data.setupTask.id },
      });
      expect(setupTask).toBeDefined();
      expect(setupTask?.taskType).toBe('corporate_setup');
      expect(setupTask?.assignedRoleCode).toBe('hospital_admin');
      expect(setupTask?.title).toContain('Tech Mahindra Regional Branch');
    });

    it('provides shielded corporate utilization metrics without clinical leakage', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/marketing/corporate/${createdCorporateId}/utilization`)
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.corporateId).toBe(createdCorporateId);
      expect(res.body.data.corporateName).toBe('Tech Mahindra Regional Branch');
      expect(res.body.data.metrics).toBeDefined();
      expect(res.body.data.metrics.totalEncounters).toBeDefined();
      expect(res.body.data.metrics.opdVisits).toBeDefined();
      expect(res.body.data.metrics.ipdAdmissions).toBeDefined();
      expect(res.body.data.metrics.surgeriesDone).toBeDefined();
      expect(res.body.data.metrics.totalBilled).toBeDefined();

      // Verify clinical privacy shielding: payload must NEVER contain diagnoses, prescriptions, lab results
      const resStr = JSON.stringify(res.body);
      expect(resStr).not.toContain('diagnosis');
      expect(resStr).not.toContain('prescription');
      expect(resStr).not.toContain('lab_results');
    });
  });
});
