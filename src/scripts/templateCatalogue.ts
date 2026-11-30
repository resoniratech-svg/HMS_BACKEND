// Section 7: print, notification and in_app templates shipped with the 13-role model.
// Seeded as system templates (editable, never deletable or deactivatable) by
// seedPrintAndNotificationTemplates. Variables are taken from the {{…}} used in each body.

export interface CatalogueTemplate {
  code: string;
  name: string;
  type: 'print' | 'email' | 'sms' | 'whatsapp' | 'in_app';
  subject?: string;
  body: string;
  dltTemplateId?: string;
}

// ─── Print layout ────────────────────────────────────────────────────────────
// Two print modes: plain paper (header + body + footer) and pre-printed letterhead (body only, with
// the hospital's top/bottom margins). The hospital portal sets `preprinted` from hospitals.config.print.
const printLayout = (title: string, body: string) => `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>${title}</title>
<style>
  @page { size: A4; margin: {{^preprinted}}12mm 12mm 12mm 12mm{{/preprinted}}{{#preprinted}}{{top_margin_mm}}mm 12mm {{bottom_margin_mm}}mm 12mm{{/preprinted}}; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 12px; color: #222; margin: 0; position: relative; }
  .hdr { display: flex; align-items: center; gap: 12px; border-bottom: 2px solid #1f4e79; padding-bottom: 8px; margin-bottom: 10px; }
  .hdr img { height: 56px; }
  .hname { font-size: 20px; font-weight: bold; color: #1f4e79; }
  .muted { color: #555; font-size: 11px; }
  .doctors { display: flex; gap: 24px; flex-wrap: wrap; margin: 6px 0 10px; }
  .box { border: 1px solid #bbb; border-radius: 4px; padding: 6px 8px; margin-bottom: 10px; display: grid; grid-template-columns: 1fr 1fr; gap: 3px 16px; }
  h3 { font-size: 13px; color: #1f4e79; border-bottom: 1px solid #ddd; margin: 12px 0 6px; padding-bottom: 2px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
  th, td { border: 1px solid #ccc; padding: 4px 6px; text-align: left; vertical-align: top; }
  th { background: #f2f5f9; }
  .sign { margin-top: 36px; text-align: right; }
  .ftr { margin-top: 24px; border-top: 1px solid #bbb; padding-top: 6px; font-size: 10px; color: #444; }
  .wm { position: fixed; top: 40%; left: 10%; font-size: 64px; color: rgba(31, 78, 121, 0.07); transform: rotate(-30deg); z-index: -1; }
</style>
</head>
<body>
{{#watermark_text}}<div class="wm">{{watermark_text}}</div>{{/watermark_text}}
{{^preprinted}}
<div class="hdr">
  {{#logo_url}}<img src="{{logo_url}}" alt="">{{/logo_url}}
  <div>
    <div class="hname">{{hospital_name}}</div>
    <div class="muted">{{hospital_website}}{{#speciality_centres}} · {{speciality_centres}}{{/speciality_centres}}</div>
  </div>
</div>
{{/preprinted}}
${body}
{{^preprinted}}
<div class="ftr">
  <div><strong>{{disclaimer}}</strong></div>
  {{#branch_addresses}}<div>{{branch_addresses}}</div>{{/branch_addresses}}
  {{#appointment_numbers}}<div>Appointments: {{appointment_numbers}}</div>{{/appointment_numbers}}
  {{#opd_timings}}<div>OPD timings: {{opd_timings}}</div>{{/opd_timings}}
  {{#social_handles}}<div>{{social_handles}}</div>{{/social_handles}}
</div>
{{/preprinted}}
</body>
</html>`;

const patientBlock = `<div class="box">
  <div><strong>Patient:</strong> {{patient_title}} {{patient_name}}</div>
  <div><strong>Patient ID:</strong> {{patient_id}}</div>
  <div><strong>Age / Gender:</strong> {{age}} / {{gender}}</div>
  <div><strong>Phone:</strong> {{patient_phone}}</div>
  <div><strong>Address:</strong> {{patient_address}}</div>
  <div><strong>Date:</strong> {{date}}{{#visit_no}} · Visit {{visit_no}}{{/visit_no}}</div>
</div>`;

const ipdBlock = `<div class="box">
  <div><strong>Patient:</strong> {{patient_title}} {{patient_name}} ({{age}} / {{gender}})</div>
  <div><strong>Patient ID / IPD No.:</strong> {{patient_id}} / {{ipd_no}}</div>
  <div><strong>Ward / Bed:</strong> {{ward_bed}}</div>
  <div><strong>Consultant:</strong> {{consultant}}</div>
  <div><strong>Admitted:</strong> {{admitted_at}}</div>
  <div><strong>Discharged:</strong> {{discharged_at}}</div>
  <div><strong>Treating doctor:</strong> {{treating_doctor}}</div>
  <div><strong>Discharge type:</strong> {{discharge_type}}</div>
</div>`;

// Rx table shared by the OPD prescription and the discharge summary
const rxTable = `<h3>Rx</h3>
<table>
  <tr><th>#</th><th>Medicine</th><th>Composition</th><th>Dosage (M-A-N)</th><th>Timing · Frequency · Duration</th></tr>
  {{#medicines}}<tr>
    <td>{{sno}}</td>
    <td><strong>{{form_prefix}} {{brand}}</strong> {{size}}{{#note}}<div class="muted">{{note}}</div>{{/note}}</td>
    <td>{{composition}}</td>
    <td>{{dosage_pattern}}</td>
    <td>{{timing}} · {{frequency}} · {{duration}}</td>
  </tr>{{/medicines}}
</table>`;

const signature = `<div class="sign">{{#signature_url}}<img src="{{signature_url}}" alt="" style="height:40px"><br>{{/signature_url}}<strong>{{signed_by}}</strong><div class="muted">{{signed_by_designation}}</div></div>`;

const billTable = `<table>
  <tr><th>#</th><th>Item</th><th>Qty</th><th>Rate</th><th>Discount</th><th>Amount</th></tr>
  {{#items}}<tr><td>{{sno}}</td><td>{{item}}</td><td>{{qty}}</td><td>{{rate}}</td><td>{{discount}}</td><td>{{amount}}</td></tr>{{/items}}
</table>`;

const print = (code: string, name: string, body: string): CatalogueTemplate => ({ code, name, type: 'print', body: printLayout(name, body) });

export const PRINT_TEMPLATES_13: CatalogueTemplate[] = [
  print('OPD_PRESCRIPTION', 'OPD Prescription', `
<div class="doctors">{{#doctors}}<div><strong>{{doctor_name}}</strong><div class="muted">{{qualifications}}</div><div class="muted">{{designation}}</div><div class="muted">Reg. No. {{registration_no}}</div></div>{{/doctors}}</div>
${patientBlock}
{{#complaints}}<h3>Complaints</h3><div>{{complaints}}</div>{{/complaints}}
{{#vitals}}<h3>Vitals</h3><div>{{vitals}}</div>{{/vitals}}
{{#examination}}<h3>Examination</h3><div>{{examination}}</div>{{/examination}}
{{#investigations}}<h3>Investigations</h3><div>{{investigations}}</div>{{/investigations}}
{{#diagnosis}}<h3>Diagnosis</h3><div>{{diagnosis}}</div>{{/diagnosis}}
${rxTable}
{{#advice}}<h3>Advice</h3><div>{{advice}}</div>{{/advice}}
{{#next_visit_date}}<h3>Next visit</h3><div>{{next_visit_date}} ({{next_visit_weekday}})</div>{{/next_visit_date}}
${signature}`),

  print('DISCHARGE_SUMMARY', 'Discharge Summary', `
<h2 style="text-align:center">Discharge Summary</h2>
${ipdBlock}
<h3>Diagnosis</h3><div>{{diagnosis}}</div>
{{#procedures}}<h3>Procedures</h3><div>{{procedures}}</div>{{/procedures}}
{{#complaints}}<h3>Presenting complaints</h3><div>{{complaints}}</div>{{/complaints}}
{{#key_findings}}<h3>Key findings</h3><div>{{key_findings}}</div>{{/key_findings}}
<h3>Hospital course</h3><div>{{hospital_course}}</div>
{{#icu_episodes}}<h3>ICU episodes</h3><div>{{icu_episodes}}</div>{{/icu_episodes}}
<h3>Condition at discharge</h3><div>{{condition_at_discharge}}</div>
{{#pending_reports}}<h3>Pending reports</h3><div>{{pending_reports}}</div>{{/pending_reports}}
${rxTable}
{{#advice}}<h3>Advice</h3><div>{{advice}}</div>{{/advice}}
{{#warning_signs}}<h3>Return immediately if</h3><div>{{warning_signs}}</div>{{/warning_signs}}
{{#follow_up_date}}<h3>Follow-up</h3><div>{{follow_up_date}} ({{follow_up_weekday}})</div>{{/follow_up_date}}
${signature}`),

  print('ADMISSION_FORM', 'Admission Form', `
<h2 style="text-align:center">Admission Form</h2>
<div class="box">
  <div><strong>Patient:</strong> {{patient_title}} {{patient_name}} ({{age}} / {{gender}})</div>
  <div><strong>Patient ID / IPD No.:</strong> {{patient_id}} / {{ipd_no}}</div>
  <div><strong>Admitted:</strong> {{admitted_at}} ({{admission_type}})</div>
  <div><strong>Ward / Bed:</strong> {{ward_bed}}</div>
  <div><strong>Consultant:</strong> {{consultant}}</div>
  <div><strong>Department:</strong> {{department}}</div>
  <div><strong>Payer:</strong> {{payer_type}}</div>
  <div><strong>MLC:</strong> {{mlc_flag}}</div>
  <div><strong>Attendant:</strong> {{attendant_name}} ({{attendant_relation}}), {{attendant_phone}}</div>
  <div><strong>Allergies:</strong> {{allergies}}</div>
</div>
<h3>Provisional diagnosis</h3><div>{{provisional_diagnosis}}</div>
<div class="sign">Signature of patient / attendant</div>`),

  print('GENERAL_CONSENT', 'General Consent', `
<h2 style="text-align:center">General Consent for Treatment</h2>
${patientBlock}
<p>I, {{consent_given_by}} ({{relation_to_patient}}), consent to examination, investigations and treatment of the patient at {{hospital_name}} as advised by the treating doctors. The hospital's policies, charges and my right to ask questions have been explained to me in {{language}}.</p>
<div class="box"><div>Signature: ________________</div><div>Witness: {{witness_name}}</div><div>Date / time: {{signed_at}}</div><div>Explained by: {{explained_by}}</div></div>`),

  print('SURGERY_CONSENT', 'Surgery Consent', `
<h2 style="text-align:center">Informed Consent for Surgery</h2>
${ipdBlock}
<div class="box"><div><strong>Procedure:</strong> {{procedure_name}}</div><div><strong>Surgeon:</strong> {{surgeon_name}}</div><div><strong>Planned on:</strong> {{surgery_date}}</div><div><strong>Anaesthesia:</strong> {{anaesthesia_type}}</div></div>
<h3>Risks, benefits and alternatives explained</h3><div>{{risks_explained}}</div>
<p>I, {{consent_given_by}} ({{relation_to_patient}}), have understood the above in {{language}} and consent to the procedure and any additional procedure found necessary during surgery.</p>
<div class="box"><div>Signature: ________________</div><div>Witness: {{witness_name}}</div><div>Date / time: {{signed_at}}</div><div>Surgeon signature: ________________</div></div>`),

  print('ANAESTHESIA_CONSENT', 'Anaesthesia Consent', `
<h2 style="text-align:center">Consent for Anaesthesia</h2>
${ipdBlock}
<div class="box"><div><strong>Procedure:</strong> {{procedure_name}}</div><div><strong>Anaesthetist:</strong> {{anaesthetist_name}}</div><div><strong>Anaesthesia type:</strong> {{anaesthesia_type}}</div><div><strong>ASA grade:</strong> {{asa_grade}}</div></div>
<h3>Risks explained</h3><div>{{risks_explained}}</div>
<div class="box"><div>Signature: ________________</div><div>Witness: {{witness_name}}</div><div>Date / time: {{signed_at}}</div><div>Anaesthetist signature: ________________</div></div>`),

  print('PATIENT_WRISTBAND', 'Patient Wristband', `
<div style="border:1px solid #000;padding:4px;width:270mm;display:flex;gap:12px;align-items:center">
  <div><strong>{{patient_name}}</strong> · {{age}}/{{gender}} · {{blood_group}}</div>
  <div>ID {{patient_id}} · IPD {{ipd_no}}</div>
  <div>{{admitted_on}} · {{consultant}}</div>
  {{#allergy_alert}}<div style="color:#b00"><strong>ALLERGY: {{allergy_alert}}</strong></div>{{/allergy_alert}}
  <div style="font-family:monospace">{{barcode_text}}</div>
</div>`),

  print('ATTENDANT_PASS', 'Attendant Pass', `
<div class="box" style="width:90mm">
  <div><strong>ATTENDANT PASS</strong></div><div>Pass No. {{pass_no}}</div>
  <div><strong>Attendant:</strong> {{attendant_name}}</div><div><strong>Relation:</strong> {{attendant_relation}}</div>
  <div><strong>Patient:</strong> {{patient_name}}</div><div><strong>Ward / Bed:</strong> {{ward_bed}}</div>
  <div><strong>Valid till:</strong> {{valid_till}}</div><div style="font-family:monospace">{{barcode_text}}</div>
</div>`),

  print('OPD_RECEIPT', 'OPD Receipt', `
<h2 style="text-align:center">OPD Receipt</h2>
${patientBlock}
<div class="box"><div><strong>Receipt No.:</strong> {{receipt_no}}</div><div><strong>Doctor:</strong> {{doctor_name}}</div><div><strong>Visit type:</strong> {{visit_type}}</div><div><strong>Token:</strong> {{token_no}}</div></div>
${billTable}
<div class="box"><div>Total: ₹{{total}}</div><div>Discount: ₹{{discount_total}}{{#coupon_code}} (coupon {{coupon_code}}){{/coupon_code}}</div><div>Paid: ₹{{paid}} by {{payment_mode}}</div><div>Received by: {{cashier_name}}</div></div>`),

  print('DEPOSIT_RECEIPT', 'Deposit Receipt', `
<h2 style="text-align:center">Deposit Receipt</h2>
${ipdBlock}
<div class="box"><div><strong>Receipt No.:</strong> {{receipt_no}}</div><div><strong>Amount:</strong> ₹{{amount}} ({{amount_in_words}})</div><div><strong>Mode:</strong> {{payment_mode}} {{payment_reference}}</div><div><strong>Total deposits:</strong> ₹{{total_deposits}}</div><div><strong>Received by:</strong> {{cashier_name}}</div><div><strong>Date:</strong> {{date}}</div></div>`),

  print('INTERIM_BILL', 'Interim Bill', `
<h2 style="text-align:center">Interim Bill (as on {{bill_as_on}})</h2>
${ipdBlock}
${billTable}
<div class="box"><div>Gross: ₹{{gross}}</div><div>Discount: ₹{{discount_total}}</div><div>Deposits: ₹{{deposits}}</div><div><strong>Balance due: ₹{{balance}}</strong></div></div>
<p class="muted">This is an interim statement. Final charges are shown on the final bill.</p>`),

  print('FINAL_BILL', 'Final Bill', `
<h2 style="text-align:center">Final Bill</h2>
${ipdBlock}
<div class="box"><div><strong>Bill No.:</strong> {{bill_no}}</div><div><strong>Bill date:</strong> {{bill_date}}</div><div><strong>GSTIN:</strong> {{gstin}}</div><div><strong>Payer:</strong> {{payer_type}}</div></div>
${billTable}
<h3>Payer split</h3>
<table><tr><th>Payer</th><th>Reference</th><th>Amount</th></tr>{{#payer_split}}<tr><td>{{payer}}</td><td>{{reference}}</td><td>₹{{amount}}</td></tr>{{/payer_split}}</table>
<div class="box"><div>Gross: ₹{{gross}}</div><div>Discount: ₹{{discount_total}}</div><div>GST: ₹{{gst}}</div><div>Net: ₹{{net}}</div><div>Deposits / paid: ₹{{paid}}</div><div><strong>Balance: ₹{{balance}}</strong></div></div>
${signature}`),

  print('LAB_REPORT', 'Lab Report', `
<h2 style="text-align:center">Laboratory Report</h2>
${patientBlock}
<div class="box"><div><strong>Lab No.:</strong> {{lab_no}}</div><div><strong>Referred by:</strong> {{referring_doctor}}</div><div><strong>Collected:</strong> {{collected_at}}</div><div><strong>Reported:</strong> {{reported_at}}</div></div>
<table><tr><th>Test</th><th>Result</th><th>Unit</th><th>Reference range</th><th>Flag</th></tr>{{#results}}<tr><td>{{test}}</td><td>{{result}}</td><td>{{unit}}</td><td>{{range}}</td><td>{{flag}}</td></tr>{{/results}}</table>
{{#remarks}}<h3>Remarks</h3><div>{{remarks}}</div>{{/remarks}}
<div class="sign"><strong>{{pathologist_name}}</strong><div class="muted">Approved {{approved_at}}</div></div>`),

  print('RADIOLOGY_REPORT', 'Radiology Report', `
<h2 style="text-align:center">{{modality}} Report</h2>
${patientBlock}
<div class="box"><div><strong>Study:</strong> {{study_name}}</div><div><strong>Accession No.:</strong> {{accession_no}}</div><div><strong>Referred by:</strong> {{referring_doctor}}</div><div><strong>Performed:</strong> {{performed_at}}</div></div>
<h3>Technique</h3><div>{{technique}}</div>
<h3>Findings</h3><div>{{findings}}</div>
<h3>Impression</h3><div><strong>{{impression}}</strong></div>
<div class="sign"><strong>{{radiologist_name}}</strong><div class="muted">Signed {{signed_at}}</div></div>`),

  print('TRANSFER_SUMMARY', 'Transfer Summary', `
<h2 style="text-align:center">Transfer Summary</h2>
${ipdBlock}
<div class="box"><div><strong>From:</strong> {{from_location}}</div><div><strong>To:</strong> {{to_location}}</div><div><strong>Transferred at:</strong> {{transferred_at}}</div><div><strong>Reason:</strong> {{transfer_reason}}</div></div>
<h3>Clinical summary</h3><div>{{clinical_summary}}</div>
<h3>Current vitals</h3><div>{{vitals}}</div>
<h3>Ongoing treatment</h3><div>{{ongoing_treatment}}</div>
${signature}`),

  print('SHIFT_HANDOVER_SBAR', 'Shift Handover (SBAR)', `
<h2 style="text-align:center">Shift Handover — {{ward_name}} · {{shift_name}} {{shift_date}}</h2>
<table><tr><th>Bed</th><th>Patient</th><th>Situation</th><th>Background</th><th>Assessment</th><th>Recommendation</th></tr>
{{#patients}}<tr><td>{{bed}}</td><td>{{patient_name}}</td><td>{{situation}}</td><td>{{background}}</td><td>{{assessment}}</td><td>{{recommendation}}</td></tr>{{/patients}}</table>
<div class="box"><div>Handed over by: {{outgoing_staff}}</div><div>Received by: {{incoming_staff}}</div><div>Acknowledged at: {{acknowledged_at}}</div></div>`),

  print('LAMA_FORM', 'LAMA / DAMA Form', `
<h2 style="text-align:center">Leaving Against Medical Advice</h2>
${ipdBlock}
<p>I, {{consent_given_by}} ({{relation_to_patient}}), am taking the patient away from the hospital against the advice of the treating doctor. The condition of the patient and the risks of leaving, including {{risks_explained}}, have been explained to me in {{language}}. I take full responsibility.</p>
<div class="box"><div>Signature: ________________</div><div>Witness: {{witness_name}}</div><div>Doctor: {{treating_doctor}}</div><div>Date / time: {{signed_at}}</div></div>`),

  print('INJURY_CERTIFICATE_MLC', 'Injury Certificate (MLC)', `
<h2 style="text-align:center">Injury Certificate — MLC No. {{mlc_no}}</h2>
${patientBlock}
<div class="box"><div><strong>Brought by:</strong> {{brought_by}}</div><div><strong>Police station:</strong> {{police_station}}</div><div><strong>Arrived at:</strong> {{arrived_at}}</div><div><strong>Alleged history:</strong> {{alleged_history}}</div></div>
<table><tr><th>#</th><th>Injury</th><th>Site</th><th>Size</th><th>Nature</th></tr>{{#injuries}}<tr><td>{{sno}}</td><td>{{injury}}</td><td>{{site}}</td><td>{{size}}</td><td>{{nature}}</td></tr>{{/injuries}}</table>
<h3>Opinion</h3><div>{{opinion}}</div>
${signature}`),

  print('DEATH_SUMMARY', 'Death Summary', `
<h2 style="text-align:center">Death Summary</h2>
${ipdBlock}
<div class="box"><div><strong>Date / time of death:</strong> {{death_at}}</div><div><strong>Declared by:</strong> {{declared_by}}</div><div><strong>Immediate cause:</strong> {{immediate_cause}}</div><div><strong>Antecedent cause:</strong> {{antecedent_cause}}</div><div><strong>MLC:</strong> {{mlc_flag}}</div><div><strong>Body handed to:</strong> {{handed_to}}</div></div>
<h3>Hospital course</h3><div>{{hospital_course}}</div>
<h3>Resuscitation</h3><div>{{resuscitation_details}}</div>
${signature}`),

  print('BIRTH_RECORD', 'Birth Record', `
<h2 style="text-align:center">Birth Record</h2>
<div class="box"><div><strong>Mother:</strong> {{mother_name}} ({{mother_patient_id}})</div><div><strong>Father:</strong> {{father_name}}</div><div><strong>Born at:</strong> {{born_at}}</div><div><strong>Gender:</strong> {{baby_gender}}</div><div><strong>Weight:</strong> {{birth_weight}}</div><div><strong>Delivery:</strong> {{delivery_type}}</div><div><strong>APGAR (1/5 min):</strong> {{apgar}}</div><div><strong>Delivered by:</strong> {{delivered_by}}</div></div>
${signature}`),

  print('COUPON', 'Coupon', `
<div class="box" style="width:120mm">
  <div><strong>{{coupon_title}}</strong></div><div>Code <strong>{{coupon_code}}</strong></div>
  <div>{{benefit}}</div><div>Valid till {{valid_till}}</div>
  <div>Issued to {{issued_to}}</div><div>Issued by {{issued_by}}</div>
  <div class="muted" style="grid-column:span 2">{{terms}}</div>
</div>`),

  print('PAYSLIP', 'Payslip', `
<h2 style="text-align:center">Payslip — {{pay_period}}</h2>
<div class="box"><div><strong>Employee:</strong> {{employee_name}} ({{employee_code}})</div><div><strong>Designation:</strong> {{designation}}</div><div><strong>Department:</strong> {{department}}</div><div><strong>Days paid:</strong> {{days_paid}}</div><div><strong>Bank A/c:</strong> {{bank_account_masked}}</div><div><strong>PAN:</strong> {{pan_masked}}</div></div>
<table><tr><th>Earnings</th><th>Amount</th></tr>{{#earnings}}<tr><td>{{head}}</td><td>₹{{amount}}</td></tr>{{/earnings}}</table>
<table><tr><th>Deductions</th><th>Amount</th></tr>{{#deductions}}<tr><td>{{head}}</td><td>₹{{amount}}</td></tr>{{/deductions}}</table>
<div class="box"><div>Gross: ₹{{gross}}</div><div>Deductions: ₹{{total_deductions}}</div><div><strong>Net pay: ₹{{net_pay}}</strong></div><div>{{net_pay_in_words}}</div></div>`),

  print('REFERRAL_PARTNER_STATEMENT', 'Referral Partner Statement', `
<h2 style="text-align:center">Referral Statement — {{period}}</h2>
<div class="box"><div><strong>Partner:</strong> {{partner_name}} ({{partner_type}})</div><div><strong>Referral code:</strong> {{referral_code}}</div><div><strong>Village:</strong> {{village}}</div><div><strong>Mobile:</strong> {{partner_mobile}}</div></div>
<table><tr><th>Date</th><th>Referral</th><th>Stage</th><th>Bill amount</th><th>Commission</th></tr>{{#referrals}}<tr><td>{{date}}</td><td>{{referral_ref}}</td><td>{{stage}}</td><td>₹{{bill_amount}}</td><td>₹{{commission}}</td></tr>{{/referrals}}</table>
<div class="box"><div>Total commission: ₹{{total_commission}}</div><div>Paid: ₹{{paid}}</div><div><strong>Due: ₹{{due}}</strong></div><div>Approved by: {{approved_by}}</div></div>`),

  // [V2] 14 New Print Templates
  print('LAB_BILL', 'Lab Bill', `
<h2 style="text-align:center">Laboratory Diagnostic Invoice</h2>
${patientBlock}
<div class="box"><div><strong>Bill No.:</strong> {{bill_no}}</div><div><strong>Date:</strong> {{date}}</div><div><strong>Lab Reg No.:</strong> {{lab_no}}</div><div><strong>Referring Doctor:</strong> {{doctor_name}}</div><div><strong>Payment Mode:</strong> {{payment_mode}}</div><div><strong>Cashier:</strong> {{cashier_name}}</div></div>
${billTable}
<div class="box"><div><strong>Total Amount:</strong> ₹{{total}}</div><div><strong>Discount:</strong> ₹{{discount_total}}</div><div><strong>Paid:</strong> ₹{{paid}}</div><div><strong>Balance Due:</strong> ₹{{balance}}</div></div>
${signature}`),
  print('PRINT_LAB_BILL', 'Lab Bill', `
<h2 style="text-align:center">Laboratory Diagnostic Invoice</h2>
${patientBlock}
<div class="box"><div><strong>Bill No.:</strong> {{bill_no}}</div><div><strong>Date:</strong> {{date}}</div><div><strong>Lab Reg No.:</strong> {{lab_no}}</div><div><strong>Referring Doctor:</strong> {{doctor_name}}</div><div><strong>Payment Mode:</strong> {{payment_mode}}</div><div><strong>Cashier:</strong> {{cashier_name}}</div></div>
${billTable}
<div class="box"><div><strong>Total Amount:</strong> ₹{{total}}</div><div><strong>Discount:</strong> ₹{{discount_total}}</div><div><strong>Paid:</strong> ₹{{paid}}</div><div><strong>Balance Due:</strong> ₹{{balance}}</div></div>
${signature}`),

  print('RADIOLOGY_BILL', 'Radiology Bill', `
<h2 style="text-align:center">Radiology & Imaging Invoice</h2>
${patientBlock}
<div class="box"><div><strong>Bill No.:</strong> {{bill_no}}</div><div><strong>Date:</strong> {{date}}</div><div><strong>Modality:</strong> {{modality}}</div><div><strong>Referring Doctor:</strong> {{doctor_name}}</div><div><strong>Payment Mode:</strong> {{payment_mode}}</div><div><strong>Cashier:</strong> {{cashier_name}}</div></div>
${billTable}
<div class="box"><div><strong>Total Amount:</strong> ₹{{total}}</div><div><strong>Discount:</strong> ₹{{discount_total}}</div><div><strong>Paid:</strong> ₹{{paid}}</div><div><strong>Balance Due:</strong> ₹{{balance}}</div></div>
${signature}`),
  print('PRINT_RADIOLOGY_BILL', 'Radiology Bill', `
<h2 style="text-align:center">Radiology & Imaging Invoice</h2>
${patientBlock}
<div class="box"><div><strong>Bill No.:</strong> {{bill_no}}</div><div><strong>Date:</strong> {{date}}</div><div><strong>Modality:</strong> {{modality}}</div><div><strong>Referring Doctor:</strong> {{doctor_name}}</div><div><strong>Payment Mode:</strong> {{payment_mode}}</div><div><strong>Cashier:</strong> {{cashier_name}}</div></div>
${billTable}
<div class="box"><div><strong>Total Amount:</strong> ₹{{total}}</div><div><strong>Discount:</strong> ₹{{discount_total}}</div><div><strong>Paid:</strong> ₹{{paid}}</div><div><strong>Balance Due:</strong> ₹{{balance}}</div></div>
${signature}`),

  print('PHARMACY_BILL', 'Pharmacy Bill', `
<h2 style="text-align:center">Pharmacy Dispensing Invoice</h2>
${patientBlock}
<div class="box"><div><strong>Invoice No.:</strong> {{bill_no}}</div><div><strong>Date:</strong> {{date}}</div><div><strong>Doctor:</strong> {{doctor_name}} (Reg. {{registration_no}})</div><div><strong>Pharmacy Store:</strong> {{store_name}}</div><div><strong>GSTIN:</strong> {{gstin}}</div><div><strong>Drug Licence No.:</strong> {{drug_licence_no}}</div></div>
<table><tr><th>#</th><th>Medicine / Formulation</th><th>Batch</th><th>Exp</th><th>Qty</th><th>Rate</th><th>GST%</th><th>Amount</th></tr>
{{#items}}<tr><td>{{sno}}</td><td><strong>{{item}}</strong></td><td>{{batch_no}}</td><td>{{expiry_date}}</td><td>{{qty}}</td><td>{{rate}}</td><td>{{gst_rate}}</td><td>{{amount}}</td></tr>{{/items}}</table>
<div class="box"><div>Gross: ₹{{gross}}</div><div>Discount: ₹{{discount_total}}</div><div>GST Total: ₹{{gst}}</div><div><strong>Net Paid: ₹{{paid}} ({{payment_mode}})</strong></div></div>
<div class="sign">Dispensed by: <strong>{{cashier_name}}</strong> (Regd Pharmacist)</div>`),
  print('PRINT_PHARMACY_BILL', 'Pharmacy Bill', `
<h2 style="text-align:center">Pharmacy Dispensing Invoice</h2>
${patientBlock}
<div class="box"><div><strong>Invoice No.:</strong> {{bill_no}}</div><div><strong>Date:</strong> {{date}}</div><div><strong>Doctor:</strong> {{doctor_name}} (Reg. {{registration_no}})</div><div><strong>Pharmacy Store:</strong> {{store_name}}</div><div><strong>GSTIN:</strong> {{gstin}}</div><div><strong>Drug Licence No.:</strong> {{drug_licence_no}}</div></div>
<table><tr><th>#</th><th>Medicine / Formulation</th><th>Batch</th><th>Exp</th><th>Qty</th><th>Rate</th><th>GST%</th><th>Amount</th></tr>
{{#items}}<tr><td>{{sno}}</td><td><strong>{{item}}</strong></td><td>{{batch_no}}</td><td>{{expiry_date}}</td><td>{{qty}}</td><td>{{rate}}</td><td>{{gst_rate}}</td><td>{{amount}}</td></tr>{{/items}}</table>
<div class="box"><div>Gross: ₹{{gross}}</div><div>Discount: ₹{{discount_total}}</div><div>GST Total: ₹{{gst}}</div><div><strong>Net Paid: ₹{{paid}} ({{payment_mode}})</strong></div></div>
<div class="sign">Dispensed by: <strong>{{cashier_name}}</strong> (Regd Pharmacist)</div>`),

  print('OTC_BILL', 'OTC Bill', `
<h2 style="text-align:center">OTC Counter Cash Receipt</h2>
<div class="box"><div><strong>Receipt No.:</strong> {{receipt_no}}</div><div><strong>Date:</strong> {{date}}</div><div><strong>Customer / Walk-in:</strong> {{patient_name}}</div><div><strong>Mobile:</strong> {{patient_phone}}</div><div><strong>Store:</strong> {{store_name}}</div><div><strong>Payment Mode:</strong> {{payment_mode}}</div></div>
<table><tr><th>#</th><th>Product Description</th><th>Schedule</th><th>Batch</th><th>Exp</th><th>Qty</th><th>MRP</th><th>Amount</th></tr>
{{#items}}<tr><td>{{sno}}</td><td><strong>{{item}}</strong></td><td>{{schedule}}</td><td>{{batch_no}}</td><td>{{expiry_date}}</td><td>{{qty}}</td><td>{{rate}}</td><td>{{amount}}</td></tr>{{/items}}</table>
<div class="box"><div>Total Items: {{total_items}}</div><div>GST Included: ₹{{gst}}</div><div><strong>Total Paid: ₹{{paid}}</strong></div><div>Cashier: {{cashier_name}}</div></div>
<p class="muted" style="text-align:center">Medicines once sold cannot be returned without original cash receipt.</p>`),
  print('PRINT_OTC_BILL', 'OTC Bill', `
<h2 style="text-align:center">OTC Counter Cash Receipt</h2>
<div class="box"><div><strong>Receipt No.:</strong> {{receipt_no}}</div><div><strong>Date:</strong> {{date}}</div><div><strong>Customer / Walk-in:</strong> {{patient_name}}</div><div><strong>Mobile:</strong> {{patient_phone}}</div><div><strong>Store:</strong> {{store_name}}</div><div><strong>Payment Mode:</strong> {{payment_mode}}</div></div>
<table><tr><th>#</th><th>Product Description</th><th>Schedule</th><th>Batch</th><th>Exp</th><th>Qty</th><th>MRP</th><th>Amount</th></tr>
{{#items}}<tr><td>{{sno}}</td><td><strong>{{item}}</strong></td><td>{{schedule}}</td><td>{{batch_no}}</td><td>{{expiry_date}}</td><td>{{qty}}</td><td>{{rate}}</td><td>{{amount}}</td></tr>{{/items}}</table>
<div class="box"><div>Total Items: {{total_items}}</div><div>GST Included: ₹{{gst}}</div><div><strong>Total Paid: ₹{{paid}}</strong></div><div>Cashier: {{cashier_name}}</div></div>
<p class="muted" style="text-align:center">Medicines once sold cannot be returned without original cash receipt.</p>`),

  print('REFUND_RECEIPT', 'Refund Receipt', `
<h2 style="text-align:center">Counter Refund Voucher</h2>
${patientBlock}
<div class="box"><div><strong>Refund Voucher No.:</strong> {{voucher_no}}</div><div><strong>Date:</strong> {{date}}</div><div><strong>Original Bill No.:</strong> {{original_bill_no}}</div><div><strong>Original Bill Date:</strong> {{original_bill_date}}</div><div><strong>Service Category:</strong> {{service_category}}</div><div><strong>Refund Mode:</strong> {{refund_mode}}</div></div>
<div class="box"><div style="grid-column:span 2"><strong>Refund Amount:</strong> ₹{{refund_amount}} ({{refund_amount_words}})</div><div style="grid-column:span 2"><strong>Reason for Refund:</strong> {{refund_reason}}</div><div><strong>Authorized by:</strong> {{approved_by}}</div><div><strong>Processed by Cashier:</strong> {{cashier_name}}</div></div>
<div style="display:flex;justify-content:space-between;margin-top:40px"><div>Patient / Recipient Signature: ________________</div><div>Accounts Approval: ________________</div></div>`),
  print('PRINT_REFUND_RECEIPT', 'Refund Receipt', `
<h2 style="text-align:center">Counter Refund Voucher</h2>
${patientBlock}
<div class="box"><div><strong>Refund Voucher No.:</strong> {{voucher_no}}</div><div><strong>Date:</strong> {{date}}</div><div><strong>Original Bill No.:</strong> {{original_bill_no}}</div><div><strong>Original Bill Date:</strong> {{original_bill_date}}</div><div><strong>Service Category:</strong> {{service_category}}</div><div><strong>Refund Mode:</strong> {{refund_mode}}</div></div>
<div class="box"><div style="grid-column:span 2"><strong>Refund Amount:</strong> ₹{{refund_amount}} ({{refund_amount_words}})</div><div style="grid-column:span 2"><strong>Reason for Refund:</strong> {{refund_reason}}</div><div><strong>Authorized by:</strong> {{approved_by}}</div><div><strong>Processed by Cashier:</strong> {{cashier_name}}</div></div>
<div style="display:flex;justify-content:space-between;margin-top:40px"><div>Patient / Recipient Signature: ________________</div><div>Accounts Approval: ________________</div></div>`),

  print('COUNTER_CASH_LEDGER', 'Counter Cash Ledger', `
<h2 style="text-align:center">Receptionist Counter Cash Ledger Sheet</h2>
<div class="box"><div><strong>Counter:</strong> {{counter_name}}</div><div><strong>Shift:</strong> {{shift_name}} ({{date}})</div><div><strong>Cashier:</strong> {{cashier_name}} ({{employee_code}})</div><div><strong>Handover To:</strong> {{handover_to}}</div></div>
<h3>Cash Summary</h3>
<table><tr><th>Description</th><th>Amount</th></tr>
<tr><td>Opening Float Counted</td><td>₹{{opening_balance}}</td></tr>
<tr><td>Total Cash Collections</td><td>₹{{cash_collections}}</td></tr>
<tr><td>Total Cash Refunds</td><td>- ₹{{cash_refunds}}</td></tr>
<tr><td>Counter Petty Cash Expenditures</td><td>- ₹{{expenditures}}</td></tr>
<tr><td><strong>Expected Closing Cash</strong></td><td><strong>₹{{expected_closing}}</strong></td></tr>
<tr><td><strong>Counted Physical Cash</strong></td><td><strong>₹{{counted_closing}}</strong></td></tr>
<tr><td><strong>Cash Difference</strong></td><td><strong>₹{{difference}}</strong> ({{difference_reason}})</td></tr></table>
<h3>Physical Denominations Counted</h3>
<table><tr><th>₹2000</th><th>₹500</th><th>₹200</th><th>₹100</th><th>₹50</th><th>₹20</th><th>₹10</th><th>Coins</th></tr>
<tr><td>{{den_2000}}</td><td>{{den_500}}</td><td>{{den_200}}</td><td>{{den_100}}</td><td>{{den_50}}</td><td>{{den_20}}</td><td>{{den_10}}</td><td>{{den_coins}}</td></tr></table>
<h3>Non-Cash Collections</h3>
<div class="box"><div>Card Collections: ₹{{card_collections}}</div><div>UPI Collections: ₹{{upi_collections}}</div><div>Cheque Collections: ₹{{cheque_collections}}</div><div><strong>Total Shift Turnover: ₹{{total}}</strong></div></div>
<div class="box" style="margin-top:20px"><div>Cashier Signature: ________________</div><div>Accounts Verifier Signature: ________________</div></div>`),
  print('PRINT_COUNTER_CASH_LEDGER', 'Counter Cash Ledger', `
<h2 style="text-align:center">Receptionist Counter Cash Ledger Sheet</h2>
<div class="box"><div><strong>Counter:</strong> {{counter_name}}</div><div><strong>Shift:</strong> {{shift_name}} ({{date}})</div><div><strong>Cashier:</strong> {{cashier_name}} ({{employee_code}})</div><div><strong>Handover To:</strong> {{handover_to}}</div></div>
<h3>Cash Summary</h3>
<table><tr><th>Description</th><th>Amount</th></tr>
<tr><td>Opening Float Counted</td><td>₹{{opening_balance}}</td></tr>
<tr><td>Total Cash Collections</td><td>₹{{cash_collections}}</td></tr>
<tr><td>Total Cash Refunds</td><td>- ₹{{cash_refunds}}</td></tr>
<tr><td>Counter Petty Cash Expenditures</td><td>- ₹{{expenditures}}</td></tr>
<tr><td><strong>Expected Closing Cash</strong></td><td><strong>₹{{expected_closing}}</strong></td></tr>
<tr><td><strong>Counted Physical Cash</strong></td><td><strong>₹{{counted_closing}}</strong></td></tr>
<tr><td><strong>Cash Difference</strong></td><td><strong>₹{{difference}}</strong> ({{difference_reason}})</td></tr></table>
<h3>Physical Denominations Counted</h3>
<table><tr><th>₹2000</th><th>₹500</th><th>₹200</th><th>₹100</th><th>₹50</th><th>₹20</th><th>₹10</th><th>Coins</th></tr>
<tr><td>{{den_2000}}</td><td>{{den_500}}</td><td>{{den_200}}</td><td>{{den_100}}</td><td>{{den_50}}</td><td>{{den_20}}</td><td>{{den_10}}</td><td>{{den_coins}}</td></tr></table>
<h3>Non-Cash Collections</h3>
<div class="box"><div>Card Collections: ₹{{card_collections}}</div><div>UPI Collections: ₹{{upi_collections}}</div><div>Cheque Collections: ₹{{cheque_collections}}</div><div><strong>Total Shift Turnover: ₹{{total}}</strong></div></div>
<div class="box" style="margin-top:20px"><div>Cashier Signature: ________________</div><div>Accounts Verifier Signature: ________________</div></div>`),

  print('MAIN_CASH_LEDGER', 'Main Cash Ledger', `
<h2 style="text-align:center">Daily Central Treasury Cash Ledger</h2>
<div class="box"><div><strong>Ledger Date:</strong> {{date}}</div><div><strong>Branch:</strong> {{hospital_name}}</div><div><strong>Finance Manager:</strong> {{finance_manager}}</div><div><strong>Opening Treasury Balance:</strong> ₹{{opening_balance}}</div></div>
<h3>Cash Inflows</h3>
<table><tr><th>Source / Counter</th><th>Received From</th><th>Reference</th><th>Amount</th></tr>
{{#inflows}}<tr><td>{{source}}</td><td>{{received_from}}</td><td>{{reference}}</td><td>₹{{amount}}</td></tr>{{/inflows}}</table>
<h3>Cash Outflows & Bank Deposits</h3>
<table><tr><th>Type</th><th>Paid To / Bank</th><th>Voucher / Slip No</th><th>Amount</th></tr>
{{#outflows}}<tr><td>{{type}}</td><td>{{paid_to}}</td><td>{{reference}}</td><td>₹{{amount}}</td></tr>{{/outflows}}</table>
<div class="box"><div>Total Inflows: ₹{{total_inflows}}</div><div>Total Outflows: ₹{{total_outflows}}</div><div>Bank Deposits: ₹{{bank_deposits}}</div><div><strong>Closing Vault Balance: ₹{{closing_balance}}</strong></div></div>
<div class="sign">Finance Manager Signature: <strong>{{signed_by}}</strong></div>`),
  print('PRINT_MAIN_CASH_LEDGER', 'Main Cash Ledger', `
<h2 style="text-align:center">Daily Central Treasury Cash Ledger</h2>
<div class="box"><div><strong>Ledger Date:</strong> {{date}}</div><div><strong>Branch:</strong> {{hospital_name}}</div><div><strong>Finance Manager:</strong> {{finance_manager}}</div><div><strong>Opening Treasury Balance:</strong> ₹{{opening_balance}}</div></div>
<h3>Cash Inflows</h3>
<table><tr><th>Source / Counter</th><th>Received From</th><th>Reference</th><th>Amount</th></tr>
{{#inflows}}<tr><td>{{source}}</td><td>{{received_from}}</td><td>{{reference}}</td><td>₹{{amount}}</td></tr>{{/inflows}}</table>
<h3>Cash Outflows & Bank Deposits</h3>
<table><tr><th>Type</th><th>Paid To / Bank</th><th>Voucher / Slip No</th><th>Amount</th></tr>
{{#outflows}}<tr><td>{{type}}</td><td>{{paid_to}}</td><td>{{reference}}</td><td>₹{{amount}}</td></tr>{{/outflows}}</table>
<div class="box"><div>Total Inflows: ₹{{total_inflows}}</div><div>Total Outflows: ₹{{total_outflows}}</div><div>Bank Deposits: ₹{{bank_deposits}}</div><div><strong>Closing Vault Balance: ₹{{closing_balance}}</strong></div></div>
<div class="sign">Finance Manager Signature: <strong>{{signed_by}}</strong></div>`),

  print('EXPENDITURE_VOUCHER', 'Expenditure Voucher', `
<h2 style="text-align:center">Petty Cash Expenditure Voucher</h2>
<div class="box"><div><strong>Voucher No.:</strong> {{voucher_no}}</div><div><strong>Date:</strong> {{date}}</div><div><strong>Counter / Dept:</strong> {{counter_name}}</div><div><strong>Entered by:</strong> {{cashier_name}}</div></div>
<div class="box"><div><strong>Category:</strong> {{category}}</div><div><strong>Paid To:</strong> {{paid_to}}</div><div style="grid-column:span 2"><strong>Amount:</strong> ₹{{amount}} ({{amount_in_words}})</div><div style="grid-column:span 2"><strong>Purpose:</strong> {{reason}}</div><div style="grid-column:span 2"><strong>Approved By:</strong> {{approved_by}}</div></div>
<div style="display:flex;justify-content:space-between;margin-top:40px"><div>Paid by (Cashier): ________________</div><div>Received by (Payee): ________________</div><div>HOD / Admin Approval: ________________</div></div>`),
  print('PRINT_EXPENDITURE_VOUCHER', 'Expenditure Voucher', `
<h2 style="text-align:center">Petty Cash Expenditure Voucher</h2>
<div class="box"><div><strong>Voucher No.:</strong> {{voucher_no}}</div><div><strong>Date:</strong> {{date}}</div><div><strong>Counter / Dept:</strong> {{counter_name}}</div><div><strong>Entered by:</strong> {{cashier_name}}</div></div>
<div class="box"><div><strong>Category:</strong> {{category}}</div><div><strong>Paid To:</strong> {{paid_to}}</div><div style="grid-column:span 2"><strong>Amount:</strong> ₹{{amount}} ({{amount_in_words}})</div><div style="grid-column:span 2"><strong>Purpose:</strong> {{reason}}</div><div style="grid-column:span 2"><strong>Approved By:</strong> {{approved_by}}</div></div>
<div style="display:flex;justify-content:space-between;margin-top:40px"><div>Paid by (Cashier): ________________</div><div>Received by (Payee): ________________</div><div>HOD / Admin Approval: ________________</div></div>`),

  print('BANK_DEPOSIT_SLIP', 'Bank Deposit Slip', `
<h2 style="text-align:center">Bank Cash Deposit Slip / Challan</h2>
<div class="box"><div><strong>Challan No.:</strong> {{slip_no}}</div><div><strong>Date:</strong> {{date}}</div><div><strong>Bank Name:</strong> {{bank_name}}</div><div><strong>Branch:</strong> {{bank_branch}}</div><div><strong>Account No.:</strong> {{account_no}}</div><div><strong>Account Name:</strong> {{account_name}}</div><div><strong>IFSC:</strong> {{ifsc}}</div><div><strong>Deposited by:</strong> {{depositor_name}}</div></div>
<div class="box"><div style="grid-column:span 2"><strong>Deposit Amount:</strong> ₹{{deposit_amount}} ({{amount_in_words}})</div><div>Bank Transaction Ref: {{bank_ref_no}}</div><div>Slip Reference: {{deposit_slip_ref}}</div></div>
<div style="display:flex;justify-content:space-between;margin-top:40px"><div>Hospital Cashier Signature: ________________</div><div>Bank Cashier / Seal: ________________</div></div>`),
  print('PRINT_BANK_DEPOSIT_SLIP', 'Bank Deposit Slip', `
<h2 style="text-align:center">Bank Cash Deposit Slip / Challan</h2>
<div class="box"><div><strong>Challan No.:</strong> {{slip_no}}</div><div><strong>Date:</strong> {{date}}</div><div><strong>Bank Name:</strong> {{bank_name}}</div><div><strong>Branch:</strong> {{bank_branch}}</div><div><strong>Account No.:</strong> {{account_no}}</div><div><strong>Account Name:</strong> {{account_name}}</div><div><strong>IFSC:</strong> {{ifsc}}</div><div><strong>Deposited by:</strong> {{depositor_name}}</div></div>
<div class="box"><div style="grid-column:span 2"><strong>Deposit Amount:</strong> ₹{{deposit_amount}} ({{amount_in_words}})</div><div>Bank Transaction Ref: {{bank_ref_no}}</div><div>Slip Reference: {{deposit_slip_ref}}</div></div>
<div style="display:flex;justify-content:space-between;margin-top:40px"><div>Hospital Cashier Signature: ________________</div><div>Bank Cashier / Seal: ________________</div></div>`),

  print('RECEPTIONIST_BILLING_REPORT', 'Receptionist Billing Report', `
<h2 style="text-align:center">Receptionist Counter Billing Audit Report</h2>
<div class="box"><div><strong>Counter:</strong> {{counter_name}}</div><div><strong>Receptionist:</strong> {{receptionist_name}}</div><div><strong>Shift:</strong> {{shift_name}}</div><div><strong>Date:</strong> {{date}}</div></div>
<h3>Departmental Bill Breakdown</h3>
<table><tr><th>Billing Head</th><th>Bills Count</th><th>Gross Amount</th><th>Discount</th><th>Net Collections</th></tr>
<tr><td>OPD Consultation</td><td>{{opd_count}}</td><td>₹{{opd_gross}}</td><td>₹{{opd_discount}}</td><td>₹{{opd_total}}</td></tr>
<tr><td>IPD Deposits / Advance</td><td>{{ipd_count}}</td><td>₹{{ipd_gross}}</td><td>₹{{ipd_discount}}</td><td>₹{{ipd_total}}</td></tr>
<tr><td>Diagnostic Laboratory</td><td>{{lab_count}}</td><td>₹{{lab_gross}}</td><td>₹{{lab_discount}}</td><td>₹{{lab_total}}</td></tr>
<tr><td>Radiology & Imaging</td><td>{{radiology_count}}</td><td>₹{{radiology_gross}}</td><td>₹{{radiology_discount}}</td><td>₹{{radiology_total}}</td></tr>
<tr><td><strong>Total</strong></td><td><strong>{{total_bills}}</strong></td><td><strong>₹{{gross}}</strong></td><td><strong>₹{{discount_total}}</strong></td><td><strong>₹{{total_collections}}</strong></td></tr></table>
<h3>Payment Collection Modes</h3>
<div class="box"><div>Cash Collections: ₹{{cash_total}}</div><div>Card Collections: ₹{{card_total}}</div><div>UPI Collections: ₹{{upi_total}}</div><div>Refunds Handled: ₹{{refund_total}}</div></div>
<div class="box" style="margin-top:20px"><div>Receptionist Signature: ________________</div><div>Accounts Auditor Verification: ________________</div></div>`),
  print('PRINT_RECEPTIONIST_BILLING_REPORT', 'Receptionist Billing Report', `
<h2 style="text-align:center">Receptionist Counter Billing Audit Report</h2>
<div class="box"><div><strong>Counter:</strong> {{counter_name}}</div><div><strong>Receptionist:</strong> {{receptionist_name}}</div><div><strong>Shift:</strong> {{shift_name}}</div><div><strong>Date:</strong> {{date}}</div></div>
<h3>Departmental Bill Breakdown</h3>
<table><tr><th>Billing Head</th><th>Bills Count</th><th>Gross Amount</th><th>Discount</th><th>Net Collections</th></tr>
<tr><td>OPD Consultation</td><td>{{opd_count}}</td><td>₹{{opd_gross}}</td><td>₹{{opd_discount}}</td><td>₹{{opd_total}}</td></tr>
<tr><td>IPD Deposits / Advance</td><td>{{ipd_count}}</td><td>₹{{ipd_gross}}</td><td>₹{{ipd_discount}}</td><td>₹{{ipd_total}}</td></tr>
<tr><td>Diagnostic Laboratory</td><td>{{lab_count}}</td><td>₹{{lab_gross}}</td><td>₹{{lab_discount}}</td><td>₹{{lab_total}}</td></tr>
<tr><td>Radiology & Imaging</td><td>{{radiology_count}}</td><td>₹{{radiology_gross}}</td><td>₹{{radiology_discount}}</td><td>₹{{radiology_total}}</td></tr>
<tr><td><strong>Total</strong></td><td><strong>{{total_bills}}</strong></td><td><strong>₹{{gross}}</strong></td><td><strong>₹{{discount_total}}</strong></td><td><strong>₹{{total_collections}}</strong></td></tr></table>
<h3>Payment Collection Modes</h3>
<div class="box"><div>Cash Collections: ₹{{cash_total}}</div><div>Card Collections: ₹{{card_total}}</div><div>UPI Collections: ₹{{upi_total}}</div><div>Refunds Handled: ₹{{refund_total}}</div></div>
<div class="box" style="margin-top:20px"><div>Receptionist Signature: ________________</div><div>Accounts Auditor Verification: ________________</div></div>`),

  print('INSPECTION_REPORT', 'Inspection Report', `
<h2 style="text-align:center">Hospital Inspection & Compliance Audit Report</h2>
<div class="box"><div><strong>Inspection ID:</strong> {{inspection_id}}</div><div><strong>Date:</strong> {{inspection_date}}</div><div><strong>Inspection Type:</strong> {{inspection_type}}</div><div><strong>Inspector / Agency:</strong> {{inspector_name}} ({{agency_name}})</div><div><strong>Department / Facility:</strong> {{department_inspected}}</div><div><strong>Compliance Score:</strong> {{compliance_score}}% ({{inspection_status}})</div></div>
<h3>Inspection Checklist & Findings</h3>
<table><tr><th>#</th><th>Standard / Checklist Item</th><th>Finding / Observation</th><th>Risk</th><th>Action Item</th><th>Owner</th><th>Due Date</th></tr>
{{#findings}}<tr><td>{{sno}}</td><td><strong>{{checklist_item}}</strong></td><td>{{observation}}</td><td>{{risk_level}}</td><td>{{action_item}}</td><td>{{owner}}</td><td>{{due_date}}</td></tr>{{/findings}}</table>
<h3>Auditor Remarks & Recommendations</h3><div>{{remarks}}</div>
<div style="display:flex;justify-content:space-between;margin-top:40px"><div>Lead Inspector Signature: ________________</div><div>Hospital Admin / Quality Head: ________________</div></div>`),
  print('PRINT_INSPECTION_REPORT', 'Inspection Report', `
<h2 style="text-align:center">Hospital Inspection & Compliance Audit Report</h2>
<div class="box"><div><strong>Inspection ID:</strong> {{inspection_id}}</div><div><strong>Date:</strong> {{inspection_date}}</div><div><strong>Inspection Type:</strong> {{inspection_type}}</div><div><strong>Inspector / Agency:</strong> {{inspector_name}} ({{agency_name}})</div><div><strong>Department / Facility:</strong> {{department_inspected}}</div><div><strong>Compliance Score:</strong> {{compliance_score}}% ({{inspection_status}})</div></div>
<h3>Inspection Checklist & Findings</h3>
<table><tr><th>#</th><th>Standard / Checklist Item</th><th>Finding / Observation</th><th>Risk</th><th>Action Item</th><th>Owner</th><th>Due Date</th></tr>
{{#findings}}<tr><td>{{sno}}</td><td><strong>{{checklist_item}}</strong></td><td>{{observation}}</td><td>{{risk_level}}</td><td>{{action_item}}</td><td>{{owner}}</td><td>{{due_date}}</td></tr>{{/findings}}</table>
<h3>Auditor Remarks & Recommendations</h3><div>{{remarks}}</div>
<div style="display:flex;justify-content:space-between;margin-top:40px"><div>Lead Inspector Signature: ________________</div><div>Hospital Admin / Quality Head: ________________</div></div>`),

  print('STOCK_ENTRY_GRN', 'Stock Entry GRN', `
<h2 style="text-align:center">Pharmacy Goods Receipt Note (GRN)</h2>
<div class="box"><div><strong>GRN No.:</strong> {{grn_no}}</div><div><strong>GRN Date:</strong> {{date}}</div><div><strong>Supplier / Vendor:</strong> {{supplier_name}}</div><div><strong>Vendor Invoice:</strong> {{vendor_invoice_no}} · {{vendor_invoice_date}}</div><div><strong>Receiving Store:</strong> {{store_name}}</div><div><strong>PO Ref:</strong> {{po_number}}</div></div>
<table><tr><th>#</th><th>Drug / Brand Name</th><th>Manufacturer</th><th>Batch</th><th>Exp</th><th>Schedule</th><th>Qty</th><th>Rate</th><th>GST%</th><th>Total</th></tr>
{{#stock_items}}<tr><td>{{sno}}</td><td><strong>{{item}}</strong></td><td>{{manufacturer}}</td><td>{{batch_no}}</td><td>{{expiry_date}}</td><td>{{schedule}}</td><td>{{qty}}</td><td>{{rate}}</td><td>{{gst_rate}}</td><td>{{amount}}</td></tr>{{/stock_items}}</table>
<div class="box"><div>Total Items: {{total_items}}</div><div>Gross Value: ₹{{gross_value}}</div><div>Tax Value: ₹{{tax_value}}</div><div><strong>Net Invoice Value: ₹{{net_invoice_value}}</strong></div></div>
<div style="display:flex;justify-content:space-between;margin-top:40px"><div>Received By (Storekeeper): ________________</div><div>Verified By (Pharmacist Incharge): ________________</div></div>`),
  print('PRINT_STOCK_ENTRY_GRN', 'Stock Entry GRN', `
<h2 style="text-align:center">Pharmacy Goods Receipt Note (GRN)</h2>
<div class="box"><div><strong>GRN No.:</strong> {{grn_no}}</div><div><strong>GRN Date:</strong> {{date}}</div><div><strong>Supplier / Vendor:</strong> {{supplier_name}}</div><div><strong>Vendor Invoice:</strong> {{vendor_invoice_no}} · {{vendor_invoice_date}}</div><div><strong>Receiving Store:</strong> {{store_name}}</div><div><strong>PO Ref:</strong> {{po_number}}</div></div>
<table><tr><th>#</th><th>Drug / Brand Name</th><th>Manufacturer</th><th>Batch</th><th>Exp</th><th>Schedule</th><th>Qty</th><th>Rate</th><th>GST%</th><th>Total</th></tr>
{{#stock_items}}<tr><td>{{sno}}</td><td><strong>{{item}}</strong></td><td>{{manufacturer}}</td><td>{{batch_no}}</td><td>{{expiry_date}}</td><td>{{schedule}}</td><td>{{qty}}</td><td>{{rate}}</td><td>{{gst_rate}}</td><td>{{amount}}</td></tr>{{/stock_items}}</table>
<div class="box"><div>Total Items: {{total_items}}</div><div>Gross Value: ₹{{gross_value}}</div><div>Tax Value: ₹{{tax_value}}</div><div><strong>Net Invoice Value: ₹{{net_invoice_value}}</strong></div></div>
<div style="display:flex;justify-content:space-between;margin-top:40px"><div>Received By (Storekeeper): ________________</div><div>Verified By (Pharmacist Incharge): ________________</div></div>`),

  print('SCHEDULE_H1_X_REGISTER', 'Schedule H1 / X Register', `
<h2 style="text-align:center">Statutory Schedule H1 & X Prescription Dispensing Register</h2>
<p class="muted" style="text-align:center">Maintained under Rule 65 of the Drugs and Cosmetics Rules, 1945</p>
<table><tr><th>Date</th><th>Patient Name & Address</th><th>Doctor Name & Reg. No.</th><th>Drug Name & Strength</th><th>Batch No.</th><th>Manufacturer</th><th>Qty Dispensed</th></tr>
{{#h1_records}}<tr><td>{{date}}</td><td>{{patient_name}}<br><span class="muted">{{patient_address}}</span></td><td>{{doctor_name}}<br><span class="muted">Reg: {{registration_no}}</span></td><td><strong>{{drug_name}}</strong></td><td>{{batch_no}}</td><td>{{manufacturer}}</td><td>{{qty}}</td></tr>{{/h1_records}}</table>
<div class="box" style="margin-top:30px"><div>Register Period: {{period}}</div><div>Pharmacist In-Charge: <strong>{{signed_by}}</strong></div><div>Drug Licence No: {{drug_licence_no}}</div><div>Signature: ________________</div></div>`),
  print('PRINT_SCHEDULE_H1_X_REGISTER', 'Schedule H1 / X Register', `
<h2 style="text-align:center">Statutory Schedule H1 & X Prescription Dispensing Register</h2>
<p class="muted" style="text-align:center">Maintained under Rule 65 of the Drugs and Cosmetics Rules, 1945</p>
<table><tr><th>Date</th><th>Patient Name & Address</th><th>Doctor Name & Reg. No.</th><th>Drug Name & Strength</th><th>Batch No.</th><th>Manufacturer</th><th>Qty Dispensed</th></tr>
{{#h1_records}}<tr><td>{{date}}</td><td>{{patient_name}}<br><span class="muted">{{patient_address}}</span></td><td>{{doctor_name}}<br><span class="muted">Reg: {{registration_no}}</span></td><td><strong>{{drug_name}}</strong></td><td>{{batch_no}}</td><td>{{manufacturer}}</td><td>{{qty}}</td></tr>{{/h1_records}}</table>
<div class="box" style="margin-top:30px"><div>Register Period: {{period}}</div><div>Pharmacist In-Charge: <strong>{{signed_by}}</strong></div><div>Drug Licence No: {{drug_licence_no}}</div><div>Signature: ________________</div></div>`),

  print('FIELD_VISIT_REPORT', 'Field Visit Report', `
<h2 style="text-align:center">Marketing Field Executive Visit Report</h2>
<div class="box"><div><strong>Visit ID:</strong> {{visit_id}}</div><div><strong>Date & Time:</strong> {{date}} {{checkin_time}}</div><div><strong>Field Executive:</strong> {{executive_name}}</div><div><strong>Route / Area:</strong> {{route_name}}</div></div>
<div class="box"><div><strong>Doctor / Client Visited:</strong> {{contact_name}}</div><div><strong>Facility / Clinic:</strong> {{facility_name}}</div><div><strong>Geo Location:</strong> Lat {{latitude}}, Lng {{longitude}}</div><div><strong>Address:</strong> {{location_address}}</div><div><strong>Check-in:</strong> {{checkin_time}}</div><div><strong>Check-out:</strong> {{checkout_time}}</div><div style="grid-column:span 2"><strong>Purpose of Visit:</strong> {{visit_purpose}}</div><div style="grid-column:span 2"><strong>Discussion Notes:</strong> {{discussion_summary}}</div><div style="grid-column:span 2"><strong>Follow-up Action Date:</strong> {{followup_date}}</div></div>
{{#visit_photo_url}}<div style="margin:10px 0"><strong>Visit Photo Proof:</strong><br><img src="{{visit_photo_url}}" alt="Visit Proof" style="height:120px;border:1px solid #ccc"></div>{{/visit_photo_url}}
<div class="sign">Executive Signature: <strong>{{executive_name}}</strong><br>Approved by Marketing Manager: ________________</div>`),
  print('PRINT_FIELD_VISIT_REPORT', 'Field Visit Report', `
<h2 style="text-align:center">Marketing Field Executive Visit Report</h2>
<div class="box"><div><strong>Visit ID:</strong> {{visit_id}}</div><div><strong>Date & Time:</strong> {{date}} {{checkin_time}}</div><div><strong>Field Executive:</strong> {{executive_name}}</div><div><strong>Route / Area:</strong> {{route_name}}</div></div>
<div class="box"><div><strong>Doctor / Client Visited:</strong> {{contact_name}}</div><div><strong>Facility / Clinic:</strong> {{facility_name}}</div><div><strong>Geo Location:</strong> Lat {{latitude}}, Lng {{longitude}}</div><div><strong>Address:</strong> {{location_address}}</div><div><strong>Check-in:</strong> {{checkin_time}}</div><div><strong>Check-out:</strong> {{checkout_time}}</div><div style="grid-column:span 2"><strong>Purpose of Visit:</strong> {{visit_purpose}}</div><div style="grid-column:span 2"><strong>Discussion Notes:</strong> {{discussion_summary}}</div><div style="grid-column:span 2"><strong>Follow-up Action Date:</strong> {{followup_date}}</div></div>
{{#visit_photo_url}}<div style="margin:10px 0"><strong>Visit Photo Proof:</strong><br><img src="{{visit_photo_url}}" alt="Visit Proof" style="height:120px;border:1px solid #ccc"></div>{{/visit_photo_url}}
<div class="sign">Executive Signature: <strong>{{executive_name}}</strong><br>Approved by Marketing Manager: ________________</div>`),
];

// ─── Notifications (patients and staff) ──────────────────────────────────────
// Patient messages go by WhatsApp or SMS; staff messages by email. SMS and WhatsApp rows carry a
// placeholder DLT / provider template id to be replaced with the registered one.
const wa = (code: string, name: string, body: string): CatalogueTemplate => ({ code, name, type: 'whatsapp', body, dltTemplateId: `PENDING_${code}`.slice(0, 50) });
const sms = (code: string, name: string, body: string): CatalogueTemplate => ({ code, name, type: 'sms', body, dltTemplateId: `PENDING_${code}`.slice(0, 50) });
const email = (code: string, name: string, subject: string, body: string): CatalogueTemplate => ({ code, name, type: 'email', subject, body });

export const NOTIFICATION_TEMPLATES_13: CatalogueTemplate[] = [
  wa('APPOINTMENT_CONFIRMED', 'Appointment confirmed', 'Dear {{patient_name}}, your appointment with {{doctor_name}} at {{hospital_name}} is confirmed for {{appointment_date}} at {{appointment_time}}. Token {{token_no}}. For changes call {{hospital_phone}}.'),
  sms('TOKEN_TURN_NEXT', 'Token: your turn is next', '{{hospital_name}}: Token {{token_no}} - you are next for {{doctor_name}} in {{room}}. Please be ready.'),
  wa('PRESCRIPTION_SENT', 'Prescription sent', 'Dear {{patient_name}}, your prescription from {{doctor_name}} ({{visit_date}}) is ready: {{document_link}}. Next visit: {{next_visit_date}}. - {{hospital_name}}'),
  wa('LAB_REPORT_READY', 'Lab report ready', 'Dear {{patient_name}}, your lab report ({{test_names}}) is ready: {{document_link}}. - {{hospital_name}}'),
  wa('RADIOLOGY_REPORT_READY', 'Radiology report ready', 'Dear {{patient_name}}, your {{study_name}} report is ready: {{document_link}}. - {{hospital_name}}'),
  sms('FOLLOW_UP_REMINDER', 'Follow-up reminder', '{{hospital_name}}: Reminder - follow-up with {{doctor_name}} on {{follow_up_date}}. {{#free_follow_up}}No consultation fee for this visit. {{/free_follow_up}}Call {{hospital_phone}} to book.'),
  sms('ADMISSION_CONFIRMED', 'Admission confirmed', '{{hospital_name}}: {{patient_name}} admitted on {{admitted_at}}, IPD No. {{ipd_no}}, {{ward_bed}} under {{consultant}}.'),
  sms('DEPOSIT_LOW', 'Deposit running low', '{{hospital_name}}: Deposit for {{patient_name}} (IPD {{ipd_no}}) has reached {{used_percent}}% of the amount paid. Please add Rs.{{suggested_amount}} at the billing counter.'),
  wa('INTERIM_BILL_READY', 'Interim bill ready', 'Dear {{attendant_name}}, the interim bill for {{patient_name}} (IPD {{ipd_no}}) as on {{bill_as_on}} is Rs.{{gross}}; balance due Rs.{{balance}}. View: {{document_link}}'),
  wa('DISCHARGE_SUMMARY_READY', 'Discharge summary ready', 'Dear {{patient_name}}, your discharge summary is ready: {{document_link}}. Follow-up on {{follow_up_date}}. - {{hospital_name}}'),
  wa('PENDING_REPORT_READY_AFTER_DISCHARGE', 'Pending report ready after discharge', 'Dear {{patient_name}}, a report pending at discharge ({{report_name}}) is now ready: {{document_link}}. Your doctor has been informed. - {{hospital_name}}'),
  wa('COUPON_ISSUED', 'Coupon issued', 'Dear {{patient_name}}, you have received coupon {{coupon_code}}: {{benefit}}, valid till {{valid_till}}. Show this message at {{hospital_name}}.'),
  email('REFERRAL_COMMISSION_STATEMENT', 'Referral commission statement', 'Referral statement {{period}} - {{hospital_name}}',
    '<p>Dear {{partner_name}},</p><p>Your referral statement for {{period}} is attached. Commission due: <strong>₹{{due}}</strong> for {{referral_count}} referrals.</p><p>{{hospital_name}}</p>'),
  email('PAYSLIP_AVAILABLE', 'Payslip available', 'Your payslip for {{pay_period}}',
    '<p>Dear {{employee_name}},</p><p>Your payslip for {{pay_period}} is available in the staff portal: <a href="{{portal_url}}">{{portal_url}}</a>.</p><p>{{hospital_name}} HR</p>'),
  email('STAFF_WELCOME', 'Staff welcome', 'Welcome to {{hospital_name}}',
    '<p>Dear {{name}},</p><p>Your {{role_name}} account at {{hospital_name}} is ready.</p><p>Login: <a href="{{portal_url}}">{{portal_url}}</a><br>Username: {{username}}</p><p>Your temporary password is sent separately. You will be asked to change it at first login.</p>'),
  email('STAFF_TEMP_PASSWORD', 'Staff temporary password', 'Your temporary password for {{hospital_name}}',
    '<p>Dear {{name}},</p><p>Your temporary password is <strong>{{temp_password}}</strong>. It expires in {{expiry_time}}.</p><p>Login at <a href="{{portal_url}}">{{portal_url}}</a> and set a new password.</p>'),

  // [V2] 4 New Notification Templates (and NOTIF_ aliases)
  wa('LIVE_TRACKING_CONSENT', 'Live tracking consent request', 'Dear {{executive_name}}, duty tracking for {{hospital_name}} will activate on your device during shift hours ({{duty_date}}). Tap to give consent: {{consent_link}}'),
  sms('NOTIF_LIVE_TRACKING_CONSENT', 'Live tracking consent request', '{{hospital_name}}: Duty tracking for {{executive_name}} activates during shift {{duty_date}}. Please consent: {{consent_link}}'),

  email('INSPECTION_DUE', 'Inspection due notice', 'Inspection due on {{inspection_date}} - {{hospital_name}}',
    '<p>Dear {{name}},</p><p>An upcoming <strong>{{inspection_type}}</strong> inspection is scheduled on <strong>{{inspection_date}}</strong> for {{department}} at {{hospital_name}}.</p><p>Checklist: <strong>{{checklist_name}}</strong>.<br>Inspector / Agency: {{inspector_name}} ({{agency_name}}).</p><p>Please ensure all records and departments are prepared.</p>'),
  email('NOTIF_INSPECTION_DUE', 'Inspection due notice', 'Inspection due on {{inspection_date}} - {{hospital_name}}',
    '<p>Dear {{name}},</p><p>An upcoming <strong>{{inspection_type}}</strong> inspection is scheduled on <strong>{{inspection_date}}</strong> for {{department}} at {{hospital_name}}.</p><p>Checklist: <strong>{{checklist_name}}</strong>.<br>Inspector / Agency: {{inspector_name}} ({{agency_name}}).</p><p>Please ensure all records and departments are prepared.</p>'),

  email('LICENCE_EXPIRY_REMINDER', 'Licence expiry reminder', 'CRITICAL: Licence / Certificate expiring: {{licence_name}} - {{hospital_name}}',
    '<p>Dear {{name}},</p><p>The statutory certificate / licence <strong>{{licence_name}}</strong> (Certificate No: <strong>{{certificate_no}}</strong>) for {{hospital_name}} will expire on <strong>{{expiry_date}}</strong> (<strong>{{days_remaining}}</strong> days remaining).</p><p>Please initiate renewal immediately to maintain regulatory compliance.</p>'),
  email('NOTIF_LICENCE_EXPIRY_REMINDER', 'Licence expiry reminder', 'CRITICAL: Licence / Certificate expiring: {{licence_name}} - {{hospital_name}}',
    '<p>Dear {{name}},</p><p>The statutory certificate / licence <strong>{{licence_name}}</strong> (Certificate No: <strong>{{certificate_no}}</strong>) for {{hospital_name}} will expire on <strong>{{expiry_date}}</strong> (<strong>{{days_remaining}}</strong> days remaining).</p><p>Please initiate renewal immediately to maintain regulatory compliance.</p>'),

  email('HOSPITAL_NEAR_LIMIT', 'Hospital near package limit', 'ACTION REQUIRED: {{hospital_name}} reached {{usage_percent}}% of {{limit_type}} limit',
    '<p>Dear Super Admin,</p><p>Tenant <strong>{{hospital_name}}</strong> (Code: {{hospital_code}}) has reached <strong>{{usage_percent}}%</strong> of its allocated <strong>{{limit_type}}</strong> limit under the <strong>{{plan_name}}</strong> package.</p><p>Current Usage: <strong>{{current_usage}} / {{max_limit}}</strong>.</p><p>Recommended Action: Suggest package upgrade to the hospital administrator.</p>'),
  email('NOTIF_HOSPITAL_NEAR_LIMIT', 'Hospital near package limit', 'ACTION REQUIRED: {{hospital_name}} reached {{usage_percent}}% of {{limit_type}} limit',
    '<p>Dear Super Admin,</p><p>Tenant <strong>{{hospital_name}}</strong> (Code: {{hospital_code}}) has reached <strong>{{usage_percent}}%</strong> of its allocated <strong>{{limit_type}}</strong> limit under the <strong>{{plan_name}}</strong> package.</p><p>Current Usage: <strong>{{current_usage}} / {{max_limit}}</strong>.</p><p>Recommended Action: Suggest package upgrade to the hospital administrator.</p>'),
];

// ─── In-app staff alerts ─────────────────────────────────────────────────────
const inApp = (code: string, name: string, body: string): CatalogueTemplate => ({ code, name, type: 'in_app', body });

export const IN_APP_TEMPLATES_13: CatalogueTemplate[] = [
  inApp('CRITICAL_LAB_VALUE', 'Critical lab value', 'CRITICAL: {{test_name}} = {{result_value}} (ref {{reference_range}}) for {{patient_name}}, {{ward_bed}}. Acknowledge within {{ack_minutes}} min.'),
  inApp('CRITICAL_RADIOLOGY_FINDING', 'Critical radiology finding', 'CRITICAL FINDING on {{study_name}} for {{patient_name}}, {{ward_bed}}: {{finding}}. Reported by {{radiologist_name}}.'),
  inApp('ABNORMAL_VITALS', 'Abnormal vitals', 'Abnormal vitals for {{patient_name}}, {{ward_bed}}: {{vitals_summary}} (score {{early_warning_score}}). Recorded by {{recorded_by}}.'),
  inApp('DOSE_OVERDUE', 'Dose overdue', '{{medicine}} due at {{due_time}} for {{patient_name}}, {{ward_bed}} is overdue by {{overdue_minutes}} min.'),
  inApp('DOSE_NOT_GIVEN', 'Dose not given', '{{medicine}} ({{due_time}}) NOT given to {{patient_name}}, {{ward_bed}}. Reason: {{reason}}. Nurse: {{nurse_name}}.'),
  inApp('HANDOVER_PENDING_ACK', 'Handover waiting for acknowledgement', 'Shift handover for {{ward_name}} ({{patient_count}} patients) from {{outgoing_staff}} is waiting for your acknowledgement.'),
  inApp('HANDOVER_NOT_ACKNOWLEDGED', 'Handover not acknowledged', 'Handover for {{ward_name}} from {{outgoing_staff}} to {{incoming_staff}} not acknowledged after {{minutes}} min.'),
  inApp('ESCALATED_TO_MOD', 'Escalated to Manager on Duty', 'ESCALATION: {{alert_type}} for {{patient_name}}, {{ward_bed}} was not acknowledged by {{last_level}}. Now with Manager on Duty.'),
  inApp('NEW_ROUND_NOTE', 'New round note', '{{doctor_name}} added a round note for {{patient_name}}, {{ward_bed}}{{#new_orders}} with {{new_orders}} new orders{{/new_orders}}.'),
  inApp('CO_SIGN_REQUIRED', 'Co-sign required', '{{note_type}} by {{author_name}} for {{patient_name}} needs your co-signature.'),
  inApp('RESULTS_READY_FOR_REVIEW', 'Results ready for review', '{{result_count}} new result(s) for {{patient_name}}, {{ward_bed}} are ready for your review: {{result_names}}.'),
  inApp('TRANSFER_REQUESTED', 'Transfer requested', 'Transfer of {{patient_name}} from {{from_location}} to {{to_location}} requested by {{requested_by}}.'),
  inApp('BED_READY', 'Bed ready', 'Bed {{bed_code}} in {{ward_name}} is cleaned and available.'),
  inApp('DISCHARGE_STEP_PENDING', 'Discharge step pending', 'Discharge of {{patient_name}}, {{ward_bed}} is waiting on: {{pending_step}} (owner {{owner_role}}) for {{minutes}} min.'),
  inApp('OUT_OF_STOCK_ALTERNATIVE_NEEDED', 'Out of stock — alternative needed', '{{medicine}} prescribed for {{patient_name}} is out of stock. Please choose an alternative. Suggested: {{alternatives}}.'),
  inApp('APPROVAL_REQUESTED', 'Approval requested', '{{request_type}} of {{amount}} for {{subject}} requested by {{requested_by}} needs your approval.'),
  inApp('ROSTER_GAP', 'Roster gap', 'No {{role_name}} rostered for {{ward_name}} on {{shift_name}} {{shift_date}}.'),

  // [V2] 15 New In-App Staff Alert Templates
  inApp('CASH_LEDGER_OPEN_PENDING', 'Cash ledger opening pending', 'Counter {{counter_name}}: Opening cash float not entered for shift {{shift_name}}. Please count and record opening float before initiating billing.'),
  inApp('ALERT_CASH_LEDGER_OPEN_PENDING', 'Cash ledger opening pending', 'Counter {{counter_name}}: Opening cash float not entered for shift {{shift_name}}. Please count and record opening float before initiating billing.'),

  inApp('CASH_DIFFERENCE', 'Cash difference at closing', 'Cash difference of ₹{{difference_amount}} (expected ₹{{expected_amount}}, counted ₹{{counted_amount}}) reported at counter {{counter_name}} by {{cashier_name}}. Reason: {{difference_reason}}.'),
  inApp('ALERT_CASH_DIFFERENCE', 'Cash difference at closing', 'Cash difference of ₹{{difference_amount}} (expected ₹{{expected_amount}}, counted ₹{{counted_amount}}) reported at counter {{counter_name}} by {{cashier_name}}. Reason: {{difference_reason}}.'),

  inApp('EXPENDITURE_APPROVAL_NEEDED', 'Expenditure approval required', 'Petty cash expenditure of ₹{{amount}} for {{category}} (Voucher: {{voucher_no}}) entered by {{cashier_name}} requires Admin approval.'),
  inApp('ALERT_EXPENDITURE_APPROVAL_NEEDED', 'Expenditure approval required', 'Petty cash expenditure of ₹{{amount}} for {{category}} (Voucher: {{voucher_no}}) entered by {{cashier_name}} requires Admin approval.'),

  inApp('BILL_FLAGGED_BY_ACCOUNTS', 'Bill flagged by Accounts', 'Bill {{bill_no}} (Patient: {{patient_name}}, Amount: ₹{{amount}}) raised at counter {{counter_name}} was flagged by Accounts: {{flag_reason}}.'),
  inApp('ALERT_BILL_FLAGGED_BY_ACCOUNTS', 'Bill flagged by Accounts', 'Bill {{bill_no}} (Patient: {{patient_name}}, Amount: ₹{{amount}}) raised at counter {{counter_name}} was flagged by Accounts: {{flag_reason}}.'),

  inApp('CASH_HANDOVER_PENDING', 'Cash handover pending', 'Shift {{shift_name}} at counter {{counter_name}} closed. Physical cash of ₹{{cash_amount}} is awaiting handover to Accounts.'),
  inApp('ALERT_CASH_HANDOVER_PENDING', 'Cash handover pending', 'Shift {{shift_name}} at counter {{counter_name}} closed. Physical cash of ₹{{cash_amount}} is awaiting handover to Accounts.'),

  inApp('INSPECTION_ACTION_DUE', 'Inspection action item due', 'Corrective action item \'{{action_title}}\' for inspection \'{{inspection_name}}\' is due on {{due_date}} (Owner: {{owner_name}}).'),
  inApp('ALERT_INSPECTION_ACTION_DUE', 'Inspection action item due', 'Corrective action item \'{{action_title}}\' for inspection \'{{inspection_name}}\' is due on {{due_date}} (Owner: {{owner_name}}).'),

  inApp('INSPECTION_ACTION_OVERDUE', 'Inspection action item overdue', 'OVERDUE: Corrective action item \'{{action_title}}\' (Inspection: {{inspection_name}}) breached deadline {{due_date}}. Assigned to: {{owner_name}}.'),
  inApp('ALERT_INSPECTION_ACTION_OVERDUE', 'Inspection action item overdue', 'OVERDUE: Corrective action item \'{{action_title}}\' (Inspection: {{inspection_name}}) breached deadline {{due_date}}. Assigned to: {{owner_name}}.'),

  inApp('LICENCE_EXPIRING', 'Licence expiring', 'Licence \'{{licence_name}}\' (Certificate No: {{certificate_no}}) expires in {{days_remaining}} days on {{expiry_date}}. Immediate renewal required.'),
  inApp('ALERT_LICENCE_EXPIRING', 'Licence expiring', 'Licence \'{{licence_name}}\' (Certificate No: {{certificate_no}}) expires in {{days_remaining}} days on {{expiry_date}}. Immediate renewal required.'),

  inApp('STOCK_EXPIRING', 'Stock expiring soon', 'Batch {{batch_no}} of {{drug_name}} (Qty: {{quantity}}) in store {{store_name}} expires on {{expiry_date}} ({{days_remaining}} days remaining).'),
  inApp('ALERT_STOCK_EXPIRING', 'Stock expiring soon', 'Batch {{batch_no}} of {{drug_name}} (Qty: {{quantity}}) in store {{store_name}} expires on {{expiry_date}} ({{days_remaining}} days remaining).'),

  inApp('EXPIRED_STOCK_BLOCKED', 'Expired stock blocked', 'Batch {{batch_no}} of {{drug_name}} in store {{store_name}} expired on {{expiry_date}} and has been automatically blocked from dispensing.'),
  inApp('ALERT_EXPIRED_STOCK_BLOCKED', 'Expired stock blocked', 'Batch {{batch_no}} of {{drug_name}} in store {{store_name}} expired on {{expiry_date}} and has been automatically blocked from dispensing.'),

  inApp('USER_LIMIT_REACHED', 'User package limit reached', 'Hospital has reached the maximum staff limit of {{max_users}} users under the {{plan_name}} package. Upgrade package to add more staff.'),
  inApp('ALERT_USER_LIMIT_REACHED', 'User package limit reached', 'Hospital has reached the maximum staff limit of {{max_users}} users under the {{plan_name}} package. Upgrade package to add more staff.'),

  inApp('ROLE_CAP_REACHED', 'Role user cap reached', 'Role user cap of {{cap_limit}} for role \'{{role_name}}\' has been reached under {{plan_name}} package. Cannot create additional {{role_name}} staff.'),
  inApp('ALERT_ROLE_CAP_REACHED', 'Role user cap reached', 'Role user cap of {{cap_limit}} for role \'{{role_name}}\' has been reached under {{plan_name}} package. Cannot create additional {{role_name}} staff.'),

  inApp('MODULE_NOT_IN_PACKAGE', 'Module not in package', 'Access denied: Module \'{{module_name}}\' is not included in the active {{plan_name}} package. Contact Super Admin to upgrade package.'),
  inApp('ALERT_MODULE_NOT_IN_PACKAGE', 'Module not in package', 'Access denied: Module \'{{module_name}}\' is not included in the active {{plan_name}} package. Contact Super Admin to upgrade package.'),

  inApp('TRACKING_STARTED', 'Duty live tracking started', 'Field executive live duty tracking started for {{executive_name}} at {{start_time}} for shift {{shift_name}}.'),
  inApp('ALERT_TRACKING_STARTED', 'Duty live tracking started', 'Field executive live duty tracking started for {{executive_name}} at {{start_time}} for shift {{shift_name}}.'),

  inApp('TRACKING_STOPPED', 'Duty live tracking stopped', 'Field executive live duty tracking stopped for {{executive_name}} at {{stop_time}}. Total geo-tagged visits: {{checkin_count}}.'),
  inApp('ALERT_TRACKING_STOPPED', 'Duty live tracking stopped', 'Field executive live duty tracking stopped for {{executive_name}} at {{stop_time}}. Total geo-tagged visits: {{checkin_count}}.'),
];

// ─── Preview sample values (section 7: preview must work for every type) ────
const rx = [
  { sno: '1', form_prefix: 'TAB', brand: 'Dolo', size: '650 mg', composition: 'Paracetamol 650 mg', note: 'After food', dosage_pattern: '1-0-1', timing: 'After food', frequency: 'Daily', duration: '5 days' },
  { sno: '2', form_prefix: 'LOTION', brand: 'Calosoft', size: '100 ml', composition: 'Calamine 8% + Zinc oxide', note: 'Apply on rash', dosage_pattern: '1-0-1', timing: '-', frequency: 'Daily', duration: '7 days' },
];
const items = [
  { sno: '1', item: 'Consultation — Dr. Priya Rao', qty: '1', rate: '500.00', discount: '50.00', amount: '450.00', batch_no: 'B2026-01', expiry_date: '12/2027', gst_rate: '5%', schedule: 'OTC' },
  { sno: '2', item: 'CBC', qty: '1', rate: '350.00', discount: '0.00', amount: '350.00', batch_no: 'B2026-02', expiry_date: '08/2027', gst_rate: '12%', schedule: 'Schedule H' },
];

const stockItemsSample = [
  { sno: '1', item: 'Amoxicillin 500mg', manufacturer: 'Cipla Ltd', batch_no: 'AMX-9912', expiry_date: '12/2027', schedule: 'H', qty: '500', rate: '6.50', gst_rate: '12%', amount: '3640.00' },
  { sno: '2', item: 'Alprazolam 0.5mg', manufacturer: 'Sun Pharma', batch_no: 'ALP-4410', expiry_date: '06/2028', schedule: 'H1', qty: '200', rate: '4.20', gst_rate: '12%', amount: '940.80' },
];

const h1RecordsSample = [
  { date: '05/10/2026', patient_name: 'Rahul Sharma', patient_address: 'Ameerpet, Hyderabad', doctor_name: 'Dr. Priya Rao', registration_no: 'TSMC 12345', drug_name: 'Alprazolam 0.5mg', batch_no: 'ALP-4410', manufacturer: 'Sun Pharma', qty: '10 Tabs' },
];

const findingsSample = [
  { sno: '1', checklist_item: 'Fire Extinguisher Inspection Tags', observation: 'Two extinguishers on 2nd floor tag overdue by 15 days', risk_level: 'High', action_item: 'Replace / recertify extinguishers immediately', owner: 'Facility Manager', due_date: '10/10/2026' },
  { sno: '2', checklist_item: 'Emergency Exit Clearance', observation: 'North fire exit unlocked and clear of obstructions', risk_level: 'Low', action_item: 'Maintain daily visual check', owner: 'Security Supervisor', due_date: '06/10/2026' },
];

export const CATALOGUE_SAMPLE_VALUES: Record<string, unknown> = {
  doctor_name: 'Dr. A. Sharma', total_collections: '48,250.00',
  preprinted: '', top_margin_mm: '40', bottom_margin_mm: '30', watermark_text: 'City Care',
  logo_url: '', hospital_name: 'City Care Hospital', hospital_website: 'www.citycare.example',
  speciality_centres: 'Cardiology · Orthopaedics · Mother & Child', disclaimer: 'Not to be used for medico-legal purpose',
  branch_addresses: 'Banjara Hills, Hyderabad · Kukatpally, Hyderabad', appointment_numbers: '040-4000 1234',
  opd_timings: 'Mon–Sat 9 am – 8 pm', social_handles: '@citycarehospital', hospital_phone: '040-4000 1234',
  doctors: [{ doctor_name: 'Dr. Priya Rao', qualifications: 'MBBS, MD (General Medicine)', designation: 'Senior Consultant', registration_no: 'TSMC 12345' }],
  patient_title: 'Mr.', patient_name: 'Rahul Sharma', patient_id: '000124', age: '35 Y', gender: 'Male',
  patient_phone: '98xxxxxx10', patient_address: 'Ameerpet, Hyderabad', date: '05/10/2026', visit_no: '2',
  complaints: 'Fever for 3 days, body aches', vitals: 'BP 120/80 · HR 76 · Temp 99.1 °F · SpO2 98%', examination: '',
  investigations: 'CBC, Dengue NS1', diagnosis: 'Acute febrile illness', medicines: rx, advice: 'Plenty of fluids, rest',
  next_visit_date: '10/10/2026', next_visit_weekday: 'Saturday', signed_by: 'Dr. Priya Rao', signed_by_designation: 'Senior Consultant',
  signature_url: '', ipd_no: 'IPD-9812', ward_bed: 'General Ward A · Bed 12', consultant: 'Dr. Priya Rao',
  treating_doctor: 'Dr. Arjun Mehta', admitted_at: '01/10/2026 10:30', discharged_at: '05/10/2026 12:00', discharge_type: 'normal',
  items, total: '850.00', discount_total: '50.00', paid: '800.00', payment_mode: 'UPI', cashier_name: 'Sunil Kumar',
  payer_split: [{ payer: 'Insurance (Star Health)', reference: 'PA-99120', amount: '15000.00' }, { payer: 'Patient', reference: 'UPI', amount: '5000.00' }],
  results: [{ test: 'Platelet count', result: '1,25,000', unit: '/µL', range: '1,50,000 – 4,50,000', flag: 'LOW' }],
  patients: [{ bed: '12', patient_name: 'Rahul Sharma', situation: 'Day 4 dengue', background: 'No comorbidities', assessment: 'Platelets rising', recommendation: 'Repeat CBC 6 am' }],
  injuries: [{ sno: '1', injury: 'Lacerated wound', site: 'Left forearm', size: '3 × 1 cm', nature: 'Simple' }],
  earnings: [{ head: 'Basic', amount: '30000.00' }, { head: 'HRA', amount: '12000.00' }],
  deductions: [{ head: 'PF', amount: '3600.00' }, { head: 'Professional tax', amount: '200.00' }],
  referrals: [{ date: '02/10/2026', referral_ref: 'OPD 000124', stage: 'IPD', bill_amount: '20000.00', commission: '1000.00' }],
  free_follow_up: 'yes', new_orders: '2',
  // [V2] Sample Preview Variables
  bill_no: 'BILL-2026-00452', lab_no: 'LAB-2026-0982', modality: 'MRI Brain with Contrast', balance: '0.00',
  store_name: 'Central Pharmacy', gstin: '36ABCDE1234F1Z5', drug_licence_no: 'DL-TS-2026-8812',
  gross: '900.00', gst: '45.00', registration_no: 'TSMC 12345', total_items: '2', receipt_no: 'RCP-2026-0182',
  voucher_no: 'EXP-2026-041', original_bill_no: 'OPDB-2026-0042', original_bill_date: '04/10/2026',
  service_category: 'Consultation', refund_mode: 'Cash', refund_amount: '500.00', refund_amount_words: 'Rupees Five Hundred Only',
  refund_reason: 'Doctor emergency called away', approved_by: 'Medical Superintendent',
  counter_name: 'Counter 1 (Main Lobby)', shift_name: 'Morning Shift', employee_code: 'EMP-014',
  handover_to: 'Accounts Dept (Treasury)', opening_balance: '2000.00', cash_collections: '15400.00',
  cash_refunds: '500.00', expenditures: '250.00', expected_closing: '16650.00', counted_closing: '16650.00',
  difference: '0.00', difference_reason: 'Balanced perfectly',
  den_2000: '0', den_500: '28', den_200: '10', den_100: '6', den_50: '1', den_20: '0', den_10: '0', den_coins: '0',
  card_collections: '12500.00', upi_collections: '18400.00', cheque_collections: '0.00',
  finance_manager: 'Ramesh Verma',
  inflows: [
    { source: 'Counter 1', received_from: 'Sunil Kumar', reference: 'SHIFT-MORN-01', amount: '16650.00' },
    { source: 'Counter 2', received_from: 'Anil Rao', reference: 'SHIFT-MORN-02', amount: '11200.00' },
  ],
  outflows: [
    { type: 'Petty Cash', paid_to: 'Office Supplies Ltd', reference: 'VOUCH-089', amount: '450.00' },
    { type: 'Bank Deposit', paid_to: 'HDFC Bank Ltd', reference: 'DEP-9812', amount: '25000.00' },
  ],
  total_inflows: '27850.00', total_outflows: '25450.00', bank_deposits: '25000.00', closing_balance: '2400.00',
  category: 'Hospital Stationery', paid_to: 'Sri Balaji Stores', reason: 'Emergency registration slip thermal rolls',
  amount: '350.00', amount_in_words: 'Rupees Three Hundred and Fifty Only',
  slip_no: 'SLIP-HDFC-09812', bank_name: 'HDFC Bank Ltd', bank_branch: 'Banjara Hills Branch',
  account_no: '50200012345678', account_name: 'City Care Hospital Pvt Ltd', ifsc: 'HDFC0001234',
  depositor_name: 'Ramesh Verma (Finance Exec)', deposit_amount: '25000.00', bank_ref_no: 'TXN-982374102',
  deposit_slip_ref: 'SLIP-IMG-9912.jpg',
  receptionist_name: 'Sunil Kumar', total_bills: '42',
  opd_count: '24', opd_gross: '12000.00', opd_discount: '600.00', opd_total: '11400.00',
  ipd_count: '6', ipd_gross: '45000.00', ipd_discount: '1500.00', ipd_total: '43500.00',
  lab_count: '8', lab_gross: '5600.00', lab_discount: '200.00', lab_total: '5400.00',
  radiology_count: '4', radiology_gross: '8000.00', radiology_discount: '400.00', radiology_total: '7600.00',
  cash_total: '25400.00', card_total: '20000.00', upi_total: '22500.00', refund_total: '500.00',
  inspection_id: 'INSP-2026-08', inspection_date: '05/10/2026', inspection_type: 'External NABH Audit',
  inspector_name: 'Dr. Suresh Babu', agency_name: 'NABH Quality Council', department_inspected: 'Emergency & ICU',
  compliance_score: '94', inspection_status: 'Compliant with Minor Observations',
  findings: findingsSample, remarks: 'Overall hospital processes adhere strictly to NABH standards. Action items to be closed in 15 days.',
  grn_no: 'GRN-2026-0312', supplier_name: 'MedPlus Pharma Distribution Ltd',
  vendor_invoice_no: 'INV-MP-8812', vendor_invoice_date: '04/10/2026', po_number: 'PO-2026-104',
  stock_items: stockItemsSample, gross_value: '4580.80', tax_value: '549.70', net_invoice_value: '5130.50',
  h1_records: h1RecordsSample, period: 'October 2026',
  visit_id: 'VISIT-2026-091', executive_name: 'Vikram Joshi', route_name: 'Kukatpally Clinic Cluster',
  contact_name: 'Dr. R. K. Varma', facility_name: 'Varma Children Clinic',
  latitude: '17.4938', longitude: '78.3995', location_address: 'KPHB Colony, Hyderabad',
  checkin_time: '11:15 AM', checkout_time: '11:45 AM',
  visit_purpose: 'Introduction of new Neonatal ICU and pediatric emergency services',
  discussion_summary: 'Doctor expressed strong interest in high-risk newborn transfer support.',
  followup_date: '15/10/2026', visit_photo_url: '',
  duty_date: '06/10/2026', consent_link: 'https://portal.citycare.example/tracking/consent?token=abc123xyz',
  department: 'Emergency & Trauma', checklist_name: 'NABH Core Patient Safety Checklist',
  licence_name: 'Hospital Fire Safety NOC', certificate_no: 'FS-NOC-2024-991', days_remaining: '15', expiry_date: '20/10/2026',
  usage_percent: '92', limit_type: 'User Accounts', hospital_code: 'HSP0014', plan_name: 'Standard Hospital',
  current_usage: '92', max_limit: '100', name: 'Dr. Rajesh', role_name: 'Staff Nurse',
  username: 'nurse.rajesh', portal_url: 'https://portal.citycare.example', temp_password: 'TempPass@2026', expiry_time: '24 hours',
  test_name: 'Serum Potassium', result_value: '6.8 mmol/L', reference_range: '3.5 - 5.0', ack_minutes: '15',
  study_name: 'CT Head', finding: 'Acute subdural hematoma with midline shift', radiologist_name: 'Dr. Ananya Sen',
  vitals_summary: 'BP 80/50, HR 135 bpm, SpO2 88%', early_warning_score: '8', recorded_by: 'Staff Nurse Kavita',
  medicine: 'Inj Meropenem 1g IV', due_time: '10:00 AM', overdue_minutes: '45', nurse_name: 'Staff Nurse Kavita',
  ward_name: 'ICU', patient_count: '8', outgoing_staff: 'Sister Mary', incoming_staff: 'Sister Anita', minutes: '20',
  alert_type: 'Critical Lab Value', last_level: 'Duty Doctor', note_type: 'ICU Daily Round Note', author_name: 'Dr. Arjun Mehta',
  result_count: '2', result_names: 'ABG, Serum Electrolytes', from_location: 'Ward A Bed 12', to_location: 'ICU Bed 4',
  requested_by: 'Dr. Arjun Mehta', bed_code: 'Bed 14', pending_step: 'Pharmacy discharge medication clearance',
  owner_role: 'Pharmacist', alternatives: 'Tab Cefuroxime 500mg', request_type: 'Special Discount Request',
  subject: 'IPD Bill IPDB-2026-0189', shift_date: '06/10/2026',
  difference_amount: '200.00', expected_amount: '16650.00', counted_amount: '16450.00',
  flag_reason: 'Missing doctor approval for 15% discount', cash_amount: '16650.00',
  action_title: 'Recertify fire extinguishers', inspection_name: 'NABH Core Audit', owner_name: 'Facility Manager', due_date: '10/10/2026',
  batch_no: 'B2026-01', drug_name: 'Tab Paracetamol 650mg', quantity: '500 Strips',
  max_users: '100', cap_limit: '30', module_name: 'Live Tracking',
  start_time: '09:00 AM', stop_time: '06:00 PM', checkin_count: '7',
};
