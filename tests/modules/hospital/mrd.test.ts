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

describe('Hospital Medical Records (MRD) API (/api/v1/hospital/mrd)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let adminToken: string;
  let doctorUser: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'medical_records'],
    });

    const adminLogin = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    adminToken = adminLogin.body.data.accessToken;

    doctorUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        name: 'Dr. Anita Roy',
        email: `anita.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'doctor',
        passwordHash: fixture.adminUser.passwordHash,
        status: 'active',
        loginChannels: ['web'],
        profile: {
          clinical: {
            registration_no: `MCI-${uniq()}`,
            registration_expiry: '2028-12-31',
          },
        },
      },
    });
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('MRD Files, Deficiency Chasing & Restricted Access', () => {
    let testMrdId: string;
    let restrictedMrdId: string;
    let testCertId: string;
    let testReqId: string;

    it('POST /mrd creates discharge file check entry with MRD- prefix', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/mrd`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          entryType: 'file_check',
          data: {
            dischargeSummarySigned: true,
            otNoteSigned: false,
            consentFormArchived: true,
          },
          status: 'open',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.entryNo).toMatch(/^MRD-\d+/);
      expect(res.body.data.entryType).toBe('file_check');
      expect(res.body.data.status).toBe('open');

      testMrdId = res.body.data.id;
    });

    it('POST /mrd creates restricted file entry (MLC / VIP)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/mrd`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          entryType: 'mlc',
          restricted: true,
          data: {
            policeStation: 'City Central PS',
            firNumber: 'FIR/2026/884',
            confidentialNotes: 'High-profile accident case with ongoing investigation',
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.restricted).toBe(true);

      restrictedMrdId = res.body.data.id;
    });

    it('GET /mrd/:id masks sensitive data on restricted record when opened without reason', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/mrd/${restrictedMrdId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.data._restricted).toBe(true);
      expect(res.body.data.data.confidentialNotes).toBeUndefined();
    });

    it('POST /mrd/:id/open unmasks restricted record with audited justification reason', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/mrd/${restrictedMrdId}/open`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          reason: 'Authorized audit per official court subpoena summons received today',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.data.confidentialNotes).toBe('High-profile accident case with ongoing investigation');
      expect(res.body.data.data.firNumber).toBe('FIR/2026/884');
    });

    it('POST /mrd/:id/deficiency logs missing items and creates deficiency task in tasks table', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/mrd/${testMrdId}/deficiency`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          description: 'Pending surgeon signature on Post-Op anaesthesia recovery notes',
          assignedUserId: doctorUser.id,
          missingItems: ['anaesthesia_recovery_chart', 'surgeon_post_op_order'],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.entry.status).toBe('incomplete');
      expect(res.body.data.task.taskNo).toMatch(/^TSK-\d+/);
      expect(res.body.data.task.taskType).toBe('mrd_deficiency');
      expect(res.body.data.task.assignedUserId).toBe(doctorUser.id);
    });

    it('POST /mrd/:id/upload uploads scanned medical records file', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/mrd/${testMrdId}/upload`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Signed_Discharge_Summary.pdf',
          url: 'https://storage.local/mrd/discharge_001.pdf',
          documentType: 'discharge_summary',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.attachments)).toBe(true);
      expect(res.body.data.attachments.length).toBeGreaterThanOrEqual(1);
    });

    it('POST /mrd/:id/complete marks MRD file as complete', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/mrd/${testMrdId}/complete`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('complete');
    });

    it('POST /mrd/certificates issues a medical fitness certificate', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/mrd/certificates`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          kind: 'fitness',
          patientName: 'Sunil Gavaskar',
          issuedTo: 'State Sports Authority',
          details: { fitnessStatus: 'Fit for active sports competition' },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.entryNo).toMatch(/^MRD-\d+/);
      expect(res.body.data.status).toBe('issued');

      testCertId = res.body.data.id;
    });

    it('GET /mrd/certificates/:id/print prints formatted PDF certificate', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/mrd/certificates/${testCertId}/print`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('application/pdf');
    });

    it('POST /mrd/requests creates copy request and /release marks it released', async () => {
      const reqRes = await request(app)
        .post(`${HOSPITAL_API}/mrd/requests`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          requestedByType: 'insurer',
          requesterName: 'Star Health Claims Officer',
          patientName: 'Pooja Hegde',
          purpose: 'Reimbursement verification inquiry',
        });

      expect(reqRes.status).toBe(201);
      testReqId = reqRes.body.data.id;

      const relRes = await request(app)
        .post(`${HOSPITAL_API}/mrd/requests/${testReqId}/release`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          releasedTo: 'Star Health Claims Officer',
          approvalNote: 'Original ID verified, certified copy stamped and released',
          copiesCount: 1,
        });

      expect(relRes.status).toBe(200);
      expect(relRes.body.success).toBe(true);
      expect(relRes.body.data.status).toBe('released');
    });

    it('GET /mrd/registers/:kind/export exports statutory Excel register', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/mrd/registers/mlc/export`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml');
    });
  });
});
