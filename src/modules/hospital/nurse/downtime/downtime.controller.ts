import fs from 'fs';
import path from 'path';
import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import * as downtimeService from './downtime.service';
import { generateWardCensusPdf, generateWardMarPdf } from '../reports/reports.service';
import { latestDowntimeSnapshot } from '../../../../jobs/hospital/nurseScheduledJobs';

function hospitalOf(req: Request): string {
  return (req.hospitalId ?? req.user?.hospitalId) as string;
}

export async function postDowntimeBatch(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = (req.hospitalUser?.sub ?? req.user?.sub) as string;
    const userRole = (req.hospitalUser?.role ?? req.user?.role ?? 'nurse') as string;
    const result = await downtimeService.recordDowntimeBatch(hospitalOf(req), userId, userRole, req.body);
    // 201 when everything was recorded, 207 when some items were rejected (see results)
    res.status(result.success ? 201 : 207).json(result);
  } catch (err) {
    next(err);
  }
}

export async function getDowntimeLog(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const encounterId = req.query.encounterId as string | undefined;
    res.status(200).json(await downtimeService.getDowntimeReconciliationLog(hospitalOf(req), encounterId));
  } catch (err) {
    next(err);
  }
}

async function wardOrThrow(hospitalId: string, wardId: unknown) {
  if (typeof wardId !== 'string' || !wardId) {
    throw Object.assign(new Error('ward is required'), { status: 400, code: 'VALIDATION_ERROR' });
  }
  const ward = await prisma.location.findFirst({ where: { id: wardId, hospitalId, locationType: 'ward' }, select: { id: true } });
  if (!ward) throw Object.assign(new Error('Ward not found'), { status: 404, code: 'NOT_FOUND' });
  return ward.id;
}

/**
 * Downtime copies: the latest hourly snapshot of the ward (written by the downtime snapshot job), or one
 * generated now when no snapshot exists yet. X-Snapshot-At tells which.
 */
async function sendSnapshot(req: Request, res: Response, kind: 'ward-list' | 'mar') {
  const hospitalId = hospitalOf(req);
  const wardId = await wardOrThrow(hospitalId, req.query.ward || req.query.wardId);
  const file = latestDowntimeSnapshot(hospitalId, wardId, kind);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="downtime-${kind}.pdf"`);
  if (file) {
    res.setHeader('X-Snapshot-At', fs.statSync(file).mtime.toISOString());
    res.setHeader('X-Snapshot-File', path.basename(file));
    res.status(200).send(fs.readFileSync(file));
    return;
  }
  const pdf = kind === 'ward-list' ? await generateWardCensusPdf(hospitalId, wardId) : await generateWardMarPdf(hospitalId, wardId);
  res.setHeader('X-Snapshot-At', 'live');
  res.status(200).send(pdf);
}

export async function getDowntimeWardList(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await sendSnapshot(req, res, 'ward-list');
  } catch (err) {
    next(err);
  }
}

export async function getDowntimeMar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await sendSnapshot(req, res, 'mar');
  } catch (err) {
    next(err);
  }
}
