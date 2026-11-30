import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

export interface CampSlipData {
  hospitalName: string;
  hospitalCode: string;
  campName: string;
  campCode: string;
  campDate: string;
  venueName: string;
  slipNo: string;
  participantName: string;
  mobile: string;
  age?: number | null;
  gender?: string | null;
  screeningData?: Record<string, any>;
  specialtyRecommended?: string | null;
}

/**
 * Generates an official Camp Referral Slip PDF with QR Code.
 */
export async function generateCampSlipPdf(data: CampSlipData): Promise<Buffer> {
  const qrPayload = JSON.stringify({
    type: 'camp_slip',
    hosp: data.hospitalCode,
    camp: data.campCode,
    slip: data.slipNo,
    name: data.participantName,
    mobile: data.mobile,
  });

  const qrBuffer = await QRCode.toBuffer(qrPayload, {
    width: 120,
    margin: 1,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A5',
      layout: 'portrait',
      margin: 25,
    });

    const buffers: Buffer[] = [];
    doc.on('data', (chunk) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', (err) => reject(err));

    // Header Band
    doc.rect(25, 25, 370, 50).fill('#0284c7');
    doc.fillColor('#ffffff').fontSize(14).font('Helvetica-Bold');
    doc.text(data.hospitalName.toUpperCase(), 35, 35, { width: 350, align: 'center' });
    doc.fontSize(10).font('Helvetica');
    doc.text('COMMUNITY HEALTH SCREENING & REFERRAL SLIP', 35, 53, { width: 350, align: 'center' });

    // Slip Number & Date Banner
    doc.rect(25, 85, 370, 24).fill('#f1f5f9');
    doc.fillColor('#0f172a').fontSize(10).font('Helvetica-Bold');
    doc.text(`SLIP NO: ${data.slipNo}`, 35, 92);
    doc.font('Helvetica').text(`DATE: ${data.campDate}`, 270, 92);

    // Camp Details
    let y = 120;
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#475569').text('CAMP DETAILS', 35, y);
    y += 15;
    doc.fontSize(9).font('Helvetica').fillColor('#0f172a');
    doc.text(`Camp: ${data.campName} (${data.campCode})`, 35, y);
    doc.text(`Venue: ${data.venueName}`, 35, y + 14);

    // Participant Details
    y += 35;
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#475569').text('PARTICIPANT DETAILS', 35, y);
    y += 15;
    doc.fontSize(9).font('Helvetica').fillColor('#0f172a');
    doc.text(`Name: ${data.participantName}`, 35, y);
    doc.text(`Mobile: ${data.mobile}`, 230, y);
    y += 14;
    doc.text(`Age: ${data.age ?? 'N/A'} | Gender: ${data.gender ?? 'N/A'}`, 35, y);

    // Screening Results Table
    y += 25;
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#475569').text('SCREENING OBSERVATIONS', 35, y);
    y += 15;

    const screening = data.screeningData || {};
    const entries = Object.entries(screening);

    if (entries.length > 0) {
      entries.slice(0, 6).forEach(([k, v]) => {
        doc.fontSize(8.5).font('Helvetica').fillColor('#1e293b');
        doc.text(`• ${k.toUpperCase().replace(/_/g, ' ')}: ${v}`, 35, y);
        y += 12;
      });
    } else {
      doc.fontSize(8.5).font('Helvetica-Oblique').fillColor('#64748b');
      doc.text('General clinical checkup completed.', 35, y);
      y += 14;
    }

    // Recommendation Box
    y += 10;
    doc.rect(25, y, 370, 35).fillAndStroke('#ecfdf5', '#10b981');
    doc.fillColor('#065f46').fontSize(9).font('Helvetica-Bold');
    doc.text('RECOMMENDED SPECIALTY FOR HOSPITAL VISIT:', 35, y + 7);
    doc.font('Helvetica').fontSize(10);
    doc.text(data.specialtyRecommended ?? 'General Medicine / OPD Consultation', 35, y + 20);

    // QR Code for Fast Reception Counter Check-in
    y += 50;
    doc.image(qrBuffer, 35, y, { width: 90, height: 90 });
    doc.fontSize(8).font('Helvetica').fillColor('#334155');
    doc.text(
      'Scan this QR code at the hospital reception counter for fast-track consultation and camp concessions.',
      140,
      y + 15,
      { width: 240, lineGap: 3 }
    );
    doc.fontSize(7.5).font('Helvetica-Bold').fillColor('#0284c7');
    doc.text('Valid for 30 days from date of camp screening.', 140, y + 55);

    // Footer
    doc.fontSize(7).font('Helvetica').fillColor('#94a3b8');
    doc.text('This slip is for screening and priority referral purposes only. Not a medical prescription.', 25, 560, {
      width: 370,
      align: 'center',
    });

    doc.end();
  });
}
