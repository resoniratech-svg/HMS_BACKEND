import {
  RadiologyProcedureDataSchema,
  CreateProcedureSchema,
  MachineSchema,
  CreateImagingRoomSchema,
  UpdateImagingRoomSchema,
  MachineDownSchema,
  EquipmentLogSchema,
  StartupCheckSchema,
  QualityCheckSchema,
  KitCheckSchema,
} from '../../../src/modules/hospital/radiology/equipment/equipment.schemas';
import { normalizeProcedureData } from '../../../src/modules/hospital/radiology/equipment/equipment.service';
import {
  verifyRadiologyPatientIdentity,
  sanitizePatientForRadiology,
  RadiologySubRole,
  verifyPcpndtAuthorization,
} from '../../../src/modules/hospital/radiology/common/radiologyAccess';
import { validateNoFoetalSexDisclosure } from '../../../src/modules/hospital/radiology/common/foetalSexGuard';
import { hasValidClinicalRegistration } from '../../../src/modules/hospital/common/hospitalAuthorize';
import { prisma } from '../../../src/db/prisma';

describe('Phase 1 - Radiology Portal Foundation', () => {
  describe('Radiology Procedure Master Schema Validation', () => {
    it('should validate a comprehensive CT procedure profile (e.g. CT Abdomen with Contrast)', () => {
      const ctAbdomen = {
        modality: 'ct',
        body_part: 'abdomen',
        contrast_default: 'required',
        contrast_type: 'iodinated',
        preparation_text: 'Fasting 4 hours before scan. Hydration protocol recommended.',
        fasting_hours: 4,
        slot_minutes: 20,
        tat_minutes: {
          scan_routine: 120,
          scan_stat: 30,
          report_routine: 240,
          report_stat: 60,
        },
        critical_findings: ['active_extravasation', 'pneumoperitoneum', 'aortic_dissection'],
        consent_required: true,
        radiologist_present: false,
        ionising: true,
        obstetric: false,
        safety_checklist_code: 'CT_CONTRAST_V1',
        version: 1,
      };

      const result = RadiologyProcedureDataSchema.safeParse(ctAbdomen);
      expect(result.success).toBe(true);
    });

    it('should validate an Obstetric Ultrasound profile requiring Form F', () => {
      const usgObstetric = {
        modality: 'usg',
        body_part: 'pelvis',
        contrast_default: 'none',
        slot_minutes: 30,
        tat_minutes: {
          scan_routine: 60,
          scan_stat: 15,
          report_routine: 120,
          report_stat: 30,
        },
        critical_findings: ['ectopic_pregnancy', 'placental_abruption', 'absent_fetal_heartbeat'],
        consent_required: true,
        radiologist_present: true,
        ionising: false,
        obstetric: true,
        safety_checklist_code: 'USG_OBSTETRIC_V1',
        version: 1,
      };

      const result = RadiologyProcedureDataSchema.safeParse(usgObstetric);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.obstetric).toBe(true);
        expect(result.data.ionising).toBe(false);
      }
    });

    it('should reject invalid procedure modality', () => {
      const invalid = {
        modality: 'biochemistry', // not a valid radiology modality
        slot_minutes: 20,
      };

      const result = RadiologyProcedureDataSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });

    it('should normalize nested or flat procedure master input', () => {
      const rawInput = {
        code: 'CT-CHEST-HRCT',
        name: 'HRCT Chest',
        modality: 'ct',
        bodyPart: 'chest',
        contrastDefault: 'none',
        slotMinutes: 15,
        ionising: true,
      };

      const normalized = normalizeProcedureData(rawInput);
      expect(normalized.modality).toBe('ct');
      expect(normalized.body_part).toBe('chest');
      expect(normalized.contrast_default).toBe('none');
      expect(normalized.slot_minutes).toBe(15);
      expect(normalized.ionising).toBe(true);
    });
  });

  describe('Imaging Rooms & Machine Schema Validation', () => {
    it('should validate an imaging room with equipment and working hours', () => {
      const roomPayload = {
        name: 'CT Scan Suite 1',
        modality: 'ct',
        working_hours: { start: '08:00', end: '20:00' },
        breaks: [{ start: '13:00', end: '14:00', label: 'Lunch' }],
        emergency_slots: 2,
        machines: [
          {
            code: 'CT-SOMATOM-01',
            make: 'Siemens',
            model: 'Somatom go.Top 128',
            pacs_ae_title: 'SOMATOM_CT1',
            status: 'working',
          },
        ],
      };

      const result = UpdateImagingRoomSchema.safeParse(roomPayload);
      expect(result.success).toBe(true);
    });

    it('should validate machine status transitions to down', () => {
      const machine = {
        code: 'MRI-MAGNETOM-01',
        make: 'Siemens',
        model: 'Magnetom Altea 1.5T',
        status: 'down',
        down_since: new Date().toISOString(),
        down_reason: 'Helium cold head pressure fluctuation',
      };

      const result = MachineSchema.safeParse(machine);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.status).toBe('down');
        expect(result.data.down_reason).toBe('Helium cold head pressure fluctuation');
      }
    });
  });

  describe('Equipment Quality & Log Schema Validation (qc_runs)', () => {
    it('should validate daily startup check log', () => {
      const startup = {
        entry_type: 'startup_check',
        machine_code: 'CT-01',
        rule_result: 'pass',
        details: { warm_up_done: true, detector_calibration: 'ok', air_calibration: 'passed' },
      };

      const result = EquipmentLogSchema.safeParse(startup);
      expect(result.success).toBe(true);
    });

    it('should validate phantom quality check log', () => {
      const quality = {
        entry_type: 'quality_check',
        machine_code: 'MRI-01',
        rule_result: 'pass',
        details: { phantom_type: 'ACR', snr_measured: 120.5, field_homogeneity_ppm: 0.8 },
      };

      const result = EquipmentLogSchema.safeParse(quality);
      expect(result.success).toBe(true);
    });

    it('should validate contrast reaction kit check log', () => {
      const kitCheck = {
        entry_type: 'kit_check',
        machine_code: 'CT-ROOM-1',
        rule_result: 'pass',
        details: {
          adrenaline_ampoules_checked: true,
          hydrocortisone_vials_checked: true,
          antihistamine_checked: true,
          oxygen_cylinder_pressure_bar: 150,
          suction_functional: true,
        },
      };

      const result = EquipmentLogSchema.safeParse(kitCheck);
      expect(result.success).toBe(true);
    });
  });

  describe('Radiology Sub-Roles Hierarchy & Authority Mapping', () => {
    it('should acknowledge valid radiology sub-roles', () => {
      const validSubRoles: RadiologySubRole[] = [
        'radiology_desk',
        'radiology_technician',
        'radiologist',
      ];

      expect(validSubRoles).toContain('radiology_desk');
      expect(validSubRoles).toContain('radiology_technician');
      expect(validSubRoles).toContain('radiologist');
    });

    it('should validate clinical registration for signing', () => {
      // Future expiry date -> valid
      const validProfile = {
        clinical: {
          registration_no: 'MCI-12345-RAD',
          registration_expiry: '2028-12-31T23:59:59Z',
        },
      };
      expect(hasValidClinicalRegistration(validProfile)).toBe(true);

      // Expired date -> invalid
      const expiredProfile = {
        clinical: {
          registration_no: 'MCI-12345-RAD',
          registration_expiry: '2020-01-01T00:00:00Z',
        },
      };
      expect(hasValidClinicalRegistration(expiredProfile)).toBe(false);

      // Missing profile -> invalid
      expect(hasValidClinicalRegistration(null)).toBe(false);
      expect(hasValidClinicalRegistration({})).toBe(false);
    });
  });

  describe('Patient Identity Verification Governance (PART T2, D)', () => {
    const mockPatient = {
      id: '88888888-8888-8888-8888-888888888888',
      patientNo: 'UHID-2026-000500',
      fullName: 'Sunita Verma',
      dob: new Date('1985-05-15'),
    };

    const validHospitalId = '11111111-1111-1111-1111-111111111111';
    const validUserId = '22222222-2222-2222-2222-222222222222';
    const validStudyId = '33333333-3333-3333-3333-333333333333';

    it('should accept matching scan value of patient UHID', async () => {
      await expect(
        verifyRadiologyPatientIdentity(
          validHospitalId,
          validUserId,
          validStudyId,
          mockPatient,
          {
            identityMethod: 'scan',
            scannedValue: 'UHID-2026-000500',
          },
        ),
      ).resolves.not.toThrow();
    });

    it('should throw PATIENT_MISMATCH 409 on mismatching barcode scan', async () => {
      await expect(
        verifyRadiologyPatientIdentity(
          validHospitalId,
          validUserId,
          validStudyId,
          mockPatient,
          {
            identityMethod: 'scan',
            scannedValue: 'UHID-2026-999999',
          },
        ),
      ).rejects.toMatchObject({
        code: 'PATIENT_MISMATCH',
        status: 409,
      });
    });

    it('should accept valid manual two-identifier confirmation', async () => {
      await expect(
        verifyRadiologyPatientIdentity(
          validHospitalId,
          validUserId,
          validStudyId,
          mockPatient,
          {
            identityMethod: 'manual',
            confirmedFields: {
              name: 'Sunita Verma',
              patientNo: 'UHID-2026-000500',
            },
          },
        ),
      ).resolves.not.toThrow();
    });

    it('should throw PATIENT_MISMATCH 409 if identity confirmation is omitted', async () => {
      await expect(
        verifyRadiologyPatientIdentity(
          validHospitalId,
          validUserId,
          validStudyId,
          mockPatient,
          undefined,
        ),
      ).rejects.toMatchObject({
        code: 'PATIENT_MISMATCH',
        status: 409,
      });
    });
  });

  describe('Radiology Access Data Sanitization (PART T2)', () => {
    it('should sanitize patient context hiding non-radiology clinical progress notes and prescriptions', () => {
      const fullPatientRecord = {
        id: 'patient-uuid',
        patientNo: 'UHID-1001',
        fullName: 'Anita Roy',
        gender: 'female',
        dob: '1995-04-10T00:00:00Z',
        clinicalNotes: ['Confidential psychiatric history', 'Progress notes'],
        prescriptions: ['Tab Escitalopram 10mg'],
      };

      const study = {
        weightKg: 58.5,
        safety: {
          pregnancy: { status: 'negative', lmp: '2026-10-15' },
          kidney: { test: 'eGFR', value: 95.0, unit: 'mL/min/1.73m2', date: '2026-10-20' },
          mri: { device_details: 'No implants' },
        },
        preparation: { instructions: 'Routine chest X-ray' },
      };

      const clinical = {
        allergies: ['Penicillin'],
        diagnosisText: 'Persistent cough for 2 weeks',
      };

      const sanitized = sanitizePatientForRadiology(fullPatientRecord, { currentBedId: null }, study, clinical);

      expect(sanitized.id).toBe('patient-uuid');
      expect(sanitized.fullName).toBe('Anita Roy');
      expect(sanitized.weightKg).toBe(58.5);
      expect(sanitized.pregnancyStatus).toEqual({ status: 'negative', lmp: '2026-10-15' });
      expect(sanitized.allergies).toEqual(['Penicillin']);
      expect(sanitized.kidneyFunction).toEqual({ test: 'eGFR', value: 95.0, unit: 'mL/min/1.73m2', date: '2026-10-20' });
      expect(sanitized.diagnosisText).toBe('Persistent cough for 2 weeks');

      // Crucial: clinical progress notes and general prescriptions must NOT be exposed
      expect((sanitized as any).clinicalNotes).toBeUndefined();
      expect((sanitized as any).prescriptions).toBeUndefined();
    });
  });

  describe('Statutory PC-PNDT Zero Foetal Sex Guard', () => {
    it('should reject text mentioning foetal gender with 422 FOETAL_SEX_DISCLOSURE_PROHIBITED', () => {
      const prohibitedText = 'Single live intrauterine fetus appears to be a boy.';
      expect(() => validateNoFoetalSexDisclosure(prohibitedText)).toThrow();
      try {
        validateNoFoetalSexDisclosure(prohibitedText);
      } catch (err: any) {
        expect(err.status).toBe(422);
        expect(err.code).toBe('FOETAL_SEX_DISCLOSURE_PROHIBITED');
      }
    });

    it('should reject prohibited JSON key foetal_sex with 422 FOETAL_SEX_DISCLOSURE_PROHIBITED', () => {
      const payloadWithIllegalKey = {
        impression: 'Normal morphology',
        foetal_sex: 'undisclosed',
      };
      expect(() => validateNoFoetalSexDisclosure(payloadWithIllegalKey)).toThrow();
      try {
        validateNoFoetalSexDisclosure(payloadWithIllegalKey);
      } catch (err: any) {
        expect(err.status).toBe(422);
        expect(err.code).toBe('FOETAL_SEX_DISCLOSURE_PROHIBITED');
      }
    });

    it('should permit standard obstetric findings without gender reference', () => {
      const validFinding = {
        impression: 'Single live intrauterine gestation of 20 weeks 3 days with normal anatomical survey.',
        cardiac_activity: 'present',
        fhr_bpm: 146,
      };
      expect(() => validateNoFoetalSexDisclosure(validFinding)).not.toThrow();
    });
  });

  describe('Comprehensive Schemas for Procedures, Rooms & Equipment Logs', () => {
    it('should validate CreateProcedureSchema with flattened procedure properties', () => {
      const input = {
        code: 'MRI-BRAIN-PLAIN',
        name: 'MRI Brain Plain (Non-Contrast)',
        modality: 'mri',
        body_part: 'brain',
        slot_minutes: 30,
        ionising: false,
        contrast_default: 'none',
      };
      const result = CreateProcedureSchema.safeParse(input);
      expect(result.success).toBe(true);
    });

    it('should validate CreateImagingRoomSchema with operating hours and emergency slots', () => {
      const room = {
        code: 'XRAY-SUITE-1',
        name: 'Digital X-Ray Suite 1',
        modality: 'xray',
        working_hours: { start: '08:00', end: '20:00' },
        breaks: [{ start: '13:00', end: '14:00', label: 'Lunch' }],
        emergency_slots: 3,
        machines: [
          {
            code: 'XRAY-01',
            make: 'GE Healthcare',
            model: 'Optima XR646 HD',
            status: 'working',
          },
        ],
      };
      const result = CreateImagingRoomSchema.safeParse(room);
      expect(result.success).toBe(true);
    });

    it('should accept MachineDownSchema using down_reason alias', () => {
      const payload = {
        down_reason: 'Detector board failure; engineer dispatched',
      };
      const result = MachineDownSchema.safeParse(payload);
      expect(result.success).toBe(true);
    });

    it('should validate StartupCheckSchema, QualityCheckSchema, and KitCheckSchema', () => {
      const startup = StartupCheckSchema.safeParse({ interlocks_ok: true, laser_light_ok: true });
      expect(startup.success).toBe(true);

      const quality = QualityCheckSchema.safeParse({ test_type: 'phantom', rule_result: 'pass' });
      expect(quality.success).toBe(true);

      const kit = KitCheckSchema.safeParse({
        adrenaline_available: true,
        hydrocortisone_available: true,
        oxygen_available: true,
        resuscitation_equipment_ok: true,
      });
      expect(kit.success).toBe(true);
    });
  });

  describe('Statutory PC-PNDT Authorization Gate (PART T2, C8)', () => {
    it('should reject radiologist not present in hospital pcpndt_authorised_user_ids', async () => {
      jest.spyOn(prisma.hospitalSetting, 'findUnique').mockResolvedValueOnce({
        id: 'setting-id',
        hospitalId: 'hosp-1',
        section: 'radiology',
        value: {
          pcpndt_authorised_user_ids: ['auth-user-1', 'auth-user-2'],
        },
        createdAt: new Date(),
        updatedAt: new Date(),
      } as any);

      await expect(
        verifyPcpndtAuthorization('hosp-1', 'USG-01', 'unauthorised-radiologist-uuid')
      ).rejects.toMatchObject({
        status: 403,
        code: 'PCPNDT_NOT_AUTHORISED',
      });
    });
  });
});
