import { z } from 'zod';

// Paper charting happened in the past; an entry dated in the future is a typing error
const pastTime = z
  .string()
  .datetime()
  .refine((v) => new Date(v).getTime() <= Date.now() + 60000, 'time cannot be in the future');

export const DowntimeObservationItemSchema = z.object({
  obsType: z.string().min(1).max(30),
  subType: z.string().max(30).optional(),
  valueNum: z.number().optional(),
  valueText: z.string().max(100).optional(),
  unit: z.string().max(15).optional(),
  note: z.string().max(150).optional(),
  recordedAt: pastTime, // original paper recording time
});

export const DowntimeClinicalNoteItemSchema = z.object({
  noteType: z.string().min(1),
  freeText: z.string().min(1),
  content: z.record(z.string(), z.any()).optional(),
  recordedAt: pastTime,
});

/**
 * A dose charted on paper. It is matched to the scheduled dose (administrationId, or the due dose of
 * medicationOrderId nearest to givenAt) and recorded through the normal give / not-given path.
 */
export const DowntimeMedicationItemSchema = z
  .object({
    administrationId: z.string().uuid().optional(),
    medicationOrderId: z.string().uuid().optional(),
    status: z.enum(['given', 'not_given', 'held', 'refused']).default('given'),
    doseGiven: z.string().min(1).optional(),
    doseUnit: z.string().min(1).optional(),
    route: z.string().min(1).optional(),
    site: z.string().optional(),
    batchNo: z.string().max(40).optional(),
    givenAt: pastTime, // time on the paper chart (given, or decided not given)
    reason: z.string().max(200).optional(),
    confirmationToken: z.string().optional(),
    witnessToken: z.string().optional(),
  })
  .refine((m) => m.administrationId || m.medicationOrderId, 'administrationId or medicationOrderId is required')
  .refine((m) => m.status !== 'given' || (m.doseGiven && m.doseUnit && m.route), 'doseGiven, doseUnit and route are required for a given dose')
  .refine((m) => m.status === 'given' || (m.reason ?? '').trim().length >= 5, 'a reason of at least 5 characters is required when not given');

export const DowntimeEntrySchema = z.object({
  encounterId: z.string().uuid(),
  downtimeReason: z.string().min(3),
  observations: z.array(DowntimeObservationItemSchema).default([]),
  clinicalNotes: z.array(DowntimeClinicalNoteItemSchema).default([]),
  medications: z.array(DowntimeMedicationItemSchema).default([]),
});

// One patient's paper chart, or a batch of them ({ entries: [...] })
export const DowntimeBatchEntrySchema = z.object({
  body: z.union([z.object({ entries: z.array(DowntimeEntrySchema).min(1).max(50) }), DowntimeEntrySchema]),
});

export type DowntimeEntryInput = z.infer<typeof DowntimeEntrySchema>;
export type DowntimeBatchEntryInput = z.infer<typeof DowntimeBatchEntrySchema>['body'];
