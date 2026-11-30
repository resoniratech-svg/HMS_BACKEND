// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import PDFDocument from 'pdfkit';
import { prisma } from '../../../../db/prisma';

const IST = 'Asia/Kolkata';

function istTime(d: Date | string): string {
  return new Date(d).toLocaleTimeString('en-IN', { timeZone: IST, hour: '2-digit', minute: '2-digit' });
}

function istDateTime(d: Date | string): string {
  return new Date(d).toLocaleString('en-IN', { timeZone: IST, dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * Generates Ward Census PDF Report
 * Summarizes occupancy, admitted patients, assigned beds, primary diagnoses, and treating doctors.
 */
export async function generateWardCensusPdf(hospitalId: string, wardId?: string): Promise<Buffer> {
  const hospital = await prisma.hospital.findUnique({
    where: { id: hospitalId },
  });

  const bedWhere: any = {
    hospitalId,
    locationType: 'bed',
    status: 'active',
  };

  let wardName = 'All Inpatient Wards';
  if (wardId) {
    const ward = await prisma.location.findFirst({
      where: { id: wardId, hospitalId },
    });
    if (ward) wardName = ward.name;

    const roomsInWard = await prisma.location.findMany({
      where: { hospitalId, parentId: wardId, locationType: 'room' },
      select: { id: true },
    });
    bedWhere.parentId = { in: [wardId, ...roomsInWard.map((r) => r.id)] };
  }

  const beds = await prisma.location.findMany({
    where: bedWhere,
    orderBy: { code: 'asc' },
  });

  const bedIds = beds.map((b) => b.id);
  const activeEncounters = await prisma.encounter.findMany({
    where: {
      hospitalId,
      status: { in: ['admitted', 'open'] },
      currentBedId: { in: bedIds },
    },
    include: {
      patient: true,
      diagnoses: { where: { status: 'active', isPrimary: true } },
    },
  });

  const encounterByBedId = new Map(activeEncounters.map((e) => [e.currentBedId, e]));

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 32 });
    const buffers: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);

    const pageMargin = 32;

    // 1. Hospital Header Bar
    doc.rect(pageMargin, 26, 530, 3).fillColor('#0284C7').fill();

    doc.font('Helvetica-Bold').fontSize(14).fillColor('#0F172A').text(
      (hospital?.name || 'HOSPITAL MANAGEMENT SYSTEM').toUpperCase(),
      pageMargin,
      36,
      { width: 530, align: 'center', lineBreak: false }
    );
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0369A1').text(
      'INPATIENT WARD CENSUS & OCCUPANCY REPORT',
      pageMargin,
      54,
      { width: 530, align: 'center', lineBreak: false }
    );

    const nowFormatted = new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    doc.font('Helvetica').fontSize(8).fillColor('#64748B').text(
      `Ward: ${wardName}   •   Generated: ${nowFormatted}   •   Confidential Clinical Record`,
      pageMargin,
      70,
      { width: 530, align: 'center', lineBreak: false }
    );

    // Divider Line
    doc.moveTo(pageMargin, 84).lineTo(pageMargin + 530, 84).strokeColor('#E2E8F0').lineWidth(0.75).stroke();

    // 2. Executive KPI Summary Cards
    const totalBeds = beds.length;
    const occupiedBeds = beds.filter((b) => b.bedStatus === 'occupied').length;
    const availableBeds = beds.filter((b) => b.bedStatus === 'available').length;
    const occupancyRate = totalBeds > 0 ? ((occupiedBeds / totalBeds) * 100).toFixed(1) : '0';

    const cardWidth = 125;
    const cardGap = 10;
    const cardTop = 92;
    const cardHeight = 36;

    const cards = [
      { label: 'TOTAL BEDS', value: String(totalBeds), color: '#0F172A', bg: '#F8FAFC' },
      { label: 'OCCUPIED', value: String(occupiedBeds), color: '#DC2626', bg: '#FEF2F2' },
      { label: 'AVAILABLE', value: String(availableBeds), color: '#16A34A', bg: '#F0FDF4' },
      { label: 'OCCUPANCY RATE', value: `${occupancyRate}%`, color: '#0284C7', bg: '#F0F9FF' },
    ];

    cards.forEach((card, i) => {
      const cx = pageMargin + i * (cardWidth + cardGap);
      doc.roundedRect(cx, cardTop, cardWidth, cardHeight, 4).fillColor(card.bg).fill();
      doc.roundedRect(cx, cardTop, cardWidth, cardHeight, 4).strokeColor('#E2E8F0').lineWidth(0.75).stroke();

      doc.font('Helvetica-Bold').fontSize(7).fillColor('#64748B').text(card.label, cx + 10, cardTop + 6, { width: cardWidth - 20, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(13).fillColor(card.color).text(card.value, cx + 10, cardTop + 17, { width: cardWidth - 20, lineBreak: false });
    });

    // 3. Table Header
    const tableTop = 138;
    const headerHeight = 22;
    doc.roundedRect(pageMargin, tableTop, 530, headerHeight, 3).fillColor('#1E293B').fill();

    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#F8FAFC');
    doc.text('BED / ROOM', pageMargin + 8, tableTop + 7, { width: 85, lineBreak: false });
    doc.text('STATUS', pageMargin + 98, tableTop + 7, { width: 65, align: 'center', lineBreak: false });
    doc.text('PATIENT / UHID', pageMargin + 172, tableTop + 7, { width: 145, lineBreak: false });
    doc.text('GENDER / AGE', pageMargin + 322, tableTop + 7, { width: 60, lineBreak: false });
    doc.text('PRIMARY DIAGNOSIS', pageMargin + 386, tableTop + 7, { width: 136, lineBreak: false });

    let currentY = tableTop + headerHeight + 2;

    beds.forEach((bed, index) => {
      const enc = encounterByBedId.get(bed.id);
      const rowHeight = 28;

      if (currentY + rowHeight > 780) {
        doc.addPage();
        currentY = 40;
        doc.roundedRect(pageMargin, currentY, 530, headerHeight, 3).fillColor('#1E293B').fill();
        doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#F8FAFC');
        doc.text('BED / ROOM', pageMargin + 8, currentY + 7, { width: 85, lineBreak: false });
        doc.text('STATUS', pageMargin + 98, currentY + 7, { width: 65, align: 'center', lineBreak: false });
        doc.text('PATIENT / UHID', pageMargin + 172, currentY + 7, { width: 145, lineBreak: false });
        doc.text('GENDER / AGE', pageMargin + 322, currentY + 7, { width: 60, lineBreak: false });
        doc.text('PRIMARY DIAGNOSIS', pageMargin + 386, currentY + 7, { width: 136, lineBreak: false });
        currentY += headerHeight + 2;
      }

      // Alternating row background
      if (index % 2 === 0) {
        doc.rect(pageMargin, currentY - 1, 530, rowHeight).fillColor('#F8FAFC').fill();
      }
      doc.moveTo(pageMargin, currentY + rowHeight - 1).lineTo(pageMargin + 530, currentY + rowHeight - 1).strokeColor('#F1F5F9').lineWidth(0.5).stroke();

      // Column 1: Bed Name & Code
      const bedDisplayName = bed.name || bed.code;
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#1E293B').text(bedDisplayName, pageMargin + 8, currentY + 5, { width: 85, height: 9, ellipsis: true, lineBreak: false });
      if (bed.code && bed.code !== bedDisplayName) {
        doc.font('Helvetica').fontSize(6.5).fillColor('#94A3B8').text(bed.code, pageMargin + 8, currentY + 16, { width: 85, height: 8, ellipsis: true, lineBreak: false });
      }

      // Column 2: Status Pill Badge
      const status = (bed.bedStatus || 'unknown').toLowerCase();
      let badgeBg = '#F1F5F9';
      let badgeText = '#475569';
      const badgeLabel = status.toUpperCase();

      if (status === 'occupied') {
        badgeBg = '#FEE2E2';
        badgeText = '#991B1B';
      } else if (status === 'available') {
        badgeBg = '#DCFCE7';
        badgeText = '#166534';
      } else if (status === 'reserved') {
        badgeBg = '#FEF3C7';
        badgeText = '#92400E';
      }

      const badgeX = pageMargin + 101;
      const badgeY = currentY + 6;
      doc.roundedRect(badgeX, badgeY, 58, 15, 3).fillColor(badgeBg).fill();
      doc.font('Helvetica-Bold').fontSize(6.5).fillColor(badgeText).text(badgeLabel, badgeX, badgeY + 4, { width: 58, align: 'center', lineBreak: false });

      // Column 3, 4, 5: Patient details
      if (enc && enc.patient) {
        doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0F172A').text(enc.patient.fullName, pageMargin + 172, currentY + 5, { width: 145, height: 9, ellipsis: true, lineBreak: false });
        doc.font('Helvetica').fontSize(6.5).fillColor('#64748B').text(enc.patient.patientNo || 'UHID Pending', pageMargin + 172, currentY + 16, { width: 145, height: 8, lineBreak: false });

        const gender = enc.patient.gender ? enc.patient.gender.charAt(0).toUpperCase() + enc.patient.gender.slice(1) : '-';
        const age = enc.patient.dob ? `${Math.floor((Date.now() - new Date(enc.patient.dob).getTime()) / 31557600000)}y` : '-';
        doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text(`${gender} / ${age}`, pageMargin + 322, currentY + 9, { width: 60, lineBreak: false });

        const diag = enc.diagnoses[0]?.text || 'Under Evaluation';
        doc.font('Helvetica').fontSize(7.5).fillColor('#334155').text(diag, pageMargin + 386, currentY + 9, { width: 136, height: 10, ellipsis: true, lineBreak: false });
      } else {
        doc.font('Helvetica-Oblique').fontSize(7.5).fillColor('#94A3B8').text('— Vacant Bed —', pageMargin + 172, currentY + 9, { width: 145, lineBreak: false });
        doc.font('Helvetica').fontSize(7.5).fillColor('#CBD5E1').text('—', pageMargin + 322, currentY + 9, { width: 60, lineBreak: false });
        doc.font('Helvetica').fontSize(7.5).fillColor('#CBD5E1').text('—', pageMargin + 386, currentY + 9, { width: 136, lineBreak: false });
      }

      currentY += rowHeight;
    });

    // Footer
    doc.moveTo(pageMargin, 792).lineTo(pageMargin + 530, 792).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
    doc.font('Helvetica').fontSize(7).fillColor('#94A3B8');
    doc.text('Hospital Management System • Inpatient Nursing Census', pageMargin, 798, { lineBreak: false });
    doc.text('Page 1 of 1 • Confidential', pageMargin, 798, { width: 530, align: 'right', lineBreak: false });

    doc.end();
  });
}

/**
 * Generates 24-Hour MAR Sheet PDF for Inpatient
 */
export async function generateMarSheetPdf(hospitalId: string, encounterId: string): Promise<Buffer> {
  const hospital = await prisma.hospital.findUnique({ where: { id: hospitalId } });
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: {
      patient: true,
      currentBed: true,
    },
  });

  const allergies = await prisma.allergy.findMany({
    where: { patientId: encounter.patientId, status: 'active' },
  });

  const administrations = await prisma.medicationAdministration.findMany({
    where: { hospitalId, encounterId },
    include: {
      medicationOrder: true,
    },
    orderBy: { dueAt: 'asc' },
  });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 32 });
    const buffers: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);

    const pageMargin = 32;

    // 1. Hospital Header Bar
    doc.rect(pageMargin, 26, 530, 3).fillColor('#0284C7').fill();

    doc.font('Helvetica-Bold').fontSize(14).fillColor('#0F172A').text(
      (hospital?.name || 'HOSPITAL MANAGEMENT SYSTEM').toUpperCase(),
      pageMargin,
      36,
      { width: 530, align: 'center', lineBreak: false }
    );
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0369A1').text(
      'MEDICATION ADMINISTRATION RECORD (MAR) — 24-HOUR FLOW SHEET',
      pageMargin,
      54,
      { width: 530, align: 'center', lineBreak: false }
    );

    const nowFormatted = new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    });

    // Divider Line
    doc.moveTo(pageMargin, 74).lineTo(pageMargin + 530, 74).strokeColor('#E2E8F0').lineWidth(0.75).stroke();

    // 2. Patient Demographics & Allergy Banner Box
    const boxY = 82;
    const boxH = 46;
    doc.roundedRect(pageMargin, boxY, 530, boxH, 4).fillColor('#F8FAFC').fill();
    doc.roundedRect(pageMargin, boxY, 530, boxH, 4).strokeColor('#E2E8F0').lineWidth(0.75).stroke();

    // Left info: Patient & UHID
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A').text(
      `Patient: ${encounter.patient.fullName}`,
      pageMargin + 10,
      boxY + 8,
      { width: 220, ellipsis: true, lineBreak: false }
    );
    doc.font('Helvetica').fontSize(7.5).fillColor('#64748B').text(
      `UHID: ${encounter.patient.patientNo || 'UHID Pending'}   •   Gender/Age: ${encounter.patient.gender || '-'} / ${encounter.patient.dob ? Math.floor((Date.now() - new Date(encounter.patient.dob).getTime()) / 31557600000) + 'y' : '-'}`,
      pageMargin + 10,
      boxY + 24,
      { width: 220, lineBreak: false }
    );

    // Center info: Bed & Location
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#1E293B').text(
      `Bed: ${encounter.currentBed?.name || encounter.currentBed?.code || 'Not Assigned'}`,
      pageMargin + 240,
      boxY + 8,
      { width: 140, lineBreak: false }
    );
    doc.font('Helvetica').fontSize(7.5).fillColor('#64748B').text(
      `Encounter: ${encounter.encounterNo}`,
      pageMargin + 240,
      boxY + 24,
      { width: 140, lineBreak: false }
    );

    // Right info: Allergies Badge
    const hasAllergies = allergies.length > 0;
    const allergyBg = hasAllergies ? '#FEF2F2' : '#F0FDF4';
    const allergyBorder = hasAllergies ? '#FCA5A5' : '#86EFAC';
    const allergyColor = hasAllergies ? '#991B1B' : '#166534';
    const allergyLabel = hasAllergies ? `ALLERGIES: ${allergies.map((a) => a.substance).join(', ')}` : 'NKDA (No Known Allergies)';

    doc.roundedRect(pageMargin + 385, boxY + 7, 135, 30, 3).fillColor(allergyBg).fill();
    doc.roundedRect(pageMargin + 385, boxY + 7, 135, 30, 3).strokeColor(allergyBorder).lineWidth(0.5).stroke();
    doc.font('Helvetica-Bold').fontSize(7).fillColor(allergyColor).text(
      allergyLabel,
      pageMargin + 390,
      boxY + 13,
      { width: 125, align: 'center', ellipsis: true }
    );

    // 3. Table Header
    const tableTop = 138;
    const headerHeight = 22;

    function renderTableHeader(y: number) {
      doc.roundedRect(pageMargin, y, 530, headerHeight, 3).fillColor('#1E293B').fill();
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#F8FAFC');
      doc.text('MEDICATION & DOSE', pageMargin + 8, y + 7, { width: 150, lineBreak: false });
      doc.text('ROUTE', pageMargin + 162, y + 7, { width: 45, lineBreak: false });
      doc.text('TYPE', pageMargin + 210, y + 7, { width: 45, lineBreak: false });
      doc.text('DUE AT', pageMargin + 258, y + 7, { width: 55, lineBreak: false });
      doc.text('STATUS', pageMargin + 318, y + 7, { width: 60, align: 'center', lineBreak: false });
      doc.text('GIVEN AT', pageMargin + 385, y + 7, { width: 55, lineBreak: false });
      doc.text('ADMINISTERED BY / NOTES', pageMargin + 445, y + 7, { width: 80, lineBreak: false });
    }

    renderTableHeader(tableTop);

    let currentY = tableTop + headerHeight + 2;

    function renderFooter(page: number) {
      doc.moveTo(pageMargin, 792).lineTo(pageMargin + 530, 792).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
      doc.font('Helvetica').fontSize(7).fillColor('#94A3B8');
      doc.text('Hospital Management System • 24-Hour MAR Administration Sheet', pageMargin, 798, { lineBreak: false });
      doc.text(`Generated: ${nowFormatted}   •   Page ${page}`, pageMargin, 798, { width: 530, align: 'right', lineBreak: false });
    }

    let pageNum = 1;
    renderFooter(pageNum);

    if (administrations.length === 0) {
      doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#94A3B8').text(
        '— No active medication administrations recorded for this encounter —',
        pageMargin,
        currentY + 20,
        { width: 530, align: 'center', lineBreak: false }
      );
    } else {
      administrations.forEach((adm, idx) => {
        const rowHeight = 24;

        if (currentY + rowHeight > 780) {
          doc.addPage();
          pageNum++;
          renderFooter(pageNum);

          currentY = 40;
          renderTableHeader(currentY);
          currentY += headerHeight + 2;
        }

        // Alternating row background
        if (idx % 2 === 0) {
          doc.rect(pageMargin, currentY - 1, 530, rowHeight).fillColor('#F8FAFC').fill();
        }
        doc.moveTo(pageMargin, currentY + rowHeight - 1).lineTo(pageMargin + 530, currentY + rowHeight - 1).strokeColor('#F1F5F9').lineWidth(0.5).stroke();

        // Medication Name & Dose
        const medName = adm.medicationOrder
          ? `${adm.medicationOrder.name} ${adm.doseGiven || adm.medicationOrder.dose}`
          : (adm.doseGiven || 'Medication');
        doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0F172A').text(
          medName,
          pageMargin + 8,
          currentY + 7,
          { width: 150, height: 10, ellipsis: true, lineBreak: false }
        );

        // Route & Kind
        const routeText = (adm.route || adm.medicationOrder?.route || '-').toUpperCase();
        doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text(
          routeText,
          pageMargin + 162,
          currentY + 7,
          { width: 45, lineBreak: false }
        );
        doc.font('Helvetica').fontSize(7).fillColor('#64748B').text(
          adm.kind.toUpperCase(),
          pageMargin + 210,
          currentY + 7,
          { width: 45, lineBreak: false }
        );

        // Due At
        doc.font('Helvetica').fontSize(7.5).fillColor('#334155').text(
          adm.dueAt ? istTime(adm.dueAt) : '-',
          pageMargin + 258,
          currentY + 7,
          { width: 55, lineBreak: false }
        );

        // Status Pill Badge
        const status = (adm.status || 'due').toLowerCase();
        let badgeBg = '#F1F5F9';
        let badgeText = '#475569';
        if (status === 'given') {
          badgeBg = '#DCFCE7';
          badgeText = '#166534';
        } else if (status === 'due') {
          badgeBg = '#E0F2FE';
          badgeText = '#0369A1';
        } else if (status === 'held' || status === 'delayed') {
          badgeBg = '#FEF3C7';
          badgeText = '#92400E';
        } else if (status === 'omitted' || status === 'refused' || status === 'missed') {
          badgeBg = '#FEE2E2';
          badgeText = '#991B1B';
        }

        const badgeX = pageMargin + 319;
        const badgeY = currentY + 4.5;
        doc.roundedRect(badgeX, badgeY, 55, 14, 3).fillColor(badgeBg).fill();
        doc.font('Helvetica-Bold').fontSize(6.5).fillColor(badgeText).text(
          adm.status.toUpperCase(),
          badgeX,
          badgeY + 3.5,
          { width: 55, align: 'center', lineBreak: false }
        );

        // Given At
        doc.font('Helvetica').fontSize(7.5).fillColor('#1E293B').text(
          adm.givenAt ? istTime(adm.givenAt) : '—',
          pageMargin + 385,
          currentY + 7,
          { width: 55, lineBreak: false }
        );

        // Administered By / Batch / Reason
        const noteText = adm.batchNo || adm.reason || '—';
        doc.font('Helvetica').fontSize(7).fillColor('#64748B').text(
          noteText,
          pageMargin + 445,
          currentY + 7,
          { width: 80, height: 10, ellipsis: true, lineBreak: false }
        );

        currentY += rowHeight;
      });
    }

    doc.end();
  });
}

/**
 * Generates Shift Handover Summary (SBAR) PDF
 */
export async function generateHandoverSummaryPdf(hospitalId: string, handoverId: string): Promise<Buffer> {
  const hospital = await prisma.hospital.findUnique({ where: { id: hospitalId } });
  const handover = await prisma.handover.findFirstOrThrow({
    where: { id: handoverId, hospitalId },
    include: {
      fromUser: true,
      toUser: true,
      acknowledgedUser: true,
    },
  });

  const content = (handover.content as any) || {};
  const patientsList: any[] = content.patients || [];

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 30 });
    const buffers: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);

    // Header
    doc.font('Helvetica-Bold').fontSize(16).fillColor('#1E293B').text((hospital?.name || 'HOSPITAL').toUpperCase(), { align: 'center' });
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#0284C7').text('NURSE SHIFT HANDOVER REPORT (SBAR)', { align: 'center' });
    doc.moveDown(0.5);

    // Metadata Card
    const boxY = doc.y;
    doc.rect(30, boxY, 535, 45).fillColor('#F8FAFC').strokeColor('#CBD5E1').lineWidth(0.5).fillAndStroke();
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A');
    doc.text(`Shift Date: ${handover.shiftDate ? new Date(handover.shiftDate).toISOString().slice(0, 10) : 'Today'}   |   Shift: ${handover.shiftName || 'Standard'}   |   Scope: ${handover.scope.toUpperCase()}`, 40, boxY + 6);
    doc.font('Helvetica').fontSize(8).fillColor('#334155');
    doc.text(`Outgoing Nurse: ${handover.fromUser.name} (${(handover.fromUser as any).email || ''})`, 40, boxY + 22);
    doc.text(`Incoming Nurse: ${handover.toUser?.name || 'Pending Acceptance'}`, 300, boxY + 22);
    doc.text(`Status: ${handover.status.toUpperCase()}   |   Created: ${new Date(handover.createdAt).toLocaleTimeString('en-IN')}`, 40, boxY + 33);
    doc.moveDown(2);

    let currentY = boxY + 55;

    // Per-patient SBAR
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F172A').text('PATIENT SBAR HANDOVER SUMMARIES', 30, currentY);
    currentY += 18;

    if (patientsList.length === 0) {
      doc.font('Helvetica').fontSize(8.5).fillColor('#64748B').text('No patient-specific SBAR notes included in this handover.', 30, currentY);
    } else {
      patientsList.forEach((pat, i) => {
        if (currentY > 700) {
          doc.addPage();
          currentY = 40;
        }

        doc.rect(30, currentY, 535, 80).fillColor('#F1F5F9').fill();
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#0369A1');
        doc.text(`Patient ${i + 1}: ${pat.patientName || 'Patient'} (UHID: ${pat.patientNo || '-'}, Bed: ${pat.bedName || '-'})`, 35, currentY + 6);

        doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0F172A');
        doc.text('S (Situation):', 35, currentY + 20);
        doc.font('Helvetica').text(pat.situation || 'Stable in bed.', 105, currentY + 20, { width: 440 });

        doc.font('Helvetica-Bold').text('B (Background):', 35, currentY + 32);
        doc.font('Helvetica').text(pat.background || 'Admitted with medical condition.', 105, currentY + 32, { width: 440 });

        doc.font('Helvetica-Bold').text('A (Assessment):', 35, currentY + 44);
        doc.font('Helvetica').text(pat.assessment || 'Vitals stable, pain managed.', 105, currentY + 44, { width: 440 });

        doc.font('Helvetica-Bold').text('R (Recommendation):', 35, currentY + 56);
        doc.font('Helvetica').text(pat.recommendation || 'Continue current treatment and monitoring.', 105, currentY + 56, { width: 440 });

        currentY += 88;
      });
    }

    doc.end();
  });
}

/**
 * Generates the personal belongings receipt or the body handover pass from the recorded note.
 * Prints only what was recorded; without a note there is nothing to print (404).
 */
export async function generateBelongingsAndBodyHandoverPdf(
  hospitalId: string,
  encounterId: string,
  type: 'belongings' | 'body_handover' = 'belongings',
): Promise<Buffer> {
  const hospital = await prisma.hospital.findUnique({ where: { id: hospitalId } });
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    include: { patient: true, currentBed: true },
  });
  if (!encounter) throw Object.assign(new Error('Encounter not found'), { status: 404, code: 'NOT_FOUND' });

  const note = await prisma.clinicalNote.findFirst({
    where: { hospitalId, encounterId, noteType: type, status: { not: 'corrected' } },
    orderBy: { writtenAt: 'desc' },
    include: { author: { select: { name: true } } },
  });
  if (!note) {
    throw Object.assign(new Error(type === 'belongings' ? 'No belongings have been recorded for this encounter' : 'No body handover has been recorded for this encounter'), {
      status: 404,
      code: 'NOT_RECORDED',
    });
  }
  const c = (note.content as any) || {};
  const witness = c.witnessNurseId
    ? await prisma.user.findFirst({ where: { id: c.witnessNurseId, hospitalId }, select: { name: true } })
    : null;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 30 });
    const buffers: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);

    doc.font('Helvetica-Bold').fontSize(16).fillColor('#1E293B').text((hospital?.name || 'HOSPITAL').toUpperCase(), { align: 'center' });
    const title = type === 'belongings' ? 'PERSONAL BELONGINGS HANDOVER RECEIPT' : 'DECEASED BODY HANDOVER';
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#0284C7').text(title, { align: 'center' });
    doc.moveDown(0.5);

    const cardY = doc.y;
    doc.rect(30, cardY, 535, 45).fillColor('#F8FAFC').strokeColor('#CBD5E1').lineWidth(0.5).fillAndStroke();
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A');
    doc.text(`Patient Name: ${encounter.patient.fullName}`, 40, cardY + 6);
    doc.text(`UHID: ${encounter.patient.patientNo}`, 220, cardY + 6);
    doc.text(`Gender: ${encounter.patient.gender || '-'}`, 380, cardY + 6);
    doc.font('Helvetica').fontSize(8).fillColor('#475569');
    doc.text(`Encounter: ${encounter.encounterNo}   |   Bed: ${encounter.currentBed?.name || encounter.currentBed?.code || '-'}`, 40, cardY + 24);
    doc.text(`Recorded: ${istDateTime(note.writtenAt)}`, 380, cardY + 24);

    let currY = cardY + 58;
    const line = (label: string, value: unknown, x: number, y: number) => {
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#0F172A').text(`${label}: `, x, y, { continued: true });
      doc.font('Helvetica').fillColor('#1E293B').text(value === undefined || value === null || value === '' ? '-' : String(value));
    };

    if (type === 'belongings') {
      line('Handed to', c.recipientName, 40, currY);
      line('Relationship', c.relationship, 300, currY);
      currY += 14;
      line('ID proof', [c.idProofType, c.idProofNumber].filter(Boolean).join(' '), 40, currY);
      currY += 22;

      doc.rect(30, currY, 535, 18).fillColor('#0F172A').fill();
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#FFFFFF');
      doc.text('CATEGORY', 35, currY + 5, { width: 120 });
      doc.text('DESCRIPTION', 160, currY + 5, { width: 320 });
      doc.text('COUNT', 490, currY + 5, { width: 60 });
      currY += 20;
      const items: any[] = Array.isArray(c.items) ? c.items : [];
      if (!items.length) {
        doc.font('Helvetica').fontSize(8).fillColor('#64748B').text('No items listed.', 35, currY);
        currY += 16;
      }
      items.forEach((it, idx) => {
        if (idx % 2 === 0) doc.rect(30, currY - 2, 535, 16).fillColor('#F8FAFC').fill();
        doc.font('Helvetica').fontSize(7.5).fillColor('#1E293B');
        doc.text(String(it.category ?? '-'), 35, currY, { width: 120 });
        doc.text(String(it.description ?? '-'), 160, currY, { width: 320 });
        doc.text(String(it.count ?? '-'), 490, currY, { width: 60 });
        currY += 16;
      });
    } else {
      const destination: Record<string, string> = {
        mortuary: 'Mortuary',
        released_to_family: 'Released to family',
        police_investigation: 'Police / medico-legal',
      };
      line('Time of death', encounter.expiredAt ? istDateTime(encounter.expiredAt) : null, 40, currY);
      line('Destination', destination[c.destination] ?? c.destination, 300, currY);
      currY += 14;
      line('Released to', c.releasedTo, 40, currY);
      line('Relationship / role', c.relationshipOrRole, 300, currY);
      currY += 14;
      line('Vehicle no', c.vehicleNo, 40, currY);
      line('Cold room slot', c.mortuaryColdRoomSlot, 300, currY);
      currY += 14;
      line('Death certificate handed', c.deathCertificateHanded === undefined ? null : c.deathCertificateHanded ? 'Yes' : 'No', 40, currY);
      currY += 14;
    }
    if (c.notes) {
      currY += 6;
      line('Notes', c.notes, 40, currY);
      currY += 14;
    }

    currY += 30;
    doc.rect(30, currY, 240, 40).strokeColor('#94A3B8').lineWidth(0.5).stroke();
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#334155').text('NURSE', 35, currY + 4);
    doc.font('Helvetica').fontSize(7).text(`${note.author?.name ?? '-'}${witness ? `\nWitness: ${witness.name}` : ''}`, 35, currY + 16);
    doc.rect(325, currY, 240, 40).strokeColor('#94A3B8').lineWidth(0.5).stroke();
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#334155').text('RECEIVER SIGNATURE / THUMB IMPRESSION', 330, currY + 4);

    doc.end();
  });
}

const OPEN_ENCOUNTER_STATUSES = ['admitted', 'open', 'discharge_advised'];

/**
 * Ward 24 h medication chart for downtime: every admitted patient of the ward with allergies, active orders and
 * the doses due from 12 hours before to 24 hours after `at`.
 */
export async function generateWardMarPdf(hospitalId: string, wardId: string, at: Date = new Date()): Promise<Buffer> {
  const hospital = await prisma.hospital.findUnique({ where: { id: hospitalId } });
  const ward = await prisma.location.findFirst({ where: { id: wardId, hospitalId } });
  const rooms = await prisma.location.findMany({ where: { hospitalId, parentId: wardId, locationType: 'room' }, select: { id: true } });
  const beds = await prisma.location.findMany({
    where: { hospitalId, locationType: 'bed', parentId: { in: [wardId, ...rooms.map((r) => r.id)] } },
    select: { id: true },
  });
  const encounters = await prisma.encounter.findMany({
    where: { hospitalId, status: { in: OPEN_ENCOUNTER_STATUSES }, currentBedId: { in: beds.map((b) => b.id) } },
    include: { patient: true, currentBed: true },
    orderBy: { currentBedId: 'asc' },
  });
  const from = new Date(at.getTime() - 12 * 3600000);
  const to = new Date(at.getTime() + 24 * 3600000);

  const sections = await Promise.all(
    encounters.map(async (e) => {
      const [allergies, orders, doses] = await Promise.all([
        prisma.allergy.findMany({ where: { patientId: e.patientId, status: 'active' }, select: { substance: true } }),
        prisma.medicationOrder.findMany({
          where: { hospitalId, encounterId: e.id, status: { in: ['signed', 'verified', 'active', 'held'] } },
          orderBy: { createdAt: 'asc' },
        }),
        prisma.medicationAdministration.findMany({
          where: { hospitalId, encounterId: e.id, dueAt: { gte: from, lte: to }, status: { not: 'cancelled' } },
          include: { medicationOrder: { select: { name: true } } },
          orderBy: { dueAt: 'asc' },
        }),
      ]);
      return { e, allergies, orders, doses };
    }),
  );

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 30 });
    const buffers: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);

    doc.font('Helvetica-Bold').fontSize(14).fillColor('#1E293B').text((hospital?.name || 'HOSPITAL').toUpperCase(), { align: 'center' });
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#0284C7').text('WARD MEDICATION CHART (DOWNTIME COPY)', { align: 'center' });
    doc.font('Helvetica').fontSize(8).fillColor('#64748B').text(
      `Ward: ${ward?.name ?? '-'} | Doses ${istDateTime(from)} to ${istDateTime(to)} | Printed ${istDateTime(at)}`,
      { align: 'center' },
    );
    doc.moveDown(0.8);

    if (!sections.length) {
      doc.font('Helvetica').fontSize(9).fillColor('#64748B').text('No admitted patients in this ward.');
    }
    for (const { e, allergies, orders, doses } of sections) {
      if (doc.y > 700) doc.addPage();
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#0F172A').text(
        `${e.currentBed?.code ?? '-'}  ${e.patient.fullName}  (UHID ${e.patient.patientNo})`,
      );
      doc.font('Helvetica').fontSize(8).fillColor(allergies.length ? '#DC2626' : '#15803D').text(
        `Allergies: ${allergies.length ? allergies.map((a) => a.substance).join(', ') : 'None recorded'}`,
      );
      doc.fillColor('#1E293B');
      for (const o of orders) {
        doc.text(`• ${o.name} ${o.dose ?? ''}${o.doseUnit ? ` ${o.doseUnit}` : ''} ${o.route} ${o.frequencyCode}${o.orderKind !== 'scheduled' ? ` [${o.orderKind.toUpperCase()}]` : ''}${o.status === 'held' ? ' [HELD]' : ''}`);
      }
      if (doses.length) {
        doc.font('Helvetica').fontSize(7.5).fillColor('#334155').text(
          doses.map((d) => `${istTime(d.dueAt!)} ${d.medicationOrder?.name ?? ''} — ${d.status}`).join('   |   '),
        );
      }
      doc.moveDown(0.6);
    }
    doc.end();
  });
}

/** Generic report PDF: title, scope line, totals and a table of the report's columns */
export async function renderReportPdf(
  hospitalId: string,
  result: { title: string; ward: { name: string } | null; from: string; to: string; columns: { key: string; label: string }[]; rows: Record<string, unknown>[]; totals: Record<string, unknown> },
): Promise<Buffer> {
  const hospital = await prisma.hospital.findUnique({ where: { id: hospitalId } });
  const fmt = (v: unknown) => {
    if (v === null || v === undefined) return '-';
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return istDateTime(v);
    if (typeof v === 'boolean') return v ? 'Yes' : 'No';
    return String(v);
  };
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30 });
    const buffers: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);

    doc.font('Helvetica-Bold').fontSize(14).fillColor('#1E293B').text((hospital?.name || 'HOSPITAL').toUpperCase(), { align: 'center' });
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#0284C7').text(result.title.toUpperCase(), { align: 'center' });
    doc.font('Helvetica').fontSize(8).fillColor('#64748B').text(
      `Ward: ${result.ward?.name ?? 'All wards'} | ${result.from} to ${result.to} | Printed ${istDateTime(new Date())}`,
      { align: 'center' },
    );
    doc.moveDown(0.6);
    doc.font('Helvetica').fontSize(8).fillColor('#334155').text(
      Object.entries(result.totals).map(([k, v]) => `${k}: ${fmt(v)}`).join('   |   '),
    );
    doc.moveDown(0.6);

    const width = 782 / Math.max(1, result.columns.length);
    let y = doc.y;
    const header = () => {
      doc.rect(30, y, 782, 16).fillColor('#0F172A').fill();
      doc.font('Helvetica-Bold').fontSize(7).fillColor('#FFFFFF');
      result.columns.forEach((c, i) => doc.text(c.label.toUpperCase(), 33 + i * width, y + 4, { width: width - 4, ellipsis: true, lineBreak: false }));
      y += 18;
    };
    header();
    if (!result.rows.length) {
      doc.font('Helvetica').fontSize(8).fillColor('#64748B').text('No records for this period.', 33, y);
    }
    result.rows.forEach((row, idx) => {
      if (y > 560) {
        doc.addPage();
        y = 30;
        header();
      }
      if (idx % 2 === 0) doc.rect(30, y - 2, 782, 14).fillColor('#F8FAFC').fill();
      doc.font('Helvetica').fontSize(7).fillColor('#1E293B');
      result.columns.forEach((c, i) => doc.text(fmt(row[c.key]), 33 + i * width, y, { width: width - 4, ellipsis: true, lineBreak: false }));
      y += 14;
    });
    doc.end();
  });
}
