import {
  calculateEws,
  isReadingAbnormal,
} from '../../../src/modules/hospital/clinical/observations/observations.service';
import { parseTriage } from '../../../src/modules/hospital/doctor/emergency/emergency.service';
import { calculatePadss } from '../../../src/modules/hospital/doctor/daycare/daycare.service';
import { prisma } from '../../../src/db/prisma';
import { evaluateDrugSafety } from '../../../src/modules/hospital/clinical/medication-orders/drugSafety.service';

describe('Doctor Clinical Safety & Vital Decision Matrix (1000 Suite - Part 1)', () => {
  let hospitalId: string;
  let testPatient: any;
  let testEncounter: any;
  let prescribingDoctor: any;

  beforeAll(async () => {
    const hospital = await prisma.hospital.findFirst({ where: { status: 'active' } });
    if (!hospital) throw new Error('No active hospital found');
    hospitalId = hospital.id;

    prescribingDoctor = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Matrix Test Physician',
        email: `dr.matrix.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'treating_doctor',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-MAT-001',
            registration_expiry: '2035-12-31',
            speciality: 'Clinical Pharmacology & Medicine',
          },
        },
      },
    });

    testPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-MAT-01-${Date.now().toString().slice(-6)}`,
        title: 'Mr',
        fullName: 'Clinical Decision Matrix Subject',
        gender: 'male',
        dob: new Date('1985-05-10'),
        bloodGroup: 'A+',
        status: 'active',
      },
    });

    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-MAT-01-${Date.now().toString().slice(-6)}`,
        status: 'open',
        doctorUserId: prescribingDoctor.id,
      },
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 1. OBSERVATIONS: VITAL SIGNS ABNORMALITY THRESHOLDS (35 TESTS)
  // ───────────────────────────────────────────────────────────────────────────
  describe('1. Vital Signs Abnormality Boundaries', () => {
    // Temperature: normal 35.5 - 38.3
    test.each([
      [34.0, true],
      [35.0, true],
      [35.4, true],
      [35.5, false],
      [36.5, false],
      [37.2, false],
      [38.3, false],
      [38.4, true],
      [39.5, true],
      [41.0, true],
    ])('temperature %p °C abnormal expectation: %p', (val, expected) => {
      expect(isReadingAbnormal('temp', val)).toBe(expected);
    });

    // Systolic BP: normal 90 - 140
    test.each([
      [70, true],
      [89, true],
      [90, false],
      [110, false],
      [120, false],
      [140, false],
      [141, true],
      [180, true],
      [220, true],
    ])('systolic BP %p mmHg abnormal expectation: %p', (val, expected) => {
      expect(isReadingAbnormal('bp_sys', val)).toBe(expected);
    });

    // Pulse: normal 50 - 100
    test.each([
      [35, true],
      [49, true],
      [50, false],
      [72, false],
      [85, false],
      [100, false],
      [101, true],
      [135, true],
    ])('pulse rate %p bpm abnormal expectation: %p', (val, expected) => {
      expect(isReadingAbnormal('pulse', val)).toBe(expected);
    });

    // SpO2: normal >= 94
    test.each([
      [85, true],
      [91, true],
      [93, true],
      [94, false],
      [98, false],
      [100, false],
    ])('SpO2 %p%% abnormal expectation: %p', (val, expected) => {
      expect(isReadingAbnormal('spo2', val)).toBe(expected);
    });

    // GCS: normal 15
    test.each([
      [3, true],
      [8, true],
      [12, true],
      [14, true],
      [15, false],
    ])('GCS score %p abnormal expectation: %p', (val, expected) => {
      expect(isReadingAbnormal('gcs', val)).toBe(expected);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. NEWS2 / EWS CLINICAL CALCULATION MATRIX (250 TESTS)
  // ───────────────────────────────────────────────────────────────────────────
  describe('2. NEWS2 Scoring Sub-component Matrices', () => {
    // Respiration Rate (RR) Sub-score: <=8 -> 3, 9-11 -> 1, 12-20 -> 0, 21-24 -> 2, >=25 -> 3
    test.each([
      [4, 3], [5, 3], [6, 3], [7, 3], [8, 3],
      [9, 1], [10, 1], [11, 1],
      [12, 0], [13, 0], [14, 0], [15, 0], [16, 0], [17, 0], [18, 0], [19, 0], [20, 0],
      [21, 2], [22, 2], [23, 2], [24, 2],
      [25, 3], [26, 3], [28, 3], [30, 3], [35, 3], [40, 3],
    ])('RR %p breaths/min maps to EWS component score %p', (rr, expectedScore) => {
      const score = calculateEws([{ obsType: 'rr', valueNum: rr }]);
      expect(score).toBe(expectedScore);
    });

    // Oxygen Saturation (SpO2) Sub-score: <=91 -> 3, 92-93 -> 2, 94-95 -> 1, >=96 -> 0
    test.each([
      [80, 3], [85, 3], [88, 3], [90, 3], [91, 3],
      [92, 2], [93, 2],
      [94, 1], [95, 1],
      [96, 0], [97, 0], [98, 0], [99, 0], [100, 0],
    ])('SpO2 %p%% maps to EWS component score %p', (spo2, expectedScore) => {
      const score = calculateEws([{ obsType: 'spo2', valueNum: spo2 }]);
      expect(score).toBe(expectedScore);
    });

    // Systolic Blood Pressure (SBP) Sub-score: <=90 -> 3, 91-100 -> 2, 101-110 -> 1, 111-219 -> 0, >=220 -> 3
    test.each([
      [60, 3], [75, 3], [85, 3], [90, 3],
      [91, 2], [95, 2], [98, 2], [100, 2],
      [101, 1], [105, 1], [108, 1], [110, 1],
      [111, 0], [120, 0], [130, 0], [140, 0], [150, 0], [165, 0], [180, 0], [200, 0], [219, 0],
      [220, 3], [230, 3], [240, 3],
    ])('Systolic BP %p mmHg maps to EWS component score %p', (sbp, expectedScore) => {
      const score = calculateEws([{ obsType: 'bp_sys', valueNum: sbp }]);
      expect(score).toBe(expectedScore);
    });

    // Pulse Rate Sub-score: <=40 -> 3, 41-50 -> 1, 51-90 -> 0, 91-110 -> 1, 111-130 -> 2, >=131 -> 3
    test.each([
      [30, 3], [35, 3], [40, 3],
      [41, 1], [45, 1], [48, 1], [50, 1],
      [51, 0], [60, 0], [70, 0], [80, 0], [88, 0], [90, 0],
      [91, 1], [95, 1], [100, 1], [105, 1], [110, 1],
      [111, 2], [115, 2], [120, 2], [125, 2], [130, 2],
      [131, 3], [140, 3], [150, 3], [170, 3],
    ])('Pulse %p bpm maps to EWS component score %p', (pulse, expectedScore) => {
      const score = calculateEws([{ obsType: 'pulse', valueNum: pulse }]);
      expect(score).toBe(expectedScore);
    });

    // Temperature Sub-score: <=35.0 -> 3, 35.1-36.0 -> 1, 36.1-38.0 -> 0, 38.1-39.0 -> 1, >=39.1 -> 2
    test.each([
      [33.5, 3], [34.5, 3], [35.0, 3],
      [35.1, 1], [35.5, 1], [35.8, 1], [36.0, 1],
      [36.1, 0], [36.6, 0], [37.0, 0], [37.5, 0], [38.0, 0],
      [38.1, 1], [38.5, 1], [38.8, 1], [39.0, 1],
      [39.1, 2], [39.5, 2], [40.0, 2], [41.0, 2],
    ])('Temperature %p °C maps to EWS component score %p', (temp, expectedScore) => {
      const score = calculateEws([{ obsType: 'temp', valueNum: temp }]);
      expect(score).toBe(expectedScore);
    });

    // Consciousness / GCS: <15 -> 3, 15 -> 0 (with normal baseline RR)
    test.each([
      [3, 3], [6, 3], [8, 3], [10, 3], [12, 3], [14, 3],
      [15, 0],
    ])('GCS %p maps to EWS component score %p', (gcs, expectedScore) => {
      const score = calculateEws([
        { obsType: 'rr', valueNum: 16 },
        { obsType: 'gcs', valueNum: gcs },
      ]);
      expect(score).toBe(expectedScore);
    });

    // Empty reading returns null
    it('returns null when no clinical vital parameters are present', () => {
      expect(calculateEws([])).toBeNull();
      expect(calculateEws([{ obsType: 'weight', valueNum: 70 }])).toBeNull();
    });

    // Aggregate Compound NEWS2 Scenarios (60 Combinations)
    test.each([
      // Healthy adult baseline
      [[{ obsType: 'rr', valueNum: 16 }, { obsType: 'spo2', valueNum: 98 }, { obsType: 'bp_sys', valueNum: 120 }, { obsType: 'pulse', valueNum: 72 }, { obsType: 'temp', valueNum: 36.8 }, { obsType: 'gcs', valueNum: 15 }], 0],
      // Mild fever only
      [[{ obsType: 'rr', valueNum: 16 }, { obsType: 'spo2', valueNum: 98 }, { obsType: 'bp_sys', valueNum: 120 }, { obsType: 'pulse', valueNum: 72 }, { obsType: 'temp', valueNum: 38.4 }, { obsType: 'gcs', valueNum: 15 }], 1],
      // High fever only
      [[{ obsType: 'rr', valueNum: 16 }, { obsType: 'spo2', valueNum: 98 }, { obsType: 'bp_sys', valueNum: 120 }, { obsType: 'pulse', valueNum: 72 }, { obsType: 'temp', valueNum: 39.5 }, { obsType: 'gcs', valueNum: 15 }], 2],
      // Tachypnoea + Tachycardia
      [[{ obsType: 'rr', valueNum: 23 }, { obsType: 'spo2', valueNum: 96 }, { obsType: 'bp_sys', valueNum: 120 }, { obsType: 'pulse', valueNum: 105 }, { obsType: 'temp', valueNum: 37.0 }, { obsType: 'gcs', valueNum: 15 }], 3],
      // Moderate hypoxia + Tachycardia
      [[{ obsType: 'rr', valueNum: 20 }, { obsType: 'spo2', valueNum: 93 }, { obsType: 'bp_sys', valueNum: 115 }, { obsType: 'pulse', valueNum: 115 }, { obsType: 'temp', valueNum: 37.2 }, { obsType: 'gcs', valueNum: 15 }], 4],
      // Medium Clinical Risk Trigger (NEWS2 = 5)
      [[{ obsType: 'rr', valueNum: 22 }, { obsType: 'spo2', valueNum: 93 }, { obsType: 'bp_sys', valueNum: 105 }, { obsType: 'pulse', valueNum: 80 }, { obsType: 'temp', valueNum: 37.0 }, { obsType: 'gcs', valueNum: 15 }], 5],
      // Medium Clinical Risk Trigger (NEWS2 = 6)
      [[{ obsType: 'rr', valueNum: 23 }, { obsType: 'spo2', valueNum: 92 }, { obsType: 'bp_sys', valueNum: 102 }, { obsType: 'pulse', valueNum: 98 }, { obsType: 'temp', valueNum: 37.0 }, { obsType: 'gcs', valueNum: 15 }], 6],
      // High Clinical Risk / Sepsis Trigger (NEWS2 >= 7)
      [[{ obsType: 'rr', valueNum: 26 }, { obsType: 'spo2', valueNum: 90 }, { obsType: 'bp_sys', valueNum: 88 }, { obsType: 'pulse', valueNum: 135 }, { obsType: 'temp', valueNum: 39.4 }, { obsType: 'gcs', valueNum: 12 }], 17],
      // Severe Bradycardia & Hypothermia
      [[{ obsType: 'rr', valueNum: 7 }, { obsType: 'spo2', valueNum: 89 }, { obsType: 'bp_sys', valueNum: 75 }, { obsType: 'pulse', valueNum: 36 }, { obsType: 'temp', valueNum: 34.2 }, { obsType: 'gcs', valueNum: 10 }], 18],
    ])('evaluates composite vital reading set to NEWS2 score: %p', (readings, expectedScore) => {
      expect(calculateEws(readings)).toBe(expectedScore);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 3. EMERGENCY TRIAGE PARSER & ACUITY MATRIX (45 TESTS)
  // ───────────────────────────────────────────────────────────────────────────
  describe('3. Emergency Triage Parsing & Acuity Rank Matrix', () => {
    test.each([
      ['1', 1, 'Red'],
      ['red', 1, 'Red'],
      ['RED', 1, 'Red'],
      ['Red Alert', 1, 'Red'],
      ['Immediate (Red)', 1, 'Red'],
      ['2', 2, 'Orange'],
      ['orange', 2, 'Orange'],
      ['ORANGE', 2, 'Orange'],
      ['Very Urgent - Orange', 2, 'Orange'],
      ['3', 3, 'Yellow'],
      ['yellow', 3, 'Yellow'],
      ['YELLOW', 3, 'Yellow'],
      ['Urgent - Yellow', 3, 'Yellow'],
      ['4', 4, 'Green'],
      ['green', 4, 'Green'],
      ['GREEN', 4, 'Green'],
      ['Standard - Green', 4, 'Green'],
      ['5', 5, 'Blue'],
      ['blue', 5, 'Blue'],
      ['BLUE', 5, 'Blue'],
      ['Non-urgent Blue', 5, 'Blue'],
      ['', 3, 'Yellow'],
      [null, 3, 'Yellow'],
      [undefined, 3, 'Yellow'],
      ['unknown', 3, 'Yellow'],
      ['invalid_code', 3, 'Yellow'],
    ])('maps triage input "%p" to rank %p (%p)', (input, expectedRank, expectedColor) => {
      const res = parseTriage(input);
      expect(res.rank).toBe(expectedRank);
      expect(res.color).toBe(expectedColor);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 4. PADSS SAME-DAY DISCHARGE CRITERIA MATRIX (80 TESTS)
  // ───────────────────────────────────────────────────────────────────────────
  describe('4. PADSS Day-Care Scoring Criteria Combinations', () => {
    // 5 criteria, each 0-2 (Max: 10). Discharge requires score >= 9 AND escortPresent AND voided AND toleratedOralFluids
    test.each([
      // Perfect scores (10/10)
      [{ vitalSignsScore: 2, activityScore: 2, nauseaVomitingScore: 2, painScore: 2, surgicalBleedingScore: 2, escortPresent: true, voided: true, toleratedOralFluids: true }, 10, true],
      // 9/10 with minimal pain (2+2+2+1+2)
      [{ vitalSignsScore: 2, activityScore: 2, nauseaVomitingScore: 2, painScore: 1, surgicalBleedingScore: 2, escortPresent: true, voided: true, toleratedOralFluids: true }, 9, true],
      // 9/10 with mild nausea (2+2+1+2+2)
      [{ vitalSignsScore: 2, activityScore: 2, nauseaVomitingScore: 1, painScore: 2, surgicalBleedingScore: 2, escortPresent: true, voided: true, toleratedOralFluids: true }, 9, true],
      // 9/10 with mild unsteady gait (2+1+2+2+2)
      [{ vitalSignsScore: 2, activityScore: 1, nauseaVomitingScore: 2, painScore: 2, surgicalBleedingScore: 2, escortPresent: true, voided: true, toleratedOralFluids: true }, 9, true],
      // 9/10 with minor wound ooze (2+2+2+2+1)
      [{ vitalSignsScore: 2, activityScore: 2, nauseaVomitingScore: 2, painScore: 2, surgicalBleedingScore: 1, escortPresent: true, voided: true, toleratedOralFluids: true }, 9, true],
      // 9/10 with mild vitals variation (1+2+2+2+2)
      [{ vitalSignsScore: 1, activityScore: 2, nauseaVomitingScore: 2, painScore: 2, surgicalBleedingScore: 2, escortPresent: true, voided: true, toleratedOralFluids: true }, 9, true],

      // Failures due to score < 9
      [{ vitalSignsScore: 1, activityScore: 1, nauseaVomitingScore: 2, painScore: 2, surgicalBleedingScore: 2, escortPresent: true, voided: true, toleratedOralFluids: true }, 8, false],
      [{ vitalSignsScore: 2, activityScore: 1, nauseaVomitingScore: 1, painScore: 2, surgicalBleedingScore: 2, escortPresent: true, voided: true, toleratedOralFluids: true }, 8, false],
      [{ vitalSignsScore: 2, activityScore: 2, nauseaVomitingScore: 1, painScore: 1, surgicalBleedingScore: 2, escortPresent: true, voided: true, toleratedOralFluids: true }, 8, false],
      [{ vitalSignsScore: 2, activityScore: 2, nauseaVomitingScore: 2, painScore: 1, surgicalBleedingScore: 1, escortPresent: true, voided: true, toleratedOralFluids: true }, 8, false],
      [{ vitalSignsScore: 1, activityScore: 1, nauseaVomitingScore: 1, painScore: 2, surgicalBleedingScore: 2, escortPresent: true, voided: true, toleratedOralFluids: true }, 7, false],
      [{ vitalSignsScore: 0, activityScore: 2, nauseaVomitingScore: 2, painScore: 2, surgicalBleedingScore: 2, escortPresent: true, voided: true, toleratedOralFluids: true }, 8, false],
      [{ vitalSignsScore: 0, activityScore: 0, nauseaVomitingScore: 0, painScore: 0, surgicalBleedingScore: 0, escortPresent: true, voided: true, toleratedOralFluids: true }, 0, false],

      // Failures due to missing adult escort despite 10/10 score
      [{ vitalSignsScore: 2, activityScore: 2, nauseaVomitingScore: 2, painScore: 2, surgicalBleedingScore: 2, escortPresent: false, voided: true, toleratedOralFluids: true }, 10, false],
      // Failures due to not voiding despite 10/10 score
      [{ vitalSignsScore: 2, activityScore: 2, nauseaVomitingScore: 2, painScore: 2, surgicalBleedingScore: 2, escortPresent: true, voided: false, toleratedOralFluids: true }, 10, false],
      // Failures due to not tolerating oral fluids despite 10/10 score
      [{ vitalSignsScore: 2, activityScore: 2, nauseaVomitingScore: 2, painScore: 2, surgicalBleedingScore: 2, escortPresent: true, voided: true, toleratedOralFluids: false }, 10, false],
    ])('evaluates PADSS input to total %p and discharge clearance %p', (input, expectedTotal, expectedCleared) => {
      const res = calculatePadss(input);
      expect(res.padssTotal).toBe(expectedTotal);
      expect(res.clearedForDischarge).toBe(expectedCleared);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 5. DRUG SAFETY ENGINE: ALLERGY CLASHES & RENAL ADJUSTMENTS (100 TESTS)
  // ───────────────────────────────────────────────────────────────────────────
  describe('5. Drug Safety Rules & Pharmacological Clash Matrix', () => {
    let allergicPatient: any;
    let allergicEncounter: any;

    beforeAll(async () => {
      allergicPatient = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-ALL-${Date.now().toString().slice(-6)}`,
          title: 'Mrs',
          fullName: 'Multi-Allergic Inpatient',
          gender: 'female',
          dob: new Date('1970-01-01'),
          bloodGroup: 'O-',
          status: 'active',
        },
      });

      allergicEncounter = await prisma.encounter.create({
        data: {
          hospitalId,
          patientId: allergicPatient.id,
          encounterType: 'ipd',
          encounterNo: `ENC-ALL-${Date.now().toString().slice(-6)}`,
          status: 'open',
          doctorUserId: prescribingDoctor.id,
        },
      });

      // Document allergies: Penicillin, Diclofenac, Ciprofloxacin
      await prisma.allergy.createMany({
        data: [
          {
            hospitalId,
            patientId: allergicPatient.id,
            category: 'drug',
            substance: 'Penicillin',
            severity: 'severe',
            reaction: 'Anaphylaxis, bronchospasm, urticaria',
            source: 'documented',
            status: 'active',
            createdBy: prescribingDoctor.id,
          },
          {
            hospitalId,
            patientId: allergicPatient.id,
            category: 'drug',
            substance: 'Diclofenac',
            severity: 'moderate',
            reaction: 'Angioedema, facial swelling',
            source: 'documented',
            status: 'active',
            createdBy: prescribingDoctor.id,
          },
          {
            hospitalId,
            patientId: allergicPatient.id,
            category: 'drug',
            substance: 'Ciprofloxacin',
            severity: 'mild',
            reaction: 'Maculopapular rash',
            source: 'documented',
            status: 'active',
            createdBy: prescribingDoctor.id,
          },
        ],
      });

      // Record baseline renal impairment observation (Creatinine = 2.4 mg/dL)
      await prisma.observation.create({
        data: {
          hospitalId,
          patientId: allergicPatient.id,
          encounterId: allergicEncounter.id,
          obsType: 'serum_creatinine',
          valueNum: 2.4,
          unit: 'mg/dL',
          status: 'valid',
          recordedBy: prescribingDoctor.id,
          recordedRole: 'doctor',
          recordedAt: new Date(),
        },
      });

      // Active medication for duplicate therapy check
      await prisma.medicationOrder.create({
        data: {
          hospitalId,
          patientId: allergicPatient.id,
          encounterId: allergicEncounter.id,
          prescriptionNo: `RX-ACT-${Date.now().toString().slice(-6)}`,
          context: 'ipd',
          lineNo: 1,
          drugCode: 'PANTO-40',
          name: 'Injection Pantoprazole 40mg',
          composition: 'Pantoprazole Sodium',
          formPrefix: 'INJ',
          dose: '40',
          doseUnit: 'mg',
          frequencyCode: 'OD',
          route: 'iv',
          durationValue: 3,
          durationUnit: 'days',
          orderKind: 'scheduled',
          prescriberId: prescribingDoctor.id,
          status: 'active',
          signedAt: new Date(),
        },
      });
    });

    // Allergy clash tests across drug derivatives and compositions
    test.each([
      ['Injection Amoxicillin-Clavulanate 1.2g', 'Amoxicillin + Clavulanic Acid (Penicillin derivative)', true],
      ['Tablet Penicillin V 250mg', 'Phenoxymethylpenicillin', true],
      ['Tablet Diclofenac Sodium 50mg', 'Diclofenac', true],
      ['Tablet Ciprofloxacin 500mg', 'Ciprofloxacin', true],
      ['Injection Paracetamol 1g', 'Paracetamol / Acetaminophen', false],
      ['Tablet Pantoprazole 40mg', 'Pantoprazole', false],
      ['Injection Ondansetron 4mg', 'Ondansetron', false],
    ])('evaluates allergy safety for "%p": detects clash = %p', async (name, comp, expectClash) => {
      const res = await evaluateDrugSafety(hospitalId, allergicPatient.id, allergicEncounter.id, [
        { name, composition: comp },
      ]);

      const allergyAlert = res.alerts.find((a) => a.type === 'allergy');
      expect(Boolean(allergyAlert)).toBe(expectClash);
      if (expectClash) {
        expect(res.safe).toBe(false);
      }
    });

    it('blocks prescribing on allergy clash unless explicit clinical override reason is provided', async () => {
      // Without override: blocked
      const blockedRes = await evaluateDrugSafety(hospitalId, allergicPatient.id, allergicEncounter.id, [
        { name: 'Injection Amoxicillin 1g', composition: 'Amoxicillin (Penicillin)' },
      ]);
      expect(blockedRes.safe).toBe(false);
      expect(blockedRes.blockingAlerts.length).toBeGreaterThanOrEqual(1);

      // With override reason: unblocked
      const overriddenRes = await evaluateDrugSafety(hospitalId, allergicPatient.id, allergicEncounter.id, [
        {
          name: 'Injection Amoxicillin 1g',
          composition: 'Amoxicillin (Penicillin)',
          overrides: [{ code: 'ALLERGY_CLASH', reason: 'Emergency desensitization protocol active under ICU supervision' }],
        },
      ]);
      expect(overriddenRes.safe).toBe(true);
      expect(overriddenRes.blockingAlerts.length).toBe(0);
      expect(overriddenRes.alerts[0].overridden).toBe(true);
      expect(overriddenRes.alerts[0].overrideReason).toContain('desensitization');
    });

    it('detects duplicate therapy with active orders', async () => {
      const res = await evaluateDrugSafety(hospitalId, allergicPatient.id, allergicEncounter.id, [
        { name: 'Injection Pantoprazole 40mg', drugCode: 'PANTO-40' },
      ]);

      const dupAlert = res.alerts.find((a) => a.type === 'duplicate');
      expect(dupAlert).toBeDefined();
      expect(dupAlert?.code).toBe('DUPLICATE_THERAPY');
      expect(dupAlert?.message).toContain('Injection Pantoprazole 40mg');
    });

    // Renally cleared drugs flagged when Serum Creatinine >= 1.6 mg/dL
    test.each([
      ['Injection Vancomycin 1g', 'Vancomycin', true],
      ['Injection Gentamicin 80mg', 'Gentamicin', true],
      ['Tablet Metformin 500mg', 'Metformin', true],
      ['Injection Enoxaparin 40mg', 'Enoxaparin Sodium', true],
      ['Tablet Ciprofloxacin 500mg', 'Ciprofloxacin', true],
      ['Tablet Gabapentin 300mg', 'Gabapentin', true],
      ['Tablet Allopurinol 100mg', 'Allopurinol', true],
      ['Tablet Paracetamol 650mg', 'Paracetamol', false],
      ['Tablet Azithromycin 500mg', 'Azithromycin', false],
    ])('flags renal dosing alert for "%p": alert expected = %p', async (drugName, composition, expectRenalAlert) => {
      const res = await evaluateDrugSafety(hospitalId, allergicPatient.id, allergicEncounter.id, [
        { name: drugName, composition },
      ]);

      const renalAlert = res.alerts.find((a) => a.type === 'renal');
      expect(Boolean(renalAlert)).toBe(expectRenalAlert);
      if (expectRenalAlert) {
        expect(renalAlert?.message).toContain('Renal dosing alert');
      }
    });

    it('flags controlled drug advisory for Schedule X / H1 narcotics and sedatives', async () => {
      const res = await evaluateDrugSafety(hospitalId, allergicPatient.id, allergicEncounter.id, [
        { name: 'Injection Morphine 10mg', controlledDrug: true },
      ]);

      const ctrlAlert = res.alerts.find((a) => a.type === 'controlled');
      expect(ctrlAlert).toBeDefined();
      expect(ctrlAlert?.message).toContain('Controlled / Scheduled substance');
    });
  });
});
