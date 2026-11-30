import { Prisma } from '@prisma/client';
import PDFDocument from 'pdfkit';
import { prisma } from '../../../../db/prisma';
import { GetStatutoryRegisterQueryInput } from './registers.schemas';

/**
 * Retrieves Schedule H1 Register records from dispensations (PART T4 Module 9).
 */
export async function getScheduleH1Register(
  hospitalId: string,
  query: GetStatutoryRegisterQueryInput
) {
  const dateFilter: Prisma.DateTimeFilter = {};
  if (query.from) dateFilter.gte = new Date(query.from);
  if (query.to) {
    const toDate = new Date(query.to);
    toDate.setHours(23, 59, 59, 999);
    dateFilter.lte = toDate;
  }

  const dispensations = await prisma.dispensation.findMany({
    where: {
      hospitalId,
      status: 'completed',
      ...(query.from || query.to ? { createdAt: dateFilter } : {}),
    },
    include: {
      patient: true,
      encounter: {
        include: {
          doctorUser: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  const records: any[] = [];

  for (const disp of dispensations) {
    const lines = (disp.lines as any[]) || [];
    for (const line of lines) {
      if (line.schedule === 'H1') {
        const outsideDoc = (disp as any).outsidePrescriber;
        const doctorName =
          outsideDoc?.name ?? disp.encounter?.doctorUser?.name ?? 'Registered Medical Practitioner';
        const doctorRegNo =
          outsideDoc?.registrationNo ??
          ((disp.encounter?.doctorUser?.profile as any)?.clinical?.registration_no ?? 'REG-ON-FILE');
        const patientName =
          disp.patient?.fullName ?? (disp.customer as any)?.name ?? 'Walk-in Customer';
        const patientAddr =
          disp.patient?.city ??
          ((disp.patient?.address as any)?.line1 ?? 'Address recorded in patient master');

        records.push({
          date: disp.createdAt.toISOString().slice(0, 10),
          dispenseNo: disp.dispenseNo,
          prescriptionNo: disp.prescriptionNo ?? 'Direct Counter',
          patientName,
          patientAddress: patientAddr,
          doctorName,
          doctorRegNo,
          drugName: line.itemName,
          batchNo: line.batchNo,
          qty: line.qty,
          manufacturer: line.brand ?? 'Standard Pharma',
        });
      }
    }
  }

  return records;
}

/**
 * Generates statutory Schedule H1 Register PDF.
 */
export async function generateScheduleH1Pdf(
  hospitalId: string,
  query: GetStatutoryRegisterQueryInput
): Promise<Buffer> {
  const hospital = await prisma.hospital.findUniqueOrThrow({ where: { id: hospitalId } });
  const records = await getScheduleH1Register(hospitalId, query);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 30, size: 'A4', layout: 'landscape' });
    const chunks: Buffer[] = [];

    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(16).text(hospital.name, { align: 'center' });
    doc.fontSize(12).text('STATUTORY SCHEDULE H1 REGISTER', { align: 'center' });
    doc.fontSize(8).text(
      `Period: ${query.from ?? 'Beginning'} to ${query.to ?? 'Today'} | Under Rule 65 of Drugs and Cosmetics Rules, 1945`,
      { align: 'center' }
    );
    doc.moveDown(0.5);
    doc.strokeColor('#cccccc').moveTo(30, doc.y).lineTo(810, doc.y).stroke();
    doc.moveDown(0.5);

    const yTop = doc.y;
    doc.fontSize(8);
    doc.text('Date', 30, yTop);
    doc.text('Patient Name & Address', 85, yTop);
    doc.text('Prescriber & Reg No', 230, yTop);
    doc.text('Drug Name', 410, yTop);
    doc.text('Batch', 580, yTop);
    doc.text('Qty', 670, yTop);
    doc.text('Signature', 720, yTop);
    doc.moveDown(0.5);
    doc.strokeColor('#e0e0e0').moveTo(30, doc.y).lineTo(810, doc.y).stroke();
    doc.moveDown(0.3);

    for (const rec of records) {
      const lineY = doc.y;
      doc.text(rec.date, 30, lineY);
      doc.text(`${rec.patientName}\n${rec.patientAddress}`, 85, lineY, { width: 140 });
      doc.text(`${rec.doctorName}\nReg: ${rec.doctorRegNo}`, 230, lineY, { width: 170 });
      doc.text(rec.drugName, 410, lineY, { width: 160 });
      doc.text(rec.batchNo, 580, lineY);
      doc.text(String(rec.qty), 670, lineY);
      doc.text('________', 720, lineY);
      doc.moveDown(1.2);
    }

    doc.end();
  });
}

/**
 * Retrieves Schedule X Register records from dispensations (PART T4 Module 9).
 */
export async function getScheduleXRegister(
  hospitalId: string,
  query: GetStatutoryRegisterQueryInput
) {
  const dateFilter: Prisma.DateTimeFilter = {};
  if (query.from) dateFilter.gte = new Date(query.from);
  if (query.to) {
    const toDate = new Date(query.to);
    toDate.setHours(23, 59, 59, 999);
    dateFilter.lte = toDate;
  }

  const dispensations = await prisma.dispensation.findMany({
    where: {
      hospitalId,
      status: 'completed',
      ...(query.from || query.to ? { createdAt: dateFilter } : {}),
    },
    include: {
      patient: true,
      encounter: {
        include: {
          doctorUser: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  const records: any[] = [];

  for (const disp of dispensations) {
    const lines = (disp.lines as any[]) || [];
    for (const line of lines) {
      if (line.schedule === 'X') {
        const outsideDoc = (disp as any).outsidePrescriber;
        const doctorName =
          outsideDoc?.name ?? disp.encounter?.doctorUser?.name ?? 'Registered Medical Practitioner';
        const patientName =
          disp.patient?.fullName ?? (disp.customer as any)?.name ?? 'Walk-in Customer';

        records.push({
          date: disp.createdAt.toISOString().slice(0, 10),
          dispenseNo: disp.dispenseNo,
          patientName,
          doctorName,
          drugName: line.itemName,
          batchNo: line.batchNo,
          qty: line.qty,
        });
      }
    }
  }

  return records;
}

/**
 * Generates statutory Schedule X Register PDF.
 */
export async function generateScheduleXPdf(
  hospitalId: string,
  query: GetStatutoryRegisterQueryInput
): Promise<Buffer> {
  const hospital = await prisma.hospital.findUniqueOrThrow({ where: { id: hospitalId } });
  const records = await getScheduleXRegister(hospitalId, query);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 30, size: 'A4', layout: 'landscape' });
    const chunks: Buffer[] = [];

    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(16).text(hospital.name, { align: 'center' });
    doc.fontSize(12).text('STATUTORY SCHEDULE X REGISTER', { align: 'center' });
    doc.fontSize(8).text(
      `Period: ${query.from ?? 'Beginning'} to ${query.to ?? 'Today'} | Under Drugs and Cosmetics Rules, 1945`,
      { align: 'center' }
    );
    doc.moveDown(0.5);
    doc.strokeColor('#cccccc').moveTo(30, doc.y).lineTo(810, doc.y).stroke();
    doc.moveDown(0.5);

    const yTop = doc.y;
    doc.fontSize(8);
    doc.text('Date', 30, yTop);
    doc.text('Patient Name', 90, yTop);
    doc.text('Doctor Name', 250, yTop);
    doc.text('Drug Name', 410, yTop);
    doc.text('Batch', 590, yTop);
    doc.text('Qty', 680, yTop);
    doc.text('Dispenser Sign', 730, yTop);
    doc.moveDown(0.5);
    doc.strokeColor('#e0e0e0').moveTo(30, doc.y).lineTo(810, doc.y).stroke();
    doc.moveDown(0.3);

    for (const rec of records) {
      const lineY = doc.y;
      doc.text(rec.date, 30, lineY);
      doc.text(rec.patientName, 90, lineY, { width: 150 });
      doc.text(rec.doctorName, 250, lineY, { width: 150 });
      doc.text(rec.drugName, 410, lineY, { width: 170 });
      doc.text(rec.batchNo, 590, lineY);
      doc.text(String(rec.qty), 680, lineY);
      doc.text('________', 730, lineY);
      doc.moveDown();
    }

    doc.end();
  });
}
