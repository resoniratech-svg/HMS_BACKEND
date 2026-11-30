import { Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';

/**
 * Daily 23:55 IST:
 * - Snapshots midnight bed census and daily activity into hospital_settings
 */
export async function runDailyCensusAndRevenue(): Promise<Record<string, number>> {
  const hospitals = await prisma.hospital.findMany({
    where: { status: 'active' },
    select: { id: true },
  });

  const todayStr = new Date().toISOString().slice(0, 10);
  let hospitalsSnapshotted = 0;

  for (const h of hospitals) {
    const beds = await prisma.location.groupBy({
      by: ['bedStatus'],
      where: { hospitalId: h.id, locationType: 'bed' },
      _count: { id: true },
    });

    const totalBeds = beds.reduce((s, b) => s + b._count.id, 0);
    const occupied = beds.find((b) => b.bedStatus === 'occupied')?._count.id || 0;

    const snapshot = {
      date: todayStr,
      midnightCensus: {
        totalBeds,
        occupiedBeds: occupied,
        occupancyPercent: totalBeds > 0 ? Math.round((occupied / totalBeds) * 100) : 0,
        distribution: beds.map((b) => ({ status: b.bedStatus, count: b._count.id })),
      },
      snapshottedAt: new Date().toISOString(),
    };

    const setting = await prisma.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId: h.id, section: 'live_tracking' } },
    });
    const currentData = (setting?.value as any) || {};
    const snapshots = Array.isArray(currentData.history) ? currentData.history : [];

    const updatedData = {
      ...currentData,
      latest: snapshot,
      history: [snapshot, ...snapshots.slice(0, 30)], // Keep last 30 days
    };

    await prisma.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId: h.id, section: 'live_tracking' } },
      create: {
        hospitalId: h.id,
        section: 'live_tracking',
        value: updatedData as Prisma.InputJsonValue,
      },
      update: {
        value: updatedData as Prisma.InputJsonValue,
      },
    });

    hospitalsSnapshotted++;
  }

  await audit({
    userRole: 'system',
    action: 'hospital.job.daily_census_snapshotted',
    module: 'jobs',
    newValues: { hospitalsSnapshotted },
  });

  return { hospitalsSnapshotted };
}
