import { z } from 'zod';

export const CreatePaymentOutSchema = z.object({
  payeeType: z.enum([
    'supplier',
    'salary_batch',
    'doctor',
    'referral_partner',
    'partner',
    'patient_refund',
    'statutory',
    'other',
  ]),
  payeePartyId: z.string().uuid().optional(),
  payeeUserId: z.string().uuid().optional(),
  periodFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  periodTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  statement: z.record(z.string(), z.any()).optional().default({}),
  gross: z.number().min(0, 'Gross amount must be non-negative'),
  tdsSection: z.string().trim().optional(),
  tdsAmount: z.number().min(0).optional().default(0),
  net: z.number().min(0, 'Net amount must be non-negative'),
  mode: z.enum(['bank_transfer', 'cheque', 'cash', 'upi']).optional().default('bank_transfer'),
  bankAccountCode: z.string().trim().optional(),
  reference: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

export const ListPaymentsOutQuerySchema = z.object({
  payeeType: z.enum([
    'supplier',
    'salary_batch',
    'doctor',
    'referral_partner',
    'partner',
    'patient_refund',
    'statutory',
    'other',
  ]).optional(),
  status: z.enum(['draft', 'pending_approval', 'approved', 'paid', 'cancelled']).optional(),
  payeePartyId: z.string().uuid().optional(),
  payeeUserId: z.string().uuid().optional(),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const ApprovePaymentOutSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  remarks: z.string().trim().optional(),
});

export const ExecutePaymentOutSchema = z.object({
  mode: z.enum(['bank_transfer', 'cheque', 'cash', 'upi']).default('bank_transfer'),
  bankAccountCode: z.string().trim().optional(),
  reference: z.string().trim().min(1, 'Payment reference (UTR / Cheque no / Transaction ID) is required'),
  paidOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default(() => new Date().toISOString().slice(0, 10)),
  notes: z.string().trim().optional(),
});

export const ListPayablesQuerySchema = z.object({
  payableType: z.string().optional(),
  partyId: z.string().uuid().optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const SalaryBatchImportSchema = z.object({
  periodFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  periodTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  bankAccountCode: z.string().trim().default('HDFC-MAIN'),
  employees: z
    .array(
      z.object({
        employeeUserId: z.string().uuid().optional(),
        employeeCode: z.string().trim().optional(),
        employeeName: z.string().trim(),
        department: z.string().trim().optional(),
        grossSalary: z.number().min(0),
        deductions: z.number().min(0).default(0),
        tds: z.number().min(0).default(0),
        netSalary: z.number().min(0),
        bankAccountMasked: z.string().trim().optional(),
        ifsc: z.string().trim().optional(),
      })
    )
    .min(1, 'Salary batch must contain at least one employee line'),
});
