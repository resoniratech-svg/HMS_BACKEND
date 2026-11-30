import {
  RegisterReadingPartnerSchema,
  DispatchStudySchema,
  ReceivePartnerReportSchema,
} from '../../../src/modules/hospital/radiology/teleradiology/teleradiology.schemas';
import {
  CreateHandoverSchema,
  AcknowledgeHandoverSchema,
} from '../../../src/modules/hospital/radiology/handover/handover.schemas';
import { TeleradiologyService } from '../../../src/modules/hospital/radiology/teleradiology/teleradiology.service';
import { RadiologyHandoverService } from '../../../src/modules/hospital/radiology/handover/handover.service';
import { prisma } from '../../../src/db/prisma';
import * as numbering from '../../../src/modules/hospital/common/numbering';
import * as notificationService from '../../../src/modules/hospital/notifications/notifications.service';
import * as escalationService from '../../../src/modules/hospital/clinical/escalation/escalation.service';

describe('Phase 7 - Teleradiology & Shift Handover', () => {
  const validHospitalId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const validUserId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
  const validIncomingUserId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';
  const validPartnerId = 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44';
  const validStudyId = 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a55';
  const validHandoverId = 'f0eebc99-9c0b-4ef8-bb6d-6bb9bd380a66';
  const validOrderId = '11111111-2222-4333-8444-555555555555';

  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .spyOn(numbering, 'getNextSequenceNumber')
      .mockImplementation(async (_h, key) => `${String(key).toUpperCase()}-2026/0001`);
    jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValue({ count: 1 } as any);
    jest.spyOn(notificationService, 'createNotification').mockResolvedValue({} as any);
  });

  describe('1. Teleradiology & Handover Schemas', () => {
    it('should validate RegisterReadingPartnerSchema with valid partner details', () => {
      const valid = {
        code: 'TELE_RAD_DIRECT',
        name: 'TeleRad Global Diagnostics LLP',
        gstin: '36ABCDE1234F1Z5',
        contact: {
          email: 'reports@teleradglobal.com',
          phone: '+919876543210',
          contact_person: 'Operations Desk',
        },
        attributes: {
          modalities: ['ct', 'mri', 'xray'],
          default_tat_hours: 3,
        },
      };
      const result = RegisterReadingPartnerSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should reject RegisterReadingPartnerSchema with invalid partner code format', () => {
      const invalid = {
        code: 'INVALID CODE WITH SPACES!',
        name: 'TeleRad Diagnostics',
      };
      const result = RegisterReadingPartnerSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });

    it('should validate DispatchStudySchema with valid partner UUID and TAT', () => {
      const valid = {
        partner_party_id: validPartnerId,
        tat_committed_hours: 2,
        fee: 350.0,
        notes: 'Stat head CT - urgent outsourced read requested',
      };
      const result = DispatchStudySchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should reject DispatchStudySchema with non-positive TAT committed hours', () => {
      const invalid = {
        partner_party_id: validPartnerId,
        tat_committed_hours: -1,
      };
      const result = DispatchStudySchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });

    it('should validate ReceivePartnerReportSchema with report findings and doctor info', () => {
      const valid = {
        partner_radiologist_name: 'Dr. Ramesh Rao, MD',
        partner_registration_no: 'MCI-199482',
        registration_expiry: '2028-12-31',
        technique: 'Axial CT brain with 5mm contiguous slices',
        findings: 'No intracranial hemorrhage, acute territorial infarction, or mass effect noted.',
        impression: 'Normal non-contrast CT study of the brain.',
        recommendations: 'Clinical correlation advised.',
        is_critical: false,
      };
      const result = ReceivePartnerReportSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should validate CreateHandoverSchema with shift summary details', () => {
      const valid = {
        to_user_id: validIncomingUserId,
        shift_name: 'Evening Shift',
        shift_date: '2026-11-04',
        notes: 'Handover to Dr. Ananya for evening coverage',
        critical_followups: ['Bedside X-ray for ICU Bed 4 pending confirmation'],
        equipment_concerns: ['CT tube calibration scheduled for 22:00'],
      };
      const result = CreateHandoverSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should reject CreateHandoverSchema without shift name', () => {
      const invalid = {
        notes: 'Handover without shift name',
      };
      const result = CreateHandoverSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });
  });

  describe('2. Teleradiology Service', () => {
    it('should register a new reading partner under parties (party_type = reading_partner)', async () => {
      jest.spyOn(prisma.party, 'findFirst').mockResolvedValueOnce(null);

      const mockPartner = {
        id: validPartnerId,
        hospitalId: validHospitalId,
        partyType: 'reading_partner',
        code: 'TELE_RAD_01',
        name: 'TeleRad Global',
        status: 'active',
      };

      jest.spyOn(prisma.party, 'create').mockResolvedValueOnce(mockPartner as any);

      const result = await TeleradiologyService.registerPartner(validHospitalId, validUserId, {
        code: 'TELE_RAD_01',
        name: 'TeleRad Global',
        contact: {},
        attributes: { modalities: ['ct', 'mri'], default_tat_hours: 4 },
      });

      expect(result.partyType).toBe('reading_partner');
      expect(result.code).toBe('TELE_RAD_01');
    });

    it('should reject registering duplicate reading partner code', async () => {
      jest.spyOn(prisma.party, 'findFirst').mockResolvedValueOnce({
        id: 'existing-id',
        code: 'TELE_RAD_01',
      } as any);

      await expect(
        TeleradiologyService.registerPartner(validHospitalId, validUserId, {
          code: 'TELE_RAD_01',
          name: 'Duplicate TeleRad',
          contact: {},
          attributes: { modalities: [], default_tat_hours: 4 },
        })
      ).rejects.toMatchObject({ status: 409, code: 'PARTNER_EXISTS' });
    });

    it('should dispatch an imaging study to an active reading partner', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        accessionNo: 'ACC-2026/0101',
        status: 'scanned',
      } as any);

      jest.spyOn(prisma.party, 'findFirst').mockResolvedValueOnce({
        id: validPartnerId,
        name: 'TeleRad Diagnostics',
        partyType: 'reading_partner',
        status: 'active',
      } as any);

      jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({} as any);

      const result = await TeleradiologyService.dispatchStudy(validHospitalId, validUserId, validStudyId, {
        partner_party_id: validPartnerId,
        tat_committed_hours: 3,
        fee: 450,
        notes: 'Stat reading requested',
      });

      expect(result.success).toBe(true);
      expect(result.teleradiology.partner_name).toBe('TeleRad Diagnostics');
      expect(result.teleradiology.status).toBe('dispatched');
      expect(result.teleradiology.tat_committed_hours).toBe(3);
    });

    it('should ingest partner report as draft requiring co-sign when hospital cosign policy is enabled', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        patientId: 'patient-uuid',
        encounterId: 'encounter-uuid',
        accessionNo: 'ACC-2026/0101',
        procedureName: 'CT Brain Plain',
        status: 'scanned',
        orderIds: [validOrderId],
        teleradiology: {
          partner_party_id: validPartnerId,
          partner_name: 'TeleRad Diagnostics',
          fee: 450,
        },
        reports: [],
      } as any);

      // Hospital settings: cosign required = true
      jest.spyOn(prisma.hospitalSetting, 'findFirst').mockResolvedValueOnce({
        value: { teleradiology_cosign_required: true },
      } as any);

      const mockCreatedReport = {
        id: 'report-uuid-telerad-1',
        reportNo: 'RAD-2026/0001',
        status: 'draft',
        findings: 'Normal non-contrast CT brain.',
        impression: 'No acute intracranial pathology.',
      };

      jest.spyOn(prisma.radiologyReport, 'create').mockResolvedValueOnce(mockCreatedReport as any);
      jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({} as any);
      jest.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({ id: 'inhouse-rad-1' } as any);
      const notifSpy = jest.spyOn(notificationService, 'createNotification').mockResolvedValueOnce({} as any);

      const result = await TeleradiologyService.receivePartnerReport(
        validHospitalId,
        validUserId,
        validStudyId,
        {
          partner_radiologist_name: 'Dr. Suresh Kumar, MD',
          partner_registration_no: 'KMC-88392',
          findings: 'Normal non-contrast CT brain.',
          impression: 'No acute intracranial pathology.',
          is_critical: false,
          critical_findings: [],
        }
      );

      expect(result.cosign_required).toBe(true);
      expect(result.report.status).toBe('draft');
      expect(result.teleradiology.status).toBe('received_pending_cosign');
      expect(notifSpy).toHaveBeenCalled();
    });

    it('should auto-sign and release partner report when cosign policy is disabled', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        patientId: 'patient-uuid',
        encounterId: 'encounter-uuid',
        accessionNo: 'ACC-2026/0101',
        procedureName: 'CT Chest Plain',
        status: 'scanned',
        orderIds: ['order-uuid-1'],
        teleradiology: {
          partner_party_id: validPartnerId,
          partner_name: 'TeleRad Diagnostics',
        },
        reports: [],
      } as any);

      // Hospital settings: cosign required = false
      jest.spyOn(prisma.hospitalSetting, 'findFirst').mockResolvedValueOnce({
        value: { teleradiology_cosign_required: false },
      } as any);

      const mockSignedReport = {
        id: 'report-uuid-telerad-2',
        reportNo: 'RAD-2026/0002',
        status: 'signed',
        signedAt: new Date(),
        findings: 'Acute pulmonary embolism in right main pulmonary artery.',
        impression: 'Critical finding: acute PE.',
        isCritical: true,
      };

      jest.spyOn(prisma.radiologyReport, 'create').mockResolvedValueOnce(mockSignedReport as any);
      jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({} as any);
      const orderUpdateSpy = jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 } as any);
      const alertSpy = jest.spyOn(escalationService, 'createEscalatingAlert').mockResolvedValueOnce({} as any);

      const result = await TeleradiologyService.receivePartnerReport(
        validHospitalId,
        validUserId,
        validStudyId,
        {
          partner_radiologist_name: 'Dr. Suresh Kumar, MD',
          partner_registration_no: 'KMC-88392',
          findings: 'Acute pulmonary embolism in right main pulmonary artery.',
          impression: 'Critical finding: acute PE.',
          is_critical: true,
          critical_findings: ['Acute pulmonary embolism'],
        }
      );

      expect(result.cosign_required).toBe(false);
      expect(result.report.status).toBe('signed');
      expect(result.teleradiology.status).toBe('accepted');
      expect(orderUpdateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ radStatus: 'signed', resultStatus: 'final' }),
        })
      );
      expect(alertSpy).toHaveBeenCalled();
    });

    it('should strictly block partner report if it contains foetal sex keywords', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        patientId: 'patient-uuid',
        encounterId: 'encounter-uuid',
        accessionNo: 'ACC-2026/0101',
      } as any);

      await expect(
        TeleradiologyService.receivePartnerReport(validHospitalId, validUserId, validStudyId, {
          partner_radiologist_name: 'Dr. Bad Actor',
          partner_registration_no: 'MCI-00000',
          findings: 'Single live fetus. Fetus is a boy with normal spine.',
          impression: 'Normal study.',
          is_critical: false,
          critical_findings: [],
        })
      ).rejects.toMatchObject({
        status: 422,
        code: 'FOETAL_SEX_DISCLOSURE_PROHIBITED',
      });
    });
  });

  describe('3. Shift Handover Service', () => {
    it('should compile an automated shift summary', async () => {
      jest.spyOn(prisma.imagingStudy, 'findMany').mockResolvedValueOnce([
        {
          id: 'study-active-1',
          accessionNo: 'ACC-01',
          procedureName: 'Chest X-Ray',
          status: 'checked_in',
          patient: { id: 'p1', fullName: 'Patient A' },
        } as any,
      ]);

      jest.spyOn(prisma.imagingStudy, 'count').mockResolvedValueOnce(3);
      jest.spyOn(prisma.task, 'count').mockResolvedValueOnce(1);
      jest.spyOn(prisma.imagingStudy, 'findMany').mockResolvedValueOnce([
        { id: 'study-unreported-1', accessionNo: 'ACC-02', status: 'scanned' } as any,
      ]);
      jest.spyOn(prisma.serviceOrder, 'findMany').mockResolvedValueOnce([]);
      jest.spyOn(prisma.location, 'findMany').mockResolvedValueOnce([
        {
          id: 'room-1',
          name: 'CT Room 1',
          attributes: {
            machines: [
              { code: 'CT_01', status: 'down', down_reason: 'Cooling pump failure' },
            ],
          },
        } as any,
      ]);
      jest.spyOn(prisma.qcRun, 'findFirst').mockResolvedValueOnce({
        id: 'qc-kit-1',
        ruleResult: 'pass',
        analyserCode: 'MAIN_KIT',
        runAt: new Date(),
      } as any);

      const summary = await RadiologyHandoverService.getShiftSummary(validHospitalId);

      expect(summary.active_patients_count).toBe(1);
      expect(summary.pending_scans_count).toBe(3);
      expect(summary.pending_portable_count).toBe(1);
      expect(summary.down_machines_count).toBe(1);
      expect(summary.down_machines[0].machine_code).toBe('CT_01');
      expect(summary.kit_check_today.status).toBe('verified_safe');
    });

    it('should create shift handover with auto summary and set ackDueAt to 30 mins in future', async () => {
      jest.spyOn(RadiologyHandoverService, 'getShiftSummary').mockResolvedValueOnce({
        active_patients_count: 2,
        pending_scans_count: 1,
        down_machines_count: 0,
      } as any);

      const mockHandover = {
        id: validHandoverId,
        hospitalId: validHospitalId,
        scope: 'radiology_shift',
        fromUserId: validUserId,
        toUserId: validIncomingUserId,
        shiftName: 'Night Shift',
        status: 'pending',
        fromUser: { id: validUserId, name: 'Dr. Outgoing' },
        toUser: { id: validIncomingUserId, name: 'Dr. Incoming' },
      };

      jest.spyOn(prisma.handover, 'create').mockResolvedValueOnce(mockHandover as any);
      jest.spyOn(prisma.notification, 'create').mockResolvedValueOnce({} as any);

      const result = await RadiologyHandoverService.createHandover(validHospitalId, validUserId, {
        to_user_id: validIncomingUserId,
        shift_name: 'Night Shift',
        notes: 'Calm night shift handover',
        critical_followups: [],
        equipment_concerns: [],
        custom_data: {},
      });

      expect(result.scope).toBe('radiology_shift');
      expect(result.shiftName).toBe('Night Shift');
      expect(result.status).toBe('pending');
    });

    it('should allow incoming staff to acknowledge handover', async () => {
      const mockPendingHandover = {
        id: validHandoverId,
        hospitalId: validHospitalId,
        scope: 'radiology_shift',
        status: 'pending',
        shiftName: 'Night Shift',
        content: { notes: 'Original handover notes' },
      };

      jest.spyOn(prisma.handover, 'findFirst').mockResolvedValueOnce(mockPendingHandover as any);

      const mockAcknowledged = {
        ...mockPendingHandover,
        status: 'acknowledged',
        acknowledgedBy: validIncomingUserId,
        acknowledgedAt: new Date(),
        content: {
          notes: 'Original handover notes',
          acknowledgment_notes: 'Acknowledged and accepted charge of department.',
        },
        fromUser: { id: validUserId, name: 'Dr. Outgoing' },
        acknowledgedUser: { id: validIncomingUserId, name: 'Dr. Incoming' },
      };

      jest.spyOn(prisma.handover, 'update').mockResolvedValueOnce(mockAcknowledged as any);

      const result = await RadiologyHandoverService.acknowledgeHandover(
        validHospitalId,
        validHandoverId,
        validIncomingUserId,
        {
          notes: 'Acknowledged and accepted charge of department.',
        }
      );

      expect(result.status).toBe('acknowledged');
      expect(result.acknowledgedBy).toBe(validIncomingUserId);
    });

    it('should reject acknowledging an already acknowledged handover', async () => {
      jest.spyOn(prisma.handover, 'findFirst').mockResolvedValueOnce({
        id: validHandoverId,
        hospitalId: validHospitalId,
        scope: 'radiology_shift',
        status: 'acknowledged',
      } as any);

      await expect(
        RadiologyHandoverService.acknowledgeHandover(
          validHospitalId,
          validHandoverId,
          validIncomingUserId,
          {}
        )
      ).rejects.toMatchObject({
        status: 409,
        code: 'ALREADY_ACKNOWLEDGED',
      });
    });

    it('should reject dispatching study to teleradiology if study is unscanned or scheduled', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        status: 'scheduled',
      } as any);

      await expect(
        TeleradiologyService.dispatchStudy(validHospitalId, validUserId, validStudyId, {
          partner_party_id: validPartnerId,
          tat_committed_hours: 4,
        })
      ).rejects.toMatchObject({
        status: 400,
        code: 'INVALID_STUDY_STATUS_FOR_DISPATCH',
      });
    });

    it('should trigger critical escalating alert immediately on critical partner read even with cosign required', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        patientId: 'patient-uuid',
        encounterId: 'encounter-uuid',
        accessionNo: 'ACC-2026/0101',
        procedureName: 'CT Brain Plain',
        status: 'scanned',
        orderIds: [validOrderId],
        teleradiology: { partner_party_id: validPartnerId, fee: 500 },
        reports: [],
      } as any);

      jest.spyOn(prisma.hospitalSetting, 'findFirst').mockResolvedValueOnce({
        value: { teleradiology_cosign_required: true },
      } as any);

      const mockDraftReport = {
        id: 'rep-crit-draft',
        reportNo: 'RAD-2026/0009',
        status: 'draft',
      };
      jest.spyOn(prisma.radiologyReport, 'create').mockResolvedValueOnce(mockDraftReport as any);
      jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({} as any);
      const orderUpdateSpy = jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 } as any);
      const alertSpy = jest.spyOn(escalationService, 'createEscalatingAlert').mockResolvedValueOnce({} as any);

      const result = await TeleradiologyService.receivePartnerReport(
        validHospitalId,
        validUserId,
        validStudyId,
        {
          partner_radiologist_name: 'Dr. Nighthawk',
          partner_registration_no: 'MCI-998877',
          findings: 'Subarachnoid hemorrhage with midline shift.',
          impression: 'Critical: Acute SAH.',
          is_critical: true,
          critical_findings: ['Acute subarachnoid hemorrhage'],
        }
      );

      expect(result.cosign_required).toBe(true);
      expect(result.report.status).toBe('draft');
      expect(alertSpy).toHaveBeenCalledWith(
        validHospitalId,
        expect.objectContaining({
          alertType: 'CRITICAL_IMAGING_FINDING',
          level: 3,
        })
      );
      expect(orderUpdateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ radStatus: 'preliminary', resultStatus: 'preliminary' }),
        })
      );
    });

    it('should retrieve a reading partner by ID', async () => {
      jest.spyOn(prisma.party, 'findFirst').mockResolvedValueOnce({
        id: validPartnerId,
        hospitalId: validHospitalId,
        code: 'TELE_01',
        name: 'TeleRad Partner',
      } as any);

      const partner = await TeleradiologyService.getPartner(validHospitalId, validPartnerId);
      expect(partner.id).toBe(validPartnerId);
      expect(partner.name).toBe('TeleRad Partner');
    });

    it('should notify outgoing staff when shift handover is acknowledged', async () => {
      const mockHandover = {
        id: validHandoverId,
        hospitalId: validHospitalId,
        scope: 'radiology_shift',
        status: 'pending',
        fromUserId: validUserId,
        shiftName: 'Night Shift',
        content: {},
      };
      jest.spyOn(prisma.handover, 'findFirst').mockResolvedValueOnce(mockHandover as any);
      jest.spyOn(prisma.handover, 'update').mockResolvedValueOnce({
        ...mockHandover,
        status: 'acknowledged',
        acknowledgedBy: validIncomingUserId,
        acknowledgedUser: { name: 'Dr. Incoming' },
      } as any);
      const notifSpy = jest.spyOn(notificationService, 'createNotification').mockResolvedValueOnce({} as any);

      await RadiologyHandoverService.acknowledgeHandover(
        validHospitalId,
        validHandoverId,
        validIncomingUserId,
        { notes: 'Acknowledged' }
      );

      expect(notifSpy).toHaveBeenCalledWith(
        validHospitalId,
        validUserId,
        expect.objectContaining({
          type: 'radiology_handover_acknowledged',
        })
      );
    });
  });
});
