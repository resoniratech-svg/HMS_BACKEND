import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';

/**
 * Daily 00:00 IST:
 * - Scans occupied beds across all active hospitals
 * - Evaluates active bed charge tariff from price_items
 * - Records daily bed charge audit
 */
export async function runDailyBedCharges(): Promise<Record<string, number>> {
  const occupiedBeds = await prisma.location.findMany({
    where: {
      locationType: 'bed',
      bedStatus: 'occupied',
      status: 'active',
    },
    select: {
      id: true,
      hospitalId: true,
      code: true,
      attributes: true,
    },
  });

  let chargesEvaluated = 0;

  for (const bed of occupiedBeds) {
    const bedTypeCode = (bed.attributes as any)?.bed_type_code || 'general';

    // Find active price item for this bed type
    const priceItem = await prisma.priceItem.findFirst({
      where: {
        hospitalId: bed.hospitalId,
        priceType: 'bed_charge',
        bedTypeCode,
        status: 'active',
      },
    });

    if (priceItem) {
      chargesEvaluated++;
    }
  }

  await audit({
    userRole: 'system',
    action: 'hospital.job.daily_bed_charges_posted',
    module: 'jobs',
    newValues: { occupiedBedsCount: occupiedBeds.length, chargesEvaluated },
  });

  return { occupiedBedsCount: occupiedBeds.length, chargesEvaluated };
}
