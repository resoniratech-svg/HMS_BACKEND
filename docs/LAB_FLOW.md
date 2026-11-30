# Laboratory & Blood Bank Portal Flow — Diagnostic, Histopathology, Microbiology & Transfusion Medicine Backend

A comprehensive end-to-end operational guide for Phlebotomists, Lab Technicians, Senior Technologists, Quality Managers, Pathologists, Microbiologists, Histopathologists, and Blood Bank Technicians operating the Multi-Tenant Hospital Management System (HMS) backend.

**Base Path:** `/api/v1/hospital/lab`  
**Interface Bridge Path:** `/api/v1/hospital/lab/interface`  
**Shared Clinical Path:** `/api/v1/hospital/clinical`  
**All protected endpoints require:** `Authorization: Bearer <access_token>` (or `X-Lab-Interface-Key` for analyser bridge)

### Standard Response Envelope:
```json
{
  "success": true,
  "data": { ... }
}
```

### Standard Error Envelope:
```json
{
  "success": false,
  "code": "ERROR_CODE",
  "message": "Human readable description",
  "details": {}
}
```

---

## Table of Contents
1. [Architecture & Access Control](#1-architecture--access-control)
2. [Database Schema & Dedicated Tables (PART T3)](#2-database-schema--dedicated-tables-part-t3)
3. [The 18 End-to-End Operational Flows](#3-the-18-end-to-end-operational-flows)
   - [Flow 1: Routine OPD Collection & Accessioning](#flow-1-routine-opd-collection--accessioning)
   - [Flow 2: Bedside IPD Sample Collection](#flow-2-bedside-ipd-sample-collection)
   - [Flow 3: STAT Emergency Workflow](#flow-3-stat-emergency-workflow)
   - [Flow 4: Specimen Rejection & Automated Recollection Task](#flow-4-specimen-rejection--automated-recollection-task)
   - [Flow 5: Automated Analyser Result Ingestion via Interface Bridge](#flow-5-automated-analyser-result-ingestion-via-interface-bridge)
   - [Flow 6: Manual Result Entry & Safe Formula Evaluation](#flow-6-manual-result-entry--safe-formula-evaluation)
   - [Flow 7: Biological Reference Ranges Flagging & Delta Check](#flow-7-biological-reference-ranges-flagging--delta-check)
   - [Flow 8: Critical Value Detection & Telephone Read-Back Communication Log](#flow-8-critical-value-detection--telephone-read-back-communication-log)
   - [Flow 9: Daily QC Run, Westgard Multi-Rule Evaluation & Gating](#flow-9-daily-qc-run-westgard-multi-rule-evaluation--gating)
   - [Flow 10: Pathologist Review, Digital Verification & Batch Approval](#flow-10-pathologist-review-digital-verification--batch-approval)
   - [Flow 11: Final Report Release, Multichannel Notification & PDF Generation](#flow-11-final-report-release-multichannel-notification--pdf-generation)
   - [Flow 12: Post-Approval Report Amendment](#flow-12-post-approval-report-amendment)
   - [Flow 13: Microbiology Staged Workflow & Automated MDR Infection Alert](#flow-13-microbiology-staged-workflow--automated-mdr-infection-alert)
   - [Flow 14: Histopathology/Cytology Staged Examination & Slide Tracking](#flow-14-histopathologycytology-staged-examination--slide-tracking)
   - [Flow 15: Outsourced Test Batch Dispatch & Partner PDF Ingestion](#flow-15-outsourced-test-batch-dispatch--partner-pdf-ingestion)
   - [Flow 16: Blood Bank End-to-End Transfusion Workflow](#flow-16-blood-bank-end-to-end-transfusion-workflow)
   - [Flow 17: Home Phlebotomy Doorstep Collection](#flow-17-home-phlebotomy-doorstep-collection)
   - [Flow 18: Shift Handover Auto-Draft & Continuity Sign-off](#flow-18-shift-handover-auto-draft--continuity-sign-off)
4. [Background Scheduled Automations](#4-background-scheduled-automations)

---

## 1. Architecture & Access Control

### 1.1 Middleware Order of Execution
```
Request
  │
  ▼
authenticate ───────────────► Verifies JWT access token
  │
  ▼
tenantContext ──────────────► Enforces RLS with hospital_id isolation
  │
  ▼
requirePasswordChanged ─────► Ensures initial password has been rotated
  │
  ▼
requireHospitalActive ──────► Verifies subscription (inpatient/emergency care continues)
  │
  ▼
authorize('lab', action) ───► Verifies role permissions (roles.permissions ∩ package modules)
  │
  ▼
branchScope ────────────────► Scopes queries to location / branch
  │
  ▼
labAccess ──────────────────► Limits patient data exposure strictly to lab orders / specimens
  │
  ▼
validate ───────────────────► Zod schema validation
  │
  ▼
Controller Execution
```

### 1.2 Clinical Credentials & Identity Guards
- **Pathologist Credential Enforcement:** Approve, sign, amend, QC override, and test master edits strictly require an active medical registration number with a valid future expiry date in `user.profile.clinical.registration_no` and `registration_expiry`. If missing or expired, HTTP `403 CREDENTIAL_INVALID` is returned.
- **Positive Patient Identification (Rule 2):** Doorstep phlebotomy, counter accessioning, and blood issue strictly require identity confirmation `{ identityMethod: 'scan' | 'manual', scannedValue? }`. Scanned wristband / UHID mismatch triggers HTTP `409 PATIENT_MISMATCH` and is logged in the audit trail.
- **Restricted Tests (Rule 18):** Tests flagged `restricted: true` (e.g. HIV Western Blot, Beta-HCG, genetic screening) are restricted to the processing technician and validating pathologist.

---

## 2. Database Schema & Dedicated Tables (PART T3)

The laboratory portal creates **exactly 7 new tables** in PostgreSQL:

| Table Name | Primary Role | Key Columns / Constraints |
|---|---|---|
| `specimens` | Sample accessioning & physical container tracking | `barcode`, `sample_type`, `container`, `section`, `status`, `recollection_of_id`, `storage`, `outsourced` |
| `lab_results` | Numerical, text, and qualitative parameter values | `specimen_id`, `service_order_id`, `test_code`, `parameter_code`, `flag`, `is_rerun`, `formula_evaluated` |
| `lab_reports` | Immutable diagnostic final reports & amendments | `report_no`, `status`, `is_amended`, `amendment_of_id`, `signed_by`, `signed_at`, `pdf_url` |
| `qc_runs` | Internal QC runs & Westgard multi-rule evaluations | `analyser_code`, `control_level`, `value_num`, `z_score`, `rule_result`, `rules_broken`, `override` |
| `blood_donors` | Blood donors, deferrals & donation bleeds | `donor_no`, `donor_type`, `blood_group`, `status`, `screening`, `deferral` |
| `blood_units` | Blood components, bags & shelf-life tracking | `unit_no`, `component`, `blood_group`, `volume_ml`, `expires_at`, `tests` (TTI), `status` |
| `crossmatches` | Recipient crossmatch requests & reservations | `request_no`, `patient_samples`, `tests`, `reserved_until`, `status`, `emergency_issue`, `reaction` |

---

## 3. The 18 End-to-End Operational Flows

### Flow 1: Routine OPD Collection & Accessioning
1. Patient pays for lab order at billing counter. `service_orders.lab_status` transitions to `'to_collect'`.
2. Phlebotomist looks up order queue: `GET /api/v1/hospital/lab/collection/queue`.
3. Phlebotomist generates barcodes: `POST /api/v1/hospital/lab/collection/labels`.
4. Phlebotomist confirms patient identity, collects specimen: `POST /api/v1/hospital/lab/collection/record`.
5. Specimen arrives at lab central accessioning counter: `POST /api/v1/hospital/lab/receipt/receive-batch`.

#### Request Example (Collect):
```http
POST /api/v1/hospital/lab/collection/record
Content-Type: application/json
Authorization: Bearer <token>

{
  "orderIds": ["a1b2c3d4-0001-4000-8000-111122223333"],
  "sampleType": "whole_blood",
  "container": "edta",
  "section": "hematology",
  "collectedWhere": "counter",
  "identity": {
    "identityMethod": "scan",
    "scannedValue": "PAT-2026-0042"
  },
  "conditions": { "fasting": true }
}
```

#### Response Example:
```json
{
  "success": true,
  "data": {
    "id": "spec-uuid-8899",
    "barcode": "BAR-000452",
    "status": "collected",
    "collectedAt": "2026-10-31T10:00:00.000Z"
  }
}
```

---

### Flow 2: Bedside IPD Sample Collection
1. Treating doctor orders CBC and Serum Creatinine for an admitted inpatient.
2. Order is auto-released; a `sample_collection` task is generated for the ward nurse/phlebotomist.
3. Nurse scans patient wristband at bedside, prints/attaches labels, records collection:
```http
POST /api/v1/hospital/lab/collection/record
{
  "orderIds": ["ord-uuid-5555"],
  "sampleType": "serum",
  "container": "plain_clot",
  "section": "biochemistry",
  "collectedWhere": "bedside",
  "identity": { "identityMethod": "scan", "scannedValue": "PAT-IPD-998" }
}
```
4. Nurse sends sample via pneumatic tube or porter: `POST /api/v1/hospital/lab/collection/dispatch-transit` (status becomes `'in_transit'`).
5. Lab technician receives sample on receipt workbench.

---

### Flow 3: STAT Emergency Workflow
1. Emergency physician orders `priority = 'stat'` Cardiac Enzymes (Troponin-I, CK-MB).
2. Order appears instantly on `GET /api/v1/hospital/lab/stat-board` with countdown to 60-minute TAT.
3. Automated 5-minute background job (`lab-stat-tracking`) monitors elapsed time. If age reaches 45 minutes without result entry, an escalating alert triggers directly to duty doctor and lab in-charge.
4. Lab technician tests sample with top priority on analyser.
5. Pathologist validates and releases results within SLA.

---

### Flow 4: Specimen Rejection & Automated Recollection Task
1. Lab accessioning identifies hemolyzed sample:
```http
POST /api/v1/hospital/lab/receipt/specimens/spec-uuid-8899/reject
{
  "reason": "hemolyzed",
  "note": "Grossly hemolyzed. Potassium and enzymes cannot be reliably determined.",
  "triggerRecollection": true
}
```
2. System automatically:
   - Sets `specimens.status = 'rejected'`
   - Updates `service_orders.lab_status = 'rejected'`
   - Generates a `recollection` task assigned to ward phlebotomist
   - Sends notification to treating doctor.

---

### Flow 5: Automated Analyser Result Ingestion via Interface Bridge
1. Hospital LIS middleware queries pending worklist for automated hematology analyser:
```http
GET /api/v1/hospital/lab/interface/worklist?analyser=SYSMEX_XN550
X-Lab-Interface-Key: sec_live_interface_hash_abc123
```
2. Analyser runs sample and posts raw JSON parameters:
```http
POST /api/v1/hospital/lab/interface/results
X-Lab-Interface-Key: sec_live_interface_hash_abc123

{
  "analyserCode": "SYSMEX_XN550",
  "barcode": "BAR-000452",
  "results": [
    { "parameterCode": "HB", "value": "13.8", "unit": "g/dL", "instrumentFlag": "N" },
    { "parameterCode": "WBC", "value": "7800", "unit": "/uL", "instrumentFlag": "N" },
    { "parameterCode": "PLT", "value": "240000", "unit": "/uL", "instrumentFlag": "N" }
  ]
}
```
3. System matches specimen by barcode, evaluates biological ranges, and flags results automatically.

---

### Flow 6: Manual Result Entry & Safe Formula Evaluation
1. Technician enters Serum Creatinine (1.1 mg/dL) for an adult male.
2. `safeFormulaEvaluator` evaluates mathematical AST for eGFR (MDRD / CKD-EPI formula):
   - Whitelisted math tokens only (`Math.pow`, `Math.log`, `Math.exp`). Zero `eval()` usage.
3. Computed result `EGFR` is calculated and saved with `formula_evaluated: true`.

---

### Flow 7: Biological Reference Ranges Flagging & Delta Check
1. Result Engine resolves age in days (from `patient.dob`), gender, and pregnancy flag.
2. Selects matching interval from test master. Flags values:
   - `LL`: Critical low
   - `L`: Below reference low
   - `N`: Normal
   - `H`: Above reference high
   - `HH`: Critical high
3. **Delta Check:** If previous approved result within 72 hours exists and variation exceeds `delta_percent` threshold (e.g. Potassium changes by > 20%), sets `deltaCheck = { alert: true, changePercent: 32 }`.

---

### Flow 8: Critical Value Detection & Telephone Read-Back Communication Log
1. Potassium enters at 6.8 mmol/L (`critical_high = 6.0`). Flagged `HH`.
2. Order flagged `is_critical = true`. Critical escalation service triggers immediate alert.
3. Lab technician phones treating ICU doctor and logs read-back confirmation:
```http
POST /api/v1/hospital/lab/critical/orders/ord-uuid-1234/call-log
{
  "calledTo": "Dr. Sarah Jenkins",
  "contactNumber": "Ext 401 (ICU)",
  "readBackConfirmed": true,
  "notes": "Informed high Potassium 6.8 mmol/L. Repeat ECG ordered."
}
```

---

### Flow 9: Daily QC Run, Westgard Multi-Rule Evaluation & Gating
1. Lab technician runs morning controls on Biochemistry Analyser (Cobas c311):
```http
POST /api/v1/hospital/lab/qc/run
{
  "analyserCode": "COBAS_C311",
  "controlLevel": "level_1",
  "controlLot": "LOT-QC-2026",
  "testCode": "GLU",
  "parameterCode": "GLUCOSE",
  "valueNum": 118,
  "targetMean": 100,
  "targetSd": 5
}
```
2. Westgard engine evaluates Z-score (+3.6 SD). Triggers `1-3s (Reject)`.
3. Daily QC Status Board gates test approval: Pathologist cannot approve clinical results until control is re-run and passed or overridden with written clinical justification.

---

### Flow 10: Pathologist Review, Digital Verification & Batch Approval
1. Pathologist opens approval queue: `GET /api/v1/hospital/lab/approval/queue`.
2. Pathologist credential checked (`registration_no` valid and unexpired).
3. Pathologist approves batch of normal reports:
```http
POST /api/v1/hospital/lab/approve-batch
{
  "orderIds": ["ord-1", "ord-2", "ord-3"]
}
```
4. System sets `lab_status = 'approved'`, records digital signature, and triggers report generator.

---

### Flow 11: Final Report Release, Multichannel Notification & PDF Generation
1. Pathologist releases report to patient and doctor portal:
```http
POST /api/v1/hospital/lab/reports/rep-uuid-9901/release-patient
```
2. System compiles vector-sharp PDF using `pdfkit`:
   - Header with NABL accreditation badge and hospital branding
   - Test results table with units, flags, biological reference ranges
   - Cumulative previous 3-result trend comparison
   - Barcode and QR code for report validation
   - Digital signature block of pathologist.
3. SMS / WhatsApp notification sent with secure download link.

---

### Flow 12: Post-Approval Report Amendment
1. Doctor requests revision due to clinical dilution rerun.
2. Pathologist amends approved report:
```http
POST /api/v1/hospital/lab/reports/rep-uuid-9901/amend
{
  "reason": "Sample rerun at 1:10 dilution confirms high titre",
  "correctedResults": [
    { "parameterCode": "BETA_HCG", "value": "15000", "unit": "mIU/mL" }
  ]
}
```
3. Original report marked `is_amended = true`. New version created with `amendment_of_id` link. Generated PDF displays bold watermark: **AMENDED REPORT**.

---

### Flow 13: Microbiology Staged Workflow & Automated MDR Infection Alert
1. Day 1: Gram stain reported (Gram-negative bacilli).
2. Day 2: Preliminary preliminary release to doctor: `POST /api/v1/hospital/lab/microbiology/specimens/spec-1/preliminary`.
3. Day 3: Identification & Antibiotic Sensitivity Testing (AST):
```http
POST /api/v1/hospital/lab/microbiology/specimens/spec-1/identification
{
  "organism": "Klebsiella pneumoniae",
  "colonyCount": "> 10^5 CFU/mL",
  "ast": [
    { "antibiotic": "Meropenem", "mic": ">= 16", "interpretation": "R" },
    { "antibiotic": "Colistin", "mic": "<= 2", "interpretation": "S" }
  ]
}
```
4. Carbapenem resistance detected $\rightarrow$ system automatically fires **Multi-Drug Resistant (MDR) Infection Control Alert** to hospital epidemiologist and ward charge nurse.

---

### Flow 14: Histopathology/Cytology Staged Examination & Slide Tracking
1. Tissue specimen grossed: container description, size, orientation, number of cassettes logged.
2. Tissue processing & paraffin blocks cast: `POST /api/v1/hospital/lab/histopathology/cases/histo-1/blocks`.
3. Microtome cutting & H&E slide staining: `POST /api/v1/hospital/lab/histopathology/cases/histo-1/slides`.
4. Pathologist enters microscopy, margins, and diagnostic code:
```http
POST /api/v1/hospital/lab/histopathology/cases/histo-1/diagnosis
{
  "microscopicDescription": "Invasive ductal carcinoma, Grade 2...",
  "diagnosis": "Infiltrating Ductal Carcinoma of Breast",
  "icdO": "8500/3",
  "stagingTnm": "pT2 pN1a cM0"
}
```
5. Archival tracking: Block logged into storage rack and shelf.

---

### Flow 15: Outsourced Test Batch Dispatch & Partner PDF Ingestion
1. Rare genetic test (Karyotyping) ordered.
2. Lab packages specimen into dispatch batch to external partner lab (`party_type = 'lab_partner'`).
3. Turnaround SLA tracked (`expected_at`).
4. Partner returns PDF and transcribed results:
```http
POST /api/v1/hospital/lab/outsourced/batches/batch-001/receive-results
{
  "specimenId": "spec-rare-1",
  "partnerReportUrl": "https://s3.amazonaws.com/partner-reports/karyo-001.pdf",
  "transcribedResults": { "KARYOTYPE": "46,XY normal male karyotype" }
}
```

---

### Flow 16: Blood Bank End-to-End Transfusion Workflow
1. Voluntary donor registers at blood bank: `POST /api/v1/hospital/lab/blood-bank/donors`.
2. Physical screening: Weight 70 kg, Hb 14.5 g/dL $\rightarrow$ eligible.
3. Whole blood bag bled: `POST /api/v1/hospital/lab/blood-bank/donors/donor-1/bleed`.
4. Mandatory TTI testing: HIV, HBsAg, HCV, Syphilis, Malaria, Antibody Screen all non-reactive.
5. Component separation into PRBC, Platelets, FFP.
6. Ward requests 1 unit PRBC for bleeding patient.
7. Two-sample rule verified. Recipient ABO grouping and compatibility crossmatch performed:
```http
POST /api/v1/hospital/lab/blood-bank/crossmatch/cm-1/test
{ "unitId": "unit-prbc-101", "method": "gel_card", "result": "compatible" }
```
8. Unit issued with recipient wristband scan verification:
```http
POST /api/v1/hospital/lab/blood-bank/crossmatch/cm-1/issue
{
  "unitIds": ["unit-prbc-101"],
  "issuedToNurse": "Nurse Alice",
  "identity": { "identityMethod": "scan", "scannedValue": "PAT-998" }
}
```
9. Billing charge posted automatically to patient folio (`charges.source_type = 'blood_bank'`).
10. Unused unit return rule (Rule 15): If ward returns unit within $\le$ 30 minutes with cold chain intact, restocked into inventory; else discarded.

---

### Flow 17: Home Phlebotomy Doorstep Collection
1. Patient books home collection: `POST /api/v1/hospital/lab/home-collections`.
2. Dispatched to phlebotomist: `POST /api/v1/hospital/lab/home-collections/task-1/assign`.
3. Phlebotomist starts trip: `POST /api/v1/hospital/lab/home-collections/task-1/start`.
4. Phlebotomist verifies patient identity at doorstep, collects blood tubes, and captures fee:
```http
POST /api/v1/hospital/lab/home-collections/task-1/collect
{
  "identity": { "identityMethod": "scan", "scannedValue": "PAT-0042" },
  "specimens": [
    { "orderIds": ["ord-1"], "sampleType": "whole_blood", "container": "edta" }
  ],
  "paymentCollected": { "amount": 650, "paymentMode": "upi" }
}
```
5. Phlebotomist returns to central accessioning and completes handover: `POST /api/v1/hospital/lab/home-collections/task-1/handover`.

---

### Flow 18: Shift Handover Auto-Draft & Continuity Sign-off
1. End of shift approaches. Outgoing technician generates draft:
```http
GET /api/v1/hospital/lab/handover/draft
```
2. System pre-populates all pending items: unprocessed specimens, unverified results, unapproved reports, open critical values, active STAT orders, pending recollections, pending outsourced batches, open blood requests.
3. Outgoing technician submits handover:
```http
POST /api/v1/hospital/lab/handover
{
  "shiftName": "Morning Shift (07:00 - 15:00)",
  "outgoingNotes": "Analyser 2 underwent routine probe wash. 3 STAT troponins in progress in ICU."
}
```
4. Incoming technician reviews and confirms acceptance:
```http
POST /api/v1/hospital/lab/handover/handover-1/acknowledge
```

---

## 4. Background Scheduled Automations

| Job Name | Frequency / Cron | Operational Function |
|---|---|---|
| `lab-stat-tracking` | Every 5 min | Escalates STAT orders approaching or exceeding 60-minute TAT |
| `lab-tat-breach-alerts` | Every 15 min | Flags and creates alerts for orders exceeding `tat_due_at` |
| `lab-transit-delay-alerts` | Every 15 min | Warns when specimens remain in transit $> 60$ minutes without receipt |
| `lab-crossmatch-expiry` | Hourly (`0 * * * *`) | Automatically releases reserved blood units back to inventory |
| `lab-daily-qc-due` | Daily 07:00 (`0 7 * * *`) | Reminds technicians of morning QC runs across active analysers |
| `lab-reagent-expiry-warning` | Daily 07:00 (`0 7 * * *`) | Warns of reagents expiring within 30 days or expired open lot stability |
| `lab-blood-unit-expiry-alert` | Daily 08:00 (`0 8 * * *`) | Alerts blood bank staff of units expiring within 48 hours |
| `lab-shift-handover-reminder` | Shift Ends (`45 6,14,22 * * *`) | Reminds staff to complete and submit handover before leaving |
| `lab-credential-and-discard-check` | Daily 06:00 (`0 6 * * *`) | Alerts pathologists of credential expiry within 30 days; marks expired retained specimens as discarded |
