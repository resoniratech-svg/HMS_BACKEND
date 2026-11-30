import { prisma } from '../../../db/prisma';
import { Prisma } from '@prisma/client';
import { FACTORY_HOSPITAL_DEFAULTS } from '../../../config/hospitalDefaults';

export interface ModOnDutyResult {
  userId: string | null;
  source: 'roster' | 'acting' | 'fallback' | 'none';
  rosterId?: string;
  shiftName?: string;
  startsAt?: Date;
  endsAt?: Date;
  user?: {
    id: string;
    name: string;
    mobile: string;
    role: string | null;
    subRole: string | null;
  } | null;
  actingDetails?: {
    appointed_by?: string;
    reason?: string;
    at?: string;
  } | null;
}

// 60-second in-memory cache keyed by `${hospitalId}:${branchId || 'all'}`
interface CacheEntry {
  expiresAt: number;
  data: ModOnDutyResult;
}

const modCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 60 * 1000;

export function invalidateModOnDutyCache(hospitalId?: string): void {
  if (!hospitalId) {
    modCache.clear();
    return;
  }
  for (const key of modCache.keys()) {
    if (key.startsWith(`${hospitalId}:`)) {
      modCache.delete(key);
    }
  }
}

/**
 * Resolves who is currently the Manager on Duty (MOD):
 * 1. Active published, non-absent duty_roster row with area_type = 'mod' covering `at` (branch-aware).
 *    If multiple overlap (handover window), prefers the acknowledged/started shift.
 * 2. If none, checks for an active acting MOD in mod_shifts.
 * 3. If none, falls back to fallback_users in hospital_settings 'mod' (e.g. Medical Superintendent, Admin).
 * Cached for 60 seconds; invalidated on roster publish/change or acting appointment.
 */
export async function getModOnDuty(
  hospitalId: string,
  branchId?: string | null,
  at: Date = new Date(),
): Promise<ModOnDutyResult> {
  const cacheKey = `${hospitalId}:${branchId || 'all'}`;
  const nowMs = Date.now();
  const cached = modCache.get(cacheKey);

  if (cached && cached.expiresAt > nowMs) {
    return cached.data;
  }

  // 1. Query duty_roster for area_type 'mod'
  const rosterWhere: any = {
    hospitalId,
    areaType: 'mod',
    status: 'published',
    absent: false,
    startsAt: { lte: at },
    endsAt: { gte: at },
    userId: { not: null },
  };

  if (branchId) {
    rosterWhere.OR = [
      { areaIds: { has: branchId } },
      { wardIds: { has: branchId } },
      { areaIds: { isEmpty: true } },
    ];
  }

  const rosters = await prisma.dutyRoster.findMany({
    where: rosterWhere,
    orderBy: { startsAt: 'desc' },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          mobile: true,
          role: true,
          subRole: true,
        },
      },
    },
  });

  if (rosters.length > 0) {
    let chosenRoster = rosters[0];

    // If several overlap during handover, check if the newer/incoming one has started
    if (rosters.length > 1) {
      const rosterIds = rosters.map((r) => r.id);
      const shifts = await prisma.modShift.findMany({
        where: {
          hospitalId,
          rosterId: { in: rosterIds },
          status: { in: ['open', 'acknowledged'] },
        },
        orderBy: { startsAt: 'desc' },
      });

      const startedShift = shifts.find((s) => s.startedAt != null);
      if (startedShift && startedShift.rosterId) {
        const found = rosters.find((r) => r.id === startedShift.rosterId);
        if (found) chosenRoster = found;
      }
    }

    const result: ModOnDutyResult = {
      userId: chosenRoster.userId,
      source: 'roster',
      rosterId: chosenRoster.id,
      shiftName: chosenRoster.shiftName,
      startsAt: chosenRoster.startsAt,
      endsAt: chosenRoster.endsAt,
      user: chosenRoster.user,
    };

    modCache.set(cacheKey, { expiresAt: nowMs + CACHE_TTL_MS, data: result });
    return result;
  }

  // 2. Check for active acting MOD in mod_shifts
  const actingShift = await prisma.modShift.findFirst({
    where: {
      hospitalId,
      ...(branchId ? { branchId } : {}),
      status: { in: ['open', 'acknowledged'] },
      startsAt: { lte: at },
      endsAt: { gte: at },
      acting: { not: Prisma.DbNull },
    },
    orderBy: { startsAt: 'desc' },
    include: {
      modUser: {
        select: {
          id: true,
          name: true,
          mobile: true,
          role: true,
          subRole: true,
        },
      },
    },
  });

  if (actingShift) {
    const result: ModOnDutyResult = {
      userId: actingShift.modUserId,
      source: 'acting',
      shiftName: actingShift.shiftName,
      startsAt: actingShift.startsAt,
      endsAt: actingShift.endsAt,
      user: actingShift.modUser,
      actingDetails: actingShift.acting as any,
    };

    modCache.set(cacheKey, { expiresAt: nowMs + CACHE_TTL_MS, data: result });
    return result;
  }

  // 3. Fallback users from hospital_settings 'mod'
  const settingRow = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'mod' } },
  });
  const modSettings = (settingRow?.value as any) ?? FACTORY_HOSPITAL_DEFAULTS.mod;
  const fallbackUserIds: string[] = Array.isArray(modSettings?.fallback_users)
    ? modSettings.fallback_users
    : [];

  for (const fId of fallbackUserIds) {
    const fallbackUser = await prisma.user.findFirst({
      where: { id: fId, hospitalId, status: 'active' },
      select: { id: true, name: true, mobile: true, role: true, subRole: true },
    });
    if (fallbackUser) {
      const result: ModOnDutyResult = {
        userId: fallbackUser.id,
        source: 'fallback',
        user: fallbackUser,
      };
      modCache.set(cacheKey, { expiresAt: nowMs + CACHE_TTL_MS, data: result });
      return result;
    }
  }

  // Final fallback: any active hospital_admin user
  const adminUser = await prisma.user.findFirst({
    where: { hospitalId, status: 'active', role: 'hospital_admin' },
    select: { id: true, name: true, mobile: true, role: true, subRole: true },
  });

  const result: ModOnDutyResult = {
    userId: adminUser?.id ?? null,
    source: adminUser ? 'fallback' : 'none',
    user: adminUser ?? null,
  };

  modCache.set(cacheKey, { expiresAt: nowMs + CACHE_TTL_MS, data: result });
  return result;
}

/**
 * Returns sanitized operational details for public/shared core endpoints:
 * GET /api/v1/hospital/core/mod-on-duty
 */
export async function getModOnDutyPublicInfo(hospitalId: string, branchId?: string | null) {
  const mod = await getModOnDuty(hospitalId, branchId);
  return {
    onDuty: Boolean(mod.userId),
    source: mod.source,
    userId: mod.userId,
    name: mod.user?.name ?? 'No active MOD',
    mobile: mod.user?.mobile ?? '',
    role: mod.user?.role ?? '',
    subRole: mod.user?.subRole ?? '',
    shiftName: mod.shiftName ?? null,
    startsAt: mod.startsAt ?? null,
    endsAt: mod.endsAt ?? null,
    isActing: mod.source === 'acting',
    isFallback: mod.source === 'fallback',
  };
}
