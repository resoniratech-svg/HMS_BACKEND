import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';
import { renderTemplate, extractVariables, escapeHtml } from '../../utils/templateRenderer';
import { sendMail } from '../../utils/mailer';
import { parsePagination, paginatedResponse } from '../../utils/pagination';
import { RoleTemplateBodySchema } from '../role-templates/role-templates.service';
import { CATALOGUE_SAMPLE_VALUES } from '../../scripts/templateCatalogue';
import type { CreateTemplateInput, UpdateTemplateInput, TemplateFilterInput } from './templates.schemas';

// Sample values for preview rendering
const SAMPLE_VARIABLES: Record<string, Record<string, unknown>> = {
  TEMP_PASSWORD: { name: 'John Doe', temp_password: 'TempPass@1', expiry_time: '30 minutes', login_url: 'https://portal.yourhms.com' },
  PASSWORD_CHANGED: { name: 'John Doe', time: '2026-10-01 14:00 IST', ip: '192.168.1.1' },
  PLATFORM_USER_WELCOME: { name: 'John Doe', email: 'john@example.com', temp_password: 'TempPass@1', login_url: 'https://portal.yourhms.com' },
  HOSPITAL_ADMIN_WELCOME: { admin_name: 'Dr. Smith', hospital_name: 'City Hospital', portal_url: 'https://cityhospital.yourhms.com', email: 'admin@hospital.com', temp_password: 'TempPass@1' },
  INVOICE_ISSUED: { hospital_name: 'City Hospital', invoice_no: 'INV/2026-27/0001', total: '₹11,800.00', due_date: '2026-10-15' },
  PAYMENT_REMINDER: { hospital_name: 'City Hospital', invoice_no: 'INV/2026-27/0001', total: '₹11,800.00', due_date: '2026-10-15', days: '3 days overdue' },
  PAYMENT_RECEIPT: { hospital_name: 'City Hospital', invoice_no: 'INV/2026-27/0001', amount: '₹11,800.00', paid_on: '2026-10-14' },
  HOSPITAL_SUSPENDED: { hospital_name: 'City Hospital', reason: 'Payment overdue', contact: 'support@yourhms.com' },
  TRIAL_ENDING: { hospital_name: 'City Hospital', end_date: '2026-10-15' },
  TICKET_UPDATE: { ticket_no: 'TKT000001', subject: 'Login Issue', status: 'in_progress', message: 'We are working on it.' },
  PASSWORD_RESET_REQUESTED: { admin_name: 'Dr. Smith', admin_email: 'admin@hospital.com', hospital_name: 'City Hospital', hospital_code: 'HSP0001', requested_at: '03/10/2026, 10:30:00 am', review_url: 'https://admin.yourhms.com/password-requests' },
  PASSWORD_RESET_DECLINED: { name: 'Dr. Smith', reason: 'Please call support from your registered number to verify.' },
  PRINT_OPD_PRESCRIPTION: { hospital_name: 'City Care Hospital', hospital_address: 'Road No. 1, Banjara Hills, Hyderabad', uhid: 'UHID-2026-00124', patient_name: 'Rahul Sharma', age_gender: '35Y / Male', doctor_name: 'Dr. Priya Rao', speciality: 'General Medicine', visit_date: '2026-10-05', vitals: 'BP 120/80 mmHg, HR 76 bpm, Temp 98.4 F', diagnosis: 'Acute viral pharyngitis', medicines: 'Tab Paracetamol 650mg TDS x 3 days, Tab Azithromycin 500mg OD x 3 days', lab_orders: 'CBC, Serum Creatinine', advice: 'Warm salt water gargles, adequate hydration', follow_up_date: '2026-10-10' },
  PRINT_IPD_DISCHARGE_SUMMARY: { hospital_name: 'City Care Hospital', uhid: 'UHID-2026-00124', ipd_no: 'IPD-9812', patient_name: 'Rahul Sharma', age_gender: '35Y / Male', admission_date: '2026-10-01', discharge_date: '2026-10-05', treating_doctor: 'Dr. Priya Rao', primary_diagnosis: 'Dengue fever with thrombocytopenia', clinical_summary: 'Patient admitted with high-grade fever, body aches and low platelet count.', hospital_course: 'Treated with IV fluids, platelet monitoring, symptomatic support.', procedures_done: 'Daily serial hemogram, IV line insertion', discharge_condition: 'Hemodynamically stable, platelets > 100,000/uL', discharge_medications: 'Tab Paracetamol 650mg SOS, Multivitamin once daily x 10 days', advice_and_followup: 'Review in OPD on 2026-10-12 or SOS', emergency_contact: '+91 9876543210' },
  PRINT_IPD_ADMISSION_FACE_SHEET: { hospital_name: 'City Care Hospital', ipd_no: 'IPD-9812', uhid: 'UHID-2026-00124', patient_name: 'Rahul Sharma', age_gender: '35Y / Male', admission_date_time: '2026-10-01 10:30 AM', ward_room_bed: 'Ward A - Semi Private - Bed 102', admitting_doctor: 'Dr. Priya Rao', department: 'General Medicine', primary_diagnosis: 'Dengue fever', blood_group: 'B+ve', emergency_contact_name: 'Sunita Sharma', emergency_contact_phone: '+91 9876543210', payer_category: 'Insurance - Star Health', tpa_insurance_details: 'Policy #SH-8823719, Claim Pre-auth #PA-99120', mlc_flag: 'No', allergies: 'Penicillin' },
  PRINT_OPD_BILL: { hospital_name: 'City Care Hospital', hospital_address: 'Banjara Hills, Hyderabad', gstin: '36ABCDE1234F1Z5', cin_reg_no: 'REG-HMS-2026', bill_no: 'OPDB-2026-0042', bill_date: '2026-10-05 11:15 AM', uhid: 'UHID-2026-00124', patient_name: 'Rahul Sharma', doctor_name: 'Dr. Priya Rao', items_table: '<tr><td>1</td><td>General Consultation</td><td>1</td><td>₹500.00</td><td>₹0.00</td><td>₹500.00</td></tr>', subtotal: '500.00', discount: '0.00', gst_amount: '0.00', total_amount: '500.00', payment_mode: 'UPI', transaction_ref: 'UPI-9823749823', cashier_name: 'Sunil Kumar' },
  PRINT_IPD_FINAL_BILL: { hospital_name: 'City Care Hospital', hospital_address: 'Banjara Hills, Hyderabad', gstin: '36ABCDE1234F1Z5', cin_reg_no: 'REG-HMS-2026', bill_no: 'IPDB-2026-0189', bill_date: '2026-10-05 04:00 PM', ipd_no: 'IPD-9812', uhid: 'UHID-2026-00124', patient_name: 'Rahul Sharma', age_gender: '35Y / Male', admission_date: '2026-10-01', discharge_date: '2026-10-05', room_category: 'Semi-Private Room', primary_doctor: 'Dr. Priya Rao', itemized_charges_table: '<tr><td>Room Charges (4 days)</td><td>₹8,000.00</td></tr><tr><td>Nursing Charges</td><td>₹2,000.00</td></tr><tr><td>Doctor Visits</td><td>₹3,000.00</td></tr><tr><td>Pharmacy</td><td>₹4,500.00</td></tr><tr><td>Lab Tests</td><td>₹3,200.00</td></tr>', gross_amount: '20,700.00', discount_amount: '700.00', taxable_amount: '20,000.00', gst_amount: '0.00', net_amount: '20,000.00', advance_paid: '5,000.00', insurance_approved: '15,000.00', balance_payable: '0.00', payment_summary: 'Advance via UPI: ₹5,000.00, TPA Cashless: ₹15,000.00', authorized_signatory: 'Finance Executive' },
  PRINT_LAB_REPORT: { hospital_name: 'City Care Hospital', lab_accreditation_text: 'NABL Accredited Laboratory - ISO 15189:2012', lab_no: 'LAB-2026-08912', uhid: 'UHID-2026-00124', patient_name: 'Rahul Sharma', age_gender: '35Y / Male', referring_doctor: 'Dr. Priya Rao', sample_collection_time: '2026-10-05 08:30 AM', report_time: '2026-10-05 11:00 AM', test_name: 'Complete Blood Count (CBC)', test_results_table: '<tr><td>Hemoglobin</td><td>14.2</td><td>g/dL</td><td>13.0 - 17.0</td><td>NORMAL</td></tr><tr><td>Platelet Count</td><td>125,000</td><td>/cumm</td><td>150,000 - 450,000</td><td>LOW</td></tr>', clinical_notes: 'Mild thrombocytopenia noted.', pathologist_name: 'Dr. Ananya Sen, MD (Pathology)' },
  PRINT_PATIENT_WRISTBAND: { hospital_name: 'City Care Hospital', patient_name: 'Rahul Sharma', uhid: 'UHID-2026-00124', ipd_no: 'IPD-9812', age_gender: '35Y/M', blood_group: 'B+ve', barcode_placeholder: '|||||||||||||||||||||||||||', admission_date: '01/10/2026', doctor_name: 'Dr. Priya Rao' },
  PRINT_BED_TAG: { hospital_name: 'City Care Hospital', ward_name: 'Male Medical Ward', bed_no: 'Bed-104', patient_name: 'Rahul Sharma', uhid: 'UHID-2026-00124', ipd_no: 'IPD-9812', age_gender: '35Y / M', blood_group: 'B+ve', doctor_name: 'Dr. Priya Rao', admission_date: '01/10/2026', diet_type: 'Diabetic Soft Diet', isolation_precaution: 'Standard', fall_risk: 'Low Risk' },
  NOTIF_CRITICAL_LAB_VALUE: { patient_name: 'Rahul Sharma', uhid: 'UHID-2026-00124', test_name: 'Serum Potassium', result_value: '6.8 mmol/L', normal_range: '3.5 - 5.0 mmol/L', ward_bed: 'Ward A Bed 102' },
  NOTIF_NEW_ADMISSION_WARD: { ward_name: 'Male Medical Ward', bed_no: 'Bed-104', patient_name: 'Rahul Sharma', uhid: 'UHID-2026-00124', admitting_doctor: 'Dr. Priya Rao' },
  NOTIF_DOCTOR_ORDER_PLACED: { ward_bed: 'Ward A Bed 102', patient_name: 'Rahul Sharma', doctor_name: 'Dr. Priya Rao', order_type: 'Stat Medication Order' },
  NOTIF_BILL_DISCOUNT_REQUESTED: { bill_no: 'OPDB-2026-0042', patient_name: 'Rahul Sharma', discount_amount: '₹500.00', discount_percent: '10%', requested_by: 'Cashier Sunil' },
  NOTIF_INCIDENT_ESCALATED: { incident_type: 'Medication Delay', location: 'Ward A', patient_name: 'Rahul Sharma', severity: 'High', reported_by: 'Staff Nurse Kavita' },
};

type TemplateFields = { type: string; subject?: string | null; body: string; variables?: string[]; dltTemplateId?: string | null };

// Per-type rules (spec 9.1, 9.3). Returns the variables list to store.
function checkTemplate(t: TemplateFields): string[] {
  const bad = (message: string) => Object.assign(new Error(message), { status: 400, code: 'VALIDATION_ERROR' });
  if (t.type === 'email' && !t.subject) throw bad('Subject is required for email templates');
  if (t.type !== 'email' && t.subject) throw bad('Only email templates have a subject');
  if (t.type === 'sms' && !t.dltTemplateId) throw bad('DLT template ID is required for SMS templates');
  if (t.type === 'whatsapp' && !t.dltTemplateId) throw bad("The provider's template name is required for WhatsApp templates (sent as dltTemplateId)");
  if (t.type === 'role') {
    // Section 2 body: { roleCode, parentRoleCode, name, description, requiredModules[], permissions, shiftBased, handoverRequired }
    let parsed: unknown;
    try {
      parsed = JSON.parse(t.body);
    } catch {
      throw bad('Role template body must be a JSON object of permissions');
    }
    const res = RoleTemplateBodySchema.safeParse(parsed);
    if (!res.success) {
      const first = res.error.issues[0];
      throw bad(`Invalid role template: ${first.path.join('.') || 'body'} ${first.message}`);
    }
    return [];
  }

  // Variables are validated against the subject and body
  const used = extractVariables(`${t.subject ?? ''}\n${t.body}`);
  if (!t.variables) return used;
  const undeclared = used.filter((v) => !t.variables!.includes(v));
  if (undeclared.length) throw bad(`Variables used but not declared: ${undeclared.join(', ')}`);
  return t.variables;
}

function safeJson(text: string): unknown {
  try { return JSON.parse(text); } catch { return null; }
}

// Per-template samples first, then the shared section 7 samples (lists for table rows, empty
// values so optional sections can be seen hidden), then a [name] placeholder
function sampleValuesFor(code: string, variables: string[]): Record<string, unknown> {
  const known = { ...CATALOGUE_SAMPLE_VALUES, ...(SAMPLE_VARIABLES[code] ?? {}) };
  return Object.fromEntries(variables.map((v) => [v, v in known ? known[v] : `[${v}]`]));
}

export async function listTemplates(query: TemplateFilterInput) {
  const { skip, take, page, limit } = parsePagination(query);
  const where: Record<string, unknown> = {};

  if (query.type) where.type = query.type;
  if (query.status) where.status = query.status;
  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { code: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const [templates, total] = await Promise.all([
    prisma.template.findMany({ where, skip, take, orderBy: { updatedAt: 'desc' } }),
    prisma.template.count({ where }),
  ]);

  return paginatedResponse(templates, total, page, limit);
}

export async function getTemplate(id: string) {
  const t = await prisma.template.findUnique({ where: { id } });
  if (!t) throw Object.assign(new Error('Template not found'), { status: 404, code: 'NOT_FOUND' });
  return t;
}

export async function createTemplate(data: CreateTemplateInput, actorId: string) {
  const existing = await prisma.template.findFirst({ where: { code: data.code, hospitalId: null } });
  if (existing) throw Object.assign(new Error('Template code already in use'), { status: 409, code: 'CONFLICT' });

  const variables = checkTemplate(data);

  const template = await prisma.template.create({
    data: {
      type: data.type, code: data.code.toUpperCase(), name: data.name,
      subject: data.subject, body: data.body, variables,
      dltTemplateId: data.dltTemplateId, status: data.status,
      createdBy: actorId, updatedBy: actorId,
    },
  });

  await audit({ userId: actorId, action: 'template.create', module: 'templates', entityId: template.id, newValues: { code: template.code } });
  return template;
}

export async function updateTemplate(id: string, data: UpdateTemplateInput, actorId: string) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) throw Object.assign(new Error('Template not found'), { status: 404, code: 'NOT_FOUND' });

  if (template.isSystem && data.status === 'inactive') {
    throw Object.assign(new Error('System templates cannot be deactivated'), { status: 422, code: 'SYSTEM_TEMPLATE' });
  }

  const merged = {
    type: template.type,
    subject: data.subject !== undefined ? data.subject : template.subject,
    body: data.body ?? template.body,
    dltTemplateId: data.dltTemplateId !== undefined ? data.dltTemplateId : template.dltTemplateId,
    variables: data.variables ?? (data.body || data.subject !== undefined ? undefined : template.variables),
  };
  const variables = checkTemplate(merged);
  // System emails are filled by the code with a fixed set of values; the body may only use those
  if (template.isSystem) {
    const unknown = variables.filter((v) => !template.variables.includes(v));
    if (unknown.length) {
      throw Object.assign(new Error(`This system template can only use: ${template.variables.join(', ')}`), { status: 400, code: 'VALIDATION_ERROR' });
    }
  }

  // Role templates: roleCode and parent stay fixed on system rows; every body change is a new version
  let body = data.body;
  if (template.type === 'role' && body) {
    const before = RoleTemplateBodySchema.safeParse(safeJson(template.body));
    const next = RoleTemplateBodySchema.parse(JSON.parse(body));
    if (template.isSystem && before.success
      && (next.roleCode !== before.data.roleCode || next.parentRoleCode !== before.data.parentRoleCode)) {
      throw Object.assign(new Error('roleCode and parentRoleCode of a system role template cannot be changed'), { status: 400, code: 'VALIDATION_ERROR' });
    }
    body = JSON.stringify({ ...next, version: (before.success ? before.data.version : 0) + 1 });
  }

  const updated = await prisma.template.update({
    where: { id },
    data: {
      ...(data.name && { name: data.name }),
      ...(data.subject !== undefined && { subject: data.subject }),
      ...(body && { body }),
      variables: template.isSystem ? template.variables : variables,
      ...(data.dltTemplateId !== undefined && { dltTemplateId: data.dltTemplateId }),
      ...(data.status && { status: data.status }),
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId, action: 'template.update', module: 'templates', entityId: id,
    oldValues: { name: template.name, subject: template.subject, body: template.body, status: template.status },
    newValues: data as Record<string, unknown>,
  });
  return updated;
}

export async function previewTemplate(id: string, sampleValues?: Record<string, string>) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) throw Object.assign(new Error('Template not found'), { status: 404, code: 'NOT_FOUND' });

  const vars = { ...sampleValuesFor(template.code, template.variables), ...(sampleValues ?? {}) };
  const isHtml = template.type === 'email' || template.type === 'print';
  const rendered = {
    subject: template.subject ? renderTemplate(template.subject, vars) : undefined,
    body: renderTemplate(template.body, vars, { escape: isHtml }),
    sampleValues: vars,
  };

  return rendered;
}

// "Send test" goes to the logged-in user's email (spec 9.3, section 7). Email is sent as is; print is
// sent as the rendered page; SMS and WhatsApp are sent as the rendered message text, since no SMS
// or WhatsApp sending provider is wired into this backend. in_app templates are preview only.
export async function sendTestEmail(id: string, toEmail: string) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) throw Object.assign(new Error('Template not found'), { status: 404, code: 'NOT_FOUND' });
  if (template.type === 'in_app' || template.type === 'role') {
    throw Object.assign(new Error(`${template.type} templates can be previewed but not sent`), { status: 400, code: 'PREVIEW_ONLY' });
  }

  const vars = sampleValuesFor(template.code, template.variables);
  let subject: string;
  let html: string;
  if (template.type === 'email') {
    subject = renderTemplate(template.subject ?? 'Test', vars);
    html = renderTemplate(template.body, vars, { escape: true });
  } else if (template.type === 'print') {
    subject = `${template.name} (print preview)`;
    html = renderTemplate(template.body, vars, { escape: true });
  } else {
    subject = `${template.name} (${template.type.toUpperCase()} text)`;
    const text = renderTemplate(template.body, vars);
    html = `<p>${template.type.toUpperCase()} template ${template.code}${template.dltTemplateId ? ` (template id ${template.dltTemplateId})` : ''}, ${text.length} characters:</p><pre style="white-space:pre-wrap;font-family:inherit">${escapeHtml(text)}</pre>`;
  }

  const sent = await sendMail({ to: toEmail, subject: `[TEST] ${subject}`, html });
  if (!sent) throw Object.assign(new Error('The test email could not be sent. Check the SMTP settings.'), { status: 502, code: 'EMAIL_FAILED' });
  return { sentTo: toEmail, channel: template.type === 'email' ? 'email' : `email (${template.type} sample)` };
}

export async function duplicateTemplate(id: string, actorId: string) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) throw Object.assign(new Error('Template not found'), { status: 404, code: 'NOT_FOUND' });

  // Unique code and a name within 120 characters: CODE_COPY, CODE_COPY2, …
  let n = 1;
  let newCode = `${template.code.slice(0, 44)}_COPY`;
  while (await prisma.template.findFirst({ where: { code: newCode, hospitalId: null }, select: { id: true } })) {
    n++;
    newCode = `${template.code.slice(0, 44)}_COPY${n}`;
  }
  const newName = `Copy of ${template.name}`.slice(0, 120);

  const newTemplate = await prisma.template.create({
    data: {
      type: template.type, code: newCode, name: newName,
      subject: template.subject, body: template.body, variables: template.variables,
      dltTemplateId: template.dltTemplateId, status: 'inactive',
      isSystem: false, createdBy: actorId, updatedBy: actorId,
    },
  });

  await audit({ userId: actorId, action: 'template.duplicate', module: 'templates', entityId: newTemplate.id, newValues: { sourceId: id } });
  return newTemplate;
}

export async function updateTemplateStatus(id: string, status: 'active' | 'inactive', actorId: string) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) throw Object.assign(new Error('Template not found'), { status: 404, code: 'NOT_FOUND' });
  if (template.isSystem && status === 'inactive') {
    throw Object.assign(new Error('System templates cannot be deactivated'), { status: 422, code: 'SYSTEM_TEMPLATE' });
  }
  await prisma.template.update({ where: { id }, data: { status, updatedBy: actorId } });
  await audit({ userId: actorId, action: `template.${status}`, module: 'templates', entityId: id, oldValues: { status: template.status }, newValues: { status } });
}
