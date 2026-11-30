import { z } from 'zod';

export const CreateCorporateCaseSchema = z.object({
  encounterId: z.string().uuid(),
  patientId: z.string().uuid(),
  payerPartyId: z.string().uuid(), // Corporate company party
  corporateDetails: z.object({
    companyName: z.string().trim().min(2, 'Company name is required'),
    employeeId: z.string().trim().min(1, 'Employee ID is required'),
    employeeName: z.string().trim().min(1, 'Employee name is required'),
    relation: z.enum(['self', 'spouse', 'child', 'parent', 'other']).default('self'),
    department: z.string().trim().optional(),
    designation: z.string().trim().optional(),
    creditLimit: z.number().min(0).optional(),
    authorizationLetterNo: z.string().trim().optional(),
    authorizationDate: z.string().optional(),
    validUntil: z.string().optional(),
  }),
  estimateAmount: z.number().min(0).optional(),
});

export const ListCorporateCasesQuerySchema = z.object({
  status: z.string().optional(),
  payerPartyId: z.string().uuid().optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const GenerateCorporateInvoiceSchema = z.object({
  payerPartyId: z.string().uuid('Corporate company party ID is required'),
  periodFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid start date (YYYY-MM-DD) is required'),
  periodTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid end date (YYYY-MM-DD) is required'),
  billIds: z.array(z.string().uuid()).min(1, 'At least one bill must be included in the invoice'),
  gstRate: z.number().min(0).max(28).optional().default(0),
  notes: z.string().trim().optional(),
});

export const ListCorporateInvoicesQuerySchema = z.object({
  payerPartyId: z.string().uuid().optional(),
  status: z.enum(['draft', 'sent', 'part_paid', 'paid', 'written_off', 'cancelled']).optional(),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const CorporateInvoicePaymentSchema = z.object({
  amount: z.number().positive('Payment amount must be greater than zero'),
  tdsAmount: z.number().min(0).default(0),
  paymentDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default(() => new Date().toISOString().slice(0, 10)),
  paymentMethod: z.enum(['bank_transfer', 'cheque', 'neft', 'rtgs']).default('bank_transfer'),
  reference: z.string().trim().min(1, 'Payment reference / UTR / Cheque number is required'),
  notes: z.string().trim().optional(),
});

export const TdsCreditNoteSchema = z.object({
  certificateNo: z.string().trim().min(1, 'Form 16A Certificate Number is required'),
  tdsAmount: z.number().positive('TDS amount must be positive'),
  financialYear: z.string().regex(/^\d{4}-\d{2}$/, 'Financial year format must be YYYY-YY (e.g. 2026-27)'),
  quarter: z.enum(['Q1', 'Q2', 'Q3', 'Q4']),
  notes: z.string().trim().optional(),
});

export const SendCorporateReminderSchema = z.object({
  reminderType: z.enum(['first_reminder', 'second_reminder', 'final_notice']).default('first_reminder'),
  recipientEmail: z.string().email().optional(),
  message: z.string().trim().optional(),
});
