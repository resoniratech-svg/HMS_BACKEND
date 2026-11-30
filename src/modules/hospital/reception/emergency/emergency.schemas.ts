import { z } from 'zod';

export const createPreAlertSchema = z.object({
  ambulanceNo: z.string().trim().max(30).optional(),
  incomingFrom: z.string().trim().max(100).optional(),
  etaMinutes: z.number().int().min(1).max(360).default(15),
  caseType: z.enum(['trauma', 'stroke', 'cardiac', 'burns', 'respiratory', 'maternal', 'other']).default('trauma'),
  vitals: z
    .object({
      bp: z.string().trim().optional(),
      pulse: z.string().trim().optional(),
      spo2: z.string().trim().optional(),
      temperature: z.string().trim().optional(),
      gcs: z.string().trim().optional(),
    })
    .optional(),
  paramedicName: z.string().trim().max(100).optional(),
  paramedicMobile: z.string().trim().max(15).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const emergencyRegisterSchema = z.object({
  isUnknown: z.boolean().default(false),
  // If unknown patient
  estimatedAge: z.number().int().min(0).max(120).optional(),
  gender: z.enum(['male', 'female', 'other', 'unknown']).default('unknown'),
  // If known patient
  patientId: z.string().uuid().optional(),
  title: z.enum(['Mr', 'Mrs', 'Ms', 'Master', 'Baby', 'Dr']).optional(),
  fullName: z.string().trim().min(1).max(150).optional(),
  mobile: z.string().trim().max(15).optional(),
  dob: z.string().optional(),
  // Encounter triage details
  triageLevel: z.enum(['red', 'yellow', 'green', 'black']).default('yellow'),
  departmentId: z.string().uuid().optional(),
  doctorUserId: z.string().uuid().optional(),
  bedId: z.string().uuid().optional(),
  chiefComplaint: z.string().trim().max(500).optional(),
  preAlertId: z.string().uuid().optional(),
  // MLC (Medico-Legal Case)
  mlc: z.boolean().default(false),
  mlcDetails: z
    .object({
      policeStation: z.string().trim().max(100),
      constableName: z.string().trim().max(100).optional(),
      constableBeltNo: z.string().trim().max(50).optional(),
      firGdNo: z.string().trim().max(50).optional(),
      incidentType: z.enum(['rta', 'assault', 'poisoning', 'burn', 'firearm', 'fall', 'industrial', 'other']).default('rta'),
      incidentLocation: z.string().trim().max(200).optional(),
      incidentTime: z.string().optional(),
      broughtBy: z
        .object({
          name: z.string().trim().max(100),
          mobile: z.string().trim().max(15).optional(),
          category: z.enum(['police', '108_ambulance', 'relative', 'bystander', 'other']).default('bystander'),
        })
        .optional(),
    })
    .optional(),
});

export const fastTrackOrderSchema = z.object({
  encounterId: z.string().uuid(),
  orders: z
    .array(
      z.object({
        priceItemId: z.string().uuid(),
        quantity: z.number().int().min(1).default(1),
        priority: z.enum(['stat', 'urgent', 'routine']).default('stat'),
        clinicalInstructions: z.string().trim().max(300).optional(),
      }),
    )
    .min(1),
});
