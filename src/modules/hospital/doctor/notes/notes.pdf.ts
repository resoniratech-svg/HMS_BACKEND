// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import PDFDocument from 'pdfkit';
import { prisma } from '../../../../db/prisma';

function formatDate(d: Date | null | undefined): string {
  if (!d) return 'N/A';
  return new Date(d).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function calculateAge(dob?: Date | null): string {
  if (!dob) return 'Unknown';
  const birth = new Date(dob);
  const now = new Date();
  let years = now.getFullYear() - birth.getFullYear();
  let months = now.getMonth() - birth.getMonth();
  if (months < 0 || (months === 0 && now.getDate() < birth.getDate())) {
    years--;
    months += 12;
  }
  if (years > 2) return `${years} Y`;
  if (years > 0) return `${years} Y ${months} M`;
  const diffDays = Math.floor((now.getTime() - birth.getTime()) / (1000 * 60 * 60 * 24));
  return `${diffDays} D`;
}

export async function generateClinicalNotePdf(hospitalId: string, noteId: string): Promise<Buffer> {
  const note = await prisma.clinicalNote.findFirst({
    where: { id: noteId, hospitalId },
    include: {
      author: { select: { id: true, name: true, profile: true } },
      cosigner: { select: { id: true, name: true, profile: true } },
      patient: true,
      encounter: {
        include: {
          currentBed: { select: { name: true, code: true } },
          department: { select: { name: true, code: true } },
        },
      },
      previousVersion: { select: { id: true, writtenAt: true, status: true } },
    },
  });

  if (!note) {
    throw new Error('NOTE_NOT_FOUND');
  }

  const hospital = await prisma.hospital.findUnique({
    where: { id: hospitalId },
  });

  return renderClinicalNotePdf(note, hospital);
}

export function renderClinicalNotePdf(note: any, hospital: any): Promise<Buffer> {
  const hospitalName = hospital?.name || 'HOSPITAL MANAGEMENT SYSTEM';
  const hospitalAddress = `${hospital?.addressLine1 || ''}${hospital?.addressLine2 ? ', ' + hospital?.addressLine2 : ''}, ${hospital?.city || ''}, ${hospital?.state || ''} - ${hospital?.pincode || ''}`.replace(/^,\s*/, '');
  const hospitalContact = `Phone: ${hospital?.phone || 'N/A'} | Email: ${hospital?.email || 'N/A'}`;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 36 });
    const buffers: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);

    // ─── 1. Header with Hospital Banner & NABH Badge ─────────────────────────
    doc.save();
    // Medical cross logo
    doc.roundedRect(36, 30, 28, 28, 4).fillColor('#0284C7').fill();
    doc.fillColor('#FFFFFF');
    doc.rect(48, 34, 4, 20).fill();
    doc.rect(40, 42, 20, 4).fill();

    doc.font('Helvetica-Bold').fontSize(14).fillColor('#0F172A').text(hospitalName.toUpperCase(), 72, 30);
    doc.font('Helvetica').fontSize(8).fillColor('#475569').text(hospitalAddress, 72, 47, { width: 330 });
    doc.font('Helvetica').fontSize(7.5).fillColor('#64748B').text(hospitalContact, 72, 58, { width: 330 });

    // NABH Badge
    doc.roundedRect(420, 30, 139, 32, 4).fillAndStroke('#F0FDF4', '#86EFAC');
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#166534').text('NABH ACCREDITED', 420, 36, { width: 139, align: 'center' });
    doc.font('Helvetica').fontSize(7).fillColor('#15803D').text('Clinical Quality & Safety', 420, 48, { width: 139, align: 'center' });
    doc.restore();

    doc.rect(36, 70, 523, 1).fillColor('#CBD5E1').fill();

    // ─── 2. Patient Demographics Bar ─────────────────────────────────────────
    const demoY = 76;
    const demoH = 68;
    doc.roundedRect(36, demoY, 523, demoH, 4).fillAndStroke('#F8FAFC', '#E2E8F0');

    const pat = note.patient;
    const enc = note.encounter;

    // Row 1 (y: demoY + 6)
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#64748B').text('UHID:', 44, demoY + 6, { width: 68 });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A').text(pat.patientNo, 116, demoY + 6, { width: 105, lineBreak: false, ellipsis: true });

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#64748B').text('Patient Name:', 230, demoY + 6, { width: 68 });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A').text(`${pat.title ? pat.title + ' ' : ''}${pat.fullName}`, 300, demoY + 6, { width: 130, lineBreak: false, ellipsis: true });

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#64748B').text('Age / Gender:', 436, demoY + 6, { width: 56 });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A').text(`${calculateAge(pat.dob)} / ${pat.gender.toUpperCase()}`, 494, demoY + 6, { width: 62, lineBreak: false, ellipsis: true });

    // Row 2 (y: demoY + 21)
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#64748B').text('Encounter No:', 44, demoY + 21, { width: 68 });
    doc.font('Helvetica').fontSize(8).fillColor('#0F172A').text(enc.encounterNo, 116, demoY + 21, { width: 105, lineBreak: false, ellipsis: true });

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#64748B').text('Encounter Type:', 230, demoY + 21, { width: 68 });
    doc.font('Helvetica').fontSize(8).fillColor('#0F172A').text((enc.encounterType || 'IPD').toUpperCase(), 300, demoY + 21, { width: 130, lineBreak: false, ellipsis: true });

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#64748B').text('Blood Group:', 436, demoY + 21, { width: 56 });
    doc.font('Helvetica').fontSize(8).fillColor('#0F172A').text(pat.bloodGroup || 'Unknown', 494, demoY + 21, { width: 62, lineBreak: false, ellipsis: true });

    // Row 3 (y: demoY + 36)
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#64748B').text('Document Date:', 44, demoY + 36, { width: 68 });
    doc.font('Helvetica').fontSize(8).fillColor('#0F172A').text(formatDate(note.appliesAt), 116, demoY + 36, { width: 105, lineBreak: false, ellipsis: true });

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#64748B').text('Doctor:', 230, demoY + 36, { width: 68 });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A').text(note.author?.name || 'Staff Doctor', 300, demoY + 36, { width: 130, lineBreak: false, ellipsis: true });

    // Row 4 (y: demoY + 51)
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#64748B').text('Dept / Bed:', 44, demoY + 51, { width: 68 });
    doc.font('Helvetica').fontSize(8).fillColor('#0F172A').text(`${enc.department?.name || 'General'} | ${enc.currentBed?.name || 'OPD'}`, 116, demoY + 51, { width: 440, lineBreak: false, ellipsis: true });

    // ─── 3. Note Title & Status ──────────────────────────────────────────────
    let curY = demoY + demoH + 10;

    // Amended Banner
    if (note.status === 'amended') {
      doc.roundedRect(36, curY, 523, 24, 2).fillAndStroke('#FEF3C7', '#F59E0B');
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#B45309')
        .text(`AMENDED NOTE (Replaces note of ${formatDate(note.previousVersion?.writtenAt)}): ${note.amendReason || ''}`, 44, curY + 6, { width: 507 });
      curY += 30;
    }

    const title = note.noteType.replace(/_/g, ' ').toUpperCase();
    doc.roundedRect(36, curY, 523, 22, 2).fillColor('#0284C7').fill();
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#FFFFFF').text(title, 44, curY + 6);
    doc.font('Helvetica').fontSize(8).fillColor('#E0F2FE').text(`Status: ${note.status.toUpperCase()}`, 400, curY + 6, { width: 150, align: 'right' });
    curY += 28;

    // ─── 4. Structured Sections Content ──────────────────────────────────────
    const content = (note.content as Record<string, any>) || {};

    doc.font('Helvetica').fontSize(8.5).fillColor('#1E293B');

    for (const [sectionKey, sectionVal] of Object.entries(content)) {
      if (curY > 700) {
        doc.addPage();
        curY = 36;
      }

      const heading = sectionKey.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#0369A1').text(heading, 36, curY);
      curY += 13;

      if (typeof sectionVal === 'string') {
        doc.font('Helvetica').fontSize(8.5).fillColor('#334155').text(sectionVal || 'None', 44, curY, { width: 505 });
        curY += doc.heightOfString(sectionVal || 'None', { width: 505 }) + 8;
      } else if (Array.isArray(sectionVal)) {
        sectionVal.forEach((item) => {
          const itemText = typeof item === 'object' ? JSON.stringify(item) : String(item);
          doc.font('Helvetica').fontSize(8.5).fillColor('#334155').text(`•  ${itemText}`, 48, curY, { width: 500 });
          curY += doc.heightOfString(`•  ${itemText}`, { width: 500 }) + 3;
        });
        curY += 5;
      } else if (typeof sectionVal === 'object' && sectionVal !== null) {
        for (const [subK, subV] of Object.entries(sectionVal)) {
          const subHeading = subK.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
          doc.font('Helvetica-Bold').fontSize(8).fillColor('#475569').text(`${subHeading}: `, 44, curY, { continued: true });
          doc.font('Helvetica').fontSize(8.5).fillColor('#334155').text(String(subV));
          curY += 12;
        }
        curY += 5;
      }
    }

    // Free Text Section
    if (note.freeText) {
      if (curY > 700) {
        doc.addPage();
        curY = 36;
      }
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#0369A1').text('Clinical Narrative / Notes', 36, curY);
      curY += 13;
      doc.font('Helvetica').fontSize(8.5).fillColor('#334155').text(note.freeText, 44, curY, { width: 505 });
      curY += doc.heightOfString(note.freeText, { width: 505 }) + 10;
    }

    // ─── 5. Doctor Signature Blocks ──────────────────────────────────────────
    if (curY > 680) {
      doc.addPage();
      curY = 36;
    } else {
      curY = Math.max(curY + 20, 680);
    }

    doc.rect(36, curY, 523, 0.5).fillColor('#E2E8F0').fill();
    curY += 8;

    // Left: Author Doctor Signature
    const authorDoc = note.author;
    const authorProfile = (authorDoc.profile as any)?.clinical || {};
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A').text(authorDoc.name, 44, curY);
    doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text(`Reg No: ${authorProfile.registration_no || 'Pending'}`, 44, curY + 11);
    doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text(`Speciality: ${authorProfile.speciality || note.authorRole}`, 44, curY + 22);
    doc.font('Helvetica-Oblique').fontSize(7.5).fillColor('#059669').text(`Digitally Signed: ${formatDate(note.signedAt || note.writtenAt)}`, 44, curY + 33);

    // Right: Co-signer Block (if co-signed)
    if (note.cosigner && note.status === 'cosigned') {
      const cosignProfile = (note.cosigner.profile as any)?.clinical || {};
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A').text(`Co-signed by: ${note.cosigner.name}`, 340, curY);
      doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text(`Reg No: ${cosignProfile.registration_no || 'N/A'}`, 340, curY + 11);
      doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text(`Date: ${formatDate(note.cosignedAt)}`, 340, curY + 22);
      if (note.cosignComment) {
        doc.font('Helvetica-Oblique').fontSize(7).fillColor('#334155').text(`Note: "${note.cosignComment}"`, 340, curY + 33, { width: 215 });
      }
    }

    // ─── 6. Footer Disclaimer ────────────────────────────────────────────────
    doc.font('Helvetica').fontSize(6.5).fillColor('#94A3B8')
      .text('Confidential Medical Record. Generated from HMS Doctor Portal. Valid without physical stamp under IT Act 2000.', 36, 790, { width: 523, align: 'center' });

    doc.end();
  });
}
