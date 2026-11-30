import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { createNotification } from '../../notifications/notifications.service';
import {
  RadiologyProcedureDataSchema,
  RadiologyProcedureData,
} from './equipment.schemas';

/**
 * Normalizes input procedure master data handling both flat and nested payloads,
 * as well as camelCase / snake_case variations.
 */
export function normalizeProcedureData(raw: any): RadiologyProcedureData {
  if (!raw || typeof raw !== 'object') {
    return RadiologyProcedureDataSchema.parse(raw);
  }
  const data = raw.data && typeof raw.data === 'object' ? { ...raw.data } : { ...raw };

  const normalized = {
    modality: data.modality,
    body_part: data.body_part ?? data.bodyPart,
    contrast_default: data.contrast_default ?? data.contrastDefault ?? 'none',
    contrast_type: data.contrast_type ?? data.contrastType,
    preparation_text: data.preparation_text ?? data.preparationText,
    fasting_hours: data.fasting_hours ?? data.fastingHours,
    slot_minutes: data.slot_minutes ?? data.slotMinutes ?? 20,
    tat_minutes: data.tat_minutes ?? data.tatMinutes ?? {
      scan_routine: 120,
      scan_stat: 30,
      report_routine: 240,
      report_stat: 60,
    },
    critical_findings: Array.isArray(data.critical_findings ?? data.criticalFindings)
      ? data.critical_findings ?? data.criticalFindings
      : [],
    consent_required: Boolean(data.consent_required ?? data.consentRequired),
    radiologist_present: Boolean(data.radiologist_present ?? data.radiologistPresent),
    ionising: Boolean(data.ionising),
    obstetric: Boolean(data.obstetric),
    safety_checklist_code: data.safety_checklist_code ?? data.safetyChecklistCode,
    default_template_id: data.default_template_id ?? data.defaultTemplateId,
    version: data.version ?? 1,
  };

  return RadiologyProcedureDataSchema.parse(normalized);
}

/**
 * Lists radiology procedures available to the hospital.
 * Prefers the hospital's customized copy (hospitalId set) over the global template (hospitalId = null).
 */
export async function listProcedures(hospitalId: string, modality?: string, query?: string) {
  const where: any = {
    masterType: 'radiology_procedure',
    status: 'active',
    OR: [{ hospitalId }, { hospitalId: null }],
  };

  const items = await prisma.masterItem.findMany({
    where,
    orderBy: [{ code: 'asc' }],
  });

  items.sort((a, b) => {
    if (a.code !== b.code) return a.code.localeCompare(b.code);
    return (b.hospitalId ? 1 : 0) - (a.hospitalId ? 1 : 0);
  });

  const seen = new Set<string>();
  const procedures: any[] = [];
  const q = query ? query.toLowerCase().trim() : undefined;

  for (const item of items) {
    if (seen.has(item.code)) continue;
    seen.add(item.code);

    const data = item.data as any;
    if (modality && data?.modality !== modality) continue;

    if (q) {
      const codeMatch = item.code.toLowerCase().includes(q);
      const nameMatch = item.name.toLowerCase().includes(q);
      if (!codeMatch && !nameMatch) continue;
    }

    procedures.push({
      id: item.id,
      code: item.code,
      name: item.name,
      isHospitalCopy: Boolean(item.hospitalId),
      data,
      version: data?.version ?? 1,
    });
  }

  return procedures;
}

/**
 * Retrieves a specific radiology procedure by its code.
 */
export async function getProcedureByCode(hospitalId: string, codeOrId: string) {
  const normalized = (codeOrId || '').trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(normalized);

  const item = await prisma.masterItem.findFirst({
    where: {
      masterType: 'radiology_procedure',
      status: 'active',
      OR: [
        ...(isUuid ? [{ id: normalized, hospitalId }, { id: normalized, hospitalId: null }] : []),
        { code: normalized.toUpperCase(), hospitalId },
        { code: normalized.toUpperCase(), hospitalId: null },
      ],
    },
    orderBy: [{ hospitalId: 'desc' }],
  });

  if (!item) {
    const error: any = new Error(`Radiology procedure "${codeOrId}" not found`);
    error.status = 404;
    error.code = 'PROCEDURE_NOT_FOUND';
    throw error;
  }

  return {
    id: item.id,
    code: item.code,
    name: item.name,
    isHospitalCopy: Boolean(item.hospitalId),
    data: item.data as any,
    version: (item.data as any)?.version ?? 1,
  };
}

/**
 * Creates a new hospital-local radiology procedure.
 */
export async function createLocalProcedure(
  hospitalId: string,
  userId: string,
  input: { code: string; name?: string; data?: any; [key: string]: any },
) {
  const validatedData = normalizeProcedureData(input);
  const normalizedCode = input.code.toUpperCase().trim();
  const procName = (input.name || normalizedCode).trim();

  const existing = await prisma.masterItem.findFirst({
    where: { masterType: 'radiology_procedure', code: normalizedCode, hospitalId },
  });

  if (existing) {
    const error: any = new Error(`Radiology procedure with code "${input.code}" already exists in this hospital`);
    error.status = 409;
    error.code = 'PROCEDURE_ALREADY_EXISTS';
    throw error;
  }

  const created = await prisma.masterItem.create({
    data: {
      hospitalId,
      masterType: 'radiology_procedure',
      code: normalizedCode,
      name: procName,
      data: validatedData as any,
      status: 'active',
      createdBy: userId,
      updatedBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'radiology.procedure.created',
    module: 'radiology',
    entityId: created.id,
    newValues: { code: created.code, name: created.name },
  });

  return created;
}

/**
 * Updates or forks a procedure as a customized hospital copy.
 */
export async function updateHospitalProcedure(
  hospitalId: string,
  userId: string,
  codeOrId: string,
  input: { name?: string; data?: any; [key: string]: any },
) {
  let normalizedCode = (codeOrId || '').trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(normalizedCode);
  if (isUuid) {
    const existing = await prisma.masterItem.findFirst({
      where: { id: normalizedCode, masterType: 'radiology_procedure' },
      select: { code: true },
    });
    if (existing?.code) {
      normalizedCode = existing.code;
    }
  }
  normalizedCode = normalizedCode.toUpperCase();

  const existingHospitalCopy = await prisma.masterItem.findFirst({
    where: { masterType: 'radiology_procedure', code: normalizedCode, hospitalId },
  });

  const globalTemplate = !existingHospitalCopy
    ? await prisma.masterItem.findFirst({
        where: { masterType: 'radiology_procedure', code: normalizedCode, hospitalId: null },
      })
    : null;

  const baseRecord = existingHospitalCopy || globalTemplate;
  if (!baseRecord) {
    const error: any = new Error(`Radiology procedure "${codeOrId}" not found`);
    error.status = 404;
    error.code = 'PROCEDURE_NOT_FOUND';
    throw error;
  }

  const existingData = (baseRecord.data as any) || {};
  const patchData = input.data && typeof input.data === 'object' ? { ...input.data } : { ...input };
  delete patchData.data;
  delete patchData.name;

  const mergedData = {
    ...existingData,
    ...patchData,
  };

  const validatedData = normalizeProcedureData(mergedData);

  if (existingHospitalCopy) {
    const currentVersion = ((existingHospitalCopy.data as any)?.version as number) ?? 1;
    validatedData.version = currentVersion + 1;

    const updated = await prisma.masterItem.update({
      where: { id: existingHospitalCopy.id },
      data: {
        name: input.name ? input.name.trim() : existingHospitalCopy.name,
        data: validatedData as any,
        status: 'active',
        updatedBy: userId,
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.procedure.updated',
      module: 'radiology',
      entityId: updated.id,
      newValues: { code: updated.code, version: validatedData.version },
    });

    return updated;
  }

  // Otherwise, fork from global template
  const baseName = input.name || globalTemplate?.name || normalizedCode;
  validatedData.version = 2;

  const forked = await prisma.masterItem.create({
    data: {
      hospitalId,
      masterType: 'radiology_procedure',
      code: normalizedCode,
      name: baseName.trim(),
      data: validatedData as any,
      status: 'active',
      createdBy: userId,
      updatedBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'radiology.procedure.forked',
    module: 'radiology',
    entityId: forked.id,
    newValues: { code: forked.code, version: validatedData.version },
  });

  return forked;
}

// ─── Imaging Rooms & Machines ────────────────────────────────────────────────

/**
 * Creates a new imaging room in the hospital.
 */
export async function createImagingRoom(
  hospitalId: string,
  userId: string,
  input: {
    code?: string;
    name: string;
    branchId?: string;
    modality?: string;
    working_hours?: { start: string; end: string };
    breaks?: Array<{ start: string; end: string; label?: string }>;
    emergency_slots?: number;
    machines?: any[];
  },
) {
  const roomCode = (input.code || `ROOM-${Date.now()}`).toUpperCase().trim();
  const attributes = {
    modality: input.modality || 'xray',
    working_hours: input.working_hours || { start: '08:00', end: '20:00' },
    breaks: input.breaks || [],
    emergency_slots: input.emergency_slots || 0,
    machines: input.machines || [],
  };

  const existing = await prisma.location.findFirst({
    where: {
      hospitalId,
      locationType: 'imaging_room',
      code: roomCode,
    },
  });

  let room;
  if (existing) {
    room = await prisma.location.update({
      where: { id: existing.id },
      data: {
        name: input.name.trim(),
        branchId: input.branchId ?? existing.branchId,
        attributes,
        status: 'active',
        updatedBy: userId,
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.room.updated',
      module: 'radiology',
      entityId: room.id,
      newValues: { code: room.code, name: room.name },
    });
  } else {
    room = await prisma.location.create({
      data: {
        hospitalId,
        branchId: input.branchId,
        code: roomCode,
        name: input.name.trim(),
        locationType: 'imaging_room',
        attributes,
        status: 'active',
        createdBy: userId,
        updatedBy: userId,
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.room.created',
      module: 'radiology',
      entityId: room.id,
      newValues: { code: room.code, name: room.name },
    });
  }

  return room;
}

/**
 * Lists all active imaging rooms in the hospital with their machines and operational settings.
 */
export async function listImagingRooms(hospitalId: string, branchId?: string) {
  const where: any = {
    hospitalId,
    locationType: 'imaging_room',
    status: 'active',
  };
  if (branchId) where.branchId = branchId;

  return prisma.location.findMany({
    where,
    orderBy: [{ name: 'asc' }],
    select: {
      id: true,
      code: true,
      name: true,
      branchId: true,
      attributes: true,
      status: true,
    },
  });
}

/**
 * Retrieves a specific imaging room by ID.
 */
export async function getImagingRoom(hospitalId: string, roomId: string) {
  const room = await prisma.location.findFirst({
    where: { id: roomId, hospitalId, locationType: 'imaging_room' },
  });

  if (!room) {
    const error: any = new Error('Imaging room not found');
    error.status = 404;
    error.code = 'ROOM_NOT_FOUND';
    throw error;
  }

  return room;
}

/**
 * Updates imaging room attributes (hours, breaks, emergency slots, machines).
 */
export async function updateImagingRoom(
  hospitalId: string,
  userId: string,
  roomId: string,
  input: any,
) {
  const room = await getImagingRoom(hospitalId, roomId);
  const currentAttr = (room.attributes as any) || {};

  const updatedAttr = {
    ...currentAttr,
    modality: input.modality ?? currentAttr.modality,
    working_hours: input.working_hours ?? currentAttr.working_hours ?? { start: '08:00', end: '20:00' },
    breaks: input.breaks ?? currentAttr.breaks ?? [],
    emergency_slots: input.emergency_slots ?? currentAttr.emergency_slots ?? 0,
    machines: input.machines ?? currentAttr.machines ?? [],
  };

  const updated = await prisma.location.update({
    where: { id: room.id },
    data: {
      name: input.name ? input.name.trim() : room.name,
      attributes: updatedAttr,
      updatedBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'radiology.room.updated',
    module: 'radiology',
    entityId: room.id,
    newValues: updatedAttr,
  });

  return updated;
}

/**
 * Marks a machine in an imaging room down.
 * Blocks slot scheduling on this machine and returns affected future bookings.
 */
export async function markMachineDown(
  hospitalId: string,
  userId: string,
  roomId: string,
  machineCode: string,
  reason: string,
) {
  const room = await getImagingRoom(hospitalId, roomId);
  const attributes = (room.attributes as any) || {};
  const machines = Array.isArray(attributes.machines) ? [...attributes.machines] : [];

  const machIdx = machines.findIndex((m: any) => m.code === machineCode);
  const now = new Date();

  if (machIdx === -1) {
    // Add machine record if not present
    machines.push({
      code: machineCode,
      status: 'down',
      down_since: now.toISOString(),
      down_reason: reason,
    });
  } else {
    machines[machIdx] = {
      ...machines[machIdx],
      status: 'down',
      down_since: now.toISOString(),
      down_reason: reason,
    };
  }

  await prisma.location.update({
    where: { id: room.id },
    data: {
      attributes: { ...attributes, machines },
      updatedBy: userId,
    },
  });

  // Log breakdown in qc_runs
  await prisma.qcRun.create({
    data: {
      hospitalId,
      department: 'radiology',
      entryType: 'breakdown',
      analyserCode: machineCode,
      actionTaken: reason,
      runBy: userId,
      details: { roomId, reason, downSince: now.toISOString() },
    },
  });

  // Find affected scheduled studies
  const affectedStudies = await prisma.imagingStudy.findMany({
    where: {
      hospitalId,
      roomId,
      machineCode,
      scheduledStart: { gte: now },
      status: { in: ['scheduled', 'checked_in'] },
    },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
      encounter: { select: { id: true, encounterNo: true, encounterType: true } },
    },
    orderBy: [{ scheduledStart: 'asc' }],
  });

  await audit({
    userId,
    hospitalId,
    action: 'radiology.machine.down',
    module: 'radiology',
    entityId: `${roomId}:${machineCode}`,
    newValues: { machineCode, reason, affectedCount: affectedStudies.length },
  });

  return {
    machineCode,
    status: 'down',
    downSince: now,
    affectedCount: affectedStudies.length,
    affectedStudies: affectedStudies.map((s) => ({
      studyId: s.id,
      accessionNo: s.accessionNo,
      procedureName: s.procedureName,
      scheduledStart: s.scheduledStart,
      patient: s.patient,
      encounter: s.encounter,
    })),
  };
}

/**
 * Restores a downed machine back to working status.
 */
export async function markMachineUp(
  hospitalId: string,
  userId: string,
  roomId: string,
  machineCode: string,
) {
  const room = await getImagingRoom(hospitalId, roomId);
  const attributes = (room.attributes as any) || {};
  const machines = Array.isArray(attributes.machines) ? [...attributes.machines] : [];

  const machIdx = machines.findIndex((m: any) => m.code === machineCode);
  if (machIdx !== -1) {
    machines[machIdx] = {
      ...machines[machIdx],
      status: 'working',
      down_since: null,
      down_reason: null,
    };

    await prisma.location.update({
      where: { id: room.id },
      data: {
        attributes: { ...attributes, machines },
        updatedBy: userId,
      },
    });
  }

  await audit({
    userId,
    hospitalId,
    action: 'radiology.machine.up',
    module: 'radiology',
    entityId: `${roomId}:${machineCode}`,
    newValues: { machineCode, status: 'working' },
  });

  return { machineCode, status: 'working' };
}

/**
 * Gets affected bookings for an imaging room / machine.
 */
export async function getAffectedBookings(hospitalId: string, roomId: string) {
  const now = new Date();
  const room = await getImagingRoom(hospitalId, roomId);
  const attributes = (room.attributes as any) || {};
  const downMachines = (attributes.machines || []).filter((m: any) => m.status === 'down');
  const downCodes = downMachines.map((m: any) => m.code);

  return prisma.imagingStudy.findMany({
    where: {
      hospitalId,
      roomId,
      machineCode: { in: downCodes },
      scheduledStart: { gte: now },
      status: { in: ['scheduled', 'checked_in'] },
    },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
    },
    orderBy: [{ scheduledStart: 'asc' }],
  });
}

// ─── Equipment Logs (qc_runs) ────────────────────────────────────────────────

/**
 * Records a machine startup check, quality test (phantom run), kit check, calibration, or maintenance log.
 */
export async function logEquipmentEntry(hospitalId: string, userId: string, input: any) {
  const run = await prisma.qcRun.create({
    data: {
      hospitalId,
      department: 'radiology',
      entryType: input.entry_type,
      analyserCode: input.machine_code,
      ruleResult: input.rule_result ?? (input.entry_type === 'kit_check' ? 'pass' : null),
      rulesBroken: input.rules_broken ?? [],
      details: input.details ?? {},
      actionTaken: input.action_taken ?? null,
      runAt: input.run_at ? new Date(input.run_at) : new Date(),
      runBy: userId,
      acceptedBy: userId,
      acceptedAt: new Date(),
    },
  });

  await audit({
    userId,
    hospitalId,
    action: `radiology.equipment.${input.entry_type}`,
    module: 'radiology',
    entityId: run.id,
    newValues: { machineCode: input.machine_code, entryType: input.entry_type },
  });

  return run;
}

export async function recordStartupCheck(
  hospitalId: string,
  userId: string,
  machineCode: string,
  input: any,
) {
  const allOk =
    Boolean(input.interlocks_ok ?? true) &&
    Boolean(input.warming_up_ok ?? true) &&
    Boolean(input.emergency_stop_ok ?? true) &&
    Boolean(input.laser_light_ok ?? true);

  const run = await logEquipmentEntry(hospitalId, userId, {
    entry_type: 'startup_check',
    machine_code: machineCode,
    rule_result: allOk ? 'pass' : 'fail',
    rules_broken: allOk ? [] : ['STARTUP_CHECK_FAILED'],
    details: {
      interlocks_ok: input.interlocks_ok,
      warming_up_ok: input.warming_up_ok,
      emergency_stop_ok: input.emergency_stop_ok,
      laser_light_ok: input.laser_light_ok,
      notes: input.notes,
      ...(input.details || {}),
    },
  });

  if (!allOk) {
    try {
      const room = await prisma.location.findFirst({
        where: {
          hospitalId,
          locationType: 'imaging_room',
          attributes: {
            path: ['machines'],
            array_contains: [{ code: machineCode }],
          },
        },
      });
      if (room) {
        await markMachineDown(
          hospitalId,
          userId,
          room.id,
          machineCode,
          `Startup check failed: ${input.notes || 'Critical interlocks or emergency stop failure'}`
        );
      }
    } catch (e: any) {
      console.warn('Auto-mark machine down warning on startup failure:', e?.message);
    }
  }

  return run;
}

export async function recordQualityCheck(
  hospitalId: string,
  userId: string,
  machineCode: string,
  input: any,
) {
  return logEquipmentEntry(hospitalId, userId, {
    entry_type: 'quality_check',
    machine_code: machineCode,
    rule_result: input.rule_result ?? 'pass',
    rules_broken: input.rule_result === 'fail' ? ['QC_TOLERANCE_EXCEEDED'] : [],
    details: {
      test_type: input.test_type ?? 'phantom',
      ...(input.details || {}),
    },
    action_taken: input.action_taken,
  });
}

export async function recordKitCheck(
  hospitalId: string,
  userId: string,
  input: any,
) {
  const allAvailable =
    Boolean(input.adrenaline_available ?? true) &&
    Boolean(input.hydrocortisone_available ?? true) &&
    Boolean(input.chlorpheniramine_available ?? true) &&
    Boolean(input.oxygen_available ?? true) &&
    Boolean(input.resuscitation_equipment_ok ?? true) &&
    Boolean(input.seals_intact ?? true) &&
    Boolean(input.all_within_expiry ?? true);

  const result = input.rule_result ?? (allAvailable ? 'pass' : 'fail');

  const run = await logEquipmentEntry(hospitalId, userId, {
    entry_type: 'kit_check',
    machine_code: input.kit_location ?? 'main_radiology',
    rule_result: result,
    rules_broken: result === 'fail' ? ['KIT_CHECK_DEFICIENCY'] : [],
    details: {
      kit_location: input.kit_location,
      adrenaline: input.adrenaline_available,
      hydrocortisone: input.hydrocortisone_available,
      chlorpheniramine: input.chlorpheniramine_available,
      oxygen: input.oxygen_available,
      resuscitation_equipment: input.resuscitation_equipment_ok,
      seals_intact: input.seals_intact,
      all_within_expiry: input.all_within_expiry,
      ...(input.details || {}),
    },
  });

  if (result === 'fail') {
    try {
      const missing: string[] = [];
      if (input.adrenaline_available === false) missing.push('Adrenaline');
      if (input.hydrocortisone_available === false) missing.push('Hydrocortisone');
      if (input.chlorpheniramine_available === false) missing.push('Chlorpheniramine');
      if (input.oxygen_available === false) missing.push('Oxygen');
      if (input.resuscitation_equipment_ok === false) missing.push('Resuscitation Gear');
      if (input.all_within_expiry === false) missing.push('Expired Medicines');

      await createNotification(hospitalId, userId, {
        type: 'kit_check_deficiency',
        title: 'Contrast Emergency Kit Deficiency',
        body: `Kit check failed at ${input.kit_location ?? 'Radiology'}. Missing/defective: ${missing.join(', ') || 'Critical supplies'}. Immediate replenishment required.`,
        link: '/radiology/equipment',
        data: { runId: run.id, location: input.kit_location },
      });
    } catch (e: any) {
      console.warn('Kit check deficiency notification warning:', e?.message);
    }
  }

  return run;
}

/**
 * Lists equipment logs with optional filtering by machine, date range, or entry type.
 */
export async function getEquipmentLogs(
  hospitalId: string,
  filter: { machine?: string; from?: string; to?: string; entry_type?: string },
) {
  const where: any = {
    hospitalId,
    department: 'radiology',
  };

  if (filter.machine) {
    where.analyserCode = filter.machine;
  }
  if (filter.entry_type) {
    where.entryType = filter.entry_type;
  }
  if (filter.from || filter.to) {
    where.runAt = {};
    if (filter.from) where.runAt.gte = new Date(filter.from);
    if (filter.to) where.runAt.lte = new Date(filter.to);
  }

  return prisma.qcRun.findMany({
    where,
    orderBy: [{ runAt: 'desc' }],
    include: {
      runByUser: { select: { id: true, name: true, employeeCode: true } },
    },
    take: 100,
  });
}
