import { prisma } from '../../../../db/prisma';

export interface SafetyAlert {
  type: 'allergy' | 'duplicate' | 'renal' | 'controlled';
  code: string;
  severity: 'critical' | 'warning' | 'info';
  message: string;
  drugName: string;
  drugCode?: string;
  matchedWith?: string;
  overridden?: boolean;
  overrideReason?: string;
}

export interface DrugSafetyCheckResult {
  safe: boolean;
  alerts: SafetyAlert[];
  blockingAlerts: SafetyAlert[];
}

export interface DrugSafetyCheckItem {
  drugCode?: string | null;
  name: string;
  composition?: string | null;
  controlledDrug?: boolean;
  dose?: string | null;
  overrides?: Array<{ code?: string; type?: string; reason: string }>;
}

/**
 * Common renally cleared drugs requiring dose adjustment in renal impairment.
 */
const RENALLY_CLEARED_KEYWORDS = [
  'vancomycin',
  'gentamicin',
  'amikacin',
  'metformin',
  'enoxaparin',
  'digoxin',
  'ciprofloxacin',
  'colistin',
  'lithium',
  'acyclovir',
  'atenolol',
  'gabapentin',
  'allopurinol',
];

/**
 * Evaluates comprehensive drug safety rules before prescribing.
 */
export async function evaluateDrugSafety(
  hospitalId: string,
  patientId: string,
  encounterId: string,
  items: DrugSafetyCheckItem[],
): Promise<DrugSafetyCheckResult> {
  const alerts: SafetyAlert[] = [];

  // 1. Fetch patient's active allergies
  const activeAllergies = await prisma.allergy.findMany({
    where: {
      hospitalId,
      patientId,
      status: 'active',
    },
  });

  // 2. Fetch patient's active medication orders
  const activeMedOrders = await prisma.medicationOrder.findMany({
    where: {
      hospitalId,
      patientId,
      status: { in: ['signed', 'active', 'verified'] },
      OR: [{ stopAt: null }, { stopAt: { gt: new Date() } }],
    },
    select: {
      id: true,
      name: true,
      drugCode: true,
      composition: true,
      status: true,
    },
  });

  // 3. Fetch latest renal observation (serum creatinine / eGFR)
  const renalObservation = await prisma.observation.findFirst({
    where: {
      hospitalId,
      patientId,
      obsType: { in: ['serum_creatinine', 'creatinine', 'egfr'] },
      status: 'valid',
    },
    orderBy: { recordedAt: 'desc' },
  });

  const isRenalImpaired =
    renalObservation &&
    ((renalObservation.obsType.includes('creatinine') &&
      renalObservation.valueNum !== null &&
      Number(renalObservation.valueNum) >= 1.6) ||
      (renalObservation.obsType === 'egfr' &&
        renalObservation.valueNum !== null &&
        Number(renalObservation.valueNum) < 60));

  for (const item of items) {
    const itemNameLower = item.name.toLowerCase();
    const itemCompLower = (item.composition || '').toLowerCase();
    const itemCode = item.drugCode || '';

    // Check 1: Allergy Clash
    for (const allergy of activeAllergies) {
      const substanceLower = allergy.substance.toLowerCase();
      const allergyCode = allergy.drugCode || '';

      const isAllergyMatch =
        (allergyCode && allergyCode === itemCode) ||
        itemNameLower.includes(substanceLower) ||
        substanceLower.includes(itemNameLower) ||
        (itemCompLower && itemCompLower.includes(substanceLower));

      if (isAllergyMatch) {
        // Check if doctor supplied an override
        const override = item.overrides?.find(
          (o) =>
            o.type === 'allergy' ||
            o.code === 'ALLERGY_CLASH' ||
            (o.code && (o.code === allergyCode || o.code === allergy.substance)),
        );

        alerts.push({
          type: 'allergy',
          code: 'ALLERGY_CLASH',
          severity: 'critical',
          message: `Allergy clash: Patient has a documented allergy to "${allergy.substance}" (Reaction: ${allergy.reaction || 'severe reaction'}, Severity: ${allergy.severity}). Prescribing is blocked without explicit clinical override.`,
          drugName: item.name,
          drugCode: item.drugCode || undefined,
          matchedWith: allergy.substance,
          overridden: Boolean(override?.reason),
          overrideReason: override?.reason,
        });
      }
    }

    // Check 2: Duplicate Therapy
    for (const activeOrder of activeMedOrders) {
      const activeNameLower = activeOrder.name.toLowerCase();
      const activeCompLower = (activeOrder.composition || '').toLowerCase();

      const isDuplicate =
        (itemCode && activeOrder.drugCode && itemCode === activeOrder.drugCode) ||
        itemNameLower === activeNameLower ||
        (itemCompLower && activeCompLower && itemCompLower === activeCompLower);

      if (isDuplicate) {
        const override = item.overrides?.find(
          (o) => o.type === 'duplicate' || o.code === 'DUPLICATE_THERAPY',
        );

        alerts.push({
          type: 'duplicate',
          code: 'DUPLICATE_THERAPY',
          severity: 'warning',
          message: `Duplicate therapy detected: "${activeOrder.name}" is already currently active on this patient.`,
          drugName: item.name,
          drugCode: item.drugCode || undefined,
          matchedWith: activeOrder.name,
          overridden: Boolean(override?.reason),
          overrideReason: override?.reason,
        });
      }
    }

    // Check 3: Renal Dose Advisory
    if (isRenalImpaired) {
      const matchesRenalDrug = RENALLY_CLEARED_KEYWORDS.some(
        (kw) => itemNameLower.includes(kw) || itemCompLower.includes(kw),
      );

      if (matchesRenalDrug) {
        const override = item.overrides?.find(
          (o) => o.type === 'renal' || o.code === 'RENAL_DOSE_ADVISORY',
        );

        alerts.push({
          type: 'renal',
          code: 'RENAL_DOSE_ADVISORY',
          severity: 'warning',
          message: `Renal dosing alert: Patient has elevated creatinine or reduced eGFR (${renalObservation?.valueNum} ${renalObservation?.unit || ''}). Verify dosage and renal clearance intervals for "${item.name}".`,
          drugName: item.name,
          drugCode: item.drugCode || undefined,
          matchedWith: `${renalObservation?.obsType}: ${renalObservation?.valueNum}`,
          overridden: Boolean(override?.reason),
          overrideReason: override?.reason,
        });
      }
    }

    // Check 4: Controlled Drug Warning
    if (item.controlledDrug) {
      alerts.push({
        type: 'controlled',
        code: 'SCHEDULED_DRUG',
        severity: 'info',
        message: `Controlled / Scheduled substance: "${item.name}" requires statutory double-witness register entry and strict storage auditing.`,
        drugName: item.name,
        drugCode: item.drugCode || undefined,
        overridden: true, // info severity never blocks
      });
    }
  }

  // Critical alerts that have NOT been overridden block the prescription
  const blockingAlerts = alerts.filter(
    (a) => a.severity === 'critical' && (!a.overridden || !a.overrideReason),
  );

  return {
    safe: blockingAlerts.length === 0,
    alerts,
    blockingAlerts,
  };
}
