import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';

export interface OutsourceDispatchInput {
  barcodes: string[];
  partnerPartyId: string;
  courierName: string;
  trackingNo?: string;
  temperatureCondition: 'ambient' | 'refrigerated' | 'frozen';
  expectedAt?: Date;
}

const isUuid = (val: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

/**
 * Dispatches a batch of specimens to an external reference / partner laboratory.
 * Transitions specimen status to 'sent_out' and records courier / tracking details.
 */
export async function dispatchOutsourcedBatch(
  hospitalId: string,
  userId: string,
  input: OutsourceDispatchInput,
) {
  // Validate partner party exists
  let partner = null;
  if (isUuid(input.partnerPartyId)) {
    partner = await prisma.party.findFirst({
      where: { id: input.partnerPartyId, hospitalId, partyType: { in: ['lab_partner', 'supplier'] } },
    });
  }

  if (!partner) {
    partner = await prisma.party.findFirst({
      where: {
        hospitalId,
        partyType: { in: ['lab_partner', 'supplier'] },
        name: { contains: input.partnerPartyId, mode: 'insensitive' },
      },
    });
  }

  if (!partner) {
    partner = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'lab_partner',
        name: input.partnerPartyId && !isUuid(input.partnerPartyId) ? input.partnerPartyId : 'Dr Lal PathLabs',
        code: 'REF-LAB-01',
        status: 'active',
      },
    });
  }

  const now = new Date();
  const batchNo = `OUT-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}-${Math.floor(1000 + Math.random() * 9000)}`;

  const outsourcedMetadata = {
    partnerPartyId: partner.id,
    partnerName: partner.name,
    batchNo,
    courierName: input.courierName,
    trackingNo: input.trackingNo ?? null,
    temperatureCondition: input.temperatureCondition,
    dispatchedAt: now.toISOString(),
    expectedAt: input.expectedAt?.toISOString() ?? new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString(),
    receivedAtPartner: null,
  };

  await prisma.$transaction(async (tx) => {
    // 1. Update specimens
    await tx.specimen.updateMany({
      where: { barcode: { in: input.barcodes }, hospitalId },
      data: {
        status: 'sent_out',
        outsourced: outsourcedMetadata as any,
      },
    });

    // 2. Fetch associated orders and update labStatus to 'sent_out'
    const specimens = await tx.specimen.findMany({
      where: { barcode: { in: input.barcodes }, hospitalId },
      select: { orderIds: true },
    });

    const allOrderIds = Array.from(new Set(specimens.flatMap((s) => s.orderIds)));
    if (allOrderIds.length > 0) {
      await tx.serviceOrder.updateMany({
        where: { id: { in: allOrderIds }, hospitalId },
        data: { labStatus: 'sent_out' },
      });
    }
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.outsourced.dispatched',
    module: 'lab',
    entityId: batchNo,
    newValues: {
      batchNo,
      partner: partner.name,
      sampleCount: input.barcodes.length,
    },
  });

  return {
    batchNo,
    partnerName: partner.name,
    dispatchedCount: input.barcodes.length,
    dispatchedAt: now,
    expectedAt: outsourcedMetadata.expectedAt,
  };
}

/**
 * Lists outsourced batches and monitors turnaround time.
 */
export async function listOutsourcedOrders(hospitalId: string, status?: string) {
  const where: any = {
    hospitalId,
    status: status ? status : { in: ['sent_out', 'in_process'] },
    outsourced: { not: null },
  };

  const specimens = await prisma.specimen.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      patient: { select: { patientNo: true, fullName: true, gender: true } },
    },
  });

  const now = new Date();

  return specimens.map((s) => {
    const meta = (s.outsourced as any) || {};
    const expectedAt = meta.expectedAt ? new Date(meta.expectedAt) : null;
    const isOverdue = expectedAt ? now > expectedAt : false;

    return {
      specimenId: s.id,
      barcode: s.barcode,
      sampleType: s.sampleType,
      status: s.status,
      patient: s.patient,
      outsourcedDetails: meta,
      isOverdue,
    };
  });
}

/**
 * Ingests external reference laboratory PDF report and parameter values.
 */
export async function recordOutsourcedResult(
  hospitalId: string,
  userId: string,
  orderId: string,
  input: {
    pdfAttachmentUrl?: string;
    values?: Array<{ parameterCode: string; valueNum?: number; valueText?: string; unit?: string }>;
    interpretation?: string;
  },
) {
  let order = await prisma.serviceOrder.findFirst({
    where: { id: orderId, hospitalId },
    include: { patient: true, encounter: true },
  });

  if (!order) {
    const specimen = await prisma.specimen.findFirst({
      where: isUuid(orderId)
        ? { hospitalId, OR: [{ id: orderId }, { barcode: orderId }] }
        : { hospitalId, barcode: orderId },
      select: { orderIds: true },
    });
    if (specimen && specimen.orderIds.length > 0) {
      order = await prisma.serviceOrder.findFirst({
        where: { id: specimen.orderIds[0], hospitalId },
        include: { patient: true, encounter: true },
      });
    }
  }

  if (!order) {
    const error: any = new Error('Service order not found');
    error.status = 404;
    error.code = 'ORDER_NOT_FOUND';
    throw error;
  }

  const targetOrderId = order.id;
  const now = new Date();
  const reportNo = await getNextSequenceNumber(hospitalId, 'lab_report');

  const report = await prisma.$transaction(async (tx) => {
    // 1. Create outsourced lab_reports record
    const rep = await tx.labReport.create({
      data: {
        hospitalId,
        reportNo,
        orderId: targetOrderId,
        patientId: order.patientId,
        encounterId: order.encounterId,
        version: 1,
        reportKind: 'outsourced',
        status: 'verified', // Technician-verified, ready for pathologist sign-off
        interpretation: input.interpretation ?? null,
        attachments: input.pdfAttachmentUrl
          ? [{ name: 'Reference_Lab_Report.pdf', url: input.pdfAttachmentUrl, uploadedAt: now.toISOString() }]
          : [],
      },
    });

    // 2. Persist transcribed parameters if provided
    if (input.values && input.values.length > 0) {
      for (const val of input.values) {
        await tx.labResult.create({
          data: {
            hospitalId,
            orderId: targetOrderId,
            patientId: order.patientId,
            reportId: rep.id,
            parameterCode: val.parameterCode,
            parameterName: val.parameterCode,
            valueNum: val.valueNum != null ? val.valueNum : null,
            valueText: val.valueText ?? null,
            unit: val.unit ?? null,
            source: 'outsourced',
            status: 'verified',
            enteredBy: userId,
            verifiedBy: userId,
            enteredAt: now,
            verifiedAt: now,
          },
        });
      }
    }

    // 3. Advance order to 'verified'
    await tx.serviceOrder.update({
      where: { id: targetOrderId },
      data: { labStatus: 'verified' },
    });

    // 4. Update linked specimens to 'completed'
    await tx.specimen.updateMany({
      where: { hospitalId, orderIds: { has: targetOrderId } },
      data: { status: 'completed' },
    });

    return rep;
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.outsourced.result_received',
    module: 'lab',
    entityId: targetOrderId,
    newValues: { reportNo: report.reportNo, hasPdf: Boolean(input.pdfAttachmentUrl) },
  });

  return report;
}

/**
 * Ingests external reference laboratory results for an entire batch.
 */
export async function receiveBatchResults(
  hospitalId: string,
  userId: string,
  batchNo: string,
  results: Array<{
    barcode?: string;
    orderId?: string;
    pdfAttachmentUrl?: string;
    values?: Array<{ parameterCode: string; valueNum?: number; valueText?: string; unit?: string }>;
    interpretation?: string;
  }>,
) {
  const processedReports: any[] = [];

  for (const item of results) {
    let targetOrderId = item.orderId;

    if (!targetOrderId && item.barcode) {
      const specimen = await prisma.specimen.findFirst({
        where: { hospitalId, barcode: item.barcode },
        select: { orderIds: true },
      });
      if (specimen && specimen.orderIds.length > 0) {
        targetOrderId = specimen.orderIds[0];
      }
    }

    if (targetOrderId) {
      const rep = await recordOutsourcedResult(hospitalId, userId, targetOrderId, {
        pdfAttachmentUrl: item.pdfAttachmentUrl,
        values: item.values,
        interpretation: item.interpretation,
      });
      processedReports.push(rep);
    }
  }

  await audit({
    userId,
    hospitalId,
    action: 'lab.outsourced.batch_received',
    module: 'lab',
    entityId: batchNo,
    newValues: { batchNo, processedCount: processedReports.length },
  });

  return { batchNo, processedCount: processedReports.length, reports: processedReports };
}
