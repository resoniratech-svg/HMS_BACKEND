import { z } from 'zod';

export const ModalityEnum = z.enum([
  'xray',
  'ct',
  'mri',
  'usg',
  'mammography',
  'fluoroscopy',
  'dexa',
  'other',
]);

export const ContrastDefaultEnum = z.enum(['none', 'optional', 'required']);
export const ContrastTypeEnum = z.enum(['iodinated', 'gadolinium', 'barium']).optional().nullable();

export const TatMinutesSchema = z.object({
  scan_routine: z.number().int().positive().default(120),
  scan_stat: z.number().int().positive().default(30),
  report_routine: z.number().int().positive().default(240),
  report_stat: z.number().int().positive().default(60),
});

export const RadiologyProcedureDataSchema = z.object({
  modality: ModalityEnum,
  body_part: z.string().optional().nullable(),
  contrast_default: ContrastDefaultEnum.default('none'),
  contrast_type: ContrastTypeEnum,
  preparation_text: z.string().optional().nullable(),
  fasting_hours: z.number().nonnegative().optional().nullable(),
  slot_minutes: z.number().int().positive().default(20),
  tat_minutes: TatMinutesSchema.default({
    scan_routine: 120,
    scan_stat: 30,
    report_routine: 240,
    report_stat: 60,
  }),
  critical_findings: z.array(z.string()).default([]),
  consent_required: z.boolean().default(false),
  radiologist_present: z.boolean().default(false),
  ionising: z.boolean().default(false),
  obstetric: z.boolean().default(false),
  safety_checklist_code: z.string().optional().nullable(),
  default_template_id: z.string().uuid().optional().nullable(),
  version: z.number().int().positive().default(1),
});

export type RadiologyProcedureData = z.infer<typeof RadiologyProcedureDataSchema>;

export const CreateProcedureSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(200),
  data: RadiologyProcedureDataSchema.optional(),
  // Flattened field support
  modality: ModalityEnum.optional(),
  body_part: z.string().optional(),
  contrast_default: ContrastDefaultEnum.optional(),
  contrast_type: ContrastTypeEnum,
  preparation_text: z.string().optional(),
  fasting_hours: z.number().optional(),
  slot_minutes: z.number().optional(),
  tat_minutes: TatMinutesSchema.optional(),
  critical_findings: z.array(z.string()).optional(),
  consent_required: z.boolean().optional(),
  radiologist_present: z.boolean().optional(),
  ionising: z.boolean().optional(),
  obstetric: z.boolean().optional(),
  safety_checklist_code: z.string().optional(),
  default_template_id: z.string().uuid().optional(),
});

export const UpdateProcedureSchema = z.object({
  name: z.string().min(2).max(200).optional(),
  data: RadiologyProcedureDataSchema.partial().optional(),
  modality: ModalityEnum.optional(),
  body_part: z.string().optional(),
  contrast_default: ContrastDefaultEnum.optional(),
  contrast_type: ContrastTypeEnum,
  preparation_text: z.string().optional(),
  fasting_hours: z.number().optional(),
  slot_minutes: z.number().optional(),
  tat_minutes: TatMinutesSchema.optional(),
  critical_findings: z.array(z.string()).optional(),
  consent_required: z.boolean().optional(),
  radiologist_present: z.boolean().optional(),
  ionising: z.boolean().optional(),
  obstetric: z.boolean().optional(),
  safety_checklist_code: z.string().optional(),
  default_template_id: z.string().uuid().optional(),
});

export const MachineSchema = z.object({
  code: z.string().min(1).max(40),
  make: z.string().optional(),
  model: z.string().optional(),
  licence_record_id: z.string().uuid().optional().nullable(),
  pacs_ae_title: z.string().optional().nullable(),
  status: z.enum(['working', 'down', 'maintenance']).default('working'),
  down_since: z.string().datetime().optional().nullable(),
  down_reason: z.string().optional().nullable(),
});

export const CreateImagingRoomSchema = z.object({
  code: z.string().min(1).max(40).optional(),
  name: z.string().min(2).max(100),
  branchId: z.string().uuid().optional(),
  modality: ModalityEnum.optional(),
  working_hours: z.object({
    start: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
    end: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  }).optional(),
  breaks: z.array(z.object({
    start: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
    end: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
    label: z.string().optional(),
  })).default([]),
  emergency_slots: z.number().int().nonnegative().default(0),
  machines: z.array(MachineSchema).default([]),
});
export type CreateImagingRoomInput = z.infer<typeof CreateImagingRoomSchema>;

export const UpdateImagingRoomSchema = z.object({
  name: z.string().optional(),
  modality: ModalityEnum.optional(),
  working_hours: z.object({
    start: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
    end: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  }).optional(),
  breaks: z.array(z.object({
    start: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
    end: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
    label: z.string().optional(),
  })).default([]),
  emergency_slots: z.number().int().nonnegative().default(0),
  machines: z.array(MachineSchema).default([]),
});

export const MachineDownSchema = z
  .object({
    reason: z.string().min(3).optional(),
    down_reason: z.string().min(3).optional(),
    estimated_recovery: z.string().datetime().optional(),
  })
  .refine((data) => data.reason || data.down_reason, {
    message: 'Reason for machine downtime is required',
    path: ['reason'],
  });

export const EquipmentLogSchema = z.object({
  entry_type: z.enum([
    'startup_check',
    'quality_check',
    'kit_check',
    'calibration',
    'maintenance',
    'breakdown',
  ]),
  machine_code: z.string().min(1).max(40).default('general'),
  rule_result: z.enum(['pass', 'fail', 'warning']).optional(),
  rules_broken: z.array(z.string()).default([]),
  details: z.record(z.string(), z.any()).default({}),
  action_taken: z.string().optional(),
  run_at: z.string().datetime().optional(),
});

export const StartupCheckSchema = z.object({
  interlocks_ok: z.boolean().default(true),
  warming_up_ok: z.boolean().default(true),
  emergency_stop_ok: z.boolean().default(true),
  laser_light_ok: z.boolean().default(true),
  details: z.record(z.string(), z.any()).default({}),
  notes: z.string().optional(),
});

export const QualityCheckSchema = z.object({
  test_type: z.enum(['phantom', 'calibration', 'uniformity', 'accuracy']).default('phantom'),
  rule_result: z.enum(['pass', 'fail', 'warning']).default('pass'),
  details: z.record(z.string(), z.any()).default({}),
  action_taken: z.string().optional(),
});

export const KitCheckSchema = z.object({
  kit_location: z.string().optional().default('main_radiology'),
  adrenaline_available: z.boolean().default(true),
  hydrocortisone_available: z.boolean().default(true),
  chlorpheniramine_available: z.boolean().default(true),
  oxygen_available: z.boolean().default(true),
  resuscitation_equipment_ok: z.boolean().default(true),
  seals_intact: z.boolean().default(true),
  all_within_expiry: z.boolean().default(true),
  rule_result: z.enum(['pass', 'fail', 'warning']).default('pass'),
  details: z.record(z.string(), z.any()).default({}),
});
