import { z } from 'zod';

export const RecordIcuChartSchema = z.object({
  body: z.object({
    ventMode: z
      .enum(['volume_control', 'pressure_control', 'simv', 'cpap_psv', 'bipap', 'high_flow_nasal', 'none'])
      .optional(),
    fio2: z.number().min(21).max(100).optional(),
    peep: z.number().min(0).max(30).optional(),
    ventRate: z.number().min(0).max(60).optional(),
    tidalVolume: z.number().min(0).max(1500).optional(),
    rassScore: z.number().int().min(-5).max(4).optional(),
    gcs: z.number().int().min(3).max(15).optional(),
    painScore: z.number().int().min(0).max(10).optional(),
    pulse: z.number().min(0).max(300).optional(),
    bpSys: z.number().min(0).max(300).optional(),
    bpDia: z.number().min(0).max(250).optional(),
    map: z.number().min(0).max(250).optional(),
    cvp: z.number().min(-10).max(40).optional(),
    spo2: z.number().min(0).max(100).optional(),
    temp: z.number().min(30).max(45).optional(), // °C
    rr: z.number().min(0).max(80).optional(),
    etco2: z.number().min(0).max(150).optional(),
    downtimeEntry: z.boolean().optional(),
  }).refine((b) => Object.keys(b).some((k) => k !== 'downtimeEntry'), { message: 'At least one reading is required' }),
});

const DateQuery = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD');

export const IcuFlowSheetQuerySchema = z.object({
  query: z.object({
    hours: z.coerce.number().int().min(1).max(168).optional(),
    date: DateQuery.optional(),
  }),
});

export const NicuFlowSheetQuerySchema = z.object({
  query: z.object({ date: DateQuery.optional() }),
});

export const RecordNicuChartSchema = z.object({
  body: z.object({
    // daily weight: only when the baby was weighed
    weightGrams: z.number().positive().max(8000).optional(),
    heartRate: z.number().min(0).max(300).optional(),
    spo2: z.number().min(0).max(100).optional(),
    rr: z.number().min(0).max(150).optional(),
    skinTemp: z.number().min(30).max(42).optional(),
    incubatorTemp: z.number().min(20).max(40).optional(),
    phototherapy: z.boolean().optional().default(false),
    phototherapyType: z.enum(['single_surface', 'double_surface', 'bili_blanket']).optional(),
    feed: z
      .object({
        feedType: z.enum(['ebm', 'formula', 'donor_milk', 'tpn']),
        volumeMl: z.number().positive(),
        route: z.enum(['oral_spoon', 'paladai', 'gavage_og_tube', 'gavage_ng_tube', 'iv']),
        tolerance: z.enum(['well_tolerated', 'residue', 'vomited', 'distension']),
        residueMl: z.number().min(0).optional(),
      })
      .optional(),
    parentVisit: z
      .union([
        z.boolean(),
        z.object({
          visitor: z.string().min(1),
          relation: z.enum(['mother', 'father', 'guardian', 'other']),
          counselled: z.boolean().optional(),
          breastfed: z.boolean().optional(),
          notes: z.string().optional(),
        }),
      ])
      .optional(),
    kmcMinutes: z.number().int().min(0).max(1440).optional(),
    downtimeEntry: z.boolean().optional(),
  }).refine((b) => Object.keys(b).some((k) => !['downtimeEntry', 'phototherapy'].includes(k)) || b.phototherapy === true, {
    message: 'At least one entry is required',
  }),
});

export type RecordIcuChartInput = z.input<typeof RecordIcuChartSchema>['body'];
export type RecordNicuChartInput = z.input<typeof RecordNicuChartSchema>['body'];
