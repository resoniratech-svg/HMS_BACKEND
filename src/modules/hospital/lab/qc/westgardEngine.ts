export interface WestgardEvaluationResult {
  ruleResult: 'pass' | 'warning' | 'reject';
  rulesBroken: string[];
  zScore: number;
}

/**
 * Westgard Multi-Rule QC Engine:
 * Evaluates control run value against target mean and standard deviation (SD).
 * - 1-2s (Warning): Observation exceeds +/- 2 SD. Run may proceed with caution.
 * - 1-3s (Reject): Observation exceeds +/- 3 SD. Run rejected immediately.
 * - 2-2s (Reject): Two consecutive control runs exceed +2 SD or -2 SD.
 * - R-4s (Reject): Across-control levels or within-run range exceeds 4 SD.
 * - 4-1s (Reject): Four consecutive control runs exceed 1 SD in same direction.
 * - 10x (Reject): Ten consecutive control runs fall on the same side of the mean.
 */
export function evaluateWestgardRules(
  currentValue: number,
  targetMean: number,
  targetSd: number,
  previousZScores: number[] = [],
  otherLevelZScore?: number,
): WestgardEvaluationResult {
  if (targetSd <= 0) {
    return { ruleResult: 'pass', rulesBroken: [], zScore: 0 };
  }

  const zScore = (currentValue - targetMean) / targetSd;
  const absZ = Math.abs(zScore);
  const rulesBroken: string[] = [];
  let ruleResult: 'pass' | 'warning' | 'reject' = 'pass';

  // 1-3s rule check
  if (absZ >= 3.0) {
    rulesBroken.push('1-3s: Single control measurement exceeded 3 standard deviations');
    ruleResult = 'reject';
  }

  // 2-2s rule check (current and previous run both > +2 or both < -2)
  if (previousZScores.length > 0) {
    const prevZ = previousZScores[previousZScores.length - 1];
    if ((zScore >= 2.0 && prevZ >= 2.0) || (zScore <= -2.0 && prevZ <= -2.0)) {
      rulesBroken.push('2-2s: Two consecutive control runs exceeded 2 standard deviations in the same direction');
      ruleResult = 'reject';
    }
  }

  // R-4s rule check (across control levels within the same run exceeding 4 SD)
  if (otherLevelZScore != null && Math.abs(zScore - otherLevelZScore) >= 4.0) {
    rulesBroken.push('R-4s: Difference between control levels within run exceeded 4 standard deviations');
    ruleResult = 'reject';
  }

  // 4-1s rule check (four consecutive runs exceeding 1 SD in same direction)
  if (previousZScores.length >= 3) {
    const lastFour = [...previousZScores.slice(-3), zScore];
    if (lastFour.every((z) => z >= 1.0) || lastFour.every((z) => z <= -1.0)) {
      rulesBroken.push('4-1s: Four consecutive control runs exceeded 1 standard deviation on the same side of the mean');
      ruleResult = 'reject';
    }
  }

  // 10x rule check (ten consecutive runs on the same side of the mean)
  if (previousZScores.length >= 9) {
    const lastTen = [...previousZScores.slice(-9), zScore];
    if (lastTen.every((z) => z > 0) || lastTen.every((z) => z < 0)) {
      rulesBroken.push('10x: Ten consecutive control runs fell on the same side of the mean (systematic shift)');
      ruleResult = 'reject';
    }
  }

  // 1-2s warning rule check (only if not already rejected)
  if (ruleResult !== 'reject' && absZ >= 2.0) {
    rulesBroken.push('1-2s (Warning): Single control measurement exceeded 2 standard deviations');
    ruleResult = 'warning';
  }

  return {
    ruleResult,
    rulesBroken,
    zScore: Math.round(zScore * 100) / 100,
  };
}
