import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import * as schemeService from '../../../src/modules/hospital/accounts/payer-cases/schemes/schemes.service';
import * as corporateService from '../../../src/modules/hospital/accounts/corporate/corporate.service';

describe('Accounts Portal - Phase 5 (Scheme Desk & Corporate Credit)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;

  // Scheme Fixtures
  let testSchemePartyId: string;
  let schemePatientId: string;
  let schemeEncounterId: string;
  let schemeCaseId: string;

  // Corporate Fixtures
  let testCorporatePartyId: string;
  let corporatePatientId1: string;
  let corporateEncounterId1: string;
  let corporateBillId1: string;
  let corporatePatientId2: string;
  let corporateEncounterId2: string;
  let corporateBillId2: string;
  let corporateCaseId: string;
  let corporateInvoiceId: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd'],
    });
    hospitalId = fixture.hospital.id;
    adminUserId = fixture.adminUser.id;

    // ─────────────────────────────────────────────────────────────────────────
    // 1. SCHEME TEST FIXTURES
    // ─────────────────────────────────────────────────────────────────────────
    const schemeParty = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'scheme',
        code: `SCHEME-${uniq()}`,
        name: 'Dr. YSR Aarogyasri Health Care Trust',
        status: 'active',
        attributes: {
          schemeCode: 'YSR_AAROGYASRI',
          state: 'Andhra Pradesh',
        },
      },
    });
    testSchemePartyId = schemeParty.id;

    const schemePatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-SCH-${uniq()}`,
        title: 'Mrs',
        fullName: 'Lakshmi Devi',
        gender: 'female',
        mobile: '9848012345',
      },
    });
    schemePatientId = schemePatient.id;

    const schemeEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        encounterNo: `ENC-SCH-${uniq()}`,
        encounterType: 'ipd',
        patientId: schemePatientId,
        status: 'open',
      },
    });
    schemeEncounterId = schemeEncounter.id;

    // ─────────────────────────────────────────────────────────────────────────
    // 2. CORPORATE TEST FIXTURES
    // ─────────────────────────────────────────────────────────────────────────
    const corporateParty = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'corporate',
        code: `CORP-${uniq()}`,
        name: 'Tata Consultancy Services Ltd',
        gstin: '36AAACT2727Q1ZT',
        status: 'active',
        contact: {
          contactPerson: 'Kalyan Chakravarthy',
          email: 'accounts.tcs@tata.com',
          phone: '040-66778899',
        },
        attributes: {
          pan: 'AAACT2727Q',
          creditPeriodDays: 30,
          creditLimit: 500000,
        },
      },
    });
    testCorporatePartyId = corporateParty.id;

    // Corporate Patient 1 & Bill 1
    const corpPat1 = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-CRP1-${uniq()}`,
        title: 'Mr',
        fullName: 'Suresh Varma',
        gender: 'male',
        mobile: '9900112233',
      },
    });
    corporatePatientId1 = corpPat1.id;

    const corpEnc1 = await prisma.encounter.create({
      data: {
        hospitalId,
        encounterNo: `ENC-CRP1-${uniq()}`,
        encounterType: 'opd',
        patientId: corporatePatientId1,
        status: 'open',
      },
    });
    corporateEncounterId1 = corpEnc1.id;

    const corpBill1 = await prisma.bill.create({
      data: {
        hospitalId,
        billNo: `BIL-CRP1-${uniq()}`,
        billType: 'opd',
        patientId: corporatePatientId1,
        encounterId: corporateEncounterId1,
        status: 'unpaid',
        verificationStatus: 'verified',
        payerType: 'corporate',
        payerPartyId: testCorporatePartyId,
        totals: {
          gross: 15000,
          discount: 0,
          net: 15000,
        },
      },
    });
    corporateBillId1 = corpBill1.id;

    // Corporate Patient 2 & Bill 2
    const corpPat2 = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-CRP2-${uniq()}`,
        title: 'Ms',
        fullName: 'Sunita Rao',
        gender: 'female',
        mobile: '9900445566',
      },
    });
    corporatePatientId2 = corpPat2.id;

    const corpEnc2 = await prisma.encounter.create({
      data: {
        hospitalId,
        encounterNo: `ENC-CRP2-${uniq()}`,
        encounterType: 'ipd',
        patientId: corporatePatientId2,
        status: 'open',
      },
    });
    corporateEncounterId2 = corpEnc2.id;

    const corpBill2 = await prisma.bill.create({
      data: {
        hospitalId,
        billNo: `BIL-CRP2-${uniq()}`,
        billType: 'ipd_final',
        patientId: corporatePatientId2,
        encounterId: corporateEncounterId2,
        status: 'unpaid',
        verificationStatus: 'verified',
        payerType: 'corporate',
        payerPartyId: testCorporatePartyId,
        totals: {
          gross: 25000,
          discount: 0,
          net: 25000,
        },
      },
    });
    corporateBillId2 = corpBill2.id;
  });

  afterAll(async () => {
    await prisma.bill.updateMany({
      where: { hospitalId },
      data: { payerInvoiceId: null },
    });
    await prisma.encounter.updateMany({
      where: { hospitalId },
      data: { payerCaseId: null },
    });
    await prisma.payment.deleteMany({ where: { hospitalId } });
    await prisma.payerInvoice.deleteMany({ where: { hospitalId } });
    await prisma.payerCase.deleteMany({ where: { hospitalId } });
    await prisma.bill.deleteMany({ where: { hospitalId } });
    await prisma.encounter.deleteMany({ where: { hospitalId } });
    await prisma.patient.deleteMany({ where: { hospitalId } });
    await prisma.party.deleteMany({ where: { hospitalId } });
    await cleanupHospitalFixture(hospitalId);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 1. SCHEME DESK (AAROGYASRI / PM-JAY) TESTS
  // ───────────────────────────────────────────────────────────────────────────
  describe('Scheme Desk (Aarogyasri / PM-JAY) Lifecycle', () => {
    it('creates a government scheme payer case with package details and links encounter', async () => {
      const schemeCase = await schemeService.createSchemeCase(
        hospitalId,
        {
          encounterId: schemeEncounterId,
          patientId: schemePatientId,
          payerPartyId: testSchemePartyId,
          schemeDetails: {
            schemeName: 'Dr. YSR Aarogyasri Scheme',
            cardNo: 'WAP1234567890',
            beneficiaryId: 'URN-987654321',
            district: 'Guntur',
            state: 'Andhra Pradesh',
            biometricVerified: true,
          },
          package: {
            code: 'S12.01.01',
            name: 'Laparoscopic Cholecystectomy',
            amount: 35000,
            specialty: 'General Surgery',
            preOpChecklist: ['USG Abdomen', 'LFT', 'Viral Markers', 'Pre-op Photograph'],
          },
          estimateAmount: 35000,
        },
        adminUserId
      );

      expect(schemeCase).toBeDefined();
      expect(schemeCase.caseType).toBe('scheme');
      expect(schemeCase.status).toBe('new');
      expect(schemeCase.caseNo).toBeDefined();
      expect(schemeCase.eligibility).toBe('eligible');
      schemeCaseId = schemeCase.id;

      // Verify encounter columns are synchronized
      const enc = await prisma.encounter.findUnique({ where: { id: schemeEncounterId } });
      expect(enc?.payerType).toBe('scheme');
      expect(enc?.payerPartyId).toBe(testSchemePartyId);
      expect(enc?.payerCaseId).toBe(schemeCaseId);
      expect(enc?.payerStatus).toBe('pending');
    });

    it('submits scheme package pre-authorization with biometric token and clinical indication', async () => {
      const updatedCase = await schemeService.submitSchemePreauth(
        hospitalId,
        schemeCaseId,
        {
          clinicalSummary: 'Symptomatic cholelithiasis with recurrent biliary colic.',
          provisionalDiagnosis: 'Chronic Calculous Cholecystitis (K80.1)',
          procedurePlanned: 'Laparoscopic Cholecystectomy',
          biometricToken: 'BIO-AADHAAR-TOKEN-AUTH-882299',
          preOpPhotos: ['https://storage.hms.local/schemes/preop_lakshmi_1.jpg'],
          diagnosticReports: ['USG Abdomen showed multiple calculi in gallbladder'],
          estimatedStayDays: 3,
        },
        adminUserId
      );

      expect(updatedCase.status).toBe('preauth_submitted');
      expect(updatedCase.events).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'scheme_preauth_submitted',
            biometricToken: 'BIO-AADHAAR-TOKEN-AUTH-882299',
          }),
        ])
      );
    });

    it('records preauth sanction decision with approved tariff amount', async () => {
      const decidedCase = await schemeService.decideSchemePreauth(
        hospitalId,
        schemeCaseId,
        {
          decision: 'approved',
          sanctionNo: 'SANCTION-AAROGYA-2026-9921',
          approvedAmount: 35000,
          validUntil: '2026-11-20',
          remarks: 'Pre-auth approved under package S12.01.01',
        },
        adminUserId
      );

      expect(decidedCase.status).toBe('approved');
      expect(Number(decidedCase.approvedInitial)).toBe(35000);
      expect(Number(decidedCase.approvedCurrent)).toBe(35000);

      const enc = await prisma.encounter.findUnique({ where: { id: schemeEncounterId } });
      expect(enc?.payerStatus).toBe('approved');
      expect(Number(enc?.approvedAmount)).toBe(35000);
    });

    it('uploads post-op clinical documents and surgical photos', async () => {
      const docResult = await schemeService.uploadSchemeClinicalDocs(
        hospitalId,
        schemeCaseId,
        {
          documentType: 'post_op_photo',
          url: 'https://storage.hms.local/schemes/postop_lakshmi_gallbladder.jpg',
          description: 'Gallbladder specimen post laparoscopic extraction',
          capturedAt: new Date().toISOString(),
        },
        adminUserId
      );

      expect(docResult).toBeDefined();
      const policy = docResult.policy as any;
      expect(policy.documents).toHaveLength(1);
      expect(policy.documents[0].documentType).toBe('post_op_photo');
    });

    it('records patient discharge approval with post-op photos and biometric token', async () => {
      const dischargeRes = await schemeService.approveSchemeDischarge(
        hospitalId,
        schemeCaseId,
        {
          approvedFinal: 35000,
          dischargeSanctionNo: 'DSANCTION-2026-5511',
          biometricToken: 'BIO-DISCHARGE-PATIENT-TOKEN-4411',
          postOpPhotos: ['https://storage.hms.local/schemes/postop_lakshmi_gallbladder.jpg'],
          dischargeDate: new Date().toISOString().slice(0, 10),
          deductions: [],
        },
        adminUserId
      );

      expect(dischargeRes.status).toBe('final_approved');
      expect(Number(dischargeRes.approvedFinal)).toBe(35000);

      const enc = await prisma.encounter.findUnique({ where: { id: schemeEncounterId } });
      expect(enc?.payerStatus).toBe('final_approved');
      expect(Number(enc?.approvedAmount)).toBe(35000);
    });

    it('generates standardized e-claim XML matching government scheme format and marks claim_submitted', async () => {
      const claimResult = await schemeService.generateSchemeEClaim(
        hospitalId,
        schemeCaseId,
        adminUserId
      );

      expect(claimResult.eclaimXml).toBeDefined();
      expect(claimResult.eclaimXml).toContain('<SchemeEClaim');
      expect(claimResult.eclaimXml).toContain('<PackageCode>S12.01.01</PackageCode>');
      expect(claimResult.eclaimXml).toContain('<ClaimAmount>35000</ClaimAmount>');
      expect(claimResult.eclaimXml).toContain('BIO-DISCHARGE-PATIENT-TOKEN-4411');
      expect(claimResult.payerCase.status).toBe('claim_submitted');
    });

    it('records scheme settlement advice with TDS deduction and creates payer_receipt payment', async () => {
      const settlementDate = new Date().toISOString().slice(0, 10);
      const settled = await schemeService.settleSchemeCase(
        hospitalId,
        schemeCaseId,
        {
          settledAmount: 31500, // 35000 - 3500 (10% TDS)
          tdsAmount: 3500,
          disallowedAmount: 0,
          utrNumber: 'SBIN0008899221144',
          settlementDate,
          disallowedReasons: [],
        },
        adminUserId
      );

      expect(settled.payerCase.status).toBe('settled');
      expect(settled.payment).toBeDefined();
      expect(settled.payment.paymentType).toBe('payer_receipt');
      expect(Number(settled.payment.amount)).toBe(31500);
      expect(Number(settled.payment.tdsAmount)).toBe(3500);
      expect(settled.payment.payerCaseId).toBe(schemeCaseId);
    });

    it('manages post-op free follow-up schedules included under scheme package', async () => {
      const followups = await schemeService.manageFollowups(
        hospitalId,
        schemeCaseId,
        {
          followupSequence: 1,
          scheduledDate: '2026-11-25',
          packageService: '1st Post-op consultation, wound dressing and suture removal (Free)',
          status: 'scheduled',
          notes: 'Patient advised to attend General Surgery OPD with Aarogyasri card',
        },
        adminUserId
      );

      expect(Array.isArray(followups)).toBe(true);
      expect((followups as any[])[0].followupSequence).toBe(1);
      expect((followups as any[])[0].status).toBe('scheduled');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. CORPORATE CREDIT & MONTHLY INVOICING TESTS
  // ───────────────────────────────────────────────────────────────────────────
  describe('Corporate Credit & Invoicing Engine', () => {
    it('creates a corporate credit payer case and sets encounter status to approved', async () => {
      const corpCase = await corporateService.createCorporateCase(
        hospitalId,
        {
          encounterId: corporateEncounterId1,
          patientId: corporatePatientId1,
          payerPartyId: testCorporatePartyId,
          corporateDetails: {
            companyName: 'Tata Consultancy Services Ltd',
            employeeId: 'TCS-889123',
            employeeName: 'Suresh Varma',
            relation: 'self',
            designation: 'Lead Architect',
            creditLimit: 100000,
            authorizationLetterNo: 'TCS-MED-AUTH-2026-004',
          },
          estimateAmount: 15000,
        },
        adminUserId
      );

      expect(corpCase).toBeDefined();
      expect(corpCase.caseType).toBe('corporate');
      expect(corpCase.status).toBe('approved');
      expect(corpCase.eligibility).toBe('eligible');
      corporateCaseId = corpCase.id;

      const enc = await prisma.encounter.findUnique({ where: { id: corporateEncounterId1 } });
      expect(enc?.payerType).toBe('corporate');
      expect(enc?.payerStatus).toBe('approved');
      expect(enc?.payerCaseId).toBe(corporateCaseId);
    });

    it('lists corporate companies and unbilled bills ready for monthly invoicing', async () => {
      const companies = await corporateService.listCorporateCompanies(hospitalId);
      const tcs = companies.find((c) => c.id === testCorporatePartyId);
      expect(tcs).toBeDefined();
      expect(tcs?.name).toBe('Tata Consultancy Services Ltd');

      const unbilled = await corporateService.getUnbilledCorporateBills(
        hospitalId,
        testCorporatePartyId
      );
      expect(unbilled.length).toBeGreaterThanOrEqual(2);
      expect(unbilled.some((b) => b.id === corporateBillId1)).toBe(true);
      expect(unbilled.some((b) => b.id === corporateBillId2)).toBe(true);
    });

    it('generates consolidated monthly corporate invoice linking multiple patient bills with GST', async () => {
      const invoice = await corporateService.generateCorporateInvoice(
        hospitalId,
        {
          payerPartyId: testCorporatePartyId,
          periodFrom: '2026-11-01',
          periodTo: '2026-11-30',
          billIds: [corporateBillId1, corporateBillId2],
          gstRate: 0, // Healthcare services exempt
          notes: 'Monthly corporate invoice for TCS Hyderabad campus employees',
        },
        adminUserId
      );

      expect(invoice).toBeDefined();
      expect(invoice.invoiceNo).toBeDefined();
      expect(invoice.status).toBe('draft');
      expect(Number(invoice.amount)).toBe(40000); // 15000 + 25000
      expect(Number(invoice.total)).toBe(40000);
      expect(Number(invoice.balance)).toBe(40000);
      corporateInvoiceId = invoice.id;

      // Verify bills are now linked to this invoice
      const b1 = await prisma.bill.findUnique({ where: { id: corporateBillId1 } });
      const b2 = await prisma.bill.findUnique({ where: { id: corporateBillId2 } });
      expect(b1?.payerInvoiceId).toBe(corporateInvoiceId);
      expect(b2?.payerInvoiceId).toBe(corporateInvoiceId);
    });

    it('prevents double-invoicing already invoiced bills (409)', async () => {
      await expect(
        corporateService.generateCorporateInvoice(
          hospitalId,
          {
            payerPartyId: testCorporatePartyId,
            periodFrom: '2026-11-01',
            periodTo: '2026-11-30',
            billIds: [corporateBillId1],
            gstRate: 0,
          },
          adminUserId
        )
      ).rejects.toThrow(/already linked/i);
    });

    it('generates downloadable PDF invoice dossier with bill item breakdown', async () => {
      const pdfBuffer = await corporateService.generateCorporateInvoicePdf(
        hospitalId,
        corporateInvoiceId
      );
      expect(pdfBuffer).toBeInstanceOf(Buffer);
      expect(pdfBuffer.length).toBeGreaterThan(500);
      expect(pdfBuffer.toString('utf8', 0, 5)).toBe('%PDF-');
    });

    it('marks corporate invoice as sent', async () => {
      const sent = await corporateService.sendCorporateInvoice(
        hospitalId,
        corporateInvoiceId,
        adminUserId
      );
      expect(sent.status).toBe('sent');
      expect(sent.sentAt).toBeDefined();
    });

    it('receives partial corporate payment with TDS deduction and updates invoice balance', async () => {
      const paymentDate = new Date().toISOString().slice(0, 10);
      const paymentRes = await corporateService.receiveCorporatePayment(
        hospitalId,
        corporateInvoiceId,
        {
          amount: 18000, // Net bank received
          tdsAmount: 2000, // 10% TDS withheld under Sec 194J
          paymentMethod: 'bank_transfer',
          reference: 'UTR-TCS-CORP-PAY-11029',
          paymentDate,
          notes: '50% on-account corporate remittance',
        },
        adminUserId
      );

      expect(paymentRes.invoice.status).toBe('part_paid');
      expect(Number(paymentRes.invoice.received)).toBe(18000);
      expect(Number(paymentRes.invoice.tdsReceived)).toBe(2000);
      expect(Number(paymentRes.invoice.balance)).toBe(20000); // 40000 - 20000 credit

      expect(paymentRes.payment).toBeDefined();
      expect(paymentRes.payment.paymentType).toBe('payer_receipt');
      expect(paymentRes.payment.payerInvoiceId).toBe(corporateInvoiceId);
    });

    it('records Form 16A TDS credit adjustment against the invoice', async () => {
      const tdsResult = await corporateService.recordTdsCredit(
        hospitalId,
        corporateInvoiceId,
        {
          certificateNo: 'FORM16A-TCS-Q3-2026',
          tdsAmount: 500, // Additional TDS credit adjustment
          financialYear: '2026-27',
          quarter: 'Q3',
          notes: 'Quarterly TDS reconciliation credit note',
        },
        adminUserId
      );

      expect(tdsResult.appliedCredit).toBe(500);
      expect(Number(tdsResult.invoice.tdsReceived)).toBe(2500);
      expect(Number(tdsResult.invoice.balance)).toBe(19500);
    });

    it('receives final payment settling the remaining invoice balance in full', async () => {
      const paymentDate = new Date().toISOString().slice(0, 10);
      const finalPayment = await corporateService.receiveCorporatePayment(
        hospitalId,
        corporateInvoiceId,
        {
          amount: 19500,
          tdsAmount: 0,
          paymentMethod: 'bank_transfer',
          reference: 'UTR-TCS-FINAL-CLEARED',
          paymentDate,
          notes: 'Final balance clearance',
        },
        adminUserId
      );

      expect(finalPayment.invoice.status).toBe('paid');
      expect(Number(finalPayment.invoice.balance)).toBe(0);
    });

    it('retrieves corporate ledger statement with 4-bucket ageing breakdown', async () => {
      const statement = await corporateService.getCorporateStatement(
        hospitalId,
        testCorporatePartyId
      );

      expect(statement.company).toBeDefined();
      expect(statement.company.name).toBe('Tata Consultancy Services Ltd');
      expect(statement.summary.totalBilled).toBe(40000);
      expect(statement.summary.totalReceived).toBe(37500);
      expect(statement.summary.totalTds).toBe(2500);
      expect(statement.summary.totalOutstanding).toBe(0);
      expect(statement.ageing).toBeDefined();
      expect(typeof statement.ageing.zeroToThirty).toBe('number');
    });

    it('dispatches payment reminder log for outstanding balance', async () => {
      const reminder = await corporateService.sendCorporateReminder(
        hospitalId,
        testCorporatePartyId,
        {
          reminderType: 'first_reminder',
          recipientEmail: 'accounts.payable@tata.com',
          message: 'Payment reminder for recent monthly statements.',
        },
        adminUserId
      );

      expect(reminder.success).toBe(true);
      expect(reminder.reminderType).toBe('first_reminder');
      expect(reminder.dispatchedTo).toBe('accounts.payable@tata.com');
    });

    it('updates corporate authorization details with letter number and credit limit', async () => {
      const updated = await corporateService.updateCorporateAuthorisation(
        hospitalId,
        corporateCaseId,
        {
          authorizationLetterNo: 'TCS-MED-AUTH-REVISED-2026',
          creditLimit: 150000,
          validUntil: '2026-12-31',
        },
        adminUserId
      );

      expect(updated.policy).toBeDefined();
      expect((updated.policy as any).authorizationLetterNo).toBe('TCS-MED-AUTH-REVISED-2026');
      expect((updated.policy as any).creditLimit).toBe(150000);
    });

    it('prevents cancellation of a corporate invoice once payments have been received', async () => {
      await expect(
        corporateService.cancelCorporateInvoice(hospitalId, corporateInvoiceId, adminUserId)
      ).rejects.toMatchObject({ code: 'CANNOT_CANCEL_PAID_INVOICE' });
    });

    it('requests write-off approval for an invoice with outstanding balance and rejects duplicate requests', async () => {
      // 1. Create a fresh unpaid invoice for write-off testing
      const writeOffPat = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-WO-${uniq()}`,
          title: 'Mr',
          fullName: 'Kiran Kumar',
          gender: 'male',
          mobile: '9900998877',
        },
      });

      const writeOffEnc = await prisma.encounter.create({
        data: {
          hospitalId,
          encounterNo: `ENC-WO-${uniq()}`,
          encounterType: 'opd',
          patientId: writeOffPat.id,
          status: 'open',
        },
      });

      const writeOffBill = await prisma.bill.create({
        data: {
          hospitalId,
          billNo: `BIL-WO-${uniq()}`,
          billType: 'opd',
          patientId: writeOffPat.id,
          encounterId: writeOffEnc.id,
          status: 'unpaid',
          payerType: 'corporate',
          payerPartyId: testCorporatePartyId,
          totals: { gross: 10000, discount: 0, net: 10000 },
        },
      });

      const unpaidInvoice = await corporateService.generateCorporateInvoice(
        hospitalId,
        {
          payerPartyId: testCorporatePartyId,
          periodFrom: '2026-10-01',
          periodTo: '2026-10-31',
          billIds: [writeOffBill.id],
          gstRate: 0,
        },
        adminUserId
      );

      const actor = {
        sub: adminUserId,
        role: 'hospital_admin',
        subRole: 'finance_manager',
        branchId: null,
      };

      // 2. Request write-off
      const approval = await corporateService.requestCorporateInvoiceWriteOff(
        hospitalId,
        unpaidInvoice.id,
        { reason: 'Company entered liquidation, bad debt confirmed' },
        actor
      );

      expect(approval.approvalType).toBe('payer_write_off');
      expect(Number(approval.amount)).toBe(10000);
      expect(approval.status).toBe('pending');

      // 3. Second attempt should be rejected as duplicate
      await expect(
        corporateService.requestCorporateInvoiceWriteOff(
          hospitalId,
          unpaidInvoice.id,
          { reason: 'Duplicate attempt' },
          actor
        )
      ).rejects.toMatchObject({ code: 'DUPLICATE_WRITE_OFF_REQUEST' });
    });
  });
});
