import { Router } from 'express';
import { validate, validateQuery } from '../../../../middleware/validate';
import { hrAuthorize } from '../common/hrAuthorize';
import * as controller from './payroll.controller';
import * as schemas from './payroll.schemas';

const router = Router();

// 1. Compute / Recalculate Monthly Payroll Run
router.post(
  '/runs/compute',
  hrAuthorize(['payroll_officer']),
  validate(schemas.ComputePayrollSchema),
  controller.computePayrollHandler,
);

router.post(
  '/calculate',
  hrAuthorize(['payroll_officer']),
  validate(schemas.ComputePayrollSchema),
  controller.computePayrollHandler,
);

// 2. List Payroll Runs
router.get(
  '/runs',
  hrAuthorize(['payroll_officer']),
  validateQuery(schemas.QueryPayrollRunsSchema),
  controller.listPayrollRunsHandler,
);

// 3. Get Payroll Run by ID
router.get(
  '/runs/:id',
  hrAuthorize(['payroll_officer']),
  controller.getPayrollRunByIdHandler,
);

// 4. Decide Payroll Run (Approve / Reject)
router.post(
  '/runs/:id/decide',
  hrAuthorize(['payroll_officer']),
  validate(schemas.DecidePayrollSchema),
  controller.decidePayrollHandler,
);

// 5. Handover Approved Payroll Run to Accounts (Creates PaymentOut)
router.post(
  '/runs/:id/handover-accounts',
  hrAuthorize(['payroll_officer']),
  validate(schemas.HandoverAccountsSchema),
  controller.handoverAccountsHandler,
);

// 6. Post-Payment Hook: Mark Run Paid & Release Payslips
router.post(
  '/runs/:id/mark-paid',
  hrAuthorize(['payroll_officer']),
  controller.markPaidHandler,
);

// 6b. Release Payslips (Rule G8: Dual Control Over Payslips)
router.post(
  '/runs/:id/release-payslips',
  hrAuthorize(['payroll_officer']),
  controller.releasePayslipsHandler,
);

// 6c. Bank Transfer Sheet CSV Export
router.get(
  '/runs/:id/bank-export',
  hrAuthorize(['payroll_officer']),
  controller.exportBankTransferSheetHandler,
);

// 6d. Statutory Returns CSV Export (EPFO ECR, ESIC Monthly, State PT, TDS Form 24Q)
router.get(
  '/runs/:id/statutory-export',
  hrAuthorize(['payroll_officer']),
  validateQuery(schemas.ExportStatutorySchema),
  controller.exportStatutoryReturnHandler,
);

// 6e. Salary Advances (Flow F10)
router.post(
  '/advances',
  hrAuthorize(['payroll_officer', 'hr_executive']),
  validate(schemas.RequestAdvanceSchema),
  controller.requestSalaryAdvanceHandler,
);

router.get(
  '/advances',
  hrAuthorize(['payroll_officer', 'hr_executive']),
  validateQuery(schemas.QueryAdvancesSchema),
  controller.listSalaryAdvancesHandler,
);

router.post(
  '/advances/:id/approve',
  hrAuthorize(['payroll_officer', 'hr_executive']),
  validate(schemas.ApproveAdvanceSchema),
  controller.approveSalaryAdvanceHandler,
);

router.post(
  '/advances/:id/disburse',
  hrAuthorize(['payroll_officer']),
  controller.disburseSalaryAdvanceHandler,
);

// 7. List Payslips for a Payroll Run
router.get(
  '/runs/:id/payslips',
  hrAuthorize(['payroll_officer']),
  validateQuery(schemas.QueryPayslipsSchema),
  controller.listPayslipsForRunHandler,
);

// 8. Pre-approval Adjustment on Payslip
router.post(
  '/payslips/:id/adjust',
  hrAuthorize(['payroll_officer']),
  validate(schemas.AdjustPayslipSchema),
  controller.adjustPayslipHandler,
);

// 9. Get Single Payslip
router.get(
  '/payslips/:id',
  hrAuthorize(['payroll_officer']),
  controller.getPayslipByIdHandler,
);

// 10. Download / Stream Payslip PDF
router.get(
  '/payslips/:id/pdf',
  hrAuthorize(['payroll_officer']),
  controller.getPayslipPdfHandler,
);

export default router;
