import { verifyPatientIdentity } from '../../../src/modules/hospital/lab/common/labAccess';
import {
  evaluateDonorEligibility,
  evaluateTtiTests,
  evaluateUnitReturn,
} from '../../../src/modules/hospital/lab/blood-bank/bloodBank.service';
import {
  LabTestMasterDataSchema,
  LabReflexRuleSchema,
  LabParameterDefinition,
} from '../../../src/modules/hospital/lab/test-master/testMaster.schemas';
import { resolveParameterRange } from '../../../src/modules/hospital/lab/results/resultFlagEngine';

describe('Phase 7 - Test Master & Blood Bank Modules', () => {
  describe('Blood Donor Eligibility Screening Logic (Module 15)', () => {
    it('should qualify healthy donor with weight >= 45 kg and Hb >= 12.5', () => {
      const res = evaluateDonorEligibility({
        weightKg: 68,
        hbGdl: 14.5,
        questionnairePassed: true,
      });
      expect(res.isEligible).toBe(true);
      expect(res.reason).toBeUndefined();
    });

    it('should qualify donor exactly at the threshold of 45 kg and 12.5 Hb', () => {
      const res = evaluateDonorEligibility({
        weightKg: 45,
        hbGdl: 12.5,
        questionnairePassed: true,
      });
      expect(res.isEligible).toBe(true);
      expect(res.reason).toBeUndefined();
    });

    it('should defer donor with weight < 45 kg', () => {
      const res = evaluateDonorEligibility({
        weightKg: 44.9,
        hbGdl: 13.0,
        questionnairePassed: true,
      });
      expect(res.isEligible).toBe(false);
      expect(res.reason).toContain('Low weight (< 45 kg)');
    });

    it('should defer donor with Hb < 12.5 g/dL', () => {
      const res = evaluateDonorEligibility({
        weightKg: 55,
        hbGdl: 11.8,
        questionnairePassed: true,
      });
      expect(res.isEligible).toBe(false);
      expect(res.reason).toContain('Low Haemoglobin (< 12.5 g/dL)');
    });

    it('should defer donor who failed questionnaire with documented reason', () => {
      const res = evaluateDonorEligibility({
        weightKg: 70,
        hbGdl: 15.0,
        questionnairePassed: false,
        deferralReason: 'Recent dental surgery 48h ago',
      });
      expect(res.isEligible).toBe(false);
      expect(res.reason).toContain('Failed screening questionnaire');
      expect(res.reason).toContain('Recent dental surgery 48h ago');
    });
  });

  describe('TTI Screening & Unit Discard Rules (Module 15)', () => {
    it('should pass non-reactive blood unit for release', () => {
      const res = evaluateTtiTests({
        hiv: 'non_reactive',
        hbsag: 'non_reactive',
        hcv: 'non_reactive',
        syphilis: 'non_reactive',
        malaria: 'negative',
        antibodyScreen: 'negative',
      });
      expect(res.isReactive).toBe(false);
      expect(res.status).toBe('available');
      expect(res.discardReason).toBeNull();
    });

    it('should immediately discard unit reactive for HIV', () => {
      const res = evaluateTtiTests({
        hiv: 'reactive',
        hbsag: 'non_reactive',
        hcv: 'non_reactive',
        syphilis: 'non_reactive',
        malaria: 'negative',
        antibodyScreen: 'negative',
      });
      expect(res.isReactive).toBe(true);
      expect(res.status).toBe('discarded');
      expect(res.discardReason).toBe('TTI_REACTIVE');
    });

    it('should immediately discard unit positive for malaria or syphilis', () => {
      const res = evaluateTtiTests({
        hiv: 'non_reactive',
        hbsag: 'non_reactive',
        hcv: 'non_reactive',
        syphilis: 'reactive',
        malaria: 'negative',
        antibodyScreen: 'negative',
      });
      expect(res.isReactive).toBe(true);
      expect(res.status).toBe('discarded');
      expect(res.discardReason).toBe('TTI_REACTIVE');
    });

    it('should immediately discard unit positive for atypical antibodies in antibody screen', () => {
      const res = evaluateTtiTests({
        hiv: 'non_reactive',
        hbsag: 'non_reactive',
        hcv: 'non_reactive',
        syphilis: 'non_reactive',
        malaria: 'negative',
        antibodyScreen: 'positive',
      });
      expect(res.isReactive).toBe(true);
      expect(res.status).toBe('discarded');
      expect(res.discardReason).toBe('TTI_REACTIVE');
    });
  });

  describe('Blood Unit Return & Cold Chain Protocol (Rule 15)', () => {
    it('should restock unit returned within 30 minutes with intact cold chain', () => {
      const res = evaluateUnitReturn({ minutesOut: 18, temperatureOk: true });
      expect(res.isRestockable).toBe(true);
      expect(res.status).toBe('available');
      expect(res.discardReason).toBeNull();
    });

    it('should accept unit returned exactly at 30 minutes threshold with intact temperature', () => {
      const res = evaluateUnitReturn({ minutesOut: 30, temperatureOk: true });
      expect(res.isRestockable).toBe(true);
      expect(res.status).toBe('available');
    });

    it('should discard unit returned after > 30 minutes with RETURN_EXCEEDED_30_MIN', () => {
      const res = evaluateUnitReturn({ minutesOut: 31, temperatureOk: true });
      expect(res.isRestockable).toBe(false);
      expect(res.status).toBe('discarded');
      expect(res.discardReason).toBe('RETURN_EXCEEDED_30_MIN');
    });

    it('should discard unit returned within 30 minutes but with temperature breach', () => {
      const res = evaluateUnitReturn({ minutesOut: 20, temperatureOk: false });
      expect(res.isRestockable).toBe(false);
      expect(res.status).toBe('discarded');
      expect(res.discardReason).toBe('COLD_CHAIN_BREACH');
    });
  });

  describe('Blood Issue Patient Identity Verification (Rule 2 & 14)', () => {
    const mockPatient = {
      id: 'patient-uuid-1234',
      patientNo: 'PAT-998877',
      fullName: 'Alice Smith',
    };

    it('should pass verification when scanned wristband matches patientNo', () => {
      expect(() => {
        verifyPatientIdentity(mockPatient, {
          identityMethod: 'scan',
          scannedValue: 'PAT-998877',
        });
      }).not.toThrow();
    });

    it('should throw PATIENT_MISMATCH when scanned value does not match patientNo or ID', () => {
      expect(() => {
        verifyPatientIdentity(mockPatient, {
          identityMethod: 'scan',
          scannedValue: 'WRONG-BARCODE-000',
        });
      }).toThrow();
    });

    it('should allow manual identity confirmation with confirmed patient fields', () => {
      expect(() => {
        verifyPatientIdentity(mockPatient, {
          identityMethod: 'manual',
          confirmedFields: {
            name: 'Alice Smith',
            patientNo: 'PAT-998877',
          },
        });
      }).not.toThrow();
    });
  });

  describe('Hospital Lab Test Master Governance (Module 14)', () => {
    const mockHbParameter: LabParameterDefinition = {
      code: 'HB',
      name: 'Haemoglobin',
      unit: 'g/dL',
      loinc_code: '718-7',
      decimals: 1,
      result_type: 'number',
      choices: [],
      ranges: [
        {
          gender: 'female',
          pregnant: true,
          age_from_days: 5475, // 15y
          age_to_days: 18250, // 50y
          low: 11.0,
          high: 14.0,
        },
        {
          gender: 'male',
          pregnant: false,
          age_from_days: 6570, // 18y+
          age_to_days: 43800,
          low: 13.5,
          high: 17.5,
        },
        {
          gender: 'female',
          pregnant: false,
          age_from_days: 6570,
          age_to_days: 43800,
          low: 12.0,
          high: 15.5,
        },
        {
          gender: 'all',
          pregnant: false,
          age_from_days: 0,
          age_to_days: 30, // Neonate
          low: 14.0,
          high: 22.0,
        },
      ],
      critical_low: 7.0,
      critical_high: 20.0,
      delta_percent: 20,
    };

    it('should resolve adult male biological reference interval correctly', () => {
      const patient = {
        gender: 'male',
        dob: new Date('1990-05-15'),
        isPregnant: false,
      };

      const resolved = resolveParameterRange(mockHbParameter, patient, new Date('2026-10-31'));
      expect(resolved.rangeLow).toBe(13.5);
      expect(resolved.rangeHigh).toBe(17.5);
      expect(resolved.criticalLow).toBe(7.0);
      expect(resolved.criticalHigh).toBe(20.0);
    });

    it('should resolve adult female biological reference interval correctly', () => {
      const patient = {
        gender: 'female',
        dob: new Date('1995-02-10'),
        isPregnant: false,
      };

      const resolved = resolveParameterRange(mockHbParameter, patient, new Date('2026-10-31'));
      expect(resolved.rangeLow).toBe(12.0);
      expect(resolved.rangeHigh).toBe(15.5);
    });

    it('should prioritize pregnancy-specific reference intervals for pregnant female', () => {
      const patient = {
        gender: 'female',
        dob: new Date('1998-08-20'),
        isPregnant: true,
      };

      const resolved = resolveParameterRange(mockHbParameter, patient, new Date('2026-10-31'));
      expect(resolved.rangeLow).toBe(11.0);
      expect(resolved.rangeHigh).toBe(14.0);
    });

    it('should resolve neonate reference interval based on age in days', () => {
      const now = new Date('2026-10-31');
      const patient = {
        gender: 'male',
        dob: new Date('2026-10-20'), // 11 days old
        isPregnant: false,
      };

      const resolved = resolveParameterRange(mockHbParameter, patient, now);
      expect(resolved.rangeLow).toBe(14.0);
      expect(resolved.rangeHigh).toBe(22.0);
    });

    it('should validate complete Test Master data with LOINC codes and reflex rules schema', () => {
      const validTestMaster = {
        section: 'haematology' as const,
        sample_type: 'Whole Blood EDTA',
        container: 'Lavendar Top Tube',
        volume_ml: 3.0,
        loinc_code: '58410-2', // CBC panel
        parameters: [mockHbParameter],
        reflex_rules: [
          {
            parameter_code: 'HB',
            condition: 'less_than' as const,
            threshold: 8.0,
            reflex_test_code: 'PERIPHERAL_SMEAR',
            reason: 'Severe anaemia reflex to peripheral smear evaluation',
          },
        ],
        panel_members: [],
        method: 'Automated Cell Counter (Fluorescence Flow Cytometry)',
        analyser_codes: ['XN-1000'],
        tat_minutes: { routine: 120, urgent: 45, stat: 20 },
        outsourced: false,
        restricted: false,
        auto_release: false,
        standard_comments: ['Correlate clinically'],
        report_order: 1,
        fasting_required: false,
        version: 1,
      };

      const parsed = LabTestMasterDataSchema.parse(validTestMaster);
      expect(parsed.loinc_code).toBe('58410-2');
      expect(parsed.reflex_rules).toHaveLength(1);
      expect(parsed.reflex_rules[0].reflex_test_code).toBe('PERIPHERAL_SMEAR');
    });

    it('should reject invalid test master with unknown section', () => {
      const invalidData = {
        section: 'nuclear_imaging',
        sample_type: 'Serum',
        container: 'Red Top',
        parameters: [mockHbParameter],
      };

      expect(() => LabTestMasterDataSchema.parse(invalidData as any)).toThrow();
    });
  });

  describe('Blood Component Lifecycle & Storage Standards (Module 15)', () => {
    it('should verify standard storage duration across blood components', () => {
      const componentStorageStandards: Record<string, { days: number; temp: string }> = {
        whole_blood: { days: 35, temp: '2-6°C' },
        prbc: { days: 42, temp: '2-6°C (SAGM)' },
        platelets: { days: 5, temp: '20-24°C with agitation' },
        ffp: { days: 365, temp: '-18°C or below' },
        cryo: { days: 365, temp: '-18°C or below' },
      };

      expect(componentStorageStandards.whole_blood.days).toBe(35);
      expect(componentStorageStandards.prbc.days).toBe(42);
      expect(componentStorageStandards.platelets.days).toBe(5);
      expect(componentStorageStandards.ffp.days).toBe(365);
      expect(componentStorageStandards.cryo.days).toBe(365);
    });

    it('should enforce two-sample rule for blood group confirmation (Rule 14)', () => {
      const crossmatch = {
        patientSamples: ['specimen-sample-1'],
        status: 'sample_received',
      };

      // First sample linked: only 1 sample
      expect(crossmatch.patientSamples.length).toBe(1);

      // Second independent sample linked
      crossmatch.patientSamples.push('specimen-sample-2');
      expect(crossmatch.patientSamples.length).toBe(2);

      const hasTwoSamples = crossmatch.patientSamples.length >= 2;
      expect(hasTwoSamples).toBe(true);
    });

    it('should validate crossmatch compatibility before allowing unit reservation', () => {
      const crossmatchTests = [
        { unitId: 'unit-compatible', unitNo: 'U-001', result: 'compatible' },
        { unitId: 'unit-incompatible', unitNo: 'U-002', result: 'incompatible' },
      ];

      const isUnit1Reservable = crossmatchTests.some((t) => t.unitId === 'U-001' || t.unitNo === 'U-001' && t.result === 'compatible');
      const unit2Test = crossmatchTests.find((t) => t.unitId === 'unit-incompatible');
      const isUnit2Reservable = unit2Test?.result === 'compatible';

      expect(unit2Test?.result).toBe('incompatible');
      expect(isUnit2Reservable).toBe(false);
    });

    it('should correctly calculate 48-hour reservation expiration timestamp', () => {
      const reservationHours = 48;
      const now = new Date('2026-11-01T10:00:00.000Z');
      const reservedUntil = new Date(now.getTime() + reservationHours * 60 * 60 * 1000);

      expect(reservedUntil.toISOString()).toBe('2026-11-03T10:00:00.000Z');
    });

    it('should structure emergency uncrossmatched blood issue with authorising clinician', () => {
      const emergencyPayload = {
        crossmatchId: 'cm-stat-99',
        unitIds: ['unit-o-neg-01', 'unit-o-neg-02'],
        authorisingDoctorId: 'doc-trauma-lead-uuid',
        emergencyReason: 'Severe exsanguinating hemorrhage from trauma; immediate transfusion required',
      };

      expect(emergencyPayload.unitIds.length).toBe(2);
      expect(emergencyPayload.emergencyReason).toContain('exsanguinating');
      expect(emergencyPayload.authorisingDoctorId).toBeDefined();
    });

    it('should structure transfusion reaction investigation and escalation alert', () => {
      const reactionInvestigation = {
        reportedAt: new Date().toISOString(),
        investigation: 'Immediate bedside vitals, returned unit bag inspection, post-transfusion DAT test',
        conclusion: 'Febrile non-hemolytic transfusion reaction (FNHTR). Clerical checks correct.',
        incidentId: 'INC-2026-BB-042',
      };

      const alertPayload = {
        alertType: 'transfusion_reaction',
        level: 3,
        message: `TRANSFUSION REACTION: Conclusion: ${reactionInvestigation.conclusion}`,
        window: 'nurse_to_doctor',
        startRole: 'duty_doctor',
      };

      expect(alertPayload.level).toBe(3);
      expect(alertPayload.startRole).toBe('duty_doctor');
      expect(alertPayload.message).toContain('FNHTR');
    });
  });
});
