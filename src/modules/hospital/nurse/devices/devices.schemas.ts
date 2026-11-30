import { z } from 'zod';

export const InsertDeviceSchema = z.object({
  body: z.object({
    deviceType: z.enum([
      'iv_cannula',
      'central_line',
      'urinary_catheter',
      'ng_tube',
      'drain',
      'tracheostomy',
      'wound',
      'pressure_sore',
      'other',
    ]),
    site: z.string().min(1, 'Anatomical insertion site is required'),
    size: z.string().optional(),
    insertedAt: z.string().datetime().optional(),
    reviewDueAt: z.string().datetime().optional(),
    details: z.record(z.string(), z.any()).optional(),
  }),
});

export const CheckDeviceSchema = z.object({
  body: z.object({
    redness: z.boolean().optional(),
    swelling: z.boolean().optional(),
    tenderness: z.boolean().optional(),
    phlebitisScore: z.number().int().min(0).max(5).optional(),
    dressingIntact: z.boolean().optional(),
    patency: z.boolean().optional(),
    drainageMl: z.number().min(0).optional(),
    notes: z.string().optional(),
  }),
});

export const RemoveDeviceSchema = z.object({
  body: z.object({
    removalReason: z.string().min(3, 'Removal reason is required'),
    removedAt: z.string().datetime().optional(),
  }),
});

export const WoundAssessmentSchema = z.object({
  body: z.object({
    site: z.string().min(1, 'Wound site / location is required'),
    woundType: z.enum(['wound', 'pressure_sore']).optional(),
    woundStage: z.enum([
      'stage_1',
      'stage_2',
      'stage_3',
      'stage_4',
      'unstageable',
      'deep_tissue_injury',
      'surgical_wound',
      'burn',
    ]),
    lengthCm: z.number().positive(),
    widthCm: z.number().positive(),
    depthCm: z.number().min(0).optional(),
    tunneling: z.boolean().optional(),
    exudate: z.enum(['none', 'scant', 'moderate', 'copious']),
    exudateType: z.enum(['serous', 'sanguineous', 'serosanguineous', 'purulent']),
    woundBed: z.enum(['granulating', 'slough', 'eschar', 'epithelializing', 'mixed']),
    treatmentPlan: z.string().min(3, 'Wound care treatment plan is required'),
    dressingType: z.string().min(1, 'Dressing type is required'),
    reviewDueDays: z.number().int().min(1).max(30).optional(),
  }),
});

export const AttachWoundPhotoSchema = z.object({
  body: z.object({
    // Multipart uploads carry the file instead; the service requires one of the two
    photoUrl: z.string().min(1).optional(),
    caption: z.string().optional(),
  }),
});

export type InsertDeviceInput = z.infer<typeof InsertDeviceSchema>['body'];
export type CheckDeviceInput = z.infer<typeof CheckDeviceSchema>['body'];
export type RemoveDeviceInput = z.infer<typeof RemoveDeviceSchema>['body'];
export type WoundAssessmentInput = z.infer<typeof WoundAssessmentSchema>['body'];
export type AttachWoundPhotoInput = z.infer<typeof AttachWoundPhotoSchema>['body'];
