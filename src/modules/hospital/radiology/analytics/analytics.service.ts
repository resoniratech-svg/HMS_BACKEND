import { prisma } from '../../../../db/prisma';
import { AnalyticsQuery } from './analytics.schemas';

function parseDateRange(query: AnalyticsQuery) {
  const from = query.from
    ? new Date(`${query.from}T00:00:00.000Z`)
    : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const to = query.to
    ? new Date(`${query.to}T23:59:59.999Z`)
    : new Date();
  return { from, to };
}

function calculatePercentile(values: number[], percentile: number): number {
  const clean = values.filter((v) => typeof v === 'number' && !isNaN(v));
  if (clean.length === 0) return 0;
  clean.sort((a, b) => a - b);
  const index = Math.ceil((percentile / 100) * clean.length) - 1;
  return Number(clean[Math.max(0, Math.min(index, clean.length - 1))].toFixed(1));
}

export class RadiologyAnalyticsService {
  /**
   * Modality and procedure volumes across date range.
   */
  static async getVolumeAnalytics(hospitalId: string, query: AnalyticsQuery) {
    const { from, to } = parseDateRange(query);

    const where: any = {
      hospitalId,
      createdAt: { gte: from, lte: to },
    };
    if (query.modality) where.modality = query.modality;
    if (query.branch_id) where.branchId = query.branch_id;

    const studies = await prisma.imagingStudy.findMany({
      where,
      select: {
        id: true,
        modality: true,
        procedureCode: true,
        procedureName: true,
        walkIn: true,
        status: true,
        createdAt: true,
      },
    });

    const modalityVolume: Record<string, number> = {};
    const procedureVolume: Record<string, { code: string; name: string; count: number }> = {};
    let walkInCount = 0;
    let scheduledCount = 0;

    for (const s of studies) {
      modalityVolume[s.modality] = (modalityVolume[s.modality] || 0) + 1;

      if (!procedureVolume[s.procedureCode]) {
        procedureVolume[s.procedureCode] = {
          code: s.procedureCode,
          name: s.procedureName,
          count: 0,
        };
      }
      procedureVolume[s.procedureCode].count += 1;

      if (s.walkIn) {
        walkInCount++;
      } else {
        scheduledCount++;
      }
    }

    const topProcedures = Object.values(procedureVolume)
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      total_studies: studies.length,
      modality_breakdown: modalityVolume,
      top_procedures: topProcedures,
      walk_in_count: walkInCount,
      scheduled_count: scheduledCount,
    };
  }

  /**
   * Turnaround time (TAT) metrics: scan and report compliance, median, 95th percentile.
   */
  static async getTatAnalytics(hospitalId: string, query: AnalyticsQuery) {
    const { from, to } = parseDateRange(query);

    const where: any = {
      hospitalId,
      createdAt: { gte: from, lte: to },
    };
    if (query.modality) where.modality = query.modality;
    if (query.branch_id) where.branchId = query.branch_id;

    const studies = await prisma.imagingStudy.findMany({
      where,
      select: {
        id: true,
        modality: true,
        createdAt: true,
        checkedInAt: true,
        startedAt: true,
        endedAt: true,
        reports: {
          select: { signedAt: true, isCritical: true },
          orderBy: { version: 'desc' },
          take: 1,
        },
      },
    });

    const scanDurations: number[] = [];
    const reportDurations: number[] = [];
    let scanUnderTarget = 0;
    let reportUnderTarget = 0;

    const defaultScanTargetMinutes = 60;
    const defaultReportTargetMinutes = 120;

    for (const s of studies) {
      if (s.startedAt && s.endedAt) {
        const scanMins = (s.endedAt.getTime() - s.startedAt.getTime()) / 60000;
        if (scanMins > 0) {
          scanDurations.push(scanMins);
          if (scanMins <= defaultScanTargetMinutes) scanUnderTarget++;
        }
      }

      const report = s.reports[0];
      if (s.endedAt && report?.signedAt) {
        const reportMins = (report.signedAt.getTime() - s.endedAt.getTime()) / 60000;
        if (reportMins > 0) {
          reportDurations.push(reportMins);
          if (reportMins <= defaultReportTargetMinutes) reportUnderTarget++;
        }
      }
    }

    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      total_analyzed: studies.length,
      scan_tat: {
        count: scanDurations.length,
        median_minutes: calculatePercentile(scanDurations, 50),
        p95_minutes: calculatePercentile(scanDurations, 95),
        target_minutes: defaultScanTargetMinutes,
        compliance_percentage: scanDurations.length
          ? Number(((scanUnderTarget / scanDurations.length) * 100).toFixed(1))
          : 100,
      },
      report_tat: {
        count: reportDurations.length,
        median_minutes: calculatePercentile(reportDurations, 50),
        p95_minutes: calculatePercentile(reportDurations, 95),
        target_minutes: defaultReportTargetMinutes,
        compliance_percentage: reportDurations.length
          ? Number(((reportUnderTarget / reportDurations.length) * 100).toFixed(1))
          : 100,
      },
    };
  }

  /**
   * Machine utilization statistics (scan counts and room downtime).
   */
  static async getMachineUtilization(hospitalId: string, query: AnalyticsQuery) {
    const { from, to } = parseDateRange(query);

    const where: any = {
      hospitalId,
      machineCode: { not: null },
      createdAt: { gte: from, lte: to },
    };
    if (query.modality) where.modality = query.modality;
    if (query.branch_id) where.branchId = query.branch_id;

    const studies = await prisma.imagingStudy.findMany({
      where,
      select: { machineCode: true, modality: true },
    });

    const machineCounts: Record<string, number> = {};
    for (const s of studies) {
      if (s.machineCode) {
        machineCounts[s.machineCode] = (machineCounts[s.machineCode] || 0) + 1;
      }
    }

    const roomWhere: any = { hospitalId, locationType: 'imaging_room' };
    if (query.branch_id) roomWhere.branchId = query.branch_id;

    const rooms = await prisma.location.findMany({
      where: roomWhere,
      select: { id: true, name: true, attributes: true },
    });

    const machinesList: any[] = [];
    for (const room of rooms) {
      const attrs = (room.attributes as any) || {};
      const machines = Array.isArray(attrs.machines) ? attrs.machines : [];
      for (const m of machines) {
        if (query.modality && m.modality && m.modality !== query.modality) continue;
        machinesList.push({
          room_id: room.id,
          room_name: room.name,
          machine_code: m.code,
          make: m.make,
          model: m.model,
          status: m.status,
          total_scans_in_period: machineCounts[m.code] || 0,
        });
      }
    }

    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      machines: machinesList,
    };
  }

  /**
   * Repeat scan rate and reason analysis.
   */
  static async getRepeatsAnalytics(hospitalId: string, query: AnalyticsQuery) {
    const { from, to } = parseDateRange(query);

    const where: any = {
      hospitalId,
      createdAt: { gte: from, lte: to },
    };
    if (query.modality) where.modality = query.modality;
    if (query.branch_id) where.branchId = query.branch_id;

    const studies = await prisma.imagingStudy.findMany({
      where,
      select: { repeats: true },
    });

    let totalRepeats = 0;
    let studiesWithRepeats = 0;
    const reasonsMap: Record<string, number> = {};

    for (const s of studies) {
      const arr = Array.isArray(s.repeats) ? (s.repeats as any[]) : [];
      if (arr.length > 0) {
        studiesWithRepeats++;
        totalRepeats += arr.length;
        for (const r of arr) {
          const reason = r.reason || 'unspecified';
          reasonsMap[reason] = (reasonsMap[reason] || 0) + 1;
        }
      }
    }

    const repeatRate = studies.length
      ? Number(((studiesWithRepeats / studies.length) * 100).toFixed(2))
      : 0;

    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      total_studies: studies.length,
      studies_with_repeats: studiesWithRepeats,
      total_repeated_views: totalRepeats,
      repeat_rate_percentage: repeatRate,
      reasons_breakdown: reasonsMap,
    };
  }

  /**
   * Contrast reactions analytics (mild, moderate, severe).
   */
  static async getContrastReactions(hospitalId: string, query: AnalyticsQuery) {
    const { from, to } = parseDateRange(query);

    const where: any = {
      hospitalId,
      incidentType: 'contrast_reaction',
      occurredAt: { gte: from, lte: to },
    };
    if (query.branch_id) where.branchId = query.branch_id;

    const incidents = await prisma.incident.findMany({
      where,
      select: {
        harmLevel: true,
        description: true,
        review: true,
      },
    });

    const severityMap: Record<string, number> = {
      mild: 0,
      moderate: 0,
      severe: 0,
    };
    const agentsMap: Record<string, number> = {};

    for (const inc of incidents) {
      const sev = inc.harmLevel ? inc.harmLevel.toLowerCase() : 'mild';
      severityMap[sev] = (severityMap[sev] || 0) + 1;

      const review = (inc.review as any) || {};
      const agent = review.contrast_agent || 'unknown';
      agentsMap[agent] = (agentsMap[agent] || 0) + 1;
    }

    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      total_reactions: incidents.length,
      severity_breakdown: severityMap,
      agents_breakdown: agentsMap,
    };
  }

  /**
   * Radiation dose trends across procedures and modalities.
   */
  static async getRadiationDoseTrends(hospitalId: string, query: AnalyticsQuery) {
    const { from, to } = parseDateRange(query);

    const where: any = {
      hospitalId,
      createdAt: { gte: from, lte: to },
    };
    if (query.modality) where.modality = query.modality;
    if (query.branch_id) where.branchId = query.branch_id;

    const studies = await prisma.imagingStudy.findMany({
      where,
      select: {
        modality: true,
        procedureCode: true,
        procedureName: true,
        radiationDose: true,
      },
    });

    const procedureDoses: Record<
      string,
      { name: string; modality: string; count: number; dlps: number[]; daps: number[] }
    > = {};

    for (const s of studies) {
      if (!s.radiationDose) continue;
      const dose = (s.radiationDose as any) || {};
      if (!procedureDoses[s.procedureCode]) {
        procedureDoses[s.procedureCode] = {
          name: s.procedureName,
          modality: s.modality,
          count: 0,
          dlps: [],
          daps: [],
        };
      }

      procedureDoses[s.procedureCode].count++;
      if (typeof dose.dlp_mgy_cm === 'number') {
        procedureDoses[s.procedureCode].dlps.push(dose.dlp_mgy_cm);
      }
      if (typeof dose.dap_gy_cm2 === 'number') {
        procedureDoses[s.procedureCode].daps.push(dose.dap_gy_cm2);
      }
    }

    const summary = Object.entries(procedureDoses).map(([code, item]) => {
      const avgDlp = item.dlps.length
        ? Number((item.dlps.reduce((a, b) => a + b, 0) / item.dlps.length).toFixed(1))
        : null;
      const avgDap = item.daps.length
        ? Number((item.daps.reduce((a, b) => a + b, 0) / item.daps.length).toFixed(3))
        : null;

      return {
        procedure_code: code,
        procedure_name: item.name,
        modality: item.modality,
        sample_size: item.count,
        average_dlp_mgy_cm: avgDlp,
        average_dap_gy_cm2: avgDap,
      };
    });

    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      procedures_dose_summary: summary,
    };
  }

  /**
   * Critical findings volume and mean doctor acknowledgement time in minutes.
   */
  static async getCriticalFindingsAnalytics(hospitalId: string, query: AnalyticsQuery) {
    const { from, to } = parseDateRange(query);

    const where: any = {
      hospitalId,
      orderType: 'radiology',
      isCritical: true,
      createdAt: { gte: from, lte: to },
    };
    if (query.branch_id) {
      where.encounter = { branchId: query.branch_id };
    }

    const orders = await prisma.serviceOrder.findMany({
      where,
      select: {
        id: true,
        reviewedAt: true,
        criticalAckAt: true,
      },
    });

    const ackTimes: number[] = [];
    let unacknowledgedCount = 0;

    for (const o of orders) {
      if (o.criticalAckAt && o.reviewedAt) {
        const mins = (o.criticalAckAt.getTime() - o.reviewedAt.getTime()) / 60000;
        if (mins >= 0) {
          ackTimes.push(mins);
        }
      } else if (!o.criticalAckAt) {
        unacknowledgedCount++;
      }
    }

    const meanAckMins = ackTimes.length
      ? Number((ackTimes.reduce((a, b) => a + b, 0) / ackTimes.length).toFixed(1))
      : 0;

    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      total_critical_findings: orders.length,
      acknowledged_count: ackTimes.length,
      unacknowledged_count: unacknowledgedCount,
      mean_time_to_acknowledgment_minutes: meanAckMins,
      median_time_to_acknowledgment_minutes: calculatePercentile(ackTimes, 50),
    };
  }
}
