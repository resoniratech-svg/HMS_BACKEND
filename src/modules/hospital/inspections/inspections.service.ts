import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';
import { getNextSequenceNumber } from '../common/numbering';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

export async function listComplianceRecords(
  hospitalId: string,
  query: {
    type?: string;
    category?: string;
    status?: string;
    departmentId?: string;
    search?: string;
    page?: number;
    limit?: number;
  },
  branchId?: string,
) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const skip = (page - 1) * limit;

  const where: any = { hospitalId };

  if (branchId) {
    where.branchId = branchId;
  }

  if (query.type && query.type !== 'all') {
    where.recordType = query.type;
  }

  if (query.category && query.category !== 'all') {
    where.category = query.category;
  }

  if (query.status && query.status !== 'all') {
    where.status = query.status;
  }

  if (query.departmentId) {
    where.departmentId = query.departmentId;
  }

  if (query.search) {
    const s = query.search.trim();
    where.OR = [
      { title: { contains: s, mode: 'insensitive' } },
      { recordNo: { contains: s, mode: 'insensitive' } },
      { authority: { contains: s, mode: 'insensitive' } },
      { licenceNumber: { contains: s, mode: 'insensitive' } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.complianceRecord.count({ where }),
    prisma.complianceRecord.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        department: { select: { id: true, name: true, code: true } },
        branch: { select: { id: true, name: true, code: true } },
      },
    }),
  ]);

  // Fetch count of open remediation action items for each record
  const recordIds = items.map((i) => i.id);
  const openActionCounts = await prisma.task.groupBy({
    by: ['sourceId'],
    where: {
      hospitalId,
      sourceType: 'compliance_record',
      sourceId: { in: recordIds },
      status: { in: ['pending', 'in_progress'] },
    },
    _count: { id: true },
  });

  const countMap = Object.fromEntries(
    openActionCounts.map((c) => [c.sourceId, c._count.id]),
  );

  const enrichedItems = items.map((item) => ({
    ...item,
    openActionsCount: countMap[item.id] ?? 0,
  }));

  return {
    items: enrichedItems,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function createComplianceRecord(
  hospitalId: string,
  data: {
    recordType: 'inspection' | 'licence';
    category?: 'external' | 'internal';
    authority?: string;
    departmentId?: string | null;
    branchId?: string | null;
    area?: string;
    title: string;
    inspector?: Record<string, unknown>;
    eventDate?: string;
    checklistCode?: string;
    checklistAnswers?: Array<Record<string, unknown>>;
    scorePercent?: number | null;
    result?: 'passed' | 'passed_with_observations' | 'failed' | null;
    findings?: Array<Record<string, unknown>>;
    licenceNumber?: string | null;
    expiryDate?: string | null;
    nextDueDate?: string | null;
    reminderDays?: number[];
    attachments?: Array<Record<string, unknown>>;
  },
  actorId: string,
  scopedBranchId?: string,
) {
  const branchId = scopedBranchId ?? data.branchId ?? null;
  const sequenceKey = data.recordType === 'licence' ? 'licence' : 'inspection';
  const recordNo = await getNextSequenceNumber(hospitalId, sequenceKey);

  const initialStatus = data.recordType === 'licence' ? 'active' : 'open';

  const record = await prisma.complianceRecord.create({
    data: {
      hospitalId,
      branchId,
      recordType: data.recordType,
      recordNo,
      category: data.category ?? (data.recordType === 'inspection' ? 'internal' : null),
      authority: data.authority ?? null,
      departmentId: data.departmentId ?? null,
      area: data.area ?? null,
      title: data.title,
      inspector: data.inspector ? (data.inspector as object) : {},
      eventDate: data.eventDate ? new Date(data.eventDate) : new Date(),
      checklistCode: data.checklistCode ?? null,
      checklistAnswers: data.checklistAnswers ? (data.checklistAnswers as object) : [],
      scorePercent: data.scorePercent ?? null,
      result: data.result ?? null,
      findings: data.findings ? (data.findings as object) : [],
      licenceNumber: data.licenceNumber ?? null,
      expiryDate: data.expiryDate ? new Date(data.expiryDate) : null,
      nextDueDate: data.nextDueDate ? new Date(data.nextDueDate) : null,
      reminderDays: data.reminderDays ?? [30, 7, 1],
      attachments: data.attachments ? (data.attachments as object) : [],
      status: initialStatus,
      createdBy: actorId,
      updatedBy: actorId,
    },
    include: {
      department: { select: { id: true, name: true, code: true } },
      branch: { select: { id: true, name: true, code: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: `hospital.compliance.${data.recordType}.created`,
    module: 'inspections',
    entityId: record.id,
    newValues: {
      recordNo: record.recordNo,
      title: record.title,
      type: record.recordType,
    },
  });

  return record;
}

export async function getComplianceRecord(hospitalId: string, id: string) {
  const record = await prisma.complianceRecord.findFirstOrThrow({
    where: { id, hospitalId },
    include: {
      department: { select: { id: true, name: true, code: true } },
      branch: { select: { id: true, name: true, code: true } },
    },
  });

  // Fetch linked remediation action items
  const actions = await prisma.task.findMany({
    where: {
      hospitalId,
      sourceType: 'compliance_record',
      sourceId: id,
    },
    orderBy: { createdAt: 'desc' },
    include: {
      assignedUser: { select: { id: true, name: true, email: true } },
    },
  });

  return {
    ...record,
    actions,
  };
}

export async function updateComplianceRecord(
  hospitalId: string,
  id: string,
  data: Partial<{
    title: string;
    category: 'external' | 'internal';
    authority: string;
    departmentId: string | null;
    area: string;
    inspector: Record<string, unknown>;
    eventDate: string;
    checklistCode: string;
    checklistAnswers: Array<Record<string, unknown>>;
    scorePercent: number | null;
    result: 'passed' | 'passed_with_observations' | 'failed' | null;
    findings: Array<Record<string, unknown>>;
    licenceNumber: string | null;
    expiryDate: string | null;
    nextDueDate: string | null;
    reminderDays: number[];
    status: string;
  }>,
  actorId: string,
) {
  const existing = await prisma.complianceRecord.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const updated = await prisma.complianceRecord.update({
    where: { id },
    data: {
      title: data.title ?? undefined,
      category: data.category ?? undefined,
      authority: data.authority ?? undefined,
      departmentId: data.departmentId !== undefined ? data.departmentId : undefined,
      area: data.area ?? undefined,
      inspector: data.inspector ? (data.inspector as object) : undefined,
      eventDate: data.eventDate ? new Date(data.eventDate) : undefined,
      checklistCode: data.checklistCode ?? undefined,
      checklistAnswers: data.checklistAnswers ? (data.checklistAnswers as object) : undefined,
      scorePercent: data.scorePercent !== undefined ? data.scorePercent : undefined,
      result: data.result !== undefined ? data.result : undefined,
      findings: data.findings ? (data.findings as object) : undefined,
      licenceNumber: data.licenceNumber !== undefined ? data.licenceNumber : undefined,
      expiryDate: data.expiryDate ? new Date(data.expiryDate) : undefined,
      nextDueDate: data.nextDueDate ? new Date(data.nextDueDate) : undefined,
      reminderDays: data.reminderDays ?? undefined,
      status: data.status ?? undefined,
      updatedBy: actorId,
    },
    include: {
      department: { select: { id: true, name: true, code: true } },
      branch: { select: { id: true, name: true, code: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.compliance.updated',
    module: 'inspections',
    entityId: id,
    oldValues: { title: existing.title, status: existing.status },
    newValues: { title: updated.title, status: updated.status },
  });

  return updated;
}

export async function addAttachment(
  hospitalId: string,
  id: string,
  attachment: { name: string; url: string; fileType?: string; uploadedAt?: string },
  actorId: string,
) {
  const existing = await prisma.complianceRecord.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const currentAttachments = Array.isArray(existing.attachments)
    ? (existing.attachments as Array<Record<string, unknown>>)
    : [];

  const newAttachment = {
    ...attachment,
    uploadedAt: attachment.uploadedAt ?? new Date().toISOString(),
    uploadedBy: actorId,
  };

  const updatedAttachments = [...currentAttachments, newAttachment];

  const updated = await prisma.complianceRecord.update({
    where: { id },
    data: {
      attachments: updatedAttachments as any,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.compliance.attachment_added',
    module: 'inspections',
    entityId: id,
    newValues: { attachmentName: attachment.name },
  });

  return updated;
}

export async function createActionItem(
  hospitalId: string,
  id: string,
  data: {
    title: string;
    description?: string;
    assignedUserId?: string | null;
    assignedRoleCode?: string | null;
    priority?: 'low' | 'normal' | 'high' | 'urgent';
    dueAt?: string | null;
    findingIndex?: number;
  },
  actorId: string,
) {
  const record = await prisma.complianceRecord.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const taskNo = await getNextSequenceNumber(hospitalId, 'task');

  const task = await prisma.task.create({
    data: {
      hospitalId,
      branchId: record.branchId,
      taskNo,
      taskType: 'inspection_action',
      sourceType: 'compliance_record',
      sourceId: id,
      title: data.title,
      details: {
        description: data.description,
        findingIndex: data.findingIndex,
        recordNo: record.recordNo,
        inspectionTitle: record.title,
      },
      priority: data.priority ?? 'normal',
      assignedUserId: data.assignedUserId ?? null,
      assignedRoleCode: data.assignedRoleCode ?? null,
      dueAt: data.dueAt ? new Date(data.dueAt) : null,
      status: 'pending',
      createdBy: actorId,
    },
    include: {
      assignedUser: { select: { id: true, name: true, role: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.compliance.action_item_created',
    module: 'inspections',
    entityId: task.id,
    newValues: {
      taskNo: task.taskNo,
      recordNo: record.recordNo,
      title: task.title,
    },
  });

  return task;
}

export async function closeComplianceRecord(
  hospitalId: string,
  id: string,
  actorId: string,
  comment?: string,
) {
  const existing = await prisma.complianceRecord.findFirstOrThrow({
    where: { id, hospitalId },
  });

  if (existing.status === 'closed') {
    throw Object.assign(new Error('Record is already closed'), {
      status: 400,
      code: 'ALREADY_CLOSED',
    });
  }

  const updated = await prisma.complianceRecord.update({
    where: { id },
    data: {
      status: 'closed',
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.compliance.closed',
    module: 'inspections',
    entityId: id,
    oldValues: { status: existing.status },
    newValues: { status: 'closed', comment },
  });

  return updated;
}

export async function exportComplianceRecords(hospitalId: string): Promise<Buffer> {
  const records = await prisma.complianceRecord.findMany({
    where: { hospitalId },
    orderBy: { createdAt: 'desc' },
    include: {
      department: { select: { name: true } },
      branch: { select: { name: true } },
    },
  });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Compliance & Inspections');

  sheet.columns = [
    { header: 'Record No', key: 'recordNo', width: 16 },
    { header: 'Type', key: 'recordType', width: 14 },
    { header: 'Category', key: 'category', width: 14 },
    { header: 'Title', key: 'title', width: 30 },
    { header: 'Authority', key: 'authority', width: 22 },
    { header: 'Department', key: 'department', width: 20 },
    { header: 'Event Date', key: 'eventDate', width: 14 },
    { header: 'Score (%)', key: 'scorePercent', width: 12 },
    { header: 'Result', key: 'result', width: 20 },
    { header: 'Licence No', key: 'licenceNumber', width: 20 },
    { header: 'Expiry Date', key: 'expiryDate', width: 14 },
    { header: 'Status', key: 'status', width: 12 },
  ];

  for (const r of records) {
    sheet.addRow({
      recordNo: r.recordNo,
      recordType: r.recordType,
      category: r.category ?? '',
      title: r.title,
      authority: r.authority ?? '',
      department: r.department?.name ?? 'All Departments',
      eventDate: r.eventDate ? r.eventDate.toISOString().slice(0, 10) : '',
      scorePercent: r.scorePercent ? Number(r.scorePercent) : '',
      result: r.result ?? '',
      licenceNumber: r.licenceNumber ?? '',
      expiryDate: r.expiryDate ? r.expiryDate.toISOString().slice(0, 10) : '',
      status: r.status,
    });
  }

  sheet.getRow(1).font = { bold: true };
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export async function printComplianceRecord(hospitalId: string, id: string): Promise<Buffer> {
  const record = await getComplianceRecord(hospitalId, id);

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    doc.fontSize(20).text('Compliance & Inspection Report', { align: 'center' });
    doc.moveDown();
    doc.fontSize(12).text(`Record Number: ${record.recordNo}`);
    doc.text(`Title: ${record.title}`);
    doc.text(`Type: ${record.recordType.toUpperCase()} | Category: ${record.category ?? 'N/A'}`);
    doc.text(`Authority: ${record.authority ?? 'N/A'}`);
    doc.text(`Date: ${record.eventDate ? record.eventDate.toISOString().slice(0, 10) : 'N/A'}`);
    doc.text(`Department: ${record.department?.name ?? 'Entire Hospital'}`);
    doc.text(`Result: ${record.result ?? 'Pending'} | Score: ${record.scorePercent ? `${record.scorePercent}%` : 'N/A'}`);
    doc.text(`Status: ${record.status.toUpperCase()}`);

    if (record.licenceNumber) {
      doc.moveDown();
      doc.fontSize(14).text('Licence Details', { underline: true });
      doc.fontSize(12).text(`Licence Number: ${record.licenceNumber}`);
      doc.text(`Expiry Date: ${record.expiryDate ? record.expiryDate.toISOString().slice(0, 10) : 'N/A'}`);
    }

    if (Array.isArray(record.findings) && record.findings.length > 0) {
      doc.moveDown();
      doc.fontSize(14).text('Findings & Observations', { underline: true });
      record.findings.forEach((f: any, idx: number) => {
        doc.fontSize(11).text(`${idx + 1}. [${f.severity ?? 'Normal'}] ${f.finding ?? JSON.stringify(f)}`);
        if (f.recommendation) {
          doc.fontSize(10).text(`   Recommendation: ${f.recommendation}`);
        }
      });
    }

    if (record.actions && record.actions.length > 0) {
      doc.moveDown();
      doc.fontSize(14).text('Action Items (Remediation)', { underline: true });
      record.actions.forEach((a: any, idx: number) => {
        doc.fontSize(11).text(`${idx + 1}. [${a.taskNo}] ${a.title} - Status: ${a.status}`);
      });
    }

    doc.end();
  });
}
