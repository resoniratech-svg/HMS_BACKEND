import { z } from 'zod';

export const DOWNTIME_REASONS = [
  'internet',
  'power',
  'network',
  'platform',
  'maintenance',
  'device',
  'other',
] as const;

export type DowntimeReason = (typeof DOWNTIME_REASONS)[number];

export const DOWNTIME_STATUSES = [
  'scheduled',
  'active',
  'back_entry',
  'closed',
  'cancelled',
] as const;

export type DowntimeStatus = (typeof DOWNTIME_STATUSES)[number];

export const ScheduleDowntimeSchema = z.object({
  reason: z.enum(DOWNTIME_REASONS),
  scheduledStart: z.coerce.date(),
  expectedEnd: z.coerce.date(),
  areaIds: z.array(z.string().uuid()).optional().default([]),
  description: z.string().trim().min(1, 'Reason or description is required'),
});

export const DeclareDowntimeSchema = z.object({
  reason: z.enum(DOWNTIME_REASONS),
  areaIds: z.array(z.string().uuid()).optional().default([]),
  description: z.string().trim().min(1, 'Outage reason or description is required'),
});

export const AddDowntimeNoteSchema = z.object({
  text: z.string().trim().min(1, 'Note text is required'),
});

export const EndDowntimeSchema = z.object({
  backEntryHours: z.coerce.number().int().positive().max(168).optional(),
  note: z.string().trim().optional(),
});

export const CloseBackEntrySchema = z.object({
  createIncident: z.boolean().optional().default(false),
  incidentSummary: z.string().trim().optional(),
});

export const ReadinessCheckSchema = z.object({
  items: z.record(z.string(), z.boolean()).optional(),
  wardChecklists: z
    .array(
      z.object({
        wardId: z.string().uuid(),
        formsAvailable: z.boolean(),
        printerWorking: z.boolean(),
        note: z.string().trim().optional(),
      }),
    )
    .optional(),
  notes: z.string().trim().optional(),
});
