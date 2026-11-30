import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import * as payerSplitService from '../../../src/modules/hospital/core/payer/payerSplit.service';
import * as insuranceService from '../../../src/modules/hospital/accounts/payer-cases/insurance/insurance.service';
import { compileClaimPackPdf } from '../../../src/modules/hospital/accounts/payer-cases/common/claimPack.service';

describe('Accounts Portal - Phase 4 (Payer-Split Service & Insurance / TPA Desk)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;
  let testPatientId: string;
  let testEncounterId: string;
  let testInsurerPartyId: string;
  let testTpaPartyId: string;
  let insuranceCaseId: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd'],
    });
    hospitalId = fixture.hospital.id;
    adminUserId = fixture.adminUser.id;

    // 1. Create Insurer & TPA Parties
    const insurer = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'insurer',
        code: `INS-${uniq()}`,
        name: 'Star Health & Allied Insurance',
        attributes: {
          non_payable: ['gloves', 'mask', 'admin_fee', 'sanitizer'],
          co_pay_percent: 10,
          room_rent_cap: 3000,
          proportionate_deduction: true,
        },
        status: 'active',
      },
    });
    testInsurerPartyId = insurer.id;

    const tpa = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'tpa',
        code: `TPA-${uniq()}`,
        name: 'Medi Assist Insurance TPA Pvt Ltd',
        attributes: {},
        status: 'active',
      },
    });
    testTpaPartyId = tpa.id;

    // 2. Create Patient & IPD Encounter
    const patient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-${uniq()}`,
        title: 'Mr',
        fullName: 'Anil Deshmukh',
        gender: 'male',
        mobile: '9822334455',
      },
    });
    testPatientId = patient.id;

    const encounter = await prisma.encounter.create({
      data: {
        hospitalId,
        encounterNo: `ENC-${uniq()}`,
        encounterType: 'ipd',
        patientId: testPatientId,
        status: 'open',
      },
    });
    testEncounterId = encounter.id;
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id);
    }
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. SHARED PAYER-SPLIT SERVICE TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Shared Payer-Split Service Engine', () => {
    it('calculates non-payables, room-rent proportionate deductions, co-pay, and pre-auth ceiling', async () => {
      // Charges scenario:
      // Room Rent: ₹5,000/day (cap is ₹3,000 -> ratio = 3000/5000 = 0.6)
      // Doctor Visit: ₹2,000 (subject to proportionate deduction -> allowed 0.6*2000 = 1200, prop deduction 800)
      // Non-payable Gloves: ₹500 (100% patient share)
      // Pharmacy Medicine: ₹4,000 (not subject to room rent prop deduction, but eligible for 10% co-pay)
      const charges: payerSplitService.ChargeToSplit[] = [
        {
          serviceCode: 'BED_DELUXE',
          serviceName: 'Deluxe Room Bed Rent',
          sourceType: 'bed',
          qty: 1,
          rate: 5000,
          gross: 5000,
          discount: 0,
          net: 5000,
        },
        {
          serviceCode: 'DOC_VISIT',
          serviceName: 'Consultant Doctor Daily Visit',
          sourceType: 'doctor_visit',
          qty: 1,
          rate: 2000,
          gross: 2000,
          discount: 0,
          net: 2000,
        },
        {
          serviceCode: 'SURG_GLOVES',
          serviceName: 'Surgical Gloves Disposable',
          sourceType: 'consumable',
          qty: 5,
          rate: 100,
          gross: 500,
          discount: 0,
          net: 500,
        },
        {
          serviceCode: 'MED_IV_CEFT',
          serviceName: 'Inj Ceftriaxone 1g IV',
          sourceType: 'pharmacy',
          qty: 4,
          rate: 1000,
          gross: 4000,
          discount: 0,
          net: 4000,
        },
      ];

      const split = await payerSplitService.calculatePayerSplit(hospitalId, charges, {
        payerPartyId: testInsurerPartyId,
        preAuthApprovedAmount: 50000,
      });

      expect(split.gross).toBe(11500);
      expect(split.net).toBe(11500);

      // Gloves should be non-payable
      expect(split.totalNonPayable).toBe(500);

      // Proportionate deduction:
      // On Bed: 5000 * (1 - 0.6) = 2000 prop deduction
      // On Doc: 2000 * (1 - 0.6) = 800 prop deduction
      // Total prop deduction = 2800
      expect(split.totalProportionateDeduction).toBe(2800);

      // Co-pay (10%) on remaining eligible:
      // Bed eligible = 3000 -> 10% co-pay = 300
      // Doc eligible = 1200 -> 10% co-pay = 120
      // Pharmacy eligible = 4000 -> 10% co-pay = 400
      // Total co-pay = 820
      expect(split.totalCoPay).toBe(820);

      // Total Payer Share = Net (11500) - NonPayable (500) - PropDeduction (2800) - CoPay (820) = 7380
      expect(split.finalPayerShare).toBe(7380);

      // Patient Share = 500 (non-payable) + 2800 (prop deduction) + 820 (co-pay) = 4120
      expect(split.finalPatientShare).toBe(4120);

      // Sum of payer + patient share must equal net total
      expect(split.finalPayerShare + split.finalPatientShare).toBe(split.net);
    });

    it('enforces pre-auth approved ceiling cap and transfers excess to patient share', async () => {
      const charges: payerSplitService.ChargeToSplit[] = [
        {
          serviceCode: 'SURGERY_LAP',
          serviceName: 'Laparoscopic Appendectomy',
          sourceType: 'surgery',
          qty: 1,
          rate: 60000,
          gross: 60000,
          discount: 0,
          net: 60000,
        },
      ];

      // Policy has 0% co-pay, but pre-auth ceiling is ₹40,000
      const split = await payerSplitService.calculatePayerSplit(hospitalId, charges, {
        policy: {
          coPayPercent: 0,
          exclusions: [],
        },
        preAuthApprovedAmount: 40000,
      });

      expect(split.finalPayerShare).toBe(40000);
      expect(split.excessOverPreAuth).toBe(20000);
      expect(split.finalPatientShare).toBe(20000);
    });

    it('persists calculated split shares directly to database charges using applyPayerSplitToCharges', async () => {
      // Create 2 charges in DB for testEncounterId
      const chg1 = await prisma.charge.create({
        data: {
          hospitalId,
          patientId: testPatientId,
          encounterId: testEncounterId,
          sourceType: 'bed_stay',
          serviceCode: 'BED_ICU',
          serviceName: 'ICU Bed Rent',
          serviceDate: new Date(),
          qty: 1,
          rate: 4000,
          gross: 4000,
          discount: 0,
          net: 4000,
          patientShare: 4000,
          status: 'unbilled',
        },
      });

      const chg2 = await prisma.charge.create({
        data: {
          hospitalId,
          patientId: testPatientId,
          encounterId: testEncounterId,
          sourceType: 'consumable',
          serviceCode: 'GLOVES_LATEX',
          serviceName: 'Surgical Latex Gloves',
          serviceDate: new Date(),
          qty: 2,
          rate: 250,
          gross: 500,
          discount: 0,
          net: 500,
          patientShare: 500,
          status: 'unbilled',
        },
      });

      const summary = await payerSplitService.applyPayerSplitToCharges(hospitalId, testEncounterId, {
        payerPartyId: testInsurerPartyId,
        preAuthApprovedAmount: 50000,
      });

      expect(summary.items.length).toBeGreaterThanOrEqual(2);

      // Verify chg2 in DB was marked non-payable
      const updatedChg2 = await prisma.charge.findUniqueOrThrow({ where: { id: chg2.id } });
      expect(updatedChg2.nonPayable).toBe(true);
      expect(Number(updatedChg2.payerShare)).toBe(0);
      expect(Number(updatedChg2.patientShare)).toBe(500);

      // Verify chg1 in DB has payerShare > 0
      const updatedChg1 = await prisma.charge.findUniqueOrThrow({ where: { id: chg1.id } });
      expect(Number(updatedChg1.payerShare)).toBeGreaterThan(0);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. INSURANCE (TPA) DESK LIFECYCLE & QUERY ROUNDTRIP
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Insurance (TPA) Desk Lifecycle & Query Roundtrip', () => {
    it('creates an insurance payer case and syncs encounter payer status', async () => {
      const payerCase = await insuranceService.createInsuranceCase(
        hospitalId,
        {
          encounterId: testEncounterId,
          patientId: testPatientId,
          payerPartyId: testInsurerPartyId,
          tpaPartyId: testTpaPartyId,
          policy: {
            policyNo: 'POL-STAR-992211',
            memberId: 'MEM-778899',
            sumInsured: 500000,
            roomRentCap: 3000,
            coPayPercent: 10,
          },
          estimateAmount: 65000,
        },
        adminUserId
      );

      expect(payerCase.caseNo).toMatch(/^CASE-/);
      expect(payerCase.caseType).toBe('insurance');
      expect(payerCase.status).toBe('new');
      insuranceCaseId = payerCase.id;

      // Verify encounter fields synchronized
      const enc = await prisma.encounter.findUniqueOrThrow({ where: { id: testEncounterId } });
      expect(enc.payerType).toBe('insurance');
      expect(enc.payerCaseId).toBe(payerCase.id);
      expect(enc.payerPartyId).toBe(testInsurerPartyId);
    });

    it('records eligibility verification', async () => {
      const res = await insuranceService.checkEligibility(
        hospitalId,
        insuranceCaseId,
        {
          eligibility: 'eligible',
          notes: 'Policy active, sum insured intact, 2-year PED waiting clear',
          sumInsuredAvailable: 500000,
        },
        adminUserId
      );

      expect(res.eligibility).toBe('eligible');
      expect(res.status).toBe('verified');
    });

    it('submits initial pre-authorization request and marks encounter pending', async () => {
      const res = await insuranceService.requestPreauth(
        hospitalId,
        insuranceCaseId,
        {
          requestedAmount: 50000,
          provisionalDiagnosis: 'Acute Appendicitis with Localized Peritonitis',
          plannedProcedure: 'Laparoscopic Appendectomy',
          roomCategory: 'Single Private',
        },
        adminUserId
      );

      expect(res.status).toBe('preauth_submitted');
      expect(Number(res.estimateAmount)).toBe(50000);

      const enc = await prisma.encounter.findUniqueOrThrow({ where: { id: testEncounterId } });
      expect(enc.payerStatus).toBe('pending');
    });

    it('records initial pre-authorization approval and syncs approved amount to encounter', async () => {
      const res = await insuranceService.recordPreauthDecision(
        hospitalId,
        insuranceCaseId,
        {
          decision: 'approved',
          approvedAmount: 40000,
          authorizationNo: 'AUTH-STAR-881122',
          conditions: 'Approved subject to final discharge bill and histopathology report',
        },
        adminUserId
      );

      expect(res.status).toBe('approved');
      expect(Number(res.approvedInitial)).toBe(40000);
      expect(Number(res.approvedCurrent)).toBe(40000);

      const enc = await prisma.encounter.findUniqueOrThrow({ where: { id: testEncounterId } });
      expect(enc.payerStatus).toBe('approved');
      expect(Number(enc.approvedAmount)).toBe(40000);
    });

    it('handles TPA query roundtrip (records query and submits doctor response)', async () => {
      // 1. TPA raises query
      const queryRes = await insuranceService.recordPayerQuery(
        hospitalId,
        insuranceCaseId,
        {
          queryText: 'Please provide USG abdomen report and duration of abdominal pain',
          targetRole: 'doctor',
          deadline: '2026-11-15T18:00:00.000Z',
        },
        adminUserId
      );
      expect(queryRes.status).toBe('query_raised');

      // 2. Doctor / Insurance desk answers query
      const responseRes = await insuranceService.respondToPayerQuery(
        hospitalId,
        insuranceCaseId,
        {
          responseText: 'USG report attached showing 8mm inflamed appendix. Pain started 2 days prior to admission.',
          supportingDocuments: ['https://s3.amazonaws.com/hms/usg_report.pdf'],
        },
        adminUserId
      );

      expect(responseRes.status).toBe('query_answered');
      const conditions = responseRes.conditions as any;
      expect(conditions.queries[0].status).toBe('answered');
    });

    it('requests enhancement and approves additional coverage', async () => {
      // Request enhancement
      await insuranceService.requestEnhancement(
        hospitalId,
        insuranceCaseId,
        {
          requestedAmount: 15000,
          additionalReason: 'Extended antibiotic course and ICU monitoring post-op',
          currentChargesTotal: 52000,
        },
        adminUserId
      );

      // Approve enhancement to ₹52,000
      const decisionRes = await insuranceService.recordEnhancementDecision(
        hospitalId,
        insuranceCaseId,
        {
          decision: 'approved',
          approvedCurrent: 52000,
          authorizationNo: 'AUTH-ENH-991122',
        },
        adminUserId
      );

      expect(decisionRes.status).toBe('enhanced');
      expect(Number(decisionRes.approvedCurrent)).toBe(52000);

      const enc = await prisma.encounter.findUniqueOrThrow({ where: { id: testEncounterId } });
      expect(Number(enc.approvedAmount)).toBe(52000);
    });

    it('records final discharge approval and updates encounter to final_approved', async () => {
      const res = await insuranceService.approveDischarge(
        hospitalId,
        insuranceCaseId,
        {
          approvedFinal: 50000,
          finalAuthLetterNo: 'FINAL-AUTH-990011',
          deductions: [{ reason: 'Gloves & non-medical consumable items', amount: 2000 }],
          coPayAmount: 5000,
        },
        adminUserId
      );

      expect(res.status).toBe('final_approved');
      expect(Number(res.approvedFinal)).toBe(50000);

      const enc = await prisma.encounter.findUniqueOrThrow({ where: { id: testEncounterId } });
      expect(enc.payerStatus).toBe('final_approved');
      expect(Number(enc.approvedAmount)).toBe(50000);
    });

    it('generates claim pack PDF dossier with cover sheet', async () => {
      const pdfBuffer = await compileClaimPackPdf(hospitalId, insuranceCaseId);
      expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
      expect(pdfBuffer.length).toBeGreaterThan(1000);
      expect(pdfBuffer.slice(0, 5).toString('ascii')).toBe('%PDF-');
    });

    it('records claim dispatch to TPA portal', async () => {
      const dispatched = await insuranceService.recordClaimDispatch(
        hospitalId,
        insuranceCaseId,
        {
          mode: 'portal',
          portalSubmissionId: 'PORTAL-SUB-889922',
          dispatchDate: new Date().toISOString().slice(0, 10),
          claimAmount: 50000,
        },
        adminUserId
      );

      expect(dispatched.status).toBe('claim_submitted');
      expect((dispatched.claim as any).portalSubmissionId).toBe('PORTAL-SUB-889922');
    });

    it('records settlement advice with TDS deduction, creates payer receipt payment, and closes case', async () => {
      const settlementRes = await insuranceService.recordSettlement(
        hospitalId,
        insuranceCaseId,
        {
          settlementDate: new Date().toISOString().slice(0, 10),
          claimedAmount: 50000,
          settledAmount: 45000, // ₹45,000 received
          tdsDeducted: 5000,    // ₹5,000 TDS deducted (Section 194J)
          deductions: [{ reason: 'Consumables disallowed', amount: 1500 }],
          bankAccountCode: 'HDFC_MAIN',
          paymentRef: 'NEFT-STAR-77889911',
          notes: 'Settled as per cashless agreement',
        },
        adminUserId
      );

      expect(settlementRes.payerCase.status).toBe('settled');
      expect(settlementRes.payerCase.closedAt).toBeDefined();

      // Verify payment of type 'payer_receipt'
      expect(settlementRes.payment.paymentType).toBe('payer_receipt');
      expect(Number(settlementRes.payment.amount)).toBe(45000);
      expect(Number(settlementRes.payment.tdsAmount)).toBe(5000);
      expect(settlementRes.payment.payerCaseId).toBe(insuranceCaseId);
    });

    it('creates write-off approval request for short settlement / deductions', async () => {
      const actor = {
        sub: adminUserId,
        role: 'hospital_admin',
        subRole: 'finance_manager',
        branchId: null,
      };

      const writeOff = await insuranceService.requestPayerWriteOff(
        hospitalId,
        insuranceCaseId,
        {
          reason: 'Disallowed consumable items by Star Health agreed under contract',
          notes: 'Write off requested by Insurance Desk',
        },
        actor
      );

      expect(writeOff.approvalType).toBe('payer_write_off');
      expect(Number(writeOff.amount)).toBe(1500);
      expect(writeOff.status).toBe('pending');
    });

    it('rejects write-off request if payer case has no recorded deductions', async () => {
      // Create a dedicated encounter for this fresh payer case
      const freshEncounter = await prisma.encounter.create({
        data: {
          hospitalId,
          encounterNo: `ENC-FRESH-${uniq()}`,
          encounterType: 'ipd',
          patientId: testPatientId,
          status: 'open',
        },
      });

      const freshCase = await insuranceService.createInsuranceCase(
        hospitalId,
        {
          encounterId: freshEncounter.id,
          patientId: testPatientId,
          payerPartyId: testInsurerPartyId,
          policy: { policyNo: 'POL-NEW-11', memberId: 'MEM-11' },
        },
        adminUserId
      );

      const actor = {
        sub: adminUserId,
        role: 'hospital_admin',
        subRole: 'finance_manager',
        branchId: null,
      };

      await expect(
        insuranceService.requestPayerWriteOff(
          hospitalId,
          freshCase.id,
          { reason: 'Invalid write-off' },
          actor
        )
      ).rejects.toMatchObject({ code: 'NO_DEDUCTIONS_TO_WRITE_OFF' });
    });

    it('handles pre-auth rejection properly and marks encounter rejected', async () => {
      // Create a dedicated encounter for the rejected case
      const rejectEncounter = await prisma.encounter.create({
        data: {
          hospitalId,
          encounterNo: `ENC-REJ-${uniq()}`,
          encounterType: 'ipd',
          patientId: testPatientId,
          status: 'open',
        },
      });

      const rejectCase = await insuranceService.createInsuranceCase(
        hospitalId,
        {
          encounterId: rejectEncounter.id,
          patientId: testPatientId,
          payerPartyId: testInsurerPartyId,
          policy: { policyNo: 'POL-REJ-01', memberId: 'MEM-REJ-01' },
        },
        adminUserId
      );

      const decision = await insuranceService.recordPreauthDecision(
        hospitalId,
        rejectCase.id,
        {
          decision: 'rejected',
          rejectionReason: 'Pre-existing condition excluded under Clause 4.1',
        },
        adminUserId
      );

      expect(decision.status).toBe('rejected');
      const enc = await prisma.encounter.findUniqueOrThrow({ where: { id: rejectEncounter.id } });
      expect(enc.payerStatus).toBe('rejected');
      expect(Number(enc.approvedAmount)).toBe(0);
    });
  });
});
