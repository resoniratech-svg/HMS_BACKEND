import { prisma } from '../../../../db/prisma';

export async function recordLastViewed(hospitalId: string, userId: string, encounterId: string) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    select: { id: true },
  });

  const now = new Date();

  return prisma.lastViewed.upsert({
    where: {
      userId_encounterId: {
        userId,
        encounterId: encounter.id,
      },
    },
    update: {
      viewedAt: now,
    },
    create: {
      hospitalId,
      userId,
      encounterId: encounter.id,
      viewedAt: now,
    },
  });
}

export async function getLastViewedMap(hospitalId: string, userId: string, encounterIds: string[]) {
  if (encounterIds.length === 0) return new Map<string, Date>();

  const records = await prisma.lastViewed.findMany({
    where: {
      hospitalId,
      userId,
      encounterId: { in: encounterIds },
    },
    select: { encounterId: true, viewedAt: true },
  });

  const map = new Map<string, Date>();
  for (const r of records) {
    map.set(r.encounterId, r.viewedAt);
  }
  return map;
}
