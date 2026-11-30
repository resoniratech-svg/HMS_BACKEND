import { z } from 'zod';

export const PartographEntrySchema = z.object({
  body: z.object({
    cervixCm: z.number().min(0).max(10, 'Cervix dilation is between 0 and 10 cm'),
    fetalHeartRate: z.number().int().min(50).max(220, 'Fetal heart rate is in bpm'),
    contractionsFreqPer10Min: z.number().int().min(0).max(10),
    contractionDurationSec: z.number().int().min(0).max(120),
    liquor: z.enum(['intact', 'clear', 'meconium_stained', 'blood_stained', 'absent']),
    moulding: z.enum(['none', '1', '2', '3']).optional(),
    maternalBpSys: z.number().optional(),
    maternalBpDia: z.number().optional(),
    maternalPulse: z.number().optional(),
    oxytocinUnitsPerLitre: z.number().min(0).optional(),
    oxytocinDropsPerMin: z.number().min(0).optional(),
    notes: z.string().optional(),
    downtimeEntry: z.boolean().optional(),
  }),
});

export const DeliveryRecordSchema = z.object({
  body: z.object({
    deliveredAt: z.string().datetime().optional(),
    deliveryMode: z.enum(['normal_vaginal', 'assisted_forceps', 'assisted_vacuum', 'cesarean']),
    perineum: z.enum(['intact', 'episiotomy', '1st_degree', '2nd_degree', '3rd_degree', '4th_degree']),
    bloodLossMl: z.number().min(0, 'Blood loss in ml'),
    placentaComplete: z.boolean(),
    oxytocicGiven: z.boolean(),
    babyGender: z.enum(['male', 'female', 'ambiguous']),
    birthWeightGrams: z.number().positive('Birth weight in grams is required'),
    apgar1Min: z.number().int().min(0).max(10),
    apgar5Min: z.number().int().min(0).max(10),
    createBabyEncounter: z.boolean().optional().default(true),
    resuscitationRequired: z.boolean().optional().default(false),
    notes: z.string().optional(),
    downtimeEntry: z.boolean().optional(),
  }),
});

// Postnatal observations (Module 19): mother and baby are charted on their own encounters
export const PostnatalEntrySchema = z.object({
  body: z
    .object({
      subject: z.enum(['mother', 'baby']),
      // mother
      bpSys: z.number().min(0).max(300).optional(),
      bpDia: z.number().min(0).max(250).optional(),
      pulse: z.number().min(0).max(300).optional(),
      temp: z.number().min(30).max(45).optional(),
      fundusFirm: z.boolean().optional(),
      fundalHeightCm: z.number().min(0).max(40).optional(),
      lochia: z.enum(['normal', 'heavy', 'foul_smelling', 'clots']).optional(),
      perineumCondition: z.enum(['healthy', 'swollen', 'gaping', 'infected']).optional(),
      breastfeeding: z.enum(['established', 'difficulty', 'not_started']).optional(),
      // baby
      heartRate: z.number().min(0).max(300).optional(),
      rr: z.number().min(0).max(120).optional(),
      spo2: z.number().min(0).max(100).optional(),
      feeding: z.enum(['breast', 'expressed', 'formula', 'poor']).optional(),
      cord: z.enum(['clean_dry', 'bleeding', 'infected']).optional(),
      jaundice: z.enum(['none', 'mild', 'marked']).optional(),
      urinePassed: z.boolean().optional(),
      stoolPassed: z.boolean().optional(),
      weightGrams: z.number().positive().optional(),
      notes: z.string().optional(),
      downtimeEntry: z.boolean().optional(),
    })
    .refine((b) => Object.keys(b).some((k) => !['subject', 'notes', 'downtimeEntry'].includes(k)), {
      message: 'At least one observation is required',
    }),
});

export type PostnatalEntryInput = z.input<typeof PostnatalEntrySchema>['body'];
export type PartographEntryInput = z.input<typeof PartographEntrySchema>['body'];
export type DeliveryRecordInput = z.input<typeof DeliveryRecordSchema>['body'];
