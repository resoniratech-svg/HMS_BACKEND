import { prisma } from '../../../db/prisma';

export interface ActiveDiversionInfo {
  id: string;
  reason: string;
  scope: string; // 'all' | 'trauma' | 'stroke' | 'icu' | 'ct' | etc.
  startedAt: string;
  details: Record<string, any>;
}

export interface ActiveEmergencyModeInfo {
  id: string;
  mode: string; // 'mass_casualty'
  startedAt: string;
  actionsTaken: string[];
  surgeBedIds: string[];
  holdElectives: boolean;
  details: Record<string, any>;
}

export interface HospitalModesState {
  activeDiversion: ActiveDiversionInfo | null;
  activeEmergencyMode: ActiveEmergencyModeInfo | null;
  bulkRegistrationEnabled: boolean;
  electiveAdmissionsHold: boolean;
}

/**
 * Returns the active operational modes (Ambulance Diversion, Mass Casualty Mode)
 * for the given hospital and branch.
 * Consumed by Reception, Emergency desk, and Admission workflows.
 */
export async function getActiveHospitalModes(
  hospitalId: string,
  branchId?: string | null,
): Promise<HospitalModesState> {
  const branchFilter = branchId
    ? {
        OR: [{ branchId }, { branchId: null }],
      }
    : {};

  const [activeDiversionRow, activeEmergencyModeRow] = await Promise.all([
    prisma.modLogEntry.findFirst({
      where: {
        hospitalId,
        entryType: 'diversion',
        status: 'active',
        ...branchFilter,
      },
      orderBy: { startedAt: 'desc' },
    }),
    prisma.modLogEntry.findFirst({
      where: {
        hospitalId,
        entryType: 'emergency_mode',
        status: 'active',
        ...branchFilter,
      },
      orderBy: { startedAt: 'desc' },
    }),
  ]);

  let activeDiversion: ActiveDiversionInfo | null = null;
  if (activeDiversionRow) {
    const details = (activeDiversionRow.details as any) || {};
    activeDiversion = {
      id: String(activeDiversionRow.id),
      reason: details.reason || activeDiversionRow.title,
      scope: details.scope || 'all',
      startedAt: activeDiversionRow.startedAt.toISOString(),
      details,
    };
  }

  let activeEmergencyMode: ActiveEmergencyModeInfo | null = null;
  let bulkRegistrationEnabled = false;
  let electiveAdmissionsHold = false;

  if (activeEmergencyModeRow) {
    const details = (activeEmergencyModeRow.details as any) || {};
    bulkRegistrationEnabled = true;
    electiveAdmissionsHold = details.holdElectives ?? true;

    activeEmergencyMode = {
      id: String(activeEmergencyModeRow.id),
      mode: details.mode || 'mass_casualty',
      startedAt: activeEmergencyModeRow.startedAt.toISOString(),
      actionsTaken: Array.isArray(details.actions_taken) ? details.actions_taken : [],
      surgeBedIds: Array.isArray(details.surge_bed_ids) ? details.surge_bed_ids : [],
      holdElectives: electiveAdmissionsHold,
      details,
    };
  }

  return {
    activeDiversion,
    activeEmergencyMode,
    bulkRegistrationEnabled,
    electiveAdmissionsHold,
  };
}

/**
 * Checks if ambulance arrivals are currently diverted for a specific category/scope.
 */
export async function isAmbulanceDiverted(
  hospitalId: string,
  branchId?: string | null,
  scope?: string,
): Promise<{ diverted: boolean; reason?: string; scope?: string }> {
  const modes = await getActiveHospitalModes(hospitalId, branchId);
  if (!modes.activeDiversion) {
    return { diverted: false };
  }

  const activeScope = modes.activeDiversion.scope;
  if (activeScope === 'all' || !scope || activeScope === scope) {
    return {
      diverted: true,
      reason: modes.activeDiversion.reason,
      scope: activeScope,
    };
  }

  return { diverted: false };
}
