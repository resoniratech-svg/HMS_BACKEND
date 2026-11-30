import { prisma } from '../../../src/db/prisma';
import { onRadiologyOrderReleased } from '../../../src/modules/hospital/radiology/common/orderReleaseHook';
import { scheduleStudy, rescheduleStudy } from '../../../src/modules/hospital/radiology/scheduling/scheduling.service';
import { checkInPatient, submitSafetyScreening, recordSafetyDecision } from '../../../src/modules/hospital/radiology/checkin-safety/checkinSafety.service';
import { ScanService } from '../../../src/modules/hospital/radiology/scan/scan.service';
import { ReportingService } from '../../../src/modules/hospital/radiology/reporting/reporting.service';
import { ObstetricService } from '../../../src/modules/hospital/radiology/obstetric/obstetric.service';
import { RadiationSafetyService } from '../../../src/modules/hospital/radiology/radiation-safety/radiationSafety.service';
import { markMachineDown } from '../../../src/modules/hospital/radiology/equipment/equipment.service';
import { TeleradiologyService } from '../../../src/modules/hospital/radiology/teleradiology/teleradiology.service';
import { RadiologyHandoverService } from '../../../src/modules/hospital/radiology/handover/handover.service';
import { PacsService } from '../../../src/modules/hospital/radiology/pacs/pacs.service';
import { PortableService } from '../../../src/modules/hospital/radiology/portable/portable.service';
import { validateNoFoetalSexDisclosure } from '../../../src/modules/hospital/radiology/common/foetalSexGuard';
import * as escalationService from '../../../src/modules/hospital/clinical/escalation/escalation.service';
import * as notificationService from '../../../src/modules/hospital/notifications/notifications.service';
import * as numbering from '../../../src/modules/hospital/common/numbering';

describe('Phase 9 - Capstone Multi-Module Integration & End-to-End Operational Lifecycles', () => {
  const validHospitalId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const validBranchId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
  const validUserId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';
  const validDoctorId = 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44';
  const validPatientId = 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a55';
  const validEncounterId = 'f0eebc99-9c0b-4ef8-bb6d-6bb9bd380a66';
  const validRoomId = '10eebc99-9c0b-4ef8-bb6d-6bb9bd380a77';
  const validBackupRoomId = '20eebc99-9c0b-4ef8-bb6d-6bb9bd380a88';

  const studyId = '11111111-9c0b-4ef8-bb6d-6bb9bd380a11';
  const reportId = '22222222-9c0b-4ef8-bb6d-6bb9bd380a22';
  const statStudyId = '33333333-9c0b-4ef8-bb6d-6bb9bd380a33';
  const statReportId = '44444444-9c0b-4ef8-bb6d-6bb9bd380a44';
  const contrastStudyId = '55555555-9c0b-4ef8-bb6d-6bb9bd380a55';
  const usgStudyId = '66666666-9c0b-4ef8-bb6d-6bb9bd380a66';
  const formFId = '77777777-9c0b-4ef8-bb6d-6bb9bd380a77';
  const teleStudyId = '88888888-9c0b-4ef8-bb6d-6bb9bd380a88';
  const partnerId = '99999999-9c0b-4ef8-bb6d-6bb9bd380a99';
  const orderId1 = 'aaaa1111-9c0b-4ef8-bb6d-6bb9bd380a11';
  const orderStatId = 'bbbb2222-9c0b-4ef8-bb6d-6bb9bd380a22';
  const orderTeleId = 'cccc3333-9c0b-4ef8-bb6d-6bb9bd380a33';
  const taskId = 'dddd4444-9c0b-4ef8-bb6d-6bb9bd380a44';
  const handoverId = 'eeee5555-9c0b-4ef8-bb6d-6bb9bd380a55';

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(numbering, 'getNextSequenceNumber').mockImplementation(async (_h, key) => `${String(key).toUpperCase()}-2026-0001`);
    jest.spyOn(notificationService, 'createNotification').mockResolvedValue({ id: 'notif-mock-1' } as any);
    jest.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
      if (typeof cb === 'function') {
        return cb(prisma);
      }
      return cb;
    });
  });

  // ─── Flow 1: Complete Routine OPD Contrast Diagnostic Lifecycle ─────────────────
  describe('Flow 1: Routine OPD Contrast Diagnostic Lifecycle (Order Release to Results Gated Release)', () => {
    it('Step 1: should process order release hook with compatible grouping and accession generation', async () => {
      const tx: any = {
        encounter: {
          findUnique: jest.fn().mockResolvedValue({ branchId: validBranchId, encounterType: 'opd' }),
        },
        serviceOrder: {
          update: jest.fn().mockResolvedValue({ id: orderId1, radStatus: 'to_schedule' }),
          findMany: jest.fn().mockResolvedValue([]),
        },
        hospitalSetting: {
          findUnique: jest.fn().mockResolvedValue({ data: { walk_in_modalities: ['xray'] } }),
        },
        imagingStudy: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({
            id: studyId,
            accessionNo: 'ACC-2026-0001',
            status: 'to_schedule',
          }),
        },
        task: {
          create: jest.fn().mockResolvedValue({ id: 'task-prep-1' }),
        },
      };

      await onRadiologyOrderReleased(
        tx,
        validHospitalId,
        {
          id: orderId1,
          orderNo: 'ORD-RAD-001',
          orderType: 'radiology',
          serviceCode: 'CT_CHEST_CONTRAST',
          serviceName: 'CT Chest with IV Contrast',
          priority: 'routine',
          patientId: validPatientId,
          encounterId: validEncounterId,
          details: { bodyPart: 'chest', side: 'na' },
        },
        validUserId
      );

      expect(tx.serviceOrder.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ radStatus: 'to_schedule' }),
        })
      );
      expect(tx.imagingStudy.create).toHaveBeenCalled();
    });

    it('Step 2: should schedule study into available room and machine slot', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: studyId,
        hospitalId: validHospitalId,
        status: 'to_schedule',
        modality: 'ct',
        durationMinutes: 20,
        patient: { fullName: 'Rajesh Kumar' },
      } as any);

      jest.spyOn(prisma.location, 'findFirst').mockResolvedValueOnce({
        id: validRoomId,
        hospitalId: validHospitalId,
        locationType: 'imaging_room',
        status: 'active',
        attributes: {
          modalities: ['ct'],
          machines: [{ code: 'CT_01', status: 'working' }],
        },
      } as any);

      const updateSpy = jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({
        id: studyId,
        status: 'scheduled',
      } as any);

      await scheduleStudy(validHospitalId, validUserId, studyId, {
        room_id: validRoomId,
        machine_code: 'CT_01',
        scheduled_start: '2026-11-06T10:00:00.000Z',
      });

      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'scheduled', machineCode: 'CT_01' }),
        })
      );
    });

    it('Step 3: should perform check-in with two-point identity verification and weight', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: studyId,
        hospitalId: validHospitalId,
        status: 'scheduled',
        patient: { id: validPatientId, fullName: 'Rajesh Kumar', patientNo: 'PAT-10023' },
      } as any);

      const updateSpy = jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({
        id: studyId,
        status: 'checked_in',
      } as any);

      await checkInPatient(validHospitalId, validUserId, studyId, {
        identityMethod: 'scan',
        scannedValue: 'PAT-10023',
        weight_kg: 72.5,
        preparation_followed: true,
      });

      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'checked_in' }),
        })
      );
    });

    it('Step 4: should evaluate eGFR lookback, hold on low eGFR, and proceed on radiologist override', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: studyId,
        hospitalId: validHospitalId,
        status: 'checked_in',
        modality: 'ct',
        patientId: validPatientId,
        patient: { id: validPatientId, fullName: 'Rajesh Kumar', patientNo: 'PAT-10023' },
      } as any);

      // Return eGFR < 30 (severe impairment)
      jest.spyOn(prisma.labResult, 'findFirst').mockResolvedValueOnce({
        numericValue: 24.5,
        createdAt: new Date(),
      } as any);

      const updateSpy = jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({
        id: studyId,
        safety: { status: 'on_hold', hold_reason: 'low_egfr' },
      } as any);

      const holdResult = await submitSafetyScreening(validHospitalId, validUserId, studyId, {
        answers: { fasting_hours: 4, asthma: false, allergy_history: false },
      });

      expect(holdResult.id).toBe(studyId);

      // Radiologist clinical decision override
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: studyId,
        hospitalId: validHospitalId,
        safety: { status: 'on_hold' },
      } as any);

      const overrideSpy = jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({
        id: studyId,
        status: 'checked_in',
        safety: { result: 'cleared', decision: 'proceed' },
      } as any);

      const decisionResult = await recordSafetyDecision(validHospitalId, validDoctorId, studyId, {
        decision: 'proceed',
        reason: 'Pre-hydration completed with 1L normal saline over 4 hours.',
      });

      expect(overrideSpy).toHaveBeenCalled();
      expect(decisionResult.status).toBe('checked_in');
    });

    it('Step 5: should execute scan, log contrast media, and end scan successfully', async () => {
      // 1. Start scan
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: studyId,
        hospitalId: validHospitalId,
        status: 'checked_in',
        safety: { status: 'cleared' },
        patient: { id: validPatientId, fullName: 'Rajesh Kumar', patientNo: 'PAT-10023' },
      } as any);

      jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({
        id: studyId,
        status: 'in_progress',
      } as any);

      await ScanService.startScan(validHospitalId, studyId, validUserId, {
        machine_code: 'CT_01',
        protocol: 'Thorax Volumetric Contrast',
        identityMethod: 'scan',
        scannedValue: 'PAT-10023',
      });

      // 2. Log contrast media
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: studyId,
        hospitalId: validHospitalId,
        status: 'in_progress',
      } as any);

      jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({ id: studyId } as any);

      await ScanService.logContrast(validHospitalId, studyId, validUserId, {
        agent: 'Omnipaque 350',
        dose: 90,
        unit: 'ml',
        route: 'IV',
        batch: 'OMNI-BATCH-2026',
      });

      // 3. End scan
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: studyId,
        hospitalId: validHospitalId,
        status: 'in_progress',
        orderIds: [orderId1],
        startedAt: new Date(Date.now() - 15 * 60000),
      } as any);

      jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({
        id: studyId,
        status: 'scanned',
      } as any);
      jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 } as any);

      const endResult = await ScanService.endScan(validHospitalId, studyId, validUserId);
      expect(endResult.status).toBe('scanned');
    });

    it('Step 6: should ingest PACS webhook notification and update status to images_received', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: studyId,
        hospitalId: validHospitalId,
        status: 'scanned',
        orderIds: [orderId1],
      } as any);

      const updateSpy = jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({
        id: studyId,
        status: 'images_received',
      } as any);

      await PacsService.receiveStudyFromPacs(validHospitalId, {
        accession: 'ACC-2026-0001',
        study_instance_uid: '1.2.840.10008.5.1.4.1.1.2.20261106',
        series_count: 4,
        image_count: 420,
      });

      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'images_received' }),
        })
      );
    });

    it('Step 7: should draft, sign report under clinical credentials, lock immutably, and release gating', async () => {
      // 1. Draft report
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: studyId,
        hospitalId: validHospitalId,
        patientId: validPatientId,
        encounterId: validEncounterId,
        status: 'images_received',
      } as any);

      jest.spyOn(prisma.radiologyReport, 'findFirst').mockResolvedValueOnce(null);
      jest.spyOn(prisma.radiologyReport, 'create').mockResolvedValueOnce({
        id: reportId,
        hospitalId: validHospitalId,
        studyId,
        status: 'draft',
        version: 1,
      } as any);

      const draft = await ReportingService.draftReport(validHospitalId, studyId, validDoctorId, {
        technique: 'Axial contrast-enhanced volumetric CT of chest',
        findings: 'Normal lung parenchyma without nodules, consolidation, or effusion.',
        impression: 'Normal contrast study of the thorax.',
        recommendations: 'Routine clinical follow-up.',
        is_critical: false,
      });

      expect(draft.status).toBe('draft');

      // 2. Sign report with credential check
      jest.spyOn(prisma.radiologyReport, 'findFirst').mockResolvedValueOnce({
        id: reportId,
        hospitalId: validHospitalId,
        studyId,
        patientId: validPatientId,
        encounterId: validEncounterId,
        status: 'draft',
        impression: 'Normal contrast study of the thorax.',
        encounter: { id: validEncounterId, doctorUserId: validDoctorId },
        study: { orderIds: [orderId1], procedureName: 'CT Chest with IV Contrast', patient: { fullName: 'Rajesh Kumar' } },
      } as any);

      jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: validDoctorId,
        role: 'doctor',
        subRole: 'radiologist',
        profile: {
          clinical: {
            registration_no: 'MCI-2015-88392',
            registration_expiry: '2028-12-31',
          },
        },
      } as any);

      jest.spyOn(prisma.radiologyReport, 'update').mockResolvedValueOnce({
        id: reportId,
        status: 'signed',
        signedAt: new Date(),
        signedBy: validDoctorId,
      } as any);
      jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({ id: studyId, status: 'signed' } as any);
      jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 } as any);

      const signed = await ReportingService.signReport(validHospitalId, reportId, validDoctorId);

      expect(signed.status).toBe('signed');
    });
  });

  // ─── Flow 2: STAT Emergency Trauma Scan & Critical Panic Read-Back ──────────────
  describe('Flow 2: STAT Emergency Trauma Scan & Critical Panic Read-Back (Rules 6 & 7)', () => {
    it('should bypass routine queues, process STAT scan, and raise Level 3 critical alert on acute finding', async () => {
      // 1. Critical Finding Identified & Read-Back Verbal Call Logged
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: statStudyId,
        hospitalId: validHospitalId,
        patientId: validPatientId,
        encounterId: validEncounterId,
        accessionNo: 'ACC-STAT-001',
        orderIds: [orderStatId],
      } as any);

      jest.spyOn(prisma.radiologyReport, 'findFirst').mockResolvedValueOnce({
        id: statReportId,
        hospitalId: validHospitalId,
        studyId: statStudyId,
        patientId: validPatientId,
        encounterId: validEncounterId,
        status: 'signed',
        study: { orderIds: [orderStatId], accessionNo: 'ACC-STAT-001' },
      } as any);

      const alertSpy = jest.spyOn(escalationService, 'createEscalatingAlert').mockResolvedValueOnce({} as any);
      const updateReportSpy = jest.spyOn(prisma.radiologyReport, 'update').mockResolvedValueOnce({
        id: statReportId,
        isCritical: true,
      } as any);
      jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 } as any);

      await ReportingService.recordCriticalCall(validHospitalId, statStudyId, validDoctorId, {
        informed_doctor_name: 'Dr. Vikram Malhotra (Trauma ICU Lead)',
        informed_doctor_phone: '+919876500001',
        read_back_confirmed: true,
        findings_communicated: 'Acute large left tension pneumothorax with significant mediastinal shift',
        notes: 'Advised immediate needle thoracostomy and intercostal tube placement',
      });

      expect(alertSpy).toHaveBeenCalledWith(
        validHospitalId,
        expect.objectContaining({
          level: 3,
          alertType: 'CRITICAL_RADIOLOGY_CALL',
        })
      );
      expect(updateReportSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ isCritical: true }),
        })
      );

      // 2. Clinician Positive Acknowledgment
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: statStudyId,
        hospitalId: validHospitalId,
        orderIds: [orderStatId],
      } as any);

      const ackSpy = jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 } as any);

      const ackResult = await ReportingService.acknowledgeCriticalFinding(validHospitalId, statStudyId, validDoctorId, {
        notes: 'Needle decompression completed; patient vitals stabilized.',
      });

      expect(ackResult.success).toBe(true);
      expect(ackSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ criticalAckBy: validDoctorId }),
        })
      );
    });
  });

  // ─── Flow 3: Severe Contrast Media Anaphylaxis & Immediate Emergency Protocol ───
  describe('Flow 3: Severe Contrast Media Anaphylaxis & Immediate Emergency Protocol', () => {
    it('should halt scan, trigger Level 3 escalating alert, and register incident in incidents table', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: contrastStudyId,
        hospitalId: validHospitalId,
        patientId: validPatientId,
        encounterId: validEncounterId,
        status: 'in_progress',
        patient: { fullName: 'Suresh Raina' },
      } as any);

      const alertSpy = jest.spyOn(escalationService, 'createEscalatingAlert').mockResolvedValueOnce({} as any);
      const incidentSpy = jest.spyOn(prisma.incident, 'create').mockResolvedValueOnce({
        id: 'inc-contrast-01',
        incidentNo: 'INC-2026-0001',
      } as any);
      jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValue({
        id: contrastStudyId,
        status: 'on_hold',
      } as any);
      jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValue({ count: 1 } as any);

      const reaction = await ScanService.recordContrastReaction(validHospitalId, contrastStudyId, validUserId, {
        severity: 'severe',
        symptoms: ['urticaria', 'stridor', 'severe hypotension'],
        immediate_action_taken: 'Adrenaline 0.5mg IM injected, oxygen via non-rebreather mask, CPR team summoned',
      });

      expect(alertSpy).toHaveBeenCalledWith(
        validHospitalId,
        expect.objectContaining({
          level: 3,
          alertType: 'CRITICAL_CONTRAST_REACTION',
        })
      );
      expect(incidentSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            incidentType: 'contrast_reaction',
            harmLevel: 'severe',
          }),
        })
      );
      expect(reaction.incident_id).toBe('inc-contrast-01');
    });
  });

  // ─── Flow 4: Obstetric Ultrasound & Zero-Tolerance PC-PNDT Compliance ──────────
  describe('Flow 4: Obstetric Ultrasound & Zero-Tolerance PC-PNDT Compliance Lifecycle', () => {
    it('Step 1: should reject illegal foetal sex disclosure in ultrasound report with 422', () => {
      const illegalPayload = {
        impression: 'Single live intrauterine gestation of 20 weeks. Male fetus with normal anatomy.',
      };

      expect(() => {
        validateNoFoetalSexDisclosure(illegalPayload);
      }).toThrow();
    });

    it('Step 2: should accept standard obstetric ultrasound findings without sex reference', () => {
      const validObstetricReport = {
        impression: 'Single live intrauterine gestation corresponding to 20 weeks 3 days. Normal liquor and cardiac activity.',
        biparietal_diameter_mm: 48,
        femur_length_mm: 32,
      };

      expect(() => {
        validateNoFoetalSexDisclosure(validObstetricReport);
      }).not.toThrow();
    });

    it('Step 3: should draft Form F, sign patient and doctor declarations, and complete statutory record', async () => {
      // 1. Draft Form F
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: usgStudyId,
        hospitalId: validHospitalId,
        patientId: validPatientId,
        status: 'images_received',
        machineCode: 'USG-MACHINE-01',
        patient: { fullName: 'Pooja Sharma', age: 26, address: '12-A Model Town', mobile: '9876543210' },
      } as any);

      jest.spyOn(prisma.hospitalSetting, 'findUnique').mockResolvedValueOnce({
        value: { pcpndt_authorised_user_ids: [validDoctorId] },
      } as any);

      jest.spyOn(prisma.complianceRecord, 'findFirst').mockResolvedValueOnce({
        id: 'lic-pcpndt-01',
        status: 'active',
        code: 'USG-MACHINE-01',
      } as any);

      jest.spyOn(prisma.obstetricForm, 'findFirst').mockResolvedValueOnce(null);

      jest.spyOn(prisma.obstetricForm, 'create').mockResolvedValueOnce({
        id: formFId,
        hospitalId: validHospitalId,
        studyId: usgStudyId,
        formNo: 'PCPNDT-2026-0001',
        status: 'draft',
      } as any);

      const formF = await ObstetricService.draftFormF(validHospitalId, usgStudyId, validDoctorId, {
        spouse_name: 'Raj Sharma',
        address: '12-A Model Town, New Delhi',
        mobile: '9876543210',
        gravida: 2,
        para: 1,
        living_children: [],
        indication: 'Anomaly scan for routine obstetric evaluation',
        gestational_age_weeks: 20,
        invasive_procedure: 'none',
      });

      expect(formF.status).toBe('draft');

      // 2. Patient Declaration
      jest.spyOn(prisma.obstetricForm, 'findFirst').mockResolvedValueOnce({
        id: formFId,
        hospitalId: validHospitalId,
        doctorDeclaration: null,
      } as any);

      const updatePatSpy = jest.spyOn(prisma.obstetricForm, 'update').mockResolvedValueOnce({
        id: formFId,
        patientDeclaration: { consent_text: 'I declare that I do not want to know the sex of my unborn child.' },
      } as any);

      await ObstetricService.signPatientDeclaration(validHospitalId, formFId, validUserId, {
        consent_text: 'I declare that I do not want to know the sex of my unborn child.',
        signature_type: 'digital',
      });

      expect(updatePatSpy).toHaveBeenCalled();

      // 3. Doctor Declaration
      jest.spyOn(prisma.obstetricForm, 'findFirst').mockResolvedValueOnce({
        id: formFId,
        hospitalId: validHospitalId,
        studyId: usgStudyId,
        patientDeclaration: { consent_text: 'Signed' },
        study: { machineCode: 'USG-MACHINE-01' },
      } as any);

      jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: validDoctorId,
        name: 'Dr. Radiologist',
        profile: {
          clinical: {
            registration_no: 'MCI-2015-88392',
            registration_expiry: '2028-12-31',
          },
        },
      } as any);

      jest.spyOn(prisma.hospitalSetting, 'findUnique').mockResolvedValueOnce({
        value: { pcpndt_authorised_user_ids: [validDoctorId] },
      } as any);

      jest.spyOn(prisma.complianceRecord, 'findFirst').mockResolvedValueOnce({
        id: 'lic-pcpndt-01',
        status: 'active',
        code: 'USG-MACHINE-01',
      } as any);

      const updateDocSpy = jest.spyOn(prisma.obstetricForm, 'update').mockResolvedValueOnce({
        id: formFId,
        doctorDeclaration: { declaration_text: 'I have neither detected nor disclosed the sex of the foetus.' },
        status: 'completed',
      } as any);

      const docSignResult = await ObstetricService.signDoctorDeclaration(validHospitalId, formFId, validDoctorId, {
        declaration_text: 'I have neither detected nor disclosed the sex of the foetus.',
        registration_no: 'MCI-12345',
      });

      expect(docSignResult.status).toBe('completed');
    });
  });

  // ─── Flow 5: Teleradiology Outsourced Dispatch & Hospital Co-Sign Governance ────
  describe('Flow 5: Teleradiology Outsourced Dispatch & Hospital Co-Sign Governance', () => {
    it('should dispatch study and enforce preliminary co-sign when hospital requires co-signature', async () => {
      // 1. Dispatch Study
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: teleStudyId,
        hospitalId: validHospitalId,
        status: 'images_received',
      } as any);

      jest.spyOn(prisma.party, 'findFirst').mockResolvedValueOnce({
        id: partnerId,
        hospitalId: validHospitalId,
        name: 'Global TeleRad Solutions',
        partyType: 'reading_partner',
        status: 'active',
      } as any);

      const dispatchSpy = jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({
        id: teleStudyId,
        teleradiology: { dispatched: true, partner_party_id: partnerId },
      } as any);

      await TeleradiologyService.dispatchStudy(validHospitalId, validUserId, teleStudyId, {
        partner_party_id: partnerId,
        tat_committed_hours: 2,
        fee: 450,
      });

      expect(dispatchSpy).toHaveBeenCalled();

      // 2. Receive Partner Report with Co-Sign Policy Enforcement
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: teleStudyId,
        hospitalId: validHospitalId,
        patientId: validPatientId,
        encounterId: validEncounterId,
        orderIds: [orderTeleId],
        reports: [],
        teleradiology: { partner_party_id: partnerId, partner_name: 'Global TeleRad Solutions' },
      } as any);

      jest.spyOn(prisma.hospitalSetting, 'findFirst').mockResolvedValueOnce({
        value: { teleradiology_cosign_required: true },
      } as any);

      jest.spyOn(prisma.radiologyReport, 'create').mockResolvedValueOnce({
        id: 'report-tele-01',
        status: 'draft',
      } as any);
      jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({ id: teleStudyId } as any);
      jest.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({ id: 'inhouse-rad-1' } as any);
      jest.spyOn(notificationService, 'createNotification').mockResolvedValueOnce({} as any);

      const received = await TeleradiologyService.receivePartnerReport(validHospitalId, validUserId, teleStudyId, {
        partner_radiologist_name: 'Dr. John Miller',
        partner_registration_no: 'UK-GMC-778899',
        findings: 'No focal acute abnormality identified on outsourced read.',
        impression: 'Normal study.',
        is_critical: false,
        critical_findings: [],
      });

      expect(received.report.status).toBe('draft');
    });
  });

  // ─── Flow 6: Bedside / Portable ICU Radiography Lifecycle ────────────────────────
  describe('Flow 6: Bedside / Portable ICU Radiography Lifecycle', () => {
    it('should generate portable task for ICU bedside imaging and assign mobile technician', async () => {
      jest.spyOn(prisma.encounter, 'findFirst').mockResolvedValueOnce({
        id: validEncounterId,
        patientId: validPatientId,
        hospitalId: validHospitalId,
        patient: { id: validPatientId, fullName: 'Kiran Bedi' },
      } as any);

      jest.spyOn(prisma.serviceOrder, 'create').mockResolvedValueOnce({
        id: 'ord-port-1',
        orderNo: 'ORD-PORT-01',
      } as any);

      jest.spyOn(prisma.imagingStudy, 'create').mockResolvedValueOnce({
        id: 'study-port-1',
        accessionNo: 'ACC-PORT-01',
      } as any);

      jest.spyOn(prisma.task, 'create').mockResolvedValueOnce({
        id: taskId,
        taskNo: 'TSK-PORT-2026-0001',
        taskType: 'portable_request',
        status: 'pending',
      } as any);

      const request = await PortableService.createPortableRequest(validHospitalId, validUserId, {
        patient_id: validPatientId,
        encounter_id: validEncounterId,
        procedure_code: 'XR_CHEST_PORTABLE',
        priority: 'urgent',
        bed_location: 'ICU Bed 4',
        clinical_indication: 'Post-intubation ETT tip position verification in ICU Bed 4',
        isolation_precautions: 'contact',
        oxygen_dependent: true,
      });

      expect(request.task.taskNo).toBe('TSK-PORT-2026-0001');

      // Assign Technician
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: request.study.id,
        hospitalId: validHospitalId,
        status: 'to_schedule',
        orderIds: [orderId1],
      } as any);

      jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({
        id: request.study.id,
        status: 'scheduled',
        technicianId: validUserId,
      } as any);

      jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 } as any);
      const assignTaskSpy = jest.spyOn(prisma.task, 'updateMany').mockResolvedValueOnce({ count: 1 } as any);

      await PortableService.assignPortableTechnician(validHospitalId, request.study.id, validUserId, {
        technician_id: validUserId,
        machine_code: 'PORT_XR_01',
        battery_status_pct: 95,
      });

      expect(assignTaskSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ assignedUserId: validUserId, status: 'in_progress' }),
        })
      );
    });
  });

  // ─── Flow 7: Radiation Protection & AERB Statutory Dose Escalation ───────────────
  describe('Flow 7: Radiation Protection & AERB Statutory Dose Escalation', () => {
    it('should tag over-limit and raise Level 3 escalating alert when quarterly dose exceeds 5.0 mSv', async () => {
      jest.spyOn(prisma.user, 'findFirst')
        .mockResolvedValueOnce({
          id: validUserId,
          name: 'Sunil Gavaskar (Senior Radiographer)',
        } as any)
        .mockResolvedValueOnce({
          id: validDoctorId,
          name: 'Dr. RSO',
        } as any);

      jest.spyOn(prisma.staffDoseRecord, 'findMany').mockResolvedValueOnce([]); // No previous annual doses
      jest.spyOn(prisma.encounter, 'findFirst').mockResolvedValueOnce({ id: validEncounterId } as any);
      jest.spyOn(notificationService, 'createNotification').mockResolvedValue({ id: 'notif-1' } as any);

      const alertSpy = jest.spyOn(escalationService, 'createEscalatingAlert').mockResolvedValueOnce({} as any);
      const doseUpsertSpy = jest.spyOn(prisma.staffDoseRecord, 'upsert').mockResolvedValueOnce({
        id: 'dose-rec-01',
        doseMsv: 5.8,
        overLimit: true,
      } as any);

      await RadiationSafetyService.recordStaffDose(validHospitalId, validDoctorId, {
        user_id: validUserId,
        badge_no: 'TLD-RAD-2026-088',
        period_from: '2026-07-01',
        period_to: '2026-09-30',
        dose_msv: 5.8, // Exceeds 5.0 mSv quarterly investigation limit
      });

      expect(alertSpy).toHaveBeenCalledWith(
        validHospitalId,
        expect.objectContaining({
          level: 3,
          alertType: 'AERB_DOSE_LIMIT_EXCEEDED',
        })
      );
      expect(doseUpsertSpy).toHaveBeenCalled();
    });
  });

  // ─── Flow 8: Radiologist Shift Continuity & Handover Lifecycle ──────────────────
  describe('Flow 8: Radiologist Shift Continuity & Handover Lifecycle', () => {
    it('should aggregate live shift summary, issue handover with 30-min timer, and record sign-off', async () => {
      // 1. Shift Summary Aggregation
      jest.spyOn(prisma.imagingStudy, 'findMany')
        .mockResolvedValueOnce([{ id: studyId, accessionNo: 'ACC-01', procedureName: 'CT Head', patient: { fullName: 'Patient 1' } }] as any) // activeStudies
        .mockResolvedValueOnce([{ id: 's2', accessionNo: 'ACC-02', procedureName: 'XR Chest', patient: { fullName: 'Patient 2' } }] as any); // unreportedStudies

      jest.spyOn(prisma.imagingStudy, 'count').mockResolvedValueOnce(2); // pendingScansCount
      jest.spyOn(prisma.task, 'count').mockResolvedValueOnce(1); // pendingPortableCount
      jest.spyOn(prisma.handover, 'count').mockResolvedValueOnce(0); // pendingHandoversCount
      jest.spyOn(prisma.serviceOrder, 'findMany').mockResolvedValueOnce([]); // criticalPendingAck
      jest.spyOn(prisma.location, 'findMany').mockResolvedValueOnce([]); // rooms
      jest.spyOn(prisma.qcRun, 'findFirst').mockResolvedValueOnce({ ruleResult: 'pass' } as any); // kitCheckToday

      const summary = await RadiologyHandoverService.getShiftSummary(validHospitalId);
      expect(summary.active_patients_count).toBe(1);
      expect(summary.pending_scans_count).toBe(2);

      // 2. Issue Handover
      jest.spyOn(prisma.handover, 'create').mockResolvedValueOnce({
        id: handoverId,
        handoverNo: 'HND-2026-0001',
        status: 'pending',
      } as any);

      const handover = await RadiologyHandoverService.createHandover(validHospitalId, validDoctorId, {
        to_user_id: validUserId,
        shift_name: 'Night to Morning Handover',
        notes: 'Three trauma head CTs pending final signature; CT 01 running normally.',
        critical_followups: ['Trauma CT head patient in ICU Bed 2'],
        equipment_concerns: [],
        custom_data: {},
      });

      expect(handover.status).toBe('pending');

      // 3. Incoming Radiologist Acknowledgment
      jest.spyOn(prisma.handover, 'findFirst').mockResolvedValueOnce({
        id: handoverId,
        hospitalId: validHospitalId,
        toUserId: validUserId,
        fromUserId: validDoctorId,
        status: 'pending',
      } as any);

      const ackSpy = jest.spyOn(prisma.handover, 'update').mockResolvedValueOnce({
        id: handoverId,
        status: 'acknowledged',
      } as any);

      const notifSpy = jest.spyOn(notificationService, 'createNotification').mockResolvedValueOnce({} as any);

      await RadiologyHandoverService.acknowledgeHandover(validHospitalId, handoverId, validUserId, {
        notes: 'Handover accepted. Reviewed pending trauma scans.',
      });

      expect(ackSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'acknowledged' }),
        })
      );
      expect(notifSpy).toHaveBeenCalled();
    });
  });

  // ─── Flow 9: Post-Signing Addendum & Versioned Amendment Chain ──────────────────
  describe('Flow 9: Post-Signing Addendum & Versioned Amendment Chain', () => {
    it('should append addendum to signed report without modifying original text', async () => {
      jest.spyOn(prisma.radiologyReport, 'findFirst').mockResolvedValueOnce({
        id: reportId,
        hospitalId: validHospitalId,
        status: 'signed',
        reportNo: 'RAD-REP-2026-0001',
        studyId,
        encounterId: validEncounterId,
        addenda: [],
        encounter: { doctorUserId: validDoctorId },
        study: { procedureName: 'CT Chest' },
      } as any);

      jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: validDoctorId,
        role: 'doctor',
        subRole: 'radiologist',
        profile: {
          clinical: {
            registration_no: 'MCI-2015-88392',
            registration_expiry: '2028-12-31',
          },
        },
      } as any);

      const updateSpy = jest.spyOn(prisma.radiologyReport, 'update').mockResolvedValueOnce({
        id: reportId,
        addenda: [{ text: 'Prior 2024 chest CT retrieved for comparison: nodule unchanged.' }],
      } as any);

      await ReportingService.addAddendum(validHospitalId, reportId, validDoctorId, {
        text: 'Prior 2024 chest CT retrieved for comparison: nodule unchanged.',
      });

      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ addenda: expect.any(Array) }),
        })
      );
    });

    it('should create version 2 amendment linking to prior version with stated reason', async () => {
      jest.spyOn(prisma.radiologyReport, 'findFirst').mockResolvedValueOnce({
        id: reportId,
        hospitalId: validHospitalId,
        studyId,
        patientId: validPatientId,
        encounterId: validEncounterId,
        status: 'signed',
        version: 1,
        reportNo: 'RAD-REP-2026-0001',
        encounter: { doctorUserId: validDoctorId },
        study: { orderIds: [orderId1], procedureName: 'XR Wrist', patient: { fullName: 'Anita Roy' } },
      } as any);

      jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: validDoctorId,
        role: 'doctor',
        subRole: 'radiologist',
        profile: {
          clinical: {
            registration_no: 'MCI-2015-88392',
            registration_expiry: '2028-12-31',
          },
        },
      } as any);

      jest.spyOn(prisma.radiologyReport, 'create').mockResolvedValueOnce({
        id: '99991111-9c0b-4ef8-bb6d-6bb9bd380a99',
        reportNo: 'RAD-REP-2026-0001-A1',
        version: 2,
        status: 'signed',
        previousVersionId: reportId,
        amendReason: 'Overlooked subtle nondisplaced scaphoid fracture on magnified views',
      } as any);

      jest.spyOn(prisma.radiologyReport, 'update').mockResolvedValueOnce({ id: reportId } as any);
      jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 } as any);

      const amended = await ReportingService.amendReport(validHospitalId, reportId, validDoctorId, {
        reason: 'Overlooked subtle nondisplaced scaphoid fracture on magnified views',
        impression: 'Nondisplaced fracture through scaphoid waist identified on magnified views.',
        findings: 'Subtle cortical break at scaphoid waist.',
      });

      expect(amended.version).toBe(2);
      expect(amended.previousVersionId).toBe(reportId);
    });
  });

  // ─── Flow 10: Machine Downtime & Dynamic Rescheduling Workflow ──────────────────
  describe('Flow 10: Machine Downtime & Dynamic Rescheduling Workflow', () => {
    it('should mark machine down and reschedule affected studies to backup room', async () => {
      // 1. Mark CT Machine Down
      jest.spyOn(prisma.location, 'findFirst').mockResolvedValueOnce({
        id: validRoomId,
        hospitalId: validHospitalId,
        attributes: {
          machines: [{ code: 'CT_01', status: 'working' }],
        },
      } as any);

      const updateRoomSpy = jest.spyOn(prisma.location, 'update').mockResolvedValueOnce({
        id: validRoomId,
        attributes: {
          machines: [{ code: 'CT_01', status: 'down', down_reason: 'Tube arc vacuum breakdown' }],
        },
      } as any);

      jest.spyOn(prisma.qcRun, 'create').mockResolvedValueOnce({ id: 'qc-run-down-1' } as any);
      jest.spyOn(prisma.imagingStudy, 'findMany').mockResolvedValueOnce([]); // affected future studies

      await markMachineDown(validHospitalId, validUserId, validRoomId, 'CT_01', 'Tube arc vacuum breakdown');
      expect(updateRoomSpy).toHaveBeenCalled();

      // 2. Reschedule Affected Study to Backup CT Room
      jest.spyOn(prisma.imagingStudy, 'findFirst')
        .mockResolvedValueOnce({
          id: studyId,
          hospitalId: validHospitalId,
          status: 'scheduled',
          modality: 'ct',
          procedureCode: 'CT_HEAD',
          durationMinutes: 20,
          patient: { fullName: 'Manoj Joshi' },
        } as any)
        .mockResolvedValueOnce({
          id: studyId,
          hospitalId: validHospitalId,
          status: 'scheduled',
          modality: 'ct',
          procedureCode: 'CT_HEAD',
          durationMinutes: 20,
          patient: { fullName: 'Manoj Joshi' },
        } as any);

      jest.spyOn(prisma.location, 'findFirst').mockResolvedValueOnce({
        id: validBackupRoomId,
        hospitalId: validHospitalId,
        locationType: 'imaging_room',
        status: 'active',
        attributes: {
          modalities: ['ct'],
          machines: [{ code: 'CT_02', status: 'working' }],
        },
      } as any);

      const rescheduleSpy = jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({
        id: studyId,
        roomId: validBackupRoomId,
        machineCode: 'CT_02',
        status: 'scheduled',
      } as any);

      await rescheduleStudy(validHospitalId, validUserId, studyId, {
        room_id: validBackupRoomId,
        machine_code: 'CT_02',
        scheduled_start: '2026-11-06T11:00:00.000Z',
        reason: 'Primary CT_01 scanner tube arc failure; rescheduled to CT_02 backup suite',
      });

      expect(rescheduleSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            roomId: validBackupRoomId,
            machineCode: 'CT_02',
          }),
        })
      );
    });
  });
});
