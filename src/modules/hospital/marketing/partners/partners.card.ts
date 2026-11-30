import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

export interface PartnerCardData {
  hospitalName: string;
  hospitalCode: string;
  partnerName: string;
  referralCode: string;
  partnerType: string;
  qualification?: string | null;
  clinicName?: string | null;
  village?: string | null;
  district?: string | null;
  mobile?: string | null;
  issuedAt?: string;
}

/**
 * Generates a printable PDF Partner Identification Card with verification QR code.
 */
export async function generatePartnerCardPdf(data: PartnerCardData): Promise<Buffer> {
  const qrData = JSON.stringify({
    type: 'partner_verification',
    hosp: data.hospitalCode,
    ref: data.referralCode,
    name: data.partnerName,
  });

  const qrBuffer = await QRCode.toBuffer(qrData, {
    width: 140,
    margin: 1,
    color: {
      dark: '#1e293b',
      light: '#ffffff',
    },
  });

  return new Promise((resolve, reject) => {
    // ID Card size: 3.375 x 2.125 inches (CR80) at 72 dpi = ~243 x 153 pt, or standard badge ~350 x 220 pt
    const doc = new PDFDocument({
      size: [360, 240],
      margins: { top: 15, bottom: 15, left: 18, right: 18 },
    });

    const buffers: Buffer[] = [];
    doc.on('data', (chunk) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', (err) => reject(err));

    // Outer card border
    doc.rect(8, 8, 344, 224).lineWidth(1.5).strokeColor('#2563eb').stroke();

    // Header bar
    doc.rect(8, 8, 344, 38).fillColor('#1e40af').fill();
    doc.fontSize(12).font('Helvetica-Bold').fillColor('#ffffff')
      .text(data.hospitalName.toUpperCase(), 15, 14, { width: 330, align: 'center' });
    doc.fontSize(8).font('Helvetica').fillColor('#dbeafe')
      .text('REFERRAL PARTNER CARD', 15, 30, { width: 330, align: 'center' });

    // Partner info left column
    doc.fillColor('#0f172a');
    doc.fontSize(13).font('Helvetica-Bold').text(data.partnerName, 18, 56);

    doc.fontSize(9).font('Helvetica-Bold').fillColor('#475569');
    const subtitle = [data.qualification, data.clinicName].filter(Boolean).join(' • ');
    if (subtitle) {
      doc.text(subtitle, 18, 73);
    }

    doc.fontSize(9).font('Helvetica').fillColor('#334155');
    doc.text(`Type: ${(data.partnerType || 'General').toUpperCase()}`, 18, 92);
    if (data.village || data.district) {
      const loc = [data.village, data.district].filter(Boolean).join(', ');
      doc.text(`Location: ${loc}`, 18, 107);
    }
    if (data.mobile) {
      doc.text(`Contact: ${data.mobile}`, 18, 122);
    }

    // Referral Code highlight box
    doc.rect(18, 142, 180, 36).fillColor('#f1f5f9').fill();
    doc.fontSize(8).font('Helvetica').fillColor('#64748b').text('REFERRAL CODE', 24, 147);
    doc.fontSize(14).font('Helvetica-Bold').fillColor('#1e40af').text(data.referralCode, 24, 158);

    // QR Code on right side
    doc.image(qrBuffer, 218, 56, { width: 120, height: 120 });

    // Footer note
    doc.fontSize(7).font('Helvetica').fillColor('#94a3b8')
      .text('Valid for partner identification and referral coordination. Non-transferable.', 15, 214, {
        width: 330,
        align: 'center',
      });

    doc.end();
  });
}
