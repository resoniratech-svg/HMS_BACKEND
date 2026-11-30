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
import { hashPassword } from '../../../src/utils/crypto';

describe('Receptionist Module 6 Edge Cases: Counter Cash Drawer, Petty Cash & Shift Discrepancies', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let token1: string;
  let token2: string;
  let receptionist1: any;
  let receptionist2: any;
  let counterLocation: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['dashboard', 'registration', 'billing'],
    });

    const role = await prisma.role.findFirst({
      where: {
        hospitalId: fixture.hospital.id,
        OR: [{ code: 'receptionist' }, { baseRoleCode: 'receptionist' }],
      },
    });

    receptionist1 = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        name: 'Drawer Receptionist 1',
        email: `recep.draw1.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'receptionist',
        roleId: role?.id ?? null,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
      },
    });

    receptionist2 = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        name: 'Drawer Receptionist 2',
        email: `recep.draw2.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'receptionist',
        roleId: role?.id ?? null,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
      },
    });

    const loginRes1 = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: receptionist1.email, password: PASSWORD });
    token1 = loginRes1.body.data.accessToken;

    const loginRes2 = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: receptionist2.email, password: PASSWORD });
    token2 = loginRes2.body.data.accessToken;

    counterLocation = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'counter',
        code: `CNT-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Main Emergency Cash Desk',
        status: 'active',
      },
    });
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Current Drawer Status when None is Open', () => {
    it('returns null ledger when no shift is currently open for counter', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/cash-ledgers/current`)
        .query({ counterId: counterLocation.id })
        .set('Authorization', `Bearer ${token1}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeNull();
    });
  });

  describe('Validation & Edge Cases on Drawer Opening', () => {
    it('rejects opening a ledger with negative opening balance', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/open`)
        .set('Authorization', `Bearer ${token1}`)
        .send({
          counterId: counterLocation.id,
          shiftName: 'Negative Shift',
          openingBalance: -500,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('rejects opening a ledger with non-existent counter ID', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/open`)
        .set('Authorization', `Bearer ${token1}`)
        .send({
          counterId: '00000000-0000-0000-0000-000000000000',
          shiftName: 'Ghost Shift',
          openingBalance: 1000,
        });

      expect([400, 404, 500]).toContain(res.status);
      expect(res.body.success).toBe(false);
    });
  });

  describe('Shift Drawer Lifecycle & Discrepancies (Rule 7)', () => {
    let ledgerId: string;

    it('successfully opens shift ledger with denomination breakdown', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/open`)
        .set('Authorization', `Bearer ${token1}`)
        .send({
          counterId: counterLocation.id,
          shiftName: 'Morning Peak Shift',
          openingBalance: 2500,
          openingDenoms: { '500': 5 },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('open');
      expect(Number(res.body.data.openingBalance)).toBe(2500);
      ledgerId = res.body.data.id;
    });

    it('blocks opening another ledger on same counter while one is active (409 Conflict)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/open`)
        .set('Authorization', `Bearer ${token1}`)
        .send({
          counterId: counterLocation.id,
          shiftName: 'Duplicate Shift',
          openingBalance: 1000,
        });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('LEDGER_ALREADY_OPEN');
    });

    it('rejects shift handover before the ledger is closed', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/${ledgerId}/handover`)
        .set('Authorization', `Bearer ${token1}`)
        .send({
          toAccounts: 2000,
          floatKept: 500,
        });

      expect([400, 404]).toContain(res.status);
      expect(res.body.success).toBe(false);
    });

    it('records petty cash expenditure and verifies live drawer deductions', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/${ledgerId}/petty-cash`)
        .set('Authorization', `Bearer ${token1}`)
        .send({
          amount: 250,
          categoryCode: 'refreshments',
          reason: 'Emergency shift supplies',
          paidTo: 'Local Vendor',
          voucherNo: 'VCH-999',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);

      // Verify current live summary
      const currentRes = await request(app)
        .get(`${HOSPITAL_API}/reception/cash-ledgers/current`)
        .set('Authorization', `Bearer ${token1}`);

      expect(currentRes.status).toBe(200);
      expect(currentRes.body.data.liveSummary.pettyExpenditures).toBe(250);
      expect(currentRes.body.data.liveSummary.expectedClosing).toBe(2250); // 2500 - 250
    });

    it('closes ledger with discrepancy and creates an approval record (Rule 7)', async () => {
      // Expected closing is 2250, counted closing is 2000 (-250 shortage)
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/${ledgerId}/close`)
        .set('Authorization', `Bearer ${token1}`)
        .send({
          countedClosing: 2000,
          closingDenoms: { '500': 4 },
          differenceReason: 'Cash shortage due to uncollected change',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('closed');
      expect(Number(res.body.data.difference)).toBe(-250);
      expect(res.body.data.differenceApprovalId).toBeDefined();

      const approval = await prisma.approval.findUnique({
        where: { id: res.body.data.differenceApprovalId },
      });
      expect(approval).toBeDefined();
      expect(approval?.approvalType).toBe('cash_difference');
      expect(approval?.status).toBe('pending');
    });

    it('rejects recording petty cash on an already closed ledger', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/${ledgerId}/petty-cash`)
        .set('Authorization', `Bearer ${token1}`)
        .send({
          amount: 50,
          categoryCode: 'stationery',
          reason: 'Late voucher',
        });

      expect([400, 404]).toContain(res.status);
      expect(res.body.success).toBe(false);
    });

    it('performs handover after shift is closed', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/${ledgerId}/handover`)
        .set('Authorization', `Bearer ${token1}`)
        .send({
          toAccounts: 1500,
          floatKept: 500,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('handed_over');
    });
  });
});
