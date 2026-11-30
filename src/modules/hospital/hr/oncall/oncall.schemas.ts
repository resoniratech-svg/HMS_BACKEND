import { z } from 'zod';

export const ListOnCallQuerySchema = z.object({
  speciality: z.string().optional(),
  dutyKind: z.enum(['on_call', 'backup_on_call']).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  dutyDate: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const CreateOnCallShiftSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const dutyDate = val.dutyDate ?? val.date ?? new Date().toISOString().split('T')[0];
    let startsAt = val.startsAt;
    let endsAt = val.endsAt;
    if (!startsAt && val.startTime) startsAt = `${dutyDate}T${val.startTime}:00.000Z`;
    if (!endsAt && val.endTime) endsAt = `${dutyDate}T${val.endTime}:00.000Z`;
    return {
      ...val,
      specialityCode: val.specialityCode ?? val.specialty ?? val.speciality ?? val.department ?? 'General Medicine',
      dutyDate,
      startsAt: startsAt ?? `${dutyDate}T18:00:00.000Z`,
      endsAt: endsAt ?? `${dutyDate}T08:00:00.000Z`,
    };
  }
  return val;
}, z.object({
  employeeId: z.string().uuid('Valid employeeId is required'),
  specialityCode: z.string().min(1, 'specialityCode is required (e.g. Cardiology, Surgery)'),
  dutyKind: z.enum(['on_call', 'backup_on_call']).default('on_call'),
  dutyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dutyDate must be YYYY-MM-DD'),
  shiftName: z.string().default('On-Call Rota'),
  startsAt: z.string().datetime({ offset: true }).or(z.string()),
  endsAt: z.string().datetime({ offset: true }).or(z.string()),
  overrideReason: z.string().optional(),
}));

export const OnCallNowQuerySchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      speciality: val.speciality ?? val.specialty ?? 'Cardiology',
    };
  }
  return val;
}, z.object({
  speciality: z.string().min(1, 'speciality query param is required (e.g. Surgery, Cardiology)'),
}));
