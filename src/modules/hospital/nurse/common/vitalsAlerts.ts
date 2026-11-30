import { prisma } from '../../../../db/prisma';
import { createEscalatingAlert } from '../../clinical/escalation/escalation.service';
import { DEFAULT_VITAL_THRESHOLDS, VitalThresholds } from './clinicalSettings';

/**
 * Abnormal-value alerting shared by every chart that records vitals (ward vitals, OPD, ICU / NICU, partograph,
 * dialysis, recovery): readings outside hospital_settings 'clinical'.vital_thresholds, or a medium / high
 * early-warning score, raise one alert to the duty doctor (consultant notified) through the shared
 * escalation chain (PART C3).
 */

export { DEFAULT_VITAL_THRESHOLDS } from './clinicalSettings';
export type { VitalThresholds } from './clinicalSettings';

// Adult ranges for pulse, RR and BP do not apply to children; these thresholds are age-independent
const AGE_INDEPENDENT = ['spo2', 'temp', 'gcs', 'sugar', 'fetal_hr'];

export async function getVitalThresholds(hospitalId: string): Promise<VitalThresholds> {
  const row = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'clinical' } },
  });
  const configured = ((row?.value ?? {}) as Record<string, any>).vital_thresholds ?? {};
  return { ...DEFAULT_VITAL_THRESHOLDS, ...configured };
}

export interface VitalReading {
  obsType: string;
  valueNum: number | null | undefined;
  subType?: string | null;
}

export function findAbnormal(readings: VitalReading[], thresholds: VitalThresholds): string[] {
  const abnormal: string[] = [];
  for (const r of readings) {
    const t = thresholds[r.obsType];
    if (!t || r.valueNum === null || r.valueNum === undefined || Number.isNaN(r.valueNum)) continue;
    if ((t.min !== undefined && r.valueNum < t.min) || (t.max !== undefined && r.valueNum > t.max)) {
      abnormal.push(`${r.obsType} ${r.valueNum}`);
    }
  }
  return abnormal;
}

export interface VitalsAlertOptions {
  source: string;
  sourceId?: string;
  downtimeEntry?: boolean;
  level?: 1 | 2 | 3;
  /** Early-warning result of the set: medium / high risk alerts even when no single threshold is crossed */
  ews?: { score: number; riskLevel: 'low' | 'medium' | 'high'; system: string } | null;
  /** Patient under 16: only age-independent thresholds apply */
  paediatric?: boolean;
}

/**
 * Evaluates a set of readings and, when any is abnormal (or the early-warning risk is medium / high), creates one
 * escalating alert for the encounter. Downtime back-entries (paper charting entered later) are evaluated but
 * never alert: the event is past.
 */
export async function alertOnAbnormalVitals(
  hospitalId: string,
  encounterId: string,
  readings: VitalReading[],
  opts: VitalsAlertOptions = { source: 'vitals' },
): Promise<{ abnormal: string[]; alertId: string | null }> {
  let thresholds = await getVitalThresholds(hospitalId);
  if (opts.paediatric) {
    thresholds = Object.fromEntries(Object.entries(thresholds).filter(([k]) => AGE_INDEPENDENT.includes(k)));
  }
  const abnormal = findAbnormal(readings, thresholds);
  const ewsRisk = opts.ews && opts.ews.riskLevel !== 'low' ? opts.ews : null;
  if ((abnormal.length === 0 && !ewsRisk) || opts.downtimeEntry) return { abnormal, alertId: null };

  const reasons = [...abnormal];
  if (ewsRisk) reasons.unshift(`${ewsRisk.system} ${ewsRisk.score} (${ewsRisk.riskLevel} risk)`);
  // Abnormal vitals are urgent (level 2) whatever the score; level 3 is kept for code blue / death events
  const level = opts.level ?? 2;

  const alert = await createEscalatingAlert(hospitalId, {
    encounterId,
    alertType: 'vital_abnormal',
    level,
    message: `Abnormal ${opts.source} readings: ${reasons.join(', ')}`,
    window: 'abnormal_vitals',
    startRole: 'duty_doctor',
    alsoNotify: ['primary_consultant'],
    sourceType: opts.source,
    sourceId: opts.sourceId,
  });
  return { abnormal, alertId: alert.id };
}
