import { prisma } from '../db/prisma';
import { audit } from '../utils/audit';
import { extractVariables } from '../utils/templateRenderer';
import { PRINT_TEMPLATES_13, NOTIFICATION_TEMPLATES_13, IN_APP_TEMPLATES_13, type CatalogueTemplate } from './templateCatalogue';

export const PRINT_TEMPLATES = [
  {
    code: 'PRINT_OPD_PRESCRIPTION',
    name: 'OPD Prescription',
    type: 'print',
    subject: null,
    body: `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  @page { size: A4; margin: 15mm; }
  body { font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 13px; color: #222; margin: 0; padding: 0; }
  .header { border-bottom: 2px solid #005a9c; padding-bottom: 10px; margin-bottom: 15px; }
  .h-title { font-size: 20px; font-weight: bold; color: #005a9c; }
  .patient-box { border: 1px solid #ccc; padding: 8px; border-radius: 4px; margin-bottom: 15px; display: flex; flex-wrap: wrap; }
  .patient-box div { width: 50%; margin-bottom: 4px; }
  .vitals-bar { background: #f0f4f8; padding: 6px 10px; border-radius: 4px; margin-bottom: 15px; font-weight: 500; }
  .section-title { font-weight: bold; font-size: 14px; color: #005a9c; border-bottom: 1px solid #e0e0e0; padding-bottom: 3px; margin: 15px 0 8px 0; }
  table.rx-table { width: 100%; border-collapse: collapse; margin-bottom: 15px; }
  table.rx-table th, table.rx-table td { border: 1px solid #ddd; padding: 6px 8px; text-align: left; }
  table.rx-table th { background: #f9f9f9; }
  .footer { margin-top: 40px; border-top: 1px solid #ccc; padding-top: 10px; display: flex; justify-content: space-between; }
  .page-break { page-break-after: always; }
</style>
</head>
<body>
<div class="header">
  <div class="h-title">{{hospital_name}}</div>
  <div>{{hospital_address}}</div>
</div>
<div class="patient-box">
  <div><strong>Patient:</strong> {{patient_name}} ({{age_gender}})</div>
  <div><strong>UHID:</strong> {{uhid}}</div>
  <div><strong>Doctor:</strong> {{doctor_name}} ({{speciality}})</div>
  <div><strong>Date:</strong> {{visit_date}}</div>
</div>
<div class="vitals-bar">Vitals: {{vitals}}</div>
<div class="section-title">Diagnosis</div>
<p>{{diagnosis}}</p>
<div class="section-title">Rx - Prescribed Medicines</div>
<div>{{medicines}}</div>
<div class="section-title">Investigations Advised</div>
<p>{{lab_orders}}</p>
<div class="section-title">Advice / Instructions</div>
<p>{{advice}}</p>
<div class="footer">
  <div><strong>Next Visit:</strong> {{follow_up_date}}</div>
  <div><strong>Doctor's Signature:</strong> _______________________</div>
</div>
</body>
</html>`,
    variables: ['hospital_name', 'hospital_address', 'uhid', 'patient_name', 'age_gender', 'doctor_name', 'speciality', 'visit_date', 'vitals', 'diagnosis', 'medicines', 'lab_orders', 'advice', 'follow_up_date'],
  },
  {
    code: 'PRINT_IPD_DISCHARGE_SUMMARY',
    name: 'IPD Discharge Summary',
    type: 'print',
    subject: null,
    body: `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  @page { size: A4; margin: 15mm; }
  body { font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 13px; color: #222; }
  .header { text-align: center; border-bottom: 2px solid #005a9c; padding-bottom: 10px; margin-bottom: 15px; }
  .grid { display: flex; flex-wrap: wrap; margin-bottom: 12px; }
  .grid div { width: 50%; margin-bottom: 5px; }
  .section { margin-top: 15px; margin-bottom: 10px; }
  .section-title { font-size: 14px; font-weight: bold; color: #005a9c; border-bottom: 1px solid #ccc; padding-bottom: 2px; }
  .footer { margin-top: 40px; display: flex; justify-content: space-between; }
</style>
</head>
<body>
<div class="header">
  <h2>{{hospital_name}}</h2>
  <h3>IPD DISCHARGE SUMMARY</h3>
</div>
<div class="grid">
  <div><strong>Patient Name:</strong> {{patient_name}} ({{age_gender}})</div>
  <div><strong>UHID:</strong> {{uhid}} | <strong>IPD No:</strong> {{ipd_no}}</div>
  <div><strong>Date of Admission:</strong> {{admission_date}}</div>
  <div><strong>Date of Discharge:</strong> {{discharge_date}}</div>
  <div><strong>Treating Consultant:</strong> {{treating_doctor}}</div>
</div>
<div class="section">
  <div class="section-title">Final Diagnosis</div>
  <p>{{primary_diagnosis}}</p>
</div>
<div class="section">
  <div class="section-title">Clinical Summary & History</div>
  <p>{{clinical_summary}}</p>
</div>
<div class="section">
  <div class="section-title">Hospital Course & Treatment Given</div>
  <p>{{hospital_course}}</p>
</div>
<div class="section">
  <div class="section-title">Discharge Medications</div>
  <p>{{discharge_medications}}</p>
</div>
<div class="section">
  <div class="section-title">Follow-up & Emergency Warning Signs</div>
  <p>{{follow_up_instructions}}</p>
</div>
<div class="footer">
  <div>Prepared By: Resident Medical Officer</div>
  <div>Approved By: {{treating_doctor}}</div>
</div>
</body>
</html>`,
    variables: ['hospital_name', 'uhid', 'ipd_no', 'patient_name', 'age_gender', 'admission_date', 'discharge_date', 'treating_doctor', 'primary_diagnosis', 'clinical_summary', 'hospital_course', 'discharge_medications', 'follow_up_instructions'],
  },
  {
    code: 'PRINT_LAB_REPORT',
    name: 'Laboratory Test Report',
    type: 'print',
    subject: null,
    body: `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  @page { size: A4; margin: 15mm; }
  body { font-family: Arial, sans-serif; font-size: 13px; }
  .header { border-bottom: 2px solid #2e7d32; padding-bottom: 8px; margin-bottom: 12px; }
  .info-bar { display: flex; justify-content: space-between; margin-bottom: 15px; border-bottom: 1px solid #ddd; padding-bottom: 8px; }
  table { width: 100%; border-collapse: collapse; margin-top: 15px; }
  th, td { border: 1px solid #e0e0e0; padding: 8px; text-align: left; }
  th { background-color: #f1f8e9; }
  .footer { margin-top: 50px; display: flex; justify-content: space-between; }
</style>
</head>
<body>
<div class="header">
  <h2>{{hospital_name}} - Department of Pathology</h2>
</div>
<div class="info-bar">
  <div><strong>Patient:</strong> {{patient_name}} ({{age_gender}})<br><strong>UHID:</strong> {{uhid}}</div>
  <div><strong>Sample ID:</strong> {{sample_id}}<br><strong>Date:</strong> {{report_date}}</div>
</div>
<h3>{{test_name}}</h3>
<table>
  <thead>
    <tr>
      <th>Test Investigation</th>
      <th>Observed Value</th>
      <th>Biological Reference Interval</th>
      <th>Unit</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>{{test_name}}</td>
      <td><strong>{{result_value}}</strong></td>
      <td>{{normal_range}}</td>
      <td>{{unit}}</td>
    </tr>
  </tbody>
</table>
<div class="footer">
  <div>Verified By: Medical Lab Technician</div>
  <div>Approved & Signed By:<br><strong>{{pathologist_name}}</strong><br>Consultant Pathologist</div>
</div>
</body>
</html>`,
    variables: ['hospital_name', 'uhid', 'patient_name', 'age_gender', 'sample_id', 'test_name', 'result_value', 'unit', 'normal_range', 'pathologist_name', 'report_date'],
  },
  {
    code: 'PRINT_RADIOLOGY_REPORT',
    name: 'Radiology Diagnostic Report',
    type: 'print',
    subject: null,
    body: `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  @page { size: A4; margin: 15mm; }
  body { font-family: Arial, sans-serif; font-size: 13px; line-height: 1.5; }
  .header { text-align: center; border-bottom: 2px solid #1565c0; padding-bottom: 10px; margin-bottom: 15px; }
  .details { display: flex; justify-content: space-between; margin-bottom: 15px; border-bottom: 1px solid #ccc; padding-bottom: 10px; }
  .title { font-weight: bold; font-size: 15px; color: #1565c0; margin-top: 15px; }
  .footer { margin-top: 60px; text-align: right; }
</style>
</head>
<body>
<div class="header">
  <h2>{{hospital_name}}</h2>
  <h3>Department of Radio-Diagnosis</h3>
</div>
<div class="details">
  <div><strong>Patient:</strong> {{patient_name}} ({{age_gender}})<br><strong>UHID:</strong> {{uhid}}</div>
  <div><strong>Modality:</strong> {{modality}} - {{body_part}}<br><strong>Date:</strong> {{report_date}}</div>
</div>
<div class="title">Clinical History & Indication</div>
<p>{{clinical_history}}</p>
<div class="title">Findings</div>
<p>{{findings}}</p>
<div class="title">Impression</div>
<p><strong>{{impression}}</strong></p>
<div class="footer">
  <p>Digitally Signed By:<br><strong>{{radiologist_name}}</strong><br>Consultant Radiologist</p>
</div>
</body>
</html>`,
    variables: ['hospital_name', 'uhid', 'patient_name', 'age_gender', 'modality', 'body_part', 'clinical_history', 'findings', 'impression', 'radiologist_name', 'report_date'],
  },
  {
    code: 'PRINT_BILLING_RECEIPT',
    name: 'Billing Receipt / Invoice',
    type: 'print',
    subject: null,
    body: `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  @page { size: A4; margin: 15mm; }
  body { font-family: Arial, sans-serif; font-size: 13px; }
  .header { text-align: center; border-bottom: 2px solid #333; padding-bottom: 10px; margin-bottom: 15px; }
  .row { display: flex; justify-content: space-between; margin-bottom: 8px; }
  table { width: 100%; border-collapse: collapse; margin: 15px 0; }
  th, td { border: 1px solid #ccc; padding: 6px 10px; text-align: left; }
  th { background-color: #f5f5f5; }
  .totals { width: 40%; margin-left: auto; margin-top: 10px; }
  .totals div { display: flex; justify-content: space-between; padding: 3px 0; }
  .grand-total { font-size: 15px; font-weight: bold; border-top: 1px solid #000; border-bottom: 1px solid #000; padding: 5px 0; }
  .footer { margin-top: 40px; display: flex; justify-content: space-between; }
</style>
</head>
<body>
<div class="header">
  <h2>{{hospital_name}}</h2>
  <div>GSTIN: {{gstin}}</div>
  <h3>PAYMENT RECEIPT</h3>
</div>
<div class="row">
  <div><strong>Receipt No:</strong> {{receipt_no}}<br><strong>Date:</strong> {{bill_date}}</div>
  <div><strong>Patient Name:</strong> {{patient_name}}<br><strong>UHID:</strong> {{uhid}}</div>
</div>
<div>{{line_items}}</div>
<div class="totals">
  <div><span>Subtotal:</span><span>₹{{subtotal}}</span></div>
  <div><span>Discount:</span><span>₹{{discount}}</span></div>
  <div><span>GST:</span><span>₹{{gst_amount}}</span></div>
  <div class="grand-total"><span>Total Paid:</span><span>₹{{total_amount}}</span></div>
  <div><span>Mode:</span><span>{{payment_mode}}</span></div>
</div>
<div class="footer">
  <div>Thank you for choosing our hospital.</div>
  <div>Cashier: <strong>{{cashier_name}}</strong></div>
</div>
</body>
</html>`,
    variables: ['hospital_name', 'gstin', 'receipt_no', 'uhid', 'patient_name', 'bill_date', 'line_items', 'subtotal', 'discount', 'gst_amount', 'total_amount', 'payment_mode', 'cashier_name'],
  },
  {
    code: 'PRINT_IPD_ESTIMATE',
    name: 'IPD Cost Estimate',
    type: 'print',
    subject: null,
    body: `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  @page { size: A4; margin: 15mm; }
  body { font-family: Arial, sans-serif; font-size: 13px; }
  .header { text-align: center; border-bottom: 2px solid #555; padding-bottom: 10px; margin-bottom: 15px; }
  table { width: 100%; border-collapse: collapse; margin-top: 15px; }
  th, td { border: 1px solid #ddd; padding: 8px 12px; }
  th { background-color: #f7f7f7; text-align: left; }
  .disclaimer { font-size: 11px; color: #666; margin-top: 20px; font-style: italic; }
  .footer { margin-top: 40px; display: flex; justify-content: space-between; }
</style>
</head>
<body>
<div class="header">
  <h2>{{hospital_name}}</h2>
  <h3>ESTIMATED COST OF INPATIENT TREATMENT</h3>
</div>
<p><strong>Patient:</strong> {{patient_name}} | <strong>UHID:</strong> {{uhid}}</p>
<p><strong>Admission Type:</strong> {{admission_type}} | <strong>Room Type:</strong> {{room_type}} | <strong>Estimated Stay:</strong> {{estimated_stay_days}} days</p>
<table>
  <thead>
    <tr><th>Service Category</th><th>Estimated Amount (₹)</th></tr>
  </thead>
  <tbody>
    <tr><td>Room / Bed Rent Charges</td><td>₹{{room_rent_estimate}}</td></tr>
    <tr><td>Surgeon & OT Charges</td><td>₹{{surgery_fee_estimate}}</td></tr>
    <tr><td>Diagnostic Investigations</td><td>₹{{investigations_estimate}}</td></tr>
    <tr><td>Medicines & Consumables</td><td>₹{{medicines_estimate}}</td></tr>
    <tr style="font-weight:bold; background:#eef;"><td>TOTAL ESTIMATE</td><td>₹{{total_estimated_cost}}</td></tr>
  </tbody>
</table>
<div class="disclaimer">
  * Note: This is only a tentative estimate. Actual bill may vary depending on patient clinical condition, complications, medication requirements and length of hospital stay.
</div>
<div class="footer">
  <div>Patient / Attendant Signature</div>
  <div>Prepared By: {{prepared_by}}</div>
</div>
</body>
</html>`,
    variables: ['hospital_name', 'patient_name', 'uhid', 'admission_type', 'room_type', 'estimated_stay_days', 'room_rent_estimate', 'surgery_fee_estimate', 'investigations_estimate', 'medicines_estimate', 'total_estimated_cost', 'prepared_by'],
  },
  {
    code: 'PRINT_BARCODE_WRISTBAND',
    name: 'Patient Wristband (Barcode)',
    type: 'print',
    subject: null,
    body: `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  @page { size: 280mm 25mm; margin: 2mm; }
  body { font-family: monospace, Arial, sans-serif; font-size: 11px; margin: 0; padding: 2px 8px; width: 270mm; height: 22mm; overflow: hidden; display: flex; align-items: center; justify-content: space-between; }
  .p-info { line-height: 1.2; }
  .p-name { font-size: 13px; font-weight: bold; }
  .barcode-box { text-align: center; }
</style>
</head>
<body>
<div class="p-info">
  <div class="p-name">{{patient_name}} ({{age_gender}})</div>
  <div>UHID: {{uhid}} | IPD: {{ipd_no}}</div>
  <div>DOA: {{admission_date}} | Blood: {{blood_group}}</div>
  <div>Allergies: <strong>{{allergies}}</strong></div>
</div>
<div class="barcode-box">
  <div>*{{barcode_data}}*</div>
  <div>{{uhid}}</div>
</div>
</body>
</html>`,
    variables: ['uhid', 'patient_name', 'age_gender', 'ipd_no', 'admission_date', 'barcode_data', 'blood_group', 'allergies'],
  },
  {
    code: 'PRINT_BED_TAG',
    name: 'Bed / Room Tag',
    type: 'print',
    subject: null,
    body: `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  @page { size: 100mm 150mm; margin: 5mm; }
  body { font-family: Arial, sans-serif; font-size: 12px; margin: 0; padding: 5px; }
  .card { border: 2px solid #333; border-radius: 6px; padding: 10px; height: 130mm; box-sizing: border-box; }
  .ward-header { text-align: center; border-bottom: 2px solid #005a9c; padding-bottom: 5px; margin-bottom: 10px; }
  .bed-no { font-size: 22px; font-weight: bold; color: #005a9c; }
  .field { margin-bottom: 8px; }
  .label { font-weight: bold; color: #555; }
  .val { font-size: 13px; }
</style>
</head>
<body>
<div class="card">
  <div class="ward-header">
    <div>{{ward_name}}</div>
    <div class="bed-no">BED: {{bed_number}}</div>
  </div>
  <div class="field"><span class="label">Patient:</span> <span class="val"><strong>{{patient_name}}</strong></span></div>
  <div class="field"><span class="label">Age/Sex:</span> <span class="val">{{age_gender}}</span></div>
  <div class="field"><span class="label">UHID:</span> <span class="val">{{uhid}}</span></div>
  <div class="field"><span class="label">Admission:</span> <span class="val">{{admission_date}}</span></div>
  <div class="field"><span class="label">Doctor:</span> <span class="val">{{treating_doctor}}</span></div>
  <div class="field"><span class="label">Diet:</span> <span class="val">{{diet}}</span></div>
  <div class="field"><span class="label">Precautions:</span> <span class="val"><strong>{{isolation_status}}</strong></span></div>
</div>
</body>
</html>`,
    variables: ['ward_name', 'bed_number', 'patient_name', 'uhid', 'age_gender', 'admission_date', 'treating_doctor', 'diet', 'isolation_status'],
  },
  {
    code: 'PRINT_PATIENT_WRISTBAND',
    name: 'Patient Identification Wristband',
    type: 'print',
    subject: null,
    body: `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  @page { size: 280mm 25mm; margin: 2mm; }
  body { font-family: monospace, Arial, sans-serif; font-size: 11px; margin: 0; padding: 2px 8px; width: 270mm; height: 22mm; overflow: hidden; display: flex; align-items: center; justify-content: space-between; }
  .p-info { line-height: 1.2; }
  .p-name { font-size: 13px; font-weight: bold; }
  .barcode-box { text-align: center; }
</style>
</head>
<body>
<div class="p-info">
  <div class="p-name">{{patient_name}} ({{age_gender}})</div>
  <div>UHID: {{uhid}} | IPD: {{ipd_no}}</div>
  <div>DOA: {{admission_date}} | Blood: {{blood_group}}</div>
  <div>Doctor: {{doctor_name}}</div>
</div>
<div class="barcode-box">
  <div>{{barcode_placeholder}}</div>
  <div>{{uhid}}</div>
</div>
</body>
</html>`,
    variables: ['hospital_name', 'patient_name', 'uhid', 'ipd_no', 'age_gender', 'blood_group', 'barcode_placeholder', 'admission_date', 'doctor_name'],
  },
  {
    code: 'PRINT_IPD_ADMISSION_FACE_SHEET',
    name: 'IPD Admission Face Sheet',
    type: 'print',
    subject: null,
    body: `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  @page { size: A4; margin: 15mm; }
  body { font-family: Arial, sans-serif; font-size: 13px; }
  .header { text-align: center; border-bottom: 2px solid #005a9c; padding-bottom: 10px; margin-bottom: 15px; }
  .grid { display: flex; flex-wrap: wrap; margin-bottom: 12px; }
  .grid div { width: 50%; margin-bottom: 5px; }
</style>
</head>
<body>
<div class="header">
  <h2>{{hospital_name}}</h2>
  <h3>ADMISSION FACE SHEET</h3>
</div>
<div class="grid">
  <div><strong>IPD No:</strong> {{ipd_no}}</div>
  <div><strong>UHID:</strong> {{uhid}}</div>
  <div><strong>Patient Name:</strong> {{patient_name}} ({{age_gender}})</div>
  <div><strong>Admission Date:</strong> {{admission_date_time}}</div>
  <div><strong>Ward / Bed:</strong> {{ward_room_bed}}</div>
  <div><strong>Admitting Doctor:</strong> {{admitting_doctor}}</div>
  <div><strong>Department:</strong> {{department}}</div>
  <div><strong>Primary Diagnosis:</strong> {{primary_diagnosis}}</div>
  <div><strong>Blood Group:</strong> {{blood_group}}</div>
  <div><strong>Emergency Contact:</strong> {{emergency_contact_name}} ({{emergency_contact_phone}})</div>
  <div><strong>Payer Category:</strong> {{payer_category}}</div>
  <div><strong>TPA / Insurance:</strong> {{tpa_insurance_details}}</div>
  <div><strong>MLC Case:</strong> {{mlc_flag}}</div>
  <div><strong>Known Allergies:</strong> {{allergies}}</div>
</div>
</body>
</html>`,
    variables: ['hospital_name', 'ipd_no', 'uhid', 'patient_name', 'age_gender', 'admission_date_time', 'ward_room_bed', 'admitting_doctor', 'department', 'primary_diagnosis', 'blood_group', 'emergency_contact_name', 'emergency_contact_phone', 'payer_category', 'tpa_insurance_details', 'mlc_flag', 'allergies'],
  },
  {
    code: 'PRINT_OPD_BILL',
    name: 'OPD Consultation Bill',
    type: 'print',
    subject: null,
    body: `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  @page { size: A4; margin: 15mm; }
  body { font-family: Arial, sans-serif; font-size: 13px; }
  .header { border-bottom: 2px solid #333; padding-bottom: 10px; margin-bottom: 15px; }
  table { width: 100%; border-collapse: collapse; margin-top: 15px; }
  th, td { border: 1px solid #ddd; padding: 8px; }
</style>
</head>
<body>
<div class="header">
  <h2>{{hospital_name}}</h2>
  <div>{{hospital_address}} | GSTIN: {{gstin}} | CIN: {{cin_reg_no}}</div>
</div>
<div><strong>Bill No:</strong> {{bill_no}} | <strong>Date:</strong> {{bill_date}}</div>
<div><strong>Patient:</strong> {{patient_name}} (UHID: {{uhid}})</div>
<div><strong>Doctor:</strong> {{doctor_name}}</div>
<table>
  <thead><tr><th>#</th><th>Description</th><th>Qty</th><th>Rate</th><th>Discount</th><th>Amount</th></tr></thead>
  <tbody>{{items_table}}</tbody>
</table>
<div>Subtotal: ₹{{subtotal}} | Discount: ₹{{discount}} | GST: ₹{{gst_amount}} | Total: ₹{{total_amount}}</div>
<div>Payment Mode: {{payment_mode}} | Ref: {{transaction_ref}} | Cashier: {{cashier_name}}</div>
</body>
</html>`,
    variables: ['hospital_name', 'hospital_address', 'gstin', 'cin_reg_no', 'bill_no', 'bill_date', 'uhid', 'patient_name', 'doctor_name', 'items_table', 'subtotal', 'discount', 'gst_amount', 'total_amount', 'payment_mode', 'transaction_ref', 'cashier_name'],
  },
  {
    code: 'PRINT_IPD_FINAL_BILL',
    name: 'IPD Final Settlement Bill',
    type: 'print',
    subject: null,
    body: `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  @page { size: A4; margin: 15mm; }
  body { font-family: Arial, sans-serif; font-size: 13px; }
  .header { text-align: center; border-bottom: 2px solid #333; padding-bottom: 10px; margin-bottom: 15px; }
  table { width: 100%; border-collapse: collapse; margin-top: 15px; }
  th, td { border: 1px solid #ddd; padding: 8px; }
</style>
</head>
<body>
<div class="header">
  <h2>{{hospital_name}}</h2>
  <div>{{hospital_address}} | GSTIN: {{gstin}} | Reg: {{cin_reg_no}}</div>
  <h3>IPD FINAL BILL</h3>
</div>
<div>Bill No: {{bill_no}} | Date: {{bill_date}} | IPD No: {{ipd_no}} | UHID: {{uhid}}</div>
<div>Patient: {{patient_name}} ({{age_gender}}) | Admission: {{admission_date}} | Discharge: {{discharge_date}}</div>
<div>Room: {{room_category}} | Primary Doctor: {{primary_doctor}}</div>
<table>
  <thead><tr><th>Particulars</th><th>Amount (₹)</th></tr></thead>
  <tbody>{{itemized_charges_table}}</tbody>
</table>
<div>Gross: ₹{{gross_amount}} | Discount: ₹{{discount_amount}} | Taxable: ₹{{taxable_amount}} | GST: ₹{{gst_amount}} | Net: ₹{{net_amount}}</div>
<div>Advance Paid: ₹{{advance_paid}} | Insurance Approved: ₹{{insurance_approved}} | Balance: ₹{{balance_payable}}</div>
<div>{{payment_summary}}</div>
<div>Signatory: {{authorized_signatory}}</div>
</body>
</html>`,
    variables: ['hospital_name', 'hospital_address', 'gstin', 'cin_reg_no', 'bill_no', 'bill_date', 'ipd_no', 'uhid', 'patient_name', 'age_gender', 'admission_date', 'discharge_date', 'room_category', 'primary_doctor', 'itemized_charges_table', 'gross_amount', 'discount_amount', 'taxable_amount', 'gst_amount', 'net_amount', 'advance_paid', 'insurance_approved', 'balance_payable', 'payment_summary', 'authorized_signatory'],
  },
];

export const INAPP_TEMPLATES = [
  {
    code: 'NOTIF_CRITICAL_LAB_VALUE',
    name: 'Critical Lab Value Alert',
    type: 'in_app',
    subject: null,
    body: 'CRITICAL LAB ALERT: {{test_name}} for patient {{patient_name}} (UHID: {{uhid}}) reported critical value: {{result_value}} (Normal: {{normal_range}}). Location: {{ward_bed}}.',
    variables: ['test_name', 'patient_name', 'uhid', 'result_value', 'normal_range', 'ward_bed'],
  },
  {
    code: 'NOTIF_NEW_ADMISSION_WARD',
    name: 'New Ward Admission Notification',
    type: 'in_app',
    subject: null,
    body: 'New patient {{patient_name}} (UHID: {{uhid}}) admitted to {{ward_name}} at {{bed_no}}. Admitting doctor: {{admitting_doctor}}.',
    variables: ['ward_name', 'bed_no', 'patient_name', 'uhid', 'admitting_doctor'],
  },
  {
    code: 'NOTIF_DOCTOR_ORDER_PLACED',
    name: 'Doctor Clinical Order Placed',
    type: 'in_app',
    subject: null,
    body: 'New doctor order ({{order_type}}) placed for patient {{patient_name}} at {{ward_bed}} by {{doctor_name}}.',
    variables: ['ward_bed', 'patient_name', 'doctor_name', 'order_type'],
  },
  {
    code: 'NOTIF_BILL_DISCOUNT_REQUESTED',
    name: 'Bill Discount Approval Requested',
    type: 'in_app',
    subject: null,
    body: 'Discount of {{discount_amount}} ({{discount_percent}}) requested on bill {{bill_no}} for patient {{patient_name}} by {{requested_by}}.',
    variables: ['bill_no', 'patient_name', 'discount_amount', 'discount_percent', 'requested_by'],
  },
  {
    code: 'NOTIF_INCIDENT_ESCALATED',
    name: 'Clinical / Operational Incident Escalated',
    type: 'in_app',
    subject: null,
    body: 'INCIDENT ESCALATION: {{incident_type}} (Severity: {{severity}}) reported at {{location}} for patient {{patient_name}} by {{reported_by}}.',
    variables: ['incident_type', 'location', 'patient_name', 'severity', 'reported_by'],
  },
  {
    code: 'INAPP_SHIFT_HANDOVER',
    name: 'Shift Handover Notification',
    type: 'in_app',
    subject: null,
    body: 'Shift handover submitted by {{outgoing_nurse}} for {{ward_name}} ({{patient_count}} patients). Acknowledgment required by {{incoming_nurse}}.',
    variables: ['outgoing_nurse', 'ward_name', 'patient_count', 'incoming_nurse'],
  },
  {
    code: 'INAPP_CRITICAL_LAB',
    name: 'Critical Lab Value Alert',
    type: 'in_app',
    subject: null,
    body: 'CRITICAL LAB ALERT: {{test_name}} for patient {{patient_name}} (UHID: {{uhid}}) in {{bed_location}} reported critical value: {{result_value}} (Normal: {{normal_range}}). Treating doctor: {{doctor_name}}.',
    variables: ['test_name', 'patient_name', 'uhid', 'bed_location', 'result_value', 'normal_range', 'doctor_name'],
  },
  {
    code: 'INAPP_EMERGENCY_TRIAGE',
    name: 'Emergency Triage Alert',
    type: 'in_app',
    subject: null,
    body: 'EMERGENCY TRIAGE {{triage_color}}: Patient {{patient_name}} (Age/Sex: {{age_gender}}) arrived in Emergency Bay. Presenting complaint: {{chief_complaint}}. Duty doctor notified.',
    variables: ['triage_color', 'patient_name', 'age_gender', 'chief_complaint'],
  },
  {
    code: 'INAPP_BED_ESCALATION',
    name: 'Bed Crisis Escalation Alert',
    type: 'in_app',
    subject: null,
    body: 'ESCALATION LEVEL {{level}}: Bed crisis in {{ward_type}} - occupancy at {{occupancy_percent}}%. Unassigned admissions: {{unassigned_count}}. Action required by Manager on Duty.',
    variables: ['level', 'ward_type', 'occupancy_percent', 'unassigned_count'],
  },
  {
    code: 'INAPP_OUT_OF_HOURS_APPROVAL',
    name: 'Out-of-Hours Approval Request',
    type: 'in_app',
    subject: null,
    body: 'APPROVAL REQUIRED: Urgent out-of-hours request for {{item_name}} (Amount: {{amount}}) for patient {{patient_name}} in {{department}} requires Manager on Duty clearance.',
    variables: ['item_name', 'amount', 'patient_name', 'department'],
  },
];

/**
 * Seeds the section 7 templates (23 print, 16 notification, 17 in_app) plus the earlier PRINT_* and
 * in_app rows, which are kept for existing clients. Create-only: wording edited by the Super Admin is
 * never overwritten; existing rows are only kept system + active (rule 7). One audit row per create.
 */
export async function seedPrintAndNotificationTemplates() {
  const legacy = [...PRINT_TEMPLATES, ...INAPP_TEMPLATES].map((t) => ({ ...t, subject: undefined }) as unknown as CatalogueTemplate);
  const allRaw = [...PRINT_TEMPLATES_13, ...NOTIFICATION_TEMPLATES_13, ...IN_APP_TEMPLATES_13, ...legacy];
  const seenCodes = new Set<string>();
  const all: CatalogueTemplate[] = [];
  for (const t of allRaw) {
    if (!seenCodes.has(t.code)) {
      seenCodes.add(t.code);
      all.push(t);
    }
  }
  let createdCount = 0;

  for (const t of all) {
    const existing = await prisma.template.findFirst({ where: { code: t.code, hospitalId: null } });
    if (existing) {
      if (!existing.isSystem || existing.status !== 'active') {
        await prisma.template.update({ where: { id: existing.id }, data: { isSystem: true, status: 'active' } });
      }
      continue;
    }
    const created = await prisma.template.create({
      data: {
        code: t.code, name: t.name, type: t.type, subject: t.subject ?? null, body: t.body,
        variables: extractVariables(`${t.subject ?? ''}\n${t.body}`), dltTemplateId: t.dltTemplateId ?? null,
        isSystem: true, status: 'active',
      },
    });
    await audit({ action: 'template.seeded', module: 'templates', entityId: created.id, userRole: 'system', newValues: { code: t.code, type: t.type } });
    createdCount++;
  }

  console.log(`✅ Print, notification and in_app templates: ${createdCount} created (${all.length} shipped)`);
  return { createdCount, updatedCount: 0, total: all.length };
}

// Allow direct CLI invocation
if (require.main === module) {
  seedPrintAndNotificationTemplates()
    .catch((err) => {
      console.error('Failed to seed print and notification templates:', err);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
