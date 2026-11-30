import { addDays, todayIst } from '../../../../utils/dates';

const IST_OFFSET_MS = 330 * 60000;

/**
 * UTC bounds of an IST calendar day: `date` is YYYY-MM-DD (IST), default today. IST midnight is 18:30 UTC of the
 * previous day.
 */
export function istDayRange(date?: string): { start: Date; end: Date } {
  const day = date ? new Date(`${date}T00:00:00Z`) : todayIst();
  if (Number.isNaN(day.getTime())) {
    throw Object.assign(new Error('date must be YYYY-MM-DD'), { status: 400, code: 'VALIDATION_ERROR' });
  }
  const start = new Date(day.getTime() - IST_OFFSET_MS);
  return { start, end: addDays(start, 1) };
}
