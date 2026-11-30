import { prisma } from '../../../../db/prisma';
import { writeModLog, endActiveModLog } from '../../core/mod-log.service';
import { getActiveHospitalModes } from '../../core/hospital-modes.service';
import { invalidateDashboardCache } from '../dashboard/dashboard.service';
import { DeclareDiversionInput, LiftDiversionInput } from './diversion.schemas';

/**
 * Returns Current Ambulance Diversion Status
 */
export async function getDiversionStatus(hospitalId: string, branchId?: string | null) {
  const modes = await getActiveHospitalModes(hospitalId, branchId);
  const active = modes.activeDiversion;

  if (!active) {
    return {
      active: false,
      diversion: null,
    };
  }

  const now = new Date();
  const validUntilStr = active.details?.valid_until;
  const validUntil = validUntilStr ? new Date(validUntilStr) : null;
  const remainingMinutes = validUntil
    ? Math.max(0, Math.floor((validUntil.getTime() - now.getTime()) / 60000))
    : null;

  return {
    active: true,
    diversion: {
      id: active.id,
      scope: active.scope,
      reason: active.reason,
      started_at: active.startedAt,
      valid_until: validUntilStr || null,
      remaining_minutes: remainingMinutes,
      diversion_to: active.details?.diversion_to || [],
      ems_notified: Boolean(active.details?.ems_notified),
      declared_by: active.details?.declared_by || null,
    },
  };
}

/**
 * Declare Ambulance Diversion (Max 4 Hours)
 */
export async function declareDiversion(
  hospitalId: string,
  input: DeclareDiversionInput,
  userId: string,
  shiftId?: string | null,
  branchId?: string | null,
) {
  // Enforce 4 hours ceiling
  if (input.estimatedDurationHours > 4) {
    throw Object.assign(
      new Error('Ambulance diversion duration cannot exceed 4 hours per regulatory policy'),
      { status: 400, code: 'DIVERSION_DURATION_EXCEEDED' },
    );
  }

  // Check if diversion is already active
  const currentModes = await getActiveHospitalModes(hospitalId, branchId);
  if (currentModes.activeDiversion) {
    throw Object.assign(
      new Error('Ambulance diversion is already active. Please lift the existing diversion before declaring a new one.'),
      { status: 409, code: 'DIVERSION_ALREADY_ACTIVE' },
    );
  }

  const now = new Date();
  const validUntil = new Date(now.getTime() + input.estimatedDurationHours * 3600 * 1000);

  const diversionDetails = {
    reason: input.reason,
    scope: input.scope,
    diversion_to: input.diversionTo || [],
    estimated_duration_hours: input.estimatedDurationHours,
    ems_notified: input.emsNotified,
    declared_by: userId,
    declared_at: now.toISOString(),
    valid_until: validUntil.toISOString(),
  };

  const result = await prisma.$transaction(async (tx) => {
    // 1. Update hospital_settings for hospital_modes inside section 'mod'
    const existingRow = await tx.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId, section: 'mod' } },
    });
    const currentVal = (existingRow?.value as Record<string, any>) || {};
    const currentModes = currentVal.hospital_modes || {};

    await tx.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId, section: 'mod' } },
      create: {
        hospitalId,
        section: 'mod',
        value: {
          ...currentVal,
          hospital_modes: {
            ...currentModes,
            ambulance_diversion: {
              active: true,
              ...diversionDetails,
            },
          },
        },
        updatedBy: userId,
      },
      update: {
        value: {
          ...currentVal,
          hospital_modes: {
            ...currentModes,
            ambulance_diversion: {
              active: true,
              ...diversionDetails,
            },
          },
        },
        updatedBy: userId,
      },
    });

    // 2. Write active entry in mod_log_entries
    const log = await writeModLog(
      {
        hospitalId,
        branchId,
        modShiftId: shiftId,
        createdBy: userId,
        entryType: 'diversion',
        status: 'active',
        title: `Ambulance Diversion Declared: ${input.scope.toUpperCase()}`,
        description: `Ambulance diversion declared for ${input.estimatedDurationHours}h. Scope: ${input.scope}. Reason: ${input.reason}`,
        details: diversionDetails,
      },
      tx,
    );

    // 3. Dispatch critical notification to Emergency desk, Reception, and Medical Superintendent
    await tx.notification.create({
      data: {
        hospitalId,
        userId,
        type: 'ambulance_diversion_declared',
        title: `CRITICAL: Ambulance Diversion Declared (${input.scope.toUpperCase()})`,
        body: `Manager on Duty declared ambulance diversion (${input.scope}) for ${input.estimatedDurationHours} hour(s). Reason: ${input.reason}. Valid until: ${validUntil.toLocaleTimeString()}`,
        data: {
          scope: input.scope,
          reason: input.reason,
          validUntil: validUntil.toISOString(),
          sound: 'urgent',
        },
      },
    });

    return log;
  });

  invalidateDashboardCache(hospitalId);
  return {
    success: true,
    diversion_id: String(result.id),
    scope: input.scope,
    valid_until: validUntil.toISOString(),
    estimated_duration_hours: input.estimatedDurationHours,
  };
}

/**
 * Lift Ambulance Diversion
 */
export async function liftDiversion(
  hospitalId: string,
  input: LiftDiversionInput,
  userId: string,
  shiftId?: string | null,
  branchId?: string | null,
) {
  const activeHospitalModes = await getActiveHospitalModes(hospitalId, branchId);
  if (!activeHospitalModes.activeDiversion) {
    throw Object.assign(new Error('No active ambulance diversion found to lift'), {
      status: 404,
      code: 'NO_ACTIVE_DIVERSION',
    });
  }

  const now = new Date();

  await prisma.$transaction(async (tx) => {
    // 1. Update hospital_settings for hospital_modes inside section 'mod'
    const existingRow = await tx.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId, section: 'mod' } },
    });
    const currentVal = (existingRow?.value as Record<string, any>) || {};
    const currentModes = currentVal.hospital_modes || {};

    await tx.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId, section: 'mod' } },
      create: {
        hospitalId,
        section: 'mod',
        value: {
          ...currentVal,
          hospital_modes: {
            ...currentModes,
            ambulance_diversion: {
              active: false,
              lifted_at: now.toISOString(),
              lifted_by: userId,
              outcome_note: input.outcomeNote,
            },
          },
        },
        updatedBy: userId,
      },
      update: {
        value: {
          ...currentVal,
          hospital_modes: {
            ...currentModes,
            ambulance_diversion: {
              active: false,
              lifted_at: now.toISOString(),
              lifted_by: userId,
              outcome_note: input.outcomeNote,
            },
          },
        },
        updatedBy: userId,
      },
    });

    // 2. Conclude active entry in mod_log_entries
    await endActiveModLog(hospitalId, activeHospitalModes.activeDiversion!.id, { outcome: input.outcomeNote }, tx);

    // 3. Dispatch notification: Diversion Lifted
    await tx.notification.create({
      data: {
        hospitalId,
        userId,
        type: 'ambulance_diversion_lifted',
        title: 'INFO: Ambulance Diversion Lifted',
        body: `Ambulance diversion has been lifted by the Manager on Duty. Normal emergency intake resumed. Outcome: ${input.outcomeNote}`,
        data: {
          outcomeNote: input.outcomeNote,
          liftedAt: now.toISOString(),
          sound: 'urgent',
        },
      },
    });
  });

  invalidateDashboardCache(hospitalId);
  return {
    success: true,
    message: 'Ambulance diversion successfully lifted and concluded in MOD log',
  };
}
