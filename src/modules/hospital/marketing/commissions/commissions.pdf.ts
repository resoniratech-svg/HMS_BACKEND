import PDFDocument from 'pdfkit';

export interface CommissionStatementData {
  hospitalName: string;
  hospitalAddress?: string;
  voucherNo: string;
  partnerName: string;
  partnerCode: string;
  partnerType?: string;
  panMasked?: string;
  periodFrom?: string | null;
  periodTo?: string | null;
  status: string;
  mode?: string | null;
  reference?: string | null;
  paidOn?: string | null;
  grossAmount: number;
  tdsSection?: string | null;
  tdsAmount: number;
  netAmount: number;
  items: Array<{
    patientInitials: string;
    patientNoMasked: string;
    visitDate: string;
    visitType: string;
    description?: string;
    amount: number;
  }>;
}

export const NMC_STATUTORY_NOTICE =
  'STATUTORY NOTICE: In compliance with National Medical Commission (NMC) regulations, ' +
  'fee-splitting, kickbacks, or commissions for patient referrals are strictly prohibited among registered medical practitioners. ' +
  'This statement reflects compensation solely for documented administrative, community liaison, healthcare education, and patient assistance facilitation services.';

/**
 * Generates an itemized Referral Partner Facilitation Statement PDF
 * with mandatory NMC compliance declaration.
 */
export async function generateCommissionStatementPdf(data: CommissionStatementData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 35,
    });

    const buffers: Buffer[] = [];
    doc.on('data', (chunk) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', (err) => reject(err));

    // Header Band
    doc.rect(35, 35, 525, 45).fill('#1e293b');
    doc.fillColor('#ffffff').fontSize(14).font('Helvetica-Bold');
    doc.text(data.hospitalName.toUpperCase(), 45, 45, { width: 505, align: 'left' });
    doc.fontSize(9).font('Helvetica');
    doc.text('REFERRAL PARTNER LIAISON & FACILITATION STATEMENT', 45, 63, { width: 505, align: 'left' });

    // Statement Metadata Box
    let y = 95;
    doc.rect(35, y, 525, 75).fillAndStroke('#f8fafc', '#cbd5e1');

    doc.fillColor('#0f172a').fontSize(9).font('Helvetica-Bold');
    doc.text(`VOUCHER NO: ${data.voucherNo}`, 45, y + 10);
    doc.text(`STATUS: ${data.status.toUpperCase()}`, 350, y + 10);

    doc.font('Helvetica').fontSize(9);
    doc.text(`Partner: ${data.partnerName} (${data.partnerCode})`, 45, y + 26);
    doc.text(`Partner Type: ${data.partnerType ?? 'Healthcare Partner'}`, 350, y + 26);

    const periodStr = data.periodFrom && data.periodTo ? `${data.periodFrom} to ${data.periodTo}` : 'Current Cycle';
    doc.text(`Billing Period: ${periodStr}`, 45, y + 42);
    if (data.panMasked) {
      doc.text(`PAN: ${data.panMasked}`, 350, y + 42);
    }

    if (data.status === 'paid' && data.reference) {
      doc.text(`Payment Ref: ${data.reference} (${data.mode ?? 'Bank Transfer'}) on ${data.paidOn ?? 'N/A'}`, 45, y + 58);
    }

    // MANDATORY NMC STATUTORY REMINDER BANNER
    y += 85;
    doc.rect(35, y, 525, 40).fillAndStroke('#fef2f2', '#ef4444');
    doc.fillColor('#991b1b').fontSize(7.5).font('Helvetica-Bold');
    doc.text('LEGAL & NMC COMPLIANCE DECLARATION', 45, y + 6);
    doc.font('Helvetica').fontSize(7.5);
    doc.text(NMC_STATUTORY_NOTICE, 45, y + 17, { width: 505, lineGap: 1.5 });

    // Table Header
    y += 50;
    doc.rect(35, y, 525, 20).fill('#e2e8f0');
    doc.fillColor('#1e293b').fontSize(8.5).font('Helvetica-Bold');
    doc.text('#', 45, y + 6);
    doc.text('Patient (Masked)', 65, y + 6);
    doc.text('Visit Date', 185, y + 6);
    doc.text('Visit Type', 265, y + 6);
    doc.text('Facilitation Description', 345, y + 6);
    doc.text('Fee (Rs)', 490, y + 6, { width: 60, align: 'right' });

    // Table Rows
    y += 20;
    doc.font('Helvetica').fontSize(8).fillColor('#334155');

    const rows = data.items.length > 0 ? data.items : [];
    if (rows.length === 0) {
      doc.text('Facilitation fees consolidated for services rendered during statement cycle.', 45, y + 10);
      y += 25;
    } else {
      rows.forEach((item, idx) => {
        if (y > 700) {
          doc.addPage();
          y = 35;
        }
        doc.text(String(idx + 1), 45, y + 5);
        doc.text(`${item.patientInitials} (${item.patientNoMasked})`, 65, y + 5);
        doc.text(item.visitDate, 185, y + 5);
        doc.text(item.visitType.toUpperCase(), 265, y + 5);
        doc.text(item.description ?? 'OPD/IPD Care Coordination', 345, y + 5, { width: 140 });
        doc.text(Number(item.amount).toFixed(2), 490, y + 5, { width: 60, align: 'right' });
        y += 18;
      });
    }

    // Totals Box
    y += 15;
    if (y > 680) {
      doc.addPage();
      y = 35;
    }
    doc.rect(320, y, 240, 70).fillAndStroke('#f8fafc', '#cbd5e1');
    doc.fillColor('#1e293b').fontSize(9).font('Helvetica');

    doc.text('Gross Facilitation Fee:', 330, y + 10);
    doc.text(`Rs ${data.grossAmount.toFixed(2)}`, 450, y + 10, { width: 100, align: 'right' });

    const tdsLabel = data.tdsSection ? `TDS (${data.tdsSection}):` : 'TDS Deduction:';
    doc.text(tdsLabel, 330, y + 26);
    doc.text(`- Rs ${data.tdsAmount.toFixed(2)}`, 450, y + 26, { width: 100, align: 'right' });

    doc.font('Helvetica-Bold').fontSize(10);
    doc.text('Net Payable:', 330, y + 46);
    doc.text(`Rs ${data.netAmount.toFixed(2)}`, 450, y + 46, { width: 100, align: 'right' });

    // Signatures
    y += 95;
    doc.font('Helvetica').fontSize(8).fillColor('#64748b');
    doc.text('Prepared by: Accounts Department', 35, y);
    doc.text('Verified by: Referral Coordinator', 220, y);
    doc.text('Approved Authorized Signatory', 410, y);

    doc.end();
  });
}
