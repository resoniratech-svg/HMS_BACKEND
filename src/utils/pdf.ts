// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — pdfkit lacks bundled types; functionality is correct
import PDFDocument from 'pdfkit';
import { prisma } from '../db/prisma';
import type { Invoice, Hospital, Plan } from '@prisma/client';
import { MODULE_CATALOGUE } from '../config/constants';

type InvoiceWithRelations = Invoice & { hospital: Hospital; plan: Plan };

function money(value: unknown): string {
  return Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDate(d: Date | null | undefined): string {
  if (!d) return '';
  return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function numberToIndianWords(amount: number): string {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function convertTwo(n: number): string {
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]} ${ones[n % 10]}`.trim();
  }

  function convertThree(n: number): string {
    const hundred = Math.floor(n / 100);
    const rest = n % 100;
    let res = '';
    if (hundred > 0) res += `${ones[hundred]} Hundred `;
    if (rest > 0) res += convertTwo(rest);
    return res.trim();
  }

  const integerPart = Math.floor(amount);
  const paise = Math.round((amount - integerPart) * 100);
  if (integerPart === 0 && paise === 0) return '(Rupees Zero Only)';

  let num = integerPart;
  let words = '';
  const crore = Math.floor(num / 10000000); num %= 10000000;
  const lakh = Math.floor(num / 100000); num %= 100000;
  const thousand = Math.floor(num / 1000); num %= 1000;
  const hundred = num;

  if (crore > 0) words += `${convertTwo(crore)} Crore `;
  if (lakh > 0) words += `${convertTwo(lakh)} Lakh `;
  if (thousand > 0) words += `${convertTwo(thousand)} Thousand `;
  if (hundred > 0) words += `${convertThree(hundred)} `;

  words = words.trim();
  let result = words ? `Rupees ${words}` : '';
  if (paise > 0) {
    result += `${result ? ' and ' : ''}${convertTwo(paise)} Paise`;
  }
  return `(Rupees ${words} Only)`;
}

function parseBankDetails(raw: unknown): { bankName: string; accountNo: string; ifscCode: string; accountType: string } {
  const str = String(raw || '');
  let bankName = 'HDFC Bank';
  let accountNo = '50200012345678';
  let ifscCode = 'HDFC0001234';
  const accountType = 'Current Account';

  if (str) {
    const accMatch = str.match(/A\/C:?\s*([A-Za-z0-9]+)/i) || str.match(/Account:?\s*([A-Za-z0-9]+)/i);
    const ifscMatch = str.match(/IFSC:?\s*([A-Za-z0-9]+)/i);
    if (accMatch) accountNo = accMatch[1];
    if (ifscMatch) ifscCode = ifscMatch[1];
    const parts = str.split(',');
    if (parts.length > 0 && parts[0].trim() && !parts[0].includes(':')) {
      bankName = parts[0].trim();
    }
  }

  return { bankName, accountNo, ifscCode, accountType };
}

function drawHmsLogo(doc: any, x: number, y: number) {
  doc.save();
  // Cloud outline
  doc.circle(x + 18, y + 16, 12).fillColor('#0284C7').fill();
  doc.circle(x + 30, y + 12, 14).fillColor('#0284C7').fill();
  doc.circle(x + 42, y + 16, 12).fillColor('#0284C7').fill();
  doc.roundedRect(x + 10, y + 16, 40, 16, 6).fillColor('#0284C7').fill();

  // White inner cloud cut
  doc.circle(x + 19, y + 16, 9).fillColor('#FFFFFF').fill();
  doc.circle(x + 30, y + 13, 11).fillColor('#FFFFFF').fill();
  doc.circle(x + 41, y + 16, 9).fillColor('#FFFFFF').fill();
  doc.roundedRect(x + 13, y + 16, 34, 13, 5).fillColor('#FFFFFF').fill();

  // Medical cross inside cloud
  doc.roundedRect(x + 28, y + 10, 4, 14, 1).fillColor('#0284C7').fill();
  doc.roundedRect(x + 23, y + 15, 14, 4, 1).fillColor('#0284C7').fill();

  // "HMS" text
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#0284C7').text('HMS', x, y + 34, { width: 60, align: 'center' });
  doc.font('Helvetica').fontSize(5.5).fillColor('#64748B').text('Global Cloud Solutions', x - 5, y + 46, { width: 70, align: 'center' });
  doc.restore();
}

function drawBadgeIcon(doc: any, x: number, y: number, type: 'bank' | 'note') {
  doc.save();
  doc.circle(x + 11, y + 11, 11).fillColor('#E0F2FE').fill();
  if (type === 'bank') {
    doc.fillColor('#0284C7');
    doc.polygon([x + 5, y + 7], [x + 11, y + 4], [x + 17, y + 7]).fill();
    doc.rect(x + 5, y + 8, 12, 1.2).fill();
    doc.rect(x + 6, y + 10, 2, 5).fill();
    doc.rect(x + 10, y + 10, 2, 5).fill();
    doc.rect(x + 14, y + 10, 2, 5).fill();
    doc.rect(x + 5, y + 15.5, 12, 1.5).fill();
  } else {
    doc.fillColor('#0284C7');
    doc.roundedRect(x + 7, y + 5, 8, 12, 1).fill();
    doc.fillColor('#FFFFFF');
    doc.rect(x + 8.5, y + 7, 5, 1).fill();
    doc.rect(x + 8.5, y + 9.5, 5, 1).fill();
    doc.rect(x + 8.5, y + 12, 3, 1).fill();
  }
  doc.restore();
}

export async function generateInvoicePdf(invoiceId: string): Promise<Buffer> {
  const invoice = await prisma.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
    include: { hospital: true, plan: true },
  }) as InvoiceWithRelations;

  const companySetting = await prisma.platformSetting.findUnique({ where: { key: 'company' } });
  const company = (companySetting?.value ?? {}) as Record<string, unknown>;

  const companyName = String(company.company_name || 'HMS Global Cloud Solutions');
  const companyAddress = String(company.address || 'Tech Park, Hyderabad, India');
  const gstin = String(company.gstin || '36AABCH1234F1Z5');
  const pan = String(company.pan || 'AABCU9603R');

  // Resolved allocated modules
  const rawModules = ((invoice.hospital?.enabledModules as string[]) || (invoice.plan?.modules as string[]) || []);
  const moduleNames = rawModules.map((k) => {
    const mod = MODULE_CATALOGUE.find((m) => m.key === k);
    return mod?.name ?? k.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  });

  const billingCycleTitle = invoice.billingCycle ? invoice.billingCycle.charAt(0).toUpperCase() + invoice.billingCycle.slice(1) : 'Monthly';
  const billingCycleUnit = invoice.billingCycle === 'yearly' ? 'Year' : 'Month';
  const bank = parseBankDetails(company.bank_details);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 36 });
    const buffers: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);

    // ─── 1. Header ────────────────────────────────────────────────────────────
    drawHmsLogo(doc, 36, 26);

    doc.font('Helvetica-Bold').fontSize(14).fillColor('#0F172A').text(companyName, 105, 28);
    doc.font('Helvetica').fontSize(8.5).fillColor('#64748B').text(companyAddress, 105, 46);
    doc.font('Helvetica').fontSize(8).fillColor('#64748B').text(`GSTIN: ${gstin}  |  PAN: ${pan}`, 105, 59);

    doc.font('Helvetica-Bold').fontSize(22).fillColor('#0F172A').text('TAX INVOICE', 350, 24, { align: 'right', width: 209 });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#64748B').text('SUBSCRIPTION SERVICES', 350, 50, { align: 'right', width: 209, characterSpacing: 1.2 });
    doc.rect(525, 65, 34, 2.5).fillColor('#0284C7').fill();

    // ─── 2. Top Info Cards (Side-by-Side) ─────────────────────────────────────
    const cardY = 80;
    const cardW = 255;
    const cardH = 92;

    // Left Card (Bill To)
    doc.roundedRect(36, cardY, cardW, cardH, 4).fillAndStroke('#F8FAFC', '#E2E8F0');
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0284C7').text('Bill To', 46, cardY + 8);
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0F172A').text(invoice.hospital.name, 46, cardY + 20, { width: 235 });
    doc.font('Helvetica').fontSize(8).fillColor('#475569').text(invoice.hospital.legalName || '', 46, cardY + 33, { width: 235 });
    const hospAddr = `${invoice.hospital.addressLine1 || ''}${invoice.hospital.addressLine2 ? ', ' + invoice.hospital.addressLine2 : ''}, ${invoice.hospital.city || ''}, ${invoice.hospital.state || ''} - ${invoice.hospital.pincode || ''}`;
    doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text(hospAddr, 46, cardY + 45, { width: 235 });
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#334155').text(`GSTIN: ${invoice.hospital.gstin || 'N/A'}`, 46, cardY + 74);

    // Right Card (Invoice Metadata)
    doc.roundedRect(304, cardY, cardW, cardH, 4).fillAndStroke('#F8FAFC', '#E2E8F0');
    const metaLabels = [
      ['Invoice No.', `:  ${invoice.invoiceNo}`],
      ['Invoice Date', `:  ${formatDate(invoice.issueDate ?? invoice.createdAt)}`],
      ['Due Date', `:  ${formatDate(invoice.dueDate)}`],
      ['Subscription Period', `:  ${formatDate(invoice.periodFrom)} to ${formatDate(invoice.periodTo)}`],
      ['Payment Terms', ':  Net 30 Days'],
      ['Currency', ':  INR (₹)'],
    ];
    let rowMetaY = cardY + 8;
    for (const [k, v] of metaLabels) {
      doc.font('Helvetica').fontSize(7.5).fillColor('#64748B').text(k, 314, rowMetaY, { width: 95 });
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#1E293B').text(v, 410, rowMetaY, { width: 145 });
      rowMetaY += 13.5;
    }

    // ─── 3. Description Section ───────────────────────────────────────────────
    const descY = 180;
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#0284C7').text('Description', 36, descY);
    doc.rect(36, descY + 11, 55, 1.2).fillColor('#0284C7').fill();
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0F172A').text(`Subscription - ${invoice.plan.name} (${billingCycleTitle})`, 36, descY + 16);
    doc.font('Helvetica').fontSize(8).fillColor('#64748B').text(`Service Period: ${formatDate(invoice.periodFrom)} to ${formatDate(invoice.periodTo)}`, 36, descY + 29);

    // ─── 4. Allocated Modules Card ────────────────────────────────────────────
    const modY = 222;
    doc.roundedRect(36, modY, 523, 40, 4).fillAndStroke('#F0F7FF', '#BAE6FD');
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0369A1').text(`Allocated Modules (${moduleNames.length})`, 46, modY + 6);
    doc.font('Helvetica').fontSize(7.5).fillColor('#334155').text(moduleNames.join(', '), 46, modY + 18, { width: 503, lineGap: 1.5 });

    // ─── 5. Line Items Table ──────────────────────────────────────────────────
    const tblY = 270;
    doc.roundedRect(36, tblY, 523, 20, 2).fillColor('#1E3A8A').fill();
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#FFFFFF');
    doc.text('S.No.', 36, tblY + 6, { width: 35, align: 'center' });
    doc.text('Description', 75, tblY + 6, { width: 220, align: 'left' });
    doc.text('Qty', 295, tblY + 6, { width: 45, align: 'center' });
    doc.text('Unit', 340, tblY + 6, { width: 45, align: 'center' });
    doc.text('Rate (INR)', 385, tblY + 6, { width: 85, align: 'right' });
    doc.text('Amount (INR)', 470, tblY + 6, { width: 84, align: 'right' });

    // Item Row
    const rowY = tblY + 20;
    doc.rect(36, rowY, 523, 28).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
    doc.font('Helvetica').fontSize(8.5).fillColor('#0F172A').text('1', 36, rowY + 9, { width: 35, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A').text(`${invoice.plan.name} Subscription`, 75, rowY + 5);
    doc.font('Helvetica').fontSize(7.5).fillColor('#64748B').text(`Access to ${moduleNames.length} HMS Modules (as listed above)`, 75, rowY + 16);
    doc.font('Helvetica').fontSize(8.5).fillColor('#0F172A').text('1', 295, rowY + 9, { width: 45, align: 'center' });
    doc.font('Helvetica').fontSize(8.5).fillColor('#0F172A').text(billingCycleUnit, 340, rowY + 9, { width: 45, align: 'center' });
    doc.font('Helvetica').fontSize(8.5).fillColor('#0F172A').text(money(invoice.amount), 385, rowY + 9, { width: 85, align: 'right' });
    doc.font('Helvetica').fontSize(8.5).fillColor('#0F172A').text(money(invoice.amount), 470, rowY + 9, { width: 84, align: 'right' });

    // ─── 6. Totals Breakdown Table ────────────────────────────────────────────
    const totX = 304;
    const totW = 255;
    let totY = 325;
    const rowH = 17;

    const totalRows: Array<[string, string]> = [
      ['Subtotal (Amount)', `Rs. ${money(invoice.amount)}`],
      ['Taxable Amount', `Rs. ${money(invoice.taxableAmount)}`],
    ];

    if (Number(invoice.discount) > 0) {
      totalRows.push(['Discount', `-Rs. ${money(invoice.discount)}`]);
    }

    if (Number(invoice.cgst) > 0) {
      totalRows.push([`CGST (${Number(invoice.gstPercent) / 2}%)`, `Rs. ${money(invoice.cgst)}`]);
      totalRows.push([`SGST (${Number(invoice.gstPercent) / 2}%)`, `Rs. ${money(invoice.sgst)}`]);
    } else {
      totalRows.push([`IGST (${invoice.gstPercent}%)`, `Rs. ${money(invoice.igst)}`]);
    }

    for (const [lbl, val] of totalRows) {
      doc.rect(totX, totY, totW, rowH).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
      doc.font('Helvetica').fontSize(8).fillColor('#475569').text(lbl, totX + 10, totY + 5);
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#0F172A').text(val, totX + 100, totY + 5, { width: 145, align: 'right' });
      totY += rowH;
    }

    // Total Highlight Row
    doc.roundedRect(totX, totY, totW, 23, 2).fillAndStroke('#DBEAFE', '#93C5FD');
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#1E3A8A').text('Total Amount (INR)', totX + 10, totY + 6);
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#1E3A8A').text(`Rs. ${money(invoice.total)}`, totX + 100, totY + 6, { width: 145, align: 'right' });
    totY += 27;

    // Amount in words
    doc.font('Helvetica-Oblique').fontSize(7.5).fillColor('#475569').text(numberToIndianWords(Number(invoice.total)), totX - 40, totY, { width: 295, align: 'right' });

    // ─── 7. Bottom Cards (Side-by-Side) ───────────────────────────────────────
    const btmY = 440;
    const btmW = 255;
    const btmH = 88;

    // Left Card (Bank Details)
    doc.roundedRect(36, btmY, btmW, btmH, 4).fillAndStroke('#F8FAFC', '#E2E8F0');
    drawBadgeIcon(doc, 46, btmY + 10, 'bank');
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0284C7').text('Bank Details', 72, btmY + 11);

    const bankRows = [
      ['Bank Name', `:  ${bank.bankName}`],
      ['Account No.', `:  ${bank.accountNo}`],
      ['IFSC Code', `:  ${bank.ifscCode}`],
      ['Account Type', `:  ${bank.accountType}`],
    ];
    let bankRowY = btmY + 28;
    for (const [k, v] of bankRows) {
      doc.font('Helvetica').fontSize(7.5).fillColor('#64748B').text(k, 46, bankRowY, { width: 65 });
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#1E293B').text(v, 115, bankRowY, { width: 165 });
      bankRowY += 13.5;
    }

    // Right Card (Notes)
    doc.roundedRect(304, btmY, btmW, btmH, 4).fillAndStroke('#F8FAFC', '#E2E8F0');
    drawBadgeIcon(doc, 314, btmY + 10, 'note');
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0284C7').text('Notes', 340, btmY + 11);

    const periodMonth = formatDate(invoice.periodFrom).split(' ').slice(1).join(' ');
    const noteLines = [
      `1.  ${invoice.notes || 'Monthly subscription for ' + periodMonth + '.'}`,
      '2.  This is a computer-generated invoice and does not require a signature.',
      '3.  For any queries, please contact our billing team.',
      '4.  Goods and services are subject to applicable taxes under GST.',
    ];
    let noteRowY = btmY + 28;
    for (const nl of noteLines) {
      doc.font('Helvetica').fontSize(7).fillColor('#475569').text(nl, 314, noteRowY, { width: 235 });
      noteRowY += 13.5;
    }

    // ─── 8. Footer ────────────────────────────────────────────────────────────
    const footY = 542;
    doc.rect(36, footY, 523, 0.5).fillColor('#E2E8F0').fill();
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0284C7').text('Thank you for choosing HMS Global Cloud Solutions.', 36, footY + 8, { width: 523, align: 'center' });

    doc.end();
  });
}
