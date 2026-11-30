import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { writeModLog } from '../../core/mod-log.service';
import { getNextSequenceNumber } from '../../common/numbering';
import { invalidateDashboardCache } from '../dashboard/dashboard.service';
import { getActiveHospitalModes } from '../../core/hospital-modes.service';
import {
  ListCodesQuery,
  ActivateCodeInput,
  RecordResponderInput,
  DeactivateCodeInput,
  DeclareMassCasualtyInput,
  DeactivateMassCasualtyInput,
} from './codes.schemas';

const CODE_INCIDENT_TYPE_MAP: Record<string, string> = {
  blue: 'code_event',
  red: 'fire',
  pink: 'missing_patient',
  black: 'bomb_threat',
  yellow: 'code_event',
  orange: 'code_event',
  grey: 'security',
};

export async function listCodes(
  hospitalId: string,
  query: ListCodesQuery,
  branchId?: string | null,
) {
  const where: any = {
    hospitalId,
    entryType: 'code',
  };

  if (branchId) {
    where.OR = [{ branchId }, { branchId: null }];
  }

  if (query.status && query.status !== 'all') {
    where.status = query.status;
  }

  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const [total, items] = await Promise.all([
    prisma.modLogEntry.count({ where }),
    prisma.modLogEntry.findMany({
      where,
      skip,
      take: limit,
      orderBy: { startedAt: 'desc' },
      include: {
        creator: { select: { id: true, name: true, role: true } },
      },
    }),
  ]);

  let filtered = items;
  if (query.codeType) {
    filtered = filtered.filter((i) => (i.details as any)?.codeType === query.codeType);
  }

  return {
    items: filtered.map((c) => {
      const details = (c.details as any) || {};
      return {
        id: String(c.id),
        code_type: details.codeType || 'unknown',
        area_name: details.areaName || c.area || 'Hospital Facility',
        title: c.title,
        status: c.status,
        outcome: c.outcome,
        details,
        responders: details.responders || [],
        responders_count: (details.responders || []).length,
        started_at: c.startedAt,
        ended_at: c.endedAt,
        activated_by: c.creator,
      };
    }),
    total: filtered.length !== items.length ? filtered.length : total,
    page,
    limit,
    total_pages: Math.ceil((filtered.length !== items.length ? filtered.length : total) / limit),
  };
}

export async function getCodeById(hospitalId: string, codeLogId: string) {
  const codeEntry = await prisma.modLogEntry.findFirstOrThrow({
    where: { id: BigInt(codeLogId), hospitalId, entryType: 'code' },
    include: {
      creator: { select: { id: true, name: true, role: true } },
      location: { select: { id: true, name: true, code: true } },
    },
  });

  const details = (codeEntry.details as any) || {};
  return {
    id: String(codeEntry.id),
    code_type: details.codeType || 'unknown',
    area_name: details.areaName || codeEntry.area || 'Hospital Facility',
    title: codeEntry.title,
    description: codeEntry.description,
    status: codeEntry.status,
    outcome: codeEntry.outcome,
    details,
    responders: details.responders || [],
    started_at: codeEntry.startedAt,
    ended_at: codeEntry.endedAt,
    location: codeEntry.location,
    activated_by: codeEntry.creator,
  };
}

export async function activateEmergencyCode(
  hospitalId: string,
  input: ActivateCodeInput,
  actor: { userId: string; modShiftId?: string | null; branchId?: string | null },
) {
  const incidentType = CODE_INCIDENT_TYPE_MAP[input.codeType] || 'code_event';
  const incidentNo = await getNextSequenceNumber(hospitalId, 'incident');

  return await prisma.$transaction(async (tx: any) => {
    // 1. Create incident record
    const incident = await tx.incident.create({
      data: {
        hospitalId,
        branchId: actor.branchId || null,
        incidentNo,
        incidentType,
        harmLevel: 'none',
        description: `Emergency Code ${input.codeType.toUpperCase()} declared in ${input.areaName}. Details: ${input.details}`,
        locationId: input.locationId || null,
        patientId: input.patientId || null,
        encounterId: input.encounterId || null,
        occurredAt: new Date(),
        reportedBy: actor.userId,
        status: 'reported',
        modShiftId: actor.modShiftId ?? null,
      },
    });

    // 2. Create active mod_log_entries
    const logEntry = await writeModLog(
      {
        hospitalId,
        branchId: actor.branchId,
        modShiftId: actor.modShiftId ?? null,
        entryType: 'code',
        linkedType: 'incident',
        linkedId: incident.id,
        locationId: input.locationId || null,
        patientId: input.patientId || null,
        encounterId: input.encounterId || null,
        status: 'active',
        title: `Code ${input.codeType.toUpperCase()} Activated - ${input.areaName}`,
        description: input.details,
        details: {
          codeType: input.codeType,
          areaName: input.areaName,
          incidentNo,
          incidentId: incident.id,
          priority: input.priority,
          responders: [],
        },
        createdBy: actor.userId,
      },
      tx,
    );

    // 3. Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: 'hospital.mod.code_activated',
      module: 'mod',
      entityId: incident.id,
      newValues: { codeType: input.codeType, areaName: input.areaName },
    });

    invalidateDashboardCache(hospitalId);
    return {
      code_id: String(logEntry.id),
      incident_id: incident.id,
      incident_no: incidentNo,
      code_type: input.codeType,
      area_name: input.areaName,
      status: 'active',
      started_at: logEntry.startedAt,
    };
  });
}

export async function recordResponder(
  hospitalId: string,
  codeLogId: string,
  input: RecordResponderInput,
  actor: { userId: string },
) {
  const codeEntry = await prisma.modLogEntry.findFirstOrThrow({
    where: { id: BigInt(codeLogId), hospitalId, entryType: 'code' },
  });

  if (codeEntry.status !== 'active') {
    throw Object.assign(new Error('Cannot record responder for a deactivated emergency code'), {
      status: 400,
      code: 'CODE_ALREADY_INACTIVE',
    });
  }

  const details = (codeEntry.details as any) || {};
  const responders = Array.isArray(details.responders) ? [...details.responders] : [];
  const arrivedAt = input.arrivedAt ? new Date(input.arrivedAt).toISOString() : new Date().toISOString();

  responders.push({
    name: input.name,
    role: input.role,
    arrivedAt,
    notes: input.notes || null,
    recordedBy: actor.userId,
  });

  const updated = await prisma.modLogEntry.update({
    where: { id: BigInt(codeLogId) },
    data: {
      details: {
        ...details,
        responders,
      },
    },
  });

  return {
    code_id: String(updated.id),
    responders,
    responders_count: responders.length,
  };
}

export async function deactivateEmergencyCode(
  hospitalId: string,
  codeLogId: string,
  input: DeactivateCodeInput,
  actor: { userId: string; modShiftId?: string | null },
) {
  return await prisma.$transaction(async (tx: any) => {
    const codeEntry = await tx.modLogEntry.findFirstOrThrow({
      where: { id: BigInt(codeLogId), hospitalId, entryType: 'code' },
    });

    if (codeEntry.status !== 'active') {
      throw Object.assign(new Error('Emergency code is already deactivated'), {
        status: 409,
        code: 'ALREADY_DEACTIVATED',
      });
    }

    const now = new Date();
    const details = (codeEntry.details as any) || {};

    const updated = await tx.modLogEntry.update({
      where: { id: BigInt(codeLogId) },
      data: {
        status: 'done',
        outcome: input.outcome,
        endedAt: now,
        details: {
          ...details,
          deactivation_summary: input.summary,
          all_clear_announced: input.allClearAnnounced,
          deactivated_by: actor.userId,
          deactivated_at: now.toISOString(),
        },
      },
    });

    // If linked to an incident, close that incident
    if (codeEntry.linkedId) {
      await tx.incident.update({
        where: { id: codeEntry.linkedId },
        data: {
          status: 'closed',
          review: {
            outcome: input.outcome,
            summary: input.summary,
            closed_at: now.toISOString(),
            closed_by: actor.userId,
          },
        },
      }).catch(() => {});
    }

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: 'hospital.mod.code_deactivated',
      module: 'mod',
      entityId: String(codeEntry.id),
      newValues: { outcome: input.outcome, summary: input.summary },
    });

    invalidateDashboardCache(hospitalId);
    return {
      code_id: String(updated.id),
      status: 'done',
      outcome: input.outcome,
      ended_at: now,
      all_clear_announced: input.allClearAnnounced,
    };
  });
}

// ==========================================
// MASS CASUALTY MODE
// ==========================================

export async function declareMassCasualtyMode(
  hospitalId: string,
  input: DeclareMassCasualtyInput,
  actor: { userId: string; modShiftId?: string | null; branchId?: string | null },
) {
  return await prisma.$transaction(async (tx: any) => {
    const now = new Date();

    // 1. Check if already active
    const active = await tx.modLogEntry.findFirst({
      where: {
        hospitalId,
        entryType: 'emergency_mode',
        status: 'active',
      },
    });

    if (active) {
      throw Object.assign(new Error('Mass casualty mode is already active'), {
        status: 409,
        code: 'MASS_CASUALTY_ALREADY_ACTIVE',
      });
    }

    // 2. Create active emergency_mode row in mod_log_entries
    const logEntry = await writeModLog(
      {
        hospitalId,
        branchId: actor.branchId,
        modShiftId: actor.modShiftId ?? null,
        entryType: 'emergency_mode',
        status: 'active',
        startedAt: now,
        title: 'MASS CASUALTY MODE ACTIVATED',
        description: `Declared by: ${input.declaredBy}. Reason: ${input.reason}. Expected casualties: ${input.expectedCasualties}`,
        details: {
          mode: 'mass_casualty',
          declared_by: input.declaredBy,
          reason: input.reason,
          expected_casualties: input.expectedCasualties,
          surge_bed_ids: input.surgeWards,
          holdElectives: input.holdElectives,
          actions_taken: input.actionsTaken,
        },
        createdBy: actor.userId,
      },
      tx,
    );

    // 3. Update hospital_settings 'mod'
    const currentSetting = await tx.hospitalSetting.findFirst({
      where: { hospitalId, section: 'mod' },
    });
    const currentVal = (currentSetting?.value as any) || {};
    const hospitalModes = currentVal.hospital_modes || {};

    const updatedHospitalModes = {
      ...hospitalModes,
      mass_casualty_mode: {
        active: true,
        activated_at: now.toISOString(),
        activated_by: actor.userId,
        declared_by: input.declaredBy,
        reason: input.reason,
        expected_casualties: input.expectedCasualties,
        surge_wards: input.surgeWards,
        hold_electives: input.holdElectives,
      },
    };

    await tx.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId, section: 'mod' } },
      create: {
        hospitalId,
        section: 'mod',
        value: { ...currentVal, hospital_modes: updatedHospitalModes },
        updatedBy: actor.userId,
      },
      update: {
        value: { ...currentVal, hospital_modes: updatedHospitalModes },
        updatedBy: actor.userId,
      },
    });

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: 'hospital.mod.mass_casualty_declared',
      module: 'mod',
      entityId: String(logEntry.id),
      newValues: { declaredBy: input.declaredBy, expectedCasualties: input.expectedCasualties },
    });

    invalidateDashboardCache(hospitalId);
    return {
      emergency_mode_id: String(logEntry.id),
      active: true,
      declared_by: input.declaredBy,
      started_at: now,
      surge_wards: input.surgeWards,
      hold_electives: input.holdElectives,
    };
  });
}

export async function deactivateMassCasualtyMode(
  hospitalId: string,
  input: DeactivateMassCasualtyInput,
  actor: { userId: string; modShiftId?: string | null },
) {
  return await prisma.$transaction(async (tx: any) => {
    const active = await tx.modLogEntry.findFirst({
      where: {
        hospitalId,
        entryType: 'emergency_mode',
        status: 'active',
      },
    });

    if (!active) {
      throw Object.assign(new Error('No active mass casualty mode found to deactivate'), {
        status: 404,
        code: 'NO_ACTIVE_MASS_CASUALTY',
      });
    }

    const now = new Date();
    const details = (active.details as any) || {};

    const updated = await tx.modLogEntry.update({
      where: { id: active.id },
      data: {
        status: 'done',
        outcome: 'deactivated',
        endedAt: now,
        details: {
          ...details,
          deactivation: {
            reason: input.reason,
            summary: input.summary || null,
            casualties_handled: input.casualtiesHandled || null,
            deactivated_by: actor.userId,
            deactivated_at: now.toISOString(),
          },
        },
      },
    });

    // Update settings
    const currentSetting = await tx.hospitalSetting.findFirst({
      where: { hospitalId, section: 'mod' },
    });
    const currentVal = (currentSetting?.value as any) || {};
    const hospitalModes = currentVal.hospital_modes || {};

    const updatedHospitalModes = {
      ...hospitalModes,
      mass_casualty_mode: {
        ...(hospitalModes.mass_casualty_mode || {}),
        active: false,
        deactivated_at: now.toISOString(),
        deactivated_by: actor.userId,
        deactivation_reason: input.reason,
      },
    };

    await tx.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId, section: 'mod' } },
      create: {
        hospitalId,
        section: 'mod',
        value: { ...currentVal, hospital_modes: updatedHospitalModes },
        updatedBy: actor.userId,
      },
      update: {
        value: { ...currentVal, hospital_modes: updatedHospitalModes },
        updatedBy: actor.userId,
      },
    });

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: 'hospital.mod.mass_casualty_deactivated',
      module: 'mod',
      entityId: String(active.id),
      newValues: { reason: input.reason },
    });

    invalidateDashboardCache(hospitalId);
    return {
      emergency_mode_id: String(updated.id),
      active: false,
      ended_at: now,
      reason: input.reason,
    };
  });
}

export async function getMassCasualtyStatus(hospitalId: string, branchId?: string | null) {
  const modes = await getActiveHospitalModes(hospitalId, branchId);
  return {
    active: !!modes.activeEmergencyMode,
    bulk_registration_enabled: modes.bulkRegistrationEnabled,
    elective_admissions_hold: modes.electiveAdmissionsHold,
    details: modes.activeEmergencyMode,
  };
}
