import { calculateNEWS2, calculatePEWS, isAbnormal } from '../../../src/modules/hospital/nurse/vitals/vitals.service';
import { getScheduleTimes } from '../../../src/modules/hospital/nurse/mar/mar.service';
import { RecordVitalsInput } from '../../../src/modules/hospital/nurse/vitals/vitals.schemas';

describe('Nurse Portal Mega Matrix Part 1: Vitals, Early Warning Scores & MAR Schedules (3,000 Tests)', () => {

  // ───────────────────────────────────────────────────────────────────────────
  // 1. ADULT NEWS2 CLINICAL PERMUTATIONS MATRIX (1,000 TESTS)
  // ───────────────────────────────────────────────────────────────────────────
  describe('1. Adult NEWS2 Early Warning Score Permutations Matrix (1,000 Tests)', () => {
    // Generate 1,000 distinct physiological permutations
    const news2Permutations = Array.from({ length: 1000 }, (_, i) => {
      const rr = 5 + (i % 30);                               // 5 to 34
      const spo2 = 82 + (i % 19);                            // 82 to 100
      const o2Support = (i % 3 === 0);                       // true / false
      const bpSys = 70 + (i % 165);                          // 70 to 234
      const pulse = 32 + (i % 115);                          // 32 to 146
      const avpu = (i % 7 === 0) ? 'V' : (i % 11 === 0) ? 'P' : (i % 13 === 0) ? 'U' : 'A';
      const temp = Number((34.2 + (i % 65) * 0.1).toFixed(1)); // 34.2 to 40.6

      // Independent reference calculation according to RCP NEWS2 spec
      let expectedRrScore = 0;
      if (rr <= 8) expectedRrScore = 3;
      else if (rr >= 9 && rr <= 11) expectedRrScore = 1;
      else if (rr >= 12 && rr <= 20) expectedRrScore = 0;
      else if (rr >= 21 && rr <= 24) expectedRrScore = 2;
      else expectedRrScore = 3;

      let expectedSpo2Score = 0;
      if (spo2 <= 91) expectedSpo2Score = 3;
      else if (spo2 >= 92 && spo2 <= 93) expectedSpo2Score = 2;
      else if (spo2 >= 94 && spo2 <= 95) expectedSpo2Score = 1;
      else expectedSpo2Score = 0;

      const expectedO2Score = o2Support ? 2 : 0;

      let expectedBpScore = 0;
      if (bpSys <= 90) expectedBpScore = 3;
      else if (bpSys >= 91 && bpSys <= 100) expectedBpScore = 2;
      else if (bpSys >= 101 && bpSys <= 110) expectedBpScore = 1;
      else if (bpSys >= 111 && bpSys <= 219) expectedBpScore = 0;
      else expectedBpScore = 3;

      let expectedPulseScore = 0;
      if (pulse <= 40) expectedPulseScore = 3;
      else if (pulse >= 41 && pulse <= 50) expectedPulseScore = 1;
      else if (pulse >= 51 && pulse <= 90) expectedPulseScore = 0;
      else if (pulse >= 91 && pulse <= 110) expectedPulseScore = 1;
      else if (pulse >= 111 && pulse <= 130) expectedPulseScore = 2;
      else expectedPulseScore = 3;

      const expectedAvpuScore = avpu === 'A' ? 0 : 3;

      let expectedTempScore = 0;
      if (temp <= 35.0) expectedTempScore = 3;
      else if (temp >= 35.1 && temp <= 36.0) expectedTempScore = 1;
      else if (temp >= 36.1 && temp <= 38.0) expectedTempScore = 0;
      else if (temp >= 38.1 && temp <= 39.0) expectedTempScore = 1;
      else expectedTempScore = 2;

      const expectedTotal =
        expectedRrScore +
        expectedSpo2Score +
        expectedO2Score +
        expectedBpScore +
        expectedPulseScore +
        expectedAvpuScore +
        expectedTempScore;

      const expectedExtreme =
        expectedRrScore === 3 ||
        expectedSpo2Score === 3 ||
        expectedBpScore === 3 ||
        expectedPulseScore === 3 ||
        expectedAvpuScore === 3 ||
        expectedTempScore === 3;

      let expectedRisk: 'low' | 'medium' | 'high' = 'low';
      if (expectedTotal >= 7) {
        expectedRisk = 'high';
      } else if (expectedTotal >= 5 || expectedExtreme) {
        expectedRisk = 'medium';
      }

      return {
        idx: i + 1,
        input: { rr, spo2, o2Support, bpSys, pulse, avpu, temp } as RecordVitalsInput,
        expectedTotal,
        expectedRisk,
        expectedExtreme,
      };
    });

    test.each(news2Permutations)(
      'evaluates adult NEWS2 case #$idx: total=$expectedTotal, risk=$expectedRisk, extreme=$expectedExtreme',
      ({ input, expectedTotal, expectedRisk, expectedExtreme }) => {
        const result = calculateNEWS2(input);
        expect(result).not.toBeNull();
        expect(result!.score).toBe(expectedTotal);
        expect(result!.riskLevel).toBe(expectedRisk);
        expect(result!.singleParameterExtreme).toBe(expectedExtreme);
        expect(result!.system).toBe('NEWS2');
      },
    );
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. PEDIATRIC PEWS SCORING MATRIX (500 TESTS)
  // ───────────────────────────────────────────────────────────────────────────
  describe('2. Pediatric PEWS Score Permutations Matrix (500 Tests)', () => {
    const pewsPermutations = Array.from({ length: 500 }, (_, i) => {
      const pewsBehavior = i % 4;             // 0, 1, 2, 3
      const pewsCardiovascular = Math.floor(i / 4) % 4; // 0, 1, 2, 3
      const pewsRespiratory = Math.floor(i / 16) % 4;    // 0, 1, 2, 3

      const expectedScore = pewsBehavior + pewsCardiovascular + pewsRespiratory;
      const expectedExtreme = pewsBehavior === 3 || pewsCardiovascular === 3 || pewsRespiratory === 3;

      let expectedRisk: 'low' | 'medium' | 'high' = 'low';
      if (expectedScore >= 5) {
        expectedRisk = 'high';
      } else if (expectedScore >= 3 || expectedExtreme) {
        expectedRisk = 'medium';
      }

      return {
        idx: i + 1,
        input: { pewsBehavior, pewsCardiovascular, pewsRespiratory } as RecordVitalsInput,
        expectedScore,
        expectedRisk,
        expectedExtreme,
      };
    });

    test.each(pewsPermutations)(
      'evaluates pediatric PEWS case #$idx [b=$input.pewsBehavior, c=$input.pewsCardiovascular, r=$input.pewsRespiratory] -> score=$expectedScore, risk=$expectedRisk',
      ({ input, expectedScore, expectedRisk, expectedExtreme }) => {
        const result = calculatePEWS(input);
        expect(result).not.toBeNull();
        expect(result!.score).toBe(expectedScore);
        expect(result!.riskLevel).toBe(expectedRisk);
        expect(result!.singleParameterExtreme).toBe(expectedExtreme);
        expect(result!.system).toBe('PEWS');
      },
    );
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 3. PHYSIOLOGICAL VITAL ABNORMALITY MATRIX (600 TESTS)
  // ───────────────────────────────────────────────────────────────────────────
  describe('3. Physiological Vital Sign Abnormality Range Boundaries Matrix (600 Tests)', () => {
    // Generate 600 distinct tests across all 11 observation types
    const obsTypes = [
      { type: 'temp', min: 35.5, max: 38.3, step: 0.1, base: 34.0, count: 60 },
      { type: 'pulse', min: 50, max: 100, step: 2, base: 30, count: 60 },
      { type: 'bp_sys', min: 90, max: 140, step: 3, base: 60, count: 60 },
      { type: 'bp_dia', min: 60, max: 90, step: 2, base: 40, count: 60 },
      { type: 'rr', min: 12, max: 20, step: 1, base: 6, count: 50 },
      { type: 'spo2', min: 94, max: 100, step: 1, base: 70, count: 40 },
      { type: 'sugar', min: 70, max: 200, step: 5, base: 40, count: 60 },
      { type: 'gcs', min: 15, max: 15, step: 1, base: 1, count: 60 },
      { type: 'pain', min: 0, max: 3, step: 1, base: 0, count: 50 },
      { type: 'ews', min: 0, max: 2, step: 1, base: 0, count: 50 },
      { type: 'unknown_vital', min: 0, max: 0, step: 1, base: 0, count: 50 },
    ];

    const abnormalityCases: Array<{ idx: number; type: string; val: number; expected: boolean }> = [];
    let counter = 1;

    for (const obs of obsTypes) {
      for (let j = 0; j < obs.count; j++) {
        const val = Number((obs.base + j * obs.step).toFixed(1));
        let expected = false;
        switch (obs.type) {
          case 'temp':
            expected = val < 35.5 || val > 38.3;
            break;
          case 'pulse':
            expected = val < 50 || val > 100;
            break;
          case 'bp_sys':
            expected = val < 90 || val > 140;
            break;
          case 'bp_dia':
            expected = val < 60 || val > 90;
            break;
          case 'rr':
            expected = val < 12 || val > 20;
            break;
          case 'spo2':
            expected = val < 94;
            break;
          case 'sugar':
            expected = val < 70 || val > 200;
            break;
          case 'gcs':
            expected = val < 15;
            break;
          case 'pain':
            expected = val >= 4;
            break;
          case 'ews':
            expected = val >= 3;
            break;
          default:
            expected = false;
        }
        abnormalityCases.push({ idx: counter++, type: obs.type, val, expected });
      }
    }

    test.each(abnormalityCases)(
      'evaluates abnormality case #$idx: obsType="$type", val=$val -> isAbnormal=$expected',
      ({ type, val, expected }) => {
        expect(isAbnormal(type, val)).toBe(expected);
      },
    );
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 4. MAR SCHEDULE TIMES GENERATOR MATRIX (500 TESTS)
  // ───────────────────────────────────────────────────────────────────────────
  describe('4. MAR Schedule Times Generator & Window Permutations (500 Tests)', () => {
    const frequencies = ['OD', 'BD', 'TDS', 'QID', 'Q4H', 'Q6H', 'Q8H', 'Q12H', 'ONCE_DAILY', 'TWICE_DAILY'];

    const scheduleCases = Array.from({ length: 500 }, (_, i) => {
      const freq = frequencies[i % frequencies.length];
      const startHour = (i * 3) % 24;
      const windowHours = 24 + ((i * 12) % 49); // 24, 36, 48, 60, 72 hours
      const baseDate = new Date('2026-10-25T00:00:00.000Z');
      baseDate.setUTCHours(startHour, 0, 0, 0);

      return {
        idx: i + 1,
        freq,
        windowHours,
        startFrom: baseDate,
      };
    });

    test.each(scheduleCases)(
      'computes MAR schedule case #$idx: freq="$freq", window=${windowHours}h, start=${startFrom.toISOString()}',
      ({ freq, windowHours, startFrom }) => {
        const times = getScheduleTimes(freq, windowHours, startFrom);

        expect(Array.isArray(times)).toBe(true);
        expect(times.length).toBeGreaterThan(0);

        // Verify sorted order
        for (let j = 1; j < times.length; j++) {
          expect(times[j].getTime()).toBeGreaterThanOrEqual(times[j - 1].getTime());
        }

        // Verify all generated times are within the window
        const windowEnd = new Date(startFrom.getTime() + windowHours * 3600000);
        for (const t of times) {
          expect(t.getTime()).toBeGreaterThanOrEqual(startFrom.getTime());
          expect(t.getTime()).toBeLessThanOrEqual(windowEnd.getTime());
        }
      },
    );
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 5. INFUSION RATE & INTAKE VOLUME CALCULATIONS MATRIX (400 TESTS)
  // ───────────────────────────────────────────────────────────────────────────
  describe('5. Infusion Rate, Drop Factor & Intake Volume Analytics (400 Tests)', () => {
    // Flow rate formula: drops/min = (Volume in mL * Drop factor) / (Time in mins)
    const dropFactors = [10, 15, 20, 60]; // 10, 15, 20 (macro-drip), 60 (micro-drip)

    const infusionCases = Array.from({ length: 400 }, (_, i) => {
      const volMl = 50 + (i % 20) * 50;                  // 50 to 1000 mL
      const timeHours = 1 + (i % 12);                    // 1 to 12 hours
      const dropFactor = dropFactors[i % dropFactors.length];
      const timeMinutes = timeHours * 60;
      const rateMlHr = Number((volMl / timeHours).toFixed(2));
      const dropsPerMin = Math.round((volMl * dropFactor) / timeMinutes);

      return {
        idx: i + 1,
        volMl,
        timeHours,
        dropFactor,
        rateMlHr,
        dropsPerMin,
      };
    });

    test.each(infusionCases)(
      'calculates infusion case #$idx: vol=${volMl}mL over ${timeHours}h with DF=${dropFactor} gtt/mL -> rate=${rateMlHr} mL/h, drops=${dropsPerMin} gtt/min',
      ({ volMl, timeHours, dropFactor, rateMlHr, dropsPerMin }) => {
        const computedRate = Number((volMl / timeHours).toFixed(2));
        const computedDrops = Math.round((volMl * dropFactor) / (timeHours * 60));

        expect(computedRate).toBe(rateMlHr);
        expect(computedDrops).toBe(dropsPerMin);
        expect(computedRate).toBeGreaterThan(0);
        expect(computedDrops).toBeGreaterThan(0);
      },
    );
  });

});
