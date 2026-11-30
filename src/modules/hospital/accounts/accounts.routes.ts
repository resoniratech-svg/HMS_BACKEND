import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { branchScope } from '../common/branchScope';
import { validate, validateQuery } from '../../../middleware/validate';
import { accountsAuthorize } from './common/accountsAuthorize';
import { monthLockGuard } from './common/monthLockGuard';

// Verification
import {
  ListBillsQuerySchema,
  VerifyBatchSchema,
  FlagBillSchema,
  ResolveFlagSchema,
  ChecksQuerySchema,
} from './verification/verification.schemas';
import * as verificationCtrl from './verification/verification.controller';

// Main Ledger
import {
  OpenMainLedgerSchema,
  ReceiveHandoverSchema,
  PettyCashSchema,
  FloatToCounterSchema,
  OtherReceiptSchema,
  BankDepositSchema,
  CloseMainLedgerSchema,
} from './main-ledger/mainLedger.schemas';
import * as mainLedgerCtrl from './main-ledger/mainLedger.controller';

// Deposits & Patient Dues
import {
  ListDepositsQuerySchema,
  LowDepositQuerySchema,
  ListRefundRequestsQuerySchema,
  DecideRefundRequestSchema,
  MarkRefundBankPaidSchema,
  ListCreditRequestsQuerySchema,
  DecideCreditRequestSchema,
  ListDuesQuerySchema,
  SendDueReminderSchema,
  GenerateDueLinkSchema,
  WriteOffRequestSchema,
  ListChequesQuerySchema,
  DepositChequeSchema,
  ClearChequeSchema,
  BounceChequeSchema,
} from './deposits-dues/depositsDues.schemas';
import * as depositsDuesCtrl from './deposits-dues/depositsDues.controller';

// Insurance (TPA) Desk
import {
  CreateInsuranceCaseSchema,
  ListInsuranceCasesQuerySchema,
  EligibilityCheckSchema,
  PreauthRequestSchema,
  PreauthDecisionSchema,
  EnhancementRequestSchema,
  EnhancementDecisionSchema,
  PayerQuerySchema,
  QueryResponseSchema,
  DischargeApprovalSchema,
  DispatchClaimSchema,
  SettlementSchema,
  PayerWriteOffRequestSchema,
} from './payer-cases/insurance/insurance.schemas';
import * as insuranceCtrl from './payer-cases/insurance/insurance.controller';

// Scheme (Aarogyasri / PM-JAY) Desk
import {
  CreateSchemeCaseSchema,
  ListSchemeCasesQuerySchema,
  SchemePreauthRequestSchema,
  SchemePreauthDecisionSchema,
  SchemeClinicalDocsSchema,
  SchemeDischargeApprovalSchema,
  SchemeSettlementSchema,
  SchemeFollowupSchema,
} from './payer-cases/schemes/schemes.schemas';
import * as schemeCtrl from './payer-cases/schemes/schemes.controller';

// Corporate Credit
import {
  CreateCorporateCaseSchema,
  ListCorporateCasesQuerySchema,
  GenerateCorporateInvoiceSchema,
  ListCorporateInvoicesQuerySchema,
  CorporateInvoicePaymentSchema,
  TdsCreditNoteSchema,
  SendCorporateReminderSchema,
} from './corporate/corporate.schemas';
import * as corporateCtrl from './corporate/corporate.controller';

// Receivables
import {
  ListReceivablesQuerySchema,
  SendReceivableReminderSchema,
  ReceivableWriteOffRequestSchema,
} from './receivables/receivables.schemas';
import * as receivablesCtrl from './receivables/receivables.controller';

// Payments Out
import {
  CreatePaymentOutSchema,
  ListPaymentsOutQuerySchema,
  ApprovePaymentOutSchema,
  ExecutePaymentOutSchema,
  ListPayablesQuerySchema,
  SalaryBatchImportSchema,
} from './payments-out/paymentsOut.schemas';
import * as paymentsOutCtrl from './payments-out/paymentsOut.controller';

// Bank Reconciliation
import {
  StatementUploadSchema,
  AutoMatchSchema,
  ManualMatchSchema,
  ListBankItemsSchema,
  ReconciliationSummarySchema,
} from './bank/bank.schemas';
import { BankController } from './bank/bank.controller';

// Tax Ledgers & Exports
import {
  GstRegisterQuerySchema,
  TdsRegisterQuerySchema,
  DayBookQuerySchema,
  TaxExportSchema,
} from './tax-ledgers/taxLedgers.schemas';
import { TaxLedgersController } from './tax-ledgers/taxLedgers.controller';

// Month Close Engine
import {
  MonthChecklistSchema,
  MonthLockSchema,
  MonthHistorySchema,
} from './month-close/monthClose.schemas';
import { MonthCloseController } from './month-close/monthClose.controller';

// Dashboard
import { DashboardQuerySchema } from './dashboard/dashboard.schemas';
import { DashboardController } from './dashboard/dashboard.controller';

// Shift Handover
import {
  CreateHandoverSchema,
  AcknowledgeHandoverSchema,
  ListHandoversQuerySchema,
} from './handover/handover.schemas';
import { HandoverController } from './handover/handover.controller';

// Reports
import {
  CollectionsReportQuerySchema,
  DailyRegisterQuerySchema,
  RevenueByDeptQuerySchema,
  PayerSettlementReportQuerySchema,
} from './reports/reports.schemas';
import { ReportsController } from './reports/reports.controller';

const router = Router();

// Base middleware pipeline (PART T2)
router.use(
  authenticate,
  tenantContext,
  requirePasswordChanged,
  requireHospitalActive,
  hospitalAuthorize(['billing', 'accounts'], 'view'),
  branchScope
);

// ─────────────────────────────────────────────────────────────────────────────
// MODULE 2: BILL VERIFICATION
// ─────────────────────────────────────────────────────────────────────────────
router.get(
  '/bills',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validateQuery(ListBillsQuerySchema),
  verificationCtrl.listBills
);

router.get(
  '/bills/checks',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validateQuery(ChecksQuerySchema),
  verificationCtrl.getBillChecks
);

router.get(
  '/bills/:id',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  verificationCtrl.getBillDetail
);

router.post(
  '/bills/:id/verify',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  verificationCtrl.verifyBillHandler
);

router.post(
  '/bills/verify-batch',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validate(VerifyBatchSchema),
  verificationCtrl.verifyBatchHandler
);

router.post(
  '/bills/:id/flag',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validate(FlagBillSchema),
  verificationCtrl.flagBillHandler
);

router.post(
  '/bills/:id/resolve-flag',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validate(ResolveFlagSchema),
  verificationCtrl.resolveFlagHandler
);

// Aliases matching PART T4 / Verification section
router.get(
  '/verification',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validateQuery(ListBillsQuerySchema),
  verificationCtrl.listBills
);

router.post(
  '/verification/batch',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validate(VerifyBatchSchema),
  verificationCtrl.verifyBatchHandler
);

router.get(
  '/verification/flags',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  (req, res, next) => {
    (req.query as any).verification = 'flagged';
    return verificationCtrl.listBills(req, res, next);
  }
);

// ─────────────────────────────────────────────────────────────────────────────
// MODULE 3: MAIN CASH LEDGER
// ─────────────────────────────────────────────────────────────────────────────
router.get(
  '/main-ledger',
  accountsAuthorize(['cashier', 'finance_manager']),
  mainLedgerCtrl.getMainLedgerHandler
);

router.post(
  '/main-ledger/open',
  accountsAuthorize(['cashier', 'finance_manager']),
  monthLockGuard(),
  validate(OpenMainLedgerSchema),
  mainLedgerCtrl.openMainLedgerHandler
);

router.get(
  '/handovers/pending',
  accountsAuthorize(['cashier', 'finance_manager']),
  mainLedgerCtrl.getPendingHandoversHandler
);

router.post(
  '/handovers/:counterLedgerId/receive',
  accountsAuthorize(['cashier', 'finance_manager']),
  monthLockGuard(),
  validate(ReceiveHandoverSchema),
  mainLedgerCtrl.receiveHandoverHandler
);

// Alias matching PART T4 / Main Ledger section
router.post(
  '/main-ledger/receive-handover',
  accountsAuthorize(['cashier', 'finance_manager']),
  monthLockGuard(),
  (req, res, next) => {
    if (!req.params.counterLedgerId && (req.body.counterLedgerId || req.body.sourceLedgerId)) {
      req.params.counterLedgerId = req.body.counterLedgerId || req.body.sourceLedgerId;
    }
    return mainLedgerCtrl.receiveHandoverHandler(req, res, next);
  }
);

router.post(
  '/main-ledger/:id/petty-cash',
  accountsAuthorize(['cashier', 'finance_manager']),
  monthLockGuard(),
  validate(PettyCashSchema),
  mainLedgerCtrl.recordPettyCashHandler
);

router.post(
  '/main-ledger/:id/float',
  accountsAuthorize(['cashier', 'finance_manager']),
  monthLockGuard(),
  validate(FloatToCounterSchema),
  mainLedgerCtrl.disburseFloatHandler
);

router.post(
  '/main-ledger/:id/other-receipt',
  accountsAuthorize(['cashier', 'finance_manager']),
  monthLockGuard(),
  validate(OtherReceiptSchema),
  mainLedgerCtrl.recordOtherReceiptHandler
);

router.post(
  '/main-ledger/:id/bank-deposit',
  accountsAuthorize(['cashier', 'finance_manager']),
  monthLockGuard(),
  validate(BankDepositSchema),
  mainLedgerCtrl.recordBankDepositHandler
);

router.post(
  '/main-ledger/:id/close',
  accountsAuthorize(['cashier', 'finance_manager']),
  monthLockGuard(),
  validate(CloseMainLedgerSchema),
  mainLedgerCtrl.closeMainLedgerHandler
);

router.get(
  '/main-ledger/:id/print',
  accountsAuthorize(['cashier', 'finance_manager']),
  mainLedgerCtrl.printMainLedgerHandler
);

router.get(
  '/vouchers/:no/print',
  accountsAuthorize(['cashier', 'finance_manager']),
  mainLedgerCtrl.printVoucherHandler
);

// ─────────────────────────────────────────────────────────────────────────────
// MODULE 4: DEPOSITS & PATIENT DUES
// ─────────────────────────────────────────────────────────────────────────────

// Deposits
router.get(
  '/deposits',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validateQuery(ListDepositsQuerySchema),
  depositsDuesCtrl.listDeposits
);

router.get(
  '/deposits/low',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validateQuery(LowDepositQuerySchema),
  depositsDuesCtrl.getLowDepositsAlert
);

// Alias matching PART T4 / Deposits alerts
router.get(
  '/deposits/low-alerts',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validateQuery(LowDepositQuerySchema),
  depositsDuesCtrl.getLowDepositsAlert
);

// Refund Requests
router.get(
  '/refund-requests',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validateQuery(ListRefundRequestsQuerySchema),
  depositsDuesCtrl.listRefundRequests
);

router.post(
  '/refund-requests/:approvalId/decide',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  monthLockGuard(),
  validate(DecideRefundRequestSchema),
  depositsDuesCtrl.decideRefundRequest
);

// Alias for refund decision
router.post(
  '/refunds/:approvalId/decide',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  monthLockGuard(),
  validate(DecideRefundRequestSchema),
  depositsDuesCtrl.decideRefundRequest
);

router.post(
  '/refunds/:paymentId/bank-paid',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  monthLockGuard(),
  validate(MarkRefundBankPaidSchema),
  depositsDuesCtrl.markRefundBankPaid
);

// Credit Discharge Requests
router.get(
  '/credit-requests',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validateQuery(ListCreditRequestsQuerySchema),
  depositsDuesCtrl.listCreditRequests
);

router.post(
  '/credit-requests/:approvalId/decide',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  monthLockGuard(),
  validate(DecideCreditRequestSchema),
  depositsDuesCtrl.decideCreditRequest
);

// Alias for credit discharge decision
router.post(
  '/credit-discharges/:approvalId/decide',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  monthLockGuard(),
  validate(DecideCreditRequestSchema),
  depositsDuesCtrl.decideCreditRequest
);

// Patient Dues
router.get(
  '/dues',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validateQuery(ListDuesQuerySchema),
  depositsDuesCtrl.listPatientDues
);

router.post(
  '/dues/:billId/reminder',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validate(SendDueReminderSchema),
  depositsDuesCtrl.sendDueReminder
);

// Alias: /dues/reminders accepting billId in body or params
router.post(
  '/dues/reminders',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  (req, res, next) => {
    if (!req.params.billId && req.body.billId) {
      req.params.billId = req.body.billId;
    }
    return depositsDuesCtrl.sendDueReminder(req, res, next);
  }
);

router.post(
  '/dues/:billId/link',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validate(GenerateDueLinkSchema),
  depositsDuesCtrl.generateDuePaymentLink
);

// Alias: /dues/payment-link accepting billId in body or params
router.post(
  '/dues/payment-link',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  (req, res, next) => {
    if (!req.params.billId && req.body.billId) {
      req.params.billId = req.body.billId;
    }
    return depositsDuesCtrl.generateDuePaymentLink(req, res, next);
  }
);

router.post(
  '/dues/:billId/write-off-request',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validate(WriteOffRequestSchema),
  depositsDuesCtrl.requestDueWriteOff
);

// Alias: /dues/write-off-request accepting billId in body or params
router.post(
  '/dues/write-off-request',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  (req, res, next) => {
    if (!req.params.billId && req.body.billId) {
      req.params.billId = req.body.billId;
    }
    return depositsDuesCtrl.requestDueWriteOff(req, res, next);
  }
);

// Cheques Desk
router.get(
  '/cheques',
  accountsAuthorize(['billing_executive', 'finance_manager', 'cashier']),
  validateQuery(ListChequesQuerySchema),
  depositsDuesCtrl.listCheques
);

router.post(
  '/cheques/:bankItemId/deposit',
  accountsAuthorize(['billing_executive', 'finance_manager', 'cashier']),
  monthLockGuard(),
  validate(DepositChequeSchema),
  depositsDuesCtrl.depositCheque
);

router.post(
  '/cheques/:bankItemId/clear',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  monthLockGuard(),
  validate(ClearChequeSchema),
  depositsDuesCtrl.clearCheque
);

router.post(
  '/cheques/:bankItemId/bounce',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  monthLockGuard(),
  validate(BounceChequeSchema),
  depositsDuesCtrl.bounceCheque
);

// ─────────────────────────────────────────────────────────────────────────────
// MODULE 5: INSURANCE (TPA) DESK
// ─────────────────────────────────────────────────────────────────────────────

router.post(
  '/payer-cases/insurance',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(CreateInsuranceCaseSchema),
  insuranceCtrl.createInsuranceCase
);

router.get(
  '/payer-cases/insurance',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validateQuery(ListInsuranceCasesQuerySchema),
  insuranceCtrl.listInsuranceCases
);

router.get(
  '/payer-cases/:id',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  insuranceCtrl.getInsuranceCaseById
);

router.post(
  '/payer-cases/:id/eligibility',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(EligibilityCheckSchema),
  insuranceCtrl.checkEligibility
);

router.post(
  '/payer-cases/:id/preauth-request',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(PreauthRequestSchema),
  insuranceCtrl.requestPreauth
);

router.post(
  '/payer-cases/:id/preauth-decision',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(PreauthDecisionSchema),
  insuranceCtrl.recordPreauthDecision
);

// Shorthand aliases for pre-auth decision matching PART T4
router.post(
  '/payer-cases/:id/preauth',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(PreauthDecisionSchema),
  insuranceCtrl.recordPreauthDecision
);

router.post(
  '/payer-cases/:id/approval',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(PreauthDecisionSchema),
  insuranceCtrl.recordPreauthDecision
);

router.post(
  '/payer-cases/:id/enhancement-request',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(EnhancementRequestSchema),
  insuranceCtrl.requestEnhancement
);

router.post(
  '/payer-cases/:id/enhancement-decision',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(EnhancementDecisionSchema),
  insuranceCtrl.recordEnhancementDecision
);

// Shorthand alias for enhancement decision matching PART T4
router.post(
  '/payer-cases/:id/enhancement',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(EnhancementDecisionSchema),
  insuranceCtrl.recordEnhancementDecision
);

router.post(
  '/payer-cases/:id/query',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(PayerQuerySchema),
  insuranceCtrl.recordPayerQuery
);

// Shorthand alias for queries matching PART T4
router.post(
  '/payer-cases/:id/queries',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(PayerQuerySchema),
  insuranceCtrl.recordPayerQuery
);

router.post(
  '/payer-cases/:id/query-response',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(QueryResponseSchema),
  insuranceCtrl.respondToPayerQuery
);

// Aliases for answering query matching PART T4
router.post(
  '/payer-cases/:id/queries/:qid/send-answer',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(QueryResponseSchema),
  insuranceCtrl.respondToPayerQuery
);

router.post(
  '/payer-cases/:id/queries/:qid/answer',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(QueryResponseSchema),
  insuranceCtrl.respondToPayerQuery
);

router.post(
  '/payer-cases/:id/discharge-approval',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(DischargeApprovalSchema),
  insuranceCtrl.approveDischarge
);

// Shorthand alias for final discharge approval matching PART T4
router.post(
  '/payer-cases/:id/final-approval',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(DischargeApprovalSchema),
  insuranceCtrl.approveDischarge
);

router.get(
  '/payer-cases/:id/claim-pack',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  insuranceCtrl.getClaimPack
);

router.post(
  '/payer-cases/:id/dispatch',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(DispatchClaimSchema),
  insuranceCtrl.recordClaimDispatch
);

// Shorthand alias for claim dispatch matching PART T4
router.post(
  '/payer-cases/:id/claim',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(DispatchClaimSchema),
  insuranceCtrl.recordClaimDispatch
);

router.post(
  '/payer-cases/:id/settlement',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  monthLockGuard((req) => req.body?.settlementDate),
  validate(SettlementSchema),
  insuranceCtrl.recordSettlement
);

router.post(
  '/payer-cases/:id/write-off-request',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(PayerWriteOffRequestSchema),
  insuranceCtrl.requestPayerWriteOff
);

// Aliases under /cases matching PART T4 notation
router.get(
  '/cases',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validateQuery(ListInsuranceCasesQuerySchema),
  insuranceCtrl.listInsuranceCases
);

router.post(
  '/cases',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(CreateInsuranceCaseSchema),
  insuranceCtrl.createInsuranceCase
);

router.get(
  '/cases/:id',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  insuranceCtrl.getInsuranceCaseById
);

router.post(
  '/cases/:id/verify',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(EligibilityCheckSchema),
  insuranceCtrl.checkEligibility
);

router.post(
  '/cases/:id/preauth',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(PreauthDecisionSchema),
  insuranceCtrl.recordPreauthDecision
);

router.post(
  '/cases/:id/approval',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(PreauthDecisionSchema),
  insuranceCtrl.recordPreauthDecision
);

router.post(
  '/cases/:id/enhancement-request',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(EnhancementRequestSchema),
  insuranceCtrl.requestEnhancement
);

router.post(
  '/cases/:id/enhancement',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(EnhancementDecisionSchema),
  insuranceCtrl.recordEnhancementDecision
);

router.post(
  '/cases/:id/queries',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(PayerQuerySchema),
  insuranceCtrl.recordPayerQuery
);

router.post(
  '/cases/:id/queries/:qid/send-answer',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(QueryResponseSchema),
  insuranceCtrl.respondToPayerQuery
);

router.post(
  '/cases/:id/final-approval',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(DischargeApprovalSchema),
  insuranceCtrl.approveDischarge
);

router.get(
  '/cases/:id/claim-pack',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  insuranceCtrl.getClaimPack
);

router.post(
  '/cases/:id/claim',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(DispatchClaimSchema),
  insuranceCtrl.recordClaimDispatch
);

router.post(
  '/cases/:id/settlement',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  monthLockGuard((req) => req.body?.settlementDate),
  validate(SettlementSchema),
  insuranceCtrl.recordSettlement
);

router.post(
  '/cases/:id/write-off-request',
  accountsAuthorize(['insurance_desk', 'finance_manager']),
  validate(PayerWriteOffRequestSchema),
  insuranceCtrl.requestPayerWriteOff
);

// ─────────────────────────────────────────────────────────────────────────────
// MODULE 5: SCHEME DESK (AAROGYASRI / PM-JAY)
// ─────────────────────────────────────────────────────────────────────────────
router.post(
  '/payer-cases/scheme',
  accountsAuthorize(['aarogyasri_desk', 'finance_manager']),
  validate(CreateSchemeCaseSchema),
  schemeCtrl.createSchemeCase
);

router.get(
  '/payer-cases/scheme',
  accountsAuthorize(['aarogyasri_desk', 'finance_manager']),
  validateQuery(ListSchemeCasesQuerySchema),
  schemeCtrl.listSchemeCases
);

router.get(
  '/payer-cases/scheme/:id',
  accountsAuthorize(['aarogyasri_desk', 'finance_manager']),
  schemeCtrl.getSchemeCase
);

router.post(
  '/payer-cases/scheme/:id/preauth',
  accountsAuthorize(['aarogyasri_desk', 'finance_manager']),
  validate(SchemePreauthRequestSchema),
  schemeCtrl.submitSchemePreauth
);

router.post(
  '/payer-cases/scheme/:id/preauth-decision',
  accountsAuthorize(['aarogyasri_desk', 'finance_manager']),
  validate(SchemePreauthDecisionSchema),
  schemeCtrl.decideSchemePreauth
);

router.post(
  '/payer-cases/scheme/:id/clinical-docs',
  accountsAuthorize(['aarogyasri_desk', 'finance_manager']),
  validate(SchemeClinicalDocsSchema),
  schemeCtrl.uploadSchemeClinicalDocs
);

router.post(
  '/payer-cases/scheme/:id/discharge-approval',
  accountsAuthorize(['aarogyasri_desk', 'finance_manager']),
  validate(SchemeDischargeApprovalSchema),
  schemeCtrl.approveSchemeDischarge
);

router.get(
  '/payer-cases/scheme/:id/eclaim',
  accountsAuthorize(['aarogyasri_desk', 'finance_manager']),
  schemeCtrl.generateSchemeEClaim
);

router.post(
  '/payer-cases/scheme/:id/settlement',
  accountsAuthorize(['aarogyasri_desk', 'finance_manager']),
  monthLockGuard((req) => req.body?.settlementDate),
  validate(SchemeSettlementSchema),
  schemeCtrl.settleSchemeCase
);

router.post(
  '/payer-cases/scheme/:id/followups',
  accountsAuthorize(['aarogyasri_desk', 'finance_manager']),
  validate(SchemeFollowupSchema),
  schemeCtrl.manageFollowups
);

// Alias matching PART T4: /cases/:id/followups and /cases/:id/package
router.post(
  '/cases/:id/followups',
  accountsAuthorize(['aarogyasri_desk', 'finance_manager']),
  validate(SchemeFollowupSchema),
  schemeCtrl.manageFollowups
);

router.post(
  '/payer-cases/scheme/:id/package',
  accountsAuthorize(['aarogyasri_desk', 'finance_manager']),
  schemeCtrl.updateSchemePackage
);

router.post(
  '/cases/:id/package',
  accountsAuthorize(['aarogyasri_desk', 'finance_manager']),
  schemeCtrl.updateSchemePackage
);

// ─────────────────────────────────────────────────────────────────────────────
// MODULE 6: CORPORATE CREDIT
// ─────────────────────────────────────────────────────────────────────────────
router.post(
  '/corporate/cases',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validate(CreateCorporateCaseSchema),
  corporateCtrl.createCorporateCase
);

router.get(
  '/corporate/cases',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validateQuery(ListCorporateCasesQuerySchema),
  corporateCtrl.listCorporateCases
);

// Corporate authorisation updates matching PART T4
router.post(
  '/corporate/cases/:id/authorisation',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  corporateCtrl.updateCorporateAuthorisation
);

router.post(
  '/cases/:id/authorisation',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  corporateCtrl.updateCorporateAuthorisation
);

router.get(
  '/corporate/companies',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  corporateCtrl.listCorporateCompanies
);

// Shorthand alias matching PART T4: /corporates
router.get(
  '/corporates',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  corporateCtrl.listCorporateCompanies
);

router.get(
  '/corporate/companies/:companyPartyId/unbilled-bills',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  corporateCtrl.getUnbilledCorporateBills
);

router.post(
  '/corporate/invoices',
  accountsAuthorize(['finance_manager']),
  validate(GenerateCorporateInvoiceSchema),
  corporateCtrl.generateCorporateInvoice
);

// Shorthand alias matching PART T4: /payer-invoices/draft
router.post(
  '/payer-invoices/draft',
  accountsAuthorize(['finance_manager']),
  validate(GenerateCorporateInvoiceSchema),
  corporateCtrl.generateCorporateInvoice
);

router.get(
  '/corporate/invoices',
  accountsAuthorize(['finance_manager']),
  validateQuery(ListCorporateInvoicesQuerySchema),
  corporateCtrl.listCorporateInvoices
);

// Shorthand alias matching PART T4: /payer-invoices
router.get(
  '/payer-invoices',
  accountsAuthorize(['finance_manager']),
  validateQuery(ListCorporateInvoicesQuerySchema),
  corporateCtrl.listCorporateInvoices
);

router.get(
  '/corporate/invoices/:id',
  accountsAuthorize(['finance_manager']),
  corporateCtrl.getCorporateInvoice
);

// Shorthand alias matching PART T4: /payer-invoices/:id
router.get(
  '/payer-invoices/:id',
  accountsAuthorize(['finance_manager']),
  corporateCtrl.getCorporateInvoice
);

router.get(
  '/corporate/invoices/:id/pdf',
  accountsAuthorize(['finance_manager']),
  corporateCtrl.downloadCorporateInvoicePdf
);

router.get(
  '/payer-invoices/:id/pdf',
  accountsAuthorize(['finance_manager']),
  corporateCtrl.downloadCorporateInvoicePdf
);

router.get(
  '/payer-invoices/:id/print',
  accountsAuthorize(['finance_manager']),
  corporateCtrl.downloadCorporateInvoicePdf
);

router.post(
  '/corporate/invoices/:id/send',
  accountsAuthorize(['finance_manager']),
  corporateCtrl.sendCorporateInvoice
);

router.post(
  '/payer-invoices/:id/send',
  accountsAuthorize(['finance_manager']),
  corporateCtrl.sendCorporateInvoice
);

router.post(
  '/corporate/invoices/:id/payment',
  accountsAuthorize(['finance_manager']),
  monthLockGuard((req) => req.body?.paymentDate),
  validate(CorporateInvoicePaymentSchema),
  corporateCtrl.receiveCorporatePayment
);

// Shorthand alias matching PART T4: /payer-invoices/:id/receipt
router.post(
  '/payer-invoices/:id/receipt',
  accountsAuthorize(['finance_manager']),
  monthLockGuard((req) => req.body?.paymentDate),
  validate(CorporateInvoicePaymentSchema),
  corporateCtrl.receiveCorporatePayment
);

router.post(
  '/corporate/invoices/:id/cancel',
  accountsAuthorize(['finance_manager']),
  corporateCtrl.cancelCorporateInvoice
);

router.post(
  '/payer-invoices/:id/cancel',
  accountsAuthorize(['finance_manager']),
  corporateCtrl.cancelCorporateInvoice
);

router.post(
  '/corporate/invoices/:id/write-off-request',
  accountsAuthorize(['finance_manager']),
  corporateCtrl.requestCorporateInvoiceWriteOff
);

router.post(
  '/payer-invoices/:id/write-off-request',
  accountsAuthorize(['finance_manager']),
  corporateCtrl.requestCorporateInvoiceWriteOff
);

router.get(
  '/corporate/statements/:companyPartyId',
  accountsAuthorize(['finance_manager']),
  corporateCtrl.getCorporateStatement
);

router.post(
  '/corporate/statements/:companyPartyId/reminder',
  accountsAuthorize(['finance_manager']),
  validate(SendCorporateReminderSchema),
  corporateCtrl.sendCorporateReminder
);

router.post(
  '/corporate/invoices/:id/tds-credit',
  accountsAuthorize(['finance_manager']),
  validate(TdsCreditNoteSchema),
  corporateCtrl.recordTdsCredit
);

// ─────────────────────────────────────────────────────────────────────────────
// MODULE 7: RECEIVABLES
// ─────────────────────────────────────────────────────────────────────────────
router.get(
  '/receivables/summary',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  receivablesCtrl.getReceivablesSummary
);

router.get(
  '/receivables',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validateQuery(ListReceivablesQuerySchema),
  receivablesCtrl.listReceivables
);

router.post(
  '/receivables/reminder',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validate(SendReceivableReminderSchema),
  receivablesCtrl.sendReceivableReminder
);

router.post(
  '/receivables/write-off-request',
  accountsAuthorize(['billing_executive', 'finance_manager']),
  validate(ReceivableWriteOffRequestSchema),
  receivablesCtrl.requestReceivableWriteOff
);

// ─────────────────────────────────────────────────────────────────────────────
// MODULE 8: PAYMENTS OUT & PAYABLES
// ─────────────────────────────────────────────────────────────────────────────
router.get(
  '/payables',
  accountsAuthorize(['finance_manager']),
  validateQuery(ListPayablesQuerySchema),
  paymentsOutCtrl.listPayables
);

router.get(
  '/payables/suppliers/:supplierPartyId',
  accountsAuthorize(['finance_manager']),
  paymentsOutCtrl.getSupplierPayablesWithCreditNotes
);

router.post(
  '/payments-out',
  accountsAuthorize(['finance_manager', 'cashier']),
  validate(CreatePaymentOutSchema),
  paymentsOutCtrl.createPaymentOut
);

router.get(
  '/payments-out',
  accountsAuthorize(['finance_manager', 'cashier']),
  validateQuery(ListPaymentsOutQuerySchema),
  paymentsOutCtrl.listPaymentsOut
);

router.get(
  '/payments-out/:id',
  accountsAuthorize(['finance_manager', 'cashier']),
  paymentsOutCtrl.getPaymentOut
);

router.get(
  '/payments-out/:id/pdf',
  accountsAuthorize(['finance_manager', 'cashier']),
  paymentsOutCtrl.downloadPaymentVoucherPdf
);

// Alias matching PART T4: /payments-out/:id/print
router.get(
  '/payments-out/:id/print',
  accountsAuthorize(['finance_manager', 'cashier']),
  paymentsOutCtrl.downloadPaymentVoucherPdf
);

router.post(
  '/payments-out/:id/approve',
  accountsAuthorize(['finance_manager']),
  validate(ApprovePaymentOutSchema),
  paymentsOutCtrl.approvePaymentOut
);

router.post(
  '/payments-out/:id/execute',
  accountsAuthorize(['finance_manager', 'cashier']),
  monthLockGuard((req) => req.body?.paidOn),
  validate(ExecutePaymentOutSchema),
  paymentsOutCtrl.executePaymentOut
);

// Alias matching PART T4: /payments-out/:id/pay
router.post(
  '/payments-out/:id/pay',
  accountsAuthorize(['finance_manager', 'cashier']),
  monthLockGuard((req) => req.body?.paidOn),
  validate(ExecutePaymentOutSchema),
  paymentsOutCtrl.executePaymentOut
);

router.post(
  '/payments-out/salary-batch',
  accountsAuthorize(['finance_manager']),
  validate(SalaryBatchImportSchema),
  paymentsOutCtrl.importSalaryBatch
);

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 7: BANK RECONCILIATION
// ─────────────────────────────────────────────────────────────────────────────
router.get(
  '/bank/accounts',
  accountsAuthorize(['finance_manager', 'cashier']),
  BankController.getBankAccounts
);

router.post(
  '/bank/statement/upload',
  accountsAuthorize(['finance_manager']),
  validate(StatementUploadSchema),
  BankController.importStatement
);

// Alias matching PART T4 specification
router.post(
  '/bank/statements/import',
  accountsAuthorize(['finance_manager']),
  validate(StatementUploadSchema),
  BankController.importStatement
);

router.post(
  '/bank/auto-match',
  accountsAuthorize(['finance_manager']),
  validate(AutoMatchSchema),
  BankController.autoMatch
);

// Alias matching PART T4 specification
router.post(
  '/bank/reconcile',
  accountsAuthorize(['finance_manager']),
  validate(AutoMatchSchema),
  BankController.autoMatch
);

router.post(
  '/bank/items/:id/match',
  accountsAuthorize(['finance_manager']),
  validate(ManualMatchSchema),
  BankController.manualMatch
);

router.post(
  '/bank/items/:id/unmatch',
  accountsAuthorize(['finance_manager']),
  BankController.unmatch
);

router.get(
  '/bank/items',
  accountsAuthorize(['finance_manager', 'cashier']),
  validateQuery(ListBankItemsSchema),
  BankController.listBankItems
);

router.get(
  '/bank/reconciliation-summary',
  accountsAuthorize(['finance_manager']),
  validateQuery(ReconciliationSummarySchema),
  BankController.getReconciliationSummary
);

// Alias matching PART T4 specification
router.get(
  '/bank/brs',
  accountsAuthorize(['finance_manager']),
  validateQuery(ReconciliationSummarySchema),
  BankController.getReconciliationSummary
);

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 7: TAX LEDGERS & EXPORTS
// ─────────────────────────────────────────────────────────────────────────────
router.get(
  '/tax-ledgers/gst-register',
  accountsAuthorize(['finance_manager']),
  validateQuery(GstRegisterQuerySchema),
  TaxLedgersController.getGstRegister
);

// Alias matching PART T4 specification
router.get(
  '/tax/gst-register',
  accountsAuthorize(['finance_manager']),
  validateQuery(GstRegisterQuerySchema),
  TaxLedgersController.getGstRegister
);

router.get(
  '/tax-ledgers/tds-register',
  accountsAuthorize(['finance_manager']),
  validateQuery(TdsRegisterQuerySchema),
  TaxLedgersController.getTdsRegister
);

// Alias matching PART T4 specification
router.get(
  '/tax/tds-register',
  accountsAuthorize(['finance_manager']),
  validateQuery(TdsRegisterQuerySchema),
  TaxLedgersController.getTdsRegister
);

router.get(
  '/tax-ledgers/day-book',
  accountsAuthorize(['finance_manager']),
  validateQuery(DayBookQuerySchema),
  TaxLedgersController.getDayBook
);

// Alias matching PART T4 specification
router.get(
  '/ledgers/day-book',
  accountsAuthorize(['finance_manager']),
  validateQuery(DayBookQuerySchema),
  TaxLedgersController.getDayBook
);

router.post(
  '/tax-ledgers/export',
  accountsAuthorize(['finance_manager']),
  validate(TaxExportSchema),
  TaxLedgersController.exportAccounting
);

// Alias matching PART T4 specification
router.post(
  '/export/tally-xml',
  accountsAuthorize(['finance_manager']),
  validate(TaxExportSchema),
  TaxLedgersController.exportAccounting
);

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 7: MONTH CLOSE ENGINE
// ─────────────────────────────────────────────────────────────────────────────
router.get(
  '/month-close/checklist',
  accountsAuthorize(['finance_manager']),
  validateQuery(MonthChecklistSchema),
  MonthCloseController.getChecklist
);

router.post(
  '/month-close/lock',
  accountsAuthorize(['finance_manager']),
  validate(MonthLockSchema),
  MonthCloseController.lockMonth
);

// Alias matching PART T4 specification
router.post(
  '/month-close/execute',
  accountsAuthorize(['finance_manager']),
  validate(MonthLockSchema),
  MonthCloseController.lockMonth
);

router.get(
  '/month-close/history',
  accountsAuthorize(['finance_manager']),
  validateQuery(MonthHistorySchema),
  MonthCloseController.getHistory
);

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 8: ACCOUNTS DASHBOARD
// ─────────────────────────────────────────────────────────────────────────────
router.get(
  '/dashboard/summary',
  accountsAuthorize(['finance_manager', 'cashier', 'billing_executive', 'insurance_desk', 'aarogyasri_desk']),
  validateQuery(DashboardQuerySchema),
  DashboardController.getSummary
);

// Alias matching PART T4 specification
router.get(
  '/dashboard',
  accountsAuthorize(['finance_manager', 'cashier', 'billing_executive', 'insurance_desk', 'aarogyasri_desk']),
  validateQuery(DashboardQuerySchema),
  DashboardController.getSummary
);

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 8: SHIFT HANDOVER
// ─────────────────────────────────────────────────────────────────────────────
router.post(
  '/handover',
  accountsAuthorize(['cashier', 'finance_manager']),
  validate(CreateHandoverSchema),
  HandoverController.createHandover
);

// Alias: /handovers
router.post(
  '/handovers',
  accountsAuthorize(['cashier', 'finance_manager']),
  validate(CreateHandoverSchema),
  HandoverController.createHandover
);

router.post(
  '/handover/:id/acknowledge',
  accountsAuthorize(['cashier', 'finance_manager']),
  validate(AcknowledgeHandoverSchema),
  HandoverController.acknowledgeHandover
);

// Alias: /handovers/:id/acknowledge
router.post(
  '/handovers/:id/acknowledge',
  accountsAuthorize(['cashier', 'finance_manager']),
  validate(AcknowledgeHandoverSchema),
  HandoverController.acknowledgeHandover
);

router.get(
  '/handover',
  accountsAuthorize(['cashier', 'finance_manager']),
  validateQuery(ListHandoversQuerySchema),
  HandoverController.listHandovers
);

// Alias: /handovers
router.get(
  '/handovers',
  accountsAuthorize(['cashier', 'finance_manager']),
  validateQuery(ListHandoversQuerySchema),
  HandoverController.listHandovers
);

router.get(
  '/handover/:id',
  accountsAuthorize(['cashier', 'finance_manager']),
  HandoverController.getHandover
);

// Alias: /handovers/:id
router.get(
  '/handovers/:id',
  accountsAuthorize(['cashier', 'finance_manager']),
  HandoverController.getHandover
);

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 8: FINANCIAL & STATUTORY REPORTS
// ─────────────────────────────────────────────────────────────────────────────
router.get(
  '/reports/collections',
  accountsAuthorize(['finance_manager', 'cashier']),
  validateQuery(CollectionsReportQuerySchema),
  ReportsController.getCollectionsReport
);

router.get(
  '/reports/daily-register',
  accountsAuthorize(['finance_manager', 'cashier']),
  validateQuery(DailyRegisterQuerySchema),
  ReportsController.getDailyCollectionRegister
);

// Alias matching PART T4 specification
router.get(
  '/reports/daily-cash',
  accountsAuthorize(['finance_manager', 'cashier']),
  validateQuery(DailyRegisterQuerySchema),
  ReportsController.getDailyCollectionRegister
);

router.get(
  '/reports/revenue-by-department',
  accountsAuthorize(['finance_manager']),
  validateQuery(RevenueByDeptQuerySchema),
  ReportsController.getRevenueByDepartment
);

// Alias matching PART T4 specification
router.get(
  '/reports/doctor-revenue',
  accountsAuthorize(['finance_manager']),
  validateQuery(RevenueByDeptQuerySchema),
  ReportsController.getRevenueByDepartment
);

router.get(
  '/reports/payer-settlements',
  accountsAuthorize(['finance_manager', 'insurance_desk', 'aarogyasri_desk']),
  validateQuery(PayerSettlementReportQuerySchema),
  ReportsController.getPayerSettlementReport
);

// Alias matching PART T4 specification
router.get(
  '/reports/tpa-performance',
  accountsAuthorize(['finance_manager', 'insurance_desk', 'aarogyasri_desk']),
  validateQuery(PayerSettlementReportQuerySchema),
  ReportsController.getPayerSettlementReport
);

export default router;
