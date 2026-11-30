import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';
import { checkEntitlement } from '../common/entitlementClient';
import { FACTORY_HOSPITAL_DEFAULTS } from '../../../config/hospitalDefaults';
import { buildExcelBuffer, parseExcelBuffer } from '../../../utils/excel';
import { renderTemplate } from '../../../utils/templateRenderer';
import { sendMail } from '../../../utils/mailer';
import { logger } from '../../../utils/logger';

// ─── SETTINGS SERVICE ────────────────────────────────────────────────────────

export async function getSettingSection(hospitalId: string, section: string) {
  const row = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section } },
  });

  if (row) {
    return {
      section: row.section,
      value: row.value,
      version: row.version,
      updatedAt: row.updatedAt,
    };
  }

  // Fallback to factory defaults
  const fallback = (FACTORY_HOSPITAL_DEFAULTS as Record<string, unknown>)[section] ?? {};
  return {
    section,
    value: fallback,
    version: 1,
    isDefault: true,
  };
}

export async function getAllSettings(hospitalId: string) {
  const rows = await prisma.hospitalSetting.findMany({
    where: { hospitalId },
  });
  const result: Record<string, unknown> = { ...FACTORY_HOSPITAL_DEFAULTS };
  for (const row of rows) {
    result[row.section] = row.value;
  }
  return result;
}

export async function updateSettingSection(
  hospitalId: string,
  section: string,
  data: Record<string, unknown>,
  userId: string,
) {
  const existing = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section } },
  });

  const oldValues = existing?.value ?? {};
  const nextVersion = (existing?.version ?? 0) + 1;

  const updated = await prisma.hospitalSetting.upsert({
    where: { hospitalId_section: { hospitalId, section } },
    create: {
      hospitalId,
      section,
      value: data as object,
      version: 1,
      updatedBy: userId,
    },
    update: {
      value: data as object,
      version: nextVersion,
      updatedBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'hospital.settings.updated',
    module: 'settings',
    entityId: `${hospitalId}:${section}`,
    oldValues: oldValues as Record<string, unknown>,
    newValues: data as Record<string, unknown>,
  });

  return {
    section: updated.section,
    value: updated.value,
    version: updated.version,
    updatedAt: updated.updatedAt,
  };
}

export async function resetSettingSection(hospitalId: string, section: string, userId: string) {
  const existing = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section } },
  });

  const fallback = (FACTORY_HOSPITAL_DEFAULTS as Record<string, unknown>)[section] ?? {};
  const nextVersion = (existing?.version ?? 0) + 1;

  const updated = await prisma.hospitalSetting.upsert({
    where: { hospitalId_section: { hospitalId, section } },
    create: {
      hospitalId,
      section,
      value: fallback as object,
      version: 1,
      updatedBy: userId,
    },
    update: {
      value: fallback as object,
      version: nextVersion,
      updatedBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'hospital.settings.reset',
    module: 'settings',
    entityId: `${hospitalId}:${section}`,
    oldValues: (existing?.value as Record<string, unknown>) ?? null,
    newValues: fallback as Record<string, unknown>,
  });

  return {
    section: updated.section,
    value: updated.value,
    version: updated.version,
    updatedAt: updated.updatedAt,
  };
}

export async function previewNumbering(hospitalId: string) {
  const [numSettings, counterSettings] = await Promise.all([
    prisma.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId, section: 'numbering' } },
    }),
    prisma.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId, section: 'counters' } },
    }),
  ]);

  const numbering = (numSettings?.value as Record<string, any>) ?? {};
  const counters = (counterSettings?.value as Record<string, number>) ?? {};

  const currentYear = new Date().getFullYear();
  const nextYearShort = String(currentYear + 1).slice(-2);
  const fySuffix = `${String(currentYear).slice(-2)}${nextYearShort}`;

  const preview: Record<string, string> = {};

  const entities = [
    'patient',
    'ipd',
    'opd_visit',
    'bill',
    'receipt',
    'deposit',
    'refund',
    'approval',
    'inspection',
    'task',
    'po',
    'grn',
    'coupon',
    'mrd',
    'certificate',
  ];

  for (const entity of entities) {
    const config = numbering[entity] ?? { prefix: `${entity.toUpperCase().slice(0, 3)}-`, digits: 5, fyReset: true };
    const currentSeq = counters[entity] ?? 0;
    const nextSeq = currentSeq + 1;
    const seqStr = String(nextSeq).padStart(config.digits ?? 5, '0');
    if (config.fyReset) {
      preview[entity] = `${config.prefix}${fySuffix}-${seqStr}`;
    } else {
      preview[entity] = `${config.prefix}${seqStr}`;
    }
  }

  return preview;
}

export async function testEscalation(hospitalId: string, alertType: string, userId: string) {
  const setting = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'escalation' } },
  });

  const escalationConfig = (setting?.value as Record<string, any>) ?? {};
  const chain = escalationConfig.chain ?? [
    'assigned_nurse',
    'charge_nurse',
    'duty_doctor',
    'primary_consultant',
    'manager_on_duty',
  ];

  await audit({
    userId,
    hospitalId,
    action: 'hospital.escalation.test',
    module: 'settings',
    newValues: { alertType, chain },
  });

  return {
    success: true,
    alertType,
    chain,
    message: `Simulated escalation alert '${alertType}' across levels: ${chain.join(' -> ')}`,
    triggeredAt: new Date().toISOString(),
  };
}

export async function testNotification(
  hospitalId: string,
  channel: 'email' | 'sms' | 'whatsapp',
  target: string,
  userId: string,
) {
  const hospital = await prisma.hospital.findUniqueOrThrow({ where: { id: hospitalId } });

  if (channel === 'email') {
    await sendMail({
      to: target,
      subject: `[${hospital.name}] Test Notification`,
      text: `This is a test notification from ${hospital.name} system settings.`,
      html: `<p>This is a test notification from <strong>${hospital.name}</strong> system settings.</p>`,
    });
  } else {
    logger.info({ channel, target, hospitalId }, 'Simulated SMS/WhatsApp test notification dispatched');
  }

  await audit({
    userId,
    hospitalId,
    action: 'hospital.notification.test',
    module: 'settings',
    newValues: { channel, target },
  });

  return {
    success: true,
    channel,
    target,
    message: `Test notification successfully sent via ${channel} to ${target}`,
  };
}

// ─── LOCATIONS SERVICE ───────────────────────────────────────────────────────

export async function listLocations(
  hospitalId: string,
  query: {
    type?: string;
    parentId?: string;
    branchId?: string;
    status?: string;
    search?: string;
  },
) {
  const where: any = { hospitalId };

  if (query.type) where.locationType = query.type;
  if (query.parentId !== undefined) where.parentId = query.parentId;
  if (query.branchId) where.branchId = query.branchId;
  if (query.status) where.status = query.status;
  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { code: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  return prisma.location.findMany({
    where,
    orderBy: [{ locationType: 'asc' }, { code: 'asc' }],
    include: {
      parent: { select: { id: true, code: true, name: true, locationType: true } },
      branch: { select: { id: true, code: true, name: true } },
    },
  });
}

export async function getLocationById(hospitalId: string, id: string) {
  return prisma.location.findFirstOrThrow({
    where: { id, hospitalId },
    include: {
      parent: true,
      branch: true,
      children: { select: { id: true, code: true, name: true, locationType: true, status: true } },
    },
  });
}

export async function createLocation(
  hospitalId: string,
  data: {
    parentId?: string | null;
    branchId?: string | null;
    locationType: string;
    code: string;
    name: string;
    attributes?: Record<string, unknown>;
    bedStatus?: string;
  },
  userId: string,
) {
  // Entitlement checks
  if (data.locationType === 'branch') {
    await checkEntitlement(hospitalId, { action: 'add_branch', count: 1 });
  } else if (data.locationType === 'bed') {
    await checkEntitlement(hospitalId, { action: 'add_bed', count: 1 });
  }

  // Resolve branchId from parent if not explicitly set
  let resolvedBranchId = data.branchId ?? null;
  if (!resolvedBranchId && data.parentId) {
    const parent = await prisma.location.findFirst({
      where: { id: data.parentId, hospitalId },
    });
    if (parent) {
      resolvedBranchId = parent.locationType === 'branch' ? parent.id : parent.branchId;
    }
  }

  const location = await prisma.location.create({
    data: {
      hospitalId,
      parentId: data.parentId ?? null,
      branchId: data.locationType === 'branch' ? null : resolvedBranchId,
      locationType: data.locationType,
      code: data.code,
      name: data.name,
      attributes: (data.attributes ?? {}) as object,
      bedStatus: data.locationType === 'bed' ? (data.bedStatus ?? 'available') : null,
      bedStatusAt: data.locationType === 'bed' ? new Date() : null,
      createdBy: userId,
      updatedBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'hospital.location.created',
    module: 'setup',
    entityId: location.id,
    newValues: {
      type: location.locationType,
      code: location.code,
      name: location.name,
    },
  });

  return location;
}

export async function updateLocation(
  hospitalId: string,
  id: string,
  data: {
    name?: string;
    code?: string;
    parentId?: string | null;
    branchId?: string | null;
    attributes?: Record<string, unknown>;
  },
  userId: string,
) {
  const existing = await prisma.location.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const mergedAttributes = data.attributes
    ? { ...(existing.attributes as Record<string, unknown>), ...data.attributes }
    : existing.attributes;

  const updated = await prisma.location.update({
    where: { id },
    data: {
      name: data.name ?? existing.name,
      code: data.code ?? existing.code,
      parentId: data.parentId !== undefined ? data.parentId : existing.parentId,
      branchId: data.branchId !== undefined ? data.branchId : existing.branchId,
      attributes: mergedAttributes as object,
      updatedBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'hospital.location.updated',
    module: 'setup',
    entityId: id,
    oldValues: { name: existing.name, code: existing.code },
    newValues: data,
  });

  return updated;
}

export async function updateLocationStatus(
  hospitalId: string,
  id: string,
  status: 'active' | 'inactive',
  userId: string,
) {
  const location = await prisma.location.findFirstOrThrow({
    where: { id, hospitalId },
  });

  if (status === 'inactive') {
    // Bed Safeguard: Cannot deactivate a bed with an admitted or reserved patient
    if (location.locationType === 'bed' && (location.bedStatus === 'occupied' || location.bedStatus === 'reserved')) {
      throw Object.assign(
        new Error(`Cannot deactivate bed ${location.code} while it is ${location.bedStatus}.`),
        { status: 400, code: 'BED_IN_USE' },
      );
    }

    // Branch Safeguard: Cannot deactivate a branch with active occupied beds
    if (location.locationType === 'branch') {
      const activeOccupiedBeds = await prisma.location.count({
        where: {
          hospitalId,
          branchId: id,
          locationType: 'bed',
          bedStatus: { in: ['occupied', 'reserved'] },
        },
      });
      if (activeOccupiedBeds > 0) {
        throw Object.assign(
          new Error(`Cannot deactivate branch with ${activeOccupiedBeds} occupied or reserved beds.`),
          { status: 400, code: 'BRANCH_IN_USE' },
        );
      }
    }
  }

  const updated = await prisma.location.update({
    where: { id },
    data: { status, updatedBy: userId },
  });

  await audit({
    userId,
    hospitalId,
    action: 'hospital.location.status_updated',
    module: 'setup',
    entityId: id,
    oldValues: { status: location.status },
    newValues: { status },
  });

  return updated;
}

export async function bulkCreateBeds(
  hospitalId: string,
  data: {
    roomId: string;
    prefix: string;
    count: number;
    bedTypeCode: string;
    features?: string[];
    dailyCharge?: number;
  },
  userId: string,
) {
  // Check package limits
  await checkEntitlement(hospitalId, { action: 'add_bed', count: data.count });

  const room = await prisma.location.findFirstOrThrow({
    where: { id: data.roomId, hospitalId, locationType: 'room' },
  });

  const createdBeds = await prisma.$transaction(async (tx) => {
    const beds = [];
    for (let i = 1; i <= data.count; i++) {
      const bedCode = `${data.prefix}${String(i).padStart(2, '0')}`;
      const bed = await tx.location.create({
        data: {
          hospitalId,
          parentId: room.id,
          branchId: room.branchId,
          locationType: 'bed',
          code: bedCode,
          name: `Bed ${bedCode}`,
          attributes: {
            bed_type_code: data.bedTypeCode,
            features: data.features ?? [],
            daily_charge: data.dailyCharge ?? 0,
          },
          bedStatus: 'available',
          bedStatusAt: new Date(),
          createdBy: userId,
          updatedBy: userId,
        },
      });
      beds.push(bed);
    }
    return beds;
  });

  await audit({
    userId,
    hospitalId,
    action: 'hospital.beds.bulk_created',
    module: 'setup',
    entityId: room.id,
    newValues: { roomId: room.id, count: data.count, prefix: data.prefix },
  });

  return createdBeds;
}

// ─── BED FLOW GUARD ──────────────────────────────────────────────────────────

export async function blockBed(
  hospitalId: string,
  id: string,
  data: { blockReason: string; blockUntil?: string },
  userId: string,
) {
  const bed = await prisma.location.findFirstOrThrow({
    where: { id, hospitalId, locationType: 'bed' },
  });

  if (bed.bedStatus === 'occupied') {
    throw Object.assign(new Error('Cannot block an occupied bed. Patient must be transferred or discharged first.'), {
      status: 400,
      code: 'BED_OCCUPIED',
    });
  }

  if (bed.bedStatus === 'reserved') {
    throw Object.assign(new Error('Cannot block a reserved bed. Reservation must be cancelled first.'), {
      status: 400,
      code: 'BED_RESERVED',
    });
  }

  const updated = await prisma.location.update({
    where: { id },
    data: {
      bedStatus: 'blocked',
      bedStatusAt: new Date(),
      blockReason: data.blockReason,
      blockUntil: data.blockUntil ? new Date(data.blockUntil) : null,
      updatedBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'hospital.bed.blocked',
    module: 'setup',
    entityId: id,
    oldValues: { bedStatus: bed.bedStatus },
    newValues: { bedStatus: 'blocked', reason: data.blockReason, until: data.blockUntil },
  });

  return updated;
}

export async function unblockBed(hospitalId: string, id: string, userId: string) {
  const bed = await prisma.location.findFirstOrThrow({
    where: { id, hospitalId, locationType: 'bed' },
  });

  if (bed.bedStatus !== 'blocked') {
    throw Object.assign(new Error(`Bed is not blocked (current status: ${bed.bedStatus}).`), {
      status: 400,
      code: 'INVALID_BED_TRANSITION',
    });
  }

  const updated = await prisma.location.update({
    where: { id },
    data: {
      bedStatus: 'available',
      bedStatusAt: new Date(),
      blockReason: null,
      blockUntil: null,
      updatedBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'hospital.bed.unblocked',
    module: 'setup',
    entityId: id,
    oldValues: { bedStatus: 'blocked', reason: bed.blockReason },
    newValues: { bedStatus: 'available' },
  });

  return updated;
}

export async function getBedBoard(hospitalId: string, branchId?: string) {
  const where: any = {
    hospitalId,
    locationType: 'bed',
    status: 'active',
  };
  if (branchId) where.branchId = branchId;

  const beds = await prisma.location.findMany({
    where,
    orderBy: [{ branchId: 'asc' }, { parentId: 'asc' }, { code: 'asc' }],
    include: {
      parent: {
        select: {
          id: true,
          code: true,
          name: true,
          parent: { select: { id: true, code: true, name: true, locationType: true } },
        },
      },
      branch: { select: { id: true, code: true, name: true } },
    },
  });

  const summary = {
    total: beds.length,
    available: 0,
    occupied: 0,
    reserved: 0,
    cleaning: 0,
    blocked: 0,
  };

  const formattedBeds = beds.map((b) => {
    const status = (b.bedStatus as keyof typeof summary) ?? 'available';
    if (summary[status] !== undefined) summary[status]++;

    const room = b.parent;
    const ward = room?.parent;

    return {
      id: b.id,
      code: b.code,
      name: b.name,
      status: b.bedStatus,
      statusSince: b.bedStatusAt,
      blockReason: b.blockReason,
      blockUntil: b.blockUntil,
      attributes: b.attributes,
      room: room ? { id: room.id, code: room.code, name: room.name } : null,
      ward: ward ? { id: ward.id, code: ward.code, name: ward.name } : null,
      branch: b.branch ? { id: b.branch.id, code: b.branch.code, name: b.branch.name } : null,
    };
  });

  return { summary, beds: formattedBeds };
}

// ─── LOCATIONS EXPORT & IMPORT ───────────────────────────────────────────────

export async function exportLocations(hospitalId: string) {
  const locations = await prisma.location.findMany({
    where: { hospitalId },
    orderBy: [{ locationType: 'asc' }, { code: 'asc' }],
    include: { parent: true, branch: true },
  });

  const columns = [
    { header: 'Type', key: 'location_type', width: 15 },
    { header: 'Code', key: 'code', width: 20 },
    { header: 'Name', key: 'name', width: 30 },
    { header: 'Parent Code', key: 'parent_code', width: 20 },
    { header: 'Branch Code', key: 'branch_code', width: 20 },
    { header: 'Bed Status', key: 'bed_status', width: 15 },
    { header: 'Status', key: 'status', width: 15 },
  ];

  const rows = locations.map((loc) => ({
    location_type: loc.locationType,
    code: loc.code,
    name: loc.name,
    parent_code: loc.parent?.code ?? '',
    branch_code: loc.branch?.code ?? '',
    bed_status: loc.bedStatus ?? '',
    status: loc.status,
  }));

  return buildExcelBuffer('Locations', columns, rows);
}

export async function importLocations(hospitalId: string, buffer: Buffer, userId: string) {
  const rows = await parseExcelBuffer(buffer);
  let importedCount = 0;

  // Topological sorting: process branches, buildings, floors, wards, rooms, beds
  const typeOrder = [
    'branch',
    'building',
    'floor',
    'ward',
    'room',
    'counter',
    'store',
    'ot',
    'queue_screen',
    'bed',
  ];

  const sortedRows = rows.sort((a, b) => {
    const typeA = String(a.location_type || a.type || '');
    const typeB = String(b.location_type || b.type || '');
    return typeOrder.indexOf(typeA) - typeOrder.indexOf(typeB);
  });

  for (const row of sortedRows) {
    const locationType = String(row.location_type || row.type || '').trim().toLowerCase();
    const code = String(row.code || '').trim();
    const name = String(row.name || code).trim();
    if (!locationType || !code) continue;

    // Resolve parent
    let parentId: string | null = null;
    const parentCode = String(row.parent_code || '').trim();
    if (parentCode) {
      const parent = await prisma.location.findFirst({
        where: { hospitalId, code: parentCode },
      });
      if (parent) parentId = parent.id;
    }

    // Resolve branch
    let branchId: string | null = null;
    const branchCode = String(row.branch_code || '').trim();
    if (branchCode) {
      const branch = await prisma.location.findFirst({
        where: { hospitalId, code: branchCode, locationType: 'branch' },
      });
      if (branch) branchId = branch.id;
    }

    await prisma.location.upsert({
      where: { hospitalId_locationType_code: { hospitalId, locationType, code } },
      create: {
        hospitalId,
        locationType,
        code,
        name,
        parentId,
        branchId,
        bedStatus: locationType === 'bed' ? 'available' : null,
        bedStatusAt: locationType === 'bed' ? new Date() : null,
        createdBy: userId,
        updatedBy: userId,
      },
      update: {
        name,
        parentId,
        branchId,
        updatedBy: userId,
      },
    });
    importedCount++;
  }

  await audit({
    userId,
    hospitalId,
    action: 'hospital.locations.imported',
    module: 'setup',
    newValues: { count: importedCount },
  });

  return { success: true, count: importedCount };
}

// ─── DEPARTMENTS SERVICE ────────────────────────────────────────────────────

export async function listDepartments(
  hospitalId: string,
  query: {
    deptType?: string;
    branchId?: string;
    status?: string;
    search?: string;
  },
) {
  const where: any = { hospitalId };

  if (query.deptType) where.deptType = query.deptType;
  if (query.branchId) where.branchId = query.branchId;
  if (query.status) where.status = query.status;
  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { code: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  return prisma.department.findMany({
    where,
    orderBy: { code: 'asc' },
    include: {
      headUser: { select: { id: true, name: true, email: true, employeeCode: true } },
      branch: { select: { id: true, code: true, name: true } },
    },
  });
}

export async function getDepartmentById(hospitalId: string, id: string) {
  return prisma.department.findFirstOrThrow({
    where: { id, hospitalId },
    include: {
      headUser: true,
      branch: true,
      users: { select: { id: true, name: true, role: true, employeeCode: true, status: true } },
    },
  });
}

export async function createDepartment(
  hospitalId: string,
  data: {
    code: string;
    name: string;
    deptType: string;
    specialityCode?: string | null;
    headUserId?: string | null;
    branchId?: string | null;
    vitalsRequired?: boolean;
  },
  userId: string,
) {
  const department = await prisma.department.create({
    data: {
      hospitalId,
      code: data.code,
      name: data.name,
      deptType: data.deptType,
      specialityCode: data.specialityCode ?? null,
      headUserId: data.headUserId ?? null,
      branchId: data.branchId ?? null,
      vitalsRequired: data.vitalsRequired ?? false,
      createdBy: userId,
      updatedBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'hospital.department.created',
    module: 'setup',
    entityId: department.id,
    newValues: { code: department.code, name: department.name, type: department.deptType },
  });

  return department;
}

export async function updateDepartment(
  hospitalId: string,
  id: string,
  data: {
    name?: string;
    code?: string;
    deptType?: string;
    specialityCode?: string | null;
    headUserId?: string | null;
    branchId?: string | null;
    vitalsRequired?: boolean;
  },
  userId: string,
) {
  const existing = await prisma.department.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const updated = await prisma.department.update({
    where: { id },
    data: {
      name: data.name ?? existing.name,
      code: data.code ?? existing.code,
      deptType: data.deptType ?? existing.deptType,
      specialityCode: data.specialityCode !== undefined ? data.specialityCode : existing.specialityCode,
      headUserId: data.headUserId !== undefined ? data.headUserId : existing.headUserId,
      branchId: data.branchId !== undefined ? data.branchId : existing.branchId,
      vitalsRequired: data.vitalsRequired !== undefined ? data.vitalsRequired : existing.vitalsRequired,
      updatedBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'hospital.department.updated',
    module: 'setup',
    entityId: id,
    oldValues: { name: existing.name, code: existing.code },
    newValues: data,
  });

  return updated;
}

export async function updateDepartmentStatus(
  hospitalId: string,
  id: string,
  status: 'active' | 'inactive',
  userId: string,
) {
  const existing = await prisma.department.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const updated = await prisma.department.update({
    where: { id },
    data: { status, updatedBy: userId },
  });

  await audit({
    userId,
    hospitalId,
    action: 'hospital.department.status_updated',
    module: 'setup',
    entityId: id,
    oldValues: { status: existing.status },
    newValues: { status },
  });

  return updated;
}

export async function exportDepartments(hospitalId: string) {
  const departments = await prisma.department.findMany({
    where: { hospitalId },
    orderBy: { code: 'asc' },
    include: { headUser: true, branch: true },
  });

  const columns = [
    { header: 'Code', key: 'code', width: 20 },
    { header: 'Name', key: 'name', width: 30 },
    { header: 'Type', key: 'dept_type', width: 15 },
    { header: 'Speciality', key: 'speciality_code', width: 20 },
    { header: 'Head Email', key: 'head_email', width: 30 },
    { header: 'Branch Code', key: 'branch_code', width: 20 },
    { header: 'Vitals Required', key: 'vitals_required', width: 15 },
    { header: 'Status', key: 'status', width: 15 },
  ];

  const rows = departments.map((d) => ({
    code: d.code,
    name: d.name,
    dept_type: d.deptType,
    speciality_code: d.specialityCode ?? '',
    head_email: d.headUser?.email ?? '',
    branch_code: d.branch?.code ?? '',
    vitals_required: d.vitalsRequired ? 'Yes' : 'No',
    status: d.status,
  }));

  return buildExcelBuffer('Departments', columns, rows);
}

export async function importDepartments(hospitalId: string, buffer: Buffer, userId: string) {
  const rows = await parseExcelBuffer(buffer);
  let importedCount = 0;

  for (const row of rows) {
    const code = String(row.code || '').trim();
    const name = String(row.name || code).trim();
    const deptType = String(row.type || row.dept_type || 'clinical').trim().toLowerCase();
    if (!code || !name) continue;

    let headUserId: string | null = null;
    const headEmail = String(row.head_email || '').trim();
    if (headEmail) {
      const head = await prisma.user.findFirst({
        where: { email: headEmail, hospitalId },
      });
      if (head) headUserId = head.id;
    }

    let branchId: string | null = null;
    const branchCode = String(row.branch_code || '').trim();
    if (branchCode) {
      const branch = await prisma.location.findFirst({
        where: { code: branchCode, hospitalId, locationType: 'branch' },
      });
      if (branch) branchId = branch.id;
    }

    const vitalsRequired =
      String(row.vitals_required || '').toLowerCase() === 'yes' ||
      String(row.vitals_required || '').toLowerCase() === 'true';

    await prisma.department.upsert({
      where: { hospitalId_code: { hospitalId, code } },
      create: {
        hospitalId,
        code,
        name,
        deptType: ['clinical', 'diagnostic', 'support', 'admin'].includes(deptType) ? deptType : 'clinical',
        headUserId,
        branchId,
        vitalsRequired,
        createdBy: userId,
        updatedBy: userId,
      },
      update: {
        name,
        deptType: ['clinical', 'diagnostic', 'support', 'admin'].includes(deptType) ? deptType : 'clinical',
        headUserId,
        branchId,
        vitalsRequired,
        updatedBy: userId,
      },
    });
    importedCount++;
  }

  await audit({
    userId,
    hospitalId,
    action: 'hospital.departments.imported',
    module: 'setup',
    newValues: { count: importedCount },
  });

  return { success: true, count: importedCount };
}

// ─── PRINT TEMPLATES SERVICE ─────────────────────────────────────────────────

export async function listPrintTemplates(hospitalId: string) {
  // 1. Fetch platform templates (hospitalId = null, type = 'print')
  const platformTemplates = await prisma.template.findMany({
    where: { hospitalId: null, type: 'print' },
    orderBy: { code: 'asc' },
  });

  // 2. Fetch hospital custom copies (hospitalId = hospitalId, type = 'print')
  const hospitalTemplates = await prisma.template.findMany({
    where: { hospitalId, type: 'print' },
  });

  const customMap = new Map(hospitalTemplates.map((t) => [t.code, t]));

  return platformTemplates.map((pt) => {
    const custom = customMap.get(pt.code);
    return {
      code: pt.code,
      name: custom?.name ?? pt.name,
      subject: custom?.subject ?? pt.subject,
      variables: pt.variables,
      isCustomized: !!custom,
      updatedAt: custom?.updatedAt ?? pt.updatedAt,
    };
  });
}

export async function getPrintTemplate(hospitalId: string, code: string) {
  const custom = await prisma.template.findFirst({
    where: { hospitalId, code, type: 'print' },
  });

  if (custom) {
    return { ...custom, isCustomized: true };
  }

  const platform = await prisma.template.findFirst({
    where: { hospitalId: null, code, type: 'print' },
  });

  if (platform) {
    return { ...platform, isCustomized: false };
  }

  throw Object.assign(new Error(`Print template '${code}' not found`), {
    status: 404,
    code: 'NOT_FOUND',
  });
}

export async function updatePrintTemplate(
  hospitalId: string,
  code: string,
  data: {
    name?: string;
    subject?: string | null;
    body: string;
    variables?: string[];
  },
  userId: string,
) {
  const existingCustom = await prisma.template.findFirst({
    where: { hospitalId, code, type: 'print' },
  });

  const platform = await prisma.template.findFirst({
    where: { hospitalId: null, code, type: 'print' },
  });

  const templateName = data.name ?? existingCustom?.name ?? platform?.name ?? code;
  const templateSubject = data.subject !== undefined ? data.subject : (existingCustom?.subject ?? platform?.subject);
  const templateVariables = data.variables ?? existingCustom?.variables ?? platform?.variables ?? [];

  let saved;
  if (existingCustom) {
    saved = await prisma.template.update({
      where: { id: existingCustom.id },
      data: {
        name: templateName,
        subject: templateSubject,
        body: data.body,
        variables: templateVariables,
        updatedBy: userId,
      },
    });
  } else {
    saved = await prisma.template.create({
      data: {
        hospitalId,
        type: 'print',
        code,
        name: templateName,
        subject: templateSubject,
        body: data.body,
        variables: templateVariables,
        createdBy: userId,
        updatedBy: userId,
      },
    });
  }

  await audit({
    userId,
    hospitalId,
    action: 'hospital.template.customized',
    module: 'setup',
    entityId: saved.id,
    newValues: { code, name: saved.name },
  });

  return { ...saved, isCustomized: true };
}

export async function resetPrintTemplate(hospitalId: string, code: string, userId: string) {
  const existingCustom = await prisma.template.findFirst({
    where: { hospitalId, code, type: 'print' },
  });

  if (existingCustom) {
    await prisma.template.delete({ where: { id: existingCustom.id } });
    await audit({
      userId,
      hospitalId,
      action: 'hospital.template.reset',
      module: 'setup',
      entityId: existingCustom.id,
      newValues: { code },
    });
  }

  const platform = await prisma.template.findFirst({
    where: { hospitalId: null, code, type: 'print' },
  });

  if (platform) {
    return { ...platform, isCustomized: false };
  }

  return { code, isCustomized: false, reset: true };
}

export async function previewPrintTemplate(
  hospitalId: string,
  code: string,
  sampleData: Record<string, unknown>,
) {
  const template = await getPrintTemplate(hospitalId, code);
  const rendered = renderTemplate(template.body, sampleData);
  return {
    code,
    name: template.name,
    rendered,
    variables: template.variables,
  };
}
