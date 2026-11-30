import { prisma } from '../db/prisma';

export { IST, todayIst, addDays, daysBetween, formatDateIn } from '../utils/dates';
import { todayIst } from '../utils/dates';

export { getBillingSettings, supportContact as getSupportContact } from '../utils/platformSettings';

// Was this job action already recorded for the entity today (IST)? Keeps once-a-day emails idempotent.
export async function alreadyDoneToday(action: string, entityId: string, marker?: string): Promise<boolean> {
  const rows = await prisma.auditLog.findMany({
    where: { action, entityId, createdAt: { gte: new Date(todayIst().getTime() - 5.5 * 3600000) } },
    select: { newValues: true },
  });
  if (!marker) return rows.length > 0;
  return rows.some((r) => (r.newValues as Record<string, unknown> | null)?.marker === marker);
}
