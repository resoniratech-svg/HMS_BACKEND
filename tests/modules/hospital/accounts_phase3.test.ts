import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import * as depositsDuesService from '../../../src/modules/hospital/accounts/deposits-dues/depositsDues.service';

describe('Accounts Portal - Phase 3 (Deposits, Refunds, Credit Discharge, Dues & Cheques)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;
  let testPatientId: string;
  let testIpdEncounterId: string;
  let testOpdEncounterId: string;
  let testBillId: string;
  let testBedId: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd'],
    });
    hospitalId = fixture.hospital.id;
    adminUserId = fixture.adminUser.id;

    // 1. Create Ward/Bed Location
    const bed = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'bed',
        code: `BED-${uniq()}`,
        name: 'ICU Bed 01',
        bedStatus: 'occupied',
        status: 'active',
      },
    });
    testBedId = bed.id;

    // 2. Create Patient
    const patient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-${uniq()}`,
        title: 'Mrs',
        fullName: 'Sunita Devi',
        gender: 'female',
        mobile: '9811223344',
      },
    });
    testPatientId = patient.id;

    // 3. Create Admitted IPD Encounter
    const encounter = await prisma.encounter.create({
      data: {
        hospitalId,
        encounterNo: `IPD-${uniq()}`,
        encounterType: 'ipd',
        patientId: testPatientId,
        currentBedId: testBedId,
        status: 'open',
      },
    });
    testIpdEncounterId = encounter.id;

    // 4. Record Deposit Payment (₹5,000)
    await prisma.payment.create({
      data: {
        hospitalId,
        paymentNo: `DEP-${uniq()}`,
        paymentType: 'deposit',
        patientId: testPatientId,
        encounterId: testIpdEncounterId,
        amount: 5000,
        splits: [{ mode: 'cash', amount: 5000 }],
        cashAmount: 5000,
        status: 'done',
        createdBy: adminUserId,
      },
    });

    // 5. Create unbilled charges (₹15,000) -> Creating a Shortfall of ₹10,000
    await prisma.charge.create({
      data: {
        hospitalId,
        patientId: testPatientId,
        encounterId: testIpdEncounterId,
        sourceType: 'procedure',
        serviceCode: 'ICU_DAY',
        serviceName: 'ICU Day Care Package',
        serviceDate: new Date(),
        qty: 1,
        rate: 15000,
        gross: 15000,
        discount: 0,
        net: 15000,
        patientShare: 15000,
        status: 'unbilled',
      },
    });

    // 6. Create a separate OPD Encounter and unpaid bill for dues testing
    const opdEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        encounterNo: `OPD-${uniq()}`,
        encounterType: 'opd',
        patientId: testPatientId,
        status: 'open',
      },
    });
    testOpdEncounterId = opdEncounter.id;

    const bill = await prisma.bill.create({
      data: {
        hospitalId,
        billNo: `BILL-${uniq()}`,
        billType: 'opd',
        patientId: testPatientId,
        encounterId: testOpdEncounterId,
        totals: {
          gross: 4500,
          discount: 500,
          net: 4000,
          paid: 1000,
          balance: 3000,
        },
        status: 'partially_paid',
        verificationStatus: 'verified',
        createdBy: adminUserId,
      },
    });
    testBillId = bill.id;
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id);
    }
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. DEPOSITS & LOW DEPOSIT ALERTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Deposits Management & Alerts', () => {
    it('lists active held deposits and calculates net available deposit balance', async () => {
      const res = await depositsDuesService.listDeposits(hospitalId, {
        status: 'held',
        page: 1,
        limit: 20,
      });

      expect(res.items.length).toBeGreaterThanOrEqual(1);
      const found = res.items.find((item: any) => item.encounterId === testIpdEncounterId);
      expect(found).toBeDefined();
      expect(found.totalDeposited).toBe(5000);
      expect(found.depositBalance).toBe(5000);
      expect(res.totalHeldAmount).toBeGreaterThanOrEqual(5000);
    });

    it('identifies admitted IPD patients with low deposit shortfall', async () => {
      const res = await depositsDuesService.getLowDepositsAlert(hospitalId, {
        page: 1,
        limit: 20,
      });

      expect(res.items.length).toBeGreaterThanOrEqual(1);
      const alert = res.items.find((a: any) => a.encounterId === testIpdEncounterId);
      expect(alert).toBeDefined();
      expect(alert.depositBalance).toBe(5000);
      expect(alert.unbilledCharges).toBe(15000);
      expect(alert.totalLiability).toBe(15000);
      expect(alert.shortfall).toBe(10000); // 15000 - 5000 = 10000 shortfall
      expect(alert.bedLocation).toContain('ICU Bed 01');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. REFUND REQUESTS & BANK PAYOUT
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Refund Requests & Bank Payout', () => {
    let refundApprovalId: string;
    let refundPaymentId: string;

    beforeAll(async () => {
      // Create another user to act as requester so admin can approve (separation of duties)
      const requester = await prisma.user.create({
        data: {
          hospitalId,
          email: `requester-${uniq()}@test.com`,
          name: 'Junior Cashier',
          mobile: '9800000001',
          role: 'accounts',
          subRole: 'cashier',
          passwordHash: 'dummy',
          status: 'active',
        },
      });

      const approval = await prisma.approval.create({
        data: {
          hospitalId,
          approvalNo: `APP-${uniq()}`,
          approvalType: 'refund',
          sourceType: 'deposit',
          amount: 1500,
          reason: 'Excess deposit refund requested on patient discharge',
          payload: {
            patientId: testPatientId,
            encounterId: testIpdEncounterId,
            refundType: 'deposit',
          },
          requestedBy: requester.id,
          requestedRole: 'cashier',
          status: 'pending',
        },
      });
      refundApprovalId = approval.id;
    });

    it('lists pending refund approval requests', async () => {
      const res = await depositsDuesService.listRefundRequests(hospitalId, {
        status: 'pending',
        page: 1,
        limit: 20,
      });
      expect(res.items.length).toBeGreaterThanOrEqual(1);
      const found = res.items.find((r) => r.id === refundApprovalId);
      expect(found).toBeDefined();
      expect(Number(found?.amount)).toBe(1500);
    });

    it('prevents self-approval of refund requests', async () => {
      // Create a refund request where requester tries to approve it themselves
      const requester = await prisma.user.create({
        data: {
          hospitalId,
          email: `self-req-${uniq()}@test.com`,
          name: 'Self Approver Cashier',
          mobile: '9800000009',
          role: 'accounts',
          subRole: 'cashier',
          passwordHash: 'dummy',
          status: 'active',
        },
      });

      const selfApproval = await prisma.approval.create({
        data: {
          hospitalId,
          approvalNo: `APP-${uniq()}`,
          approvalType: 'refund',
          sourceType: 'deposit',
          amount: 500,
          reason: 'Test self approval',
          requestedBy: requester.id,
          requestedRole: 'cashier',
          status: 'pending',
        },
      });

      await expect(
        depositsDuesService.decideRefundRequest(
          hospitalId,
          selfApproval.id,
          {
            decision: 'approve',
            payoutMode: 'cash',
          },
          { sub: requester.id, role: 'accounts', subRole: 'cashier', branchId: null }
        )
      ).rejects.toMatchObject({ code: 'CANNOT_SELF_APPROVE' });
    });

    it('enforces sub-role approval limits on refund decisions', async () => {
      const cashierRequester = await prisma.user.create({
        data: {
          hospitalId,
          email: `cashier-req-${uniq()}@test.com`,
          name: 'Regular Cashier',
          mobile: '9800000010',
          role: 'accounts',
          subRole: 'cashier',
          passwordHash: 'dummy',
          status: 'active',
        },
      });

      const highValueApproval = await prisma.approval.create({
        data: {
          hospitalId,
          approvalNo: `APP-${uniq()}`,
          approvalType: 'refund',
          sourceType: 'deposit',
          amount: 5000, // exceeds billing_executive limit of 2000
          reason: 'High value refund request',
          requestedBy: cashierRequester.id,
          requestedRole: 'cashier',
          status: 'pending',
        },
      });

      // billing executive attempt should be rejected due to limit
      await expect(
        depositsDuesService.decideRefundRequest(
          hospitalId,
          highValueApproval.id,
          {
            decision: 'approve',
            payoutMode: 'cash',
          },
          { sub: adminUserId, role: 'accounts', subRole: 'billing_executive', branchId: null }
        )
      ).rejects.toMatchObject({ code: 'LIMIT_EXCEEDED' });
    });

    it('approves refund request within finance manager limit and creates pending bank payment', async () => {
      const actor = {
        sub: adminUserId,
        role: 'hospital_admin',
        subRole: 'finance_manager',
        branchId: null,
      };

      const decisionRes = await depositsDuesService.decideRefundRequest(
        hospitalId,
        refundApprovalId,
        {
          decision: 'approve',
          comment: 'Approved by Finance Manager for NEFT payout',
          payoutMode: 'bank_transfer',
          bankAccountCode: 'HDFC_MAIN',
        },
        actor
      );

      expect(decisionRes.approval.status).toBe('approved');
      expect(decisionRes.payment).toBeDefined();
      expect(decisionRes.payment.paymentType).toBe('deposit_refund');
      expect(decisionRes.payment.status).toBe('done');
      refundPaymentId = decisionRes.payment.id;
    });

    it('marks approved bank-transfer refund as paid with UTR and creates bank reconciliation item', async () => {
      const bankPaidRes = await depositsDuesService.markRefundBankPaid(
        hospitalId,
        refundPaymentId,
        {
          bankAccountCode: 'HDFC_MAIN',
          utrNumber: 'HDFCN26110099887',
          paidDate: new Date().toISOString().slice(0, 10),
          remarks: 'Processed via HDFC Corporate NetBanking',
        },
        adminUserId
      );

      expect(bankPaidRes.payment.status).toBe('done');
      expect(bankPaidRes.payment.bankItemId).toBe(bankPaidRes.bankItem.id);
      expect(bankPaidRes.bankItem.itemType).toBe('payer_transfer');
      expect(bankPaidRes.bankItem.reference).toBe('HDFCN26110099887');
      expect(bankPaidRes.bankItem.status).toBe('cleared');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. CREDIT DISCHARGE DECISIONS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Credit Discharge Decisions', () => {
    let creditApprovalId: string;

    beforeAll(async () => {
      const requester = await prisma.user.create({
        data: {
          hospitalId,
          email: `doc-req-${uniq()}@test.com`,
          name: 'Staff Requester',
          mobile: '9800000002',
          role: 'doctor',
          passwordHash: 'dummy',
          status: 'active',
        },
      });

      const approval = await prisma.approval.create({
        data: {
          hospitalId,
          approvalNo: `APP-${uniq()}`,
          approvalType: 'credit_discharge',
          sourceType: 'encounter',
          sourceId: testIpdEncounterId,
          amount: 25000,
          reason: 'Emergency post-op discharge on company guarantee letter',
          payload: {
            patientId: testPatientId,
            encounterId: testIpdEncounterId,
          },
          requestedBy: requester.id,
          requestedRole: 'doctor',
          status: 'pending',
        },
      });
      creditApprovalId = approval.id;
    });

    it('lists pending credit discharge requests and approves decision', async () => {
      const list = await depositsDuesService.listCreditRequests(hospitalId, {
        status: 'pending',
        page: 1,
        limit: 20,
      });
      expect(list.items.length).toBeGreaterThanOrEqual(1);

      const actor = {
        sub: adminUserId,
        role: 'hospital_admin',
        subRole: 'finance_manager',
        branchId: null,
      };

      const decided = await depositsDuesService.decideCreditRequest(
        hospitalId,
        creditApprovalId,
        {
          decision: 'approve',
          comment: 'Approved subject to undertaking submission',
          approvedCreditLimit: 25000,
        },
        actor
      );

      expect(decided.status).toBe('approved');
      expect((decided.payload as any).approvedCreditLimit).toBe(25000);
    });

    it('prevents self-approval of credit discharge requests', async () => {
      const selfRequester = await prisma.user.create({
        data: {
          hospitalId,
          email: `doc-self-${uniq()}@test.com`,
          name: 'Self Doctor',
          mobile: '9800000011',
          role: 'doctor',
          passwordHash: 'dummy',
          status: 'active',
        },
      });

      const selfApproval = await prisma.approval.create({
        data: {
          hospitalId,
          approvalNo: `APP-${uniq()}`,
          approvalType: 'credit_discharge',
          sourceType: 'encounter',
          sourceId: testIpdEncounterId,
          amount: 10000,
          reason: 'Test self credit discharge',
          requestedBy: selfRequester.id,
          requestedRole: 'doctor',
          status: 'pending',
        },
      });

      await expect(
        depositsDuesService.decideCreditRequest(
          hospitalId,
          selfApproval.id,
          { decision: 'approve' },
          { sub: selfRequester.id, role: 'doctor', branchId: null }
        )
      ).rejects.toMatchObject({ code: 'CANNOT_SELF_APPROVE' });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. PATIENT DUES & RECOVERY
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Patient Dues & Recovery Engine', () => {
    it('lists patient dues and computes ageing summary buckets', async () => {
      const duesRes = await depositsDuesService.listPatientDues(hospitalId, {
        ageing: 'all',
        page: 1,
        limit: 20,
      });

      expect(duesRes.items.length).toBeGreaterThanOrEqual(1);
      const due = duesRes.items.find((d: any) => d.billId === testBillId);
      expect(due).toBeDefined();
      expect(due.balanceDue).toBe(3000);
      expect(due.ageingBucket).toBe('0-30');
      expect(duesRes.summary.totalOutstanding).toBeGreaterThanOrEqual(3000);
      expect(duesRes.summary.buckets['0-30']).toBeGreaterThanOrEqual(3000);
    });

    it('records due payment reminder dispatch', async () => {
      const reminder = await depositsDuesService.sendDueReminder(
        hospitalId,
        testBillId,
        { channel: 'both', customMessage: 'Friendly reminder to clear pending dues' },
        adminUserId
      );

      expect(reminder.success).toBe(true);
      expect(reminder.reminderCount).toBe(1);
      expect(reminder.patientMobile).toBe('9811223344');
    });

    it('generates secure patient due online payment link', async () => {
      const linkRes = await depositsDuesService.generateDuePaymentLink(hospitalId, testBillId, {
        expiresInDays: 7,
      });

      expect(linkRes.paymentLink).toMatch(/^https:\/\/pay\.hospital\.com\/due\//);
      expect(linkRes.balanceDue).toBe(3000);
      expect(linkRes.token).toBeDefined();
    });

    it('creates write-off approval request for irrecoverable patient dues', async () => {
      const actor = {
        sub: adminUserId,
        role: 'hospital_admin',
        subRole: 'finance_manager',
        branchId: null,
      };

      const writeOff = await depositsDuesService.requestDueWriteOff(
        hospitalId,
        testBillId,
        {
          reason: 'Patient untraceable and phone disconnected after multiple attempts',
          notes: 'Recommended for bad debt write-off by recovery team',
        },
        actor
      );

      expect(writeOff.approvalType).toBe('write_off');
      expect(Number(writeOff.amount)).toBe(3000);
      expect(writeOff.status).toBe('pending');
    });

    it('rejects duplicate pending write-off requests for the same bill', async () => {
      const actor = {
        sub: adminUserId,
        role: 'hospital_admin',
        subRole: 'finance_manager',
        branchId: null,
      };

      await expect(
        depositsDuesService.requestDueWriteOff(
          hospitalId,
          testBillId,
          { reason: 'Second write-off attempt' },
          actor
        )
      ).rejects.toMatchObject({ code: 'DUPLICATE_WRITE_OFF_REQUEST' });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. CHEQUES DESK & BOUNCE REVERSAL
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Cheques Desk & Bounce Reversal', () => {
    let chequeBankItemId: string;
    let chequeBillId: string;
    let chequePaymentId: string;

    beforeAll(async () => {
      // Create a bill that was fully paid by cheque
      const chequeBill = await prisma.bill.create({
        data: {
          hospitalId,
          billNo: `BILL-CHQ-${uniq()}`,
          billType: 'opd',
          patientId: testPatientId,
          encounterId: testOpdEncounterId,
          totals: {
            gross: 8000,
            discount: 0,
            net: 8000,
            paid: 8000,
            balance: 0,
          },
          status: 'paid',
          createdBy: adminUserId,
        },
      });
      chequeBillId = chequeBill.id;

      // Create BankItem representing cheque received
      const chequeItem = await prisma.bankItem.create({
        data: {
          hospitalId,
          bankAccountCode: 'HDFC_MAIN',
          itemType: 'cheque_received',
          txnDate: new Date(),
          amount: 8000,
          reference: 'CHQ-882211',
          description: 'State Bank of India Cheque #882211',
          status: 'expected',
          createdBy: adminUserId,
        },
      });
      chequeBankItemId = chequeItem.id;

      // Link Payment to the cheque bank item
      const chqPay = await prisma.payment.create({
        data: {
          hospitalId,
          paymentNo: `PAY-CHQ-${uniq()}`,
          paymentType: 'receipt',
          patientId: testPatientId,
          billId: chequeBillId,
          amount: 8000,
          splits: [{ mode: 'cheque', amount: 8000, chequeNo: 'CHQ-882211' }],
          bankItemId: chequeBankItemId,
          status: 'done',
          createdBy: adminUserId,
        },
      });
      chequePaymentId = chqPay.id;
    });

    it('lists received cheques in cheques desk', async () => {
      const res = await depositsDuesService.listCheques(hospitalId, {
        status: 'expected',
        page: 1,
        limit: 20,
      });

      expect(res.items.length).toBeGreaterThanOrEqual(1);
      const found = res.items.find((c) => c.id === chequeBankItemId);
      expect(found).toBeDefined();
      expect(found?.reference).toBe('CHQ-882211');
    });

    it('deposits cheque in bank account', async () => {
      const deposited = await depositsDuesService.depositCheque(
        hospitalId,
        chequeBankItemId,
        {
          bankAccountCode: 'HDFC_MAIN',
          depositDate: new Date().toISOString().slice(0, 10),
        },
        adminUserId
      );

      expect(deposited.status).toBe('deposited');
    });

    it('clears cheque upon bank realization', async () => {
      const cleared = await depositsDuesService.clearCheque(
        hospitalId,
        chequeBankItemId,
        {
          clearanceDate: new Date().toISOString().slice(0, 10),
        },
        adminUserId
      );

      expect(cleared.status).toBe('cleared');
    });

    it('reverses bounced cheque, marks payment reversed, and reopens patient bill due', async () => {
      const bounceRes = await depositsDuesService.bounceCheque(
        hospitalId,
        chequeBankItemId,
        {
          bounceReason: 'Insufficient funds (Funds Insufficient - Return Code 01)',
          bounceCharges: 350,
          notes: 'Returned unpaid by clearing house',
        },
        adminUserId
      );

      // 1. Verify BankItem status
      expect(bounceRes.bankItem.status).toBe('bounced');
      expect(Number(bounceRes.bankItem.charges)).toBe(350);

      // 2. Verify Payment reversed / cancelled
      expect(bounceRes.reversedPayments.length).toBe(1);
      expect(bounceRes.reversedPayments[0].status).toBe('cancelled');

      // 3. Verify Patient Bill Reopened with full due!
      expect(bounceRes.reopenedBills.length).toBe(1);
      const reopened = bounceRes.reopenedBills[0];
      expect(reopened.id).toBe(chequeBillId);
      expect(reopened.status).toBe('unpaid');
      expect(Number(reopened.totals.paid)).toBe(0);
      expect(Number(reopened.totals.balance)).toBe(8000);
      expect(reopened.verification.cheque_bounce_alert).toBeDefined();
    });

    it('rejects bouncing or clearing an already bounced cheque', async () => {
      await expect(
        depositsDuesService.bounceCheque(
          hospitalId,
          chequeBankItemId,
          { bounceReason: 'Duplicate bounce call', bounceCharges: 100 },
          adminUserId
        )
      ).rejects.toMatchObject({ code: 'ALREADY_BOUNCED' });

      await expect(
        depositsDuesService.clearCheque(
          hospitalId,
          chequeBankItemId,
          { clearanceDate: new Date().toISOString().slice(0, 10) },
          adminUserId
        )
      ).rejects.toMatchObject({ code: 'CHEQUE_ALREADY_BOUNCED' });
    });
  });
});
