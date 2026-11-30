import { z } from 'zod';

export const DischargeEducationSchema = z.object({
  body: z.object({
    medicationsExplained: z.boolean(),
    woundCareExplained: z.boolean(),
    dietaryAdviceGiven: z.boolean(),
    activityRestrictionsExplained: z.boolean(),
    emergencyContactGiven: z.boolean(),
    followUpDateConfirmed: z.string().datetime().optional(),
    summaryHandedToPatient: z.boolean(),
    notes: z.string().optional(),
  }),
});

// Nursing-ready step (PART T5): education note, every line / drain / tube removed or retained with a reason,
// and a returns document (or none to return). Nothing is assumed: all answers are explicit.
export const NursingReadyDischargeSchema = z.object({
  body: z
    .object({
      devices: z
        .array(
          z.object({
            deviceId: z.string().uuid(),
            action: z.enum(['removed', 'retained']),
            reason: z.string().min(3).optional(),
          }),
        )
        .default([]),
      returnsDocumentId: z.string().uuid().optional(),
      noReturns: z.boolean().optional(),
      dischargeVitalsStable: z.boolean().optional(),
      belongingsReturned: z.boolean().optional(),
      notes: z.string().optional(),
    })
    .refine((b) => b.devices.every((d) => d.action === 'removed' || !!d.reason), {
      message: 'A retained line or drain needs the reason it stays',
    }),
});

export const LastOfficesSchema = z.object({
  body: z.object({
    deathConfirmedAt: z.string().datetime(),
    certifyingDoctorId: z.string().uuid(),
    linesRemoved: z.boolean(),
    bodyCleansedAndOrificesPacked: z.boolean(),
    identificationTagsApplied: z.boolean(),
    shroudApplied: z.boolean(),
    notes: z.string().optional(),
  }),
});

export const BelongingsHandoverSchema = z.object({
  body: z.object({
    recipientName: z.string().min(2, 'Recipient name is required'),
    relationship: z.string().min(2, 'Relationship is required'),
    idProofType: z.string().min(2, 'ID proof type is required'),
    idProofNumber: z.string().min(2, 'ID proof number is required'),
    items: z.array(
      z.object({
        category: z.string(),
        description: z.string(),
        count: z.number().int().positive(),
      }),
    ),
    witnessNurseConfirmationToken: z.string().optional(),
    notes: z.string().optional(),
  }),
});

export const BodyHandoverSchema = z.object({
  body: z.object({
    destination: z.enum(['mortuary', 'released_to_family', 'police_investigation']),
    releasedTo: z.string().min(2, 'Recipient or transporter name is required'),
    relationshipOrRole: z.string().min(2, 'Relationship or official role is required'),
    vehicleNo: z.string().optional(),
    deathCertificateHanded: z.boolean(),
    mortuaryColdRoomSlot: z.string().optional(),
    notes: z.string().optional(),
  }),
});

export type DischargeEducationInput = z.input<typeof DischargeEducationSchema>['body'];
export type NursingReadyDischargeInput = z.input<typeof NursingReadyDischargeSchema>['body'];
export type LastOfficesInput = z.input<typeof LastOfficesSchema>['body'];
export type BelongingsHandoverInput = z.input<typeof BelongingsHandoverSchema>['body'];
export type BodyHandoverInput = z.input<typeof BodyHandoverSchema>['body'];
