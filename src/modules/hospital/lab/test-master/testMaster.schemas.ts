import { z } from 'zod';

export const LabParameterRangeSchema = z.object({
  gender: z.enum(['all', 'male', 'female']).default('all'),
  age_from_days: z.number().int().min(0).default(0),
  age_to_days: z.number().int().min(0).default(43800), // ~120 years
  pregnant: z.boolean().default(false),
  low: z.number().nullable().optional(),
  high: z.number().nullable().optional(),
  text: z.string().max(120).optional(),
});

export const LabReflexRuleSchema = z.object({
  parameter_code: z.string().min(1).max(40),
  condition: z.enum(['greater_than', 'less_than', 'equal_to', 'contains', 'abnormal', 'critical']),
  threshold: z.union([z.number(), z.string()]).optional().nullable(),
  reflex_test_code: z.string().min(1).max(40),
  reason: z.string().max(200).optional(),
});

export const LabParameterDefinitionSchema = z.object({
  code: z.string().min(1).max(40),
  name: z.string().min(1).max(120),
  loinc_code: z.string().max(30).optional().nullable(),
  unit: z.string().max(20).optional().nullable(),
  decimals: z.number().int().min(0).max(6).default(2),
  result_type: z.enum(['number', 'text', 'choice', 'pos_neg']).default('number'),
  choices: z.array(z.string()).default([]),
  ranges: z.array(LabParameterRangeSchema).default([]),
  critical_low: z.number().nullable().optional(),
  critical_high: z.number().nullable().optional(),
  delta_percent: z.number().min(0).max(1000).nullable().optional(),
  calculated_formula: z.string().max(250).nullable().optional(),
});

export const LabTestMasterDataSchema = z.object({
  section: z.enum([
    'haematology',
    'biochemistry',
    'microbiology',
    'serology',
    'clinical_pathology',
    'histopathology',
    'blood_bank',
  ]),
  sample_type: z.string().min(1).max(40),
  container: z.string().min(1).max(40),
  volume_ml: z.number().min(0).optional().default(3.0),
  loinc_code: z.string().max(30).optional().nullable(),
  parameters: z.array(LabParameterDefinitionSchema).min(1),
  reflex_rules: z.array(LabReflexRuleSchema).default([]),
  panel_members: z.array(z.string()).default([]),
  method: z.string().max(120).optional(),
  analyser_codes: z.array(z.string()).default([]),
  tat_minutes: z.object({
    routine: z.number().int().min(1).default(240),
    urgent: z.number().int().min(1).default(60),
    stat: z.number().int().min(1).default(30),
  }),
  outsourced: z.boolean().default(false),
  partner_party_id: z.string().uuid().nullable().optional(),
  restricted: z.boolean().default(false),
  auto_release: z.boolean().default(false),
  standard_comments: z.array(z.string()).default([]),
  report_order: z.number().int().default(10),
  fasting_required: z.boolean().default(false),
  version: z.number().int().min(1).default(1),
});

export type LabTestMasterData = z.infer<typeof LabTestMasterDataSchema>;
export type LabParameterDefinition = z.infer<typeof LabParameterDefinitionSchema>;
export type LabParameterRange = z.infer<typeof LabParameterRangeSchema>;
