import { z } from 'zod';

export const PortableRequestSchema = z.object({
  encounter_id: z.string().uuid(),
  patient_id: z.string().uuid(),
  procedure_code: z.string().min(1, 'Procedure code is required'),
  priority: z.enum(['routine', 'urgent', 'stat']).default('routine'),
  bed_location: z.string().min(1, 'Bed or ward location is required'),
  clinical_indication: z.string().min(1, 'Clinical indication for portable imaging is required'),
  oxygen_dependent: z.boolean().optional(),
  isolation_precautions: z.string().optional(),
  notes: z.string().optional(),
});
export type PortableRequestInput = z.infer<typeof PortableRequestSchema>;

export const PortableAssignSchema = z.object({
  technician_id: z.string().uuid('Technician UUID is required'),
  machine_code: z.string().min(1, 'Portable machine code is required'),
  battery_status_pct: z.number().min(0).max(100).optional(),
});
export type PortableAssignInput = z.infer<typeof PortableAssignSchema>;
