import { prisma } from '../../../../db/prisma';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { ItReportType, ReportQueryInput } from './reports.schemas';

export async function generateItReportData(
  hospitalId: string,
  reportType: ItReportType,
  query: ReportQueryInput,
) {
  const fromDate = query.from ? new Date(query.from) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const toDate = query.to ? new Date(query.to) : new Date();

  switch (reportType) {
    case 'tickets': {
      const tickets = await prisma.task.findMany({
        where: {
          hospitalId,
          taskType: 'it_ticket',
          createdAt: { gte: fromDate, lte: toDate },
        },
        select: {
          id: true,
          category: true,
          priority: true,
          status: true,
          createdAt: true,
          responseDueAt: true,
          resolvedAt: true,
          thread: true,
        },
      });

      const total = tickets.length;
      const byCategory: Record<string, number> = {};
      const byPriority: Record<string, number> = { urgent: 0, high: 0, normal: 0, low: 0 };
      const byStatus: Record<string, number> = {};
      let totalResponseTimeMin = 0;
      let responseCount = 0;
      let totalResolveTimeMin = 0;
      let resolveCount = 0;
      let slaBreaches = 0;

      for (const t of tickets) {
        const cat = t.category || 'other';
        byCategory[cat] = (byCategory[cat] || 0) + 1;

        if (t.priority in byPriority) {
          byPriority[t.priority]++;
        }
        byStatus[t.status] = (byStatus[t.status] || 0) + 1;

        // Check first IT response in thread
        const thread = Array.isArray(t.thread) ? (t.thread as any[]) : [];
        if (thread.length > 0 && thread[0].at) {
          const firstRespAt = new Date(thread[0].at);
          const diffMin = Math.round((firstRespAt.getTime() - t.createdAt.getTime()) / 60000);
          if (diffMin >= 0) {
            totalResponseTimeMin += diffMin;
            responseCount++;
          }
        }

        // Check resolution time
        if (t.resolvedAt) {
          const diffMin = Math.round((t.resolvedAt.getTime() - t.createdAt.getTime()) / 60000);
          if (diffMin >= 0) {
            totalResolveTimeMin += diffMin;
            resolveCount++;
          }
        }

        // Check SLA breach
        if (t.responseDueAt && !t.resolvedAt && new Date() > t.responseDueAt) {
          slaBreaches++;
        }
      }

      return {
        report: 'tickets',
        from: fromDate.toISOString(),
        to: toDate.toISOString(),
        totalTickets: total,
        byCategory,
        byPriority,
        byStatus,
        avgResponseTimeMinutes: responseCount > 0 ? Math.round(totalResponseTimeMin / responseCount) : 0,
        avgResolutionTimeMinutes: resolveCount > 0 ? Math.round(totalResolveTimeMin / resolveCount) : 0,
        slaBreaches,
      };
    }

    case 'devices': {
      const branchWhere: any = { hospitalId };
      if (query.branchId) {
        branchWhere.OR = [{ branchId: query.branchId }, { branchId: null }];
      }

      const devices = await prisma.device.findMany({
        where: branchWhere,
        select: {
          id: true,
          deviceType: true,
          status: true,
          warranty: true,
          branchId: true,
          issuedTo: true,
        },
      });

      const total = devices.length;
      const byType: Record<string, number> = {};
      const byStatus: Record<string, number> = {};
      let warrantiesExpiringIn30Days = 0;
      let warrantiesExpired = 0;

      const now = new Date();
      const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

      for (const d of devices) {
        byType[d.deviceType] = (byType[d.deviceType] || 0) + 1;
        byStatus[d.status] = (byStatus[d.status] || 0) + 1;

        const expStr = (d.warranty as any)?.valid_until || (d.warranty as any)?.expiry_date;
        if (expStr) {
          const expDate = new Date(expStr);
          if (!isNaN(expDate.getTime())) {
            if (expDate < now) {
              warrantiesExpired++;
            } else if (expDate <= in30Days) {
              warrantiesExpiringIn30Days++;
            }
          }
        }
      }

      return {
        report: 'devices',
        from: fromDate.toISOString(),
        to: toDate.toISOString(),
        totalDevices: total,
        byType,
        byStatus,
        warrantiesExpired,
        warrantiesExpiringIn30Days,
      };
    }

    case 'printers': {
      const branchWhere: any = { hospitalId };
      if (query.branchId) {
        branchWhere.OR = [{ branchId: query.branchId }, { branchId: null }];
      }

      const [printers, hospitalSetting] = await Promise.all([
        prisma.device.findMany({
          where: {
            ...branchWhere,
            deviceType: { in: ['label_printer', 'wristband_printer', 'receipt_printer', 'laser_printer'] },
          },
          select: {
            id: true,
            assetTag: true,
            name: true,
            deviceType: true,
            status: true,
            capabilities: true,
          },
        }),
        prisma.hospitalSetting.findUnique({
          where: { hospitalId_section: { hospitalId, section: 'it' } },
        }),
      ]);

      const places = (hospitalSetting?.value as any)?.print_routing?.places || {};
      const mappedPlacesCount = Object.keys(places).length;

      const byType: Record<string, number> = {};
      const byStatus: Record<string, number> = {};
      for (const p of printers) {
        byType[p.deviceType] = (byType[p.deviceType] || 0) + 1;
        byStatus[p.status] = (byStatus[p.status] || 0) + 1;
      }

      return {
        report: 'printers',
        from: fromDate.toISOString(),
        to: toDate.toISOString(),
        totalPrinters: printers.length,
        byType,
        byStatus,
        mappedPlacesCount,
      };
    }

    case 'integration-uptime': {
      const events = await prisma.integrationEvent.findMany({
        where: {
          hospitalId,
          occurredAt: { gte: fromDate, lte: toDate },
        },
        select: {
          integration: true,
          ok: true,
        },
      });

      const stats: Record<
        string,
        { total: number; success: number; failure: number }
      > = {};

      for (const ev of events) {
        if (!stats[ev.integration]) {
          stats[ev.integration] = { total: 0, success: 0, failure: 0 };
        }
        stats[ev.integration].total++;
        if (ev.ok) {
          stats[ev.integration].success++;
        } else {
          stats[ev.integration].failure++;
        }
      }

      const integrationsSummary: Record<string, any> = {};
      for (const [key, val] of Object.entries(stats)) {
        integrationsSummary[key] = {
          totalEvents: val.total,
          successCount: val.success,
          failureCount: val.failure,
          successRatePercent: val.total > 0 ? Math.round((val.success / val.total) * 1000) / 10 : 0,
        };
      }

      return {
        report: 'integration-uptime',
        from: fromDate.toISOString(),
        to: toDate.toISOString(),
        totalEvents: events.length,
        integrations: integrationsSummary,
      };
    }

    case 'message-delivery': {
      const notifications = await prisma.notification.findMany({
        where: {
          hospitalId,
          createdAt: { gte: fromDate, lte: toDate },
        },
        select: {
          type: true,
          readAt: true,
        },
      });

      const total = notifications.length;
      let read = 0;
      let unread = 0;

      for (const n of notifications) {
        if (n.readAt) {
          read++;
        } else {
          unread++;
        }
      }

      return {
        report: 'message-delivery',
        from: fromDate.toISOString(),
        to: toDate.toISOString(),
        totalMessages: total,
        read,
        unread,
        readRatePercent: total > 0 ? Math.round((read / total) * 1000) / 10 : 0,
      };
    }

    case 'login-support': {
      const auditLogs = await prisma.auditLog.findMany({
        where: {
          hospitalId,
          action: {
            in: [
              'auth.unlock',
              'auth.reset_password',
              'auth.logout_all',
              'auth.login.failed',
              'auth.login.failure',
              'auth.login_failed',
              'auth.failed_login',
            ],
          },
          createdAt: { gte: fromDate, lte: toDate },
        },
        select: { action: true },
      });

      let unlocks = 0;
      let passwordResets = 0;
      let logoutsAll = 0;
      let failedLogins = 0;

      for (const l of auditLogs) {
        if (l.action === 'auth.unlock') unlocks++;
        else if (l.action === 'auth.reset_password') passwordResets++;
        else if (l.action === 'auth.logout_all') logoutsAll++;
        else failedLogins++;
      }

      return {
        report: 'login-support',
        from: fromDate.toISOString(),
        to: toDate.toISOString(),
        unlocks,
        passwordResets,
        logoutsAll,
        failedLogins,
      };
    }

    case 'downtime': {
      const downtimes = await prisma.downtimeEvent.findMany({
        where: {
          hospitalId,
          createdAt: { gte: fromDate, lte: toDate },
        },
        select: {
          id: true,
          downtimeNo: true,
          kind: true,
          status: true,
          startedAt: true,
          endedAt: true,
          backEntryUntil: true,
          incidentId: true,
        },
      });

      let plannedCount = 0;
      let unplannedCount = 0;
      let totalOutageMinutes = 0;

      for (const d of downtimes) {
        if (d.kind === 'planned') plannedCount++;
        else unplannedCount++;

        if (d.startedAt && d.endedAt) {
          const diff = Math.round((d.endedAt.getTime() - d.startedAt.getTime()) / 60000);
          if (diff > 0) totalOutageMinutes += diff;
        }
      }

      return {
        report: 'downtime',
        from: fromDate.toISOString(),
        to: toDate.toISOString(),
        totalDowntimes: downtimes.length,
        plannedCount,
        unplannedCount,
        totalOutageMinutes,
      };
    }

    case 'assets-issued': {
      const issuedDevices = await prisma.device.findMany({
        where: {
          hospitalId,
          issuedTo: { not: null },
          status: { not: 'retired' },
        },
        select: {
          id: true,
          assetTag: true,
          name: true,
          deviceType: true,
          status: true,
          issuedTo: true,
          updatedAt: true,
        },
      });

      return {
        report: 'assets-issued',
        from: fromDate.toISOString(),
        to: toDate.toISOString(),
        totalIssuedDevices: issuedDevices.length,
        devices: issuedDevices.map((d) => ({
          id: d.id,
          assetTag: d.assetTag,
          name: d.name,
          deviceType: d.deviceType,
          status: d.status,
          issuedTo: d.issuedTo,
          assignedAt: d.updatedAt,
        })),
      };
    }

    default:
      throw Object.assign(new Error(`Unsupported report type: ${reportType}`), {
        status: 400,
        code: 'INVALID_REPORT_TYPE',
      });
  }
}

export async function generateItReportExcel(
  hospitalId: string,
  reportType: ItReportType,
  query: ReportQueryInput,
): Promise<Buffer> {
  const data = await generateItReportData(hospitalId, reportType, query);

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(`IT Report - ${reportType.toUpperCase()}`);

  sheet.addRow(['IT REPORT', reportType.toUpperCase()]);
  sheet.addRow(['Hospital ID', hospitalId]);
  sheet.addRow(['Generated At', new Date().toISOString()]);
  sheet.addRow([]);

  sheet.addRow(['Metric / Key', 'Value / Details']);
  sheet.getRow(5).font = { bold: true };

  for (const [key, val] of Object.entries(data)) {
    if (typeof val === 'object' && val !== null) {
      sheet.addRow([key, JSON.stringify(val, null, 2)]);
    } else {
      sheet.addRow([key, String(val)]);
    }
  }

  sheet.getColumn(1).width = 30;
  sheet.getColumn(2).width = 70;

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export async function generateItReportPdf(
  hospitalId: string,
  reportType: ItReportType,
  query: ReportQueryInput,
): Promise<Buffer> {
  const data = await generateItReportData(hospitalId, reportType, query);

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40 });
    const buffers: Buffer[] = [];

    doc.on('data', (chunk) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', (err) => reject(err));

    doc.fontSize(18).text(`IT Operational Report: ${reportType.toUpperCase()}`, { underline: true });
    doc.moveDown(0.5);
    doc.fontSize(10).fillColor('gray').text(`Hospital ID: ${hospitalId}`);
    doc.text(`Generated At: ${new Date().toISOString()}`);
    doc.text(`Period: ${data.from} to ${data.to}`);
    doc.moveDown(1);

    doc.fillColor('black').fontSize(12).text('Report Summary & Metrics:', { underline: true });
    doc.moveDown(0.5);

    doc.fontSize(10);
    for (const [key, val] of Object.entries(data)) {
      if (key === 'report' || key === 'from' || key === 'to') continue;

      if (typeof val === 'object' && val !== null) {
        doc.font('Helvetica-Bold').text(`${key}:`);
        doc.font('Helvetica').text(JSON.stringify(val, null, 2), { indent: 20 });
      } else {
        doc.font('Helvetica-Bold').text(`${key}: `, { continued: true });
        doc.font('Helvetica').text(String(val));
      }
      doc.moveDown(0.3);
    }

    doc.end();
  });
}
