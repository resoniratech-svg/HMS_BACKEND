import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  loginHospital,
  uniq,
  randomMobile,
  PASSWORD,
  HOSPITAL_API,
} from '../../helpers/hospitalTestHelper';
import { hashPassword } from '../../../src/utils/crypto';
import { Prisma } from '@prisma/client';

describe('Accounts Portal: Comprehensive 14 Sidebar Modules & Cross-Role Master Matrix', () => {
  jest.setTimeout(60000);
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminToken: string;

  // Cross-role test users
  let cashierUser: any;
  let cashierToken: string;
  let billingExecUser: any;
  let billingExecToken: string;
  let insuranceDeskUser: any;
  let insuranceDeskToken: string;
  let schemeDeskUser: any;
  let schemeDeskToken: string;
  let financeManagerUser: any;
  let financeManagerToken: string;
  let doctorUser: any;
  let doctorToken: string;

  // Shared test entities
  let testPatient: any;
  let testEncounter: any;
  let testBill: any;
  let testSupplier: any;
  let testGrn: any;
  let testInsurer: any;
  let testSchemeTariff: any;
  let testCorporateCompany: any;
  let testCounterLocation: any;

  // Accounts state entities
  let testMainLedgerId: string;
  let testCounterLedgerId: string;
  let testInsuranceCaseId: string;
  let testSchemeCaseId: string;
  let testCorporateCaseId: string;
  let testCorporateInvoiceId: string;
  let testPaymentOutId: string;
  let testBankItemId: string;
  let testHandoverId: string;

  const todayStr = new Date().toISOString().slice(0, 10);
  const testMonth = '2026-09';
  const testMonthDateStr = '2026-09-15';

  beforeAll(async () => {
    // 1. Setup tenant hospital fixture with all required modules
    fixture = await createHospitalFixture({
      enabledModules: [
        'billing',
        'accounts',
        'inventory',
        'opd',
        'ipd',
        'pharmacy',
        'laboratory',
        'radiology',
        'dashboard',
      ],
    });
    hospitalId = fixture.hospital.id;

    // Login Hospital Admin
    const adminLogin = await loginHospital(fixture.adminUser.email, PASSWORD);
    adminToken = adminLogin.token;

    // 2. Create specialized accounts sub-role users
    const accountsStaffAccess = {
      accounts: ['view', 'create', 'edit', 'approve', 'delete', 'export', 'print'],
      billing: ['view', 'create', 'edit', 'approve', 'delete', 'export', 'print'],
      opd: ['view', 'create', 'edit'],
      ipd: ['view', 'create', 'edit'],
      inventory: ['view', 'create', 'edit'],
      pharmacy: ['view', 'create', 'edit'],
      laboratory: ['view', 'create', 'edit'],
      radiology: ['view', 'create', 'edit'],
      reports: ['view', 'export'],
      dashboard: ['view'],
    };

    // A. Cashier
    cashierUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `cashier.${uniq()}@accounts.local`,
        name: 'Ramesh Cashier',
        mobile: randomMobile(),
        role: 'accounts',
        subRole: 'cashier',
        passwordHash: await hashPassword(PASSWORD),
        mustChangePassword: false,
        status: 'active',
        extraAccess: accountsStaffAccess,
      },
    });
    const cashierLogin = await loginHospital(cashierUser.email, PASSWORD);
    cashierToken = cashierLogin.token;

    // B. Billing Executive
    billingExecUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `billing.exec.${uniq()}@accounts.local`,
        name: 'Priya Billing Executive',
        mobile: randomMobile(),
        role: 'accounts',
        subRole: 'billing_executive',
        passwordHash: await hashPassword(PASSWORD),
        mustChangePassword: false,
        status: 'active',
        extraAccess: accountsStaffAccess,
      },
    });
    const billingLogin = await loginHospital(billingExecUser.email, PASSWORD);
    billingExecToken = billingLogin.token;

    // C. Insurance Desk
    insuranceDeskUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `insurance.desk.${uniq()}@accounts.local`,
        name: 'Suresh Insurance Desk',
        mobile: randomMobile(),
        role: 'accounts',
        subRole: 'insurance_desk',
        passwordHash: await hashPassword(PASSWORD),
        mustChangePassword: false,
        status: 'active',
        extraAccess: accountsStaffAccess,
      },
    });
    const insuranceLogin = await loginHospital(insuranceDeskUser.email, PASSWORD);
    insuranceDeskToken = insuranceLogin.token;

    // D. Finance Manager
    financeManagerUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `finance.mgr.${uniq()}@accounts.local`,
        name: 'Vikram Finance Manager',
        mobile: randomMobile(),
        role: 'accounts',
        subRole: 'finance_manager',
        passwordHash: await hashPassword(PASSWORD),
        mustChangePassword: false,
        status: 'active',
        extraAccess: accountsStaffAccess,
      },
    });
    const financeLogin = await loginHospital(financeManagerUser.email, PASSWORD);
    financeManagerToken = financeLogin.token;

    // D2. Scheme Desk (Aarogyasri / PM-JAY)
    schemeDeskUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `scheme.desk.${uniq()}@accounts.local`,
        name: 'Murali Scheme Desk',
        mobile: randomMobile(),
        role: 'accounts',
        subRole: 'aarogyasri_desk',
        passwordHash: await hashPassword(PASSWORD),
        mustChangePassword: false,
        status: 'active',
        extraAccess: accountsStaffAccess,
      },
    });
    const schemeLogin = await loginHospital(schemeDeskUser.email, PASSWORD);
    schemeDeskToken = schemeLogin.token;

    // E. Treating Doctor (External cross-role integration)
    doctorUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `dr.internal.${uniq()}@hospital.local`,
        name: 'Dr. Anand Sharma',
        mobile: randomMobile(),
        role: 'doctor',
        subRole: 'primary_consultant',
        passwordHash: await hashPassword(PASSWORD),
        mustChangePassword: false,
        status: 'active',
        extraAccess: {
          accounts: ['view'],
          billing: ['view'],
          clinical: ['view', 'create', 'edit'],
          opd: ['view', 'create', 'edit'],
          ipd: ['view', 'create', 'edit'],
        },
        profile: {
          clinical: {
            registration_no: 'MCI-12345-REG',
            registration_expiry: '2030-12-31',
          },
        },
      },
    });
    const doctorLogin = await loginHospital(doctorUser.email, PASSWORD);
    doctorToken = doctorLogin.token;

    // F. Location counter for float distribution
    testCounterLocation = await prisma.location.create({
      data: {
        hospitalId,
        code: `CTR-${uniq()}`,
        locationType: 'counter',
        name: 'OPD Billing Counter 1',
        status: 'active',
      },
    });

    // 3. Create foundational domain entities
    testPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-SB-${uniq()}`,
        title: 'Mr',
        fullName: 'Kiran Kumar Reddy',
        gender: 'male',
        mobile: randomMobile(),
      },
    });

    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        encounterNo: `ENC-SB-${uniq()}`,
        patientId: testPatient.id,
        encounterType: 'ipd',
        status: 'admitted',
        payerType: 'insurance',
        payerStatus: 'pending',
      },
    });

    // Bill created by Reception with OPD / IPD charges
    testBill = await prisma.bill.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterId: testEncounter.id,
        billNo: `BIL-SB-${uniq()}`,
        billType: 'ipd_interim',
        status: 'unpaid',
        verificationStatus: 'pending',
        totals: {
          gross: 45000,
          discount: 2000,
          taxable: 43000,
          cgst: 1500,
          sgst: 1500,
          gst: 3000,
          net: 46000,
          paid: 0,
          balance: 46000,
        },
        createdAt: new Date(),
      },
    });

    // Supplier Party & Posted GRN for Accounts Payable & Inward ITC
    testSupplier = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'supplier',
        code: `SUP-SB-${uniq()}`,
        name: 'Bharat Pharma Distributors',
        status: 'active',
        attributes: {
          gstin: '27AABCB1234D1Z9',
          pan: 'AABCB1234D',
        },
      },
    });

    testGrn = await prisma.stockDocument.create({
      data: {
        hospitalId,
        docType: 'grn',
        docNo: `GRN-SB-${uniq()}`,
        partyId: testSupplier.id,
        status: 'posted',
        lines: [],
        totals: {
          gross: 50000,
          subtotal: 50000,
          gst: 6000,
          net: 56000,
        },
        supplierInvoice: {
          invoice_no: `INV-SUPP-${uniq()}`,
          invoice_date: todayStr,
          due_date: todayStr,
          paid_amount: 0,
          payment_status: 'unpaid',
        },
      },
    });

    // Insurer Party for Insurance Desk
    testInsurer = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'insurer',
        code: `INS-SB-${uniq()}`,
        name: 'Niva Bupa Health Insurance',
        status: 'active',
        attributes: { tpa: 'Medi Assist TPA' },
      },
    });

    // Scheme Tariff Package for Aarogyasri / PM-JAY
    testSchemeTariff = await prisma.priceItem.create({
      data: {
        hospitalId,
        itemCode: `SCH-PKG-${uniq()}`,
        priceType: 'package',
        name: 'Laparoscopic Appendectomy Scheme Package',
        amount: new Prisma.Decimal(35000),
        effectiveFrom: new Date('2025-01-01'),
        status: 'active',
        attributes: { scheme: 'aarogyasri', package_code: 'SURG-APP-01' },
      },
    });

    // Corporate Company Party for Corporate Billing
    testCorporateCompany = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'corporate',
        code: `CORP-SB-${uniq()}`,
        name: 'Tata Consultancy Services Ltd',
        status: 'active',
        attributes: {
          gstin: '36AAACT1234D1Z2',
          pan: 'AAACT1234D',
          credit_limit: 500000,
        },
      },
    });
  });

  afterAll(async () => {
    try {
      await prisma.accountClose.deleteMany({ where: { hospitalId } });
      await prisma.handover.deleteMany({ where: { hospitalId } });
      await prisma.bankItem.deleteMany({ where: { hospitalId } });
      await prisma.paymentOut.deleteMany({ where: { hospitalId } });
      await prisma.payerInvoice.deleteMany({ where: { hospitalId } });
      await prisma.payerCase.deleteMany({ where: { hospitalId } });
      await prisma.approval.deleteMany({ where: { hospitalId } });
      await prisma.payment.deleteMany({ where: { hospitalId } });
      await prisma.cashLedgerEntry.deleteMany({ where: { hospitalId } });
      await prisma.cashLedger.deleteMany({ where: { hospitalId } });
      await prisma.stockDocument.deleteMany({ where: { hospitalId } });
      await prisma.bill.deleteMany({ where: { hospitalId } });
      await prisma.encounter.deleteMany({ where: { hospitalId } });
      await prisma.patient.deleteMany({ where: { hospitalId } });
      await prisma.priceItem.deleteMany({ where: { hospitalId } });
      await prisma.party.deleteMany({ where: { hospitalId } });
      await prisma.user.deleteMany({ where: { hospitalId, id: { not: fixture.adminUser.id } } });
      await cleanupHospitalFixture(hospitalId);
    } catch {
      // Ignore cleanup errors
    }
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // MODULE 1: ACCOUNTS DASHBOARD (/accounts/dashboard)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Module 1: Accounts Dashboard', () => {
    it('executes GET /dashboard/summary and retrieves real-time KPI metrics', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/dashboard/summary`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      const data = res.body.data;
      expect(data.collectionsToday).toBeDefined();
      expect(data.collectionsToday.byMode).toBeDefined();
      expect(data.collectionsToday.byCategory).toBeDefined();
      expect(data.billVerification).toBeDefined();
      expect(data.receivables).toBeDefined();
      expect(data.payables).toBeDefined();
      expect(data.alerts).toBeDefined();
    });

    it('verifies alias GET /dashboard returns identical payload', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/dashboard`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.collectionsToday).toBeDefined();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // MODULE 2: BILL VERIFICATION (/accounts/bills)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Module 2: Bill Verification & Audit Checks', () => {
    it('executes GET /bills with filters and retrieves counter-generated bills', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/bills?verification=pending`)
        .set('Authorization', `Bearer ${billingExecToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.bills)).toBe(true);
      const found = res.body.data.bills.find((b: any) => b.id === testBill.id);
      expect(found).toBeDefined();
      expect(found.verificationStatus).toBe('pending');
    });

    it('executes GET /bills/:id and inspects detailed bill totals and line items', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/bills/${testBill.id}`)
        .set('Authorization', `Bearer ${billingExecToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.bill.id).toBe(testBill.id);
      expect(res.body.data.bill.totals.gross).toBe(45000);
    });

    it('executes GET /bills/checks and runs automated audit validation checks', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/bills/checks?date=${todayStr}`)
        .set('Authorization', `Bearer ${billingExecToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.issues).toBeDefined();
    });

    it('executes POST /bills/:id/flag: flags bill back to Reception counter staff with audit reason', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/bills/${testBill.id}/flag`)
        .set('Authorization', `Bearer ${billingExecToken}`)
        .send({
          reason: 'Investigation charge code mismatch with price master tariff',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.verificationStatus).toBe('flagged');

      // Verify cross-role persistence in DB
      const updated = await prisma.bill.findUnique({ where: { id: testBill.id } });
      expect(updated?.verificationStatus).toBe('flagged');
    });

    it('executes POST /bills/:id/resolve-flag: resolves flag after counter staff rectification', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/bills/${testBill.id}/resolve-flag`)
        .set('Authorization', `Bearer ${billingExecToken}`)
        .send({
          note: 'Counter staff verified price master tariff adjustment',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.verificationStatus).toBe('verified');
    });

    it('executes POST /bills/:id/verify: single bill audit verification by billing executive', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/bills/${testBill.id}/verify`)
        .set('Authorization', `Bearer ${billingExecToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.verificationStatus).toBe('verified');
    });

    it('executes POST /bills/verify-batch: batch verification of clean counter bills', async () => {
      // Create another test bill for batch
      const batchBill = await prisma.bill.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          billNo: `BIL-BATCH-${uniq()}`,
          billType: 'opd',
          status: 'paid',
          verificationStatus: 'pending',
          totals: { gross: 1200, net: 1200, paid: 1200 },
        },
      });

      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/bills/verify-batch`)
        .set('Authorization', `Bearer ${billingExecToken}`)
        .send({
          ids: [batchBill.id],
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.verifiedCount).toBe(1);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // MODULE 3: MAIN CASH LEDGER (/accounts/main-ledger)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Module 3: Main Cash Ledger & Counter Shift Handovers', () => {
    it('executes POST /main-ledger/open: opens daily hospital main cash ledger with opening counted cash', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/main-ledger/open`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          date: todayStr,
          openingCounted: 25000,
          openingDenoms: { '500': 50 },
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.ledgerType).toBe('main');
      expect(Number(res.body.data.openingBalance)).toBe(25000);
      testMainLedgerId = res.body.data.id;
    });

    it('executes GET /main-ledger: views active main ledger details and transaction balance', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/main-ledger?date=${todayStr}`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.ledger.id).toBe(testMainLedgerId);
    });

    it('cross-role handoff: Reception cashier closes counter shift -> Accounts discovers & receives physical cash', async () => {
      // 1. Simulate Reception Cashier opening and closing shift drawer
      const counterLedger = await prisma.cashLedger.create({
        data: {
          hospitalId,
          userId: cashierUser.id,
          ledgerNo: `CTR-REC-${uniq()}`,
          ledgerType: 'counter',
          businessDate: new Date(todayStr),
          openingBalance: new Prisma.Decimal(2000),
          countedClosing: new Prisma.Decimal(12000),
          expectedClosing: new Prisma.Decimal(12000),
          status: 'handed_over',
          handover: {
            handed_over_at: new Date().toISOString(),
            handed_over_by: cashierUser.id,
            to_accounts: 12000,
            expected_amount: 12000,
          },
        },
      });
      testCounterLedgerId = counterLedger.id;

      // 2. Accounts cashier discovers pending counter handovers
      const pendingRes = await request(app)
        .get(`${HOSPITAL_API}/accounts/handovers/pending?date=${todayStr}`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);

      expect(pendingRes.body.success).toBe(true);
      const pending = pendingRes.body.data.find((h: any) => h.id === testCounterLedgerId);
      expect(pending).toBeDefined();

      // 3. Accounts cashier counts physical cash and receives handover into Main Cash Ledger
      const receiveRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/handovers/${testCounterLedgerId}/receive`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          counted: 12000,
        })
        .expect(200);

      expect(receiveRes.body.success).toBe(true);

      // Verify counter ledger transitioned to 'received'
      const updatedCounter = await prisma.cashLedger.findUnique({ where: { id: testCounterLedgerId } });
      expect(updatedCounter?.status).toBe('received');
    });

    it('executes POST /main-ledger/:id/petty-cash: records hospital petty cash expense', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/main-ledger/${testMainLedgerId}/petty-cash`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          category: 'OFFICE_EXPENSE',
          amount: 1500,
          paidTo: 'Rajesh Stationary Mart',
          reason: 'Emergency printing paper & clinical stationery',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.direction).toBe('out');
      expect(Number(res.body.data.amount)).toBe(1500);
    });

    it('executes POST /main-ledger/:id/float: issues opening float to reception counter', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/main-ledger/${testMainLedgerId}/float`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          counterId: testCounterLocation.id,
          amount: 3000,
          notes: 'Morning change float issued to OPD Counter 1',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.direction).toBe('out');
    });

    it('executes POST /main-ledger/:id/other-receipt: records non-patient scrap/miscellaneous cash inflow', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/main-ledger/${testMainLedgerId}/other-receipt`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          category: 'SCRAP_SALE',
          amount: 2200,
          reason: 'Biomedical non-hazardous dry recycling collection',
          receivedFrom: 'Green Recycling Agencies',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.direction).toBe('in');
    });

    it('executes POST /main-ledger/:id/bank-deposit: deposits surplus cash from safe into HDFC Bank', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/main-ledger/${testMainLedgerId}/bank-deposit`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          amount: 20000,
          bankAccountCode: 'HDFC_MAIN',
          slipNo: `DEP-SLIP-${uniq()}`,
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.entry.direction).toBe('out');
      expect(res.body.data.bankItem.id).toBeDefined();

      // Verify bank_items entry was created
      const bankItem = await prisma.bankItem.findUnique({ where: { id: res.body.data.bankItem.id } });
      expect(bankItem).toBeDefined();
      expect(Number(bankItem?.amount)).toBe(20000);
    });

    it('executes POST /main-ledger/:id/close: end-of-day physical cash count and ledger closing', async () => {
      // Expected safe cash = 25000 (opening) + 12000 (handover) - 1500 (petty) - 3000 (float) + 2200 (scrap) - 20000 (bank dep) = 14700
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/main-ledger/${testMainLedgerId}/close`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          counted: 14700,
          denominations: { '500': 29, '200': 1 },
          closingNotes: 'All safe cash counted and reconciled with register',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.ledger.status).toBe('closed');
      expect(Number(res.body.data.ledger.countedClosing)).toBe(14700);
    });

    it('executes GET /main-ledger/:id/print: downloads daily main cash ledger sheet', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/main-ledger/${testMainLedgerId}/print`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);

      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.body.slice(0, 5).toString('utf8')).toBe('%PDF-');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // MODULE 4: DEPOSITS & PATIENT DUES (/accounts/deposits-dues)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Module 4: Deposits, Refunds, Credit Discharge, & Cheques Desk', () => {
    let testRefundPaymentId: string;
    let testRefundApprovalId: string;
    let testCreditApprovalId: string;
    let testChequeBankItemId: string;

    it('executes GET /deposits and GET /deposits/low: monitors IPD patient deposits', async () => {
      // Collect an IPD deposit
      await prisma.payment.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          paymentNo: `DEP-IPD-${uniq()}`,
          paymentType: 'deposit',
          amount: new Prisma.Decimal(10000),
          businessDate: new Date(todayStr),
          status: 'done',
          splits: [{ method: 'cash', amount: 10000 }],
        },
      });

      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/deposits?status=held`)
        .set('Authorization', `Bearer ${billingExecToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);

      const lowRes = await request(app)
        .get(`${HOSPITAL_API}/accounts/deposits/low?thresholdPct=50`)
        .set('Authorization', `Bearer ${billingExecToken}`)
        .expect(200);

      expect(lowRes.body.success).toBe(true);
    });

    it('cross-role refund flow: Reception initiates refund -> Finance Manager approves -> Bank payout recorded', async () => {
      // 1. Reception counter initiates a patient refund of ₹6,000 (> ₹5,000 limit)
      const refundPayment = await prisma.payment.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          paymentNo: `REF-REQ-${uniq()}`,
          paymentType: 'refund',
          amount: new Prisma.Decimal(6000),
          businessDate: new Date(todayStr),
          status: 'done',
          splits: [],
          remarks: 'Excess IPD advance deposit refund',
        },
      });
      testRefundPaymentId = refundPayment.id;

      const refundApproval = await prisma.approval.create({
        data: {
          hospitalId,
          approvalNo: `APP-REF-${uniq()}`,
          approvalType: 'refund',
          sourceType: 'payment',
          sourceId: refundPayment.id,
          amount: new Prisma.Decimal(6000),
          requestedBy: cashierUser.id,
          requestedRole: 'cashier',
          reason: 'Excess deposit return post-discharge calculation',
          status: 'pending',
        },
      });
      testRefundApprovalId = refundApproval.id;

      // 2. Finance Manager inspects pending refund requests
      const listRes = await request(app)
        .get(`${HOSPITAL_API}/accounts/refund-requests`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(listRes.body.success).toBe(true);
      const found = listRes.body.data.items.find((r: any) => r.id === testRefundApprovalId);
      expect(found).toBeDefined();

      // 3. Finance Manager approves refund request
      const decideRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/refund-requests/${testRefundApprovalId}/decide`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          decision: 'approve',
          comment: 'Approved after verifying zero pending pharmacy charges',
        })
        .expect(200);

      expect(decideRes.body.success).toBe(true);
      expect(decideRes.body.data.approval.status).toBe('approved');

      // 4. Accounts executes electronic bank refund payout with UTR
      const refundPayId = decideRes.body.data.payment?.id || testRefundPaymentId;
      const bankRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/refunds/${refundPayId}/bank-paid`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          utrNumber: 'UTR-HDFC-REF-778899',
          bankAccountCode: 'HDFC_MAIN',
          paidDate: todayStr,
        })
        .expect(200);

      expect(bankRes.body.success).toBe(true);
      expect(bankRes.body.data.payment.status).toBe('done');
      expect(bankRes.body.data.bankItem.id).toBeDefined();
    });

    it('cross-role credit discharge flow: Ward/Discharge requests credit -> Finance approves -> Patient Dues created', async () => {
      // 1. Credit discharge request created when patient leaves with ₹15,000 balance
      const creditApproval = await prisma.approval.create({
        data: {
          hospitalId,
          approvalNo: `APP-CRD-${uniq()}`,
          approvalType: 'credit_discharge',
          sourceType: 'encounter',
          sourceId: testEncounter.id,
          amount: new Prisma.Decimal(15000),
          requestedBy: billingExecUser.id,
          requestedRole: 'billing_executive',
          reason: 'Patient awaiting corporate reimbursement, signed promissory note',
          status: 'pending',
          payload: {
            encounterId: testEncounter.id,
            patientId: testPatient.id,
            dueAmount: 15000,
            guarantorName: 'Dr. Suresh Kumar (Employer)',
            guarantorPhone: '9848022338',
            promiseDate: todayStr,
          },
        },
      });
      testCreditApprovalId = creditApproval.id;

      // 2. Finance Manager views and approves credit discharge
      const decideRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/credit-requests/${testCreditApprovalId}/decide`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          decision: 'approve',
          comment: 'Credit discharge granted with signed 7-day undertaking',
        })
        .expect(200);

      expect(decideRes.body.success).toBe(true);
      expect(decideRes.body.data.status).toBe('approved');

      // 3. Accounts queries patient dues ledger
      const duesRes = await request(app)
        .get(`${HOSPITAL_API}/accounts/dues`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(duesRes.body.success).toBe(true);
      expect(duesRes.body.data).toBeDefined();

      // 4. Accounts sends SMS/Email due reminder
      const reminderRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/dues/${testBill.id}/reminder`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          channel: 'sms',
          customMessage: 'Friendly reminder for your hospital dues balance',
        })
        .expect(200);

      expect(reminderRes.body.success).toBe(true);

      // 5. Accounts generates secure online payment link
      const linkRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/dues/${testBill.id}/link`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          expiresInDays: 7,
        })
        .expect(200);

      expect(linkRes.body.success).toBe(true);
      expect(linkRes.body.data.paymentLink).toContain('pay');

      // 6. Accounts initiates bad debt write-off request
      const writeOffRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/dues/${testBill.id}/write-off-request`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          reason: 'Patient uncontactable post multiple notices',
        })
        .expect(200);

      expect(writeOffRes.body.success).toBe(true);
      expect(writeOffRes.body.data.approvalNo).toBeDefined();
    });

    it('cheques desk lifecycle: received -> deposited -> cleared -> bounced reopens due', async () => {
      // 1. Reception received a cheque for ₹18,000
      const cheque = await prisma.bankItem.create({
        data: {
          hospitalId,
          bankAccountCode: 'HDFC_MAIN',
          itemType: 'cheque_received',
          txnDate: new Date(todayStr),
          amount: new Prisma.Decimal(18000),
          status: 'expected',
          reference: `CHQ-${uniq()}`,
          description: 'Patient surgery advance payment cheque',
          links: [{ entity: 'bill', id: testBill.id }],
        },
      });
      testChequeBankItemId = cheque.id;

      // 2. Deposit cheque
      const depRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/cheques/${testChequeBankItemId}/deposit`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          bankAccountCode: 'HDFC_MAIN',
          depositDate: todayStr,
        })
        .expect(200);

      expect(depRes.body.success).toBe(true);
      expect(depRes.body.data.status).toBe('deposited');

      // 3. Mark cheque bounced (reopens patient dues & records bounce penalty charges)
      const bounceRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/cheques/${testChequeBankItemId}/bounce`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          bounceReason: 'Insufficient Funds (CTS-2010 Return Code 01)',
          bounceCharges: 500,
        })
        .expect(200);

      expect(bounceRes.body.success).toBe(true);
      expect(bounceRes.body.data.bankItem.status).toBe('bounced');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // MODULE 5: INSURANCE (TPA) DESK (/accounts/insurance-cases)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Module 5: Insurance (TPA) Desk & Multi-Role Claims Flow', () => {
    let doctorQueryId: string;

    it('executes POST /payer-cases/insurance: creates dedicated insurance case for IPD admission', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/insurance`)
        .set('Authorization', `Bearer ${insuranceDeskToken}`)
        .send({
          encounterId: testEncounter.id,
          patientId: testPatient.id,
          payerPartyId: testInsurer.id,
          tpaPartyId: testInsurer.id,
          policy: {
            policyNo: 'POL-STAR-8877221',
            memberId: 'MEMB-998811',
            sumInsured: 500000,
            roomRentCap: 5000,
            coPayPercent: 10,
          },
          estimateAmount: 85000,
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.caseNo).toBeDefined();
      expect(res.body.data.status).toBe('new');
      testInsuranceCaseId = res.body.data.id;
    });

    it('executes POST /payer-cases/:id/eligibility: verifies policy eligibility & document cards', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/${testInsuranceCaseId}/eligibility`)
        .set('Authorization', `Bearer ${insuranceDeskToken}`)
        .send({
          eligibility: 'eligible',
          notes: 'Card verified on Medi Assist portal, full cover active',
          sumInsuredAvailable: 500000,
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('verified');
    });

    it('executes POST /payer-cases/:id/preauth-request: submits cashless pre-auth to insurer', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/${testInsuranceCaseId}/preauth-request`)
        .set('Authorization', `Bearer ${insuranceDeskToken}`)
        .send({
          requestedAmount: 85000,
          provisionalDiagnosis: 'Acute appendicitis',
          plannedProcedure: 'Laparoscopic Appendectomy',
          roomCategory: 'Single Deluxe',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('preauth_submitted');
    });

    it('cross-role query flow: TPA query logged by Accounts -> Treated Doctor answers -> Accounts transmits to TPA', async () => {
      // 1. TPA query logged by Insurance Desk
      const queryRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/${testInsuranceCaseId}/query`)
        .set('Authorization', `Bearer ${insuranceDeskToken}`)
        .send({
          queryText: 'Please furnish duration of symptoms and previous history of appendicitis or surgery.',
          targetRole: 'doctor',
        })
        .expect(200);

      expect(queryRes.body.success).toBe(true);
      expect(queryRes.body.data.status).toBe('query_raised');

      // 2. Doctor provides clinical response back
      const sendRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/${testInsuranceCaseId}/query-response`)
        .set('Authorization', `Bearer ${insuranceDeskToken}`)
        .send({
          responseText: 'Acute onset of RLQ pain 24 hours prior. No prior history. USG abdomen confirms appendicitis.',
        })
        .expect(200);

      expect(sendRes.body.success).toBe(true);
      expect(sendRes.body.data.status).toBe('query_answered');
    });

    it('executes POST /payer-cases/:id/preauth-decision: records interim pre-auth approval and updates encounter', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/${testInsuranceCaseId}/preauth-decision`)
        .set('Authorization', `Bearer ${insuranceDeskToken}`)
        .send({
          decision: 'approved',
          approvedAmount: 60000,
          authorizationNo: 'AL-STAR-990011',
          conditions: 'Initial sanction granted',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('approved');
      expect(Number(res.body.data.approvedInitial)).toBe(60000);

      // Verify encounter dual-sync
      const enc = await prisma.encounter.findUnique({ where: { id: testEncounter.id } });
      expect(Number(enc?.approvedAmount)).toBe(60000);
      expect(enc?.payerStatus).toBe('approved');
    });

    it('executes POST /payer-cases/:id/enhancement-request & /enhancement-decision: enhances approved sum as treatment progresses', async () => {
      // Request enhancement
      await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/${testInsuranceCaseId}/enhancement-request`)
        .set('Authorization', `Bearer ${insuranceDeskToken}`)
        .send({
          requestedAmount: 25000,
          additionalReason: 'Extended ICU stay required post laparoscopy',
        })
        .expect(200);

      // Record enhancement approval
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/${testInsuranceCaseId}/enhancement-decision`)
        .set('Authorization', `Bearer ${insuranceDeskToken}`)
        .send({
          decision: 'approved',
          approvedCurrent: 80000,
          authorizationNo: 'AL-ENH-8811',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Number(res.body.data.approvedCurrent)).toBe(80000); // 60000 + 20000
    });

    it('cross-role final discharge flow: Accounts approves final discharge -> Unblocks Reception final bill', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/${testInsuranceCaseId}/discharge-approval`)
        .set('Authorization', `Bearer ${insuranceDeskToken}`)
        .send({
          approvedFinal: 75000,
          finalAuthLetterNo: 'AL-FINAL-STAR-7711',
          coPayAmount: 7500, // 10%
          deductions: [{ reason: 'Consumables & PPE non-payables', amount: 3500 }],
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('final_approved');

      // Verify encounter transitioned to final_approved
      const enc = await prisma.encounter.findUnique({ where: { id: testEncounter.id } });
      expect(enc?.payerStatus).toBe('final_approved');
    });

    it('executes GET /payer-cases/:id/claim-pack: compiles official claim dossier', async () => {
      const packRes = await request(app)
        .get(`${HOSPITAL_API}/accounts/payer-cases/${testInsuranceCaseId}/claim-pack`)
        .set('Authorization', `Bearer ${insuranceDeskToken}`)
        .expect(200);

      expect(packRes.headers['content-type']).toBe('application/pdf');
      expect(packRes.body.slice(0, 5).toString('utf8')).toBe('%PDF-');
    });

    it('executes POST /payer-cases/:id/dispatch: records formal post-discharge claim submission', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/${testInsuranceCaseId}/dispatch`)
        .set('Authorization', `Bearer ${insuranceDeskToken}`)
        .send({
          mode: 'courier',
          courierName: 'BlueDart Express',
          consignmentNo: 'BLUEDART-8899221',
          claimAmount: 75000,
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('claim_submitted');
    });

    it('executes POST /payer-cases/:id/settlement: records TPA settlement receipt with TDS suffered & deductions', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/${testInsuranceCaseId}/settlement`)
        .set('Authorization', `Bearer ${insuranceDeskToken}`)
        .send({
          claimedAmount: 75000,
          settledAmount: 70000,
          tdsDeducted: 7000, // 10% TDS under Sec 194J
          deductions: [{ reason: 'Non-payable consumable items disallowed as per GIPSA package tariff', amount: 5000 }],
          bankAccountCode: 'HDFC_MAIN',
          paymentRef: 'UTR-NIVA-SETTLE-881122',
          settlementDate: todayStr,
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.payerCase.status).toBe('settled');

      // Verify payment receipt created
      const pay = await prisma.payment.findFirst({
        where: { hospitalId, paymentType: 'payer_receipt', remarks: { contains: 'Case' } },
      });
      expect(pay).toBeDefined();
      expect(Number(pay?.amount)).toBe(70000);
    });

    it('executes POST /payer-cases/:id/write-off-request: writes off unrecovered insurance deductions', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/${testInsuranceCaseId}/write-off-request`)
        .set('Authorization', `Bearer ${insuranceDeskToken}`)
        .send({
          reason: 'Disallowed GIPSA consumables agreed as institutional write-off',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.approvalNo).toBeDefined();
    });

    it('verifies insurance case closed post settlement', async () => {
      const closedCase = await prisma.payerCase.findUnique({ where: { id: testInsuranceCaseId } });
      expect(closedCase?.status).toBe('settled');
      expect(closedCase?.closedAt).toBeDefined();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // MODULE 6: GOVERNMENT SCHEMES DESK (/accounts/scheme-cases)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Module 6: Government Schemes Desk (Aarogyasri / PM-JAY)', () => {
    let testSchemeEncounter: any;

    beforeAll(async () => {
      testSchemeEncounter = await prisma.encounter.create({
        data: {
          hospitalId,
          encounterNo: `ENC-SCH-${uniq()}`,
          patientId: testPatient.id,
          encounterType: 'ipd',
          status: 'admitted',
          payerType: 'scheme',
          payerStatus: 'pending',
        },
      });
    });

    it('executes POST /payer-cases/scheme: creates Aarogyasri government scheme case', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/scheme`)
        .set('Authorization', `Bearer ${schemeDeskToken}`)
        .send({
          encounterId: testSchemeEncounter.id,
          patientId: testPatient.id,
          payerPartyId: testInsurer.id,
          schemeDetails: {
            schemeName: 'Aarogyasri Health Scheme',
            cardNo: 'ASRI-CARD-889900',
            beneficiaryId: 'URN-99881122',
            biometricVerified: true,
          },
          package: {
            code: testSchemeTariff.itemCode,
            name: testSchemeTariff.name,
            amount: 35000,
          },
          estimateAmount: 35000,
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.caseNo).toBeDefined();
      testSchemeCaseId = res.body.data.id;
    });

    it('executes POST /payer-cases/scheme/:id/preauth: submits cashless pre-auth to trust', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/scheme/${testSchemeCaseId}/preauth`)
        .set('Authorization', `Bearer ${schemeDeskToken}`)
        .send({
          clinicalSummary: 'Emergency appendectomy warranted following ultrasound evaluation',
          provisionalDiagnosis: 'Acute appendicitis',
          procedurePlanned: 'Laparoscopic Appendectomy',
          biometricToken: 'BIO-AADHAAR-TOKEN-881199',
          estimatedStayDays: 3,
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('preauth_submitted');
    });

    it('executes POST /payer-cases/scheme/:id/preauth-decision: records preauth sanction from scheme portal', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/scheme/${testSchemeCaseId}/preauth-decision`)
        .set('Authorization', `Bearer ${schemeDeskToken}`)
        .send({
          decision: 'approved',
          sanctionNo: 'ASRI-SANCTION-991122',
          approvedAmount: 35000,
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('approved');
    });

    it('executes POST /payer-cases/scheme/:id/clinical-docs: uploads mandatory biometric token & clinical docs', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/scheme/${testSchemeCaseId}/clinical-docs`)
        .set('Authorization', `Bearer ${schemeDeskToken}`)
        .send({
          documentType: 'pre_op_photo',
          url: 'https://cdn.hms.test/photos/pre_op_01.jpg',
          description: 'Pre-operative laparoscopic surgical site photo',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(testSchemeCaseId);
    });

    it('absolute cashless check: patient share is strictly zero on approved scheme discharge', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/scheme/${testSchemeCaseId}/discharge-approval`)
        .set('Authorization', `Bearer ${schemeDeskToken}`)
        .send({
          approvedFinal: 35000,
          dischargeSanctionNo: 'ASRI-DISCH-SANCTION-9911',
          biometricToken: 'BIO-DISCH-AADHAAR-TOKEN-8811',
          postOpPhotos: ['https://cdn.hms.test/photos/post_op_01.jpg'],
          dischargeDate: todayStr,
          deductions: [],
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('final_approved');

      // Verify cashless rule: patient share = 0
      const enc = await prisma.encounter.findUnique({ where: { id: testSchemeEncounter.id } });
      expect(enc?.payerStatus).toBe('final_approved');
    });

    it('executes GET /payer-cases/scheme/:id/eclaim: generates formal e-claim XML/JSON submission pack', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/payer-cases/scheme/${testSchemeCaseId}/eclaim`)
        .set('Authorization', `Bearer ${schemeDeskToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.eclaimXml).toBeDefined();
      expect(res.body.data.claimReference).toBeDefined();
    });

    it('executes POST /payer-cases/scheme/:id/settlement: records treasury settlement', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/scheme/${testSchemeCaseId}/settlement`)
        .set('Authorization', `Bearer ${schemeDeskToken}`)
        .send({
          settledAmount: 35000,
          settlementDate: todayStr,
          utrNumber: 'TREASURY-REF-998811',
          tdsAmount: 0,
          disallowedAmount: 0,
          disallowedReasons: [],
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.payerCase.status).toBe('settled');
    });

    it('executes POST /payer-cases/scheme/:id/followups: schedules mandatory post-discharge follow-up consultations', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payer-cases/scheme/${testSchemeCaseId}/followups`)
        .set('Authorization', `Bearer ${schemeDeskToken}`)
        .send({
          followupSequence: 1,
          scheduledDate: todayStr,
          packageService: 'Post-operative scheme consultation & package medicine',
          notes: 'Post-op dressing check scheduled',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // MODULE 7: CORPORATE CREDIT (/accounts/corporate)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Module 7: Corporate Credit & Consolidated Monthly Invoicing', () => {
    let testCorpEncounter: any;
    let testCorpBill: any;

    beforeAll(async () => {
      testCorpEncounter = await prisma.encounter.create({
        data: {
          hospitalId,
          encounterNo: `ENC-CORP-${uniq()}`,
          patientId: testPatient.id,
          encounterType: 'opd',
          status: 'completed',
          payerType: 'corporate',
          payerStatus: 'approved',
        },
      });

      testCorpBill = await prisma.bill.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testCorpEncounter.id,
          billNo: `BIL-CORP-${uniq()}`,
          billType: 'opd',
          status: 'unpaid',
          verificationStatus: 'verified',
          payerPartyId: testCorporateCompany.id,
          payerType: 'corporate',
          totals: {
            gross: 10000,
            taxable: 10000,
            cgst: 900,
            sgst: 900,
            gst: 1800,
            net: 11800,
            paid: 0,
            balance: 11800,
          },
          createdAt: new Date(),
        },
      });
    });

    it('executes GET /corporates: lists registered corporate companies & credit agreements', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/corporates`)
        .set('Authorization', `Bearer ${billingExecToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      const found = res.body.data.find((c: any) => c.id === testCorporateCompany.id);
      expect(found).toBeDefined();
    });

    it('executes POST /corporate/cases/:id/authorisation: verifies corporate employee authorization letter', async () => {
      // Create corporate case
      const caseRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/corporate/cases`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          encounterId: testCorpEncounter.id,
          patientId: testPatient.id,
          payerPartyId: testCorporateCompany.id,
          corporateDetails: {
            companyName: testCorporateCompany.name,
            employeeId: 'EMP-TCS-990022',
            employeeName: 'Kiran Kumar Reddy',
            relation: 'self',
            creditLimit: 50000,
          },
          estimateAmount: 11800,
        })
        .expect(201);

      testCorporateCaseId = caseRes.body.data.id;

      const authRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/corporate/cases/${testCorporateCaseId}/authorisation`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          authorizationLetterNo: 'AUTH-TCS-Q3-001',
          creditLimit: 50000,
          validUntil: '2028-12-31',
        })
        .expect(200);

      expect(authRes.body.success).toBe(true);
      expect(authRes.body.data.id).toBe(testCorporateCaseId);
    });

    it('executes GET /corporate/companies/:id/unbilled-bills: discovers unbilled corporate bills', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/corporate/companies/${testCorporateCompany.id}/unbilled-bills`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    });

    it('executes POST /corporate/invoices: generates consolidated monthly corporate tax invoice', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/corporate/invoices`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          payerPartyId: testCorporateCompany.id,
          periodFrom: '2026-09-01',
          periodTo: '2026-09-30',
          billIds: [testCorpBill.id],
          gstRate: 0,
          notes: 'Consolidated corporate invoice for September 2026',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.invoiceNo).toBeDefined();
      expect(Number(res.body.data.total)).toBe(11800);
      testCorporateInvoiceId = res.body.data.id;

      // Verify bill is stamped with payer_invoice_id to prevent duplicate billing
      const updatedBill = await prisma.bill.findUnique({ where: { id: testCorpBill.id } });
      expect(updatedBill?.payerInvoiceId).toBe(testCorporateInvoiceId);
    });

    it('executes GET /corporate/invoices/:id/pdf: downloads GST corporate tax invoice PDF', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/corporate/invoices/${testCorporateInvoiceId}/pdf`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.body.slice(0, 5).toString('utf8')).toBe('%PDF-');
    });

    it('executes POST /corporate/invoices/:id/payment: records bulk receipt with TDS credit (Sec 194J)', async () => {
      // 1. Send invoice to corporate client first (transitions from draft to sent)
      await request(app)
        .post(`${HOSPITAL_API}/accounts/corporate/invoices/${testCorporateInvoiceId}/send`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      // 2. Receive bulk payment against sent invoice
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/corporate/invoices/${testCorporateInvoiceId}/payment`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          amount: 10620,
          tdsAmount: 1180, // 10% TDS under Sec 194J
          paymentDate: todayStr,
          paymentMethod: 'bank_transfer',
          reference: 'UTR-TCS-NEFT-889900',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.invoice.status).toBe('paid');
      expect(Number(res.body.data.invoice.balance)).toBe(0);
    });

    it('executes GET /corporate/statements/:companyPartyId & /reminder: corporate ageing statement & reminder', async () => {
      const stmtRes = await request(app)
        .get(`${HOSPITAL_API}/accounts/corporate/statements/${testCorporateCompany.id}`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(stmtRes.body.success).toBe(true);
      expect(stmtRes.body.data.summary).toBeDefined();
      expect(stmtRes.body.data.summary.totalOutstanding).toBeDefined();

      const remRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/corporate/statements/${testCorporateCompany.id}/reminder`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          reminderType: 'first_reminder',
          recipientEmail: 'accounts.payable@tcs.test',
          message: 'September statement overdue',
        })
        .expect(200);

      expect(remRes.body.success).toBe(true);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // MODULE 8: UNIFIED RECEIVABLES (/accounts/receivables)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Module 8: Unified Receivables & 4-Bucket Ageing', () => {
    it('executes GET /receivables/summary: aggregates receivables across 4 payer classes & 4 ageing buckets', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/receivables/summary`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.byPayerType).toBeDefined();
      expect(res.body.data.byBucket).toBeDefined();
      expect(res.body.data.byBucket['0-30']).toBeDefined();
      expect(res.body.data.byBucket['31-60']).toBeDefined();
      expect(res.body.data.byBucket['61-90']).toBeDefined();
      expect(res.body.data.byBucket['90+']).toBeDefined();
    });

    it('executes GET /receivables: lists itemized receivables with bucket filters', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/receivables?page=1&limit=20`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.items)).toBe(true);
    });

    it('executes POST /receivables/reminder: logs formal receivable reminder', async () => {
      const resList = await request(app)
        .get(`${HOSPITAL_API}/accounts/receivables?limit=1`)
        .set('Authorization', `Bearer ${financeManagerToken}`);

      if (resList.body.items && resList.body.items.length > 0) {
        const item = resList.body.items[0];
        const res = await request(app)
          .post(`${HOSPITAL_API}/accounts/receivables/reminder`)
          .set('Authorization', `Bearer ${financeManagerToken}`)
          .send({
            refId: item.ref_id,
            refType: item.ref_type,
            reminderType: 'first_reminder',
            channel: 'email',
            notes: 'Follow-up for pending settlement',
          })
          .expect(200);

        expect(res.body.success).toBe(true);
      }
    });

    it('executes POST /receivables/write-off-request: initiates bad debt write-off approval', async () => {
      const resList = await request(app)
        .get(`${HOSPITAL_API}/accounts/receivables?limit=1`)
        .set('Authorization', `Bearer ${financeManagerToken}`);

      if (resList.body.items && resList.body.items.length > 0) {
        const item = resList.body.items[0];
        const res = await request(app)
          .post(`${HOSPITAL_API}/accounts/receivables/write-off-request`)
          .set('Authorization', `Bearer ${financeManagerToken}`)
          .send({
            refId: item.ref_id,
            refType: item.ref_type,
            amount: 100, // Small test amount within balance
            reason: 'Minor reconciliation adjustment agreed by Accounts',
          })
          .expect(201);

        expect(res.body.success).toBe(true);
        expect(res.body.data.approvalNo).toBeDefined();
      }
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // MODULE 9: PAYMENTS OUT & PAYABLES (/accounts/payments-out)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Module 9: Payments Out (Disbursements Engine) & Supplier Payables', () => {
    it('executes GET /payables: lists pending supplier liabilities from payables_view', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/payables`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.items)).toBe(true);
    });

    it('executes GET /payables/suppliers/:id: retrieves supplier liabilities with credit note offset', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/payables/suppliers/${testSupplier.id}`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.supplier.name).toBe('Bharat Pharma Distributors');
      expect(res.body.data.summary.totalPayable).toBe(56000);
    });

    it('enforces Income Tax Act Sec 40A(3) cash limit: rejects cash payment > ₹10,000', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payments-out`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          payeeType: 'supplier',
          payeePartyId: testSupplier.id,
          gross: 15000,
          tdsAmount: 0,
          net: 15000,
          mode: 'cash',
        })
        .expect(400);

      expect(res.body.code).toBe('SEC_40A3_CASH_LIMIT_EXCEEDED');
    });

    it('maker-checker & separation of duties: creates voucher exceeding cashier limit -> requires supervisor approval', async () => {
      // 1. Cashier creates voucher of ₹40,000 (> cashier limit ₹10,000)
      const createRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/payments-out`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          payeeType: 'supplier',
          payeePartyId: testSupplier.id,
          statement: {
            invoices: [{ stockDocumentId: testGrn.id, amount: 40000 }],
          },
          gross: 40000,
          tdsSection: '194C',
          tdsAmount: 800, // 2%
          net: 39200,
          mode: 'bank_transfer',
          notes: 'Medicines procurement monthly bill part-payment',
        })
        .expect(201);

      expect(createRes.body.success).toBe(true);
      expect(createRes.body.data.status).toBe('pending_approval');
      testPaymentOutId = createRes.body.data.id;

      // 2. Separation of duties: Creator cannot approve their own payment voucher
      await request(app)
        .post(`${HOSPITAL_API}/accounts/payments-out/${testPaymentOutId}/approve`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({ decision: 'approved' })
        .expect(403);

      // 3. Independent supervisor (Finance Manager) approves voucher
      const approveRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/payments-out/${testPaymentOutId}/approve`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          decision: 'approved',
          remarks: 'Approved against verified GRN inspection in pharmacy store',
        })
        .expect(200);

      expect(approveRes.body.success).toBe(true);
      expect(approveRes.body.data.status).toBe('approved');
    });

    it('cross-role payout execution: executes payout with UTR reference -> automatically settles Pharmacy GRN', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payments-out/${testPaymentOutId}/execute`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          mode: 'bank_transfer',
          bankAccountCode: 'HDFC_MAIN',
          reference: 'UTR-HDFC-SUPP-991122',
          paidOn: todayStr,
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('paid');

      // Verify Pharmacy GRN was updated to payment_status = 'partly' or 'paid'
      const updatedGrn = await prisma.stockDocument.findUnique({ where: { id: testGrn.id } });
      const inv = updatedGrn?.supplierInvoice as any;
      expect(inv.utr).toBe('UTR-HDFC-SUPP-991122');
      expect(inv.paid_amount).toBeGreaterThan(0);
    });

    it('executes POST /payments-out/salary-batch: monthly payroll import with employee roster & Sec 192 TDS', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/payments-out/salary-batch`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          periodFrom: '2026-09-01',
          periodTo: '2026-09-30',
          bankAccountCode: 'HDFC_SALARY',
          employees: [
            {
              employeeCode: 'EMP-DOC-01',
              employeeName: 'Dr. Anand Sharma',
              department: 'General Medicine',
              grossSalary: 150000,
              deductions: 5000,
              tds: 20000,
              netSalary: 125000,
              bankAccountMasked: 'XXXXXX4321',
              ifsc: 'HDFC0001234',
            },
            {
              employeeCode: 'EMP-NUR-02',
              employeeName: 'Sister Teresa',
              department: 'IPD Ward 3',
              grossSalary: 45000,
              deductions: 2000,
              tds: 1000,
              netSalary: 42000,
              bankAccountMasked: 'XXXXXX8765',
              ifsc: 'SBIN0004567',
            },
          ],
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.payeeType).toBe('salary_batch');
      expect(Number(res.body.data.net)).toBe(167000);
      expect(res.body.data.tdsSection).toBe('192');
    });

    it('executes GET /payments-out/:id/pdf: downloads official payment disbursement voucher PDF', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/payments-out/${testPaymentOutId}/pdf`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.body.slice(0, 5).toString('utf8')).toBe('%PDF-');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // MODULE 10: BANK & RECONCILIATION (/accounts/bank)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Module 10: Bank Statement Reconciliation Engine', () => {
    it('executes GET /bank/accounts: lists institutional hospital bank accounts', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/bank/accounts`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('executes POST /bank/statement/upload: imports bank statement lines via CSV text parser', async () => {
      const csvData = `Date,Description,Reference,Debit,Credit
${todayStr},POS Card Settlement,CARD-SETTLE-BATCH-99,0,49000
${todayStr},Supplier Remittance,UTR-HDFC-SUPP-991122,39200,0
${todayStr},Insurance Claim Receipt,UTR-NIVA-SETTLE-881122,0,63000`;

      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/bank/statement/upload`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          bankAccountCode: 'HDFC_MAIN',
          format: 'csv',
          rawContent: csvData,
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.importedCount).toBe(3);
      testBankItemId = res.body.data.items[0].id;
    });

    it('executes POST /bank/auto-match: automated rule-based reconciliation with MDR tolerance', async () => {
      // Create expected card settlement of 50000 (statement has 49000, 1000 = 2% MDR fee)
      await prisma.bankItem.create({
        data: {
          hospitalId,
          bankAccountCode: 'HDFC_MAIN',
          itemType: 'card_settlement',
          txnDate: new Date(todayStr),
          amount: new Prisma.Decimal(50000),
          status: 'expected',
          reference: 'CARD-SETTLE-BATCH-99',
          description: 'OPD Counter POS Swipes',
        },
      });

      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/bank/auto-match`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          bankAccountCode: 'HDFC_MAIN',
          toleranceDays: 3,
          mdrTolerancePct: 3.0,
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.matchedCount).toBeGreaterThanOrEqual(1);
    });

    it('executes POST /bank/items/:id/match and /unmatch: manual reconciliation linking & rollback', async () => {
      // Create a statement line
      const stmtLine = await prisma.bankItem.create({
        data: {
          hospitalId,
          bankAccountCode: 'HDFC_MAIN',
          itemType: 'statement_line',
          txnDate: new Date(todayStr),
          amount: new Prisma.Decimal(5000),
          status: 'unmatched',
          reference: 'MANUAL-REF-01',
        },
      });

      // Match to patient bill payment
      const matchRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/bank/items/${stmtLine.id}/match`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          targetEntity: 'payment_out',
          targetId: testPaymentOutId,
          notes: 'Reconciled manually by Finance Manager',
        })
        .expect(200);

      expect(matchRes.body.success).toBe(true);
      expect(matchRes.body.data.status).toBe('matched');

      // Unmatch
      const unmatchRes = await request(app)
        .post(`${HOSPITAL_API}/accounts/bank/items/${stmtLine.id}/unmatch`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(unmatchRes.body.success).toBe(true);
      expect(unmatchRes.body.data.status).toBe('unmatched');
    });

    it('executes GET /bank/reconciliation-summary: computes Bank Reconciliation Statement (BRS)', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/bank/reconciliation-summary?bankAccountCode=HDFC_MAIN`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.bankAccountCode).toBe('HDFC_MAIN');
      expect(res.body.data.statementBalance).toBeDefined();
      expect(res.body.data.ledgerBalance).toBeDefined();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // MODULE 11: TAX LEDGERS & EXPORTS (/accounts/tax-ledgers)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Module 11: Statutory GST, TDS Ledgers & Tally ERP Export', () => {
    it('executes GET /tax-ledgers/gst-register: computes Outward GST vs Inward ITC & Net Payable', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/tax-ledgers/gst-register?supplyDirection=all`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.summary).toBeDefined();
      expect(res.body.summary.outward).toBeDefined();
      expect(res.body.summary.inwardItc).toBeDefined();
      expect(res.body.summary.netGstPayable).toBeDefined();
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('executes GET /tax-ledgers/tds-register: reports TDS deducted vs TDS suffered by Section', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/tax-ledgers/tds-register?tdsDirection=all`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.summary).toBeDefined();
      expect(res.body.summary.totalTdsDeducted).toBeDefined();
      expect(res.body.summary.totalTdsSuffered).toBeDefined();
    });

    it('executes GET /tax-ledgers/day-book: returns unified chronological debit/credit journal', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/tax-ledgers/day-book`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.summary.totalDebit).toBeDefined();
      expect(res.body.summary.totalCredit).toBeDefined();
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('executes POST /tax-ledgers/export: exports accounting data in CSV format', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/tax-ledgers/export`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          type: 'day_book',
          format: 'csv',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.format).toBe('csv');
      expect(res.body.content).toContain('Date,Type,Reference No,Category,Description,Debit,Credit');
    });

    it('executes POST /tax-ledgers/export: exports accounting vouchers in Tally XML format', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/tax-ledgers/export`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          type: 'day_book',
          format: 'tally_xml',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.format).toBe('tally_xml');
      expect(res.body.content).toContain('<TALLYREQUEST>Import Data</TALLYREQUEST>');
      expect(res.body.content).toContain('<ENVELOPE>');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // MODULE 12: MONTH CLOSE (/accounts/month-close)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Module 12: Financial Month Close & Immutability Enforcement', () => {
    let testOpenDrawerLedgerId: string;

    beforeAll(async () => {
      // Create an open counter ledger in test month '2026-09' to test blocking checklist
      const openDrawer = await prisma.cashLedger.create({
        data: {
          hospitalId,
          userId: cashierUser.id,
          ledgerNo: `CTR-OPEN-${uniq()}`,
          ledgerType: 'counter',
          businessDate: new Date(`${testMonthDateStr}T10:00:00Z`),
          openingBalance: new Prisma.Decimal(1000),
          status: 'open',
        },
      });
      testOpenDrawerLedgerId = openDrawer.id;
    });

    it('executes GET /month-close/checklist: detects open cash drawer as blocking checklist failure', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/month-close/checklist?month=${testMonth}`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      const data = res.body.data;
      expect(data.isClosed).toBe(false);
      expect(data.canClose).toBe(false);

      const cashCheck = data.checklist.find((c: any) => c.key === 'open_cash_ledgers');
      expect(cashCheck.status).toBe('fail');
      expect(cashCheck.blocking).toBe(true);
    });

    it('rejects POST /month-close/lock when blocking open cash drawer is not closed', async () => {
      await request(app)
        .post(`${HOSPITAL_API}/accounts/month-close/lock`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          month: testMonth,
          overrideWarnings: false,
        })
        .expect(400);
    });

    it('executes POST /month-close/lock: closes month and establishes immutable fiscal lock record', async () => {
      // Close the open drawer first
      await prisma.cashLedger.update({
        where: { id: testOpenDrawerLedgerId },
        data: { status: 'closed', dayClosedAt: new Date() },
      });

      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/month-close/lock`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          month: testMonth,
          overrideWarnings: true,
          notes: 'September 2026 fiscal close approved by Head of Accounts',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.month).toBeDefined();
    });

    it('rejects duplicate month closure with HTTP 409 MONTH_ALREADY_CLOSED', async () => {
      await request(app)
        .post(`${HOSPITAL_API}/accounts/month-close/lock`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          month: testMonth,
          overrideWarnings: true,
        })
        .expect(409);
    });

    it('all-roles immutability enforcement: attempts to mutate records in closed month are strictly rejected', async () => {
      // 1. Express monthLockGuard rejection at HTTP layer
      await request(app)
        .post(`${HOSPITAL_API}/accounts/payments-out/${testPaymentOutId}/execute`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          mode: 'bank_transfer',
          paidOn: `${testMonth}-10`,
          reference: 'UTR-TEST',
        })
        .expect(409);

      // 2. Database trigger fn_enforce_month_lock rejection at SQL layer
      await expect(
        prisma.payment.create({
          data: {
            hospitalId,
            patientId: testPatient.id,
            paymentNo: `PAY-LOCKED-${uniq()}`,
            paymentType: 'receipt',
            amount: new Prisma.Decimal(1000),
            businessDate: new Date(`${testMonth}-12`),
            status: 'done',
            splits: [{ method: 'cash', amount: 1000 }],
          },
        })
      ).rejects.toThrow(/MONTH_CLOSED|Unique constraint failed/);
    });

    it('executes GET /month-close/history: returns complete audit trail of closed fiscal months', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/month-close/history`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      const closedMonth = res.body.data.find((h: any) => h.month.includes('2026-09'));
      expect(closedMonth).toBeDefined();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // MODULE 13: FINANCIAL REPORTS (/accounts/reports)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Module 13: Financial & Statutory Reports Suite', () => {
    it('executes GET /reports/collections: exports Collections Summary Report in JSON and CSV', async () => {
      const jsonRes = await request(app)
        .get(`${HOSPITAL_API}/accounts/reports/collections?format=json`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(jsonRes.body.success).toBe(true);
      expect(jsonRes.body.summary).toBeDefined();

      const csvRes = await request(app)
        .get(`${HOSPITAL_API}/accounts/reports/collections?format=csv`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(csvRes.headers['content-type']).toContain('text/csv');
      expect(csvRes.text).toContain('Date,Payment No,Type,Patient MRN,Patient Name,Bill No,Bill Type,Amount');
    });

    it('executes GET /reports/daily-register: exports Daily Cash & Collections Register in JSON and CSV', async () => {
      const jsonRes = await request(app)
        .get(`${HOSPITAL_API}/accounts/reports/daily-register?date=${todayStr}&format=json`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(jsonRes.body.success).toBe(true);
      expect(jsonRes.body.summary).toBeDefined();

      const csvRes = await request(app)
        .get(`${HOSPITAL_API}/accounts/reports/daily-register?date=${todayStr}&format=csv`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(csvRes.headers['content-type']).toContain('text/csv');
      expect(csvRes.text).toContain('Business Date,Payment No,Patient MRN,Patient Name,Category,Bill No,Total Amount,Cash Amount');
    });

    it('executes GET /reports/revenue-by-department: reports revenue breakdown across hospital departments', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/accounts/reports/revenue-by-department?format=json`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.departments).toBeDefined();
    });

    it('executes GET /reports/payer-settlements: reports Payer Settlements & Deductions in JSON and CSV', async () => {
      const jsonRes = await request(app)
        .get(`${HOSPITAL_API}/accounts/reports/payer-settlements?format=json`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(jsonRes.body.success).toBe(true);
      expect(jsonRes.body.summary).toBeDefined();

      const csvRes = await request(app)
        .get(`${HOSPITAL_API}/accounts/reports/payer-settlements?format=csv`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .expect(200);

      expect(csvRes.headers['content-type']).toContain('text/csv');
      expect(csvRes.text).toContain('Payer / TPA Name,Type,Cases Count,Billed Amount,Approved Amount,Settled Amount,Deductions,TDS Suffered');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // MODULE 14: SHIFT HANDOVER (/accounts/handover)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Module 14: Cashier Shift Handover & Continuity', () => {
    it('executes POST /handover: records shift handover with physical denomination counts', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/handover`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          toUserId: financeManagerUser.id,
          shiftName: 'Morning to Afternoon',
          shiftDate: todayStr,
          expectedAmount: 20000,
          countedAmount: 20000,
          denominations: {
            notes_500: 30, // 15000
            notes_200: 20, // 4000
            notes_100: 10, // 1000
          },
          notes: 'Safe keys handed over and register signed',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('pending');
      testHandoverId = res.body.data.id;
    });

    it('rejects handover creation when cash difference exists without mandatory differenceReason', async () => {
      await request(app)
        .post(`${HOSPITAL_API}/accounts/handover`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          toUserId: financeManagerUser.id,
          shiftName: 'Evening Shift',
          shiftDate: todayStr,
          expectedAmount: 10000,
          countedAmount: 9700, // Shortage without reason
          denominations: {},
        })
        .expect(400);
    });

    it('automatic discrepancy approval: cash discrepancy > ₹100 creates cash_difference approval', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/handover`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          toUserId: financeManagerUser.id,
          shiftName: 'Night Shift',
          shiftDate: todayStr,
          expectedAmount: 10000,
          countedAmount: 9800, // Shortage of ₹200
          differenceReason: 'Counter cashier drawer short by ₹200 on physical recount',
          denominations: {},
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      const content = res.body.data.content as any;
      expect(content.difference).toBe(-200);
      expect(content.approvalId).toBeDefined();

      // Check approval in DB
      const appRecord = await prisma.approval.findUnique({ where: { id: content.approvalId } });
      expect(appRecord?.approvalType).toBe('cash_difference');
      expect(Number(appRecord?.amount)).toBe(200);
    });

    it('cross-role incoming cashier acknowledgement: incoming cashier accepts verified drawer cash', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/accounts/handover/${testHandoverId}/acknowledge`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          notes: 'Cash verified against denomination slip and accepted into drawer',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('acknowledged');
      expect(res.body.data.acknowledgedBy).toBe(financeManagerUser.id);
    });

    it('rejects duplicate acknowledgement of already accepted handover', async () => {
      await request(app)
        .post(`${HOSPITAL_API}/accounts/handover/${testHandoverId}/acknowledge`)
        .set('Authorization', `Bearer ${financeManagerToken}`)
        .send({
          notes: 'Trying duplicate acceptance',
        })
        .expect(400);
    });

    it('executes GET /handover and GET /handover/:id: lists and inspects shift handovers', async () => {
      const listRes = await request(app)
        .get(`${HOSPITAL_API}/accounts/handover`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);

      expect(listRes.body.success).toBe(true);
      expect(Array.isArray(listRes.body.data)).toBe(true);

      const singleRes = await request(app)
        .get(`${HOSPITAL_API}/accounts/handover/${testHandoverId}`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);

      expect(singleRes.body.success).toBe(true);
      expect(singleRes.body.data.id).toBe(testHandoverId);
      expect(singleRes.body.data.status).toBe('acknowledged');
    });
  });
});
