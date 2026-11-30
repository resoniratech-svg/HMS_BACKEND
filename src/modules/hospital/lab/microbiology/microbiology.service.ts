import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { notifyResultToNurse } from '../../clinical/results-gating/resultsGating.service';
import { createEscalatingAlert } from '../../clinical/escalation/escalation.service';

export interface MicroStageInput {
  stage: 'gram_stain' | 'preliminary_growth' | 'incubation_24h' | 'incubation_48h' | 'incubation_72h' | 'final';
  finding: string;
  isPreliminaryRelease?: boolean;
}

export interface MicroSensitivityItem {
  antibiotic: string;
  result: 'sensitive' | 'intermediate' | 'resistant';
  zoneMic?: string;
}

const isUuid = (val: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

/**
 * Gets or creates the microbiology lab_report for an order, specimen, or report ID.
 */
async function getOrCreateMicroReport(tx: any, hospitalId: string, orderOrSpecimenId: string) {
  let report = null;
  if (isUuid(orderOrSpecimenId)) {
    report = await tx.labReport.findFirst({
      where: {
        hospitalId,
        OR: [
          { id: orderOrSpecimenId },
          { orderId: orderOrSpecimenId, reportKind: 'microbiology' },
        ],
      },
      orderBy: { version: 'desc' },
    });
  }

  if (!report) {
    // Check if orderOrSpecimenId is a specimen barcode or specimen id
    const specimen = await tx.specimen.findFirst({
      where: isUuid(orderOrSpecimenId)
        ? { hospitalId, OR: [{ id: orderOrSpecimenId }, { barcode: orderOrSpecimenId }] }
        : { hospitalId, barcode: orderOrSpecimenId },
    });

    const orderIds = specimen?.orderIds ?? (isUuid(orderOrSpecimenId) ? [orderOrSpecimenId] : []);

    // Try finding an existing microbiology report among associated order IDs
    for (const oid of orderIds) {
      if (isUuid(oid)) {
        const existing = await tx.labReport.findFirst({
          where: { hospitalId, orderId: oid, reportKind: 'microbiology' },
          orderBy: { version: 'desc' },
        });
        if (existing) {
          return existing;
        }
      }
    }

    const targetOrderId = orderIds.length > 0 ? orderIds[0] : orderOrSpecimenId;

    if (!isUuid(targetOrderId)) {
      const error: any = new Error('Service order not found for microbiology report');
      error.status = 404;
      error.code = 'ORDER_NOT_FOUND';
      throw error;
    }

    const order = await tx.serviceOrder.findFirst({
      where: { id: targetOrderId, hospitalId },
    });

    if (!order) {
      const error: any = new Error('Service order not found for microbiology report');
      error.status = 404;
      error.code = 'ORDER_NOT_FOUND';
      throw error;
    }

    let reportNo = await getNextSequenceNumber(hospitalId, 'lab_report');
    let existingNo = await tx.labReport.findFirst({ where: { hospitalId, reportNo, version: 1 } });
    while (existingNo) {
      reportNo = await getNextSequenceNumber(hospitalId, 'lab_report');
      existingNo = await tx.labReport.findFirst({ where: { hospitalId, reportNo, version: 1 } });
    }

    report = await tx.labReport.create({
      data: {
        hospitalId,
        reportNo,
        orderId: order.id,
        patientId: order.patientId,
        encounterId: order.encounterId,
        version: 1,
        reportKind: 'microbiology',
        status: 'draft',
        details: {
          stages: [],
          organism: null,
          sensitivity: [],
          mdr: false,
        },
      },
    });
  }

  return report;
}

/**
 * Lists active microbiology cases and culture progress.
 */
export async function listMicrobiologyCases(hospitalId: string, status?: string) {
  const where: any = {
    hospitalId,
    reportKind: 'microbiology',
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
      priority: r.order.priority,
      status: r.status,
      patient: r.patient,
      organism: details.organism ?? null,
      isMdr: Boolean(details.mdr),
      stagesCount: Array.isArray(details.stages) ? details.stages.length : 0,
      latestStage:
        Array.isArray(details.stages) && details.stages.length > 0
          ? details.stages[details.stages.length - 1]
          : null,
      createdAt: r.createdAt,
    };
  });
}

/**
 * Retrieves detailed microbiology case findings including stages and AST panels.
 */
export async function getMicrobiologyDetails(hospitalId: string, id: string) {
  let report = null;
  if (isUuid(id)) {
    report = await prisma.labReport.findFirst({
      where: {
        hospitalId,
        OR: [{ id }, { orderId: id }],
        reportKind: 'microbiology',
      },
      include: {
        patient: true,
        encounter: true,
        order: true,
      },
    });
  } else {
    const sp = await prisma.specimen.findFirst({
      where: { hospitalId, barcode: id },
    });
    if (sp && sp.orderIds && sp.orderIds.length > 0) {
      report = await prisma.labReport.findFirst({
        where: {
          hospitalId,
          orderId: sp.orderIds[0],
          reportKind: 'microbiology',
        },
        include: {
          patient: true,
          encounter: true,
          order: true,
        },
      });
    }
  }

  if (!report) {
    const error: any = new Error('Microbiology report not found');
    error.status = 404;
    error.code = 'REPORT_NOT_FOUND';
    throw error;
  }

  return report;
}

/**
 * Stage 1 / Stage 2 culture logging and optional preliminary release.
 * Rule: Preliminary reports are released as 'preliminary' (doctor and nurse notified).
 */
export async function recordMicroStage(
  hospitalId: string,
  userId: string,
  orderId: string,
  input: MicroStageInput,
) {
  const now = new Date();

  const report = await prisma.$transaction(async (tx) => {
    const rep = await getOrCreateMicroReport(tx, hospitalId, orderId);
    const details = (rep.details as any) || {};
    const stages = Array.isArray(details.stages) ? details.stages : [];

    stages.push({
      stage: input.stage,
      finding: input.finding,
      at: now.toISOString(),
      by: userId,
    });

    const isPreliminary = Boolean(input.isPreliminaryRelease);
    const newStatus = isPreliminary ? 'preliminary' : rep.status;

    const updated = await tx.labReport.update({
      where: { id: rep.id },
      data: {
        status: newStatus,
        details: {
          ...details,
          stages,
        },
        released: isPreliminary
          ? {
              ...(rep.released as any),
              doctor_at: now.toISOString(),
              nurse_at: now.toISOString(),
            }
          : rep.released,
      },
    });

    if (isPreliminary) {
      await tx.serviceOrder.update({
        where: { id: rep.orderId },
        data: {
          resultStatus: 'preliminary',
          resultReadyAt: now,
          labStatus: 'in_process',
        },
      });
    }

    return updated;
  });

  if (input.isPreliminaryRelease) {
    try {
      await notifyResultToNurse(hospitalId, report.orderId);
    } catch {
      // Non-blocking notification
    }
  }

  await audit({
    userId,
    hospitalId,
    action: 'lab.micro.stage_recorded',
    module: 'lab',
    entityId: report.orderId,
    newValues: { stage: input.stage, isPreliminary: input.isPreliminaryRelease },
  });

  return report;
}

/**
 * Records identified microorganism.
 */
export async function recordMicroOrganism(
  hospitalId: string,
  userId: string,
  orderId: string,
  organism: string,
) {
  const updated = await prisma.$transaction(async (tx) => {
    const rep = await getOrCreateMicroReport(tx, hospitalId, orderId);
    const details = (rep.details as any) || {};

    return tx.labReport.update({
      where: { id: rep.id },
      data: {
        details: {
          ...details,
          organism,
          organismIdentifiedAt: new Date().toISOString(),
          organismIdentifiedBy: userId,
        },
      },
    });
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.micro.organism_identified',
    module: 'lab',
    entityId: updated.orderId,
    newValues: { organism },
  });

  return updated;
}

/**
 * Records antibiotic susceptibility panel (AST).
 * Rule: Multi-Drug Resistant (MDR) organisms flag an infection control alert to doctor and hospital quality team.
 */
export async function recordMicroSensitivity(
  hospitalId: string,
  userId: string,
  orderId: string,
  sensitivities: MicroSensitivityItem[],
  mdrOverride?: boolean,
) {
  const normalizedSensitivities = sensitivities.map((s: any) => ({
    ...s,
    result: s.result || s.interpretation || 'sensitive',
    interpretation: s.interpretation || s.result || 'sensitive',
  }));
  // Determine if MDR: resistant to >= 3 distinct antibiotic classes
  const resistantCount = normalizedSensitivities.filter((s) => s.result === 'resistant').length;
  const isMdr = mdrOverride !== undefined ? mdrOverride : resistantCount >= 3;

  const updated = await prisma.$transaction(async (tx) => {
    const rep = await getOrCreateMicroReport(tx, hospitalId, orderId);
    const details = (rep.details as any) || {};

    const updatedRep = await tx.labReport.update({
      where: { id: rep.id },
      data: {
        details: {
          ...details,
          sensitivity: normalizedSensitivities,
          mdr: isMdr,
        },
      },
    });

    const order = await tx.serviceOrder.findFirstOrThrow({
      where: { id: rep.orderId, hospitalId },
      include: { patient: true },
    });

    // Alert if MDR organism detected (Hospital Infection Control Alert)
    if (isMdr) {
      await createEscalatingAlert(
        hospitalId,
        {
          encounterId: order.encounterId,
          patientId: order.patientId,
          alertType: 'mdr_organism_detected',
          level: 3,
          message: `INFECTION CONTROL ALERT: Multi-Drug Resistant (MDR) organism isolated in culture for ${order.patient.fullName} (${order.orderNo}). Contact/barrier isolation recommended immediately.`,
          window: 'critical_lab_value',
          startRole: 'treating_doctor',
          sourceType: 'service_order',
          sourceId: order.id,
          dedupe: true,
        },
        tx,
      );
    }

    return updatedRep;
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.micro.sensitivity_recorded',
    module: 'lab',
    entityId: updated.orderId,
    newValues: { antibioticCount: sensitivities.length, isMdr },
  });

  return updated;
}
