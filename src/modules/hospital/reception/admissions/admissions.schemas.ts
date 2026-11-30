import { z } from 'zod';

export const attendantSchema = z.object({
  name: z.string().min(2, 'Attendant name is required'),
  relation: z.string().min(2, 'Relation to patient is required'),
  mobile: z.string().regex(/^[6-9]\d{9}$/, 'Invalid 10-digit mobile number'),
  passCount: z.number().int().min(1).default(1),
});

export const admitPatientSchema = z.object({
  patientId: z.string().uuid(),
  encounterType: z.enum(['ipd', 'daycare']).default('ipd'),
  doctorId: z.string().uuid('Admitting doctor ID is required'),
  departmentId: z.string().uuid().optional(),
  bedId: z.string().uuid('Bed selection is required'),
  admissionReason: z.string().min(3, 'Admission reason is required'),
  admissionType: z.enum(['planned', 'emergency', 'transfer_in', 'daycare']).default('planned'),
  payer: z.object({
    type: z.enum(['cash', 'corporate', 'insurance', 'aarogyasri', 'scheme']).default('cash'),
    details: z.record(z.string(), z.any()).optional(),
  }).default({ type: 'cash' }),
  attendants: z.array(attendantSchema).default([]),
  initialDeposit: z.object({
    amount: z.number().min(1),
    paymentSplits: z.array(z.object({
      mode: z.enum(['cash', 'card', 'upi', 'cheque', 'bank_transfer']),
      amount: z.number().min(0.01),
      reference: z.string().optional(),
    })).min(1),
    counterId: z.string().uuid().optional(),
    ledgerId: z.string().uuid().optional(),
    remarks: z.string().optional(),
  }).optional(),
  remarks: z.string().optional(),
});

export const reserveBedSchema = z.object({
  encounterId: z.string().uuid(),
  bedId: z.string().uuid(),
});

export const cancelReservationSchema = z.object({
  encounterId: z.string().uuid(),
});

export const receiveBedSchema = z.object({
  bedId: z.string().uuid(),
});

export const transferBedSchema = z.object({
  encounterId: z.string().uuid(),
  targetBedId: z.string().uuid(),
  reason: z.string().min(3, 'Transfer reason is required (min 3 characters)'),
});

export const bedActionSchema = z.object({
  action: z.enum(['block', 'unblock', 'mark_cleaned']),
  reason: z.string().optional(),
});

export const releaseBedSchema = z.object({
  encounterId: z.string().uuid(),
  clearanceNotes: z.string().optional(),
  gatePassIssued: z.boolean().default(true),
  attendantPassesReturned: z.boolean().default(true),
});

export const bedBoardQuerySchema = z.object({
  wardId: z.string().uuid().optional(),
  bedType: z.string().optional(),
  status: z.enum(['all', 'available', 'reserved', 'occupied', 'cleaning', 'blocked']).default('all'),
  gender: z.enum(['all', 'male', 'female', 'mixed']).optional(),
  branchId: z.string().uuid().optional(),
});

export type AdmitPatientInput = z.infer<typeof admitPatientSchema>;
export type ReserveBedInput = z.infer<typeof reserveBedSchema>;
export type TransferBedInput = z.infer<typeof transferBedSchema>;
export type BedActionInput = z.infer<typeof bedActionSchema>;
export type ReleaseBedInput = z.infer<typeof releaseBedSchema>;
export type BedBoardQueryInput = z.infer<typeof bedBoardQuerySchema>;
