import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';
import { getNextSequenceNumber } from '../common/numbering';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

export async function listMrdEntries(
  hospitalId: string,
  query: {
    type?: string;
    status?: string;
    restricted?: string;
    patientId?: string;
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
    where.entryType = query.type;
  }

  if (query.status && query.status !== 'all') {
    where.status = query.status;
  }

  if (query.restricted && query.restricted !== 'all') {
    where.restricted = query.restricted === 'true';
  }

  if (query.patientId) {
    where.patientId = query.patientId;
  }

  if (query.search) {
    const s = query.search.trim();
    where.OR = [
      { entryNo: { contains: s, mode: 'insensitive' } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.mrdEntry.count({ where }),
    prisma.mrdEntry.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        branch: { select: { id: true, name: true, code: true } },
      },
    }),
  ]);

  // Mask sensitive data on restricted files in listing view
  const sanitizedItems = items.map((item) => {
    if (item.restricted) {
      return {
        ...item,
        data: { _restricted: true, message: 'Restricted record. Reason required to view full data.' },
      };
    }
    return item;
  });

  return {
    items: sanitizedItems,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function createMrdEntry(
  hospitalId: string,
  data: {
    entryType: string;
    patientId?: string | null;
    admissionId?: string | null;
    restricted?: boolean;
    branchId?: string | null;
    data?: Record<string, unknown>;
    attachments?: Array<Record<string, unknown>>;
    status?: string;
    legalHold?: boolean;
  },
  actorId: string,
  scopedBranchId?: string,
) {
  const branchId = scopedBranchId ?? data.branchId ?? null;
  const entryNo = await getNextSequenceNumber(hospitalId, 'mrd');

  const entry = await prisma.mrdEntry.create({
    data: {
      hospitalId,
      branchId,
      entryType: data.entryType,
      entryNo,
      patientId: data.patientId ?? null,
      admissionId: data.admissionId ?? null,
      restricted: data.restricted ?? false,
      data: data.data ? (data.data as object) : {},
      attachments: data.attachments ? (data.attachments as object) : [],
      status: data.status ?? 'open',
      legalHold: data.legalHold ?? false,
      createdBy: actorId,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: `hospital.mrd.${entry.entryType}.created`,
    module: 'mrd',
    entityId: entry.id,
    newValues: { entryNo: entry.entryNo, entryType: entry.entryType },
  });

  return entry;
}

export async function getMrdEntry(
  hospitalId: string,
  id: string,
  unmasked: boolean = false,
) {
  const entry = await prisma.mrdEntry.findFirstOrThrow({
    where: { id, hospitalId },
    include: {
      branch: { select: { id: true, name: true, code: true } },
    },
  });

  // Fetch linked deficiency tasks
  const tasks = await prisma.task.findMany({
    where: {
      hospitalId,
      sourceType: 'mrd_entry',
      sourceId: id,
    },
    include: {
      assignedUser: { select: { id: true, name: true, role: true } },
    },
  });

  if (entry.restricted && !unmasked) {
    return {
      ...entry,
      data: { _restricted: true, message: 'Restricted record. Reason required to view full data.' },
      tasks,
    };
  }

  return {
    ...entry,
    tasks,
  };
}

export async function updateMrdEntry(
  hospitalId: string,
  id: string,
  data: Partial<{
    data: Record<string, unknown>;
    status: string;
    restricted: boolean;
    legalHold: boolean;
  }>,
  actorId: string,
) {
  const existing = await prisma.mrdEntry.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const updated = await prisma.mrdEntry.update({
    where: { id },
    data: {
      data: data.data ? (data.data as object) : undefined,
      status: data.status ?? undefined,
      restricted: data.restricted !== undefined ? data.restricted : undefined,
      legalHold: data.legalHold !== undefined ? data.legalHold : undefined,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.mrd.updated',
    module: 'mrd',
    entityId: id,
    oldValues: { status: existing.status, restricted: existing.restricted },
    newValues: { status: updated.status, restricted: updated.restricted },
  });

  return updated;
}

export async function openRestrictedMrdRecord(
  hospitalId: string,
  id: string,
  reason: string,
  actorId: string,
) {
  const entry = await prisma.mrdEntry.findFirstOrThrow({
    where: { id, hospitalId },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.mrd.restricted_open',
    module: 'mrd',
    entityId: id,
    newValues: {
      entryNo: entry.entryNo,
      reason,
      openedAt: new Date().toISOString(),
    },
  });

  return getMrdEntry(hospitalId, id, true);
}

export async function completeMrdEntry(hospitalId: string, id: string, actorId: string) {
  const existing = await prisma.mrdEntry.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const updated = await prisma.mrdEntry.update({
    where: { id },
    data: {
      status: 'complete',
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.mrd.completed',
    module: 'mrd',
    entityId: id,
    oldValues: { status: existing.status },
    newValues: { status: 'complete' },
  });

  return updated;
}

export async function createDeficiency(
  hospitalId: string,
  id: string,
  data: {
    description: string;
    assignedUserId?: string | null;
    assignedRoleCode?: string | null;
    dueAt?: string | null;
    missingItems?: string[];
  },
  actorId: string,
) {
  const entry = await prisma.mrdEntry.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const taskNo = await getNextSequenceNumber(hospitalId, 'task');

  const task = await prisma.task.create({
    data: {
      hospitalId,
      branchId: entry.branchId,
      taskNo,
      taskType: 'mrd_deficiency',
      sourceType: 'mrd_entry',
      sourceId: id,
      title: `MRD Deficiency: ${data.description}`,
      details: {
        missingItems: data.missingItems ?? [],
        entryNo: entry.entryNo,
      },
      priority: 'high',
      assignedUserId: data.assignedUserId ?? null,
      assignedRoleCode: data.assignedRoleCode ?? null,
      dueAt: data.dueAt ? new Date(data.dueAt) : null,
      status: 'pending',
      createdBy: actorId,
    },
  });

  // Mark entry status as incomplete
  const updatedEntry = await prisma.mrdEntry.update({
    where: { id },
    data: {
      status: 'incomplete',
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.mrd.deficiency_created',
    module: 'mrd',
    entityId: id,
    newValues: {
      taskNo: task.taskNo,
      entryNo: entry.entryNo,
      missingItems: data.missingItems,
    },
  });

  return { entry: updatedEntry, task };
}

export async function uploadMrdDocument(
  hospitalId: string,
  id: string,
  doc: { name: string; url: string; documentType?: string },
  actorId: string,
) {
  const existing = await prisma.mrdEntry.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const currentAttachments = Array.isArray(existing.attachments)
    ? (existing.attachments as Array<Record<string, unknown>>)
    : [];

  const newAttachment = {
    ...doc,
    uploadedAt: new Date().toISOString(),
    uploadedBy: actorId,
  };

  const updated = await prisma.mrdEntry.update({
    where: { id },
    data: {
      attachments: [...currentAttachments, newAttachment] as any,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.mrd.document_uploaded',
    module: 'mrd',
    entityId: id,
    newValues: { fileName: doc.name },
  });

  return updated;
}

export async function issueCertificate(
  hospitalId: string,
  data: {
    kind: 'medical' | 'fitness' | 'injury_mlc' | 'mccd';
    patientName: string;
    patientId?: string | null;
    issuedTo: string;
    details?: Record<string, unknown>;
  },
  actorId: string,
) {
  const entryNo = await getNextSequenceNumber(hospitalId, 'mrd');

  const entry = await prisma.mrdEntry.create({
    data: {
      hospitalId,
      entryType: 'certificate',
      entryNo,
      patientId: data.patientId ?? null,
      data: {
        kind: data.kind,
        patientName: data.patientName,
        issuedTo: data.issuedTo,
        issuedAt: new Date().toISOString(),
        ...(data.details ?? {}),
      },
      status: 'issued',
      createdBy: actorId,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.mrd.certificate_issued',
    module: 'mrd',
    entityId: entry.id,
    newValues: {
      entryNo: entry.entryNo,
      kind: data.kind,
      patientName: data.patientName,
    },
  });

  return entry;
}

export async function printCertificate(hospitalId: string, id: string): Promise<Buffer> {
  const entry = await prisma.mrdEntry.findFirstOrThrow({
    where: { id, hospitalId, entryType: 'certificate' },
  });

  const certData = (entry.data as Record<string, any>) ?? {};

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    doc.fontSize(22).text('MEDICAL CERTIFICATE', { align: 'center', underline: true });
    doc.moveDown();
    doc.fontSize(12).text(`Certificate No: ${entry.entryNo}`, { align: 'right' });
    doc.text(`Date of Issue: ${entry.createdAt.toISOString().slice(0, 10)}`, { align: 'right' });
    doc.moveDown();

    doc.fontSize(14).text(`Type: ${String(certData.kind ?? '').toUpperCase()} CERTIFICATE`);
    doc.moveDown();
    doc.fontSize(12).text(`This is to certify that: ${certData.patientName ?? 'N/A'}`);
    doc.text(`Issued To / Presented By: ${certData.issuedTo ?? 'N/A'}`);
    doc.moveDown();
    doc.text(
      `Remarks / Clinical Notes: ${certData.remarks ?? certData.diagnosis ?? 'Patient examined and certificate issued as per statutory medical records guidelines.'}`,
    );

    doc.moveDown(3);
    doc.text('Authorized Medical Officer / Hospital Superintendent', { align: 'right' });

    doc.end();
  });
}

export async function createRecordRequest(
  hospitalId: string,
  data: {
    requestedByType: 'patient' | 'insurer' | 'court' | 'police' | 'advocate';
    requesterName: string;
    patientName: string;
    patientId?: string | null;
    purpose: string;
    details?: Record<string, unknown>;
  },
  actorId: string,
) {
  const entryNo = await getNextSequenceNumber(hospitalId, 'mrd');

  const entry = await prisma.mrdEntry.create({
    data: {
      hospitalId,
      entryType: 'record_request',
      entryNo,
      patientId: data.patientId ?? null,
      data: {
        requestedByType: data.requestedByType,
        requesterName: data.requesterName,
        patientName: data.patientName,
        purpose: data.purpose,
        requestedAt: new Date().toISOString(),
        ...(data.details ?? {}),
      },
      status: 'open',
      createdBy: actorId,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.mrd.request_created',
    module: 'mrd',
    entityId: entry.id,
    newValues: {
      entryNo: entry.entryNo,
      requester: data.requesterName,
      type: data.requestedByType,
    },
  });

  return entry;
}

export async function releaseRecord(
  hospitalId: string,
  id: string,
  data: { releasedTo: string; approvalNote?: string; copiesCount?: number },
  actorId: string,
) {
  const existing = await prisma.mrdEntry.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const updatedData = {
    ...((existing.data as Record<string, unknown>) ?? {}),
    releaseInfo: {
      releasedTo: data.releasedTo,
      approvalNote: data.approvalNote ?? null,
      copiesCount: data.copiesCount ?? 1,
      releasedAt: new Date().toISOString(),
      releasedBy: actorId,
    },
  };

  const updated = await prisma.mrdEntry.update({
    where: { id },
    data: {
      status: 'released',
      data: updatedData,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.mrd.record_released',
    module: 'mrd',
    entityId: id,
    newValues: { releasedTo: data.releasedTo, copies: data.copiesCount },
  });

  return updated;
}

export async function exportRegister(hospitalId: string, kind: 'birth' | 'death' | 'mlc'): Promise<Buffer> {
  const entries = await prisma.mrdEntry.findMany({
    where: { hospitalId, entryType: kind },
    orderBy: { createdAt: 'desc' },
  });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(`${kind.toUpperCase()} Register`);

  sheet.columns = [
    { header: 'Entry No', key: 'entryNo', width: 16 },
    { header: 'Type', key: 'entryType', width: 12 },
    { header: 'Patient ID', key: 'patientId', width: 20 },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'Recorded Date', key: 'createdAt', width: 16 },
    { header: 'Legal Hold', key: 'legalHold', width: 12 },
    { header: 'Details', key: 'dataSummary', width: 40 },
  ];

  for (const e of entries) {
    sheet.addRow({
      entryNo: e.entryNo,
      entryType: e.entryType,
      patientId: e.patientId ?? 'N/A',
      status: e.status,
      createdAt: e.createdAt.toISOString().slice(0, 10),
      legalHold: e.legalHold ? 'YES' : 'NO',
      dataSummary: JSON.stringify(e.data),
    });
  }

  sheet.getRow(1).font = { bold: true };
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
