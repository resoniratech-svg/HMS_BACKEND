import { z } from 'zod';

const SlaTargetSchema = z.object({
  response_min: z.number().int().min(1),
  resolve_min: z.number().int().min(1),
});

const IntegrationThresholdSchema = z.object({
  expected_interval_min: z.number().int().min(1).optional(),
  amber_failures: z.number().int().min(1).optional(),
  red_failures: z.number().int().min(1).optional(),
  window_min: z.number().int().min(1).optional(),
});

export const ItSettingsSchema = z.object({
  print_routing: z.record(z.string(), z.any()).optional(),
  ticket_targets: z
    .object({
      urgent: SlaTargetSchema.optional(),
      high: SlaTargetSchema.optional(),
      normal: SlaTargetSchema.optional(),
      low: SlaTargetSchema.optional(),
    })
    .optional(),
  patient_care_location_ids: z.array(z.string()).optional(),
  auto_close_days: z.number().int().min(1).max(30).optional(),
  health_thresholds: z.record(z.string(), IntegrationThresholdSchema).optional(),
  downtime: z
    .object({
      back_entry_hours: z.number().int().min(1).max(72).optional(),
      banner_text: z.string().optional(),
      readiness_checklist: z.array(z.string()).optional(),
      printout_max_age_min: z.number().int().min(15).max(180).optional(),
    })
    .optional(),
  security_watch: z
    .object({
      failed_logins_per_user: z.number().int().min(1).optional(),
      failed_logins_per_ip: z.number().int().min(1).optional(),
      window_min: z.number().int().min(1).optional(),
      unusual_hours: z
        .object({
          start: z.number().int().min(0).max(23),
          end: z.number().int().min(0).max(23),
        })
        .optional(),
      allowed_networks: z.array(z.string()).optional(),
    })
    .optional(),
  integration_event_retention_days: z.number().int().min(7).max(365).optional(),
});

export type ItSettingsInput = z.infer<typeof ItSettingsSchema>;
