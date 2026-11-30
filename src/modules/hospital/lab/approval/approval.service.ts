import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { getTestByCode, listTestMaster } from '../test-master/testMaster.service';
import { notifyResultToNurse } from '../../clinical/results-gating/resultsGating.service';
import { createEscalatingAlert } from '../../clinical/escalation/escalation.service';

/**
 * Checks if all machine results in this order have passed / accepted internal QC today.
 * Rule 12: Results from an analyser with failed / missing QC today cannot be approved without a pathologist override.
 */
export async function checkQcGate(
  hospitalId: string,
  analyserCodes: string[],
  qcOverride?: { reason: string; by: string },
): Promise<{ passed: boolean; failedAnalysers: string[] }> {
  if (qcOverride && qcOverride.reason) {
    return { passed: true, failedAnalysers: [] };
  }

  const validAnalysers = (analyserCodes || []).filter((c) => Boolean(c && typeof c === 'string' && c.trim()));
  if (validAnalysers.length === 0) {
    return { passed: true, failedAnalysers: [] };
  }

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const failedAnalysers: string[] = [];

  for (const analyser of validAnalysers) {
    // Look for a passed or accepted QC run today
    const passedQc = await prisma.qcRun.findFirst({
      where: {
        hospitalId,
        analyserCode: analyser,
        entryType: 'internal_qc',
        runAt: { gte: todayStart },
        OR: [
          { ruleResult: 'pass' },
          { acceptedBy: { not: null } },
        ],
      },
    });

    if (!passedQc) {
      failedAnalysers.push(analyser);
    }
  }

  return {
    passed: failedAnalysers.length === 0,
    failedAnalysers,
  };
}

/**
 * Lists reports / verified orders awaiting pathologist approval.
 */
export async function getApprovalQueue(hospitalId: string, section?: string) {
  const where: any = {
    hospitalId,
    orderType: 'lab',
    labStatus: { in: ['verified', 'in_process', 'entered'] },
    status: { not: 'cancelled' },
  };

  if (section) {
    const tests = await listTestMaster(hospitalId, section);
    const codes = tests.map((t: any) => t.code);
    where.serviceCode = { in: codes };
  }

  const orders = await prisma.serviceOrder.findMany({
    where,
    orderBy: [
      { priority: 'desc' },
      { createdAt: 'asc' },
    ],
    include: {
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
        },
      },
      encounter: {
        select: {
          id: true,
          encounterNo: true,
          encounterType: true,
        },
      },
      doctor: {
        select: {
          id: true,
          name: true,
        },
      },
      labResults: {
        orderBy: { enteredAt: 'desc' },
      },
    },
  });

  return orders
    .map((o) => {
      const hasCritical = o.labResults.some((r) => r.isCritical);
      const hasDelta = o.labResults.some((r) => r.deltaWarning);

      return {
        orderId: o.id,
        orderNo: o.orderNo,
        serviceCode: o.serviceCode,
        serviceName: o.serviceName,
        priority: o.priority,
        labStatus: o.labStatus,
        tatDueAt: o.tatDueAt,
        restricted: o.restricted,
        hasCritical,
        hasDelta,
        patient: o.patient,
        encounter: o.encounter,
        orderedBy: o.doctor?.name ?? null,
        resultsCount: o.labResults.length,
      };
    });
}

/**
 * Pathologist Approval Engine (PART T5):
 * 1. Checks QC Gate for machine results.
 * 2. Generates report number (if v1) or references existing.
 * 3. Creates/updates immutable lab_reports record in status 'approved'.
 * 4. Advances lab_results rows to reportId.
 * 5. Updates service_orders: labStatus = 'approved', resultStatus = 'final', resultReadyAt = now().
 * 6. Dispatches result notifications to care team & nurse (results gating).
 * 7. Raises critical value alerts if isCritical = true.
 */
export async function approveOrderReport(
  hospitalId: string,
  pathologistUserId: string,
  orderId: string,
  input?: {
    interpretation?: string;
    qcOverride?: { reason: string };
    restricted?: boolean;
  },
) {
  const order = await prisma.serviceOrder.findFirst({
    where: { id: orderId, hospitalId },
    include: { patient: true, encounter: true },
  });

  if (!order) {
    const error: any = new Error('Service order not found');
    error.status = 404;
    error.code = 'ORDER_NOT_FOUND';
    throw error;
  }

  // Fetch verified lab results
  const results = await prisma.labResult.findMany({
    where: { hospitalId, orderId, status: { in: ['verified', 'entered'] } },
  });

  if (results.length === 0) {
    const existingStagedReport = await prisma.labReport.findFirst({
      where: {
        hospitalId,
        orderId,
        reportKind: { in: ['microbiology', 'histopathology', 'cytology', 'outsourced'] },
      },
    });

    if (!existingStagedReport) {
      const error: any = new Error('No entered/verified results to approve');
      error.status = 400;
      error.code = 'NO_RESULTS_TO_APPROVE';
      throw error;
    }
  }

  // Check QC Gate
  const machineAnalysers = Array.from(
    new Set(results.filter((r) => r.analyserCode).map((r) => r.analyserCode!)),
  );

  const qcCheck = await checkQcGate(
    hospitalId,
    machineAnalysers,
    input?.qcOverride ? { reason: input.qcOverride.reason, by: pathologistUserId } : undefined,
  );

  if (!qcCheck.passed) {
    const error: any = new Error(
      `Daily QC not passed for analyser(s): ${qcCheck.failedAnalysers.join(', ')}. Pathologist override required.`,
    );
    error.status = 409;
    error.code = 'QC_NOT_PASSED';
    throw error;
  }

  const now = new Date();
  const isRestricted = input?.restricted !== undefined ? input.restricted : order.restricted;
  const hasCritical = results.some((r) => r.isCritical);

  const approvedReport = await prisma.$transaction(async (tx) => {
    // Check if there is an existing draft report (e.g. from an amendment workflow)
    const existingDraft = await tx.labReport.findFirst({
      where: { hospitalId, orderId, status: 'draft' },
      orderBy: { version: 'desc' },
    });

    let report: any;

    if (existingDraft) {
      // 1a. Approve the draft report
      report = await tx.labReport.update({
        where: { id: existingDraft.id },
        data: {
          status: 'approved',
          interpretation: input?.interpretation !== undefined ? input.interpretation : existingDraft.interpretation,
          restricted: isRestricted,
          approvedBy: pathologistUserId,
          approvedAt: now,
          released: {
            doctor_at: now.toISOString(),
            nurse_at: now.toISOString(),
            patient_at: isRestricted ? null : now.toISOString(),
          },
          qcOverride: input?.qcOverride
            ? { reason: input.qcOverride.reason, by: pathologistUserId, at: now.toISOString() }
            : (existingDraft.qcOverride as any) ?? undefined,
        },
      });

      // 1b. Mark previous report version and its results as superseded
      if (existingDraft.previousVersionId) {
        await tx.labReport.update({
          where: { id: existingDraft.previousVersionId },
          data: { status: 'superseded' },
        });

        await tx.labResult.updateMany({
          where: { hospitalId, reportId: existingDraft.previousVersionId },
          data: { status: 'superseded' },
        });
      }
    } else {
      // Check if an approved report already exists without an amendment
      const alreadyApproved = await tx.labReport.findFirst({
        where: { hospitalId, orderId, status: 'approved' },
      });

      if (alreadyApproved) {
        const error: any = new Error(
          `Order report ${alreadyApproved.reportNo} (v${alreadyApproved.version}) is already approved. To modify it, please submit an amendment.`,
        );
        error.status = 400;
        error.code = 'REPORT_ALREADY_APPROVED';
        throw error;
      }

      // 1c. Create initial approved lab_report row
      const reportNo = await getNextSequenceNumber(hospitalId, 'lab_report');
      report = await tx.labReport.create({
        data: {
          hospitalId,
          reportNo,
          orderId,
          patientId: order.patientId,
          encounterId: order.encounterId,
          version: 1,
          reportKind: 'standard',
          status: 'approved',
          interpretation: input?.interpretation ?? null,
          restricted: isRestricted,
          approvedBy: pathologistUserId,
          approvedAt: now,
          released: {
            doctor_at: now.toISOString(),
            nurse_at: now.toISOString(),
            patient_at: isRestricted ? null : now.toISOString(),
          },
          qcOverride: input?.qcOverride
            ? { reason: input.qcOverride.reason, by: pathologistUserId, at: now.toISOString() }
            : undefined,
        },
      });
    }

    // 2. Link lab_results to report and mark verified
    await tx.labResult.updateMany({
      where: { hospitalId, orderId, status: { in: ['entered', 'verified'] } },
      data: {
        reportId: report.id,
        status: 'verified',
        verifiedBy: pathologistUserId,
        verifiedAt: now,
      },
    });

    // 3. Update service_orders status
    const resultStatus = report.version > 1 ? 'amended' : 'final';
    await tx.serviceOrder.update({
      where: { id: orderId },
      data: {
        labStatus: 'approved',
        resultStatus,
        resultReadyAt: now,
        isCritical: hasCritical,
        restricted: isRestricted,
      },
    });

    return report;
  });

  // 4. Notify assigned nurse via results-gating service
  try {
    await notifyResultToNurse(hospitalId, orderId);
  } catch (err) {
    // Non-blocking notification catch
  }

  // 5. Critical Value Alert Escalation (Rule 10)
  if (hasCritical) {
    try {
      await createEscalatingAlert(hospitalId, {
        encounterId: order.encounterId,
        patientId: order.patientId,
        alertType: 'critical_lab_value',
        level: 3,
        message: `CRITICAL LAB VALUE: ${order.serviceName} (${order.orderNo}) for ${order.patient.fullName} (${order.patient.patientNo}). Read-back confirmation required.`,
        window: 'critical_lab_value',
        startRole: 'treating_doctor',
        sourceType: 'service_order',
        sourceId: order.id,
        dedupe: true,
      });
    } catch {
      // Non-blocking escalation
    }
  }

  await audit({
    userId: pathologistUserId,
    hospitalId,
    action: 'lab.report.approved',
    module: 'lab',
    entityId: approvedReport.id,
    newValues: { reportNo: approvedReport.reportNo, orderId, isCritical: hasCritical },
  });

  return approvedReport;
}

/**
 * Batch approval of normal reports.
 * Rejects any report with critical values or delta warnings from the batch.
 */
export async function batchApproveReports(
  hospitalId: string,
  pathologistUserId: string,
  orderIds: string[],
) {
  const approvedList: any[] = [];
  const skippedList: any[] = [];

  for (const orderId of orderIds) {
    const results = await prisma.labResult.findMany({
      where: { hospitalId, orderId },
    });

    // Skip if report has critical values or unacknowledged delta warnings
    const hasCritical = results.some((r) => r.isCritical);
    const hasDeltaWarning = results.some((r) => r.deltaWarning && !r.deltaComment);

    if (hasCritical || hasDeltaWarning) {
      skippedList.push({ orderId, reason: hasCritical ? 'CRITICAL_VALUE' : 'DELTA_WARNING' });
      continue;
    }

    try {
      const rep = await approveOrderReport(hospitalId, pathologistUserId, orderId);
      approvedList.push({ orderId, reportNo: rep.reportNo, success: true });
    } catch (err: any) {
      skippedList.push({ orderId, reason: err.message });
    }
  }

  return {
    approvedCount: approvedList.length,
    skippedCount: skippedList.length,
    approved: approvedList,
    skipped: skippedList,
  };
}

/**
 * Returns a report to technician with a rejection comment.
 */
export async function returnOrderToTechnician(
  hospitalId: string,
  pathologistUserId: string,
  orderId: string,
  reason: string,
) {
  const order = await prisma.serviceOrder.findFirst({
    where: { id: orderId, hospitalId },
  });

  if (!order) {
    const error: any = new Error('Service order not found');
    error.status = 404;
    error.code = 'ORDER_NOT_FOUND';
    throw error;
  }

  const updated = await prisma.serviceOrder.update({
    where: { id: orderId },
    data: {
      labStatus: 'entered', // Return to entered status for technician correction
      details: {
        ...((order.details as any) || {}),
        returnedBy: pathologistUserId,
        returnedAt: new Date().toISOString(),
        returnReason: reason,
      },
    },
  });

  await audit({
    userId: pathologistUserId,
    hospitalId,
    action: 'lab.order.returned',
    module: 'lab',
    entityId: orderId,
    newValues: { reason },
  });

  return updated;
}

/**
 * Creates an add-on / reflex test request (Rule 13).
 * Order created with addon_status = 'requested' and addon_of_order_id.
 * Doctor confirms in doctor portal before charge is posted and sample is run.
 */
export async function requestAddonTest(
  hospitalId: string,
  userId: string,
  parentOrderId: string,
  addonTestCode: string,
  reason: string,
) {
  const parentOrder = await prisma.serviceOrder.findFirst({
    where: { id: parentOrderId, hospitalId },
    include: { patient: true, encounter: true },
  });

  if (!parentOrder) {
    const error: any = new Error('Parent service order not found');
    error.status = 404;
    error.code = 'ORDER_NOT_FOUND';
    throw error;
  }

  const test = await getTestByCode(hospitalId, addonTestCode);
  const orderNo = await getNextSequenceNumber(hospitalId, 'order');

  const addonOrder = await prisma.serviceOrder.create({
    data: {
      hospitalId,
      encounterId: parentOrder.encounterId,
      patientId: parentOrder.patientId,
      orderNo,
      orderType: 'lab',
      serviceCode: test.code,
      serviceName: test.name,
      priority: parentOrder.priority,
      orderedBy: parentOrder.orderedBy,
      paymentStatus: 'unpaid',
      status: 'placed',
      labStatus: 'awaiting_payment',
      addonOfOrderId: parentOrder.id,
      addonStatus: 'requested',
      details: {
        addonReason: reason,
        requestedByUserId: userId,
        requestedAt: new Date().toISOString(),
      },
    },
  });

  // Notify ordering doctor to confirm add-on test
  if (parentOrder.orderedBy) {
    await prisma.alert.create({
      data: {
        hospitalId,
        patientId: parentOrder.patientId,
        encounterId: parentOrder.encounterId,
        alertType: 'addon_test_requested',
        level: 2,
        message: `Add-on test requested by Pathologist: ${test.name} for ${parentOrder.patient.fullName} (${parentOrder.orderNo}). Reason: ${reason}. Doctor confirmation required.`,
        sourceType: 'service_order',
        sourceId: addonOrder.id,
        toUserId: parentOrder.orderedBy,
        ackDueAt: new Date(Date.now() + 180 * 60 * 1000),
        status: 'open',
      },
    });
  }

  await audit({
    userId,
    hospitalId,
    action: 'lab.addon.requested',
    module: 'lab',
    entityId: addonOrder.id,
    newValues: { parentOrderId, addonTestCode, reason },
  });

  return addonOrder;
}

/**
 * Amends an approved report (Rule 11).
 * Creates a new report version in 'draft' status; copies previous results for modification.
 * Supersedes old report version upon approval of new version.
 */
export async function amendReport(
  hospitalId: string,
  pathologistUserId: string,
  reportId: string,
  reason: string,
) {
  const report = await prisma.labReport.findFirst({
    where: {
      hospitalId,
      status: 'approved',
      OR: [{ id: reportId }, { orderId: reportId }],
    },
    include: {
      order: true,
      labResults: true,
    },
  });

  if (!report) {
    const error: any = new Error('Approved lab report not found or already amended');
    error.status = 404;
    error.code = 'REPORT_NOT_FOUND';
    throw error;
  }

  const newVersion = report.version + 1;
  const now = new Date();

  const newReport = await prisma.$transaction(async (tx) => {
    // 1. Create new draft report version
    const draftRep = await tx.labReport.create({
      data: {
        hospitalId,
        reportNo: report.reportNo,
        orderId: report.orderId,
        patientId: report.patientId,
        encounterId: report.encounterId,
        version: newVersion,
        reportKind: report.reportKind,
        status: 'draft',
        testMasterVersion: report.testMasterVersion,
        interpretation: report.interpretation,
        details: report.details as any,
        attachments: report.attachments as any,
        restricted: report.restricted,
        previousVersionId: report.id,
        amendReason: reason,
      },
    });

    // 2. Clone results into new rows linked to new report
    for (const res of report.labResults) {
      await tx.labResult.create({
        data: {
          hospitalId,
          orderId: res.orderId,
          specimenId: res.specimenId,
          patientId: res.patientId,
          reportId: draftRep.id,
          parameterCode: res.parameterCode,
          parameterName: res.parameterName,
          valueNum: res.valueNum,
          valueText: res.valueText,
          unit: res.unit,
          rangeLow: res.rangeLow,
          rangeHigh: res.rangeHigh,
          rangeText: res.rangeText,
          flag: res.flag,
          isCritical: res.isCritical,
          method: res.method,
          analyserCode: res.analyserCode,
          source: res.source,
          comment: res.comment,
          enteredBy: pathologistUserId,
          enteredAt: now,
          status: 'entered',
        },
      });
    }

    // 3. Update order labStatus
    await tx.serviceOrder.update({
      where: { id: report.orderId },
      data: { labStatus: 'entered' },
    });

    return draftRep;
  });

  await audit({
    userId: pathologistUserId,
    hospitalId,
    action: 'lab.report.amendment_started',
    module: 'lab',
    entityId: newReport.id,
    newValues: { originalReportId: reportId, newVersion, reason },
  });

  return newReport;
}

/**
 * Releases restricted test report to patient app (Doctor action).
 */
export async function releaseRestrictedToPatient(
  hospitalId: string,
  doctorId: string,
  reportId: string,
) {
  const report = await prisma.labReport.findFirst({
    where: {
      hospitalId,
      status: 'approved',
      OR: [{ id: reportId }, { orderId: reportId }],
    },
  });

  if (!report) {
    const error: any = new Error('Approved lab report not found');
    error.status = 404;
    error.code = 'REPORT_NOT_FOUND';
    throw error;
  }

  const now = new Date();
  const released = (report.released as any) || {};
  released.patient_at = now.toISOString();
  released.patient_released_by = doctorId;

  const updated = await prisma.labReport.update({
    where: { id: report.id },
    data: { released },
  });

  await audit({
    userId: doctorId,
    hospitalId,
    action: 'lab.report.released_to_patient',
    module: 'lab',
    entityId: report.id,
    newValues: { patientReleasedAt: now },
  });

  return updated;
}
