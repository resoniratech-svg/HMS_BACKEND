// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — pdfkit lacks bundled types in this environment
import PDFDocument from 'pdfkit';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { hasValidClinicalRegistration } from '../../common/hospitalAuthorize';
import { verifyPcpndtAuthorization } from '../common/radiologyAccess';
import { validateNoFoetalSexDisclosure } from '../common/foetalSexGuard';
import {
  DraftFormFInput,
  PatientDeclarationInput,
  DoctorDeclarationInput,
  PcpndtRegisterQuery,
} from './obstetric.schemas';

function httpError(status: number, code: string, message: string) {
  const err: any = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

/**
 * Validates declaration texts while permitting standard statutory non-disclosure phrasing
 * (e.g. "I do not want to know the sex of my child", "neither detected nor disclosed the sex of the foetus").
 */
function validateDeclarationNoSexDisclosure(text?: string | null): void {
  if (!text) return;
  const stripped = text
    .replace(/\b(do\s+not|did\s+not|neither|not|have\s+not\s+been)\s+.*?\b(sex|gender)\s+of\s+(the\s+|my\s+)?(fetus|foetus|child|baby)\b/gi, '')
    .replace(/\b(neither|not)\s+(detected|disclosed)(\s+nor\s+(detected|disclosed))?\s+(the\s+)?(foetal|fetal)?\s*(sex|gender)\b/gi, '');
  validateNoFoetalSexDisclosure(stripped);
}

export class ObstetricService {
  /**
   * Retrieves Form F for a study.
   */
  static async getFormF(hospitalId: string, idOrStudyId: string) {
    const form = await prisma.obstetricForm.findFirst({
      where: {
        hospitalId,
        OR: [{ studyId: idOrStudyId }, { id: idOrStudyId }],
      },
      include: {
        patient: {
          select: { id: true, patientNo: true, fullName: true, dob: true, gender: true },
        },
        study: {
          select: { id: true, accessionNo: true, procedureCode: true, procedureName: true, scheduledStart: true },
        },
        completedUser: {
          select: { id: true, name: true },
        },
      },
    });

    if (!form) {
      throw httpError(404, 'NOT_FOUND', 'Obstetric Form F not found for this study');
    }

    return form;
  }

  /**
   * Drafts or updates statutory Form F.
   */
  static async draftFormF(
    hospitalId: string,
    idOrStudyId: string,
    userId: string,
    input: DraftFormFInput
  ) {
    let study = await prisma.imagingStudy.findFirst({
      where: { id: idOrStudyId, hospitalId },
      include: { patient: true },
    });

    if (!study) {
      const existing = await prisma.obstetricForm.findFirst({
        where: { id: idOrStudyId, hospitalId },
        include: { study: { include: { patient: true } } },
      });
      if (existing) {
        study = existing.study;
      }
    }

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    const studyId = study.id;

    // Zero-tolerance foetal sex guard on indication & clinical text
    validateNoFoetalSexDisclosure(input.indication);
    if (input.spouse_name) validateNoFoetalSexDisclosure(input.spouse_name);
    if (input.referring_doctor_name) validateNoFoetalSexDisclosure(input.referring_doctor_name);
    if (input.referring_doctor_address) validateNoFoetalSexDisclosure(input.referring_doctor_address);

    const machineCode = study.machineCode || 'USG-MACHINE-01';

    // Verify machine licensing
    await verifyPcpndtAuthorization(hospitalId, machineCode, userId);

    const existingForm = await prisma.obstetricForm.findFirst({
      where: { studyId, hospitalId },
    });

    if (existingForm) {
      const updated = await prisma.obstetricForm.update({
        where: { id: existingForm.id },
        data: {
          machineCode,
          formData: input as any,
        },
      });

      await audit({
        userId,
        hospitalId,
        action: 'radiology.form_f_updated',
        module: 'radiology',
        entityId: updated.id,
        newValues: { register_no: updated.registerNo },
      });

      return updated;
    }

    const registerNo = await getNextSequenceNumber(hospitalId, 'pcpndt_register');

    const newForm = await prisma.obstetricForm.create({
      data: {
        hospitalId,
        registerNo,
        studyId,
        patientId: study.patientId,
        machineCode,
        formData: input as any,
        status: 'draft',
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.form_f_drafted',
      module: 'radiology',
      entityId: newForm.id,
      newValues: { register_no: registerNo, study_id: studyId },
    });

    return newForm;
  }

  /**
   * Signs Patient Declaration (Section D of Form F):
   * "I, [patient], declare that I do not want to know the sex of my child..."
   */
  static async signPatientDeclaration(
    hospitalId: string,
    idOrStudyId: string,
    userId: string,
    input: PatientDeclarationInput
  ) {
    const form = await prisma.obstetricForm.findFirst({
      where: {
        hospitalId,
        OR: [{ studyId: idOrStudyId }, { id: idOrStudyId }],
      },
    });

    if (!form) {
      throw httpError(404, 'NOT_FOUND', 'Obstetric Form F not found. Please draft the form first.');
    }

    validateDeclarationNoSexDisclosure(input.consent_text);
    if (input.witness_name) validateNoFoetalSexDisclosure(input.witness_name);

    const now = new Date();
    const patientDecl = {
      ...input,
      signed_at: now.toISOString(),
      signed_by_user_id: userId,
    };

    const isComplete = form.doctorDeclaration !== null;

    const updated = await prisma.obstetricForm.update({
      where: { id: form.id },
      data: {
        patientDeclaration: patientDecl as any,
        status: isComplete ? 'completed' : form.status,
        completedAt: isComplete ? now : form.completedAt,
        completedBy: isComplete ? userId : form.completedBy,
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.form_f_patient_declared',
      module: 'radiology',
      entityId: form.id,
      newValues: { register_no: form.registerNo, is_complete: isComplete },
    });

    return updated;
  }

  /**
   * Signs Doctor Declaration (Section E of Form F):
   * "I, Dr. [doctor], declare that in conducting the ultrasonography, I have neither detected nor disclosed the sex of the foetus..."
   */
  static async signDoctorDeclaration(
    hospitalId: string,
    idOrStudyId: string,
    userId: string,
    input: DoctorDeclarationInput
  ) {
    const form = await prisma.obstetricForm.findFirst({
      where: {
        hospitalId,
        OR: [{ studyId: idOrStudyId }, { id: idOrStudyId }],
      },
      include: { study: true },
    });

    if (!form) {
      throw httpError(404, 'NOT_FOUND', 'Obstetric Form F not found. Please draft the form first.');
    }

    validateDeclarationNoSexDisclosure(input.declaration_text);

    // 1. Verify statutory registration credential
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { profile: true, name: true },
    });
    if (!hasValidClinicalRegistration(user?.profile as any)) {
      throw httpError(
        403,
        'CREDENTIAL_INVALID',
        'Valid statutory medical council registration number with future expiry is required to sign Form F declaration'
      );
    }

    // 2. Verify radiologist PC-PNDT authorization & machine licence
    await verifyPcpndtAuthorization(hospitalId, form.machineCode, userId);

    const now = new Date();
    const doctorDecl = {
      ...input,
      doctor_user_id: userId,
      doctor_name: user?.name || undefined,
      signed_at: now.toISOString(),
    };

    const isComplete = form.patientDeclaration !== null;

    const updated = await prisma.obstetricForm.update({
      where: { id: form.id },
      data: {
        doctorDeclaration: doctorDecl as any,
        status: isComplete ? 'completed' : form.status,
        completedAt: isComplete ? now : form.completedAt,
        completedBy: isComplete ? userId : form.completedBy,
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.form_f_doctor_declared',
      module: 'radiology',
      entityId: form.id,
      newValues: { register_no: form.registerNo, is_complete: isComplete },
    });

    return updated;
  }

  /**
   * Generates statutory Form F PDF.
   */
  static async generateFormFPdf(hospitalId: string, idOrStudyId: string): Promise<Buffer> {
    const form = await prisma.obstetricForm.findFirst({
      where: {
        hospitalId,
        OR: [{ studyId: idOrStudyId }, { id: idOrStudyId }],
      },
      include: {
        patient: true,
        study: true,
        hospital: true,
      },
    });

    if (!form) {
      throw httpError(404, 'NOT_FOUND', 'Obstetric Form F not found');
    }

    const formData = (form.formData as any) || {};
    const patientDecl = (form.patientDeclaration as any) || {};
    const doctorDecl = (form.doctorDeclaration as any) || {};

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 36 });
      const buffers: Buffer[] = [];

      doc.on('data', buffers.push.bind(buffers));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', reject);

      // Title & Statutory Notice
      doc.fontSize(13).font('Helvetica-Bold').text('FORM F', { align: 'center' });
      doc.fontSize(9).font('Helvetica').text('[See Proviso to Section 4(3), Rule 9(4) and Rule 10(1A)]', { align: 'center' });
      doc.text('FORM FOR MAINTENANCE OF RECORD IN RESPECT OF PREGNANT WOMAN BY GENETIC CLINIC / ULTRASOUND CLINIC / IMAGING CENTRE', { align: 'center' });
      doc.moveDown(0.5);

      doc.fontSize(10).font('Helvetica-Bold').text(`Register No: ${form.registerNo}`, { continued: true });
      doc.text(`   |   Date: ${form.createdAt.toISOString().split('T')[0]}`, { align: 'right' });
      doc.moveDown(0.5);

      // Section A: Patient Information
      doc.fontSize(11).font('Helvetica-Bold').text('SECTION A: Patient Information');
      doc.fontSize(9).font('Helvetica');
      doc.text(`1. Patient Name: ${form.patient.fullName}`);
      doc.text(`2. Age: ${form.patient.dob ? Math.floor((Date.now() - new Date(form.patient.dob).getTime()) / (365.25 * 24 * 3600 * 1000)) : 'N/A'} yrs`);
      doc.text(`3. Spouse / Father Name: ${formData.spouse_name || 'N/A'}`);
      doc.text(`4. Full Address: ${formData.address || 'N/A'}`);
      doc.text(`5. Contact / Mobile: ${formData.mobile || form.patient.mobile || 'N/A'}`);
      doc.text(`6. Obstetric History: Gravida ${formData.gravida || 1}, Para ${formData.para || 0}`);

      const children = Array.isArray(formData.living_children) ? formData.living_children : [];
      const childrenText = children.length > 0
        ? children.map((c: any) => `${c.sex} (${c.age} yrs)`).join(', ')
        : 'None';
      doc.text(`7. Number of Living Children: ${children.length} [ ${childrenText} ]`);
      doc.text(`8. Last Menstrual Period (LMP): ${formData.lmp || 'N/A'} | Gestational Age: ${formData.gestational_age_weeks || 'N/A'} weeks`);
      doc.moveDown(0.5);

      // Section B: Machine Particulars
      doc.fontSize(11).font('Helvetica-Bold').text('SECTION B: Facility & Equipment Particulars');
      doc.fontSize(9).font('Helvetica');
      doc.text(`1. Hospital / Clinic: ${form.hospital.name}`);
      doc.text(`2. Ultrasound Machine Code: ${form.machineCode}`);
      doc.text(`3. Referring Doctor: ${formData.referring_doctor_name || 'Self / Hospital OPD'}`);
      doc.moveDown(0.5);

      // Section C: Indication for Scan
      doc.fontSize(11).font('Helvetica-Bold').text('SECTION C: Clinical Indication');
      doc.fontSize(9).font('Helvetica');
      doc.text(`Indication for Ultrasonography: ${formData.indication || 'Obstetric evaluation'}`);
      doc.text(`Invasive Procedure: ${formData.invasive_procedure || 'None'}`);
      doc.moveDown(0.5);

      // Section D: Patient Declaration
      doc.fontSize(11).font('Helvetica-Bold').text('SECTION D: Patient Declaration');
      doc.fontSize(8.5).font('Helvetica-Oblique');
      doc.text(
        patientDecl.consent_text ||
        'I declare that by undergoing ultrasonography / image scan, I do not want to know the sex of my child and have not been determined or communicated the sex of my child in any manner.'
      );
      doc.font('Helvetica').text(`Signature / Confirmation: ${patientDecl.signed_at ? `Signed digitally on ${patientDecl.signed_at}` : 'Pending signature'}`);
      doc.moveDown(0.5);

      // Section E: Doctor Declaration
      doc.fontSize(11).font('Helvetica-Bold').text('SECTION E: Doctor Declaration');
      doc.fontSize(8.5).font('Helvetica-Oblique');
      doc.text(
        doctorDecl.declaration_text ||
        'I declare that in conducting the ultrasonography / image scan, I have neither detected nor disclosed the sex of the foetus to anyone in any manner.'
      );
      doc.font('Helvetica').text(`Doctor Signature: ${doctorDecl.signed_at ? `Signed on ${doctorDecl.signed_at}` : 'Pending doctor declaration'}`);
      doc.text(`Medical Council Registration No: ${doctorDecl.registration_no || 'N/A'}`);

      doc.end();
    });
  }

  /**
   * Retrieves the statutory monthly PC-PNDT register.
   */
  static async getPcpndtRegister(hospitalId: string, query: PcpndtRegisterQuery) {
    const startDate = new Date(`${query.month}-01T00:00:00.000Z`);
    const year = Number(query.month.split('-')[0]);
    const month = Number(query.month.split('-')[1]);
    const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

    const where: any = {
      hospitalId,
      createdAt: { gte: startDate, lte: endDate },
    };

    if (query.machine) {
      where.machineCode = query.machine;
    }

    const forms = await prisma.obstetricForm.findMany({
      where,
      include: {
        patient: {
          select: { id: true, patientNo: true, fullName: true, dob: true, mobile: true },
        },
        study: {
          select: { id: true, accessionNo: true, procedureCode: true, procedureName: true, scheduledStart: true },
        },
        completedUser: {
          select: { id: true, name: true },
        },
      },
      orderBy: { registerNo: 'asc' },
    });

    return forms.map((f, idx) => {
      const formData = (f.formData as any) || {};
      const patientDecl = (f.patientDeclaration as any) || {};
      const doctorDecl = (f.doctorDeclaration as any) || {};

      return {
        serial_no: idx + 1,
        register_no: f.registerNo,
        date: f.createdAt.toISOString().split('T')[0],
        time: f.createdAt.toISOString().split('T')[1].substring(0, 5),
        patient_name: f.patient.fullName,
        patient_id: f.patient.patientNo,
        spouse_name: formData.spouse_name || '',
        address: formData.address || '',
        mobile: formData.mobile || f.patient.mobile || '',
        gravida: formData.gravida || 1,
        para: formData.para || 0,
        living_children: formData.living_children || [],
        gestational_age_weeks: formData.gestational_age_weeks || null,
        indication: formData.indication || '',
        machine_code: f.machineCode,
        doctor_name: f.completedUser?.name || doctorDecl.doctor_name || '',
        doctor_reg_no: doctorDecl.registration_no || '',
        patient_declaration_signed: !!patientDecl.signed_at,
        doctor_declaration_signed: !!doctorDecl.signed_at,
        status: f.status,
      };
    });
  }

  /**
   * Exports monthly PC-PNDT register as PDF.
   */
  static async exportPcpndtRegisterPdf(hospitalId: string, query: PcpndtRegisterQuery): Promise<Buffer> {
    const records = await this.getPcpndtRegister(hospitalId, query);
    const hospital = await prisma.hospital.findUnique({ where: { id: hospitalId } });

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 25 });
      const buffers: Buffer[] = [];

      doc.on('data', buffers.push.bind(buffers));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', reject);

      doc.fontSize(12).font('Helvetica-Bold').text(`PC-PNDT STATUTORY MONTHLY REGISTER — ${query.month}`, { align: 'center' });
      doc.fontSize(9).font('Helvetica').text(`Hospital: ${hospital?.name || ''} | Generated At: ${new Date().toISOString()}`, { align: 'center' });
      doc.moveDown(0.5);

      // Render table rows
      doc.fontSize(8).font('Helvetica-Bold');
      doc.text('Sr.  | Reg No       | Date       | Patient Name          | Spouse Name         | Age/LMP   | Indication               | Machine   | Status', 25, doc.y);
      doc.moveDown(0.3);
      doc.font('Helvetica').fontSize(7.5);

      for (const row of records) {
        if (doc.y > 540) doc.addPage();
        const line = `${String(row.serial_no).padEnd(4)} | ${row.register_no.padEnd(12)} | ${row.date} | ${row.patient_name.substring(0, 20).padEnd(20)} | ${row.spouse_name.substring(0, 18).padEnd(18)} | ${row.gestational_age_weeks ? `${row.gestational_age_weeks}w` : 'N/A'} | ${row.indication.substring(0, 24).padEnd(24)} | ${row.machine_code.padEnd(9)} | ${row.status}`;
        doc.text(line, 25, doc.y);
        doc.moveDown(0.2);
      }

      doc.end();
    });
  }

  /**
   * Exports monthly PC-PNDT register as CSV string.
   */
  static async exportPcpndtRegisterCsv(hospitalId: string, query: PcpndtRegisterQuery): Promise<string> {
    const records = await this.getPcpndtRegister(hospitalId, query);
    const headers = [
      'Sr No',
      'Register No',
      'Date',
      'Time',
      'Patient Name',
      'Patient ID',
      'Spouse / Father Name',
      'Address',
      'Mobile',
      'Gravida',
      'Para',
      'Living Children',
      'Gestational Age (weeks)',
      'Clinical Indication',
      'Machine Code',
      'Doctor Name',
      'Doctor Reg No',
      'Patient Declared',
      'Doctor Declared',
      'Status',
    ];

    const rows = records.map((r) => [
      r.serial_no,
      `"${r.register_no}"`,
      r.date,
      r.time,
      `"${(r.patient_name || '').replace(/"/g, '""')}"`,
      `"${r.patient_id}"`,
      `"${(r.spouse_name || '').replace(/"/g, '""')}"`,
      `"${(r.address || '').replace(/"/g, '""')}"`,
      `"${r.mobile || ''}"`,
      r.gravida,
      r.para,
      `"${(r.living_children || []).map((c: any) => `${c.sex}(${c.age})`).join(';')}"`,
      r.gestational_age_weeks ?? '',
      `"${(r.indication || '').replace(/"/g, '""')}"`,
      `"${r.machine_code}"`,
      `"${(r.doctor_name || '').replace(/"/g, '""')}"`,
      `"${r.doctor_reg_no || ''}"`,
      r.patient_declaration_signed ? 'YES' : 'NO',
      r.doctor_declaration_signed ? 'YES' : 'NO',
      r.status,
    ]);

    return [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
  }
}
