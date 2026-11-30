import { Router, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { authenticate, requirePasswordChanged } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { prisma } from '../../db/prisma';
import { parsePagination, paginatedResponse } from '../../utils/pagination';

// Audit Log (spec 13) — read-only: no create, update or delete routes
const router = Router();
const guard = [authenticate, requirePasswordChanged, authorize('audit', 'read')];

const EXPORT_LIMIT = 50_000;
const userSelect = { select: { name: true, email: true, role: true } } as const;

// Filters: date range (default last 7 days), user, action, module, hospital, IP
function buildWhere(q: Record<string, string | undefined>): Prisma.AuditLogWhereInput {
  const where: Prisma.AuditLogWhereInput = {};
  if (q.userId) where.userId = q.userId;
  if (q.module) where.module = q.module;
  if (q.action) where.action = { contains: q.action };
  if (q.hospitalId) where.hospitalId = q.hospitalId;
  if (q.ip) where.ip = q.ip;

  const to = q.dateTo ? new Date(q.dateTo) : undefined;
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(q.dateTo ?? '')) to.setUTCHours(23, 59, 59, 999);
  const from = q.dateFrom ? new Date(q.dateFrom) : new Date(Date.now() - 7 * 86400000);
  where.createdAt = { gte: from, ...(to && { lte: to }) };
  return where;
}

// audit_logs.id is bigserial; JSON cannot carry BigInt
function serialise<T extends { id: bigint }>(log: T): Omit<T, 'id'> & { id: string } {
  return { ...log, id: log.id.toString() };
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  // Quote everything and neutralise spreadsheet formulas
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

const fail = (res: Response, err: unknown) => {
  const e = err as { status?: number; code?: string; message?: string };
  res.status(e.status ?? 500).json({ success: false, code: e.code ?? 'ERROR', message: e.message ?? 'Failed to fetch audit logs' });
};

// audit_logs.hospital_id has no foreign key (spec 14), so hospital names are looked up separately
async function hospitalNames(ids: Array<string | null>): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (unique.length === 0) return new Map();
  const rows = await prisma.hospital.findMany({ where: { id: { in: unique } }, select: { id: true, code: true, name: true } });
  return new Map(rows.map((h) => [h.id, `${h.code} ${h.name}`]));
}

function badDate(q: Record<string, string | undefined>): boolean {
  return [q.dateFrom, q.dateTo].some((d) => d !== undefined && Number.isNaN(Date.parse(d)));
}

router.get('/', ...guard, async (req: Request, res: Response) => {
  const q = req.query as Record<string, string | undefined>;
  if (badDate(q)) { res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Invalid date' }); return; }
  try {
    const { skip, take, page, limit } = parsePagination(q);
    const where = buildWhere(q);
    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({ where, skip, take, orderBy: { id: 'desc' }, include: { user: userSelect } }),
      prisma.auditLog.count({ where }),
    ]);
    const hospitals = await hospitalNames(logs.map((l) => l.hospitalId));
    const data = logs.map((l) => ({ ...serialise(l), hospitalName: (l.hospitalId && hospitals.get(l.hospitalId)) ?? null }));
    res.json({ success: true, data: paginatedResponse(data, total, page, limit) });
  } catch (e) { fail(res, e); }
});

router.get('/export', ...guard, async (req: Request, res: Response) => {
  const q = req.query as Record<string, string | undefined>;
  if (badDate(q)) { res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Invalid date' }); return; }
  try {
    const logs = await prisma.auditLog.findMany({
      where: buildWhere(q), orderBy: { id: 'desc' }, take: EXPORT_LIMIT,
      include: { user: userSelect },
    });
    const hospitals = await hospitalNames(logs.map((l) => l.hospitalId));
    const header = ['Date and time (UTC)', 'User', 'Email', 'Role', 'Action', 'Module', 'Hospital', 'Record', 'IP address', 'Old values', 'New values'];
    const lines = logs.map((l) => [
      l.createdAt.toISOString(), l.user?.name, l.user?.email, l.userRole, l.action, l.module,
      (l.hospitalId && hospitals.get(l.hospitalId)) ?? l.hospitalId, l.entityId, l.ip, l.oldValues, l.newValues,
    ].map(csvCell).join(','));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="audit-log-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send([header.map(csvCell).join(','), ...lines].join('\r\n'));
  } catch (e) { fail(res, e); }
});

router.get('/:id', ...guard, async (req: Request, res: Response) => {
  const raw = req.params['id'] as string;
  if (!/^\d+$/.test(raw)) { res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Log not found' }); return; }
  try {
    const log = await prisma.auditLog.findUnique({
      where: { id: BigInt(raw) },
      include: { user: userSelect },
    });
    if (!log) { res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Log not found' }); return; }
    const hospitals = await hospitalNames([log.hospitalId]);
    res.json({ success: true, data: { ...serialise(log), hospitalName: (log.hospitalId && hospitals.get(log.hospitalId)) ?? null } });
  } catch (e) { fail(res, e); }
});

export default router;
