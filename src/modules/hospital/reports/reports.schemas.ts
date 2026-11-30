import { z } from 'zod';

export const reportCategories = [
  'hospital',
  'financial',
  'doctors',
  'clinical_quality',
  'pharmacy',
  'lab_radiology',
  'inspections',
  'store',
  'hr',
  'marketing',
  'package_usage',
  'coupons',
  'opd',
  'revenue',
] as const;

export const queryReportSchema = z.object({
  branchId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
});

export const scheduleReportSchema = z.preprocess(
  (val: any) => {
    if (!val || typeof val !== 'object') return val;
    const raw = { ...val };
    const category = raw.category || raw.reportCategory || raw.reportType;
    const recipients = raw.recipients || raw.recipientEmails;
    const filters = raw.filters && typeof raw.filters === 'object' ? { ...raw.filters } : {};
    if (raw.format) filters.format = raw.format;
    if (raw.time) filters.time = raw.time;

    return {
      ...raw,
      category,
      reportCategory: category,
      recipients,
      recipientEmails: recipients,
      filters,
    };
  },
  z
    .object({
      reportCategory: z.enum(reportCategories).optional(),
      category: z.enum(reportCategories).optional(),
      frequency: z.enum(['daily', 'weekly', 'monthly']),
      recipientEmails: z.array(z.string().email()).optional(),
      recipients: z.array(z.string().email()).optional(),
      filters: z.record(z.string(), z.unknown()).default({}),
    })
    .refine((d) => !!(d.category || d.reportCategory), {
      message: 'category or reportCategory is required',
      path: ['category'],
    })
    .refine(
      (d) =>
        !!(
          (d.recipients && d.recipients.length > 0) ||
          (d.recipientEmails && d.recipientEmails.length > 0)
        ),
      {
        message: 'recipients or recipientEmails must contain at least 1 email',
        path: ['recipients'],
      },
    )
    .transform((d) => ({
      reportCategory: (d.category || d.reportCategory)!,
      frequency: d.frequency,
      recipientEmails: (d.recipients || d.recipientEmails)!,
      filters: d.filters,
    }))
);

