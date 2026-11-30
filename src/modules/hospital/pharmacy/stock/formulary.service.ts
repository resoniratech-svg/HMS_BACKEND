import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';

export interface CreateFormularyDrugInput {
  masterCode?: string; // If importing from global drug master
  code?: string;
  name?: string;
  generic: string;
  composition: string;
  brand: string;
  manufacturer: string;
  strength: string;
  dosageForm: string;
  pack?: Record<string, any>;
  schedule?: 'H' | 'H1' | 'X' | 'G' | 'S' | 'OTC' | 'none';
  hsn?: string;
  gstPercent?: number;
  reorderLevel?: number;
  minStock?: number;
  maxStock?: number;
  rack?: string;
  substitutes?: string[];
  highAlert?: boolean;
  controlled?: boolean;
  otcAllowed?: boolean;
  barcode?: string;
  localReason?: string; // Required if not from global drug master
}

export interface UpdateFormularyDrugInput {
  name?: string;
  brand?: string;
  reorderLevel?: number;
  minStock?: number;
  maxStock?: number;
  rack?: string;
  substitutes?: string[];
  highAlert?: boolean;
  controlled?: boolean;
  otcAllowed?: boolean;
  barcode?: string;
  schedule?: 'H' | 'H1' | 'X' | 'G' | 'S' | 'OTC' | 'none';
  gstPercent?: number;
  hsn?: string;
  status?: 'active' | 'inactive';
}

/**
 * Lists items in the hospital drug formulary.
 */
export async function getFormulary(
  hospitalId: string,
  query: {
    search?: string;
    schedule?: string;
    highAlert?: boolean;
    controlled?: boolean;
    otcAllowed?: boolean;
    status?: string;
    page?: number;
    limit?: number;
  },
) {
  const page = query.page ?? 1;
  const limit = Math.min(query.limit ?? 50, 100);
  const skip = (page - 1) * limit;

  const where: any = {
    hospitalId,
    itemType: 'drug',
  };

  if (query.status && query.status !== 'all') {
    where.status = query.status;
  }

  if (query.search) {
    where.OR = [
      { name: { contains: query.search.trim(), mode: 'insensitive' } },
      { code: { contains: query.search.trim(), mode: 'insensitive' } },
      { attributes: { path: ['brand'], string_contains: query.search.trim() } },
      { attributes: { path: ['generic'], string_contains: query.search.trim() } },
      { attributes: { path: ['composition'], string_contains: query.search.trim() } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.item.count({ where }),
    prisma.item.findMany({
      where,
      skip,
      take: limit,
      orderBy: { name: 'asc' },
    }),
  ]);

  // Filter in memory for json attributes if specified
  let filtered = items;
  if (query.schedule) {
    filtered = filtered.filter((i) => ((i.attributes as any)?.schedule ?? '').toUpperCase() === query.schedule!.toUpperCase());
  }
  if (query.highAlert !== undefined) {
    filtered = filtered.filter((i) => !!(i.attributes as any)?.high_alert === query.highAlert);
  }
  if (query.controlled !== undefined) {
    filtered = filtered.filter((i) => !!(i.attributes as any)?.controlled === query.controlled);
  }
  if (query.otcAllowed !== undefined) {
    filtered = filtered.filter((i) => !!(i.attributes as any)?.otc_allowed === query.otcAllowed);
  }

  return {
    items: filtered.map((i) => {
      const attr = (i.attributes as Record<string, any>) ?? {};
      return {
        id: i.id,
        code: i.code,
        name: i.name,
        category: i.category,
        unit: i.unit,
        pack: i.pack,
        hsn: i.hsn,
        gstPercent: Number(i.gstPercent),
        reorderLevel: Number(i.reorderLevel),
        minStock: Number(i.minStock),
        maxStock: i.maxStock ? Number(i.maxStock) : null,
        status: i.status,
        brand: attr.brand ?? null,
        generic: attr.generic ?? null,
        composition: attr.composition ?? null,
        manufacturer: attr.manufacturer ?? null,
        strength: attr.strength ?? null,
        dosageForm: attr.dosage_form ?? null,
        schedule: attr.schedule ?? 'none',
        rack: attr.rack ?? null,
        substitutes: attr.substitutes ?? [],
        highAlert: attr.high_alert ?? false,
        controlled: attr.controlled ?? false,
        otcAllowed: attr.otc_allowed ?? false,
        barcode: attr.barcode ?? null,
        masterCode: attr.master_code ?? null,
        localReason: attr.local_reason ?? null,
      };
    }),
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

const isValidUuid = (val?: string | null) =>
  typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

/**
 * Adds an item to the hospital drug formulary.
 */
export async function addToFormulary(
  hospitalId: string,
  input: CreateFormularyDrugInput,
  actorId: string,
) {
  let masterItem: any = null;
  if (input.masterCode) {
    masterItem = await prisma.masterItem.findFirst({
      where: { code: input.masterCode, masterType: 'drug' },
    });
  } else if (!input.localReason) {
    throw Object.assign(
      new Error('Local formulary additions require a valid clinical justification in localReason.'),
      { status: 400, code: 'LOCAL_REASON_REQUIRED' },
    );
  }

  const code = input.code || input.masterCode || `DRG-${Date.now().toString().slice(-6)}`;
  const name = input.name || `${input.brand} (${input.composition})`;

  // Check code conflict
  const existing = await prisma.item.findUnique({
    where: { hospitalId_code: { hospitalId, code } },
  });
  if (existing) {
    throw Object.assign(new Error(`Item with code "${code}" already exists in the catalog`), {
      status: 409,
      code: 'DUPLICATE_ITEM_CODE',
    });
  }

  const attributes = {
    brand: input.brand,
    generic: input.generic,
    composition: input.composition,
    manufacturer: input.manufacturer,
    strength: input.strength,
    dosage_form: input.dosageForm,
    schedule: input.schedule ?? 'none',
    rack: input.rack ?? null,
    substitutes: input.substitutes ?? [],
    high_alert: input.highAlert ?? false,
    controlled: input.controlled ?? false,
    otc_allowed: input.otcAllowed ?? (input.schedule === 'OTC' || input.schedule === 'S'),
    barcode: input.barcode ?? null,
    master_code: input.masterCode ?? null,
    local_reason: input.localReason ?? null,
  };

  const item = await prisma.item.create({
    data: {
      hospitalId,
      itemType: 'drug',
      code,
      name,
      category: 'Pharmaceuticals',
      unit: input.dosageForm || 'Unit',
      pack: (input.pack ?? {}) as Prisma.InputJsonValue,
      hsn: input.hsn ?? null,
      gstPercent: new Prisma.Decimal(input.gstPercent ?? 12),
      reorderLevel: new Prisma.Decimal(input.reorderLevel ?? 10),
      minStock: new Prisma.Decimal(input.minStock ?? 5),
      maxStock: input.maxStock ? new Prisma.Decimal(input.maxStock) : null,
      batchTracked: true,
      expiryTracked: true,
      attributes: attributes as Prisma.InputJsonValue,
      status: 'active',
      createdBy: isValidUuid(actorId) ? actorId : null,
      updatedBy: isValidUuid(actorId) ? actorId : null,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'pharmacy.formulary.item_created',
    module: 'pharmacy',
    entityId: item.id,
    newValues: { code: item.code, name: item.name, brand: input.brand, composition: input.composition },
  });

  return item;
}

/**
 * Updates a formulary drug's parameters (rack, reorder level, substitutes, flags).
 */
export async function updateFormularyItem(
  hospitalId: string,
  itemId: string,
  input: UpdateFormularyDrugInput,
  actorId: string,
) {
  const item = await prisma.item.findFirstOrThrow({
    where: { id: itemId, hospitalId, itemType: 'drug' },
  });

  const currentAttr = (item.attributes as Record<string, any>) ?? {};
  const newAttr = {
    ...currentAttr,
    ...(input.brand !== undefined && { brand: input.brand }),
    ...(input.rack !== undefined && { rack: input.rack }),
    ...(input.substitutes !== undefined && { substitutes: input.substitutes }),
    ...(input.highAlert !== undefined && { high_alert: input.highAlert }),
    ...(input.controlled !== undefined && { controlled: input.controlled }),
    ...(input.otcAllowed !== undefined && { otc_allowed: input.otcAllowed }),
    ...(input.barcode !== undefined && { barcode: input.barcode }),
    ...(input.schedule !== undefined && { schedule: input.schedule }),
  };

  const updated = await prisma.item.update({
    where: { id: item.id },
    data: {
      ...(input.name !== undefined && { name: input.name }),
      ...(input.reorderLevel !== undefined && { reorderLevel: new Prisma.Decimal(input.reorderLevel) }),
      ...(input.minStock !== undefined && { minStock: new Prisma.Decimal(input.minStock) }),
      ...(input.maxStock !== undefined && {
        maxStock: input.maxStock !== null ? new Prisma.Decimal(input.maxStock) : null,
      }),
      ...(input.gstPercent !== undefined && { gstPercent: new Prisma.Decimal(input.gstPercent) }),
      ...(input.hsn !== undefined && { hsn: input.hsn }),
      ...(input.status !== undefined && { status: input.status }),
      attributes: newAttr as Prisma.InputJsonValue,
      updatedBy: isValidUuid(actorId) ? actorId : null,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'pharmacy.formulary.item_updated',
    module: 'pharmacy',
    entityId: item.id,
    oldValues: { attributes: currentAttr },
    newValues: { attributes: newAttr },
  });

  return updated;
}
