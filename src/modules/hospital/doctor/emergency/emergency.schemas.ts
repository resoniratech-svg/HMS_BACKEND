import { z } from 'zod';

export const EmergencyDispositionSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (!copy.action && copy.disposition) {
      const d = String(copy.disposition).toLowerCase();
      if (d.startsWith('admit')) {
        copy.action = 'admit';
        if (d.includes('icu') && !copy.admissionSpeciality) {
          copy.admissionSpeciality = 'ICU';
        }
      } else if (d === 'ot' || d === 'surgery') {
        copy.action = 'ot';
      } else if (d.includes('refer')) {
        copy.action = 'refer_out';
      } else if (d.includes('discharge')) {
        copy.action = 'discharge_home';
      }
    }
    if (!copy.clinicalNotes && copy.notes) {
      copy.clinicalNotes = copy.notes;
    }
    if (!copy.admissionWardId && copy.targetWardId) {
      copy.admissionWardId = copy.targetWardId;
    }
    return copy;
  }
  return val;
}, z.object({
  action: z.enum(['discharge_home', 'admit', 'ot', 'refer_out']),
  dischargeSummary: z.string().optional().nullable(),
  admissionWardId: z.string().uuid().optional().nullable(),
  admissionSpeciality: z.string().max(40).optional().nullable(),
  referralFacility: z.string().max(150).optional().nullable(),
  referralReason: z.string().max(300).optional().nullable(),
  otSurgeryName: z.string().max(200).optional().nullable(),
  otPriority: z.enum(['elective', 'urgent', 'emergency']).optional().default('emergency'),
  clinicalNotes: z.string().optional().nullable(),
}));

export type EmergencyDispositionInput = z.input<typeof EmergencyDispositionSchema>;
