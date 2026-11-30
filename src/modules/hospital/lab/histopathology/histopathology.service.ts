import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';

export interface HistoGrossInput {
  grossDescription: string;
  specimenDimensions?: string;
  weightGrams?: number;
  numberOfBlocks: number;
}

export interface HistoBlockItem {
  blockNo: string;
  cassetteCode: string;
  tissueType?: string;
  status?: 'embedded' | 'sectioned' | 'stored';
}

export interface HistoSlideItem {
  slideNo: string;
  blockNo: string;
  stain: string; // e.g. 'H&E', 'PAS', 'IHC_ER', 'IHC_PR', 'IHC_HER2'
}

const isUuid = (val: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

/**
 * Gets or creates the histopathology / cytology lab_report for an order, specimen, or report ID.
 */
async function getOrCreateHistoReport(
  tx: any,
  hospitalId: string,
  orderOrReportId: string,
  kind: 'histopathology' | 'cytology' = 'histopathology',
) {
  let report = null;
  if (isUuid(orderOrReportId)) {
    report = await tx.labReport.findFirst({
      where: {
        hospitalId,
        OR: [
          { id: orderOrReportId },
          { orderId: orderOrReportId },
        ],
      },
      orderBy: { version: 'desc' },
    });
  }

  if (!report) {
    // Check if orderOrReportId is a specimen barcode or ID
    const specimen = await tx.specimen.findFirst({
      where: isUuid(orderOrReportId)
        ? { hospitalId, OR: [{ id: orderOrReportId }, { barcode: orderOrReportId }] }
        : { hospitalId, barcode: orderOrReportId },
    });

    const targetOrderId = specimen && specimen.orderIds && specimen.orderIds.length > 0 ? specimen.orderIds[0] : orderOrReportId;

    if (!isUuid(targetOrderId)) {
      const error: any = new Error('Service order not found for histopathology report');
      error.status = 404;
      error.code = 'ORDER_NOT_FOUND';
      throw error;
    }

    report = await tx.labReport.findFirst({
      where: {
        hospitalId,
        orderId: targetOrderId,
      },
      orderBy: { version: 'desc' },
    });

    if (report) {
      return report;
    }

    const order = await tx.serviceOrder.findFirst({
      where: { id: targetOrderId, hospitalId },
    });

    if (!order) {
      const error: any = new Error('Service order not found for histopathology report');
      error.status = 404;
      error.code = 'ORDER_NOT_FOUND';
      throw error;
    }

    const reportNo = await getNextSequenceNumber(hospitalId, 'lab_report');

    report = await tx.labReport.create({
      data: {
        hospitalId,
        reportNo,
        orderId: order.id,
        patientId: order.patientId,
        encounterId: order.encounterId,
        version: 1,
        reportKind: kind,
        status: 'draft',
        details: {
          gross: null,
          blocks: [],
          slides: [],
          microscopy: null,
          diagnosis: null,
          icdO: null,
        },
      },
    });
  }

  return report;
}

/**
 * Lists active histopathology and cytology cases across processing stages.
 */
export async function listHistoCases(hospitalId: string, status?: string) {
  const where: any = {
    hospitalId,
    reportKind: { in: ['histopathology', 'cytology'] },
  };

  if (status) {
    where.status = status;
  }

  const reports = await prisma.labReport.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, gender: true, dob: true } },
      order: {
        select: {
          id: true,
          orderNo: true,
          serviceCode: true,
          serviceName: true,
          priority: true,
          labStatus: true,
          createdAt: true,
        },
      },
    },
    take: 100,
  });

  return reports.map((r) => {
    const details = (r.details as any) || {};
    return {
      reportId: r.id,
      reportNo: r.reportNo,
      orderId: r.orderId,
      orderNo: r.order.orderNo,
      serviceName: r.order.serviceName,
      reportKind: r.reportKind,
      status: r.status,
      patient: r.patient,
      hasGross: Boolean(details.gross),
      blocksCount: Array.isArray(details.blocks) ? details.blocks.length : 0,
      slidesCount: Array.isArray(details.slides) ? details.slides.length : 0,
      hasMicroscopy: Boolean(details.microscopy),
      diagnosis: details.diagnosis ?? null,
      icdO: details.icdO ?? null,
      createdAt: r.createdAt,
    };
  });
}

/**
 * Retrieves full case record with blocks, slides, and macroscopic/microscopic findings.
 */
export async function getHistoCaseDetails(hospitalId: string, id: string) {
  const report = await prisma.labReport.findFirst({
    where: {
      hospitalId,
      OR: [{ id }, { orderId: id }],
      reportKind: { in: ['histopathology', 'cytology'] },
    },
    include: {
      patient: true,
      encounter: true,
      order: true,
      approvedByUser: { select: { id: true, name: true, profile: true } },
    },
  });

  if (!report) {
    const error: any = new Error('Histopathology report not found');
    error.status = 404;
    error.code = 'REPORT_NOT_FOUND';
    throw error;
  }

  return report;
}

/**
 * Records gross specimen examination.
 */
export async function recordHistoGross(
  hospitalId: string,
  userId: string,
  orderId: string,
  gross: HistoGrossInput,
) {
  const updated = await prisma.$transaction(async (tx) => {
    const rep = await getOrCreateHistoReport(tx, hospitalId, orderId);
    const details = (rep.details as any) || {};

    const updatedRep = await tx.labReport.update({
      where: { id: rep.id },
      data: {
        details: {
          ...details,
          gross: {
            ...gross,
            grossedBy: userId,
            grossedAt: new Date().toISOString(),
          },
        },
      },
    });

    await tx.serviceOrder.update({
      where: { id: rep.orderId },
      data: { labStatus: 'in_process' },
    });

    return updatedRep;
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.histo.gross_recorded',
    module: 'lab',
    entityId: updated.orderId,
    newValues: { numberOfBlocks: gross.numberOfBlocks },
  });

  return updated;
}

/**
 * Records paraffin block cassettes.
 */
export async function recordHistoBlocks(
  hospitalId: string,
  userId: string,
  orderId: string,
  blocks: HistoBlockItem[],
) {
  const updated = await prisma.$transaction(async (tx) => {
    const rep = await getOrCreateHistoReport(tx, hospitalId, orderId);
    const details = (rep.details as any) || {};

    return tx.labReport.update({
      where: { id: rep.id },
      data: {
        details: {
          ...details,
          blocks,
        },
      },
    });
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.histo.blocks_recorded',
    module: 'lab',
    entityId: updated.orderId,
    newValues: { blockCount: blocks.length },
  });

  return updated;
}

/**
 * Records microtomy glass slides and stains.
 */
export async function recordHistoSlides(
  hospitalId: string,
  userId: string,
  orderId: string,
  slides: HistoSlideItem[],
) {
  const updated = await prisma.$transaction(async (tx) => {
    const rep = await getOrCreateHistoReport(tx, hospitalId, orderId);
    const details = (rep.details as any) || {};

    return tx.labReport.update({
      where: { id: rep.id },
      data: {
        details: {
          ...details,
          slides,
        },
      },
    });
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.histo.slides_recorded',
    module: 'lab',
    entityId: updated.orderId,
    newValues: { slideCount: slides.length },
  });

  return updated;
}

/**
 * Records microscopic findings.
 */
export async function recordHistoMicroscopy(
  hospitalId: string,
  userId: string,
  orderId: string,
  microscopy: string,
) {
  const updated = await prisma.$transaction(async (tx) => {
    const rep = await getOrCreateHistoReport(tx, hospitalId, orderId);
    const details = (rep.details as any) || {};

    return tx.labReport.update({
      where: { id: rep.id },
      data: {
        details: {
          ...details,
          microscopy,
        },
      },
    });
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.histo.microscopy_recorded',
    module: 'lab',
    entityId: updated.orderId,
    newValues: { microscopyLength: microscopy.length },
  });

  return updated;
}

/**
 * Records final pathological diagnosis and ICD-O code.
 * Rule: Notifies operating surgeon even if patient has already been discharged.
 */
export async function recordHistoDiagnosis(
  hospitalId: string,
  pathologistUserId: string,
  orderId: string,
  input: { diagnosis: string; icdO?: string; synopticReport?: Record<string, any> },
) {
  const now = new Date();

  const report = await prisma.$transaction(async (tx) => {
    const rep = await getOrCreateHistoReport(tx, hospitalId, orderId);
    const details = (rep.details as any) || {};

    const updatedRep = await tx.labReport.update({
      where: { id: rep.id },
      data: {
        status: 'approved',
        approvedBy: pathologistUserId,
        approvedAt: now,
        interpretation: input.diagnosis,
        details: {
          ...details,
          diagnosis: input.diagnosis,
          icdO: input.icdO ?? null,
          synopticReport: input.synopticReport ?? null,
        },
        released: {
          doctor_at: now.toISOString(),
          nurse_at: now.toISOString(),
          patient_at: now.toISOString(),
        },
      },
    });

    // Update order status
    const order = await tx.serviceOrder.update({
      where: { id: rep.orderId },
      data: {
        labStatus: 'approved',
        resultStatus: 'final',
        resultReadyAt: now,
      },
      include: { patient: true, encounter: true },
    });

    // Alert ordering surgeon (even if patient is already discharged)
    if (order.orderedBy) {
      await tx.alert.create({
        data: {
          hospitalId,
          patientId: order.patientId,
          encounterId: order.encounterId,
          alertType: 'histopathology_report_ready',
          level: 2,
          message: `HISTOPATHOLOGY REPORT READY: ${order.serviceName} (${order.orderNo}) for ${order.patient.fullName}. Diagnosis: ${input.diagnosis.slice(0, 80)}...`,
          sourceType: 'service_order',
          sourceId: order.id,
          toUserId: order.orderedBy,
          ackDueAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
          status: 'open',
        },
      });
    }

    return updatedRep;
  });

  await audit({
    userId: pathologistUserId,
    hospitalId,
    action: 'lab.histo.diagnosis_signed',
    module: 'lab',
    entityId: report.orderId,
    newValues: { diagnosis: input.diagnosis, icdO: input.icdO },
  });

  return report;
}

/**
 * Searches block and slide archive registry.
 */
export async function searchHistoBlocks(hospitalId: string, search: string) {
  const reports = await prisma.labReport.findMany({
    where: {
      hospitalId,
      reportKind: { in: ['histopathology', 'cytology'] },
    },
    include: {
      patient: { select: { patientNo: true, fullName: true } },
      order: { select: { orderNo: true, serviceName: true } },
    },
    take: 100,
  });

  const matched: any[] = [];
  const s = search.toLowerCase();

  for (const rep of reports) {
    const details = (rep.details as any) || {};
    const blocks = Array.isArray(details.blocks) ? details.blocks : [];

    for (const b of blocks) {
      if (
        b.blockNo?.toLowerCase().includes(s) ||
        b.cassetteCode?.toLowerCase().includes(s) ||
        rep.reportNo.toLowerCase().includes(s) ||
        rep.patient.fullName.toLowerCase().includes(s)
      ) {
        matched.push({
          reportId: rep.id,
          reportNo: rep.reportNo,
          orderNo: rep.order.orderNo,
          patient: rep.patient,
          block: b,
          cabinet: b.cabinet ?? 'CAB-01',
          drawer: b.drawer ?? 'DRAWER-A',
        });
      }
    }
  }

  return matched;
}

/**
 * Records block or slide retrieval for review / second opinions.
 */
export async function recordBlockRetrieval(
  hospitalId: string,
  userId: string,
  reportId: string,
  input: { blockNo: string; requestedBy: string; reason: string; expectedReturnDate?: Date },
) {
  const report = await prisma.labReport.findFirst({
    where: {
      hospitalId,
      OR: [{ id: reportId }, { orderId: reportId }],
    },
  });

  if (!report) {
    const error: any = new Error('Lab report not found');
    error.status = 404;
    error.code = 'REPORT_NOT_FOUND';
    throw error;
  }

  const details = (report.details as any) || {};
  const retrievals = Array.isArray(details.retrievals) ? details.retrievals : [];

  retrievals.push({
    blockNo: input.blockNo,
    requestedBy: input.requestedBy,
    reason: input.reason,
    retrievedBy: userId,
    retrievedAt: new Date().toISOString(),
    expectedReturnDate: input.expectedReturnDate?.toISOString() ?? null,
    returnedAt: null,
  });

  const updated = await prisma.labReport.update({
    where: { id: report.id },
    data: {
      details: {
        ...details,
        retrievals,
      },
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.histo.block_retrieved',
    module: 'lab',
    entityId: report.id,
    newValues: { blockNo: input.blockNo, requestedBy: input.requestedBy },
  });

  return updated;
}

/**
 * Records return of an archived block/slide back to storage.
 */
export async function recordBlockReturn(
  hospitalId: string,
  userId: string,
  reportId: string,
  blockNo: string,
  notes?: string,
) {
  const report = await prisma.labReport.findFirst({
    where: {
      hospitalId,
      OR: [{ id: reportId }, { orderId: reportId }],
    },
  });

  if (!report) {
    const error: any = new Error('Lab report not found');
    error.status = 404;
    error.code = 'REPORT_NOT_FOUND';
    throw error;
  }

  const details = (report.details as any) || {};
  const retrievals = Array.isArray(details.retrievals) ? details.retrievals : [];

  const entry = retrievals.find((r: any) => r.blockNo === blockNo && !r.returnedAt);
  const nowIso = new Date().toISOString();
  if (entry) {
    entry.returnedAt = nowIso;
    entry.returnedBy = userId;
    if (notes) entry.returnNotes = notes;
  } else {
    retrievals.push({
      blockNo,
      returnedAt: nowIso,
      returnedBy: userId,
      returnNotes: notes ?? 'Returned to archive',
    });
  }

  const updated = await prisma.labReport.update({
    where: { id: report.id },
    data: {
      details: {
        ...details,
        retrievals,
      },
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.histo.block_returned',
    module: 'lab',
    entityId: report.id,
    newValues: { blockNo, returnedAt: nowIso },
  });

  return updated;
}

/**
 * Updates archival storage coordinates (cabinet, drawer, rack, slot) for a block.
 */
export async function updateBlockArchivalLocation(
  hospitalId: string,
  userId: string,
  reportId: string,
  blockNo: string,
  location: { cabinet: string; drawer?: string; rack?: string; slot?: string },
) {
  const report = await prisma.labReport.findFirst({
    where: {
      hospitalId,
      OR: [{ id: reportId }, { orderId: reportId }],
    },
  });

  if (!report) {
    const error: any = new Error('Lab report not found');
    error.status = 404;
    error.code = 'REPORT_NOT_FOUND';
    throw error;
  }

  const details = (report.details as any) || {};
  const blocks = Array.isArray(details.blocks) ? details.blocks : [];

  for (const b of blocks) {
    if (b.blockNo === blockNo) {
      b.cabinet = location.cabinet;
      b.drawer = location.drawer ?? b.drawer;
      b.rack = location.rack ?? b.rack;
      b.slot = location.slot ?? b.slot;
      b.status = 'stored';
    }
  }

  const updated = await prisma.labReport.update({
    where: { id: report.id },
    data: {
      details: {
        ...details,
        blocks,
      },
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.histo.block_archived',
    module: 'lab',
    entityId: report.id,
    newValues: { blockNo, location },
  });

  return updated;
}
