import { z } from 'zod';

export const InitiateExitSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      resignationDate: val.resignationDate ?? val.date ?? new Date().toISOString().split('T')[0],
      reason: val.reason ?? val.remarks ?? 'Personal reasons and relocation',
    };
  }
  return val;
}, z.object({
  employeeId: z.string().uuid(),
  resignationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'resignationDate must be YYYY-MM-DD'),
  lastWorkingDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'lastWorkingDay must be YYYY-MM-DD').optional(),
  exitType: z.enum(['resignation', 'termination', 'retirement', 'contract_end']).default('resignation'),
  reason: z.string().min(5).max(500),
  remarks: z.string().max(500).optional(),
}));

export const UpdateChecklistSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      itemKey: val.itemKey ?? val.key ?? val.department ?? 'it_clearance',
      cleared: val.cleared !== undefined ? Boolean(val.cleared) : true,
    };
  }
  return val;
}, z.object({
  itemKey: z.string().min(2).max(50).optional(),
  cleared: z.boolean().optional(),
  notes: z.string().max(300).optional(),
  checklist: z.record(z.string(), z.any()).optional(),
}).refine((data) => data.itemKey !== undefined || data.checklist !== undefined, {
  message: 'Either itemKey or checklist must be provided',
}));

export const CalculateSettlementSchema = z.object({
  leaveEncashmentDays: z.number().nonnegative().optional(),
  unpaidDays: z.number().nonnegative().optional(),
  gratuityAmount: z.number().nonnegative().optional(),
  bonusOrExGratia: z.number().nonnegative().optional(),
  noticeShortfallDays: z.number().nonnegative().optional(),
  deductions: z.number().nonnegative().optional(),
  notes: z.string().max(500).optional(),
});

export const SettleAndHandoverSchema = z.object({
  mode: z.enum(['bank_transfer', 'cheque', 'cash', 'upi']).default('bank_transfer'),
  bankAccountCode: z.string().max(50).optional(),
  bankAccountId: z.string().optional(),
  paymentDueDate: z.string().optional(),
  remarks: z.string().optional(),
});

export const QueryExitsSchema = z.object({
  status: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type InitiateExitInput = z.infer<typeof InitiateExitSchema>;
export type UpdateChecklistInput = z.infer<typeof UpdateChecklistSchema>;
export type CalculateSettlementInput = z.infer<typeof CalculateSettlementSchema>;
export type SettleAndHandoverInput = z.infer<typeof SettleAndHandoverSchema>;
export type QueryExits = z.infer<typeof QueryExitsSchema>;
