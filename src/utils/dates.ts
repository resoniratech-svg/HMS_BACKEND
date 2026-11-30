// Date-only columns (@db.Date) are read and written by Prisma as UTC midnight.
// Business dates follow the IST calendar (spec 1.4: stored in UTC, shown in IST).

export const IST = 'Asia/Kolkata';
const DAY_MS = 86400000;

// The IST calendar date of `d`, as UTC midnight — safe to store in a date column
export function toDateOnly(d: Date = new Date()): Date {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  return new Date(`${ymd}T00:00:00Z`);
}

export function todayIst(now: Date = new Date()): Date {
  return toDateOnly(now);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

// Whole days from a to b (both date-only)
export function daysBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / DAY_MS);
}

export function formatDateIn(date: Date | null | undefined): string {
  return date ? date.toLocaleDateString('en-IN', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' }) : '';
}
