import { z } from 'zod';

export const updateMarketingSettingsSchema = z.object({
  partner_types: z.array(z.string()).optional(),
  inactive_partner_days: z.number().int().positive().optional(),
  auto_check_out_time: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/).optional(),
  no_update_alert_minutes: z.number().int().positive().optional(),
  location_min_accuracy_meters: z.number().positive().optional(),
  location_max_speed_kmh: z.number().positive().optional(),
  location_retention_days: z.number().int().positive().optional(),
  campaign_quiet_hours: z
    .object({
      start: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
      end: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
    })
    .optional(),
  campaign_frequency_limit: z
    .object({
      maxCount: z.number().int().positive(),
      windowDays: z.number().int().positive(),
    })
    .optional(),
  campaign_approval_required: z.boolean().optional(),
  feedback_triggers: z
    .object({
      opd_hours: z.number().positive(),
      discharge_hours: z.number().positive(),
    })
    .optional(),
  feedback_questions: z
    .array(
      z.object({
        id: z.string(),
        text: z.string(),
        scale: z.number().int().positive().default(5),
      })
    )
    .optional(),
  low_rating_threshold: z.number().int().min(1).max(5).optional(),
  camp_screening_fields: z.array(z.string()).optional(),
  show_bill_total: z.boolean().optional(),
  show_procedure_name: z.boolean().optional(),
  referral_match_window_days: z.number().int().positive().optional(),
  quietHoursStart: z.string().optional(),
  quietHoursEnd: z.string().optional(),
  frequencyCapPerMonth: z.number().optional(),
}).passthrough();

export type UpdateMarketingSettingsInput = z.infer<typeof updateMarketingSettingsSchema>;
