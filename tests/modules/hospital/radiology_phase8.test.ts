import { RadiologyDashboardService } from '../../../src/modules/hospital/radiology/dashboard/dashboard.service';
import { RadiologyDashboardController } from '../../../src/modules/hospital/radiology/dashboard/dashboard.controller';
import { RadiologyAnalyticsService } from '../../../src/modules/hospital/radiology/analytics/analytics.service';
import { RadiologyAnalyticsController } from '../../../src/modules/hospital/radiology/analytics/analytics.controller';
import {
  runRadiologyStatDelayTracking,
  runRadiologyTatBreachAlerts,
  runRadiologyPreparationReminders,
  runRadiologyNoShowMarker,
  runRadiologyStartupAndKitReminder,
  runRadiologyCredentialAndLicenceCheck,
  runRadiologyHandoverAckTimeout,
  runRadiologyMonthlyReturns,
} from '../../../src/jobs/hospital/radiologyScheduledJobs';
import { runHospitalJob, HOSPITAL_JOBS } from '../../../src/jobs/hospital/index';
import { prisma } from '../../../src/db/prisma';
import * as escalationService from '../../../src/modules/hospital/clinical/escalation/escalation.service';
import * as notificationService from '../../../src/modules/hospital/notifications/notifications.service';

describe('Phase 8 - Dashboard, Analytics & Scheduled Jobs', () => {
  const validHospitalId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const validBranchId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';
  const validUserId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('1. Radiology Live Operational Dashboard', () => {
    it('should aggregate live operational KPI cards and queue metrics', async () => {
      jest.spyOn(prisma.serviceOrder, 'count').mockResolvedValueOnce(4); // ordersAwaitingSchedule
      jest.spyOn(prisma.imagingStudy, 'count').mockResolvedValueOnce(12); // scheduledToday
      jest.spyOn(prisma.imagingStudy, 'count').mockResolvedValueOnce(3); // checkedIn
      jest.spyOn(prisma.imagingStudy, 'count').mockResolvedValueOnce(2); // inProgress
      jest.spyOn(prisma.imagingStudy, 'count').mockResolvedValueOnce(5); // scannedPendingReport
      jest.spyOn(prisma.radiologyReport, 'count').mockResolvedValueOnce(1); // preliminaryReports
      jest.spyOn(prisma.serviceOrder, 'count').mockResolvedValueOnce(2); // criticalUnack
      jest.spyOn(prisma.task, 'count').mockResolvedValueOnce(1); // pendingPortables

      jest.spyOn(prisma.location, 'findMany').mockResolvedValueOnce([
        {
          id: 'room-1',
          name: 'CT Room 1',
          attributes: {
            machines: [
              { code: 'CT_01', make: 'Siemens', model: 'Somatom', status: 'down', down_reason: 'Tube arc' },
              { code: 'CT_02', make: 'GE', model: 'Revolution', status: 'working' },
            ],
          },
        } as any,
      ]);

      jest.spyOn(prisma.imagingStudy, 'findMany').mockResolvedValueOnce([
        { modality: 'ct' },
        { modality: 'ct' },
        { modality: 'xray' },
        { modality: 'mri' },
      ] as any);

      const dashboard = await RadiologyDashboardService.getDashboard(validHospitalId);

      expect(dashboard.kpi_cards.orders_awaiting_schedule).toBe(4);
      expect(dashboard.kpi_cards.scheduled_today).toBe(12);
      expect(dashboard.kpi_cards.checked_in).toBe(3);
      expect(dashboard.kpi_cards.in_progress).toBe(2);
      expect(dashboard.kpi_cards.scanned_pending_report).toBe(5);
      expect(dashboard.kpi_cards.critical_unacknowledged).toBe(2);
      expect(dashboard.kpi_cards.down_machines_count).toBe(1);
      expect(dashboard.down_machines[0].machine_code).toBe('CT_01');
      expect(dashboard.modality_volume_today.ct).toBe(2);
      expect(dashboard.modality_volume_today.xray).toBe(1);
    });

    it('should support branch-specific dashboard filtering', async () => {
      const orderCountSpy = jest.spyOn(prisma.serviceOrder, 'count').mockResolvedValue(1);
      const studyCountSpy = jest.spyOn(prisma.imagingStudy, 'count').mockResolvedValue(2);
      const reportCountSpy = jest.spyOn(prisma.radiologyReport, 'count').mockResolvedValue(0);
      const taskCountSpy = jest.spyOn(prisma.task, 'count').mockResolvedValue(0);
      const locationSpy = jest.spyOn(prisma.location, 'findMany').mockResolvedValue([]);
      const studyFindSpy = jest.spyOn(prisma.imagingStudy, 'findMany').mockResolvedValue([]);

      const dashboard = await RadiologyDashboardService.getDashboard(validHospitalId, validBranchId);

      expect(locationSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            hospitalId: validHospitalId,
            branchId: validBranchId,
          }),
        })
      );
      expect(reportCountSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            hospitalId: validHospitalId,
            study: { branchId: validBranchId },
          }),
        })
      );
      expect(dashboard.kpi_cards).toBeDefined();
    });

    it('should respond via RadiologyDashboardController.getDashboard', async () => {
      jest.spyOn(RadiologyDashboardService, 'getDashboard').mockResolvedValueOnce({
        kpi_cards: {
          orders_awaiting_schedule: 1,
          scheduled_today: 5,
          checked_in: 2,
          in_progress: 1,
          scanned_pending_report: 0,
          preliminary_reports: 0,
          critical_unacknowledged: 0,
          pending_portable_requests: 0,
          down_machines_count: 0,
        },
        down_machines: [],
        modality_volume_today: {},
      } as any);

      const req: any = {
        hospitalId: validHospitalId,
        query: { branchId: validBranchId },
      };
      const jsonMock = jest.fn();
      const res: any = { json: jsonMock };
      const next = jest.fn();

      await RadiologyDashboardController.getDashboard(req, res, next);

      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({ kpi_cards: expect.any(Object) }),
        })
      );
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe('2. Radiology Analytics & Operational KPIs', () => {
    it('should compute volume analytics with modality and procedure breakdown', async () => {
      jest.spyOn(prisma.imagingStudy, 'findMany').mockResolvedValueOnce([
        {
          id: 's1',
          modality: 'ct',
          procedureCode: 'CT_BRAIN',
          procedureName: 'CT Brain Plain',
          walkIn: false,
          status: 'signed',
          createdAt: new Date(),
        },
        {
          id: 's2',
          modality: 'ct',
          procedureCode: 'CT_BRAIN',
          procedureName: 'CT Brain Plain',
          walkIn: false,
          status: 'signed',
          createdAt: new Date(),
        },
        {
          id: 's3',
          modality: 'xray',
          procedureCode: 'XR_CHEST_PA',
          procedureName: 'Chest X-Ray PA View',
          walkIn: true,
          status: 'signed',
          createdAt: new Date(),
        },
      ] as any);

      const analytics = await RadiologyAnalyticsService.getVolumeAnalytics(validHospitalId, {});

      expect(analytics.total_studies).toBe(3);
      expect(analytics.modality_breakdown.ct).toBe(2);
      expect(analytics.modality_breakdown.xray).toBe(1);
      expect(analytics.walk_in_count).toBe(1);
      expect(analytics.scheduled_count).toBe(2);
      expect(analytics.top_procedures[0].code).toBe('CT_BRAIN');
      expect(analytics.top_procedures[0].count).toBe(2);
    });

    it('should compute TAT analytics for scan and report compliance', async () => {
      const now = new Date();
      jest.spyOn(prisma.imagingStudy, 'findMany').mockResolvedValueOnce([
        {
          id: 's1',
          modality: 'ct',
          createdAt: new Date(now.getTime() - 180 * 60000),
          checkedInAt: new Date(now.getTime() - 170 * 60000),
          startedAt: new Date(now.getTime() - 150 * 60000),
          endedAt: new Date(now.getTime() - 120 * 60000), // 30 mins scan duration
          reports: [
            {
              signedAt: new Date(now.getTime() - 60 * 60000), // 60 mins report duration
              isCritical: false,
            },
          ],
        },
      ] as any);

      const tat = await RadiologyAnalyticsService.getTatAnalytics(validHospitalId, {});

      expect(tat.total_analyzed).toBe(1);
      expect(tat.scan_tat.count).toBe(1);
      expect(tat.scan_tat.median_minutes).toBe(30);
      expect(tat.scan_tat.compliance_percentage).toBe(100);
      expect(tat.report_tat.count).toBe(1);
      expect(tat.report_tat.median_minutes).toBe(60);
      expect(tat.report_tat.compliance_percentage).toBe(100);
    });

    it('should handle empty study set in TAT analytics without division by zero', async () => {
      jest.spyOn(prisma.imagingStudy, 'findMany').mockResolvedValueOnce([]);

      const tat = await RadiologyAnalyticsService.getTatAnalytics(validHospitalId, {});

      expect(tat.total_analyzed).toBe(0);
      expect(tat.scan_tat.count).toBe(0);
      expect(tat.scan_tat.median_minutes).toBe(0);
      expect(tat.scan_tat.compliance_percentage).toBe(100);
      expect(tat.report_tat.count).toBe(0);
      expect(tat.report_tat.median_minutes).toBe(0);
      expect(tat.report_tat.compliance_percentage).toBe(100);
    });

    it('should compute machine utilization statistics with branch and modality filter', async () => {
      const studySpy = jest.spyOn(prisma.imagingStudy, 'findMany').mockResolvedValueOnce([
        { machineCode: 'CT_01', modality: 'ct' },
        { machineCode: 'CT_01', modality: 'ct' },
      ] as any);

      const locationSpy = jest.spyOn(prisma.location, 'findMany').mockResolvedValueOnce([
        {
          id: 'room-1',
          name: 'CT Suite',
          attributes: {
            machines: [{ code: 'CT_01', make: 'Siemens', model: 'Somatom', status: 'working', modality: 'ct' }],
          },
        },
      ] as any);

      const util = await RadiologyAnalyticsService.getMachineUtilization(validHospitalId, {
        branch_id: validBranchId,
        modality: 'ct',
      });

      expect(studySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            hospitalId: validHospitalId,
            branchId: validBranchId,
            modality: 'ct',
          }),
        })
      );
      expect(locationSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            hospitalId: validHospitalId,
            branchId: validBranchId,
          }),
        })
      );
      expect(util.machines).toHaveLength(1);
      expect(util.machines[0].machine_code).toBe('CT_01');
      expect(util.machines[0].total_scans_in_period).toBe(2);
    });

    it('should compute repeat scan rates and reason breakdown', async () => {
      jest.spyOn(prisma.imagingStudy, 'findMany').mockResolvedValueOnce([
        {
          repeats: [
            { reason: 'patient_movement', view_name: 'Chest PA' },
            { reason: 'positioning', view_name: 'Chest Lateral' },
          ],
        },
        {
          repeats: [],
        },
      ] as any);

      const repeats = await RadiologyAnalyticsService.getRepeatsAnalytics(validHospitalId, {});

      expect(repeats.total_studies).toBe(2);
      expect(repeats.studies_with_repeats).toBe(1);
      expect(repeats.total_repeated_views).toBe(2);
      expect(repeats.repeat_rate_percentage).toBe(50);
      expect(repeats.reasons_breakdown.patient_movement).toBe(1);
      expect(repeats.reasons_breakdown.positioning).toBe(1);
    });

    it('should compute contrast reactions analytics by severity and agent', async () => {
      jest.spyOn(prisma.incident, 'findMany').mockResolvedValueOnce([
        {
          harmLevel: 'moderate',
          description: 'Urticaria and bronchospasm',
          review: { contrast_agent: 'Omnipaque 350' },
        },
        {
          harmLevel: 'mild',
          description: 'Nausea and transient flushing',
          review: { contrast_agent: 'Omnipaque 350' },
        },
      ] as any);

      const reactions = await RadiologyAnalyticsService.getContrastReactions(validHospitalId, {});

      expect(reactions.total_reactions).toBe(2);
      expect(reactions.severity_breakdown.moderate).toBe(1);
      expect(reactions.severity_breakdown.mild).toBe(1);
      expect(reactions.agents_breakdown['Omnipaque 350']).toBe(2);
    });

    it('should compute radiation dose trends (average DLP and DAP)', async () => {
      jest.spyOn(prisma.imagingStudy, 'findMany').mockResolvedValueOnce([
        {
          modality: 'ct',
          procedureCode: 'CT_CHEST',
          procedureName: 'CT Chest with Contrast',
          radiationDose: { dlp_mgy_cm: 450.5, dap_gy_cm2: 12.5 },
        },
        {
          modality: 'ct',
          procedureCode: 'CT_CHEST',
          procedureName: 'CT Chest with Contrast',
          radiationDose: { dlp_mgy_cm: 510.5, dap_gy_cm2: 15.5 },
        },
      ] as any);

      const dose = await RadiologyAnalyticsService.getRadiationDoseTrends(validHospitalId, {});

      expect(dose.procedures_dose_summary).toHaveLength(1);
      expect(dose.procedures_dose_summary[0].procedure_code).toBe('CT_CHEST');
      expect(dose.procedures_dose_summary[0].sample_size).toBe(2);
      expect(dose.procedures_dose_summary[0].average_dlp_mgy_cm).toBe(480.5);
      expect(dose.procedures_dose_summary[0].average_dap_gy_cm2).toBe(14);
    });

    it('should compute critical findings volume and mean doctor acknowledgement time', async () => {
      const t1 = new Date('2026-11-04T10:00:00.000Z');
      const t2 = new Date('2026-11-04T10:15:00.000Z'); // 15 mins to acknowledge

      jest.spyOn(prisma.serviceOrder, 'findMany').mockResolvedValueOnce([
        {
          id: 'ord-1',
          reviewedAt: t1,
          criticalAckAt: t2,
        },
        {
          id: 'ord-2',
          reviewedAt: t1,
          criticalAckAt: null,
        },
      ] as any);

      const critical = await RadiologyAnalyticsService.getCriticalFindingsAnalytics(validHospitalId, {});

      expect(critical.total_critical_findings).toBe(2);
      expect(critical.acknowledged_count).toBe(1);
      expect(critical.unacknowledged_count).toBe(1);
      expect(critical.mean_time_to_acknowledgment_minutes).toBe(15);
      expect(critical.median_time_to_acknowledgment_minutes).toBe(15);
    });

    it('should serve analytics endpoints via RadiologyAnalyticsController', async () => {
      jest.spyOn(RadiologyAnalyticsService, 'getVolumeAnalytics').mockResolvedValueOnce({ total_studies: 10 } as any);
      jest.spyOn(RadiologyAnalyticsService, 'getTatAnalytics').mockResolvedValueOnce({ total_analyzed: 5 } as any);

      const req: any = {
        hospitalId: validHospitalId,
        query: { from: '2026-10-01', to: '2026-10-31' },
      };
      const jsonMock = jest.fn();
      const res: any = { json: jsonMock };
      const next = jest.fn();

      await RadiologyAnalyticsController.getVolume(req, res, next);
      expect(jsonMock).toHaveBeenCalledWith({ success: true, data: { total_studies: 10 } });

      await RadiologyAnalyticsController.getTat(req, res, next);
      expect(jsonMock).toHaveBeenCalledWith({ success: true, data: { total_analyzed: 5 } });
    });
  });

  describe('3. Scheduled Background Jobs (node-cron)', () => {
    it('should track delayed STAT radiology orders and raise level 3 escalating alerts', async () => {
      const oldTime = new Date(Date.now() - 40 * 60000); // 40 minutes old
      jest.spyOn(prisma.serviceOrder, 'findMany').mockResolvedValueOnce([
        {
          id: 'order-stat-delayed-1',
          hospitalId: validHospitalId,
          orderNo: 'RAD-ORD-STAT-01',
          patientId: 'patient-uuid',
          encounterId: 'encounter-uuid',
          serviceName: 'CT Brain Plain',
          radStatus: 'to_schedule',
          createdAt: oldTime,
          patient: { fullName: 'Aman Verma' },
        } as any,
      ]);

      jest.spyOn(prisma.alert, 'findFirst').mockResolvedValueOnce(null);
      const alertSpy = jest.spyOn(escalationService, 'createEscalatingAlert').mockResolvedValueOnce({} as any);

      const result = await runRadiologyStatDelayTracking();

      expect(result.statChecked).toBe(1);
      expect(result.statEscalated).toBe(1);
      expect(alertSpy).toHaveBeenCalledWith(
        validHospitalId,
        expect.objectContaining({
          alertType: 'radiology_stat_delay',
          level: 3,
        })
      );
    });

    it('should alert on checked-in patients waiting > 30 mins and pending portables > 45 mins', async () => {
      const waitTime = new Date(Date.now() - 35 * 60000); // 35 mins waiting
      jest.spyOn(prisma.imagingStudy, 'findMany').mockResolvedValueOnce([
        {
          id: 'study-waiting-1',
          hospitalId: validHospitalId,
          procedureName: 'MRI Lumbar Spine',
          status: 'checked_in',
          checkedInAt: waitTime,
          patient: { fullName: 'Geeta Devi' },
        } as any,
      ]);

      const portableTime = new Date(Date.now() - 50 * 60000); // 50 mins pending
      jest.spyOn(prisma.task, 'findMany').mockResolvedValueOnce([
        {
          id: 'task-portable-1',
          hospitalId: validHospitalId,
          taskNo: 'TSK-PORT-01',
          taskType: 'portable_request',
          status: 'pending',
          createdAt: portableTime,
        } as any,
      ]);

      jest.spyOn(prisma.user, 'findFirst')
        .mockResolvedValueOnce({ id: 'tech-uuid-1' } as any) // for waiting study
        .mockResolvedValueOnce({ id: 'rad-uuid-1' } as any); // for delayed portable

      const notifSpy = jest.spyOn(notificationService, 'createNotification').mockResolvedValue({} as any);

      const result = await runRadiologyTatBreachAlerts();

      expect(result.waitingAlerts).toBe(1);
      expect(result.portableAlerts).toBe(1);
      expect(notifSpy).toHaveBeenCalledWith(
        validHospitalId,
        'tech-uuid-1',
        expect.objectContaining({ type: 'patient_wait_time_exceeded' })
      );
      expect(notifSpy).toHaveBeenCalledWith(
        validHospitalId,
        'rad-uuid-1',
        expect.objectContaining({ type: 'portable_request_delayed' })
      );
    });

    it('should audit preparation reminders for tomorrow bookings requiring prep', async () => {
      jest.spyOn(prisma.imagingStudy, 'findMany').mockResolvedValueOnce([
        {
          id: 'study-prep-1',
          hospitalId: validHospitalId,
          accessionNo: 'ACC-PREP-01',
          status: 'scheduled',
          preparation: { instructions: 'Fast for 6 hours before scan', fasting_required: true },
          patient: { fullName: 'Sunil Rao', mobile: '9876543210' },
        } as any,
      ]);

      const result = await runRadiologyPreparationReminders();

      expect(result.tomorrowBookings).toBe(1);
      expect(result.remindersSent).toBe(1);
    });

    it('should mark scheduled studies that did not check in by end of day as no_show', async () => {
      jest.spyOn(prisma.imagingStudy, 'findMany').mockResolvedValueOnce([
        {
          id: 'study-missed-1',
          hospitalId: validHospitalId,
          accessionNo: 'ACC-MISSED-01',
          status: 'scheduled',
          orderIds: ['order-uuid-1'],
        } as any,
      ]);

      const studyUpdateSpy = jest.spyOn(prisma.imagingStudy, 'update').mockResolvedValueOnce({} as any);
      const orderUpdateSpy = jest.spyOn(prisma.serviceOrder, 'updateMany').mockResolvedValueOnce({ count: 1 } as any);

      const result = await runRadiologyNoShowMarker();

      expect(result.noShowMarked).toBe(1);
      expect(studyUpdateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: 'no_show' },
        })
      );
      expect(orderUpdateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { radStatus: 'no_show' },
        })
      );
    });

    it('should send daily 07:00 startup and contrast kit inspection reminders', async () => {
      jest.spyOn(prisma.hospital, 'findMany').mockResolvedValueOnce([
        { id: validHospitalId, name: 'Metro Hospital' } as any,
      ]);

      jest.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({ id: 'duty-tech-1' } as any);
      const notifSpy = jest.spyOn(notificationService, 'createNotification').mockResolvedValueOnce({} as any);

      const result = await runRadiologyStartupAndKitReminder();

      expect(result.hospitalsChecked).toBe(1);
      expect(result.remindersSent).toBe(1);
      expect(notifSpy).toHaveBeenCalledWith(
        validHospitalId,
        'duty-tech-1',
        expect.objectContaining({
          type: 'startup_qc_reminder',
        })
      );
    });

    it('should check expiring equipment and AERB licences and alert radiologist', async () => {
      const futureExpiry = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000); // 15 days ahead
      jest.spyOn(prisma.complianceRecord, 'findMany').mockResolvedValueOnce([
        {
          id: 'lic-1',
          hospitalId: validHospitalId,
          recordNo: 'AERB-LIC-001',
          title: 'CT Somatom AERB Operating Licence',
          expiryDate: futureExpiry,
        } as any,
      ]);

      jest.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({ id: 'rad-lead-1' } as any);
      const notifSpy = jest.spyOn(notificationService, 'createNotification').mockResolvedValueOnce({} as any);

      const result = await runRadiologyCredentialAndLicenceCheck();

      expect(result.expiringLicencesChecked).toBe(1);
      expect(result.licenceWarnings).toBe(1);
      expect(notifSpy).toHaveBeenCalledWith(
        validHospitalId,
        'rad-lead-1',
        expect.objectContaining({
          type: 'radiology_licence_expiring',
        })
      );
    });

    it('should escalate unacknowledged shift handovers past ackDueAt', async () => {
      const overdueTime = new Date(Date.now() - 10 * 60000);
      jest.spyOn(prisma.handover, 'findMany').mockResolvedValueOnce([
        {
          id: 'handover-overdue-1',
          hospitalId: validHospitalId,
          encounterId: 'encounter-uuid',
          shiftName: 'Morning Shift',
          ackDueAt: overdueTime,
          fromUser: { name: 'Dr. Outgoing' },
        } as any,
      ]);

      jest.spyOn(prisma.alert, 'findFirst').mockResolvedValueOnce(null);
      const alertSpy = jest.spyOn(escalationService, 'createEscalatingAlert').mockResolvedValueOnce({} as any);

      const result = await runRadiologyHandoverAckTimeout();

      expect(result.overdueHandoversChecked).toBe(1);
      expect(result.escalatedHandovers).toBe(1);
      expect(alertSpy).toHaveBeenCalledWith(
        validHospitalId,
        expect.objectContaining({
          alertType: 'HANDOVER_ACK_OVERDUE',
          level: 2,
        })
      );
    });

    it('should send statutory PC-PNDT Form F and staff TLD badge monthly reminders', async () => {
      jest.spyOn(prisma.hospital, 'findMany').mockResolvedValueOnce([
        { id: validHospitalId } as any,
      ]);

      jest.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({ id: 'incharge-doc-1' } as any);
      const notifSpy = jest.spyOn(notificationService, 'createNotification').mockResolvedValueOnce({} as any);

      const result = await runRadiologyMonthlyReturns();

      expect(result.hospitalsChecked).toBe(1);
      expect(result.notificationsSent).toBe(1);
      expect(notifSpy).toHaveBeenCalledWith(
        validHospitalId,
        'incharge-doc-1',
        expect.objectContaining({
          type: 'pcpndt_monthly_return_due',
        })
      );
    });

    it('should verify all 8 radiology jobs are registered in HOSPITAL_JOBS', async () => {
      const radiologyJobNames = [
        'radiology-stat-delay-tracking',
        'radiology-tat-breach-alerts',
        'radiology-preparation-reminders',
        'radiology-no-show-marker',
        'radiology-startup-and-kit-reminder',
        'radiology-credential-and-licence-check',
        'radiology-handover-ack-timeout',
        'radiology-monthly-returns',
      ];

      for (const name of radiologyJobNames) {
        expect(HOSPITAL_JOBS[name]).toBeDefined();
        expect(typeof HOSPITAL_JOBS[name].schedule).toBe('string');
        expect(typeof HOSPITAL_JOBS[name].run).toBe('function');
      }
    });
  });
});
