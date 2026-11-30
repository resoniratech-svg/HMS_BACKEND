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

describe('Hospital Approvals API (/api/v1/hospital/approvals)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let adminToken: string;
  let staffToken: string;
  let staffUser: any;
  let delegateUser: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'approvals'],
    });

    const adminLogin = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    adminToken = adminLogin.body.data.accessToken;

    // Create staff member (cashier/receptionist) to test separation of duties
    const recepRole = await prisma.role.findFirst({
      where: { hospitalId: fixture.hospital.id, baseRoleCode: 'receptionist' },
    });

    staffUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        name: 'Sunita Rao',
        email: `sunita.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'receptionist',
        roleId: recepRole?.id ?? null,
        passwordHash: fixture.adminUser.passwordHash,
        status: 'active',
        loginChannels: ['web'],
        extraAccess: { approvals: ['create', 'view'] },
      },
    });

    const staffLogin = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: staffUser.email, password: PASSWORD });
    staffToken = staffLogin.body.data.accessToken;

    // Create second admin/supervisor user for delegation testing
    delegateUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        name: 'Manager on Duty',
        email: `mod.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'hospital_admin',
        roleId: fixture.adminRole?.id ?? null,
        passwordHash: fixture.adminUser.passwordHash,
        status: 'active',
        loginChannels: ['web'],
      },
    });
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Approval Requests & Numbering', () => {
    let testApprovalId: string;

    it('POST /approvals submits a discount approval request with generated number', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/approvals`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          approvalType: 'discount',
          sourceType: 'bill',
          amount: 500,
          reason: 'Senior citizen compassionate discount concession',
          payload: { billTotal: 3500, patientUhid: 'UHID-000123' },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.approvalNo).toMatch(/^APP-\d+/);
      expect(res.body.data.status).toBe('pending');
      expect(Number(res.body.data.amount)).toBe(500);
      testApprovalId = res.body.data.id;
    });

    it('GET /approvals lists pending approval requests', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/approvals?status=pending`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.items)).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);

      const found = res.body.data.items.find((a: any) => a.id === testApprovalId);
      expect(found).toBeDefined();
      expect(found.requester.name).toBe('Sunita Rao');
    });

    it('GET /approvals/:id retrieves detailed approval record', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/approvals/${testApprovalId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(testApprovalId);
      expect(res.body.data.requester).toBeDefined();
    });

    it('POST /approvals/:id/decide rejects self-approval by requester', async () => {
      // Submit an approval request as admin
      const adminReq = await request(app)
        .post(`${HOSPITAL_API}/approvals`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          approvalType: 'discount',
          sourceType: 'bill',
          amount: 250,
          reason: 'Discount request submitted by administrator',
        });

      // Admin has approve permissions, but cannot approve their own request
      const res = await request(app)
        .post(`${HOSPITAL_API}/approvals/${adminReq.body.data.id}/decide`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          decision: 'approve',
          comment: 'Self approved',
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('CANNOT_SELF_APPROVE');
    });

    it('POST /approvals/:id/decide allows administrator to approve request', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/approvals/${testApprovalId}/decide`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          decision: 'approve',
          comment: 'Approved as per senior citizen tariff guideline',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('approved');
      expect(res.body.data.decisionComment).toBe('Approved as per senior citizen tariff guideline');
      expect(res.body.data.decider).toBeDefined();
    });

    it('POST /approvals/:id/decide returns 409 if already decided', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/approvals/${testApprovalId}/decide`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          decision: 'reject',
          comment: 'Trying to reject already approved',
        });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('ALREADY_DECIDED');
    });
  });

  describe('Rejection & Delegation Workflows', () => {
    let delegatedApprovalId: string;

    it('POST /approvals submits refund request and administrator rejects it', async () => {
      const createRes = await request(app)
        .post(`${HOSPITAL_API}/approvals`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          approvalType: 'refund',
          sourceType: 'refund',
          amount: 1200,
          reason: 'Excess deposit refund request after discharge',
        });

      const res = await request(app)
        .post(`${HOSPITAL_API}/approvals/${createRes.body.data.id}/decide`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          decision: 'reject',
          comment: 'Pending final pharmacy clearance verification',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('rejected');
    });

    it('POST /approvals/:id/delegate assigns pending approval to another user', async () => {
      const createRes = await request(app)
        .post(`${HOSPITAL_API}/approvals`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          approvalType: 'credit_discharge',
          sourceType: 'ipd_admission',
          amount: 25000,
          reason: 'Corporate TPA pre-authorization letter pending final sanction',
        });
      delegatedApprovalId = createRes.body.data.id;

      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + 2);

      const res = await request(app)
        .post(`${HOSPITAL_API}/approvals/${delegatedApprovalId}/delegate`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          delegatedTo: delegateUser.id,
          delegatedUntil: futureDate.toISOString(),
          reason: 'Administrator on leave; delegated to MOD',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.delegatedTo).toBe(delegateUser.id);
      expect(res.body.data.delegatee.name).toBe('Manager on Duty');
    });

    it('GET /approvals/delegations returns approvals assigned to the user', async () => {
      const modLogin = await request(app)
        .post(`${HOSPITAL_API}/auth/login`)
        .send({ emailOrMobile: delegateUser.email, password: PASSWORD });

      const res = await request(app)
        .get(`${HOSPITAL_API}/approvals/delegations`)
        .set('Authorization', `Bearer ${modLogin.body.data.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.some((a: any) => a.id === delegatedApprovalId)).toBe(true);
    });

    it('GET /approvals/summary returns approval inbox aggregate statistics', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/approvals/summary`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.approved).toBeGreaterThanOrEqual(1);
      expect(res.body.data.rejected).toBeGreaterThanOrEqual(1);
      expect(res.body.data.pending).toBeGreaterThanOrEqual(1);
    });
  });
});
