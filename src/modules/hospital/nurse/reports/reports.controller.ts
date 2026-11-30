import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import * as reportsService from './reports.service';
import { runNurseReport, reportToCsv } from './nurseReports.service';

function hospitalOf(req: Request): string {
  return (req.hospitalId ?? req.user?.hospitalId) as string;
}

function sendPdf(res: Response, filename: string, pdf: Buffer) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  res.status(200).send(pdf);
}

export async function getWardCensusPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const wardId = (req.query.ward || req.query.wardId) as string | undefined;
    sendPdf(res, 'ward-census.pdf', await reportsService.generateWardCensusPdf(hospitalOf(req), wardId));
  } catch (err) {
    next(err);
  }
}

export async function getMarSheetPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const encounterId = req.params.encounterId as string;
    sendPdf(res, `mar-${encounterId}.pdf`, await reportsService.generateMarSheetPdf(hospitalOf(req), encounterId));
  } catch (err) {
    next(err);
  }
}

export async function getHandoverSummaryPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const handoverId = req.params.handoverId as string;
    sendPdf(res, `handover-${handoverId}.pdf`, await reportsService.generateHandoverSummaryPdf(hospitalOf(req), handoverId));
  } catch (err) {
    next(err);
  }
}

export async function getBelongingsAndBodyHandoverPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const encounterId = req.params.encounterId as string;
    const type = req.query.type === 'body_handover' || req.query.type === 'body-handover' ? 'body_handover' : 'belongings';
    sendPdf(res, `${type}-${encounterId}.pdf`, await reportsService.generateBelongingsAndBodyHandoverPdf(hospitalOf(req), encounterId, type));
  } catch (err) {
    next(err);
  }
}

const notFound = (message: string) => Object.assign(new Error(message), { status: 404, code: 'NOT_FOUND' });

/** Latest handover that covers the encounter: its own transfer handover or a shift handover listing it */
async function latestHandoverFor(hospitalId: string, encounterId: string): Promise<string | null> {
  const direct = await prisma.handover.findFirst({ where: { hospitalId, encounterId }, orderBy: { createdAt: 'desc' }, select: { id: true } });
  if (direct) return direct.id;
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM handovers
    WHERE hospital_id = ${hospitalId}::uuid AND content::text LIKE ${`%${encounterId}%`}
    ORDER BY created_at DESC LIMIT 1`;
  return rows[0]?.id ?? null;
}

/**
 * Print templates (Module 20 / T5 prints): GET /encounters/:encounterId/prints/:template
 * mar (24 h MAR), belongings, body-handover, handover (latest SBAR handover for the patient), ward-list.
 */
export async function getEncounterPrintTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = hospitalOf(req);
    const encounterId = req.params.encounterId as string;
    const template = String(req.params.template).toLowerCase().replace(/_/g, '-');

    switch (template) {
      case 'mar':
        return sendPdf(res, `mar-${encounterId}.pdf`, await reportsService.generateMarSheetPdf(hospitalId, encounterId));
      case 'belongings':
        return sendPdf(res, `belongings-${encounterId}.pdf`, await reportsService.generateBelongingsAndBodyHandoverPdf(hospitalId, encounterId, 'belongings'));
      case 'body-handover':
      case 'body':
        return sendPdf(res, `body-handover-${encounterId}.pdf`, await reportsService.generateBelongingsAndBodyHandoverPdf(hospitalId, encounterId, 'body_handover'));
      case 'handover': {
        const handoverId = await latestHandoverFor(hospitalId, encounterId);
        if (!handoverId) throw notFound('No handover has been recorded for this patient');
        return sendPdf(res, `handover-${handoverId}.pdf`, await reportsService.generateHandoverSummaryPdf(hospitalId, handoverId));
      }
      case 'ward-list': {
        const encounter = await prisma.encounter.findFirst({ where: { id: encounterId, hospitalId }, select: { currentBedId: true } });
        if (!encounter) throw notFound('Encounter not found');
        const { resolveBedWardId } = await import('../common/nurseAccess');
        const wardId = encounter.currentBedId ? await resolveBedWardId(hospitalId, encounter.currentBedId) : null;
        if (!wardId) throw notFound('Patient is not in a ward bed');
        return sendPdf(res, `ward-list-${wardId}.pdf`, await reportsService.generateWardCensusPdf(hospitalId, wardId));
      }
      default:
        throw notFound(`Unknown print template: ${req.params.template}. Templates: mar, belongings, body-handover, handover, ward-list`);
    }
  } catch (err) {
    next(err);
  }
}

/**
 * Reports (Module 23): GET /reports/:report?ward=&from=&to=&format=json|csv|pdf (default json)
 */
export async function getNurseReportHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = hospitalOf(req);
    const format = String(req.query.format ?? 'json').toLowerCase();
    if (!['json', 'csv', 'pdf'].includes(format)) {
      throw Object.assign(new Error('format must be json, csv or pdf'), { status: 400, code: 'VALIDATION_ERROR' });
    }
    // Legacy name for the census report
    const report = req.params.report === 'ward-census' ? 'census' : String(req.params.report);
    const result = await runNurseReport(hospitalId, report, {
      ward: (req.query.ward || req.query.wardId) as string | undefined,
      from: req.query.from as string | undefined,
      to: req.query.to as string | undefined,
    });

    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${result.report}-${result.from}-${result.to}.csv"`);
      res.status(200).send(reportToCsv(result));
      return;
    }
    if (format === 'pdf') {
      return sendPdf(res, `${result.report}-${result.from}-${result.to}.pdf`, await reportsService.renderReportPdf(hospitalId, result));
    }
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
