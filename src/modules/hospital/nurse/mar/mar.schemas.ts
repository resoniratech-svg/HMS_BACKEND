import { z } from 'zod';

export const GenerateScheduleSchema = z.object({
  body: z.object({
    windowHours: z.number().int().min(1).max(72).optional(),
  }),
});

// Patient identification before a dose / blood (PART T2): wristband scan, or on-screen name + ID confirmed
const identityFields = {
  identityMethod: z.enum(['scan', 'manual'], {
    error: "identityMethod is required: 'scan' (wristband) or 'manual' (name + ID confirmed)",
  }),
  scannedValue: z.string().max(60).optional(),
  identityConfirmed: z.boolean().optional(),
};

const notFuture = (v: string) => new Date(v).getTime() <= Date.now() + 60000;

export const AdministerDoseSchema = z.object({
  body: z.object({
    ...identityFields,
    doseGiven: z.string().min(1, 'Dose given is required'),
    doseUnit: z.string().min(1, 'Dose unit is required'),
    route: z.string().min(1, 'Route is required'),
    site: z.string().optional(),
    batchNo: z.string().max(40).optional(),
    confirmationToken: z.string().optional(), // required if high-alert
    witnessToken: z.string().optional(), // required if controlled drug
    wasteQty: z.number().min(0).optional(),
    wasteReason: z.string().optional(),
    downtimeEntry: z.boolean().optional(),
    // Time the dose was actually given, when entered afterwards (defaults to now)
    performedAt: z.string().datetime().refine(notFuture, 'performedAt cannot be in the future').optional(),
    reason: z.string().max(200).optional(), // required when the dose is given late
  }),
});

export const NotGivenDoseSchema = z.object({
  body: z.object({
    status: z.enum(['not_given', 'held', 'refused']),
    reason: z.string().min(5, 'A clinical reason of at least 5 characters is required').max(200),
    downtimeEntry: z.boolean().optional(),
    performedAt: z.string().datetime().refine(notFuture, 'performedAt cannot be in the future').optional(),
  }),
});

export const HoldDoseSchema = z.object({
  body: z.object({
    reason: z.string().min(5, 'A clinical reason of at least 5 characters is required').max(200),
  }),
});

export const AcknowledgeChangeSchema = z.object({
  body: z.object({
    note: z.string().max(200).optional(),
  }),
});

export const AwaitingPharmacySchema = z.object({
  body: z.object({
    fromLocationId: z.string().uuid('Ward store location is required'),
    toLocationId: z.string().uuid('Pharmacy store location is required'),
    itemId: z.string().uuid().optional(), // when the order has no drug code matching an item
    quantity: z.number().positive().default(1),
    remarks: z.string().max(200).optional(),
  }),
});

export const MedicationRoundQuerySchema = z.object({
  query: z.object({
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
  }),
});

export const AdministerPrnSchema = z.object({
  body: z.object({
    ...identityFields,
    medicationOrderId: z.string().uuid(),
    reason: z.string().min(3, 'PRN clinical indication is required (e.g. Pain 8/10, Fever 39C)'),
    doseGiven: z.string().min(1, 'Dose given is required'),
    doseUnit: z.string().min(1, 'Dose unit is required'),
    route: z.string().min(1, 'Route is required'),
    site: z.string().optional(),
    batchNo: z.string().max(40).optional(),
    confirmationToken: z.string().optional(),
    witnessToken: z.string().optional(),
    wasteQty: z.number().min(0).optional(),
    downtimeEntry: z.boolean().optional(),
  }),
});

export const RecordPrnEffectSchema = z.object({
  body: z.object({
    effect: z.string().min(3, 'PRN clinical effect description is required'),
    effectAt: z.string().datetime().optional(),
  }),
});

export const AdministerStatSchema = z.object({
  body: z.object({
    ...identityFields,
    medicationOrderId: z.string().uuid(),
    doseGiven: z.string().min(1, 'Dose given is required'),
    doseUnit: z.string().min(1, 'Dose unit is required'),
    route: z.string().min(1, 'Route is required'),
    site: z.string().optional(),
    batchNo: z.string().max(40).optional(),
    confirmationToken: z.string().optional(),
    witnessToken: z.string().optional(),
    downtimeEntry: z.boolean().optional(),
    reason: z.string().max(200).optional(),
  }),
});

export const CorrectAdministrationSchema = z.object({
  body: z.object({
    correctionReason: z.string().min(5, 'Correction reason of at least 5 characters is required'),
    status: z.enum(['given', 'not_given', 'held', 'refused']),
    doseGiven: z.string().optional(),
    reason: z.string().optional(),
  }),
});

export const ControlledDrugCountSchema = z.object({
  body: z.object({
    wardId: z.string().uuid(),
    itemId: z.string().uuid(),
    shiftDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'shiftDate must be YYYY-MM-DD'),
    shiftName: z.string().min(1),
    countedBalance: z.number().min(0),
    secondNurseToken: z.string().min(1, 'Second nurse verification token is required to seal cupboard count'),
    discrepancyAction: z.string().optional(),
  }),
});

// POST /controlled-drugs/:id/close: the register is identified by :id
export const ControlledDrugCloseSchema = z.object({
  body: z.object({
    countedBalance: z.number().min(0),
    secondNurseToken: z.string().min(1, 'Second nurse verification token is required to seal cupboard count'),
    discrepancyAction: z.string().max(500).optional(),
  }),
});

// 'give' entries come only from recorded doses; manual entries are stock movements in and out of the cupboard
export const ControlledDrugEntrySchema = z.object({
  body: z
    .object({
      type: z.enum(['receive', 'waste', 'return']),
      qty: z.number().positive('Quantity must be greater than zero').max(10000),
      witnessToken: z.string().optional(),
      remarks: z.string().max(300).optional(),
      administrationId: z.string().uuid().optional(), // waste of a part-used ampoule
    })
    .refine((v) => v.type !== 'waste' || !!v.witnessToken, {
      message: 'Wasting a controlled drug needs a witness confirmation token',
      path: ['witnessToken'],
    }),
});

const vitalsSet = z.object({
  temp: z.number().min(30).max(45),
  pulse: z.number().min(20).max(250),
  bpSys: z.number().min(40).max(300),
  bpDia: z.number().min(20).max(200),
  rr: z.number().min(4).max(60),
  spo2: z.number().min(50).max(100).optional(),
});

export const PreTransfusionCheckSchema = z.object({
  body: z.object({
    ...identityFields,
    serviceOrderId: z.string().uuid('The blood order (service order) is required'),
    unitBarcode: z.string().min(1, 'Blood unit barcode is required'),
    donorBloodGroup: z.string().min(1, 'Donor blood group is required (e.g. O+, A-)'),
    // Checked against the patient's blood group on record; required only when the record has none
    recipientBloodGroup: z.string().optional(),
    componentType: z.enum(['PRBC', 'FFP', 'PLATELETS', 'CRYOPRECIPITATE', 'WHOLE_BLOOD']),
    expiryDate: z.string().datetime(),
    compatibilityConfirmed: z.boolean(),
    secondNurseToken: z.string().min(1, 'Dual nurse verification token is required for blood transfusion'),
    baselineVitals: vitalsSet,
  }),
});

export const TransfusionReactionCheckSchema = z.object({
  body: z.object({
    checkMinute: z.number().int().min(0).max(600).default(15),
    vitals: vitalsSet,
    hasReaction: z.boolean(),
    symptoms: z.array(z.string()).optional(), // e.g. ['chills', 'fever', 'urticaria', 'hypotension']
    immediateAction: z.string().optional(),
  }),
});

export const CompleteTransfusionSchema = z.object({
  body: z.object({
    totalVolumeMl: z.number().positive().max(2000),
    postVitals: vitalsSet,
    adverseReactionSummary: z.string().optional(),
  }),
});

// PATCH /transfusions/:id (spec): a vitals check, a reaction, or the end of the transfusion
export const UpdateTransfusionSchema = z.object({
  body: z
    .object({
      vitals: vitalsSet.optional(),
      checkMinute: z.number().int().min(0).max(600).optional(),
      reaction: z
        .object({
          symptoms: z.array(z.string()).min(1, 'Describe the reaction'),
          immediateAction: z.string().optional(),
        })
        .optional(),
      end: z
        .object({
          totalVolumeMl: z.number().positive().max(2000),
          postVitals: vitalsSet,
          adverseReactionSummary: z.string().optional(),
        })
        .optional(),
    })
    .refine((v) => !!(v.vitals || v.reaction || v.end), { message: 'Send vitals, reaction or end' })
    .refine((v) => !(v.reaction && v.end), { message: 'A transfusion stopped for a reaction cannot also be completed' }),
});

export const RecordVerbalOrderSchema = z.object({
  body: z.object({
    doctorUserId: z.string().uuid('Ordering doctor user ID is required'),
    medicationName: z.string().min(1, 'Medication name is required'),
    formPrefix: z.string().optional(),
    dose: z.string().min(1, 'Dose is required'),
    doseUnit: z.string().min(1, 'Dose unit is required'),
    route: z.string().min(1, 'Route is required'),
    frequencyCode: z.string().optional(),
    orderKind: z.enum(['scheduled', 'prn', 'stat']).optional(),
    durationDays: z.number().int().min(1).optional(),
    instruction: z.string().optional(),
    readBackConfirmed: z.boolean().refine((val) => val === true, {
      message: 'Verbal order read-back confirmation is legally required',
    }),
    emergencyReason: z.string().min(3, 'Emergency or verbal reason is required'),
    controlledDrug: z.boolean().optional(),
  }),
});

export type AdministerDoseInput = z.infer<typeof AdministerDoseSchema>['body'];
export type NotGivenDoseInput = z.infer<typeof NotGivenDoseSchema>['body'];
export type HoldDoseInput = z.infer<typeof HoldDoseSchema>['body'];
export type AwaitingPharmacyInput = z.infer<typeof AwaitingPharmacySchema>['body'];
export type AdministerPrnInput = z.infer<typeof AdministerPrnSchema>['body'];
export type RecordPrnEffectInput = z.infer<typeof RecordPrnEffectSchema>['body'];
export type AdministerStatInput = z.infer<typeof AdministerStatSchema>['body'];
export type CorrectAdministrationInput = z.infer<typeof CorrectAdministrationSchema>['body'];
export type ControlledDrugCountInput = z.infer<typeof ControlledDrugCountSchema>['body'];
export type ControlledDrugCloseInput = z.infer<typeof ControlledDrugCloseSchema>['body'];
export type ControlledDrugEntryInput = z.infer<typeof ControlledDrugEntrySchema>['body'];
export type PreTransfusionCheckInput = z.infer<typeof PreTransfusionCheckSchema>['body'];
export type TransfusionReactionCheckInput = z.infer<typeof TransfusionReactionCheckSchema>['body'];
export type CompleteTransfusionInput = z.infer<typeof CompleteTransfusionSchema>['body'];
export type UpdateTransfusionInput = z.infer<typeof UpdateTransfusionSchema>['body'];
export type RecordVerbalOrderInput = z.infer<typeof RecordVerbalOrderSchema>['body'];
