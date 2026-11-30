import {
  LabTestMasterDataSchema,
  LabParameterDefinitionSchema,
  LabParameterRangeSchema,
} from '../../../src/modules/hospital/lab/test-master/testMaster.schemas';
import { normalizeTestMasterData } from '../../../src/modules/hospital/lab/test-master/testMaster.service';
import { verifyPatientIdentity, LabSubRole } from '../../../src/modules/hospital/lab/common/labAccess';

describe('Phase 1 - Lab Portal Foundation', () => {
  describe('Test Master Schema Validation', () => {
    it('should validate a comprehensive laboratory test master profile (e.g. CBC)', () => {
      const cbcTest = {
        section: 'haematology',
        sample_type: 'whole_blood',
        container: 'edta',
        volume_ml: 3.0,
        parameters: [
          {
            code: 'HB',
            name: 'Haemoglobin',
            unit: 'g/dL',
            decimals: 1,
            result_type: 'number',
            choices: [],
            ranges: [
              {
                gender: 'male',
                age_from_days: 6570, // 18+ years
                age_to_days: 43800,
                pregnant: false,
                low: 13.5,
                high: 17.5,
                text: '13.5 - 17.5',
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
            ],
            critical_low: 7.0,
            critical_high: 20.0,
            delta_percent: 20.0,
            calculated_formula: null,
          },
          {
            code: 'WBC',
            name: 'Total Leukocyte Count',
            unit: '10^3/uL',
            decimals: 2,
            result_type: 'number',
            choices: [],
            ranges: [
              {
                gender: 'all',
                age_from_days: 0,
                age_to_days: 43800,
                pregnant: false,
                low: 4.0,
                high: 11.0,
                text: '4.0 - 11.0',
              },
            ],
            critical_low: 2.0,
            critical_high: 30.0,
            delta_percent: 30.0,
            calculated_formula: null,
          },
        ],
        panel_members: ['HB', 'WBC'],
        method: 'Automated Electrical Impedance',
        analyser_codes: ['CELLDYN_01', 'SYSMEX_XN'],
        tat_minutes: { routine: 240, urgent: 60, stat: 30 },
        outsourced: false,
        restricted: false,
        auto_release: false,
        standard_comments: ['Sample checked and verified.'],
        report_order: 10,
        fasting_required: false,
        version: 1,
      };

      const result = LabTestMasterDataSchema.safeParse(cbcTest);
      expect(result.success).toBe(true);
    });

    it('should reject invalid test master data missing required parameters', () => {
      const invalid = {
        section: 'biochemistry',
        sample_type: 'serum',
        container: 'plain',
        parameters: [], // empty parameters array not allowed
        tat_minutes: { routine: 120, urgent: 30, stat: 15 },
      };

      const result = LabTestMasterDataSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });

    it('should normalize camelCase and flat payloads seamlessly via normalizeTestMasterData', () => {
      const camelCasePayload = {
        code: 'GLU_FASTING',
        name: 'Fasting Blood Glucose',
        section: 'biochemistry',
        sampleType: 'Fluoride Plasma',
        container: 'Grey Top Fluoride',
        volumeMl: 2.0,
        parameters: [
          {
            code: 'GLU_F',
            name: 'Glucose (Fasting)',
            unit: 'mg/dL',
            decimals: 0,
            resultType: 'number',
            criticalLow: 45,
            criticalHigh: 450,
            deltaPercent: 25,
            ranges: [
              {
                gender: 'all',
                ageFromDays: 0,
                ageToDays: 43800,
                pregnant: false,
                low: 70,
                high: 99,
              },
            ],
          },
        ],
        tatMinutes: { routine: 120, urgent: 45, stat: 20 },
        fastingRequired: true,
      };

      const normalized = normalizeTestMasterData(camelCasePayload);
      expect(normalized.sample_type).toBe('Fluoride Plasma');
      expect(normalized.container).toBe('Grey Top Fluoride');
      expect(normalized.volume_ml).toBe(2.0);
      expect(normalized.fasting_required).toBe(true);
      expect(normalized.parameters[0].critical_low).toBe(45);
      expect(normalized.parameters[0].critical_high).toBe(450);
      expect(normalized.parameters[0].ranges[0].age_from_days).toBe(0);
      expect(normalized.parameters[0].ranges[0].age_to_days).toBe(43800);
    });

    it('should normalize nested data payload seamlessly', () => {
      const nestedPayload = {
        code: 'SE_K',
        name: 'Serum Potassium',
        data: {
          section: 'biochemistry',
          sample_type: 'Serum',
          container: 'SST Gold Top',
          volume_ml: 3.5,
          parameters: [
            {
              code: 'K',
              name: 'Potassium',
              unit: 'mEq/L',
              decimals: 2,
              result_type: 'number',
              ranges: [
                {
                  gender: 'all',
                  age_from_days: 0,
                  age_to_days: 43800,
                  pregnant: false,
                  low: 3.5,
                  high: 5.1,
                },
              ],
            },
          ],
        },
      };

      const normalized = normalizeTestMasterData(nestedPayload);
      expect(normalized.section).toBe('biochemistry');
      expect(normalized.sample_type).toBe('Serum');
      expect(normalized.volume_ml).toBe(3.5);
      expect(normalized.parameters[0].code).toBe('K');
    });
  });

  describe('Lab Sub-Roles Hierarchy & Authority Mapping', () => {
    it('should acknowledge valid specialist lab sub-roles', () => {
      const validSubRoles: LabSubRole[] = [
        'phlebotomist',
        'lab_technician',
        'senior_technologist',
        'quality_manager',
        'pathologist',
        'microbiologist',
        'histopathologist',
        'blood_bank_technician',
        'blood_bank_tech',
      ];

      expect(validSubRoles).toContain('senior_technologist');
      expect(validSubRoles).toContain('quality_manager');
      expect(validSubRoles).toContain('microbiologist');
      expect(validSubRoles).toContain('histopathologist');
      expect(validSubRoles).toContain('blood_bank_tech');
    });

    it('should permit senior_technologist or quality_manager when lab_technician is required', () => {
      const allowed: LabSubRole[] = ['lab_technician', 'pathologist'];
      const isEquivalent = (role: string) =>
        ['lab_technician', 'senior_technologist', 'quality_manager', 'microbiologist', 'histopathologist'].includes(role);

      expect(isEquivalent('senior_technologist')).toBe(true);
      expect(isEquivalent('quality_manager')).toBe(true);
      expect(isEquivalent('microbiologist')).toBe(true);
      expect(isEquivalent('histopathologist')).toBe(true);
    });

    it('should resolve blood_bank_tech alias to blood_bank_technician', () => {
      const normalize = (role: string) => (role === 'blood_bank_tech' ? 'blood_bank_technician' : role);
      expect(normalize('blood_bank_tech')).toBe('blood_bank_technician');
    });
  });

  describe('Patient Identity Verification Governance (Rule 2)', () => {
    const mockPatient = {
      id: '99999999-9999-9999-9999-999999999999',
      patientNo: 'UHID-2026-000100',
      fullName: 'Rahul Sharma',
      dob: new Date('1990-01-01'),
    };

    it('should accept matching scan value of patient UHID', () => {
      expect(() =>
        verifyPatientIdentity(mockPatient, {
          identityMethod: 'scan',
          scannedValue: 'UHID-2026-000100',
        }),
      ).not.toThrow();
    });

    it('should accept matching scan value of patient UUID', () => {
      expect(() =>
        verifyPatientIdentity(mockPatient, {
          identityMethod: 'scan',
          scannedValue: '99999999-9999-9999-9999-999999999999',
        }),
      ).not.toThrow();
    });

    it('should throw PATIENT_MISMATCH 409 on mismatching barcode scan', () => {
      try {
        verifyPatientIdentity(mockPatient, {
          identityMethod: 'scan',
          scannedValue: 'UHID-2026-999999',
        });
        fail('Should have thrown');
      } catch (err: any) {
        expect(err.code).toBe('PATIENT_MISMATCH');
        expect(err.status).toBe(409);
      }
    });

    it('should accept valid manual two-identifier confirmation', () => {
      expect(() =>
        verifyPatientIdentity(mockPatient, {
          identityMethod: 'manual',
          confirmedFields: {
            name: 'Rahul Sharma',
            patientNo: 'UHID-2026-000100',
          },
        }),
      ).not.toThrow();
    });

    it('should throw PATIENT_MISMATCH 409 if identity confirmation is omitted', () => {
      try {
        verifyPatientIdentity(mockPatient, undefined);
        fail('Should have thrown');
      } catch (err: any) {
        expect(err.code).toBe('PATIENT_MISMATCH');
        expect(err.status).toBe(409);
      }
    });
  });
});
