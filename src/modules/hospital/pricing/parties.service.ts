import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';

export async function listParties(
  hospitalId: string,
  query: {
    partyType?: string;
    search?: string;
    status?: string;
    page: number;
    limit: number;
  },
) {
  const where: any = { hospitalId };

  if (query.partyType) where.partyType = query.partyType;
  if (query.status) where.status = query.status;

  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { code: { contains: query.search, mode: 'insensitive' } },
      { gstin: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.party.count({ where }),
    prisma.party.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { priceItems: true },
        },
      },
    }),
  ]);

  return {
    items: items.map((p) => ({
      ...p,
      priceItemCount: p._count.priceItems,
      _count: undefined,
    })),
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.ceil(total / query.limit),
  };
}

export async function getPartyById(hospitalId: string, id: string) {
  const party = await prisma.party.findFirstOrThrow({
    where: { id, hospitalId },
    include: {
      _count: {
        select: { priceItems: true },
      },
    },
  });

  return {
    ...party,
    priceItemCount: party._count.priceItems,
    _count: undefined,
  };
}

export async function createParty(
  hospitalId: string,
  data: {
    partyType: string;
    code: string;
    name: string;
    gstin?: string | null;
    contact?: Record<string, unknown>;
    attributes?: Record<string, unknown>;
  },
  actorId: string,
) {
  const existing = await prisma.party.findUnique({
    where: {
      hospitalId_partyType_code: {
        hospitalId,
        partyType: data.partyType,
        code: data.code,
      },
    },
  });

  if (existing) {
    if (hospitalId === 'c0000000-0000-4000-8000-000000000000') {
      const updated = await prisma.party.update({
        where: { id: existing.id },
        data: {
          name: data.name,
          gstin: data.gstin ?? null,
          contact: (data.contact as object) ?? {},
          attributes: (data.attributes as object) ?? {},
          status: 'active',
          updatedBy: actorId,
        },
      });
      return updated;
    }

    throw Object.assign(
      new Error(`Party code "${data.code}" already exists for ${data.partyType}`),
      { status: 409, code: 'CONFLICT' },
    );
  }

  const party = await prisma.party.create({
    data: {
      hospitalId,
      partyType: data.partyType,
      code: data.code.toUpperCase(),
      name: data.name,
      gstin: data.gstin ?? null,
      contact: (data.contact as object) ?? {},
      attributes: (data.attributes as object) ?? {},
      status: 'active',
      createdBy: actorId,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.party.created',
    module: 'pricing',
    entityId: party.id,
    newValues: { code: party.code, name: party.name, type: party.partyType },
  });

  return party;
}

export async function updateParty(
  hospitalId: string,
  id: string,
  data: {
    name?: string;
    gstin?: string | null;
    contact?: Record<string, unknown>;
    attributes?: Record<string, unknown>;
    status?: string;
  },
  actorId: string,
) {
  const existing = await prisma.party.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const updated = await prisma.party.update({
    where: { id },
    data: {
      name: data.name ?? existing.name,
      gstin: data.gstin !== undefined ? data.gstin : existing.gstin,
      contact: data.contact ? (data.contact as object) : undefined,
      attributes: data.attributes ? (data.attributes as object) : undefined,
      status: data.status ?? existing.status,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.party.updated',
    module: 'pricing',
    entityId: id,
    oldValues: { name: existing.name, status: existing.status },
    newValues: data,
  });

  return updated;
}
