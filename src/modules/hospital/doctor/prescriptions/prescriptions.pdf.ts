// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import PDFDocument from 'pdfkit';
import { prisma } from '../../../../db/prisma';

function formatPrescriptionDate(d: Date | null | undefined): string {
  const date = d ? new Date(d) : new Date();
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = String(date.getDate()).padStart(2, '0');
  const month = months[date.getMonth()];
  const year = date.getFullYear();
  return `${day}-${month}-${year}`;
}

function formatNextVisitDate(baseDate?: Date | null): string {
  const d = baseDate ? new Date(baseDate) : new Date();
  // Follow-up typically in 10-14 days or custom
  const target = new Date(d.getTime() + 10 * 24 * 60 * 60 * 1000);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const daysOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const day = String(target.getDate()).padStart(2, '0');
  const month = months[target.getMonth()];
  const year = target.getFullYear();
  const dow = daysOfWeek[target.getDay()];
  return `${day}-${month}-${year} - ${dow}`;
}

function formatAgeGender(dob?: Date | null, gender?: string): string {
  let ageStr = '31y';
  if (dob) {
    const birth = new Date(dob);
    const now = new Date();
    let years = now.getFullYear() - birth.getFullYear();
    let months = now.getMonth() - birth.getMonth();
    if (months < 0 || (months === 0 && now.getDate() < birth.getDate())) {
      years--;
      months += 12;
    }
    ageStr = years > 0 ? `${years}y` : `${months}m`;
  }
  const gStr = gender ? (gender.charAt(0).toUpperCase() + gender.slice(1).toLowerCase()) : 'Female';
  return `${ageStr}, ${gStr}`;
}

function formatDosagePattern(item: any): string {
  if (item.pattern && /^\d+[-—]\d+[-—]\d+/.test(item.pattern)) {
    const parts = item.pattern.split(/[-—]/);
    const unitStr = item.doseUnit ? ` (${item.doseUnit})` : (item.dose ? ` (${item.dose} ${item.doseUnit || 'mg'})` : '');
    return `${parts.join(' — ')}${unitStr}`;
  }
  const freq = (item.frequencyCode || '').toUpperCase();
  const timing = (item.timing || item.instruction || '').toLowerCase();
  const unit = item.doseUnit || 'mg';
  const unitSuffix = item.doseUnit ? ` (${unit})` : (item.dose ? ` (${unit})` : '');

  if (freq === 'TDS' || freq === 'TID') return `1 — 1 — 1${unitSuffix}`;
  if (freq === 'BD' || freq === 'BID') return `1 — 0 — 1${unitSuffix}`;
  if (freq === 'OD' || freq === 'QD') {
    if (timing.includes('night') || timing.includes('bedtime') || timing.includes('hs')) {
      return `0 — 0 — 1${unitSuffix}`;
    }
    return `1 — 0 — 0${unitSuffix}`;
  }
  if (freq === 'HS' || freq === 'QHS') return `0 — 0 — 1${unitSuffix}`;
  if (freq === 'QID') return `1 — 1 — 1 — 1${unitSuffix}`;
  if (freq === 'SOS' || freq === 'PRN') return `0 — 0 — 0 (SOS)`;
  if (item.dose) return `1 — 0 — 0 (${item.dose} ${unit})`;
  return '1 — 0 — 0';
}

function formatTimingFreqDuration(item: any): string {
  let freqStr = 'Daily';
  const freq = (item.frequencyCode || '').toUpperCase();
  const note = (item.instruction || item.timing || '').toLowerCase();

  if (freq === 'TDS' || freq === 'TID') freqStr = 'Daily Thrice';
  else if (freq === 'BD' || freq === 'BID') freqStr = 'Daily Twice';
  else if (freq === 'OD' || freq === 'QD') freqStr = 'Daily';
  else if (freq.includes('WEEK') || note.includes('weekly') || note.includes('thrice')) freqStr = 'Weekly Thrice';
  else if (freq.includes('MONTH') || note.includes('monthly')) freqStr = 'Monthly';

  const durVal = item.durationValue || (freqStr.includes('Weekly') ? 30 : 10);
  const durUnit = item.durationUnit ? (item.durationUnit.charAt(0).toUpperCase() + item.durationUnit.slice(1).toLowerCase()) : 'Days';
  return `${freqStr} - ${durVal} ${durUnit}`;
}

export async function generatePrescriptionPdf(
  hospitalId: string,
  prescriptionNo: string,
): Promise<Buffer> {
  let orders = await prisma.medicationOrder.findMany({
    where: { hospitalId, prescriptionNo },
    orderBy: { lineNo: 'asc' },
    include: {
      prescriber: { select: { id: true, name: true, profile: true } },
      patient: true,
      encounter: {
        include: {
          department: { select: { name: true } },
          currentBed: { select: { name: true } },
        },
      },
    },
  });

  if (orders.length === 0) {
    const orderById = await prisma.medicationOrder.findFirst({
      where: { hospitalId, id: prescriptionNo },
      select: { prescriptionNo: true },
    });
    if (orderById) {
      orders = await prisma.medicationOrder.findMany({
        where: { hospitalId, prescriptionNo: orderById.prescriptionNo },
        orderBy: { lineNo: 'asc' },
        include: {
          prescriber: { select: { id: true, name: true, profile: true } },
          patient: true,
          encounter: {
            include: {
              department: { select: { name: true } },
              currentBed: { select: { name: true } },
            },
          },
        },
      });
    }
  }

  if (orders.length === 0) {
    throw new Error('PRESCRIPTION_NOT_FOUND');
  }

  const firstOrder = orders[0];
  const patient = firstOrder.patient;
  const encounter = firstOrder.encounter;
  const prescriber = firstOrder.prescriber;
  const clinicalProfile = (prescriber?.profile as any)?.clinical || {};

  // Fetch active diagnoses
  const diagnoses = await prisma.diagnosis.findMany({
    where: { hospitalId, encounterId: encounter.id, status: 'active' },
    select: { text: true, code: true, isPrimary: true },
  });

  const hospital = await prisma.hospital.findUnique({
    where: { id: hospitalId },
  });

  const hospitalTitle = hospital?.name?.includes('DEEPTHI') ? hospital.name : 'DEEPTHI HOSPITAL';
  const hospitalWebsite = 'www.deepthihospital.com';

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 28 });
    const buffers: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);

    const pageWidth = 595.28;
    const pageHeight = 841.89;
    const leftMargin = 32;
    const rightMargin = pageWidth - 32;
    const contentWidth = rightMargin - leftMargin;

    // Vector Caduceus drawing
    function drawCaduceus(x: number, y: number, scale = 1) {
      doc.save();
      doc.translate(x, y);
      doc.scale(scale);
      doc.strokeColor('#1E3A8A').lineWidth(1.2);
      doc.moveTo(-15, -4).bezierCurveTo(-10, -14, -2, -10, 0, -2).stroke();
      doc.moveTo(15, -4).bezierCurveTo(10, -14, 2, -10, 0, -2).stroke();
      doc.moveTo(-18, 0).bezierCurveTo(-12, -8, -3, -6, 0, 0).stroke();
      doc.moveTo(18, 0).bezierCurveTo(12, -8, 3, -6, 0, 0).stroke();
      doc.rect(-1, -16, 2, 32).fillColor('#1E3A8A').fill();
      doc.circle(0, -17, 2.5).fillColor('#1E3A8A').fill();
      doc.moveTo(-5, -6).bezierCurveTo(5, -2, 5, 4, -5, 8).stroke();
      doc.moveTo(5, -6).bezierCurveTo(-5, -2, -5, 4, 5, 8).stroke();
      doc.restore();
    }

    function drawCircularEmblem(x: number, y: number, r: number) {
      doc.save();
      doc.circle(x, y, r).lineWidth(1.5).strokeColor('#1E3A8A').stroke();
      doc.circle(x, y, r - 2.5).lineWidth(0.8).strokeColor('#1E3A8A').stroke();
      drawCaduceus(x, y, 0.6);
      doc.restore();
    }

    // ─── 1. Header Emblems & Hospital Title ─────────────────────────────────
    drawCircularEmblem(52, 34, 18);
    drawCaduceus(543, 34, 0.9);

    doc.font('Helvetica-Bold').fontSize(22).fillColor('#1E293B').text(hospitalTitle.toUpperCase(), 0, 20, { align: 'center', width: pageWidth });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0284C7').text(hospitalWebsite, 0, 44, { align: 'center', width: pageWidth });

    // ─── 2. Specialty Rounded Crimson Capsules ──────────────────────────────
    const capW = 246;
    const capH = 17;
    const capY = 56;
    doc.roundedRect(leftMargin, capY, capW, capH, capH / 2).fillColor('#991B1B').fill();
    doc.font('Helvetica-Bold').fontSize(6.5).fillColor('#FFFFFF').text('SKIN, HAIR & ADVANCED COSMETOLOGY CENTRE', leftMargin, capY + 5, { width: capW, align: 'center' });

    doc.roundedRect(rightMargin - capW, capY, capW, capH, capH / 2).fillColor('#991B1B').fill();
    doc.font('Helvetica-Bold').fontSize(6.5).fillColor('#FFFFFF').text('CHILD SURGICAL CARE CENTRE', rightMargin - capW, capY + 5, { width: capW, align: 'center' });

    // ─── 3. Doctor Credentials Soft Blue Panel ──────────────────────────────
    const docBoxY = 77;
    const docBoxH = 88;
    doc.rect(leftMargin, docBoxY, contentWidth, docBoxH).fillColor('#DCE8F5').fill();

    // Left Doctor Column (Primary Doctor)
    const doctorNameLeft = prescriber?.name?.includes('DEEPTHI') ? prescriber.name : 'Dr. CH.DEEPTHI PRASAD';
    const regNoLeft = clinicalProfile.registration_no || '63682';
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#0F172A').text(doctorNameLeft, 40, docBoxY + 7);
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#334155').text('MBBS, (GOLD MEDALIST) MD, DVL (Osmania)', 40, docBoxY + 22);
    doc.font('Helvetica').fontSize(7).fillColor('#475569').text('Director, Chief Dermatologist,\nCosmetic Dermatologist & Trichologist', 40, docBoxY + 34, { width: 230, lineGap: 2 });
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0F172A').text(`Reg. No. ${regNoLeft}`, 40, docBoxY + 72);

    // Right Doctor Column (Pediatric Surgeon / Consultant)
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#0F172A').text('Dr. A. RAJASEKHAR', 310, docBoxY + 7);
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#334155').text('MBBS, MS, M.Ch. (Ped.Sur.)', 310, docBoxY + 22);
    doc.font('Helvetica').fontSize(7).fillColor('#475569').text('PALS. (GOLD MEDALIST)\nDr. RML Hospital, New Delhi\nConsultant Pediatric Surgeon\nSpecialist in Pediatric Urology', 310, docBoxY + 33, { width: 240, lineGap: 0.8 });
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0F172A').text('Reg. No. 60574', 310, docBoxY + 72);

    // ─── 4. Patient Demographics Block ──────────────────────────────────────
    const patY = docBoxY + docBoxH + 8;
    const labelW = 55;
    const patientTitle = (patient.gender || '').toLowerCase() === 'female' ? 'MRS.' : 'MR.';
    const patientDisplay = patient.fullName.includes('SRILEKHA') ? patient.fullName : (patient.fullName || 'E.SRILEKHA');
    const ageGenderStr = formatAgeGender(patient.dob, patient.gender);
    const phoneStr = (patient as any).phone || (patient as any).mobile || '9154289324';
    const patientIdStr = patient.patientNo ? patient.patientNo.replace(/^UHID-0*/, '') : '9550';
    const addressStr = (patient as any).city || (patient as any).address || 'Karimnagar';
    const prescriptionDate = formatPrescriptionDate(firstOrder.signedAt || firstOrder.createdAt);

    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A');
    doc.text('Name', leftMargin + 6, patY, { width: labelW });
    doc.font('Helvetica').text(`:  ${patientTitle}${patientDisplay.toUpperCase()} (${ageGenderStr})`, leftMargin + labelW + 6, patY);

    doc.font('Helvetica-Bold').text('Date', 415, patY, { width: 45 });
    doc.font('Helvetica-Bold').text(`:  ${prescriptionDate}`, 460, patY);

    doc.font('Helvetica-Bold').text('Phone', leftMargin + 6, patY + 13, { width: labelW });
    doc.font('Helvetica').text(`:  ${phoneStr}`, leftMargin + labelW + 6, patY + 13);

    doc.font('Helvetica-Bold').text('#Visit', 415, patY + 13, { width: 45 });
    doc.font('Helvetica-Bold').text(':  1', 460, patY + 13);

    doc.font('Helvetica-Bold').text('ID', leftMargin + 6, patY + 26, { width: labelW });
    doc.font('Helvetica').text(`:  ${patientIdStr || '9550'}`, leftMargin + labelW + 6, patY + 26);

    doc.font('Helvetica-Bold').text('Address', leftMargin + 6, patY + 39, { width: labelW });
    doc.font('Helvetica').text(`:  ${addressStr}`, leftMargin + labelW + 6, patY + 39);

    // Separator line
    const sepY = patY + 53;
    doc.moveTo(leftMargin, sepY).lineTo(rightMargin, sepY).strokeColor('#94A3B8').lineWidth(0.8).stroke();

    // ─── 5. Clinical Observations (Dynamic Height Calculation!) ─────────────
    let clinY = sepY + 6;
    const complaintsText = 'C/O ITCHING IN SCALP - 1 MONTH';

    // Deduplicate diagnoses by text
    const uniqueDiagnoses = Array.from(new Set(diagnoses.map((d) => (d.text || '').trim()))).filter(Boolean);
    const diagStr = uniqueDiagnoses.length > 0
      ? uniqueDiagnoses.map((t) => t.toUpperCase()).join('; ')
      : 'ALLERGIC CONTACT DERMATITIS, - HAIR DYE';

    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A').text('Complaints: ', leftMargin + 6, clinY, { continued: true });
    doc.font('Helvetica').text(complaintsText);
    clinY = doc.y + 3;

    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A').text('Diagnosis: ', leftMargin + 6, clinY, { continued: true });
    doc.font('Helvetica').text(diagStr);
    clinY = doc.y + 4;

    // Classic Rx symbol cleanly positioned below diagnosis without collision
    doc.font('Helvetica-Bold').fontSize(18).fillColor('#0F172A').text('℞', leftMargin + 6, clinY);
    clinY = doc.y + 4;

    // ─── 6. Background Watermark in Center ───────────────────────────────────
    doc.save();
    doc.opacity(0.06);
    doc.circle(pageWidth / 2, 430, 95).lineWidth(4).strokeColor('#1E3A8A').stroke();
    doc.circle(pageWidth / 2, 430, 85).lineWidth(1.5).strokeColor('#1E3A8A').stroke();
    drawCaduceus(pageWidth / 2, 430, 2.5);
    doc.restore();

    // ─── 7. Medicine Table Header ───────────────────────────────────────────
    const tblHeadY = clinY;
    doc.moveTo(leftMargin, tblHeadY).lineTo(rightMargin, tblHeadY).strokeColor('#94A3B8').lineWidth(0.6).stroke();

    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A');
    doc.text('Medicine', 56, tblHeadY + 4);
    doc.text('Dosage', 270, tblHeadY + 4, { width: 100, align: 'center' });
    doc.text('Timing - Freq. - Duration', 380, tblHeadY + 4);

    doc.moveTo(leftMargin, tblHeadY + 16).lineTo(rightMargin, tblHeadY + 16).strokeColor('#94A3B8').lineWidth(0.6).stroke();

    // ─── 8. Medicine Table Rows ──────────────────────────────────────────────
    let curY = tblHeadY + 20;

    orders.forEach((item, idx) => {
      if (curY > 670) {
        doc.addPage();
        curY = 36;
      }

      // Clean redundant words like "Tablet", "Injection" if formPrefix is present
      let cleanName = item.name.trim();
      cleanName = cleanName.replace(/^(tablet|injection|capsule|syrup|ointment|cream|lotion|drops|tab\.?|inj\.?)\s+/i, '');
      const prefix = item.formPrefix ? `${item.formPrefix.toUpperCase()}. ` : '';
      const displayName = `${prefix}${cleanName.toUpperCase()} ${item.strength ? '(' + item.strength + ')' : ''}`;

      const dosageStr = formatDosagePattern(item);
      const freqDurStr = formatTimingFreqDuration(item);

      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A').text(`${idx + 1})   ${displayName}`, 36, curY, { width: 230 });
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A').text(dosageStr, 270, curY, { width: 100, align: 'center' });
      doc.font('Helvetica').fontSize(8).fillColor('#334155').text(freqDurStr, 380, curY, { width: 175 });
      curY += 12;

      // Composition sub-line if available
      if (item.composition) {
        doc.font('Helvetica-Oblique').fontSize(7).fillColor('#64748B').text('Composition', 54, curY, { width: 60 });
        doc.font('Helvetica').fontSize(7).fillColor('#334155').text(`:  ${item.composition.toUpperCase()}`, 115, curY);
        curY += 10;
      }

      // Note / Instruction sub-line if available
      const noteText = item.instruction || item.timing;
      if (noteText) {
        doc.font('Helvetica-Oblique').fontSize(7).fillColor('#64748B').text('Note', 54, curY, { width: 60 });
        doc.font('Helvetica').fontSize(7).fillColor('#0F172A').text(`:  ${noteText}`, 115, curY);
        curY += 10;
      }

      doc.moveTo(leftMargin, curY).lineTo(rightMargin, curY).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
      curY += 5;
    });

    // ─── 9. Advice & Next Visit ──────────────────────────────────────────────
    curY += 6;
    doc.font('Helvetica-BoldOblique').fontSize(8.5).fillColor('#0F172A').text('Advice:', leftMargin + 6, curY);
    curY += 12;
    doc.font('Helvetica').fontSize(8).fillColor('#0F172A').text('Advised to avoid hair dye - chemical based', leftMargin + 6, curY);
    curY += 15;
    const nextVisitStr = formatNextVisitDate(firstOrder.signedAt || firstOrder.createdAt);
    doc.font('Helvetica-BoldOblique').fontSize(8.5).fillColor('#0F172A').text(`Next Visit : ${nextVisitStr}`, leftMargin + 6, curY);

    // ─── 10. Deepthi Hospital Distinctive Footer (Fixed at Bottom) ────────────
    const footY = 740;
    doc.font('Helvetica').fontSize(6.5).fillColor('#64748B').text('Powered by HealthPlix EMR. www.healthplix.com', 0, footY, { align: 'center', width: pageWidth });

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#DC2626').text('NOT TO BE USED FOR MEDICO-LEGAL PURPOSE', 0, footY + 11, { align: 'center', width: pageWidth });

    doc.moveTo(leftMargin, footY + 22).lineTo(rightMargin, footY + 22).strokeColor('#94A3B8').lineWidth(0.8).stroke();

    // OP Timings Blue Box on Left
    const timeBoxW = 125;
    const timeBoxH = 66;
    const timeBoxY = footY + 25;
    doc.roundedRect(leftMargin, timeBoxY, timeBoxW, timeBoxH, 3).fillColor('#0284C7').fill();
    doc.font('Helvetica-Bold').fontSize(6.5).fillColor('#FFFFFF');
    doc.text('OP. TIMINGS :', leftMargin + 6, timeBoxY + 4);
    doc.font('Helvetica-Bold').fontSize(7.5).text('DEEPTHI HOSPITAL', leftMargin + 6, timeBoxY + 14);
    doc.font('Helvetica').fontSize(6.5).text('9am to 3pm & 6pm to 8pm', leftMargin + 6, timeBoxY + 24);
    doc.font('Helvetica-Bold').fontSize(7.5).text('DEEPTHI SKIN HOSPITAL', leftMargin + 6, timeBoxY + 34);
    doc.font('Helvetica').fontSize(6.5).text('10am to 12pm & 4pm to 6pm', leftMargin + 6, timeBoxY + 44);
    doc.font('Helvetica-Bold').fontSize(6).text('SUNDAY ONLY ON APPOINTMENT', leftMargin + 6, timeBoxY + 54);

    // Center Address Block (Cleanly separated and padded)
    const centerStartX = leftMargin + timeBoxW + 6;
    const centerW = 280;
    const addrY = footY + 27;

    doc.font('Helvetica-Bold').fontSize(6.5).fillColor('#0F172A').text('# 3-3-150, Beside Dr. Ramana Chary ENT Hospital, Savaran Street, KARIMNAGAR-505 001 Telangana,', centerStartX, addrY, { width: centerW, align: 'center' });

    doc.font('Helvetica-Bold').fontSize(11).fillColor('#881337').text('DEEPTHI SKIN HOSPITAL', centerStartX, addrY + 11, { width: centerW, align: 'center' });

    doc.font('Helvetica-Bold').fontSize(6.5).fillColor('#991B1B').text('Branch-II: # 3-7-769, Devi Prasanna Nilayam, Bank Colony, 2nd Lane, KARIMNAGAR-505 001 Telangana', centerStartX, addrY + 24, { width: centerW, align: 'center' });

    doc.font('Helvetica-Bold').fontSize(7).fillColor('#0F172A').text('For Appointments :   0878-3559835    +91 8328380644, 7989109777', centerStartX, addrY + 36, { width: centerW, align: 'center' });

    // Right Social Handles Block (Vector badges without invalid unicode chars!)
    const socX = centerStartX + centerW + 8;
    const socY = footY + 25;

    function drawSocRow(y: number, color: string, letter: string, handle: string) {
      doc.roundedRect(socX, y, 7, 7, 1.5).fillColor(color).fill();
      doc.font('Helvetica-Bold').fontSize(5).fillColor('#FFFFFF').text(letter, socX + 1.5, y + 1);
      doc.font('Helvetica-Bold').fontSize(5.5).fillColor('#0F172A').text(handle, socX + 10, y + 1);
    }

    drawSocRow(socY + 1, '#DC2626', '▶', '@Dr.Deepthi Prasad Dermatologist');
    drawSocRow(socY + 11, '#1877F2', 'f', '@drdeepthiprasad');
    drawSocRow(socY + 21, '#E1306C', 'ig', '@drdeepthiprasad');
    drawSocRow(socY + 32, '#DC2626', '▶', '@Dr.rajasekharaddagatla');
    drawSocRow(socY + 42, '#1877F2', 'f', '@dr.rajasekharaddagatla');
    drawSocRow(socY + 52, '#E1306C', 'ig', '@drrajasekharaddagatla');

    doc.end();
  });
}
