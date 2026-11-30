import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import PDFDocument from 'pdfkit';

/**
 * Searches approved and draft reports.
 */
export async function searchReports(
  hospitalId: string,
  filter: {
    patientId?: string;
    barcode?: string;
    orderNo?: string;
    from?: Date;
    to?: Date;
    testCode?: string;
  },
) {
  const where: any = { hospitalId };

  if (filter.patientId) where.patientId = filter.patientId;
  if (filter.from || filter.to) {
    where.createdAt = {};
    if (filter.from) where.createdAt.gte = filter.from;
    if (filter.to) where.createdAt.lte = filter.to;
  }

  if (filter.orderNo) {
    where.OR = [
      { reportNo: { contains: filter.orderNo, mode: 'insensitive' } },
      { order: { orderNo: { contains: filter.orderNo, mode: 'insensitive' } } },
    ];
  }

  if (filter.testCode) {
    where.order = { ...(where.order || {}), serviceCode: filter.testCode };
  }

  if (filter.barcode) {
    const spec = await prisma.specimen.findFirst({
      where: { hospitalId, barcode: filter.barcode },
    });
    if (spec && spec.orderIds.length > 0) {
      where.orderId = { in: spec.orderIds };
    } else {
      return [];
    }
  }

  const reports = await prisma.labReport.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, gender: true, dob: true } },
      order: { select: { id: true, orderNo: true, serviceCode: true, serviceName: true, priority: true } },
      approvedByUser: { select: { id: true, name: true, profile: true } },
    },
    take: 100,
  });

  return reports.map((r) => ({
    id: r.id,
    reportNo: r.reportNo,
    version: r.version,
    status: r.status,
    reportKind: r.reportKind,
    restricted: r.restricted,
    approvedAt: r.approvedAt,
    approvedBy: r.approvedByUser?.name ?? null,
    patient: r.patient,
    order: r.order,
    printCount: r.printCount,
  }));
}

/**
 * Retrieves report by ID along with parameter results and version history.
 */
export async function getReportDetails(hospitalId: string, reportId: string) {
  const report = await prisma.labReport.findFirst({
    where: {
      hospitalId,
      OR: [
        { id: reportId },
        { orderId: reportId },
        { reportNo: reportId },
      ],
    },
    orderBy: { version: 'desc' },
    include: {
      patient: true,
      encounter: true,
      order: true,
      approvedByUser: { select: { id: true, name: true, profile: true } },
      labResults: {
        orderBy: { id: 'asc' },
      },
    },
  });

  if (!report) {
    const error: any = new Error('Lab report not found');
    error.status = 404;
    error.code = 'REPORT_NOT_FOUND';
    throw error;
  }

  // Find linked specimen
  const specimen = await prisma.specimen.findFirst({
    where: { hospitalId, orderIds: { has: report.orderId } },
  });

  // Find version history
  const versions = await prisma.labReport.findMany({
    where: { hospitalId, reportNo: report.reportNo },
    orderBy: { version: 'desc' },
    select: {
      id: true,
      version: true,
      status: true,
      approvedAt: true,
      amendReason: true,
    },
  });

  return {
    report,
    specimen,
    versions,
  };
}

/**
 * Generates printable PDF buffer for a lab report.
 * Increments printCount and marks duplicate if printCount > 0.
 */
export async function generateReportPdf(hospitalId: string, userId: string, reportId: string): Promise<Buffer> {
  const details = await getReportDetails(hospitalId, reportId);
  const rep = details.report;

  // Increment print count
  await prisma.labReport.update({
    where: { id: rep.id },
    data: { printCount: { increment: 1 } },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.report.printed',
    module: 'lab',
    entityId: rep.id,
    newValues: { printCount: rep.printCount + 1 },
  });

  const isDuplicate = rep.printCount > 0;
  const isAmended = rep.version > 1;
  const isPreliminary = rep.status !== 'approved' && rep.status !== 'superseded';

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    // Header
    doc.fontSize(16).text('HOSPITAL LABORATORY SERVICES', { align: 'center' });
    doc.fontSize(10).text('DIAGNOSTIC PATHOLOGY REPORT (NABL ACCREDITED LAB)', { align: 'center' });
    doc.moveDown(0.5);

    if (isPreliminary) {
      doc.fillColor('#e65100').fontSize(11).text('*** PRELIMINARY REPORT - NOT FOR CLINICAL USE ***', { align: 'center' });
      doc.fillColor('black');
      doc.moveDown(0.5);
    } else if (isAmended) {
      doc.fillColor('red').fontSize(11).text(`AMENDED REPORT (VERSION ${rep.version})`, { align: 'center' });
      doc.fillColor('black');
      doc.moveDown(0.5);
    }

    if (isDuplicate) {
      doc.fillColor('gray').fontSize(10).text('[DUPLICATE COPY]', { align: 'right' });
      doc.fillColor('black');
    }

    doc.strokeColor('#cccccc').lineWidth(1).moveTo(40, doc.y).lineTo(555, doc.y).stroke();
    doc.moveDown(0.5);

    // Patient and Specimen Details Box
    const startY = doc.y;
    doc.fontSize(9);
    doc.text(`Patient: ${rep.patient.fullName}`, 40, startY);
    doc.text(`UHID: ${rep.patient.patientNo}`, 40, startY + 12);
    doc.text(`Age/Gender: ${rep.patient.gender.toUpperCase()}`, 40, startY + 24);

    doc.text(`Report No: ${rep.reportNo} (v${rep.version})`, 320, startY);
    doc.text(`Order No: ${rep.order.orderNo}`, 320, startY + 12);
    doc.text(`Collected: ${details.specimen?.collectedAt ? details.specimen.collectedAt.toLocaleString('en-IN') : 'N/A'}`, 320, startY + 24);
    doc.text(`Reported: ${rep.approvedAt ? rep.approvedAt.toLocaleString('en-IN') : 'Draft'}`, 320, startY + 36);

    doc.moveDown(3);
    doc.strokeColor('#cccccc').lineWidth(1).moveTo(40, doc.y).lineTo(555, doc.y).stroke();
    doc.moveDown(0.8);

    if (rep.reportKind === 'microbiology') {
      const details = (rep.details as any) || {};
      const stages = Array.isArray(details.stages) ? details.stages : [];
      const sensitivities = Array.isArray(details.sensitivity) ? details.sensitivity : [];

      doc.fontSize(11).font('Helvetica-Bold').text('MICROBIOLOGY CULTURE & SUSCEPTIBILITY REPORT');
      doc.moveDown(0.5);

      if (details.organism) {
        doc.fontSize(10).font('Helvetica-Bold').text(`Isolated Organism: ${details.organism}`);
        if (details.mdr) {
          doc.fillColor('red').text('*** MULTI-DRUG RESISTANT (MDR) STRAIN - BARRIER ISOLATION RECOMMENDED ***');
          doc.fillColor('black');
        }
        doc.moveDown(0.5);
      }

      if (stages.length > 0) {
        doc.fontSize(9).font('Helvetica-Bold').text('Examination Stages & Findings:');
        doc.font('Helvetica');
        for (const st of stages) {
          doc.text(`• [${st.stage.toUpperCase()}] ${st.finding} (${new Date(st.at).toLocaleDateString('en-IN')})`);
        }
        doc.moveDown(0.5);
      }

      if (sensitivities.length > 0) {
        doc.fontSize(9).font('Helvetica-Bold').text('Antibiotic Susceptibility Testing (AST):');
        doc.moveDown(0.3);
        const headerY = doc.y;
        doc.text('Antibiotic', 40, headerY);
        doc.text('Zone / MIC', 260, headerY);
        doc.text('Interpretation', 400, headerY);
        doc.font('Helvetica');
        doc.moveDown(0.4);

        for (const sens of sensitivities) {
          const y = doc.y;
          doc.text(sens.antibiotic, 40, y);
          doc.text(sens.zoneMic || '-', 260, y);
          if (sens.result === 'resistant') doc.fillColor('red').font('Helvetica-Bold');
          else if (sens.result === 'sensitive') doc.fillColor('green').font('Helvetica');
          doc.text(sens.result.toUpperCase(), 400, y);
          doc.fillColor('black').font('Helvetica');
          doc.moveDown(0.4);
        }
      }
    } else if (rep.reportKind === 'histopathology' || rep.reportKind === 'cytology') {
      const details = (rep.details as any) || {};

      doc.fontSize(11).font('Helvetica-Bold').text('HISTOPATHOLOGICAL / CYTOLOGICAL EXAMINATION');
      doc.moveDown(0.5);

      if (details.gross) {
        doc.fontSize(9).font('Helvetica-Bold').text('Gross Examination:');
        doc.font('Helvetica').text(details.gross.grossDescription || '-');
        doc.text(`Blocks Prepared: ${details.gross.numberOfBlocks || 0}`);
        doc.moveDown(0.5);
      }

      if (details.microscopy) {
        doc.fontSize(9).font('Helvetica-Bold').text('Microscopic Examination:');
        doc.font('Helvetica').text(details.microscopy);
        doc.moveDown(0.5);
      }

      if (details.diagnosis) {
        doc.fontSize(10).font('Helvetica-Bold').text('Pathological Diagnosis:');
        doc.font('Helvetica-Bold').text(details.diagnosis);
        if (details.icdO) doc.font('Helvetica').text(`ICD-O Topography/Morphology: ${details.icdO}`);
        doc.moveDown(0.5);
      }
    } else {
      // Results Table Header
      doc.fontSize(9).font('Helvetica-Bold');
      doc.text('Test / Parameter', 40, doc.y);
      doc.text('Result', 220, doc.y);
      doc.text('Flag', 300, doc.y);
      doc.text('Unit', 360, doc.y);
      doc.text('Reference Interval', 440, doc.y);
      doc.font('Helvetica');

      doc.moveDown(0.5);
      doc.strokeColor('#e0e0e0').lineWidth(0.5).moveTo(40, doc.y).lineTo(555, doc.y).stroke();
      doc.moveDown(0.5);

      // Parameter Rows
      for (const res of rep.labResults) {
        const val = res.valueNum != null ? String(res.valueNum) : (res.valueText || '-');
        const isCritical = res.isCritical;

        if (isCritical) doc.fillColor('red').font('Helvetica-Bold');
        else if (res.flag === 'low' || res.flag === 'high') doc.font('Helvetica-Bold');

        const y = doc.y;
        doc.text(res.parameterName, 40, y, { width: 170 });
        doc.text(val, 220, y);
        doc.text(res.flag ? res.flag.toUpperCase() : 'NORMAL', 300, y);
        doc.text(res.unit || '', 360, y);
        doc.text(res.rangeText || (res.rangeLow != null && res.rangeHigh != null ? `${res.rangeLow} - ${res.rangeHigh}` : '-'), 440, y);

        doc.fillColor('black').font('Helvetica');
        doc.moveDown(0.4);
      }
    }

    doc.moveDown(1);
    doc.strokeColor('#cccccc').lineWidth(1).moveTo(40, doc.y).lineTo(555, doc.y).stroke();
    doc.moveDown(0.5);

    // Interpretation / Comments
    if (rep.interpretation) {
      doc.fontSize(9).font('Helvetica-Bold').text('Pathologist Interpretation:');
      doc.font('Helvetica').text(rep.interpretation);
      doc.moveDown(0.5);
    }

    // Signatures
    doc.moveDown(2);
    const sigY = doc.y;
    doc.text('Verified by: Laboratory Technician', 40, sigY);
    doc.text(`Approved by: ${rep.approvedByUser?.name || 'Pathologist'}`, 340, sigY);
    if ((rep.approvedByUser?.profile as any)?.clinical?.registration_no) {
      doc.text(`Reg No: ${(rep.approvedByUser?.profile as any).clinical.registration_no}`, 340, sigY + 12);
    }

    // Authenticity / Verification text
    doc.moveDown(2);
    doc.strokeColor('#e0e0e0').lineWidth(0.5).moveTo(40, doc.y).lineTo(555, doc.y).stroke();
    doc.moveDown(0.5);
    doc.fontSize(7).fillColor('gray').text(
      `Electronic Report Verification: Authenticity verifiable via QR / URL portal using Report ID: ${rep.id} (Hospital ID: ${hospitalId}). End of diagnostic report.`,
      { align: 'center' },
    );

    doc.end();
  });
}

/**
 * Cumulative Historical Parameter Trend (e.g. tracking serum creatinine or Hb across visits).
 */
export async function getCumulativeParameterTrend(
  hospitalId: string,
  patientId: string,
  parameterCode: string,
) {
  const results = await prisma.labResult.findMany({
    where: {
      hospitalId,
      patientId,
      parameterCode: { equals: parameterCode, mode: 'insensitive' },
      status: { in: ['verified', 'superseded'] },
    },
    orderBy: { enteredAt: 'asc' },
    select: {
      id: true,
      valueNum: true,
      valueText: true,
      unit: true,
      flag: true,
      enteredAt: true,
      order: {
        select: {
          orderNo: true,
          serviceName: true,
        },
      },
    },
    take: 50,
  });

  return results.map((r) => ({
    id: String(r.id),
    orderNo: r.order.orderNo,
    serviceName: r.order.serviceName,
    value: r.valueNum ? Number(r.valueNum) : r.valueText,
    unit: r.unit,
    flag: r.flag,
    date: r.enteredAt,
  }));
}

/**
 * Retrieves cumulative trends for all parameters included in a report.
 */
export async function getReportCumulativeTrend(hospitalId: string, reportId: string) {
  const details = await getReportDetails(hospitalId, reportId);
  const rep = details.report;

  const parameterCodes = Array.from(new Set(rep.labResults.map((r) => r.parameterCode)));
  const trends: Record<string, any[]> = {};

  for (const code of parameterCodes) {
    trends[code] = await getCumulativeParameterTrend(hospitalId, rep.patientId, code);
  }

  return {
    reportId: rep.id,
    reportNo: rep.reportNo,
    patientId: rep.patientId,
    trends,
  };
}
