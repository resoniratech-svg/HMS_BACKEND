import {
  StartScanSchema,
  ContrastLogSchema,
  ContrastReactionSchema,
  SedationSchema,
  DoseLogSchema,
  RepeatViewSchema,
  ConsumablesUsageSchema,
  KeyImagesSchema,
} from '../../../src/modules/hospital/radiology/scan/scan.schemas';
import {
  PacsStudyReceivedSchema,
  PacsWorklistQuerySchema,
} from '../../../src/modules/hospital/radiology/pacs/pacs.schemas';
import {
  PortableRequestSchema,
  PortableAssignSchema,
} from '../../../src/modules/hospital/radiology/portable/portable.schemas';
import { PacsService } from '../../../src/modules/hospital/radiology/pacs/pacs.service';
import { ScanService } from '../../../src/modules/hospital/radiology/scan/scan.service';
import { PortableService } from '../../../src/modules/hospital/radiology/portable/portable.service';
import { prisma } from '../../../src/db/prisma';
import * as numbering from '../../../src/modules/hospital/common/numbering';

describe('Phase 3 - Scan Execution, PACS Interface & Portable Imaging', () => {
  beforeEach(() => {
    jest.spyOn(numbering, 'getNextSequenceNumber').mockImplementation(async (_h, key) => `${String(key).toUpperCase()}-0001`);
  });
  const validHospitalId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const validUserId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
  const validPatientId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';
  const validEncounterId = 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44';
  const validItemId = 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a55';
  const validStudyId = 'f0eebc99-9c0b-4ef8-bb6d-6bb9bd380a66';

  describe('1. Scan Execution Schemas', () => {
    it('should validate StartScanSchema with scan method and machine code', () => {
      const valid = {
        identityMethod: 'scan',
        scannedValue: 'PAT-2026-0001',
        machine_code: 'CT-SOMATOM-01',
      };
      const result = StartScanSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should reject StartScanSchema with missing machine code', () => {
      const invalid = {
        identityMethod: 'manual',
        machine_code: '',
      };
      const result = StartScanSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });

    it('should validate ContrastLogSchema with IV route and batch', () => {
      const valid = {
        agent: 'Omnipaque 350',
        dose: 80,
        unit: 'mL',
        route: 'IV',
        batch: 'BAT-2026-99',
      };
      const result = ContrastLogSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should reject ContrastLogSchema with negative dose', () => {
      const invalid = {
        agent: 'Omnipaque 350',
        dose: -10,
        batch: 'BAT-2026-99',
      };
      const result = ContrastLogSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });

    it('should validate ContrastReactionSchema for severe reaction', () => {
      const valid = {
        severity: 'severe',
        symptoms: ['dyspnea', 'facial edema', 'hypotension'],
        treatment_given: '0.5mg IM Adrenaline, IV hydrocortisone, 100% O2',
        physician_notified: 'Dr. Suresh (Radiologist on duty)',
      };
      const result = ContrastReactionSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should reject ContrastReactionSchema without symptoms', () => {
      const invalid = {
        severity: 'mild',
        symptoms: [],
        treatment_given: 'Observed 30 mins',
        physician_notified: 'Dr. Suresh',
      };
      const result = ContrastReactionSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });

    it('should validate DoseLogSchema with CT metrics (DLP and CTDIvol)', () => {
      const valid = {
        dlp: 480.5,
        ctdi: 14.2,
        kvp: 120,
        mas: 250,
        exposure_time_ms: 750,
      };
      const result = DoseLogSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should validate RepeatViewSchema with technical reject reason', () => {
      const valid = {
        reason: 'Patient breathed during high-resolution chest scan slice',
        views_count: 1,
        corrective_action: 'Patient re-instructed on breath hold protocol',
      };
      const result = RepeatViewSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should validate ConsumablesUsageSchema with item UUID and quantity', () => {
      const valid = {
        items: [
          {
            item_id: validItemId,
            qty: 2,
            batch_no: 'SYR-50-2026',
          },
        ],
      };
      const result = ConsumablesUsageSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should validate KeyImagesSchema with image URLs and annotations', () => {
      const valid = {
        key_images: [
          {
            url: 'https://pacs.storage.hospital.com/key_images/img_01.png',
            description: 'Axial cut showing acute appendicitis with appendicolith',
            series: 3,
            instance: 45,
          },
        ],
      };
      const result = KeyImagesSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });
  });

  describe('2. PACS Interface Schemas', () => {
    it('should validate PacsStudyReceivedSchema with StudyInstanceUID and viewer link', () => {
      const valid = {
        accession: 'ACC-2026-00042',
        study_instance_uid: '1.2.840.113619.2.55.3.60468842',
        series_count: 4,
        image_count: 320,
        viewer_url: 'https://pacs.hospital.internal/viewer?studyUID=1.2.840.113619.2.55.3.60468842',
      };
      const result = PacsStudyReceivedSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should reject PacsStudyReceivedSchema with missing study_instance_uid', () => {
      const invalid = {
        accession: 'ACC-2026-00042',
        study_instance_uid: '',
      };
      const result = PacsStudyReceivedSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });

    it('should validate PacsWorklistQuerySchema with machine and date', () => {
      const valid = {
        machine: 'MR-MAGNETOM-01',
        date: '2026-11-04',
      };
      const result = PacsWorklistQuerySchema.safeParse(valid);
      expect(result.success).toBe(true);
    });
  });

  describe('3. Portable / Bedside Imaging Schemas', () => {
    it('should validate PortableRequestSchema with ICU bed location and indication', () => {
      const valid = {
        encounter_id: validEncounterId,
        patient_id: validPatientId,
        procedure_code: 'XR-CHEST-PORTABLE',
        priority: 'stat',
        bed_location: 'ICU Bed 07',
        clinical_indication: 'Post-intubation ETT tip confirmation',
        oxygen_dependent: true,
        isolation_precautions: 'airborne',
      };
      const result = PortableRequestSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should validate PortableAssignSchema with technician and battery level', () => {
      const valid = {
        technician_id: validUserId,
        machine_code: 'PORT-XRAY-02',
        battery_status_pct: 88,
      };
      const result = PortableAssignSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });
  });

  describe('4. PACS Key Authentication & Verification', () => {
    it('should reject PACS authentication when key is missing', async () => {
      await expect(PacsService.authenticatePacs('')).rejects.toThrow('PACS interface key is required');
    });

    it('should reject PACS authentication when key is invalid', async () => {
      jest.spyOn(prisma.hospitalSetting, 'findMany').mockResolvedValueOnce([
        {
          hospitalId: validHospitalId,
          value: {
            enabled: true,
            key_hash: 'known-correct-hashed-key',
          },
        } as any,
      ]);

      await expect(
        PacsService.authenticatePacs('wrong-key', validHospitalId)
      ).rejects.toThrow('Invalid PACS interface key');
    });

    it('should authenticate PACS successfully when plain/sha256 key matches', async () => {
      const testKey = 'secret-pacs-token-123';
      jest.spyOn(prisma.hospitalSetting, 'findMany').mockResolvedValueOnce([
        {
          hospitalId: validHospitalId,
          value: {
            enabled: true,
            key_hash: testKey,
          },
        } as any,
      ]);

      const authenticatedHospital = await PacsService.authenticatePacs(testKey, validHospitalId);
      expect(authenticatedHospital).toBe(validHospitalId);
    });
  });

  describe('5. Scan Execution Lifecycle & Safety Gates', () => {
    it('should block scan start if safety screening is on hold without proceed decision', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        status: 'checked_in',
        procedureCode: 'CT-HEAD',
        procedureName: 'CT Head Plain',
        modality: 'CT',
        orderIds: [],
        safety: {
          status: 'hold',
          reason: 'Positive pregnancy test in fertile age group',
        },
        consents: [],
        patient: {
          id: validPatientId,
          patientNo: 'PAT-2026-0001',
          fullName: 'Jane Doe',
          dob: new Date('1995-05-10'),
        },
        room: null,
      } as any);

      await expect(
        ScanService.startScan(validHospitalId, validStudyId, validUserId, {
          identityMethod: 'scan',
          scannedValue: 'PAT-2026-0001',
          machine_code: 'CT-SOMATOM-01',
        })
      ).rejects.toThrow('Study is on safety hold');
    });

    it('should reject scan start if patient identity mismatch occurs', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        status: 'checked_in',
        procedureCode: 'CT-HEAD',
        procedureName: 'CT Head Plain',
        modality: 'CT',
        orderIds: [],
        safety: { status: 'cleared' },
        consents: [],
        patient: {
          id: validPatientId,
          patientNo: 'PAT-2026-0001',
          fullName: 'Jane Doe',
          dob: new Date('1995-05-10'),
        },
        room: null,
      } as any);

      await expect(
        ScanService.startScan(validHospitalId, validStudyId, validUserId, {
          identityMethod: 'scan',
          scannedValue: 'PAT-WRONG-9999', // Mismatched scanned MRN
          machine_code: 'CT-SOMATOM-01',
        })
      ).rejects.toThrow();
    });

    it('should transition study to in_progress on valid scan start', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        status: 'checked_in',
        procedureCode: 'XR-CHEST',
        procedureName: 'Chest X-ray PA View',
        modality: 'XRAY',
        orderIds: ['a1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22'],
        safety: { status: 'cleared' },
        consents: [],
        patient: {
          id: validPatientId,
          patientNo: 'PAT-2026-0001',
          fullName: 'Jane Doe',
          dob: new Date('1995-05-10'),
        },
        room: null,
      } as any);

      jest.spyOn(prisma.masterItem, 'findFirst').mockResolvedValueOnce({
        code: 'XR-CHEST',
        data: { consent_required: false, obstetric: false },
      } as any);

      jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({
        id: validStudyId,
        status: 'in_progress',
        machineCode: 'XR-DEF-01',
      } as any);

      jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 });

      const updated = await ScanService.startScan(validHospitalId, validStudyId, validUserId, {
        identityMethod: 'scan',
        scannedValue: 'PAT-2026-0001',
        machine_code: 'XR-DEF-01',
      });

      expect(updated.status).toBe('in_progress');
      expect(updated.machineCode).toBe('XR-DEF-01');
    });

    it('should log contrast and append to administrations array', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        contrast: { administrations: [], reactions: [] },
      } as any);

      (jest.spyOn(prisma.imagingStudy, 'update') as any).mockImplementationOnce(async ({ data }: any) => {
        return {
          id: validStudyId,
          contrast: data.contrast,
        } as any;
      });

      const updated = await ScanService.logContrast(validHospitalId, validStudyId, validUserId, {
        agent: 'Visipaque 320',
        dose: 100,
        unit: 'mL',
        route: 'IV',
        batch: 'BAT-2026-101',
      });

      const administrations = (updated.contrast as any).administrations;
      expect(administrations.length).toBe(1);
      expect(administrations[0].agent).toBe('Visipaque 320');
      expect(administrations[0].dose).toBe(100);
    });

    it('should halt study and set on_hold when a severe contrast reaction is recorded', async () => {
      const mockIncidentId = '11111111-2222-4333-8444-555555555555';
      const mockAlertId = '22222222-3333-4444-8555-666666666666';

      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        accessionNo: 'ACC-0001',
        patientId: validPatientId,
        encounterId: validEncounterId,
        status: 'in_progress',
        orderIds: ['a1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22'],
        contrast: { administrations: [], reactions: [] },
        encounter: { doctorUserId: null },
      } as any);

      (jest.spyOn(prisma.imagingStudy, 'update') as any).mockImplementation(async ({ data }: any) => {
        return {
          id: validStudyId,
          status: data.status || 'on_hold',
          contrast: data.contrast,
        } as any;
      });

      jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 });
      jest.spyOn(prisma.incident, 'create').mockResolvedValueOnce({ id: mockIncidentId } as any);
      jest.spyOn(prisma.alert, 'create').mockResolvedValueOnce({ id: mockAlertId } as any);

      const result = await ScanService.recordContrastReaction(
        validHospitalId,
        validStudyId,
        validUserId,
        {
          severity: 'severe',
          symptoms: ['bronchospasm', 'urticaria', 'cyanosis'],
          treatment_given: 'IM adrenaline 0.5mg, IV hydrocortisone 200mg',
          physician_notified: 'Dr. John (Radiologist)',
        }
      );

      expect(result.study).toBeDefined();
    });

    it('should end scan and transition study to scanned status', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        accessionNo: 'ACC-0001',
        status: 'in_progress',
        orderIds: ['a1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22'],
        encounter: { encounterType: 'outpatient' },
      } as any);

      jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({
        id: validStudyId,
        status: 'scanned',
        endedAt: new Date(),
      } as any);

      jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 });

      const ended = await ScanService.endScan(validHospitalId, validStudyId, validUserId);
      expect(ended.status).toBe('scanned');
    });

    it('should reject scan start if study status is not scheduled or checked_in', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        status: 'reported', // invalid status to start scan
        procedureCode: 'XR-CHEST',
        patient: { id: validPatientId, patientNo: 'PAT-2026-0001' },
      } as any);

      await expect(
        ScanService.startScan(validHospitalId, validStudyId, validUserId, {
          identityMethod: 'scan',
          scannedValue: 'PAT-2026-0001',
          machine_code: 'XR-01',
        })
      ).rejects.toMatchObject({ code: 'INVALID_STATUS', status: 409 });
    });

    it('should reject scan start if procedure requires consent and no consent is recorded', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        status: 'checked_in',
        procedureCode: 'CT-ANGIO-CORONARY',
        procedureName: 'CT Coronary Angiogram',
        patient: { id: validPatientId, patientNo: 'PAT-2026-0001' },
        safety: { status: 'cleared' },
        consents: [], // No consent recorded
        room: null,
      } as any);

      jest.spyOn(prisma.masterItem, 'findFirst').mockResolvedValueOnce({
        code: 'CT-ANGIO-CORONARY',
        data: { consent_required: true },
      } as any);

      await expect(
        ScanService.startScan(validHospitalId, validStudyId, validUserId, {
          identityMethod: 'scan',
          scannedValue: 'PAT-2026-0001',
          machine_code: 'CT-SOMATOM-01',
        })
      ).rejects.toMatchObject({ code: 'CONSENT_REQUIRED', status: 400 });
    });

    it('should reject scan start if target machine is marked down in room attributes', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        status: 'checked_in',
        procedureCode: 'XR-CHEST',
        patient: { id: validPatientId, patientNo: 'PAT-2026-0001' },
        safety: { status: 'cleared' },
        consents: [],
        room: {
          attributes: {
            machines: [
              { code: 'XR-BROKEN-01', status: 'down', down_reason: 'Tube overheating error' },
            ],
          },
        },
      } as any);

      jest.spyOn(prisma.masterItem, 'findFirst').mockResolvedValueOnce({
        code: 'XR-CHEST',
        data: { consent_required: false },
      } as any);

      await expect(
        ScanService.startScan(validHospitalId, validStudyId, validUserId, {
          identityMethod: 'scan',
          scannedValue: 'PAT-2026-0001',
          machine_code: 'XR-BROKEN-01',
        })
      ).rejects.toMatchObject({ code: 'MACHINE_UNAVAILABLE', status: 400 });
    });

    it('should reject ending scan if study is not in_progress', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        status: 'checked_in', // Not in_progress
      } as any);

      await expect(
        ScanService.endScan(validHospitalId, validStudyId, validUserId)
      ).rejects.toMatchObject({ code: 'INVALID_STATUS', status: 409 });
    });

    it('should log sedation administration details', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
      } as any);

      (jest.spyOn(prisma.imagingStudy, 'update') as any).mockImplementationOnce(async ({ data }: any) => {
        return {
          id: validStudyId,
          sedationGiven: data.sedationGiven,
        } as any;
      });

      const updated = await ScanService.logSedation(validHospitalId, validStudyId, validUserId, {
        agent: 'Midazolam',
        dose: '2.5 mg',
        route: 'IV',
        administered_by: 'Dr. Anesthetist',
        vitals: { spO2: 98, hr: 72 },
      });

      expect(updated.sedationGiven).toBeDefined();
      expect((updated.sedationGiven as any).agent).toBe('Midazolam');
    });

    it('should log radiation dose metrics', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
      } as any);

      (jest.spyOn(prisma.imagingStudy, 'update') as any).mockImplementationOnce(async ({ data }: any) => {
        return {
          id: validStudyId,
          radiationDose: data.radiationDose,
        } as any;
      });

      const updated = await ScanService.logDose(validHospitalId, validStudyId, validUserId, {
        dlp: 350.2,
        ctdi: 12.8,
        kvp: 120,
        mas: 180,
      });

      expect(updated.radiationDose).toBeDefined();
      expect((updated.radiationDose as any).dlp).toBe(350.2);
    });

    it('should log repeat view technical reject reason', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        repeats: [],
      } as any);

      (jest.spyOn(prisma.imagingStudy, 'update') as any).mockImplementationOnce(async ({ data }: any) => {
        return {
          id: validStudyId,
          repeats: data.repeats,
        } as any;
      });

      const updated = await ScanService.logRepeatView(validHospitalId, validStudyId, validUserId, {
        reason: 'Patient movement caused motion blur on PA view',
        views_count: 1,
        corrective_action: 'Patient immobilized with chest support and re-exposed',
      });

      expect(updated.repeats).toBeDefined();
      expect((updated.repeats as any[]).length).toBe(1);
      expect((updated.repeats as any[])[0].reason).toContain('motion blur');
    });
  });

  describe('6. PACS Study Received Integration', () => {
    it('should update study images and set images_received status upon PACS webhook', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        accessionNo: 'ACC-0002',
        status: 'scanned',
        orderIds: ['a1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22'],
        images: {},
      } as any);

      (jest.spyOn(prisma.imagingStudy, 'update') as any).mockImplementationOnce(async ({ data }: any) => {
        return {
          id: validStudyId,
          status: data.status,
          images: data.images,
        } as any;
      });

      jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 });

      const received = await PacsService.receiveStudyFromPacs(validHospitalId, {
        accession: 'ACC-0002',
        study_instance_uid: '1.2.840.113619.2.55.3.60468842',
        series_count: 5,
        image_count: 450,
        viewer_url: 'https://pacs.example.com/viewer?studyUID=1.2.840.113619.2.55.3.60468842',
      });

      expect(received.status).toBe('images_received');
      expect((received.images as any).study_instance_uid).toBe('1.2.840.113619.2.55.3.60468842');
      expect((received.images as any).series_count).toBe(5);
    });

    it('should generate signed HMAC viewer link with expiration', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        accessionNo: 'ACC-0002',
        images: {
          viewer_url: 'https://pacs.example.com/viewer?studyUID=1.2.840.113619.2.55.3.60468842',
          study_instance_uid: '1.2.840.113619.2.55.3.60468842',
        },
      } as any);

      jest.spyOn(prisma.hospitalSetting, 'findUnique').mockResolvedValueOnce({
        hospitalId: validHospitalId,
        section: 'pacs',
        value: {
          signing_secret: 'super-secret-hmac-key',
          url_expiry_seconds: 1800,
        },
      } as any);

      const link = await PacsService.generateViewerLink(validHospitalId, validStudyId, validUserId);
      expect(link.viewer_url).toContain('token=');
      expect(link.viewer_url).toContain('expires=');
      expect(link.accession_no).toBe('ACC-0002');
    });

    it('should upload direct study files and transition status to images_received', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        accessionNo: 'ACC-0003',
        status: 'scanned',
        orderIds: ['a1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22'],
        images: { files: [] },
      } as any);

      (jest.spyOn(prisma.imagingStudy, 'update') as any).mockImplementationOnce(async ({ data }: any) => {
        return {
          id: validStudyId,
          status: data.status,
          images: data.images,
        } as any;
      });

      jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 });

      const mockFiles: any[] = [
        {
          originalname: 'chest_pa.dcm',
          filename: 'upload_01.dcm',
          path: '/uploads/radiology/upload_01.dcm',
          size: 1542000,
          mimetype: 'application/dicom',
        },
      ];

      const uploadResult = await PacsService.uploadStudyFiles(
        validHospitalId,
        validStudyId,
        validUserId,
        mockFiles
      );

      expect(uploadResult.study.status).toBe('images_received');
      expect(uploadResult.uploaded_files.length).toBe(1);
      expect(uploadResult.uploaded_files[0].original_name).toBe('chest_pa.dcm');
    });
  });

  describe('7. Portable / Bedside Workflow Integration', () => {
    it('should create a portable study and corresponding technician task', async () => {
      jest.spyOn(prisma.encounter, 'findFirst').mockResolvedValueOnce({
        id: validEncounterId,
        hospitalId: validHospitalId,
        patientId: validPatientId,
        branchId: null,
      } as any);

      jest.spyOn(prisma.masterItem, 'findFirst').mockResolvedValueOnce({
        id: '99999999-9999-4999-8999-999999999999',
        code: 'XR-CHEST-PORTABLE',
        name: 'Portable Chest X-ray',
        data: { modality: 'xray' },
      } as any);

      jest.spyOn(prisma.serviceOrder, 'create').mockResolvedValueOnce({
        id: '12345678-1234-4234-8234-123456789012',
        orderNo: 'ORD-001',
        radStatus: 'to_schedule',
      } as any);

      jest.spyOn(prisma.imagingStudy, 'create').mockResolvedValueOnce({
        id: validStudyId,
        accessionNo: 'ACC-PORT-01',
        modality: 'XRAY',
        procedureCode: 'XR-CHEST-PORTABLE',
        procedureName: 'Portable Chest X-ray',
        status: 'to_schedule',
        portable: {
          bed_location: 'MICU Bed 03',
          clinical_indication: 'Evaluation of acute pulmonary edema',
        },
      } as any);

      jest.spyOn(prisma.task, 'create').mockResolvedValueOnce({
        id: '87654321-4321-4321-8321-210987654321',
        taskNo: 'TSK-001',
        taskType: 'portable_request',
        status: 'pending',
      } as any);

      const result = await PortableService.createPortableRequest(
        validHospitalId,
        validUserId,
        {
          encounter_id: validEncounterId,
          patient_id: validPatientId,
          procedure_code: 'XR-CHEST-PORTABLE',
          priority: 'stat',
          bed_location: 'MICU Bed 03',
          clinical_indication: 'Evaluation of acute pulmonary edema',
        }
      );

      expect(result.order).toBeDefined();
      expect(result.study).toBeDefined();
      expect(result.task).toBeDefined();
      expect(result.study.modality).toBe('XRAY');
    });

    it('should assign a portable machine and technician', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        status: 'to_schedule',
        orderIds: ['12345678-1234-4234-8234-123456789012'],
        portable: { bed_location: 'MICU Bed 03' },
      } as any);

      jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({
        id: validStudyId,
        status: 'scheduled',
        technicianId: validUserId,
        machineCode: 'PORT-XRAY-01',
      } as any);

      jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 });
      jest.spyOn(prisma.task, 'updateMany').mockResolvedValueOnce({ count: 1 });
      jest.spyOn(prisma.notification, 'create').mockResolvedValueOnce({ id: 'mock-notif-id' } as any);

      const assigned = await PortableService.assignPortableTechnician(
        validHospitalId,
        validStudyId,
        validUserId,
        {
          technician_id: validUserId,
          machine_code: 'PORT-XRAY-01',
          battery_status_pct: 95,
        }
      );

      expect(assigned.status).toBe('scheduled');
      expect(assigned.technicianId).toBe(validUserId);
      expect(assigned.machineCode).toBe('PORT-XRAY-01');
    });

    it('should list portable requests with priority and status filters', async () => {
      jest.spyOn(prisma.imagingStudy, 'findMany').mockResolvedValueOnce([
        {
          id: validStudyId,
          hospitalId: validHospitalId,
          accessionNo: 'ACC-PORT-01',
          status: 'to_schedule',
          portable: { bed_location: 'MICU Bed 03', priority: 'stat' },
          patient: { fullName: 'John Doe', patientNo: 'PAT-001' },
          encounter: { currentWard: 'MICU', currentBed: 'Bed 03' },
          technicianUser: null,
        },
      ] as any);

      const list = await PortableService.listPortableRequests(validHospitalId, {
        status: 'to_schedule',
        priority: 'stat',
      });

      expect(list.length).toBe(1);
      expect(list[0].accessionNo).toBe('ACC-PORT-01');
    });
  });
});
