import {
  DraftReportSchema,
  AddendumSchema,
  AmendReportSchema,
  CriticalCallSchema,
  CriticalAckSchema,
} from '../../../src/modules/hospital/radiology/reporting/reporting.schemas';
import { validateNoFoetalSexDisclosure } from '../../../src/modules/hospital/radiology/common/foetalSexGuard';
import { ReportingService } from '../../../src/modules/hospital/radiology/reporting/reporting.service';
import { ImagingResultsService } from '../../../src/modules/hospital/clinical/imaging-results/imagingResults.service';
import * as resultsGating from '../../../src/modules/hospital/clinical/results-gating/resultsGating.service';
import { prisma } from '../../../src/db/prisma';
import * as numbering from '../../../src/modules/hospital/common/numbering';
import * as escalation from '../../../src/modules/hospital/clinical/escalation/escalation.service';

describe('Phase 4 - Reporting, Critical Findings, Doctor Declaration & Preliminary Flow', () => {
  const validHospitalId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const validUserId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
  const validPatientId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';
  const validEncounterId = 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44';
  const validStudyId = 'f0eebc99-9c0b-4ef8-bb6d-6bb9bd380a66';
  const validReportId = '77777777-8888-4999-8aaa-bbbbbbbbbbbb';

  beforeEach(() => {
    jest.spyOn(numbering, 'getNextSequenceNumber').mockImplementation(async (_h, key) => `${String(key).toUpperCase()}-0001`);
    jest.spyOn(resultsGating, 'notifyResultToNurse').mockResolvedValue(null as any);
  });

  describe('1. PC-PNDT Zero-Tolerance Foetal Sex Guard', () => {
    it('should allow valid obstetric ultrasound findings without sex disclosure', () => {
      const validText = 'Single live intrauterine gestation corresponding to 18 weeks 4 days. Normal liquor and placenta.';
      expect(() => validateNoFoetalSexDisclosure(validText)).not.toThrow();
    });

    it('should reject text attempting to disclose male fetus', () => {
      const forbidden = 'Ultrasound examination suggests a male fetus with normal anatomy.';
      expect(() => validateNoFoetalSexDisclosure(forbidden)).toThrow('strictly prohibited');
    });

    it('should reject text attempting to disclose female fetus', () => {
      const forbidden = 'External genitalia identified; female foetus noted.';
      expect(() => validateNoFoetalSexDisclosure(forbidden)).toThrow('strictly prohibited');
    });

    it('should reject informal disclosure terms (boy / girl)', () => {
      const forbidden = 'The fetal development indicates it is a boy.';
      expect(() => validateNoFoetalSexDisclosure(forbidden)).toThrow('strictly prohibited');
    });

    it('should reject vernacular terms (ladka / ladki)', () => {
      const forbidden = 'Patient informed that fetus is ladka.';
      expect(() => validateNoFoetalSexDisclosure(forbidden)).toThrow('strictly prohibited');
    });

    it('should recursively scan nested objects and arrays for foetal sex terms', () => {
      const nestedReport = {
        technique: 'Transabdominal 2D USG',
        findings: {
          growth: 'Appropriate for gestational age',
          notes: ['Placenta anterior', 'Female fetus identified'],
        },
        impression: 'Normal study',
      };
      expect(() => validateNoFoetalSexDisclosure(nestedReport)).toThrow('strictly prohibited');
    });
  });

  describe('2. Reporting Schemas Validation', () => {
    it('should validate DraftReportSchema with findings and impression', () => {
      const valid = {
        technique: 'Helical CT scan of the abdomen and pelvis with IV contrast',
        findings: 'Normal liver, gallbladder, spleen, and pancreas. Appendix is dilated at 9mm with wall thickening.',
        impression: 'Acute uncomplicated appendicitis.',
        recommendations: 'Surgical evaluation recommended.',
        is_critical: false,
      };
      const result = DraftReportSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should validate AddendumSchema with minimum length check', () => {
      const valid = { text: 'Subsequent review with MRI abdomen confirms simple hepatic cyst.' };
      expect(AddendumSchema.safeParse(valid).success).toBe(true);

      const invalid = { text: 'No' }; // too short (< 5)
      expect(AddendumSchema.safeParse(invalid).success).toBe(false);
    });

    it('should validate AmendReportSchema requiring reason and updated impression', () => {
      const valid = {
        reason: 'Typographical correction in laterality: lesion is in left hepatic lobe, not right.',
        impression: 'Left hepatic lobe haemangioma.',
      };
      expect(AmendReportSchema.safeParse(valid).success).toBe(true);

      const invalid = {
        reason: 'Fix', // reason < 5 chars
        impression: '',
      };
      expect(AmendReportSchema.safeParse(invalid).success).toBe(false);
    });

    it('should enforce read_back_confirmed = true for CriticalCallSchema', () => {
      const valid = {
        called_to_name: 'Dr. Anand (Treating Physician)',
        called_to_phone: '+91 9876543210',
        read_back_confirmed: true,
        notes: 'Verbal communication of acute tension pneumothorax completed at 15:45.',
      };
      expect(CriticalCallSchema.safeParse(valid).success).toBe(true);

      const invalid = {
        called_to_name: 'Dr. Anand',
        read_back_confirmed: false,
        notes: 'Left voicemail',
      };
      expect(CriticalCallSchema.safeParse(invalid).success).toBe(false);
    });
  });

  describe('3. Reporting Service & Lifecycle Gates', () => {
    it('should draft a report and reject if foetal sex is included', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        patientId: validPatientId,
        encounterId: validEncounterId,
      } as any);

      await expect(
        ReportingService.draftReport(validHospitalId, validStudyId, validUserId, {
          impression: 'Fetus looks like a boy',
          is_critical: false,
        })
      ).rejects.toThrow('strictly prohibited');
    });

    it('should block report sign-off if statutory registration number is missing or expired', async () => {
      jest.spyOn(prisma.radiologyReport, 'findFirst').mockResolvedValueOnce({
        id: validReportId,
        hospitalId: validHospitalId,
        status: 'draft',
        study: { procedureCode: 'XR-CHEST', orderIds: [] },
        encounter: { doctorUserId: null },
      } as any);

      // User profile with expired clinical registration
      jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: validUserId,
        profile: {
          clinical: {
            registration_no: 'MCI-12345',
            registration_expiry: '2020-01-01', // Expired
          },
        },
      } as any);

      await expect(
        ReportingService.signReport(validHospitalId, validReportId, validUserId)
      ).rejects.toThrow('Valid statutory medical council registration');
    });

    it('should block obstetric ultrasound report sign-off if Form F declaration is missing', async () => {
      jest.spyOn(prisma.radiologyReport, 'findFirst').mockResolvedValueOnce({
        id: validReportId,
        hospitalId: validHospitalId,
        status: 'draft',
        studyId: validStudyId,
        study: { procedureCode: 'USG-OBS-ANOMALY', orderIds: [] },
        encounter: { doctorUserId: null },
      } as any);

      // User profile with valid future clinical registration
      jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: validUserId,
        profile: {
          clinical: {
            registration_no: 'MCI-12345',
            registration_expiry: '2028-12-31', // Future valid
          },
        },
      } as any);

      // Master item is marked obstetric
      jest.spyOn(prisma.masterItem, 'findFirst').mockResolvedValueOnce({
        code: 'USG-OBS-ANOMALY',
        data: { obstetric: true },
      } as any);

      // No completed doctor declaration in obstetric_forms
      jest.spyOn(prisma.obstetricForm, 'findFirst').mockResolvedValueOnce(null);

      await expect(
        ReportingService.signReport(validHospitalId, validReportId, validUserId)
      ).rejects.toThrow('Doctor declaration under PC-PNDT Form F must be signed');
    });

    it('should successfully sign a report and transition status to signed', async () => {
      jest.spyOn(prisma.radiologyReport, 'findFirst').mockResolvedValueOnce({
        id: validReportId,
        hospitalId: validHospitalId,
        reportNo: 'RAD-2026-0001',
        status: 'draft',
        studyId: validStudyId,
        isCritical: false,
        impression: 'Normal chest radiograph',
        study: { procedureCode: 'XR-CHEST', orderIds: ['11111111-2222-4333-8444-555555555555'] },
        encounter: { doctorUserId: null },
      } as any);

      jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: validUserId,
        profile: {
          clinical: {
            registration_no: 'MCI-99999',
            registration_expiry: '2029-01-01',
          },
        },
      } as any);

      jest.spyOn(prisma.masterItem, 'findFirst').mockResolvedValueOnce({
        code: 'XR-CHEST',
        data: { obstetric: false },
      } as any);

      jest.spyOn(prisma.radiologyReport, 'update').mockResolvedValueOnce({
        id: validReportId,
        status: 'signed',
        signedBy: validUserId,
      } as any);

      jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({ id: validStudyId, status: 'reported' } as any);
      jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 });

      const signed = await ReportingService.signReport(validHospitalId, validReportId, validUserId);
      expect(signed.status).toBe('signed');
      expect(signed.signedBy).toBe(validUserId);
    });

    it('should allow appending an addendum to a signed report', async () => {
      jest.spyOn(prisma.radiologyReport, 'findFirst').mockResolvedValueOnce({
        id: validReportId,
        hospitalId: validHospitalId,
        status: 'signed',
        reportNo: 'RAD-2026-0001',
        studyId: validStudyId,
        addenda: [],
        study: { procedureName: 'Chest X-Ray' },
        encounter: { doctorUserId: null },
      } as any);

      jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: validUserId,
        profile: {
          clinical: {
            registration_no: 'MCI-99999',
            registration_expiry: '2029-01-01',
          },
        },
      } as any);

      (jest.spyOn(prisma.radiologyReport, 'update') as any).mockImplementationOnce(async ({ data }: any) => {
        return {
          id: validReportId,
          status: 'signed',
          addenda: data.addenda,
        } as any;
      });

      const updated = await ReportingService.addAddendum(validHospitalId, validReportId, validUserId, {
        text: 'Patient was re-examined in the clinic; findings correlated with persistent cough.',
      });

      const addenda = (updated.addenda as any[]) || [];
      expect(addenda.length).toBe(1);
      expect(addenda[0].author_id).toBe(validUserId);
    });

    it('should record critical verbal call with read-back and raise escalating alert', async () => {
      const mockAlertId = 'alert-uuid-1111-2222-3333-444444444444';

      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        encounterId: validEncounterId,
        patientId: validPatientId,
        orderIds: ['11111111-2222-4333-8444-555555555555'],
      } as any);

      jest.spyOn(prisma.radiologyReport, 'findFirst').mockResolvedValueOnce({
        id: validReportId,
        hospitalId: validHospitalId,
        criticalCalls: [],
      } as any);

      jest.spyOn(prisma.radiologyReport, 'update').mockResolvedValueOnce({ id: validReportId } as any);
      jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 });
      jest.spyOn(escalation, 'createEscalatingAlert').mockResolvedValueOnce({ id: mockAlertId } as any);

      const result = await ReportingService.recordCriticalCall(
        validHospitalId,
        validStudyId,
        validUserId,
        {
          called_to_name: 'Dr. Meena (Emergency Resident)',
          read_back_confirmed: true,
          notes: 'Acute intracranial haemorrhage with 5mm midline shift communicated immediately.',
        }
      );

      expect(result.success).toBe(true);
      expect(result.alert_id).toBe(mockAlertId);
      expect(result.call_record.read_back_confirmed).toBe(true);
    });

    it('should mark a report as preliminary when policy allows', async () => {
      jest.spyOn(prisma.radiologyReport, 'findFirst').mockResolvedValueOnce({
        id: validReportId,
        hospitalId: validHospitalId,
        status: 'draft',
        reportNo: 'RAD-PRE-001',
        studyId: validStudyId,
        impression: 'Suspected undisplaced hairline fracture left radius',
        study: { procedureName: 'X-Ray Wrist', orderIds: ['11111111-2222-4333-8444-555555555555'] },
        encounter: { doctorUserId: null },
      } as any);

      jest.spyOn(prisma.hospitalSetting, 'findUnique').mockResolvedValueOnce({
        hospitalId: validHospitalId,
        section: 'radiology',
        value: { preliminary_allowed: true },
      } as any);

      jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: validUserId,
        profile: {
          clinical: {
            registration_no: 'MCI-88888',
            registration_expiry: '2029-01-01',
          },
        },
      } as any);

      jest.spyOn(prisma.radiologyReport, 'update').mockResolvedValueOnce({
        id: validReportId,
        status: 'preliminary',
        reportNo: 'RAD-PRE-001',
      } as any);

      jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 });

      const prelim = await ReportingService.preliminaryReport(validHospitalId, validReportId, validUserId);
      expect(prelim.status).toBe('preliminary');
    });

    it('should block preliminary report if preliminary_allowed is false in hospital settings', async () => {
      jest.spyOn(prisma.radiologyReport, 'findFirst').mockResolvedValueOnce({
        id: validReportId,
        hospitalId: validHospitalId,
        status: 'draft',
        study: { procedureName: 'X-Ray Wrist', orderIds: [] },
        encounter: { doctorUserId: null },
      } as any);

      jest.spyOn(prisma.hospitalSetting, 'findUnique').mockResolvedValueOnce({
        hospitalId: validHospitalId,
        section: 'radiology',
        value: { preliminary_allowed: false },
      } as any);

      await expect(
        ReportingService.preliminaryReport(validHospitalId, validReportId, validUserId)
      ).rejects.toMatchObject({ code: 'PRELIMINARY_NOT_ALLOWED', status: 403 });
    });

    it('should amend a signed report by creating v2 and marking v1 as superseded', async () => {
      const v1Id = 'v1-report-uuid-1111';
      jest.spyOn(prisma.radiologyReport, 'findFirst').mockResolvedValueOnce({
        id: v1Id,
        hospitalId: validHospitalId,
        reportNo: 'RAD-2026-0005',
        version: 1,
        status: 'signed',
        studyId: validStudyId,
        patientId: validPatientId,
        encounterId: validEncounterId,
        technique: 'Plain CT brain',
        comparison: null,
        comparisonStudyIds: [],
        findings: 'Small hypodensity in right basal ganglia',
        impression: 'Right basal ganglia lacunar infarct',
        study: { procedureName: 'CT Brain Plain', orderIds: ['22222222-3333-4444-8555-666666666666'] },
        encounter: { doctorUserId: null },
      } as any);

      jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: validUserId,
        profile: {
          clinical: {
            registration_no: 'MCI-88888',
            registration_expiry: '2029-01-01',
          },
        },
      } as any);

      jest.spyOn(prisma.radiologyReport, 'update').mockResolvedValueOnce({
        id: v1Id,
        status: 'superseded',
      } as any);

      jest.spyOn(prisma.radiologyReport, 'create').mockResolvedValueOnce({
        id: 'v2-report-uuid-2222',
        reportNo: 'RAD-2026-0005',
        version: 2,
        status: 'signed',
        amendReason: 'Correction after review with senior neuroradiologist',
        impression: 'Prominent Virchow-Robin space, not an infarct',
      } as any);

      jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 });

      const amended = await ReportingService.amendReport(validHospitalId, v1Id, validUserId, {
        reason: 'Correction after review with senior neuroradiologist',
        impression: 'Prominent Virchow-Robin space, not an infarct',
      });

      expect(amended.version).toBe(2);
      expect(amended.status).toBe('signed');
    });

    it('should acknowledge a critical radiology finding and update alerts', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        encounterId: validEncounterId,
        orderIds: ['order-uuid-3'],
      } as any);

      jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 });
      jest.spyOn(prisma.alert, 'updateMany').mockResolvedValueOnce({ count: 1 });

      const ack = await ReportingService.acknowledgeCriticalFinding(
        validHospitalId,
        validStudyId,
        validUserId,
        { notes: 'Attending notified and patient scheduled for immediate angio' }
      );

      expect(ack.success).toBe(true);
      expect(ack.acknowledged_at).toBeDefined();
    });
  });

  describe('4. Shared Clinical Imaging Results Service', () => {
    it('should return published imaging results for an encounter', async () => {
      jest.spyOn(prisma.imagingStudy, 'findMany').mockResolvedValueOnce([
        {
          id: validStudyId,
          accessionNo: 'ACC-001',
          procedureCode: 'CT-HEAD',
          procedureName: 'CT Head Plain',
          modality: 'CT',
          bodyPart: 'Head',
          scheduledStart: new Date('2026-11-04T10:00:00Z'),
          status: 'reported',
          reports: [
            {
              id: validReportId,
              reportNo: 'RAD-001',
              version: 1,
              status: 'signed',
              technique: 'Plain axial CT scans',
              comparison: null,
              findings: 'No intracranial haemorrhage. Ventricles are normal.',
              impression: 'Normal plain CT head.',
              recommendations: null,
              measurements: {},
              isCritical: false,
              signedByUser: { name: 'Dr. Suresh (Radiologist)' },
              signedAt: new Date('2026-11-04T11:00:00Z'),
              addenda: [],
              amendReason: null,
            },
          ],
          patient: {
            id: validPatientId,
            patientNo: 'PAT-001',
            fullName: 'Jane Doe',
            dob: new Date('1990-01-01'),
            gender: 'female',
          },
        } as any,
      ]);

      const results = await ImagingResultsService.getEncounterImagingResults(
        validHospitalId,
        validEncounterId,
        validUserId
      );

      expect(results.length).toBe(1);
      expect(results[0].procedure_code).toBe('CT-HEAD');
      expect(results[0].report?.impression).toBe('Normal plain CT head.');
      expect(results[0].report?.signed_by).toBe('Dr. Suresh (Radiologist)');
    });
  });

  describe('5. Results Gating Discharge Block Prevention', () => {
    it('should block discharge when an unreviewed signed radiology report exists', async () => {
      jest.spyOn(prisma.hospitalSetting, 'findUnique').mockResolvedValueOnce({
        hospitalId: validHospitalId,
        section: 'clinical',
        value: { require_result_review_before_discharge: true },
      } as any);

      jest.spyOn(prisma.serviceOrder, 'findMany')
        .mockResolvedValueOnce([]) // unacknowledgedCritical = []
        .mockResolvedValueOnce([
          {
            id: 'unreviewed-order-uuid',
            orderNo: 'ORD-RAD-09',
            orderType: 'radiology',
            serviceName: 'CT Chest with Contrast',
            resultStatus: 'final',
            resultReadyAt: new Date(),
          },
        ] as any); // unreviewedResults

      jest.spyOn(prisma.alert, 'findMany').mockResolvedValueOnce([]); // nurseUnacknowledgedCritical

      const gating = await resultsGating.checkResultsGating(validHospitalId, validEncounterId);
      expect(gating.canDischarge).toBe(false);
      expect(gating.reasons.some((r) => r.includes('completed diagnostic result(s) have not been reviewed'))).toBe(true);
    });

    it('should allow discharge when all radiology results are reviewed and critical findings acknowledged', async () => {
      jest.spyOn(prisma.hospitalSetting, 'findUnique').mockResolvedValueOnce({
        hospitalId: validHospitalId,
        section: 'clinical',
        value: { require_result_review_before_discharge: true },
      } as any);

      jest.spyOn(prisma.serviceOrder, 'findMany')
        .mockResolvedValueOnce([]) // unacknowledgedCritical = []
        .mockResolvedValueOnce([]); // unreviewedResults = []

      jest.spyOn(prisma.alert, 'findMany').mockResolvedValueOnce([]); // nurseUnacknowledgedCritical

      const gating = await resultsGating.checkResultsGating(validHospitalId, validEncounterId);
      expect(gating.canDischarge).toBe(true);
      expect(gating.reasons.length).toBe(0);
    });
  });
});
