import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';
import { buildExcelBuffer, parseExcelBuffer } from '../../../utils/excel';

// ─── List & Retrieve ─────────────────────────────────────────────────────────

export async function listPriceItems(
  hospitalId: string,
  query: {
    priceType?: string;
    search?: string;
    departmentId?: string;
    doctorUserId?: string;
    partyId?: string;
    bedTypeCode?: string;
    effectiveDate?: string;
    status?: string;
    page: number;
    limit: number;
  },
) {
  const conditions: any[] = [{ hospitalId }];

  if (query.priceType) conditions.push({ priceType: query.priceType });
  if (query.departmentId) conditions.push({ departmentId: query.departmentId });
  if (query.doctorUserId) conditions.push({ doctorUserId: query.doctorUserId });
  if (query.partyId) conditions.push({ partyId: query.partyId });
  if (query.bedTypeCode) conditions.push({ bedTypeCode: query.bedTypeCode });
  if (query.status) conditions.push({ status: query.status });

  if (query.search) {
    conditions.push({
      OR: [
        { name: { contains: query.search, mode: 'insensitive' } },
        { itemCode: { contains: query.search, mode: 'insensitive' } },
      ],
    });
  }

  // Effective-Date resolution (historical lookup or active catalog)
  if (query.effectiveDate) {
    const targetDate = new Date(query.effectiveDate);
    conditions.push({
      effectiveFrom: { lte: targetDate },
      OR: [
        { effectiveTo: null },
        { effectiveTo: { gte: targetDate } },
      ],
    });
  }

  const where = { AND: conditions };

  const [total, items] = await Promise.all([
    prisma.priceItem.count({ where }),
    prisma.priceItem.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: [{ itemCode: 'asc' }, { version: 'desc' }],
      include: {
        department: { select: { id: true, code: true, name: true } },
        doctorUser: { select: { id: true, name: true, employeeCode: true } },
        party: { select: { id: true, code: true, name: true, partyType: true } },
      },
    }),
  ]);

  return {
    items,
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.ceil(total / query.limit),
  };
}

export async function getPriceItemById(hospitalId: string, id: string) {
  return prisma.priceItem.findFirstOrThrow({
    where: { id, hospitalId },
    include: {
      department: true,
      doctorUser: { select: { id: true, name: true, email: true, employeeCode: true } },
      party: true,
    },
  });
}

// ─── Create & Effective-Date Versioning ───────────────────────────────────────

export async function createPriceItem(
  hospitalId: string,
  data: {
    priceType: string;
    itemCode: string;
    name: string;
    departmentId?: string | null;
    doctorUserId?: string | null;
    bedTypeCode?: string | null;
    partyId?: string | null;
    amount: number;
    gstPercent?: number;
    attributes?: Record<string, unknown>;
    effectiveFrom: string;
    effectiveTo?: string | null;
  },
  actorId: string,
) {
  const newEffectiveFrom = new Date(data.effectiveFrom);
  const newEffectiveTo = data.effectiveTo ? new Date(data.effectiveTo) : null;

  return prisma.$transaction(async (tx) => {
    // Check if an active price version already exists for the exact same tuple
    const previous = await tx.priceItem.findFirst({
      where: {
        hospitalId,
        itemCode: data.itemCode,
        partyId: data.partyId ?? null,
        doctorUserId: data.doctorUserId ?? null,
        status: 'active',
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: newEffectiveFrom } }],
      },
      orderBy: { version: 'desc' },
    });

    let version = 1;

    if (previous) {
      // Auto-close previous version: effectiveTo = newEffectiveFrom - 1 day
      const dayBefore = new Date(newEffectiveFrom);
      dayBefore.setDate(dayBefore.getDate() - 1);

      await tx.priceItem.update({
        where: { id: previous.id },
        data: {
          effectiveTo: dayBefore,
          updatedBy: actorId,
        },
      });

      version = previous.version + 1;
    }

    const created = await tx.priceItem.create({
      data: {
        hospitalId,
        priceType: data.priceType,
        itemCode: data.itemCode.toUpperCase(),
        name: data.name,
        departmentId: data.departmentId ?? null,
        doctorUserId: data.doctorUserId ?? null,
        bedTypeCode: data.bedTypeCode ?? null,
        partyId: data.partyId ?? null,
        amount: data.amount,
        gstPercent: data.gstPercent ?? 0,
        attributes: (data.attributes as object) ?? {},
        effectiveFrom: newEffectiveFrom,
        effectiveTo: newEffectiveTo,
        version,
        status: 'active',
        createdBy: actorId,
        updatedBy: actorId,
      },
      include: {
        department: { select: { id: true, code: true, name: true } },
        doctorUser: { select: { id: true, name: true } },
        party: { select: { id: true, code: true, name: true } },
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.price_item.created',
      module: 'pricing',
      entityId: created.id,
      newValues: {
        itemCode: created.itemCode,
        amount: created.amount,
        version: created.version,
        effectiveFrom: data.effectiveFrom,
      },
    });

    return created;
  });
}

export async function createPriceVersion(
  hospitalId: string,
  data: {
    priceItemId: string;
    amount: number;
    gstPercent?: number;
    effectiveFrom: string;
    effectiveTo?: string | null;
    attributes?: Record<string, unknown>;
    reason?: string;
  },
  actorId: string,
) {
  const current = await prisma.priceItem.findFirstOrThrow({
    where: { id: data.priceItemId, hospitalId },
  });

  const newEffectiveFrom = new Date(data.effectiveFrom);
  const newEffectiveTo = data.effectiveTo ? new Date(data.effectiveTo) : null;

  return prisma.$transaction(async (tx) => {
    // Close the current version: effectiveTo = newEffectiveFrom - 1 day
    const dayBefore = new Date(newEffectiveFrom);
    dayBefore.setDate(dayBefore.getDate() - 1);

    await tx.priceItem.update({
      where: { id: current.id },
      data: {
        effectiveTo: dayBefore,
        updatedBy: actorId,
      },
    });

    const newVersion = await tx.priceItem.create({
      data: {
        hospitalId,
        priceType: current.priceType,
        itemCode: current.itemCode,
        name: current.name,
        departmentId: current.departmentId,
        doctorUserId: current.doctorUserId,
        bedTypeCode: current.bedTypeCode,
        partyId: current.partyId,
        amount: data.amount,
        gstPercent: data.gstPercent !== undefined ? data.gstPercent : current.gstPercent,
        attributes: (data.attributes as object) ?? (current.attributes as object) ?? {},
        effectiveFrom: newEffectiveFrom,
        effectiveTo: newEffectiveTo,
        version: current.version + 1,
        status: 'active',
        createdBy: actorId,
        updatedBy: actorId,
      },
      include: {
        department: { select: { id: true, code: true, name: true } },
        doctorUser: { select: { id: true, name: true } },
        party: { select: { id: true, code: true, name: true } },
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.price_item.version_created',
      module: 'pricing',
      entityId: newVersion.id,
      oldValues: { id: current.id, amount: current.amount, version: current.version },
      newValues: {
        amount: newVersion.amount,
        version: newVersion.version,
        effectiveFrom: data.effectiveFrom,
        reason: data.reason,
      },
    });

    return newVersion;
  });
}

export async function updatePriceItem(
  hospitalId: string,
  id: string,
  data: {
    name?: string;
    departmentId?: string | null;
    doctorUserId?: string | null;
    bedTypeCode?: string | null;
    amount?: number;
    gstPercent?: number;
    attributes?: Record<string, unknown>;
    effectiveTo?: string | null;
    status?: string;
  },
  actorId: string,
) {
  const existing = await prisma.priceItem.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const updated = await prisma.priceItem.update({
    where: { id },
    data: {
      name: data.name ?? existing.name,
      departmentId: data.departmentId !== undefined ? data.departmentId : existing.departmentId,
      doctorUserId: data.doctorUserId !== undefined ? data.doctorUserId : existing.doctorUserId,
      bedTypeCode: data.bedTypeCode !== undefined ? data.bedTypeCode : existing.bedTypeCode,
      amount: data.amount !== undefined ? data.amount : existing.amount,
      gstPercent: data.gstPercent !== undefined ? data.gstPercent : existing.gstPercent,
      attributes: data.attributes ? (data.attributes as object) : undefined,
      effectiveTo: data.effectiveTo !== undefined ? (data.effectiveTo ? new Date(data.effectiveTo) : null) : existing.effectiveTo,
      status: data.status ?? existing.status,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.price_item.updated',
    module: 'pricing',
    entityId: id,
    oldValues: { amount: existing.amount, status: existing.status },
    newValues: data,
  });

  return updated;
}

export async function listPriceVersions(
  hospitalId: string,
  query: { itemCode: string; partyId?: string | null; doctorUserId?: string | null },
) {
  const where: any = {
    hospitalId,
    itemCode: query.itemCode.toUpperCase(),
  };

  if (query.partyId !== undefined) where.partyId = query.partyId;
  if (query.doctorUserId !== undefined) where.doctorUserId = query.doctorUserId;

  return prisma.priceItem.findMany({
    where,
    orderBy: { version: 'desc' },
    include: {
      department: { select: { id: true, code: true, name: true } },
      doctorUser: { select: { id: true, name: true } },
      party: { select: { id: true, code: true, name: true } },
    },
  });
}

// ─── Excel Import & Export ──────────────────────────────────────────────────

export async function exportPriceCatalogToExcel(hospitalId: string, query: Record<string, any>) {
  const where: any = { hospitalId };
  if (query.priceType) where.priceType = query.priceType;
  if (query.partyId) where.partyId = query.partyId;
  if (query.departmentId) where.departmentId = query.departmentId;

  const items = await prisma.priceItem.findMany({
    where,
    orderBy: [{ itemCode: 'asc' }, { version: 'desc' }],
    include: {
      department: true,
      doctorUser: true,
      party: true,
    },
  });

  const columns = [
    { header: 'Item Code', key: 'item_code', width: 15 },
    { header: 'Item Name', key: 'name', width: 30 },
    { header: 'Price Type', key: 'price_type', width: 20 },
    { header: 'Department', key: 'department', width: 20 },
    { header: 'Doctor', key: 'doctor', width: 20 },
    { header: 'Party / Tariff', key: 'party', width: 20 },
    { header: 'Bed Type', key: 'bed_type', width: 15 },
    { header: 'Amount (INR)', key: 'amount', width: 15 },
    { header: 'GST %', key: 'gst_percent', width: 10 },
    { header: 'Effective From', key: 'effective_from', width: 15 },
    { header: 'Effective To', key: 'effective_to', width: 15 },
    { header: 'Version', key: 'version', width: 10 },
    { header: 'Status', key: 'status', width: 12 },
  ];

  const rows = items.map((i) => ({
    item_code: i.itemCode,
    name: i.name,
    price_type: i.priceType,
    department: i.department?.name ?? '',
    doctor: i.doctorUser?.name ?? '',
    party: i.party ? `${i.party.name} (${i.party.partyType})` : 'Standard Cash Tariff',
    bed_type: i.bedTypeCode ?? '',
    amount: Number(i.amount),
    gst_percent: Number(i.gstPercent),
    effective_from: i.effectiveFrom.toISOString().slice(0, 10),
    effective_to: i.effectiveTo ? i.effectiveTo.toISOString().slice(0, 10) : 'Open',
    version: i.version,
    status: i.status,
  }));

  return buildExcelBuffer('Hospital Price List', columns, rows);
}

export async function getPriceImportTemplate() {
  const columns = [
    { header: 'Item Code', key: 'item_code', width: 15 },
    { header: 'Item Name', key: 'name', width: 30 },
    { header: 'Price Type', key: 'price_type', width: 20 },
    { header: 'Department Code', key: 'department_code', width: 20 },
    { header: 'Party Code', key: 'party_code', width: 15 },
    { header: 'Bed Type Code', key: 'bed_type_code', width: 15 },
    { header: 'Amount', key: 'amount', width: 15 },
    { header: 'GST Percent', key: 'gst_percent', width: 12 },
    { header: 'Effective From (YYYY-MM-DD)', key: 'effective_from', width: 25 },
  ];

  const sampleRows = [
    {
      item_code: 'OPD-GEN-01',
      name: 'General OPD Consultation',
      price_type: 'consultation',
      department_code: 'GEN-MED',
      party_code: '',
      bed_type_code: '',
      amount: 500,
      gst_percent: 0,
      effective_from: '2026-10-01',
    },
    {
      item_code: 'LAB-CBC-01',
      name: 'Complete Blood Count (CBC)',
      price_type: 'lab_test',
      department_code: 'PATH',
      party_code: '',
      bed_type_code: '',
      amount: 350,
      gst_percent: 0,
      effective_from: '2026-10-01',
    },
  ];

  return buildExcelBuffer('Price Import Template', columns, sampleRows);
}

export async function importPriceItems(hospitalId: string, buffer: Buffer, actorId: string) {
  const rows = await parseExcelBuffer(buffer);

  const [departments, parties] = await Promise.all([
    prisma.department.findMany({ where: { hospitalId }, select: { id: true, code: true } }),
    prisma.party.findMany({ where: { hospitalId }, select: { id: true, code: true } }),
  ]);

  const deptMap = new Map(departments.map((d) => [d.code.toUpperCase(), d.id]));
  const partyMap = new Map(parties.map((p) => [p.code.toUpperCase(), p.id]));

  const validRowsList: any[] = [];
  const errorsList: Array<{ row: number; reason: string }> = [];

  for (let idx = 0; idx < rows.length; idx++) {
    const row = rows[idx];
    const rowNum = idx + 2;

    const itemCode = String(row.item_code || '').trim().toUpperCase();
    const name = String(row.name || row.item_name || '').trim();
    const priceType = String(row.price_type || '').trim().toLowerCase();
    const amount = Number(row.amount);
    const effectiveFromStr = String(row.effective_from || '').trim();

    if (!itemCode || !name || !priceType) {
      errorsList.push({ row: rowNum, reason: 'Missing item_code, name or price_type' });
      continue;
    }

    if (isNaN(amount) || amount < 0) {
      errorsList.push({ row: rowNum, reason: `Invalid amount: ${row.amount}` });
      continue;
    }

    if (!effectiveFromStr || isNaN(Date.parse(effectiveFromStr))) {
      errorsList.push({ row: rowNum, reason: 'Invalid or missing effective_from date' });
      continue;
    }

    const deptCode = String(row.department_code || '').trim().toUpperCase();
    const partyCode = String(row.party_code || '').trim().toUpperCase();

    const departmentId = deptCode ? deptMap.get(deptCode) ?? null : null;
    const partyId = partyCode ? partyMap.get(partyCode) ?? null : null;

    validRowsList.push({
      itemCode,
      name,
      priceType,
      amount,
      gstPercent: Number(row.gst_percent || 0),
      departmentId,
      partyId,
      bedTypeCode: row.bed_type_code ? String(row.bed_type_code).trim() : null,
      effectiveFrom: effectiveFromStr.slice(0, 10),
    });
  }

  return {
    totalRows: rows.length,
    validRows: validRowsList.length,
    failedRows: errorsList.length,
    errors: errorsList.slice(0, 20),
    preview: validRowsList.slice(0, 10),
    validRowsData: validRowsList,
  };
}

export async function confirmImportPriceItems(
  hospitalId: string,
  items: Array<{
    itemCode: string;
    name: string;
    priceType: string;
    amount: number;
    gstPercent?: number;
    departmentId?: string | null;
    partyId?: string | null;
    bedTypeCode?: string | null;
    effectiveFrom: string;
  }>,
  actorId: string,
) {
  let createdCount = 0;

  for (const item of items) {
    await createPriceItem(hospitalId, item, actorId);
    createdCount++;
  }

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.price_items.imported',
    module: 'pricing',
    newValues: { count: createdCount },
  });

  return { importedCount: createdCount };
}

// ─── Pricing Rules ──────────────────────────────────────────────────────────

export async function listPricingRules(
  hospitalId: string,
  query: { ruleType?: string; subjectType?: string; status?: string },
) {
  const where: any = {
    hospitalId,
    ruleType: query.ruleType
      ? query.ruleType
      : { in: ['discount_limit', 'doctor_payout', 'referral_commission', 'pharmacy_pricing', 'attribution'] },
  };

  if (query.subjectType) where.subjectType = query.subjectType;
  if (query.status) where.status = query.status;

  return prisma.rule.findMany({
    where,
    orderBy: { createdAt: 'desc' },
  });
}

export async function createPricingRule(
  hospitalId: string,
  data: {
    ruleType: string;
    subjectType: string;
    subjectId?: string | null;
    params: Record<string, unknown>;
    effectiveFrom?: string;
    effectiveTo?: string | null;
  },
  actorId: string,
) {
  const rule = await prisma.rule.create({
    data: {
      hospitalId,
      ruleType: data.ruleType,
      subjectType: data.subjectType,
      subjectId: data.subjectId ?? null,
      params: data.params as object,
      effectiveFrom: data.effectiveFrom ? new Date(data.effectiveFrom) : new Date(),
      effectiveTo: data.effectiveTo ? new Date(data.effectiveTo) : null,
      status: 'active',
      createdBy: actorId,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.pricing_rule.created',
    module: 'pricing',
    entityId: rule.id,
    newValues: { ruleType: rule.ruleType, subjectType: rule.subjectType },
  });

  return rule;
}

export async function copyTariff(
  hospitalId: string,
  data: {
    sourcePartyId?: string | null;
    targetPartyId: string;
    percentageAdjustment?: number;
    effectiveFrom: string;
  },
  actorId: string,
) {
  const sourceItems = await prisma.priceItem.findMany({
    where: {
      hospitalId,
      partyId: data.sourcePartyId ?? null,
      status: 'active',
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: new Date(data.effectiveFrom) } }],
    },
  });

  const multiplier = 1 + (data.percentageAdjustment ?? 0) / 100;
  const createdItems = [];

  for (const item of sourceItems) {
    const adjustedAmount = Math.round(Number(item.amount) * multiplier * 100) / 100;
    const created = await createPriceItem(
      hospitalId,
      {
        priceType: item.priceType,
        itemCode: item.itemCode,
        name: item.name,
        departmentId: item.departmentId,
        doctorUserId: item.doctorUserId,
        bedTypeCode: item.bedTypeCode,
        partyId: data.targetPartyId,
        amount: adjustedAmount,
        gstPercent: Number(item.gstPercent),
        effectiveFrom: data.effectiveFrom,
      },
      actorId,
    );
    createdItems.push(created);
  }

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.tariff.copied',
    module: 'pricing',
    newValues: {
      sourcePartyId: data.sourcePartyId ?? 'cash',
      targetPartyId: data.targetPartyId,
      count: createdItems.length,
      percentageAdjustment: data.percentageAdjustment ?? 0,
    },
  });

  return { copiedCount: createdItems.length, items: createdItems };
}
