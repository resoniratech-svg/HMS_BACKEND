import { z } from 'zod';

// Ward pre-op checklist (Module 14): every item is answered explicitly; no defaults
export const PreOpChecklistSchema = z.object({
  body: z.object({
    identityConfirmed: z.boolean(),
    consentScanned: z.boolean(), // surgery + anaesthesia consents signed
    bloodConsentSigned: z.boolean().optional(), // required when blood is arranged
    surgicalSiteMarked: z.boolean(),
    npoStatusHours: z.number().min(0, 'NPO hours must be positive'),
    npoSince: z.string().datetime().optional(),
    allergiesReviewed: z.boolean(),
    vitalSignsStable: z.boolean(),
    investigationsAvailable: z.boolean(),
    bloodArranged: z.boolean().optional(),
    prosthesisRemoved: z.boolean(), // jewellery / dentures / prosthesis
    jewelleryRemoved: z.boolean(),
    voidedOrCatheterized: z.boolean(),
    premedicationGiven: z.boolean().optional(), // given / held per order (information)
    skinPrepDone: z.boolean(),
    belongingsWithAttendant: z.boolean(),
    notes: z.string().optional(),
  }),
});

const SignInSection = z.object({
  confirmedIdentityAndSite: z.boolean(),
  siteMarked: z.boolean(),
  anesthesiaCheckComplete: z.boolean(),
  pulseOximeterFunctioning: z.boolean(),
  allergyKnown: z.boolean(),
  difficultAirwayRisk: z.boolean(),
  bloodLossRiskOver500ml: z.boolean(),
  lineAccessAdequate: z.boolean().optional(),
});

const TimeOutSection = z.object({
  teamIntroduced: z.boolean(),
  confirmPatientNameProcedureSite: z.boolean(),
  antibioticProphylaxisGivenWithin60min: z.boolean(),
  anticipatedCriticalSurgeon: z.string().optional(),
  anticipatedCriticalAnesthesia: z.string().optional(),
  anticipatedCriticalNursing: z.string().optional(),
  sterilityConfirmed: z.boolean(),
  imagingDisplayed: z.boolean().optional(),
});

const SignOutSection = z.object({
  procedureRecorded: z.string().min(1),
  // counts are verified on the server from the final ot_counts record; a client value is ignored
  countsCorrect: z.boolean().optional(),
  specimenLabeled: z.boolean(),
  specimenSentToLab: z.boolean().optional(),
  equipmentIssues: z.string().optional(),
  postOpKeyConcerns: z.string().optional(),
});

export const WhoSafetyChecklistSchema = z.object({
  body: z
    .object({
      phase: z.enum(['sign_in', 'time_out', 'sign_out']),
      signIn: SignInSection.optional(),
      timeOut: TimeOutSection.optional(),
      signOut: SignOutSection.optional(),
      notes: z.string().optional(),
    })
    .refine(
      (b) => (b.phase === 'sign_in' ? !!b.signIn : b.phase === 'time_out' ? !!b.timeOut : !!b.signOut),
      { message: 'The section for this phase is required' },
    ),
});

export const SignInSchema = z.object({ body: z.object({ signIn: SignInSection, notes: z.string().optional() }) });
export const TimeOutSchema = z.object({ body: z.object({ timeOut: TimeOutSection, notes: z.string().optional() }) });
export const SignOutSchema = z.object({ body: z.object({ signOut: SignOutSection, notes: z.string().optional() }) });

const CountItem = z.object({
  initial: z.number().int().min(0),
  added: z.number().int().min(0).default(0),
  current: z.number().int().min(0),
  // ignored: the server computes the discrepancy from initial + added vs current
  discrepancy: z.boolean().optional(),
});

export const OtCountsSchema = z.object({
  body: z.object({
    countPhase: z.enum(['initial_preop', 'intraop_addition', 'pre_closure', 'final_closing']),
    spongesMops: CountItem,
    sharpsNeedles: CountItem,
    instruments: CountItem,
    discrepancyAction: z.string().optional(),
    witnessNurseConfirmationToken: z.string().optional(),
  }),
});

const TimesShape = {
  inRoomAt: z.string().datetime().optional(),
  anesthesiaStartAt: z.string().datetime().optional(),
  incisionAt: z.string().datetime().optional(),
  closureAt: z.string().datetime().optional(),
  outRoomAt: z.string().datetime().optional(),
};

const ImplantItem = z
  .object({
    itemCode: z.string().optional(),
    itemName: z.string().min(1, 'Implant name is required'),
    size: z.string().optional(),
    lotNo: z.string().optional(),
    batchNo: z.string().optional(),
    serialNo: z.string().optional(),
    manufacturer: z.string().optional(),
    expiryDate: z.string().optional(),
    site: z.string().optional(),
  })
  .refine((i) => !!(i.lotNo || i.batchNo || i.serialNo), { message: 'Implant lot / batch or serial number is required' });

export const OtTimesSchema = z.object({ body: z.object(TimesShape) });

export const OtImplantsSchema = z.object({
  body: z.object({ implants: z.array(ImplantItem).min(1, 'At least one implant is required') }),
});

// Legacy combined endpoint: times and implants (consumables are priced on the server: /ot/consumables)
export const LogImplantsAndTimesSchema = z.object({
  body: z.object({ ...TimesShape, implants: z.array(ImplantItem).optional() }),
});

export const OtConsumablesSchema = z.object({
  body: z.object({
    storeLocationId: z.string().uuid('OT store location is required'),
    lines: z
      .array(
        z.object({
          itemId: z.string().uuid(),
          qty: z.number().positive(),
          batchNo: z.string().optional(),
        }),
      )
      .min(1),
  }),
});

// Recovery (PACU) record: vitals every 15 minutes with Aldrete recovery score
export const PacuRecoveryAssessmentSchema = z.object({
  body: z.object({
    activityScore: z.number().int().min(0).max(2),
    respirationScore: z.number().int().min(0).max(2),
    circulationScore: z.number().int().min(0).max(2),
    consciousnessScore: z.number().int().min(0).max(2),
    o2SaturationScore: z.number().int().min(0).max(2),
    pulse: z.number().min(0).max(300).optional(),
    bpSys: z.number().min(0).max(300).optional(),
    bpDia: z.number().min(0).max(250).optional(),
    spo2: z.number().min(0).max(100).optional(),
    rr: z.number().min(0).max(80).optional(),
    temp: z.number().min(30).max(45).optional(),
    consciousness: z.enum(['A', 'V', 'P', 'U']).optional(),
    nauseaVomiting: z.boolean().optional().default(false),
    surgicalSiteDressing: z.enum(['dry_and_intact', 'minor_soakage', 'active_bleeding']),
    drainOutputMl: z.number().min(0).optional(),
    painScore: z.number().int().min(0).max(10),
    authorizeWardDischarge: z.boolean().optional().default(false),
    transferToWardId: z.string().uuid().optional(),
  }),
});

export const RecoveryHandoverSchema = z.object({
  body: z.object({
    toWardId: z.string().uuid().optional(),
    receivingNurseUserId: z.string().uuid().optional(),
    destination: z.enum(['ward', 'icu', 'home']).default('ward'),
    summary: z.string().min(3, 'Handover summary is required'),
    drainsAndLines: z.string().optional(),
    pendingOrders: z.string().optional(),
    whatToWatch: z.string().optional(),
  }),
});

export type PreOpChecklistInput = z.input<typeof PreOpChecklistSchema>['body'];
export type WhoSafetyChecklistInput = z.input<typeof WhoSafetyChecklistSchema>['body'];
export type OtCountsInput = z.input<typeof OtCountsSchema>['body'];
export type LogImplantsAndTimesInput = z.input<typeof LogImplantsAndTimesSchema>['body'];
export type OtConsumablesInput = z.input<typeof OtConsumablesSchema>['body'];
export type PacuRecoveryAssessmentInput = z.input<typeof PacuRecoveryAssessmentSchema>['body'];
export type RecoveryHandoverInput = z.input<typeof RecoveryHandoverSchema>['body'];
