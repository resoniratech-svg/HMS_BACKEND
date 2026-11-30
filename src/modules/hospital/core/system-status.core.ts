import { prisma } from '../../../db/prisma';

export interface SystemStatusResult {
  hospitalId: string;
  branchId: string | null;
  downtime: {
    isActive: boolean;
    isBackEntry: boolean;
    id: string | null;
    downtimeNo: string | null;
    status: 'none' | 'active' | 'back_entry' | 'scheduled';
    reason: string | null;
    bannerText: string | null;
    startedAt: Date | null;
    endedAt: Date | null;
    backEntryUntil: Date | null;
    areaIds: string[];
  };
  hospitalModes: {
    disasterMode: boolean;
    emergencyStatus: string | null;
    modes: string[];
  };
}

/**
 * Shared System Status Service (Rule C4, G7, PART T5)
 *
 * Exposes real-time system status (active downtime banner, back-entry window,
 * and hospital-modes) to every hospital portal for banner display.
 */
export async function getSystemStatus(
  hospitalId: string,
  branchId?: string | null,
): Promise<SystemStatusResult> {
  const whereClause: any = {
    hospitalId,
    status: { in: ['active', 'back_entry'] },
  };

  if (branchId) {
    whereClause.OR = [{ branchId }, { branchId: null }];
  }

  // Find currently active or back_entry downtime
  const openDowntime = await prisma.downtimeEvent.findFirst({
    where: whereClause,
    orderBy: { startedAt: 'desc' },
  });

  // Fetch hospital settings for downtime banner and MOD hospital modes
  const [itSettings, profileSettings] = await Promise.all([
    prisma.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId, section: 'it' } },
    }),
    prisma.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId, section: 'profile' } },
    }),
  ]);

  const defaultBanner = (itSettings?.value as any)?.downtime?.banner_text || 'System Downtime in effect.';
  const hospitalModesVal = (profileSettings?.value as any)?.hospital_modes || {};

  const isActive = openDowntime?.status === 'active';
  const isBackEntry = openDowntime?.status === 'back_entry';

  return {
    hospitalId,
    branchId: branchId ?? null,
    downtime: {
      isActive,
      isBackEntry,
      id: openDowntime?.id ?? null,
      downtimeNo: openDowntime?.downtimeNo ?? null,
      status: openDowntime ? (openDowntime.status as any) : 'none',
      reason: openDowntime?.reason ?? null,
      bannerText: openDowntime
        ? openDowntime.description || defaultBanner
        : null,
      startedAt: openDowntime?.startedAt ?? null,
      endedAt: openDowntime?.endedAt ?? null,
      backEntryUntil: openDowntime?.backEntryUntil ?? null,
      areaIds: openDowntime?.areaIds ?? [],
    },
    hospitalModes: {
      disasterMode: !!hospitalModesVal.disaster_mode,
      emergencyStatus: hospitalModesVal.emergency_status ?? 'normal',
      modes: Array.isArray(hospitalModesVal.active_modes) ? hospitalModesVal.active_modes : [],
    },
  };
}

/**
 * Validates whether a retroactive entry with `downtime_entry: true` is permitted (Rule C4, G7).
 *
 * Conditions:
 * 1. An open downtime exists in 'active' or 'back_entry' status for the hospital/branch.
 * 2. If the downtime specifies area_ids, the location must match one of those areas (or area_ids is empty = whole hospital).
 * 3. If currently in 'back_entry', now <= back_entry_until.
 * 4. The entry's performed-at timestamp must fall inside the outage interval (startedAt <= performedAt <= (endedAt || now)).
 */
export async function isBackEntryPermitted(
  hospitalId: string,
  locationId?: string | null,
  performedAt?: Date | string | null,
): Promise<{ permitted: boolean; reason?: string; downtimeId?: string }> {
  if (!performedAt) {
    return { permitted: false, reason: 'PERFORMED_AT_REQUIRED' };
  }

  const entryTime = new Date(performedAt);
  if (isNaN(entryTime.getTime())) {
    return { permitted: false, reason: 'INVALID_PERFORMED_AT' };
  }

  const openDowntime = await prisma.downtimeEvent.findFirst({
    where: {
      hospitalId,
      status: { in: ['active', 'back_entry'] },
    },
    orderBy: { startedAt: 'desc' },
  });

  if (!openDowntime) {
    return { permitted: false, reason: 'NO_ACTIVE_OR_BACK_ENTRY_DOWNTIME' };
  }

  // Check back_entry expiration
  if (openDowntime.status === 'back_entry') {
    if (openDowntime.backEntryUntil && new Date() > openDowntime.backEntryUntil) {
      return { permitted: false, reason: 'BACK_ENTRY_WINDOW_EXPIRED' };
    }
  }

  // Check area containment if downtime was scoped to specific areas
  if (openDowntime.areaIds.length > 0 && locationId) {
    if (!openDowntime.areaIds.includes(locationId)) {
      return { permitted: false, reason: 'LOCATION_NOT_IN_DOWNTIME_AREA' };
    }
  }

  // Check performedAt timing inside outage interval
  if (openDowntime.startedAt && entryTime < openDowntime.startedAt) {
    return { permitted: false, reason: 'PERFORMED_AT_BEFORE_DOWNTIME_START' };
  }

  const outageEnd = openDowntime.endedAt || new Date();
  if (entryTime > outageEnd) {
    return { permitted: false, reason: 'PERFORMED_AT_AFTER_DOWNTIME_END' };
  }

  return { permitted: true, downtimeId: openDowntime.id };
}
