import { Prisma } from '@prisma/client';
import ExcelJS from 'exceljs';
import { prisma } from '../../../db/prisma';

export async function getAuditLogs(
  hospitalId: string,
  query: {
    userId?: string;
    userRole?: string;
    module?: string;
    action?: string;
    fromDate?: string;
    toDate?: string;
    limit?: number;
    offset?: number;
    page?: number;
  },
) {
  const where: Prisma.AuditLogWhereInput = {
    hospitalId,
  };

  if (query.userId) where.userId = query.userId;
  if (query.userRole) where.userRole = query.userRole;
  if (query.module) where.module = query.module;
  if (query.action) where.action = { contains: query.action, mode: 'insensitive' };

  if (query.fromDate || query.toDate) {
    where.createdAt = {};
    if (query.fromDate) where.createdAt.gte = new Date(query.fromDate);
    if (query.toDate) where.createdAt.lte = new Date(query.toDate);
  }

  const limit = Number(query.limit ?? 50);
  const skip = query.page ? (Number(query.page) - 1) * limit : Number(query.offset ?? 0);

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip,
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
      },
    }),
    prisma.auditLog.count({ where }),
  ]);

  return {
    logs: logs.map((l) => ({
      ...l,
      id: String(l.id),
    })),
    total,
  };
}

export async function getAuditLog(hospitalId: string, id: string) {
  const logId = BigInt(id);
  const log = await prisma.auditLog.findFirstOrThrow({
    where: { id: logId, hospitalId },
    include: {
      user: { select: { id: true, name: true, email: true, role: true } },
    },
  });

  return {
    ...log,
    id: String(log.id),
  };
}

export async function exportAuditLogs(
  hospitalId: string,
  query: { fromDate?: string; toDate?: string; module?: string },
): Promise<Buffer> {
  const where: Prisma.AuditLogWhereInput = { hospitalId };
  if (query.module) where.module = query.module;
  if (query.fromDate || query.toDate) {
    where.createdAt = {};
    if (query.fromDate) where.createdAt.gte = new Date(query.fromDate);
    if (query.toDate) where.createdAt.lte = new Date(query.toDate);
  }

  const logs = await prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 1000,
    include: {
      user: { select: { name: true, email: true } },
    },
  });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Hospital Audit Trail');

  sheet.columns = [
    { header: 'Log ID', key: 'id', width: 12 },
    { header: 'Date & Time (UTC)', key: 'createdAt', width: 22 },
    { header: 'User', key: 'userName', width: 22 },
    { header: 'Role', key: 'userRole', width: 18 },
    { header: 'Module', key: 'module', width: 16 },
    { header: 'Action', key: 'action', width: 30 },
    { header: 'Entity ID', key: 'entityId', width: 36 },
    { header: 'IP Address', key: 'ip', width: 16 },
  ];

  logs.forEach((l) => {
    sheet.addRow({
      id: String(l.id),
      createdAt: l.createdAt.toISOString(),
      userName: l.user?.name ?? l.user?.email ?? 'System',
      userRole: l.userRole ?? 'N/A',
      module: l.module,
      action: l.action,
      entityId: l.entityId ?? '',
      ip: l.ip ?? '',
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
