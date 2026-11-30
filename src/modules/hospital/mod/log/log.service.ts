import PDFDocument from 'pdfkit';
import { prisma } from '../../../../db/prisma';
import { ListModLogQuery, ExportModLogQuery } from './log.schemas';

export async function listLogEntries(
  hospitalId: string,
  query: ListModLogQuery,
  branchId?: string | null,
) {
  const where: any = { hospitalId };

  if (branchId) {
    where.OR = [{ branchId }, { branchId: null }];
  }

  if (query.shiftId) {
    where.modShiftId = query.shiftId;
  }

  if (query.entryType) {
    where.entryType = query.entryType;
  }

  if (query.status && query.status !== 'all') {
    where.status = query.status;
  }

  if (query.area) {
    where.area = { contains: query.area, mode: 'insensitive' };
  }

  if (query.search) {
    where.OR = [
      { title: { contains: query.search, mode: 'insensitive' } },
      { description: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  if (query.startDate || query.endDate) {
    where.startedAt = {};
    if (query.startDate) {
      where.startedAt.gte = new Date(query.startDate);
    }
    if (query.endDate) {
      where.startedAt.lte = new Date(query.endDate);
    }
  }

  const page = query.page || 1;
  const limit = query.limit || 50;
  const skip = (page - 1) * limit;

  const [total, items] = await Promise.all([
    prisma.modLogEntry.count({ where }),
    prisma.modLogEntry.findMany({
      where,
      skip,
      take: limit,
      orderBy: { startedAt: 'desc' },
      include: {
        creator: { select: { id: true, name: true, role: true } },
        shift: { select: { id: true, shiftNo: true, shiftName: true } },
        location: { select: { id: true, name: true, code: true } },
        patient: { select: { id: true, patientNo: true, fullName: true } },
      },
    }),
  ]);

  return {
    items: items.map((i) => ({
      id: String(i.id),
      hospital_id: i.hospitalId,
      branch_id: i.branchId,
      shift_id: i.modShiftId,
      shift_no: i.shift?.shiftNo,
      shift_name: i.shift?.shiftName,
      entry_type: i.entryType,
      area: i.area,
      title: i.title,
      description: i.description,
      outcome: i.outcome,
      status: i.status,
      started_at: i.startedAt,
      ended_at: i.endedAt,
      details: i.details,
      created_by: i.creator,
      location: i.location,
      patient: i.patient,
      linked_type: i.linkedType,
      linked_id: i.linkedId,
    })),
    total,
    page,
    limit,
    total_pages: Math.ceil(total / limit) || 1,
  };
}

export async function getLogEntryById(hospitalId: string, logId: string) {
  const entry = await prisma.modLogEntry.findFirstOrThrow({
    where: { id: BigInt(logId), hospitalId },
    include: {
      creator: { select: { id: true, name: true, role: true, email: true } },
      shift: { select: { id: true, shiftNo: true, shiftName: true, startsAt: true, endsAt: true } },
      location: { select: { id: true, name: true, code: true, locationType: true } },
      patient: { select: { id: true, patientNo: true, fullName: true, gender: true } },
      encounter: { select: { id: true, encounterNo: true, encounterType: true, status: true } },
    },
  });

  return {
    id: String(entry.id),
    hospital_id: entry.hospitalId,
    branch_id: entry.branchId,
    shift: entry.shift,
    entry_type: entry.entryType,
    area: entry.area,
    title: entry.title,
    description: entry.description,
    outcome: entry.outcome,
    status: entry.status,
    started_at: entry.startedAt,
    ended_at: entry.endedAt,
    details: entry.details,
    created_by: entry.creator,
    location: entry.location,
    patient: entry.patient,
    encounter: entry.encounter,
    linked_type: entry.linkedType,
    linked_id: entry.linkedId,
    created_at: entry.createdAt,
  };
}

export async function exportLogAsCsv(hospitalId: string, query: ExportModLogQuery): Promise<string> {
  const where: any = { hospitalId };

  if (query.shiftId) {
    where.modShiftId = query.shiftId;
  }
  if (query.entryType) {
    where.entryType = query.entryType;
  }
  if (query.status && query.status !== 'all') {
    where.status = query.status;
  }
  if (query.area) {
    where.area = { contains: query.area, mode: 'insensitive' };
  }
  if (query.startDate || query.endDate) {
    where.startedAt = {};
    if (query.startDate) where.startedAt.gte = new Date(query.startDate);
    if (query.endDate) where.startedAt.lte = new Date(query.endDate);
  }

  const items = await prisma.modLogEntry.findMany({
    where,
    orderBy: { startedAt: 'asc' },
    take: 2000,
    include: {
      creator: { select: { name: true } },
      shift: { select: { shiftNo: true } },
    },
  });

  const headers = [
    'Log ID',
    'Timestamp (IST)',
    'Shift No',
    'Entry Type',
    'Status',
    'Area',
    'Title',
    'Description',
    'Outcome',
    'Officer',
  ];

  const rows = items.map((e) => {
    const escapeCsv = (str: string | null | undefined) => {
      if (!str) return '""';
      const clean = String(str).replace(/"/g, '""');
      return `"${clean}"`;
    };

    return [
      String(e.id),
      escapeCsv(e.startedAt.toISOString()),
      escapeCsv(e.shift?.shiftNo || ''),
      escapeCsv(e.entryType),
      escapeCsv(e.status),
      escapeCsv(e.area || ''),
      escapeCsv(e.title),
      escapeCsv(e.description || ''),
      escapeCsv(e.outcome || ''),
      escapeCsv(e.creator?.name || ''),
    ].join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

export async function exportLogAsPdf(hospitalId: string, query: ExportModLogQuery): Promise<Buffer> {
  const [hospital, items] = await Promise.all([
    prisma.hospital.findUnique({
      where: { id: hospitalId },
      select: { name: true, code: true },
    }),
    prisma.modLogEntry.findMany({
      where: {
        hospitalId,
        ...(query.shiftId ? { modShiftId: query.shiftId } : {}),
        ...(query.entryType ? { entryType: query.entryType } : {}),
        ...(query.status && query.status !== 'all' ? { status: query.status } : {}),
      },
      orderBy: { startedAt: 'desc' },
      take: 200,
      include: {
        creator: { select: { name: true } },
        shift: { select: { shiftNo: true } },
      },
    }),
  ]);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 30, layout: 'landscape' });
    const buffers: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);

    const margin = 30;
    const pageWidth = 782;

    // Header banner
    doc.rect(margin, 20, pageWidth, 4).fillColor('#0284C7').fill();
    doc
      .font('Helvetica-Bold')
      .fontSize(16)
      .fillColor('#0F172A')
      .text((hospital?.name || 'HOSPITAL MANAGEMENT SYSTEM').toUpperCase(), margin, 30, {
        width: pageWidth,
        align: 'center',
      });

    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor('#0369A1')
      .text('MANAGER ON DUTY (MOD) - OFFICIAL OPERATIONAL CHRONICLE & AUDIT LOG', margin, 50, {
        width: pageWidth,
        align: 'center',
      });

    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#64748B')
      .text(`Generated: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST | Records Count: ${items.length}`, margin, 65, {
        width: pageWidth,
        align: 'center',
      });

    // Table header
    const tableTop = 85;
    doc.rect(margin, tableTop, pageWidth, 20).fillColor('#F1F5F9').fill();
    doc.strokeColor('#CBD5E1').lineWidth(0.5);
    doc.rect(margin, tableTop, pageWidth, 20).stroke();

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#1E293B');
    doc.text('#', margin + 5, tableTop + 6, { width: 30 });
    doc.text('Time (IST)', margin + 40, tableTop + 6, { width: 95 });
    doc.text('Type', margin + 140, tableTop + 6, { width: 65 });
    doc.text('Status', margin + 210, tableTop + 6, { width: 45 });
    doc.text('Area', margin + 260, tableTop + 6, { width: 75 });
    doc.text('Title & Event Details', margin + 340, tableTop + 6, { width: 280 });
    doc.text('Logged By', margin + 630, tableTop + 6, { width: 90 });
    doc.text('Shift', margin + 725, tableTop + 6, { width: 50 });

    let currentY = tableTop + 20;

    for (const [idx, item] of items.entries()) {
      if (currentY > 520) {
        doc.addPage({ size: 'A4', margin: 30, layout: 'landscape' });
        currentY = 40;
      }

      const rowHeight = 22;
      const bg = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
      doc.rect(margin, currentY, pageWidth, rowHeight).fillColor(bg).fill();
      doc.strokeColor('#E2E8F0').lineWidth(0.5);
      doc.rect(margin, currentY, pageWidth, rowHeight).stroke();

      const timeStr = item.startedAt.toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      doc.font('Helvetica').fontSize(7.5).fillColor('#334155');
      doc.text(String(item.id).slice(-4), margin + 5, currentY + 6, { width: 30 });
      doc.text(timeStr, margin + 40, currentY + 6, { width: 95 });
      doc.font('Helvetica-Bold').fillColor('#0284C7').text(item.entryType, margin + 140, currentY + 6, { width: 65 });
      doc.font('Helvetica').fillColor(item.status === 'active' ? '#DC2626' : '#16A34A').text(item.status, margin + 210, currentY + 6, { width: 45 });
      doc.fillColor('#334155').text(item.area || '-', margin + 260, currentY + 6, { width: 75 });

      const truncatedTitle = item.title.length > 55 ? item.title.slice(0, 52) + '...' : item.title;
      doc.font('Helvetica-Bold').fillColor('#0F172A').text(truncatedTitle, margin + 340, currentY + 6, { width: 280 });
      doc.font('Helvetica').fillColor('#475569').text(item.creator?.name || 'MOD Officer', margin + 630, currentY + 6, { width: 90 });
      doc.text(item.shift?.shiftNo || '-', margin + 725, currentY + 6, { width: 50 });

      currentY += rowHeight;
    }

    doc.end();
  });
}
