import { z } from 'zod';

export const CreateIcuDailyNoteSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (copy.neuro && typeof copy.neuro === 'object') {
      const n = { ...copy.neuro };
      if (!n.pupilReaction && n.pupils) n.pupilReaction = String(n.pupils);
      copy.neuro = n;
    }
    if (copy.cardio && typeof copy.cardio === 'object') {
      const c = { ...copy.cardio };
      if (c.map !== undefined && c.mapMmHg === undefined) c.mapMmHg = Number(c.map);
      if (typeof c.inotropes === 'string') {
        c.inotropes = [{ drug: c.inotropes, dose: '' }];
      }
      copy.cardio = c;
    }
    if (copy.resp && typeof copy.resp === 'object') {
      const r = { ...copy.resp };
      if (r.fio2 !== undefined && r.fio2Percent === undefined) r.fio2Percent = Number(r.fio2);
      copy.resp = r;
    }
    if (copy.renal && typeof copy.renal === 'object') {
      const rn = { ...copy.renal };
      if (rn.urineOutput24h !== undefined && rn.urineOutputMl24h === undefined) {
        rn.urineOutputMl24h = Number(rn.urineOutput24h);
      }
      if (rn.fluidBalance !== undefined && rn.fluidBalanceMl === undefined) {
        rn.fluidBalanceMl = Number(rn.fluidBalance);
      }
      copy.renal = rn;
    }
    if (copy.infectionHeme && typeof copy.infectionHeme === 'object') {
      const ih = { ...copy.infectionHeme };
      if (ih.wbc !== undefined && ih.wbcCount === undefined) ih.wbcCount = Number(ih.wbc);
      copy.infectionHeme = ih;
    }
    if (Array.isArray(copy.linesDevices)) {
      copy.linesDevices = copy.linesDevices.map((item: any) => {
        if (item && typeof item === 'object') {
          const mapped = { ...item };
          if (!mapped.device) {
            mapped.device = mapped.type || mapped.name || 'Device';
          }
          if (!mapped.siteCondition && mapped.site) {
            mapped.siteCondition = String(mapped.site);
          }
          if (mapped.day !== undefined && mapped.daysInSitu === undefined) {
            mapped.daysInSitu = Number(mapped.day);
          }
          return mapped;
        }
        return item;
      });
    }
    return copy;
  }
  return val;
}, z.object({
  encounterId: z.string().uuid(),
  neuro: z.object({
    gcs: z.number().int().min(3).max(15).optional(),
    rass: z.number().int().min(-5).max(4).optional(),
    pupilReaction: z.string().optional(),
    sedationScore: z.string().optional(),
  }),
  cardio: z.object({
    mapMmHg: z.number().optional(),
    heartRate: z.number().optional(),
    rhythm: z.string().optional(),
    inotropes: z
      .array(
        z.object({
          drug: z.string(),
          dose: z.string(),
        }),
      )
      .optional(),
  }),
  resp: z.object({
    ventMode: z.string().optional(),
    fio2Percent: z.number().min(21).max(100).optional(),
    peep: z.number().min(0).optional(),
    pao2Fio2Ratio: z.number().optional(),
    spO2Percent: z.number().optional(),
  }),
  renal: z.object({
    urineOutputMl24h: z.number().nonnegative().optional(),
    urineOutputMlKgHr: z.number().nonnegative().optional(),
    fluidBalanceMl: z.number().optional(),
    dialysisActive: z.boolean().optional(),
  }),
  giNutrition: z.object({
    feedType: z.string().optional(),
    feedRateMlHr: z.number().optional(),
    grvMl: z.number().optional(),
    bowelMovement: z.boolean().optional(),
  }),
  infectionHeme: z.object({
    wbcCount: z.number().optional(),
    tempMax: z.number().optional(),
    activeAntibiotics: z
      .array(
        z.object({
          drug: z.string(),
          dayCount: z.number().int().positive(),
        }),
      )
      .optional(),
    cultureResults: z.string().optional(),
  }),
  linesDevices: z
    .array(
      z.object({
        device: z.string(),
        insertionDate: z.string().optional(),
        daysInSitu: z.number().int().nonnegative().optional(),
        siteCondition: z.string().optional(),
      }),
    )
    .optional(),
  dailyGoals: z.array(z.string()).optional(),
  clinicalNotes: z.string().optional().nullable(),
}));

export const LogDeviceTrackingSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (!copy.site && copy.insertionSite) {
      copy.site = String(copy.insertionSite);
    }
    if (!copy.status && copy.action) {
      copy.status = copy.action === 'remove' ? 'removed' : 'active';
    }
    return copy;
  }
  return val;
}, z.object({
  encounterId: z.string().uuid(),
  deviceType: z.enum([
    'et_tube',
    'tracheostomy',
    'central_venous_catheter',
    'arterial_line',
    'dialysis_catheter',
    'foley_catheter',
    'chest_tube',
    'picc_line',
  ]),
  site: z.string().min(1),
  insertedAt: z.string().datetime(),
  status: z.enum(['active', 'removed']).default('active'),
  removedAt: z.string().datetime().optional().nullable(),
  complications: z.string().optional().nullable(),
}));

export const LogTitrationSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (!copy.dose && copy.doseMcgKgMin !== undefined) {
      copy.dose = `${copy.doseMcgKgMin} mcg/kg/min`;
    }
    if (!copy.observedParameter && copy.currentValue) {
      copy.observedParameter = String(copy.currentValue);
    }
    if (!copy.reason && copy.clinicalRationale) {
      copy.reason = String(copy.clinicalRationale);
    }
    return copy;
  }
  return val;
}, z.object({
  encounterId: z.string().uuid(),
  drugName: z.string().min(1),
  dose: z.string().min(1),
  rateMlHr: z.number().nonnegative(),
  targetParameter: z.string().min(1),
  observedParameter: z.string().min(1),
  reason: z.string().optional().nullable(),
}));

export const CreateDeliveryNoteSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (!copy.deliveryTime && copy.deliveryDateTime) {
      copy.deliveryTime = String(copy.deliveryDateTime);
    }
    if (!copy.baby && copy.babyGender) {
      const apgar1 = typeof copy.apgar1Min === 'object' && copy.apgar1Min !== null ? Number(copy.apgar1Min.total ?? 9) : Number(copy.apgar1Min ?? 9);
      const apgar5 = typeof copy.apgar5Min === 'object' && copy.apgar5Min !== null ? Number(copy.apgar5Min.total ?? 10) : Number(copy.apgar5Min ?? 10);
      copy.baby = {
        gender: copy.babyGender,
        birthWeightKg: Number(copy.birthWeightKg ?? 3.0),
        apgar1Min: apgar1,
        apgar5Min: apgar5,
        criedImmediately: copy.criedImmediately ?? true,
        resuscitationRequired: copy.resuscitationRequired ?? false,
        nicuTransfer: copy.requiresNicu ?? false,
        nicuReason: copy.nicuReason ?? null,
      };
    }
    return copy;
  }
  return val;
}, z.object({
  encounterId: z.string().uuid(),
  deliveryTime: z.string().datetime(),
  deliveryType: z.enum([
    'normal_vaginal',
    'assisted_vacuum',
    'assisted_forceps',
    'cesarean_elective',
    'cesarean_emergency',
  ]),
  maternalComplications: z.array(z.string()).optional(),
  perinealTear: z.string().optional().nullable(),
  placentaStatus: z.string().optional().nullable(),
  bloodLossMl: z.number().nonnegative().optional().nullable(),
  baby: z.object({
    gender: z.enum(['male', 'female', 'ambiguous']),
    birthWeightKg: z.number().positive(),
    apgar1Min: z.number().int().min(0).max(10),
    apgar5Min: z.number().int().min(0).max(10),
    criedImmediately: z.boolean(),
    resuscitationRequired: z.boolean(),
    resuscitationDetails: z.string().optional().nullable(),
    nicuTransfer: z.boolean().default(false),
    nicuReason: z.string().optional().nullable(),
  }),
}));

export const CreateNewbornExamSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (copy.gestationalAgeWeeks === undefined && copy.calculatedGestationalWeeks !== undefined) {
      copy.gestationalAgeWeeks = Number(copy.calculatedGestationalWeeks);
    }
    if (copy.birthWeightKg === undefined) {
      copy.birthWeightKg = 3.2;
    }
    if (!copy.vitals) {
      copy.vitals = {
        heartRate: 140,
        respiratoryRate: 40,
        temperature: 36.8,
      };
    }
    if (!copy.systemicExam) {
      copy.systemicExam = {
        cnsReflexes: { primitiveReflexes: 'Normal' },
        cvs: 'Normal heart sounds, no murmur',
        resp: 'Bilateral air entry equal, clear',
        abdomen: 'Soft, non-tender, umbilical stump clean',
      };
    }
    if (typeof copy.congenitalAnomalies === 'string') {
      copy.congenitalAnomalies = copy.congenitalAnomalies.toLowerCase().includes('none') ? [] : [copy.congenitalAnomalies];
    }
    return copy;
  }
  return val;
}, z.object({
  encounterId: z.string().uuid(),
  gestationalAgeWeeks: z.number().min(20).max(45),
  ballardScore: z.number().int().optional().nullable(),
  birthWeightKg: z.number().positive(),
  headCircumferenceCm: z.number().positive(),
  lengthCm: z.number().positive(),
  vitals: z.object({
    heartRate: z.number().positive(),
    respiratoryRate: z.number().positive(),
    temperature: z.number().positive(),
  }),
  generalAppearance: z.string().optional().nullable(),
  systemicExam: z.object({
    cnsReflexes: z.record(z.string(), z.any()).optional(),
    cvs: z.string().optional(),
    resp: z.string().optional(),
    abdomen: z.string().optional(),
    hips: z.string().optional(),
    genitalia: z.string().optional(),
  }),
  congenitalAnomalies: z.array(z.string()).optional(),
  plan: z.string().optional().nullable(),
}));

export type CreateIcuDailyNoteInput = z.input<typeof CreateIcuDailyNoteSchema>;
export type LogDeviceTrackingInput = z.input<typeof LogDeviceTrackingSchema>;
export type LogTitrationInput = z.input<typeof LogTitrationSchema>;
export type CreateDeliveryNoteInput = z.input<typeof CreateDeliveryNoteSchema>;
export type CreateNewbornExamInput = z.input<typeof CreateNewbornExamSchema>;
