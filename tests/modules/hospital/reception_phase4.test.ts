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

describe('Receptionist Portal Phase 4: Counter Cash Ledger (Module 6 & Rule 7)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let token: string;
  let counterLocation: any;
  let receptionistUser: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['dashboard', 'registration', 'billing'],
    });

    const loginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    token = loginRes.body.data.accessToken;

    // Create a physical counter location
    counterLocation = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'counter',
        code: `CNT-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'OPD Registration Counter 1',
        status: 'active',
      },
    });
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Ledger Shift Lifecycle', () => {
    let openLedgerId: string;

    it('opens a new shift cash ledger with opening balance and denominations', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/open`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          counterId: counterLocation.id,
          shiftName: 'Morning Shift',
          openingBalance: 2000,
          openingDenoms: { '500': 4 },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.status).toBe('open');
      expect(Number(res.body.data.openingBalance)).toBe(2000);
      openLedgerId = res.body.data.id;
    });

    it('rejects opening a duplicate ledger on the same counter while one is already open', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/open`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          counterId: counterLocation.id,
          shiftName: 'Morning Shift Duplicate',
          openingBalance: 1000,
        });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('LEDGER_ALREADY_OPEN');
    });

    it('returns current open ledger with live drawer balance calculation', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/cash-ledgers/current`)
        .query({ counterId: counterLocation.id })
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.ledger.id).toBe(openLedgerId);
      expect(res.body.data.liveSummary.openingBalance).toBe(2000);
      expect(res.body.data.liveSummary.expectedClosing).toBe(2000);
    });

    it('records petty cash expenditure and reflects in expected drawer balance', async () => {
      const pettyRes = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/${openLedgerId}/petty-cash`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          amount: 150,
          categoryCode: 'stationery',
          reason: 'Emergency register and token rolls',
          paidTo: 'Local Stationery Store',
          voucherNo: 'VCH-001',
        });

      expect(pettyRes.status).toBe(201);
      expect(pettyRes.body.success).toBe(true);
      expect(Number(pettyRes.body.data.amount)).toBe(150);
      expect(pettyRes.body.data.direction).toBe('out');

      // Verify live summary decreased by 150
      const currentRes = await request(app)
        .get(`${HOSPITAL_API}/reception/cash-ledgers/current`)
        .set('Authorization', `Bearer ${token}`);

      expect(currentRes.status).toBe(200);
      expect(currentRes.body.data.liveSummary.pettyExpenditures).toBe(150);
      expect(currentRes.body.data.liveSummary.expectedClosing).toBe(1850);
    });

    it('closes ledger with exact counted cash matching expected closing', async () => {
      const closeRes = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/${openLedgerId}/close`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          countedClosing: 1850,
          closingDenoms: { '500': 3, '200': 1, '100': 1, '50': 1 },
        });

      expect(closeRes.status).toBe(200);
      expect(closeRes.body.success).toBe(true);
      expect(closeRes.body.data.status).toBe('closed');
      expect(Number(closeRes.body.data.difference)).toBe(0);
      expect(closeRes.body.data.differenceApprovalId).toBeNull();
    });

    it('records shift cash handover to accounts', async () => {
      const handoverRes = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/${openLedgerId}/handover`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          toAccounts: 1850,
          floatKept: 0,
        });

      expect(handoverRes.status).toBe(200);
      expect(handoverRes.body.success).toBe(true);
      expect(handoverRes.body.data.status).toBe('handed_over');
    });

    it('returns formatted printable shift summary sheet', async () => {
      const printRes = await request(app)
        .get(`${HOSPITAL_API}/reception/cash-ledgers/${openLedgerId}/print`)
        .set('Authorization', `Bearer ${token}`);

      expect(printRes.status).toBe(200);
      expect(printRes.body.success).toBe(true);
      expect(printRes.body.data.hospitalName).toBe(fixture.hospital.name);
      expect(printRes.body.data.counterName).toBe(counterLocation.name);
      expect(printRes.body.data.openingBalance).toBe(2000);
      expect(printRes.body.data.countedClosing).toBe(1850);
      expect(printRes.body.data.pettyCashEntries.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Discrepancy & Approval Handling (Rule 7)', () => {
    it('creates an approval request when closing cash discrepancy exceeds allowed tolerance', async () => {
      // 1. Open second ledger
      const openRes = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/open`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          counterId: counterLocation.id,
          shiftName: 'Evening Shift',
          openingBalance: 1000,
          openingDenoms: { '500': 2 },
        });

      const secondLedgerId = openRes.body.data.id;

      // 2. Close with discrepancy of +₹200 (expected: 1000, counted: 1200)
      const closeRes = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/${secondLedgerId}/close`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          countedClosing: 1200,
          closingDenoms: { '500': 2, '200': 1 },
          differenceReason: 'Unaccounted cash surplus found in drawer',
        });

      expect(closeRes.status).toBe(200);
      expect(closeRes.body.success).toBe(true);
      expect(Number(closeRes.body.data.difference)).toBe(200);
      // Discrepancy > tolerance (50) -> creates an approval record
      expect(closeRes.body.data.differenceApprovalId).toBeDefined();

      const approval = await prisma.approval.findUnique({
        where: { id: closeRes.body.data.differenceApprovalId },
      });
      expect(approval).toBeDefined();
      expect(approval?.approvalType).toBe('cash_difference');
      expect(approval?.status).toBe('pending');
    });
  });
});
