import PDFDocument from 'pdfkit';
import { PDFDocument as PDFLibDoc } from 'pdf-lib';
import { prisma } from '../../../../../db/prisma';

export async function generateClaimPackCover(hospitalId: string, payerCaseId: string): Promise<Buffer> {
  const payerCase = await prisma.payerCase.findFirstOrThrow({
    where: { id: payerCaseId, hospitalId },
    include: {
      hospital: true,
      patient: true,
      encounter: {
        include: {
          currentBed: true,
          charges: true,
          bills: true,
        },
      },
      payerParty: true,
      tpaParty: true,
    },
  });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    const policy = (payerCase.policy as Record<string, any>) || {};
    const claim = (payerCase.claim as Record<string, any>) || {};

    // Header
    doc.fontSize(16).font('Helvetica-Bold').text(payerCase.hospital.name, { align: 'center' });
    doc.fontSize(10).font('Helvetica').text('TPA / INSURANCE CLAIM DOSSIER (CLAIM PACK COVER)', { align: 'center' });
    doc.moveDown(0.5);
    doc.strokeColor('#cccccc').lineWidth(1).moveTo(40, doc.y).lineTo(555, doc.y).stroke();
    doc.moveDown(0.8);

    // Case Information Grid
    doc.fontSize(10).font('Helvetica-Bold').text('CASE IDENTIFICATION');
    doc.font('Helvetica').fontSize(9);
    doc.text(`Claim Dossier No: ${payerCase.caseNo}`);
    doc.text(`Case Type: ${payerCase.caseType.toUpperCase()} | Status: ${payerCase.status.toUpperCase()}`);
    doc.text(`Insurer / Payer: ${payerCase.payerParty.name} (${payerCase.payerParty.code})`);
    if (payerCase.tpaParty) {
      doc.text(`Third Party Administrator (TPA): ${payerCase.tpaParty.name}`);
    }
    doc.text(`Policy No: ${policy.policyNo || 'N/A'} | Member/Card ID: ${policy.memberId || policy.cardId || 'N/A'}`);
    doc.moveDown(0.8);

    // Patient & Encounter Grid
    doc.fontSize(10).font('Helvetica-Bold').text('PATIENT & ADMISSION DETAILS');
    doc.font('Helvetica').fontSize(9);
    doc.text(`Patient: ${payerCase.patient.fullName} (${payerCase.patient.gender}, UHID: ${payerCase.patient.patientNo})`);
    doc.text(`Mobile: ${payerCase.patient.mobile || 'N/A'}`);
    doc.text(`Encounter No: ${payerCase.encounter.encounterNo} (${payerCase.encounter.encounterType.toUpperCase()})`);
    doc.text(`Admitted At: ${payerCase.encounter.createdAt.toLocaleDateString('en-IN')}`);
    if (payerCase.encounter.dischargedAt) {
      doc.text(`Discharged At: ${payerCase.encounter.dischargedAt.toLocaleDateString('en-IN')}`);
    }
    if (payerCase.encounter.currentBed) {
      doc.text(`Bed / Ward: ${payerCase.encounter.currentBed.name} (${payerCase.encounter.currentBed.code})`);
    }
    doc.moveDown(0.8);

    // Financial & Approval Summary
    doc.fontSize(10).font('Helvetica-Bold').text('FINANCIAL & APPROVAL SUMMARY');
    doc.font('Helvetica').fontSize(9);
    doc.text(`Initial Pre-Auth Approved: Rs. ${Number(payerCase.approvedInitial || 0).toFixed(2)}`);
    doc.text(`Current Pre-Auth Approved: Rs. ${Number(payerCase.approvedCurrent || 0).toFixed(2)}`);
    doc.text(`Final Discharge Approved: Rs. ${Number(payerCase.approvedFinal || 0).toFixed(2)}`);
    doc.text(`Estimated Total Cost: Rs. ${Number(payerCase.estimateAmount || 0).toFixed(2)}`);
    if (claim.claimAmount) {
      doc.text(`Total Claimed Amount: Rs. ${Number(claim.claimAmount).toFixed(2)}`);
    }
    doc.moveDown(0.8);

    // Document Checklist Index
    doc.fontSize(10).font('Helvetica-Bold').text('ENCLOSED CLAIM DOCUMENTS CHECKLIST / INDEX');
    doc.font('Helvetica').fontSize(9);
    const checklist = [
      '1. Pre-Authorization Approval Letter & Enhancement Concurrence',
      '2. Government Photo ID & Health Insurance TPA Card Copy',
      '3. Detailed Itemized Final Hospital Bill with Bill Verification Seal',
      '4. Diagnostic Lab & Radiology Investigation Reports with Film Envelopes',
      '5. Pharmacy Dispensation Invoices and Drug Administration Chart',
      '6. Discharge Summary with Clinical History, Operative Notes & Follow-up Advice',
      '7. Doctor Indoor Case Papers & Daily Progress Clinical Notes',
      '8. Payment Receipt for Patient Co-Pay & Non-Payable Deductions',
    ];

    checklist.forEach((item) => {
      doc.text(`[✓] ${item}`);
    });

    doc.moveDown(1.5);
    doc.fontSize(8).font('Helvetica-Oblique').text(
      'This claim pack has been compiled and audited by the Hospital Accounts & Insurance Desk for insurance settlement under IRDAI guidelines.',
      { align: 'center' }
    );

    // Signatures
    doc.moveDown(2);
    const sigY = doc.y;
    doc.fontSize(9).font('Helvetica').text('Prepared by Insurance Desk', 40, sigY);
    doc.text('Audited by Billing Executive', 230, sigY);
    doc.text('Authorized Finance Signatory', 420, sigY);

    doc.end();
  });
}

/**
 * Merges the generated Cover PDF with any attached claim document buffers.
 */
export async function compileClaimPackPdf(
  hospitalId: string,
  payerCaseId: string,
  attachedPdfBuffers: Buffer[] = []
): Promise<Buffer> {
  const coverBuffer = await generateClaimPackCover(hospitalId, payerCaseId);

  // If no additional PDFs to merge, return cover directly
  if (attachedPdfBuffers.length === 0) {
    return coverBuffer;
  }

  // Use pdf-lib to merge
  const mergedPdf = await PDFLibDoc.create();
  const coverDoc = await PDFLibDoc.load(coverBuffer);
  const coverPages = await mergedPdf.copyPages(coverDoc, coverDoc.getPageIndices());
  coverPages.forEach((p) => mergedPdf.addPage(p));

  for (const buf of attachedPdfBuffers) {
    try {
      const doc = await PDFLibDoc.load(buf);
      const pages = await mergedPdf.copyPages(doc, doc.getPageIndices());
      pages.forEach((p) => mergedPdf.addPage(p));
    } catch {
      // Continue if one attachment cannot be parsed
    }
  }

  const mergedBytes = await mergedPdf.save();
  return Buffer.from(mergedBytes);
}
