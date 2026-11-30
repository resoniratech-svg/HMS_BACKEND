import { LabParameterDefinition, LabParameterRange } from '../test-master/testMaster.schemas';

export interface ResolvedRangeResult {
  rangeLow: number | null;
  rangeHigh: number | null;
  rangeText: string | null;
  criticalLow: number | null;
  criticalHigh: number | null;
}

/**
 * Resolves the biological reference interval for a parameter based on:
 * - Patient gender ('all', 'male', 'female')
 * - Patient age in days at collection
 * - Pregnancy status (boolean)
 */
export function resolveParameterRange(
  parameter: LabParameterDefinition,
  patient: { gender: string; dob?: Date | null; isPregnant?: boolean },
  collectedAt: Date = new Date(),
): ResolvedRangeResult {
  const gender = (patient.gender || 'all').toLowerCase();
  const isPregnant = Boolean(patient.isPregnant);

  let ageInDays = 365 * 25; // Default ~25 years if DOB unknown
  if (patient.dob) {
    const diffMs = collectedAt.getTime() - new Date(patient.dob).getTime();
    ageInDays = Math.max(0, Math.floor(diffMs / (24 * 60 * 60 * 1000)));
  }

  let matchedRange: LabParameterRange | null = null;

  // Search ranges: pregnancy match first, then age + gender match, then generic
  for (const range of parameter.ranges || []) {
    if (isPregnant) {
      if (range.pregnant) {
        matchedRange = range;
        break;
      }
    } else if (range.pregnant) {
      // Do not assign pregnancy-specific ranges to non-pregnant patients
      continue;
    }

    const matchesGender = range.gender === 'all' || range.gender.toLowerCase() === gender;
    const matchesAge = ageInDays >= (range.age_from_days ?? 0) && ageInDays <= (range.age_to_days ?? 43800);

    if (matchesGender && matchesAge) {
      matchedRange = range;
      break;
    }
  }

  return {
    rangeLow: matchedRange?.low ?? null,
    rangeHigh: matchedRange?.high ?? null,
    rangeText: matchedRange?.text ?? (matchedRange?.low != null && matchedRange?.high != null ? `${matchedRange.low} - ${matchedRange.high}` : null),
    criticalLow: parameter.critical_low ?? null,
    criticalHigh: parameter.critical_high ?? null,
  };
}

export type ResultFlag = 'normal' | 'low' | 'high' | 'critical_low' | 'critical_high' | 'abnormal';

/**
 * Computes flag for a parameter result:
 * critical_low, critical_high, low, high, normal, abnormal
 */
export function computeResultFlag(
  valueNum: number | null,
  valueText: string | null,
  range: ResolvedRangeResult,
  resultType: string = 'number',
): { flag: ResultFlag; isCritical: boolean } {
  if (resultType === 'pos_neg') {
    const text = (valueText || '').trim().toLowerCase();
    const isNegative =
      text.includes('non-reactive') ||
      text.includes('nonreactive') ||
      text.includes('not detected') ||
      text.includes('negative') ||
      text === 'nr' ||
      text === 'neg';

    const isPositive =
      !isNegative &&
      (text.includes('positive') ||
        text.includes('reactive') ||
        text.includes('detected') ||
        text === 'pos' ||
        text === 'r');

    return {
      flag: isPositive ? 'abnormal' : 'normal',
      isCritical: false,
    };
  }

  if (valueNum == null) {
    return { flag: 'normal', isCritical: false };
  }

  // Check critical limits first
  if (range.criticalLow != null && valueNum <= range.criticalLow) {
    return { flag: 'critical_low', isCritical: true };
  }
  if (range.criticalHigh != null && valueNum >= range.criticalHigh) {
    return { flag: 'critical_high', isCritical: true };
  }

  // Check reference intervals
  if (range.rangeLow != null && valueNum < range.rangeLow) {
    return { flag: 'low', isCritical: false };
  }
  if (range.rangeHigh != null && valueNum > range.rangeHigh) {
    return { flag: 'high', isCritical: false };
  }

  return { flag: 'normal', isCritical: false };
}

/**
 * Delta Check (Rule 6):
 * Computes percentage change from previous verified value.
 * If |change| > delta_percent, delta_warning is true.
 */
export function checkDeltaWarning(
  currentValue: number | null,
  previousValue: number | null,
  deltaPercentThreshold: number | null,
): { deltaWarning: boolean; percentChange: number | null } {
  if (currentValue == null || previousValue == null || deltaPercentThreshold == null || deltaPercentThreshold <= 0) {
    return { deltaWarning: false, percentChange: null };
  }

  if (previousValue === 0) {
    return { deltaWarning: false, percentChange: null };
  }

  const change = Math.abs(currentValue - previousValue);
  const percentChange = (change / Math.abs(previousValue)) * 100;

  return {
    deltaWarning: percentChange > deltaPercentThreshold,
    percentChange: Math.round(percentChange * 10) / 10,
  };
}
