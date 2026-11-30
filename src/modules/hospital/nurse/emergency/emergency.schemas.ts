import { z } from 'zod';

export const EmergencyTriageSchema = z.object({
  body: z.object({
    category: z.enum(['red', 'orange', 'yellow', 'green', 'blue', 'black']),
    chiefComplaint: z.string().min(2, 'Chief complaint is required'),
    mechanismOfInjury: z.string().optional(),
    painScore: z.number().min(0).max(10).optional(),
    avpu: z.enum(['alert', 'voice', 'pain', 'unresponsive']).optional(),
    gcs: z.number().min(3).max(15).optional(),
    mobility: z.enum(['walking', 'with_assistance', 'stretcher', 'wheelchair', 'immobile']).optional(),
    pregnancy: z.boolean().optional(),
    gestationWeeks: z.number().optional(),
    mlc: z.boolean().optional(),
    mlcDetails: z
      .object({
        policeStation: z.string().optional(),
        officerName: z.string().optional(),
        badgeNo: z.string().optional(),
        incidentTime: z.string().optional(),
        incidentLocation: z.string().optional(),
      })
      .optional(),
    vitals: z
      .object({
        temp: z.number().optional(),
        pulse: z.number().optional(),
        bpSys: z.number().optional(),
        bpDia: z.number().optional(),
        rr: z.number().optional(),
        spo2: z.number().optional(),
        o2Support: z.string().optional(),
      })
      .optional(),
    downtimeEntry: z.boolean().optional(),
  }),
});

export const CodeBlueEventSchema = z.object({
  body: z.object({
    eventAt: z.string().datetime().optional(),
    teamLeaderId: z.string().uuid().optional(),
    airwayNurseId: z.string().uuid().optional(),
    compressorId: z.string().uuid().optional(),
    initialRhythm: z.enum(['VF', 'pVT', 'PEA', 'Asystole', 'Bradycardia', 'ROSC']),
    cprCycles: z
      .array(
        z.object({
          cycleNumber: z.number().int().min(1),
          startedAt: z.string(),
          endedAt: z.string().optional(),
          rhythm: z.string(),
          compressionRate: z.number().optional(),
          roscChecked: z.boolean().default(false),
          roscPresent: z.boolean().default(false),
        }),
      )
      .optional(),
    defibrillations: z
      .array(
        z.object({
          shockNumber: z.number().int().min(1),
          shockAt: z.string(),
          energyJoules: z.number().int(),
          rhythmPostShock: z.string(),
        }),
      )
      .optional(),
    medications: z
      .array(
        z.object({
          drug: z.string(),
          dose: z.string(),
          route: z.string(),
          givenAt: z.string(),
          givenBy: z.string().uuid().optional(),
        }),
      )
      .optional(),
    airway: z
      .object({
        method: z.enum(['BVM', 'LMA', 'ET_tube']),
        etTubeSize: z.string().optional(),
        etDepthCm: z.number().optional(),
        confirmedByEtCO2: z.boolean().optional(),
      })
      .optional(),
    outcome: z.enum(['ongoing', 'ROSC_achieved', 'transferred_to_icu', 'declared_dead']),
    outcomeAt: z.string().datetime().optional(),
    notes: z.string().optional(),
  }),
});

export const CrashCartInspectionSchema = z.object({
  body: z.object({
    locationId: z.string().uuid().optional(),
    area: z.string().min(2, 'Area is required'),
    cartIdentifier: z.string().min(1, 'Cart identifier is required'),
    tamperTagNo: z.string().min(1, 'Tamper tag number is required'),
    sealIntact: z.boolean(),
    previousTagNo: z.string().optional(),
    defibrillatorStatus: z.enum(['pass', 'fail', 'servicing_required']),
    defibrillatorBatteryPercent: z.number().int().min(0).max(100).optional(),
    oxygenCylinderPsi: z.number().min(0, 'Oxygen pressure must be non-negative'),
    suctionWorking: z.boolean(),
    airwayBoxChecked: z.boolean(),
    emergencyDrugsChecked: z.boolean(),
    earliestDrugExpiry: z.string().datetime().optional(),
    narcoticsVerified: z.boolean().optional(),
    secondNurseConfirmationToken: z.string().optional(),
    checklistNotes: z.string().optional(),
  }),
});

export type EmergencyTriageInput = z.input<typeof EmergencyTriageSchema>['body'];
export type CodeBlueEventInput = z.input<typeof CodeBlueEventSchema>['body'];
export type CrashCartInspectionInput = z.input<typeof CrashCartInspectionSchema>['body'];
