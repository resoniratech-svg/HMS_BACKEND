import {
  CreateStaffDoseRecordSchema,
  BulkDoseRecordSchema,
  DoseQuerySchema,
} from '../../../src/modules/hospital/radiology/radiation-safety/radiationSafety.schemas';
import {
  StartupCheckSchema,
  QualityCheckSchema,
  KitCheckSchema,
} from '../../../src/modules/hospital/radiology/equipment/equipment.schemas';
import {
  RadiationSafetyService,
  AERB_ANNUAL_DOSE_LIMIT_MSV,
  AERB_QUARTERLY_THRESHOLD_MSV,
} from '../../../src/modules/hospital/radiology/radiation-safety/radiationSafety.service';
import * as equipmentService from '../../../src/modules/hospital/radiology/equipment/equipment.service';
import { prisma } from '../../../src/db/prisma';
import * as escalationService from '../../../src/modules/hospital/clinical/escalation/escalation.service';
import * as notificationService from '../../../src/modules/hospital/notifications/notifications.service';

describe('Phase 6 - Radiation Safety & Maintenance Logs', () => {
  const validHospitalId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const validUserId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
  const validStaffId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(notificationService, 'createNotification').mockResolvedValue({} as any);
  });

  describe('1. Radiation Safety Schemas', () => {
    it('should validate CreateStaffDoseRecordSchema with valid payload', () => {
      const valid = {
        user_id: validStaffId,
        badge_no: 'TLD-RAD-2026-088',
        period_from: '2026-01-01',
        period_to: '2026-03-31',
        dose_msv: 1.25,
        notes: 'Routine Q1 monitoring',
      };
      const result = CreateStaffDoseRecordSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should reject negative radiation dose in mSv', () => {
      const invalid = {
        user_id: validStaffId,
        badge_no: 'TLD-RAD-2026-088',
        period_from: '2026-01-01',
        period_to: '2026-03-31',
        dose_msv: -0.5,
      };
      const result = CreateStaffDoseRecordSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });

    it('should reject non-YYYY-MM-DD date formats', () => {
      const invalid = {
        user_id: validStaffId,
        badge_no: 'TLD-RAD-2026-088',
        period_from: '01/01/2026',
        period_to: '31/03/2026',
        dose_msv: 1.0,
      };
      const result = CreateStaffDoseRecordSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });

    it('should validate BulkDoseRecordSchema with multiple records', () => {
      const bulk = {
        records: [
          {
            user_id: validStaffId,
            badge_no: 'TLD-01',
            period_from: '2026-01-01',
            period_to: '2026-03-31',
            dose_msv: 0.8,
          },
          {
            user_id: validUserId,
            badge_no: 'TLD-02',
            period_from: '2026-01-01',
            period_to: '2026-03-31',
            dose_msv: 1.4,
          },
        ],
      };
      const result = BulkDoseRecordSchema.safeParse(bulk);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.records).toHaveLength(2);
      }
    });

    it('should validate DoseQuerySchema with filters', () => {
      const query = {
        user_id: validStaffId,
        year: '2026',
        over_limit: 'true',
      };
      const result = DoseQuerySchema.safeParse(query);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.year).toBe(2026);
        expect(result.data.over_limit).toBe(true);
      }
    });
  });

  describe('2. Equipment QC & Kit Check Schemas', () => {
    it('should validate StartupCheckSchema with daily machine checks', () => {
      const check = {
        interlocks_ok: true,
        warming_up_ok: true,
        emergency_stop_ok: true,
        laser_light_ok: true,
        details: { tube_warmup_temp_c: 42 },
        notes: 'Morning shift readiness check',
      };
      const result = StartupCheckSchema.safeParse(check);
      expect(result.success).toBe(true);
    });

    it('should validate QualityCheckSchema for phantom tests', () => {
      const qc = {
        test_type: 'phantom',
        rule_result: 'pass',
        details: { ct_number_water: 0.2, noise_hu: 4.1 },
        action_taken: 'Routine weekly phantom scan completed',
      };
      const result = QualityCheckSchema.safeParse(qc);
      expect(result.success).toBe(true);
    });

    it('should validate KitCheckSchema for contrast reaction emergency kit', () => {
      const kit = {
        kit_location: 'CT_ROOM_1',
        adrenaline_available: true,
        hydrocortisone_available: true,
        chlorpheniramine_available: true,
        oxygen_available: true,
        resuscitation_equipment_ok: true,
        seals_intact: true,
        all_within_expiry: true,
        rule_result: 'pass',
      };
      const result = KitCheckSchema.safeParse(kit);
      expect(result.success).toBe(true);
    });
  });

  describe('3. Radiation Safety Service (AERB Thresholds & Alerts)', () => {
    it('should record normal dose and keep overLimit as false', async () => {
      jest.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({
        id: validStaffId,
        name: 'Sunil Kumar (Technician)',
        role: 'technician',
        subRole: 'radiology_technician',
      } as any);

      jest.spyOn(prisma.staffDoseRecord, 'findMany').mockResolvedValueOnce([
        { doseMsv: 1.2 } as any,
      ]);

      const mockCreatedRecord = {
        id: 'dose-rec-1',
        hospitalId: validHospitalId,
        userId: validStaffId,
        badgeNo: 'TLD-001',
        periodFrom: new Date('2026-01-01'),
        periodTo: new Date('2026-03-31'),
        doseMsv: 1.5,
        overLimit: false,
      };

      jest.spyOn(prisma.staffDoseRecord, 'upsert').mockResolvedValueOnce(mockCreatedRecord as any);
      const alertSpy = jest.spyOn(escalationService, 'createEscalatingAlert').mockResolvedValueOnce({} as any);

      const result = await RadiationSafetyService.recordStaffDose(validHospitalId, validUserId, {
        user_id: validStaffId,
        badge_no: 'TLD-001',
        period_from: '2026-01-01',
        period_to: '2026-03-31',
        dose_msv: 1.5,
      });

      expect(result.over_limit).toBe(false);
      expect(result.cumulative_year_msv).toBe(2.7);
      expect(result.aerb_limit_msv).toBe(AERB_ANNUAL_DOSE_LIMIT_MSV);
      expect(alertSpy).not.toHaveBeenCalled();
    });

    it('should flag quarterly dose exceeding AERB 5 mSv threshold and trigger Level 3 escalating alert', async () => {
      jest.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({
        id: validStaffId,
        name: 'Sunil Kumar (Technician)',
        role: 'technician',
        subRole: 'radiology_technician',
      } as any);

      jest.spyOn(prisma.staffDoseRecord, 'findMany').mockResolvedValueOnce([]);

      const mockOverLimitRecord = {
        id: 'dose-rec-high-quarterly',
        hospitalId: validHospitalId,
        userId: validStaffId,
        badgeNo: 'TLD-001',
        periodFrom: new Date('2026-04-01'),
        periodTo: new Date('2026-06-30'),
        doseMsv: 5.8, // > 5.0 mSv quarterly threshold
        overLimit: true,
      };

      jest.spyOn(prisma.staffDoseRecord, 'upsert').mockResolvedValueOnce(mockOverLimitRecord as any);
      jest.spyOn(prisma.encounter, 'findFirst').mockResolvedValueOnce({ id: 'enc-dummy-1' } as any);
      jest.spyOn(prisma.notification, 'create').mockResolvedValueOnce({} as any);
      const alertSpy = jest.spyOn(escalationService, 'createEscalatingAlert').mockResolvedValueOnce({} as any);
      const notifSpy = jest.spyOn(notificationService, 'createNotification').mockResolvedValueOnce({} as any);

      const result = await RadiationSafetyService.recordStaffDose(validHospitalId, validUserId, {
        user_id: validStaffId,
        badge_no: 'TLD-001',
        period_from: '2026-04-01',
        period_to: '2026-06-30',
        dose_msv: 5.8,
      });

      expect(result.over_limit).toBe(true);
      expect(alertSpy).toHaveBeenCalledWith(
        validHospitalId,
        expect.objectContaining({
          alertType: 'AERB_DOSE_LIMIT_EXCEEDED',
          level: 3,
        })
      );
      expect(notifSpy).toHaveBeenCalledWith(
        validHospitalId,
        validStaffId,
        expect.objectContaining({
          type: 'radiation_overexposure',
        })
      );
    });

    it('should flag cumulative annual dose exceeding AERB 20 mSv limit and trigger escalating alert', async () => {
      jest.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({
        id: validStaffId,
        name: 'Sunil Kumar (Technician)',
        role: 'technician',
        subRole: 'radiology_technician',
      } as any);

      // Previous doses in same year total 18.0 mSv
      jest.spyOn(prisma.staffDoseRecord, 'findMany').mockResolvedValueOnce([
        { doseMsv: 9.0 } as any,
        { doseMsv: 9.0 } as any,
      ]);

      const mockOverAnnualRecord = {
        id: 'dose-rec-over-annual',
        hospitalId: validHospitalId,
        userId: validStaffId,
        badgeNo: 'TLD-001',
        periodFrom: new Date('2026-07-01'),
        periodTo: new Date('2026-09-30'),
        doseMsv: 3.5, // Total becomes 18 + 3.5 = 21.5 mSv (> 20 mSv)
        overLimit: true,
      };

      jest.spyOn(prisma.staffDoseRecord, 'upsert').mockResolvedValueOnce(mockOverAnnualRecord as any);
      jest.spyOn(prisma.encounter, 'findFirst').mockResolvedValueOnce({ id: 'enc-dummy-1' } as any);
      const alertSpy = jest.spyOn(escalationService, 'createEscalatingAlert').mockResolvedValueOnce({} as any);

      const result = await RadiationSafetyService.recordStaffDose(validHospitalId, validUserId, {
        user_id: validStaffId,
        badge_no: 'TLD-001',
        period_from: '2026-07-01',
        period_to: '2026-09-30',
        dose_msv: 3.5,
      });

      expect(result.over_limit).toBe(true);
      expect(result.cumulative_year_msv).toBe(21.5);
      expect(alertSpy).toHaveBeenCalledWith(
        validHospitalId,
        expect.objectContaining({
          alertType: 'AERB_DOSE_LIMIT_EXCEEDED',
          level: 3,
        })
      );
    });

    it('should generate staff dose summary with percentages and ranking', async () => {
      jest.spyOn(prisma.staffDoseRecord, 'findMany').mockResolvedValueOnce([
        {
          userId: validStaffId,
          badgeNo: 'TLD-001',
          doseMsv: 12.5,
          overLimit: false,
          user: { id: validStaffId, name: 'Sunil Kumar', employeeCode: 'EMP-101' },
        } as any,
        {
          userId: validUserId,
          badgeNo: 'TLD-002',
          doseMsv: 2.0,
          overLimit: false,
          user: { id: validUserId, name: 'Dr. Meena', employeeCode: 'EMP-102' },
        } as any,
      ]);

      const summary = await RadiationSafetyService.getStaffDoseSummary(validHospitalId, 2026);
      expect(summary).toHaveLength(2);
      expect(summary[0].user.name).toBe('Sunil Kumar');
      expect(summary[0].total_dose_msv).toBe(12.5);
      expect(summary[0].remaining_allowable_msv).toBe(7.5);
      expect(summary[0].percentage_of_limit).toBe(62.5);
      expect(summary[1].user.name).toBe('Dr. Meena');
      expect(summary[1].percentage_of_limit).toBe(10);
    });
  });

  describe('4. Equipment QC & Kit Checks (qc_runs department = radiology)', () => {
    it('should log startup check with ruleResult pass when all checks are ok', async () => {
      const mockQcRun = {
        id: 'qc-run-1',
        hospitalId: validHospitalId,
        department: 'radiology',
        entryType: 'startup_check',
        analyserCode: 'CT_SCANNER_01',
        ruleResult: 'pass',
        rulesBroken: [],
        details: {
          interlocks_ok: true,
          warming_up_ok: true,
          emergency_stop_ok: true,
          laser_light_ok: true,
        },
      };

      jest.spyOn(prisma.qcRun, 'create').mockResolvedValueOnce(mockQcRun as any);

      const result = await equipmentService.recordStartupCheck(
        validHospitalId,
        validUserId,
        'CT_SCANNER_01',
        {
          interlocks_ok: true,
          warming_up_ok: true,
          emergency_stop_ok: true,
          laser_light_ok: true,
          notes: 'Daily AM check passed',
        }
      );

      expect(result.department).toBe('radiology');
      expect(result.entryType).toBe('startup_check');
      expect(result.ruleResult).toBe('pass');
      expect(result.rulesBroken).toEqual([]);
    });

    it('should log startup check with ruleResult fail when any critical check fails', async () => {
      const mockQcRun = {
        id: 'qc-run-2',
        hospitalId: validHospitalId,
        department: 'radiology',
        entryType: 'startup_check',
        analyserCode: 'CT_SCANNER_01',
        ruleResult: 'fail',
        rulesBroken: ['STARTUP_CHECK_FAILED'],
        details: {
          interlocks_ok: false,
          warming_up_ok: true,
          emergency_stop_ok: true,
          laser_light_ok: true,
        },
      };

      jest.spyOn(prisma.qcRun, 'create').mockResolvedValueOnce(mockQcRun as any);

      const result = await equipmentService.recordStartupCheck(
        validHospitalId,
        validUserId,
        'CT_SCANNER_01',
        {
          interlocks_ok: false,
          warming_up_ok: true,
          emergency_stop_ok: true,
          laser_light_ok: true,
        }
      );

      expect(result.ruleResult).toBe('fail');
      expect(result.rulesBroken).toContain('STARTUP_CHECK_FAILED');
    });

    it('should log quality check phantom test', async () => {
      const mockQcRun = {
        id: 'qc-run-3',
        hospitalId: validHospitalId,
        department: 'radiology',
        entryType: 'quality_check',
        analyserCode: 'MRI_3T',
        ruleResult: 'pass',
        rulesBroken: [],
        details: { test_type: 'phantom', snr_ratio: 142 },
      };

      jest.spyOn(prisma.qcRun, 'create').mockResolvedValueOnce(mockQcRun as any);

      const result = await equipmentService.recordQualityCheck(
        validHospitalId,
        validUserId,
        'MRI_3T',
        {
          test_type: 'phantom',
          rule_result: 'pass',
          details: { snr_ratio: 142 },
        }
      );

      expect(result.entryType).toBe('quality_check');
      expect(result.ruleResult).toBe('pass');
    });

    it('should log contrast reaction kit check with daily medication verification', async () => {
      const mockQcRun = {
        id: 'qc-run-4',
        hospitalId: validHospitalId,
        department: 'radiology',
        entryType: 'kit_check',
        analyserCode: 'CT_ROOM_1_KIT',
        ruleResult: 'pass',
        rulesBroken: [],
        details: {
          adrenaline: true,
          hydrocortisone: true,
          chlorpheniramine: true,
          oxygen: true,
          resuscitation_equipment: true,
          seals_intact: true,
          all_within_expiry: true,
        },
      };

      jest.spyOn(prisma.qcRun, 'create').mockResolvedValueOnce(mockQcRun as any);

      const result = await equipmentService.recordKitCheck(
        validHospitalId,
        validUserId,
        {
          kit_location: 'CT_ROOM_1_KIT',
          adrenaline_available: true,
          hydrocortisone_available: true,
          chlorpheniramine_available: true,
          oxygen_available: true,
          resuscitation_equipment_ok: true,
          seals_intact: true,
          all_within_expiry: true,
        }
      );

      expect(result.department).toBe('radiology');
      expect(result.entryType).toBe('kit_check');
      expect(result.ruleResult).toBe('pass');
    });

    it('should mark contrast reaction kit check as fail if critical medications are missing or expired', async () => {
      const mockQcRun = {
        id: 'qc-run-5',
        hospitalId: validHospitalId,
        department: 'radiology',
        entryType: 'kit_check',
        analyserCode: 'CT_ROOM_1_KIT',
        ruleResult: 'fail',
        rulesBroken: ['KIT_CHECK_DEFICIENCY'],
        details: {
          adrenaline: false,
          hydrocortisone: true,
        },
      };

      jest.spyOn(prisma.qcRun, 'create').mockResolvedValueOnce(mockQcRun as any);

      const result = await equipmentService.recordKitCheck(
        validHospitalId,
        validUserId,
        {
          kit_location: 'CT_ROOM_1_KIT',
          adrenaline_available: false, // missing adrenaline!
          hydrocortisone_available: true,
          chlorpheniramine_available: true,
          oxygen_available: true,
          resuscitation_equipment_ok: true,
          seals_intact: true,
          all_within_expiry: true,
        }
      );

      expect(result.ruleResult).toBe('fail');
      expect(result.rulesBroken).toContain('KIT_CHECK_DEFICIENCY');
    });

    it('should reject dose payload when period_to is before period_from', () => {
      const invalid = {
        user_id: validStaffId,
        badge_no: 'TLD-RAD-2026-088',
        period_from: '2026-06-30',
        period_to: '2026-01-01', // earlier than period_from
        dose_msv: 1.0,
      };
      const result = CreateStaffDoseRecordSchema.safeParse(invalid);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('period_to must be on or after period_from');
      }
    });

    it('should process bulk dose upload for multiple workers', async () => {
      jest.spyOn(prisma.user, 'findFirst').mockResolvedValue({
        id: validStaffId,
        name: 'Staff Member',
        role: 'technician',
      } as any);

      jest.spyOn(prisma.staffDoseRecord, 'findMany').mockResolvedValue([]);
      jest.spyOn(prisma.staffDoseRecord, 'upsert').mockResolvedValue({
        id: 'rec-bulk-1',
        doseMsv: 1.0,
        overLimit: false,
      } as any);

      const bulkRes = await RadiationSafetyService.recordBulkStaffDoses(validHospitalId, validUserId, {
        records: [
          {
            user_id: validStaffId,
            badge_no: 'TLD-B1',
            period_from: '2026-01-01',
            period_to: '2026-03-31',
            dose_msv: 1.0,
          },
          {
            user_id: validStaffId,
            badge_no: 'TLD-B2',
            period_from: '2026-04-01',
            period_to: '2026-06-30',
            dose_msv: 1.2,
          },
        ],
      });

      expect(bulkRes).toHaveLength(2);
      expect(bulkRes[0].cumulative_year_msv).toBe(1.0);
      expect(bulkRes[1].cumulative_year_msv).toBe(1.2);
    });

    it('should auto-mark machine down when startup check fails critical interlocks', async () => {
      const validRoomId = 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44';
      const mockQcRun = {
        id: 'qc-fail-1',
        hospitalId: validHospitalId,
        entryType: 'startup_check',
        ruleResult: 'fail',
        rulesBroken: ['STARTUP_CHECK_FAILED'],
      };
      jest.spyOn(prisma.qcRun, 'create').mockResolvedValueOnce(mockQcRun as any);

      const mockRoom = {
        id: validRoomId,
        attributes: {
          machines: [{ code: 'CT_01', status: 'working' }],
        },
      };
      jest.spyOn(prisma.qcRun, 'create').mockResolvedValue(mockQcRun as any);
      jest.spyOn(prisma.location, 'findFirst').mockResolvedValue(mockRoom as any);
      const updateSpy = jest.spyOn(prisma.location, 'update').mockResolvedValue({} as any);

      const run = await equipmentService.recordStartupCheck(
        validHospitalId,
        validUserId,
        'CT_01',
        {
          interlocks_ok: false,
          emergency_stop_ok: true,
          notes: 'Emergency stop cable loose',
        }
      );

      expect(run.ruleResult).toBe('fail');
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: validRoomId },
          data: expect.objectContaining({
            attributes: expect.objectContaining({
              machines: expect.arrayContaining([
                expect.objectContaining({ code: 'CT_01', status: 'down' }),
              ]),
            }),
          }),
        })
      );
    });

    it('should query dose records with badge_no and date range filters', async () => {
      const mockRecords = [
        {
          id: 'rec-badge-1',
          badgeNo: 'TLD-SPECIAL-01',
          doseMsv: 2.1,
          periodTo: new Date('2026-05-01'),
          user: { name: 'Dr. Test' },
        },
      ];

      const findManySpy = jest.spyOn(prisma.staffDoseRecord, 'findMany').mockResolvedValueOnce(mockRecords as any);

      const records = await RadiationSafetyService.listDoseRecords(validHospitalId, {
        badge_no: 'TLD-SPECIAL',
        from: '2026-01-01',
        to: '2026-06-30',
        over_limit: false,
      });

      expect(records).toHaveLength(1);
      expect(findManySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            hospitalId: validHospitalId,
            badgeNo: { contains: 'TLD-SPECIAL', mode: 'insensitive' },
            overLimit: false,
          }),
        })
      );
    });
  });
});
