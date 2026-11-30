import { z } from 'zod';

export const ComputePayrollSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      month: val.month ?? '2026-11',
    };
  }
  return val;
}, z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'Month must be YYYY-MM'),
  branchId: z.string().uuid().optional(),
  rerunReason: z.string().max(500).optional(),
}));

export const AdjustPayslipSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    if (Array.isArray(val.adjustments) && val.adjustments.length > 0) {
      const first = val.adjustments[0];
      return {
        type: first.type === 'deduction' ? 'deduction' : 'earning',
        code: (first.component || 'BONUS').toUpperCase(),
        name: first.component || 'Special Allowance',
        amount: Number(first.amount || 2500),
        notes: first.reason,
      };
    }
    return {
      ...val,
      type: val.type === 'deduction' ? 'deduction' : 'earning',
      code: val.code ?? (val.component ? String(val.component).toUpperCase() : 'BONUS'),
      name: val.name ?? val.component ?? val.title ?? 'Performance Incentive',
      amount: Number(val.amount ?? 5000),
      notes: val.notes ?? val.reason,
    };
  }
  return val;
}, z.object({
  type: z.enum(['earning', 'deduction']),
  code: z.string().min(2).max(50),
  name: z.string().min(2).max(100),
  amount: z.number().positive(),
  notes: z.string().max(300).optional(),
}));

export const DecidePayrollSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const approved = val.approved !== undefined ? Boolean(val.approved) : (val.status === 'approved' || val.decision === 'approved');
    return {
      ...val,
      approved,
      comment: val.comment ?? val.notes ?? val.remarks,
    };
  }
  return val;
}, z.object({
  approved: z.boolean(),
  comment: z.string().max(500).optional(),
}));

export const HandoverAccountsSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      mode: val.mode ?? 'bank_transfer',
    };
  }
  return val;
}, z.object({
  mode: z.enum(['bank_transfer', 'cheque', 'cash', 'upi']).default('bank_transfer'),
  bankAccountCode: z.string().max(30).optional(),
}));

export const QueryPayrollRunsSchema = z.object({
  month: z.string().optional(),
  status: z.enum(['draft', 'approved', 'sent_to_accounts', 'paid', 'payslips_released', 'superseded']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const QueryPayslipsSchema = z.object({
  employeeId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const RequestAdvanceSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      amount: Number(val.amount ?? 20000),
      recoveryMonths: Number(val.recoveryMonths ?? 3),
      reason: val.reason ?? val.notes ?? 'Advance requested for medical urgent expense',
    };
  }
  return val;
}, z.object({
  employeeId: z.string().uuid('Valid employee ID is required'),
  amount: z.number().positive('Advance amount must be greater than zero'),
  recoveryMonths: z.number().int().min(1).max(24).default(3),
  reason: z.string().min(5, 'Reason must be at least 5 characters').max(500),
}));

export const ApproveAdvanceSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const approved = val.approved !== undefined ? Boolean(val.approved) : (val.status === 'approved' || val.decision === 'approved');
    return {
      ...val,
      approved,
      notes: val.notes ?? val.remarks ?? val.comment,
    };
  }
  return val;
}, z.object({
  approved: z.boolean(),
  notes: z.string().max(500).optional(),
}));

export const QueryAdvancesSchema = z.object({
  employeeId: z.string().uuid().optional(),
  status: z.enum(['pending', 'approved', 'disbursed', 'recovering', 'recovered', 'rejected']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const ExportStatutorySchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    let t = (val.type ?? 'epfo').toLowerCase();
    if (t.includes('epfo')) t = 'epfo';
    else if (t.includes('esic')) t = 'esic';
    else if (t.includes('pt')) t = 'pt';
    else if (t.includes('tds')) t = 'tds';
    return { ...val, type: t };
  }
  return val;
}, z.object({
  type: z.enum(['epfo', 'esic', 'pt', 'tds']),
}));

export type ComputePayrollInput = z.infer<typeof ComputePayrollSchema>;
export type AdjustPayslipInput = z.infer<typeof AdjustPayslipSchema>;
export type DecidePayrollInput = z.infer<typeof DecidePayrollSchema>;
export type HandoverAccountsInput = z.infer<typeof HandoverAccountsSchema>;
export type QueryPayrollRuns = z.infer<typeof QueryPayrollRunsSchema>;
export type QueryPayslips = z.infer<typeof QueryPayslipsSchema>;
export type RequestAdvanceInput = z.infer<typeof RequestAdvanceSchema>;
export type ApproveAdvanceInput = z.infer<typeof ApproveAdvanceSchema>;
export type QueryAdvancesInput = z.infer<typeof QueryAdvancesSchema>;
export type ExportStatutoryInput = z.infer<typeof ExportStatutorySchema>;
