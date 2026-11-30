import { Request, Response } from 'express';
import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import { DecimalHelper } from '../../../src/modules/hospital/accounts/common/decimalHelper';
import { getNextSequenceNumber } from '../../../src/modules/hospital/common/numbering';
import { FACTORY_HOSPITAL_DEFAULTS } from '../../../src/config/hospitalDefaults';
import {
  accountsAuthorize,
  AccountsSubRole,
} from '../../../src/modules/hospital/accounts/common/accountsAuthorize';
import {
  isMonthClosed,
  monthLockGuard,
} from '../../../src/modules/hospital/accounts/common/monthLockGuard';

describe('Accounts Portal - Phase 1 (Foundation, Schema, Access, Numbering & Decimal Helper)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd'],
    });
    hospitalId = fixture.hospital.id;
    adminUserId = fixture.adminUser.id;
  });

  afterAll(async () => {
    await cleanupHospitalFixture(fixture.hospital.id);
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. DECIMAL HELPER & ARITHMETIC TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('1. DecimalHelper Exact Money Arithmetic', () => {
    it('1.1 should correctly perform basic arithmetic without floating point inaccuracy', () => {
      // 0.1 + 0.2 in standard JS is 0.30000000000000004
      const sum = DecimalHelper.add(0.1, 0.2);
      expect(sum.toString()).toBe('0.3');
      expect(DecimalHelper.toNumber(sum)).toBe(0.3);

      const diff = DecimalHelper.sub(100.5, 25.25);
      expect(diff.toString()).toBe('75.25');

      const prod = DecimalHelper.mul(12.5, 4);
      expect(prod.toString()).toBe('50');

      const quotient = DecimalHelper.div(100, 3);
      expect(DecimalHelper.round(quotient).toString()).toBe('33.33');

      // Safe division by zero
      const divZero = DecimalHelper.div(100, 0);
      expect(divZero.toString()).toBe('0');
    });

    it('1.2 should correctly compute tax-inclusive GST breakdown', () => {
      // Gross 112 with 12% GST:
      // taxable = 112 / 1.12 = 100.00
      // totalGst = 12.00
      // cgst = 6.00, sgst = 6.00
      const res = DecimalHelper.calcTaxInclusiveGst(112, 12);
      expect(res.gross).toBe(112);
      expect(res.taxable).toBe(100);
      expect(res.cgst).toBe(6);
      expect(res.sgst).toBe(6);
      expect(res.totalGst).toBe(12);

      // Exempt / 0% GST
      const zeroGst = DecimalHelper.calcTaxInclusiveGst(500, 0);
      expect(zeroGst.taxable).toBe(500);
      expect(zeroGst.totalGst).toBe(0);
    });

    it('1.3 should correctly compute tax-exclusive GST breakdown', () => {
      // Base 1000 with 18% GST:
      // taxable = 1000
      // totalGst = 180
      // cgst = 90, sgst = 90
      // gross = 1180
      const res = DecimalHelper.calcTaxExclusiveGst(1000, 18);
      expect(res.taxable).toBe(1000);
      expect(res.totalGst).toBe(180);
      expect(res.cgst).toBe(90);
      expect(res.sgst).toBe(90);
      expect(res.gross).toBe(1180);
    });

    it('1.4 should correctly compute TDS deductions', () => {
      // Base 50,000 under Section 194J at 10%
      // gross = 50,000
      // tdsAmount = 5,000
      // net = 45,000
      const res = DecimalHelper.calcTds(50000, 10);
      expect(res.gross).toBe(50000);
      expect(res.tdsAmount).toBe(5000);
      expect(res.net).toBe(45000);

      // Base 10,000 under Section 194C at 2%
      const res194C = DecimalHelper.calcTds(10000, 2);
      expect(res194C.tdsAmount).toBe(200);
      expect(res194C.net).toBe(9800);
    });

    it('1.5 should evaluate comparison helpers accurately', () => {
      expect(DecimalHelper.isGreaterThan(100.01, 100)).toBe(true);
      expect(DecimalHelper.isGreaterThan(100, 100.01)).toBe(false);
      expect(DecimalHelper.isGreaterOrEqual(100, 100)).toBe(true);
      expect(DecimalHelper.isLessThan(50, 75)).toBe(true);
      expect(DecimalHelper.isEqual(25.5, '25.50')).toBe(true);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. NUMBERING SEQUENCE ENGINE TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('2. Atomic Sequence Numbering Generator', () => {
    it('2.1 should generate sequence numbers with correct prefix for accounts entities', async () => {
      const caseNo1 = await getNextSequenceNumber(hospitalId, 'payer_case');
      const caseNo2 = await getNextSequenceNumber(hospitalId, 'payer_case');
      expect(caseNo1).toMatch(/^CASE-/);
      expect(caseNo2).toMatch(/^CASE-/);
      expect(caseNo1).not.toBe(caseNo2);

      const invNo = await getNextSequenceNumber(hospitalId, 'payer_invoice');
      expect(invNo).toMatch(/^PINV-/);

      const vchNo = await getNextSequenceNumber(hospitalId, 'payment_out');
      expect(vchNo).toMatch(/^VCH-/);

      const pcvNo = await getNextSequenceNumber(hospitalId, 'petty_cash');
      expect(pcvNo).toMatch(/^PCV-/);

      const mlgNo = await getNextSequenceNumber(hospitalId, 'main_ledger');
      expect(mlgNo).toMatch(/^MLG-/);

      const bdsNo = await getNextSequenceNumber(hospitalId, 'bank_deposit');
      expect(bdsNo).toMatch(/^BDS-/);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. ACCOUNTS SETTINGS & CONFIGURATION DEFAULTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('3. Accounts Settings Configuration Defaults', () => {
    it('3.1 should contain all mandated statutory and operational keys in FACTORY_HOSPITAL_DEFAULTS.accounts', () => {
      const accountsCfg = FACTORY_HOSPITAL_DEFAULTS.accounts as any;
      expect(accountsCfg).toBeDefined();
      expect(accountsCfg.cash_payment_limit).toBe(10000);
      expect(accountsCfg.enhancement_alert_percent).toBe(80);
      expect(accountsCfg.awaiting_payer_alert_minutes).toBe(30);
      expect(accountsCfg.deposit_refund_alert_days).toBe(3);
      expect(accountsCfg.due_reminder_schedule).toEqual([7, 15, 30]);

      expect(accountsCfg.card_upi_settlement.card_expected_days).toBe(1);
      expect(accountsCfg.card_upi_settlement.card_mdr_percent).toBe(1.5);
      expect(accountsCfg.card_upi_settlement.upi_expected_days).toBe(1);
      expect(accountsCfg.card_upi_settlement.upi_mdr_percent).toBe(0.0);

      expect(Array.isArray(accountsCfg.bank_accounts)).toBe(true);
      expect(accountsCfg.bank_accounts.length).toBeGreaterThan(0);
      expect(accountsCfg.bank_accounts[0].code).toBe('HDFC_MAIN');

      expect(Array.isArray(accountsCfg.tds_sections)).toBe(true);
      const sections = accountsCfg.tds_sections.map((s: any) => s.section);
      expect(sections).toContain('194J');
      expect(sections).toContain('194C');
      expect(sections).toContain('194H');
      expect(sections).toContain('194I');

      expect(accountsCfg.payment_approval_limits.cashier).toBe(0);
      expect(accountsCfg.payment_approval_limits.billing_executive).toBe(2000);
      expect(accountsCfg.payment_approval_limits.finance_manager).toBe(50000);

      expect(accountsCfg.month_close_checklist_items).toContain('all_counters_received');
      expect(accountsCfg.month_close_checklist_items).toContain('all_bills_verified');
      expect(accountsCfg.month_close_checklist_items).toContain('bank_reconciled');
      expect(accountsCfg.export_format).toBe('tally_xml');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. SUB-ROLE ACCESS CONTROL TESTS (accountsAuthorize)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('4. Accounts Sub-Role Access Control (accountsAuthorize)', () => {
    let cashierUserId: string;
    let billingUserId: string;
    let insuranceUserId: string;
    let financeUserId: string;
    let doctorUserId: string;

    beforeAll(async () => {
      // Create user fixtures for different roles and sub-roles
      const cashier = await prisma.user.create({
        data: {
          hospitalId,
          email: `cashier_${uniq()}@hospital.com`,
          name: 'Test Cashier',
          role: 'accounts',
          subRole: 'cashier',
          mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
          passwordHash: 'dummyhash',
          status: 'active',
        },
      });
      cashierUserId = cashier.id;

      const billing = await prisma.user.create({
        data: {
          hospitalId,
          email: `billing_${uniq()}@hospital.com`,
          name: 'Test Billing Exec',
          role: 'accounts',
          subRole: 'billing_executive',
          mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
          passwordHash: 'dummyhash',
          status: 'active',
        },
      });
      billingUserId = billing.id;

      const insurance = await prisma.user.create({
        data: {
          hospitalId,
          email: `insurance_${uniq()}@hospital.com`,
          name: 'Test Insurance Desk',
          role: 'accounts',
          subRole: 'insurance_desk',
          mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
          passwordHash: 'dummyhash',
          status: 'active',
        },
      });
      insuranceUserId = insurance.id;

      const finance = await prisma.user.create({
        data: {
          hospitalId,
          email: `finance_${uniq()}@hospital.com`,
          name: 'Test Finance Manager',
          role: 'accounts',
          subRole: 'finance_manager',
          mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
          passwordHash: 'dummyhash',
          status: 'active',
        },
      });
      financeUserId = finance.id;

      const doctor = await prisma.user.create({
        data: {
          hospitalId,
          email: `doctor_${uniq()}@hospital.com`,
          name: 'Dr. John Doe',
          role: 'doctor',
          subRole: 'consultant',
          mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
          passwordHash: 'dummyhash',
          status: 'active',
        },
      });
      doctorUserId = doctor.id;
    });

    function mockReqRes(userId: string | undefined, hospId: string | undefined) {
      const req = {
        hospitalId: hospId,
        hospitalUser: userId ? { sub: userId } : undefined,
        user: userId ? { sub: userId, hospitalId: hospId } : undefined,
      } as unknown as Request;

      let statusCode = 200;
      let jsonPayload: any = null;
      let nextCalled = false;

      const res = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(data: any) {
          jsonPayload = data;
          return this;
        },
      } as unknown as Response;

      const next = () => {
        nextCalled = true;
      };

      return { req, res, next, getResult: () => ({ statusCode, jsonPayload, nextCalled }) };
    }

    it('4.1 should reject unauthenticated requests with 401', async () => {
      const middleware = accountsAuthorize(['cashier']);
      const { req, res, next, getResult } = mockReqRes(undefined, hospitalId);

      await middleware(req, res, next);
      const { statusCode, jsonPayload, nextCalled } = getResult();
      expect(nextCalled).toBe(false);
      expect(statusCode).toBe(401);
      expect(jsonPayload.code).toBe('UNAUTHENTICATED');
    });

    it('4.2 should allow Hospital Admin without sub-role restrictions', async () => {
      const middleware = accountsAuthorize(['cashier']);
      const { req, res, next, getResult } = mockReqRes(adminUserId, hospitalId);

      await middleware(req, res, next);
      const { nextCalled } = getResult();
      expect(nextCalled).toBe(true);
    });

    it('4.3 should allow Finance Manager universally across all accounts operations', async () => {
      // Protected for cashier only, but finance_manager has universal accounts clearance
      const middleware = accountsAuthorize(['cashier']);
      const { req, res, next, getResult } = mockReqRes(financeUserId, hospitalId);

      await middleware(req, res, next);
      const { nextCalled } = getResult();
      expect(nextCalled).toBe(true);
    });

    it('4.4 should allow Cashier for cashier-scoped operations and forbid others', async () => {
      const middleware = accountsAuthorize(['cashier']);

      // Cashier -> allowed
      const c = mockReqRes(cashierUserId, hospitalId);
      await middleware(c.req, c.res, c.next);
      expect(c.getResult().nextCalled).toBe(true);

      // Billing Executive -> forbidden
      const b = mockReqRes(billingUserId, hospitalId);
      await middleware(b.req, b.res, b.next);
      expect(b.getResult().nextCalled).toBe(false);
      expect(b.getResult().statusCode).toBe(403);
      expect(b.getResult().jsonPayload.code).toBe('FORBIDDEN');
    });

    it('4.5 should allow Billing Executive for verification operations and forbid non-billing staff', async () => {
      const middleware = accountsAuthorize(['billing_executive']);

      // Billing Executive -> allowed
      const b = mockReqRes(billingUserId, hospitalId);
      await middleware(b.req, b.res, b.next);
      expect(b.getResult().nextCalled).toBe(true);

      // Cashier -> forbidden
      const c = mockReqRes(cashierUserId, hospitalId);
      await middleware(c.req, c.res, c.next);
      expect(c.getResult().nextCalled).toBe(false);
      expect(c.getResult().statusCode).toBe(403);
    });

    it('4.6 should reject non-accounts staff (e.g. doctors) with 403', async () => {
      const middleware = accountsAuthorize();
      const d = mockReqRes(doctorUserId, hospitalId);

      await middleware(d.req, d.res, d.next);
      expect(d.getResult().nextCalled).toBe(false);
      expect(d.getResult().statusCode).toBe(403);
      expect(d.getResult().jsonPayload.message).toContain('Access restricted to Accounts staff');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. MONTH LOCK GUARD & HELPER TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('5. Fiscal Month Lock (isMonthClosed & monthLockGuard)', () => {
    const testClosedMonth = new Date('2026-03-01T00:00:00.000Z');

    beforeAll(async () => {
      // Create a test closed month record in account_closes
      await prisma.accountClose.create({
        data: {
          hospitalId,
          month: testClosedMonth,
          checklist: { all_verified: true },
          summary: { closed_balance: 100000 },
          closedBy: adminUserId,
        },
      });
    });

    it('5.1 isMonthClosed should return true for closed month and false for open month', async () => {
      // 2026-03-15 falls in closed month 2026-03
      const closed = await isMonthClosed(hospitalId, '2026-03-15');
      expect(closed).toBe(true);

      // 2026-04-15 falls in open month 2026-04
      const open = await isMonthClosed(hospitalId, '2026-04-15');
      expect(open).toBe(false);
    });

    it('5.2 monthLockGuard should reject mutations with business_date in closed month with 409', async () => {
      const guard = monthLockGuard();

      const req = {
        hospitalId,
        body: { businessDate: '2026-03-20' },
      } as unknown as Request;

      let statusCode = 200;
      let jsonPayload: any = null;
      let nextCalled = false;

      const res = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(data: any) {
          jsonPayload = data;
          return this;
        },
      } as unknown as Response;

      const next = () => {
        nextCalled = true;
      };

      await guard(req, res, next);
      expect(nextCalled).toBe(false);
      expect(statusCode).toBe(409);
      expect(jsonPayload.code).toBe('MONTH_CLOSED');
    });

    it('5.3 monthLockGuard should pass through for open month date', async () => {
      const guard = monthLockGuard();

      const req = {
        hospitalId,
        body: { businessDate: '2026-04-20' },
      } as unknown as Request;

      let nextCalled = false;
      const res = {} as Response;
      const next = () => {
        nextCalled = true;
      };

      await guard(req, res, next);
      expect(nextCalled).toBe(true);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 6. STRICT 5-TABLE SCHEMA INTEGRITY
  // ─────────────────────────────────────────────────────────────────────────────
  describe('6. Schema Integrity & 5 New Tables', () => {
    it('6.1 should verify all 5 new tables exist and can be queried via Prisma', async () => {
      // 1. PayerCase
      const casesCount = await prisma.payerCase.count({ where: { hospitalId } });
      expect(typeof casesCount).toBe('number');

      // 2. PayerInvoice
      const invCount = await prisma.payerInvoice.count({ where: { hospitalId } });
      expect(typeof invCount).toBe('number');

      // 3. PaymentOut
      const poCount = await prisma.paymentOut.count({ where: { hospitalId } });
      expect(typeof poCount).toBe('number');

      // 4. BankItem
      const biCount = await prisma.bankItem.count({ where: { hospitalId } });
      expect(typeof biCount).toBe('number');

      // 5. AccountClose
      const acCount = await prisma.accountClose.count({ where: { hospitalId } });
      expect(typeof acCount).toBe('number');
    });

    it('6.2 should verify real columns on Encounter and Bill', async () => {
      const patient = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-FND-${uniq()}`,
          title: 'Mr',
          fullName: 'Test Patient',
          gender: 'male',
          mobile: '9876543210',
        },
      });

      // Encounter real columns: payer_type, payer_status, approved_amount
      const enc = await prisma.encounter.create({
        data: {
          hospitalId,
          patientId: patient.id,
          encounterNo: `ENC-FND-${uniq()}`,
          encounterType: 'opd',
          payerType: 'insurance',
          payerStatus: 'pending',
          approvedAmount: 50000,
          status: 'open',
        },
      });
      expect(enc.payerType).toBe('insurance');
      expect(enc.payerStatus).toBe('pending');
      expect(Number(enc.approvedAmount)).toBe(50000);

      // Bill real column: verification_status
      const bill = await prisma.bill.create({
        data: {
          hospitalId,
          patientId: patient.id,
          billNo: `BILL-FND-${uniq()}`,
          billType: 'opd',
          encounterId: enc.id,
          totals: { gross: 1000, net: 1000, paid: 1000, balance: 0 },
          verificationStatus: 'verified',
          payerType: 'insurance',
          status: 'paid',
        },
      });
      expect(bill.verificationStatus).toBe('verified');
      expect(bill.payerType).toBe('insurance');
    });
  });
});
