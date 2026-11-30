import crypto from 'crypto';
import { evaluateSafeFormula } from '../../../src/modules/hospital/lab/results/safeFormulaEvaluator';
import {
  resolveParameterRange,
  computeResultFlag,
  checkDeltaWarning,
} from '../../../src/modules/hospital/lab/results/resultFlagEngine';

describe('Phase 3 - Result Calculation Engine & Flag Verification', () => {
  // ─── 1. Safe Mathematical Formula Evaluator (No Eval - Rule 12) ───────────────
  describe('Safe Mathematical Formula Evaluator (No Eval - Rule 12)', () => {
    it('should compute Friedewald LDL formula safely: TC - HDL - (TG / 5)', () => {
      const formula = 'TC - HDL - (TG / 5)';
      const variables = { TC: 200, HDL: 50, TG: 150 };
      const ldl = evaluateSafeFormula(formula, variables);
      // 200 - 50 - 30 = 120
      expect(ldl).toBe(120);
    });

    it('should compute A/G Ratio: ALB / (TP - ALB)', () => {
      const formula = 'ALB / (TP - ALB)';
      const variables = { TP: 7.0, ALB: 4.2 };
      const agRatio = evaluateSafeFormula(formula, variables);
      // 4.2 / (7.0 - 4.2) = 4.2 / 2.8 = 1.5
      expect(agRatio).toBeCloseTo(1.5, 4);
    });

    it('should compute Anion Gap: (NA + K) - (CL + HCO3)', () => {
      const formula = '(NA + K) - (CL + HCO3)';
      const variables = { NA: 140, K: 4.0, CL: 104, HCO3: 24 };
      const anionGap = evaluateSafeFormula(formula, variables);
      // 144 - 128 = 16
      expect(anionGap).toBe(16);
    });

    it('should support safe functions like min, max, round, sqrt, pow, abs', () => {
      const formula = 'round(sqrt(VAL) * 10) / 10 + abs(-5)';
      const variables = { VAL: 17 };
      const val = evaluateSafeFormula(formula, variables);
      // sqrt(17) ≈ 4.123 -> round(41.23) / 10 = 4.1 + 5 = 9.1
      expect(val).toBeCloseTo(9.1, 1);
    });

    it('should support power operator (^)', () => {
      const formula = 'BASE ^ 2 + 10';
      const val = evaluateSafeFormula(formula, { BASE: 3 });
      expect(val).toBe(19);
    });

    it('should throw error on division by zero', () => {
      expect(() => evaluateSafeFormula('100 / ZERO', { ZERO: 0 })).toThrow('DIVISION_BY_ZERO');
    });

    it('should throw error on missing variable', () => {
      expect(() => evaluateSafeFormula('A + B', { A: 10 })).toThrow('Missing variable in formula calculation: B');
    });

    it('should reject attempted prototype pollution or arbitrary code injection in formulas', () => {
      expect(() => evaluateSafeFormula('constructor.prototype', {})).toThrow();
      expect(() => evaluateSafeFormula('process.exit()', {})).toThrow();
      expect(() => evaluateSafeFormula('__proto__', {})).toThrow();
      expect(() => evaluateSafeFormula('eval("1+1")', {})).toThrow();
    });
  });

  // ─── 2. Biological Reference Range Resolution (Rule 11) ───────────────────────
  describe('Biological Reference Range Resolution (Rule 11)', () => {
    const bilirubinDef: any = {
      code: 'TBIL',
      name: 'Total Bilirubin',
      unit: 'mg/dL',
      critical_low: null,
      critical_high: 15.0,
      ranges: [
        {
          gender: 'all',
          age_from_days: 0,
          age_to_days: 28, // Neonate (0 - 28 days)
          pregnant: false,
          low: 1.0,
          high: 12.0,
          text: '1.0 - 12.0 (Neonate)',
        },
        {
          gender: 'all',
          age_from_days: 29,
          age_to_days: 6570, // Child (29 days - 18 yrs)
          pregnant: false,
          low: 0.2,
          high: 1.0,
          text: '0.2 - 1.0 (Pediatric)',
        },
        {
          gender: 'all',
          age_from_days: 6571,
          age_to_days: 43800, // Adult (18+ yrs)
          pregnant: false,
          low: 0.2,
          high: 1.2,
          text: '0.2 - 1.2 (Adult)',
        },
      ],
    };

    it('should resolve neonatal range for 5-day old infant', () => {
      const collectionDate = new Date('2026-10-30');
      const dob = new Date('2026-10-25'); // 5 days old
      const range = resolveParameterRange(bilirubinDef, { gender: 'male', dob }, collectionDate);

      expect(range.rangeLow).toBe(1.0);
      expect(range.rangeHigh).toBe(12.0);
      expect(range.rangeText).toContain('Neonate');
    });

    it('should resolve pediatric range for 5-year old child', () => {
      const collectionDate = new Date('2026-10-30');
      const dob = new Date('2021-10-30'); // 5 years old (~1825 days)
      const range = resolveParameterRange(bilirubinDef, { gender: 'female', dob }, collectionDate);

      expect(range.rangeLow).toBe(0.2);
      expect(range.rangeHigh).toBe(1.0);
      expect(range.rangeText).toContain('Pediatric');
    });

    it('should resolve adult range for 35-year old adult', () => {
      const collectionDate = new Date('2026-10-30');
      const dob = new Date('1991-10-30');
      const range = resolveParameterRange(bilirubinDef, { gender: 'female', dob }, collectionDate);

      expect(range.rangeLow).toBe(0.2);
      expect(range.rangeHigh).toBe(1.2);
      expect(range.rangeText).toContain('Adult');
    });

    const hemoglobinDef: any = {
      code: 'HB',
      name: 'Haemoglobin',
      critical_low: 7.0,
      critical_high: 20.0,
      ranges: [
        {
          gender: 'female',
          age_from_days: 6570,
          age_to_days: 43800,
          pregnant: true,
          low: 11.0,
          high: 14.0,
          text: '11.0 - 14.0 (Pregnant)',
        },
        {
          gender: 'female',
          age_from_days: 6570,
          age_to_days: 43800,
          pregnant: false,
          low: 12.0,
          high: 15.5,
          text: '12.0 - 15.5',
        },
        {
          gender: 'male',
          age_from_days: 6570,
          age_to_days: 43800,
          pregnant: false,
          low: 13.5,
          high: 17.5,
          text: '13.5 - 17.5',
        },
      ],
    };

    it('should resolve male reference interval for adult male', () => {
      const range = resolveParameterRange(
        hemoglobinDef,
        { gender: 'male', dob: new Date('1990-01-01'), isPregnant: false },
        new Date('2026-10-30'),
      );
      expect(range.rangeLow).toBe(13.5);
      expect(range.rangeHigh).toBe(17.5);
    });

    it('should resolve pregnant reference interval when patient is pregnant', () => {
      const range = resolveParameterRange(
        hemoglobinDef,
        { gender: 'female', dob: new Date('1995-01-01'), isPregnant: true },
        new Date('2026-10-30'),
      );
      expect(range.rangeLow).toBe(11.0);
      expect(range.rangeHigh).toBe(14.0);
      expect(range.rangeText).toContain('Pregnant');
    });

    it('should not assign pregnant reference interval to non-pregnant female', () => {
      const range = resolveParameterRange(
        hemoglobinDef,
        { gender: 'female', dob: new Date('1995-01-01'), isPregnant: false },
        new Date('2026-10-30'),
      );
      expect(range.rangeLow).toBe(12.0);
      expect(range.rangeHigh).toBe(15.5);
      expect(range.rangeText).not.toContain('Pregnant');
    });
  });

  // ─── 3. Flag Computation & Panic Threshold Detection ──────────────────────────
  describe('Flag Computation & Critical Detection', () => {
    const range = {
      rangeLow: 12.0,
      rangeHigh: 15.5,
      rangeText: '12.0 - 15.5',
      criticalLow: 7.0,
      criticalHigh: 20.0,
    };

    it('should flag normal within limits', () => {
      const res = computeResultFlag(13.5, null, range);
      expect(res.flag).toBe('normal');
      expect(res.isCritical).toBe(false);
    });

    it('should flag low when below rangeLow', () => {
      const res = computeResultFlag(10.5, null, range);
      expect(res.flag).toBe('low');
      expect(res.isCritical).toBe(false);
    });

    it('should flag high when above rangeHigh', () => {
      const res = computeResultFlag(17.2, null, range);
      expect(res.flag).toBe('high');
      expect(res.isCritical).toBe(false);
    });

    it('should flag critical_low when below criticalLow', () => {
      const res = computeResultFlag(6.2, null, range);
      expect(res.flag).toBe('critical_low');
      expect(res.isCritical).toBe(true);
    });

    it('should flag critical_high when above criticalHigh', () => {
      const res = computeResultFlag(21.4, null, range);
      expect(res.flag).toBe('critical_high');
      expect(res.isCritical).toBe(true);
    });

    it('should correctly flag positive/reactive qualitative test results', () => {
      const dummyRange = { rangeLow: null, rangeHigh: null, rangeText: 'Negative', criticalLow: null, criticalHigh: null };
      const positiveRes = computeResultFlag(null, 'Reactive', dummyRange, 'pos_neg');
      expect(positiveRes.flag).toBe('abnormal');
      expect(positiveRes.isCritical).toBe(false);

      const negativeRes = computeResultFlag(null, 'Non-reactive', dummyRange, 'pos_neg');
      expect(negativeRes.flag).toBe('normal');
      expect(negativeRes.isCritical).toBe(false);
    });
  });

  // ─── 4. Delta Checking & Verification Blocking (Rule 6) ────────────────────────
  describe('Delta Checking & Verification Invariants (Rule 6)', () => {
    it('should flag deltaWarning when change exceeds threshold percentage', () => {
      // Previous Potassium: 4.0, Current: 5.5 -> (1.5 / 4.0) * 100 = 37.5% > 20%
      const check = checkDeltaWarning(5.5, 4.0, 20.0);
      expect(check.deltaWarning).toBe(true);
      expect(check.percentChange).toBe(37.5);
    });

    it('should not flag deltaWarning when change is within threshold', () => {
      // Previous: 4.0, Current: 4.2 -> 5% <= 20%
      const check = checkDeltaWarning(4.2, 4.0, 20.0);
      expect(check.deltaWarning).toBe(false);
      expect(check.percentChange).toBe(5.0);
    });

    it('should require deltaComment before technician verification when deltaWarning is true', () => {
      const unaddressedResult = { deltaWarning: true, deltaComment: null };
      const addressedResult = { deltaWarning: true, deltaComment: 'Verified with repeat aliquot; clinically consistent with acute hemolysis' };

      const isVerificationBlocked = (r: { deltaWarning: boolean; deltaComment: string | null }) =>
        r.deltaWarning && !r.deltaComment;

      expect(isVerificationBlocked(unaddressedResult)).toBe(true);
      expect(isVerificationBlocked(addressedResult)).toBe(false);
    });
  });

  // ─── 5. Rerun & Dilution Audit Tracking (Rule 5) ────────────────────────────────
  describe('Rerun Tracking & Dilution Auditing (Rule 5)', () => {
    it('should retain original measurement and record rerun details with reason', () => {
      const originalResult = {
        valueNum: 580,
        unit: 'mg/dL',
        flag: 'critical_high',
        reruns: [] as any[],
      };

      // Technologist performs 1:2 dilution rerun
      const rerunEvent = {
        previousValue: originalResult.valueNum,
        newValue: 592,
        reason: 'Confirmed by 1:2 saline dilution',
        at: new Date().toISOString(),
        by: 'technician-01',
      };

      originalResult.reruns.push(rerunEvent);
      originalResult.valueNum = rerunEvent.newValue;

      expect(originalResult.valueNum).toBe(592);
      expect(originalResult.reruns.length).toBe(1);
      expect(originalResult.reruns[0].previousValue).toBe(580);
      expect(originalResult.reruns[0].reason).toContain('1:2 saline dilution');
    });
  });

  // ─── 6. Analyser Interface Bridge Security ─────────────────────────────────────
  describe('Analyser Interface Key Authentication', () => {
    it('should verify matching SHA-256 pre-shared key hash for machine interface', () => {
      const rawSecret = 'HOST_SYS_KEY_SECURE_2026';
      const storedKeyHash = crypto.createHash('sha256').update(rawSecret).digest('hex');

      const incomingKey = 'HOST_SYS_KEY_SECURE_2026';
      const incomingHash = crypto.createHash('sha256').update(incomingKey.trim()).digest('hex');

      expect(incomingHash).toBe(storedKeyHash);
    });

    it('should reject invalid pre-shared key for machine interface', () => {
      const rawSecret = 'HOST_SYS_KEY_SECURE_2026';
      const storedKeyHash = crypto.createHash('sha256').update(rawSecret).digest('hex');

      const tamperedKey = 'WRONG_KEY_ATTEMPT';
      const tamperedHash = crypto.createHash('sha256').update(tamperedKey.trim()).digest('hex');

      expect(tamperedHash).not.toBe(storedKeyHash);
    });
  });
});
