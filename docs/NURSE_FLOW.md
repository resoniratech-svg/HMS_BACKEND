# Nurse Portal Flow — Inpatient, Critical Care & Clinical Nursing Backend

A comprehensive end-to-end operational guide for Staff Nurses, Charge Nurses, Nursing Superintendents, ICU/NICU Nurses, OT Scrub/Circulating Nurses, Emergency Triage Nurses, Labour Room Nurses, and Day-care/Dialysis Nurses operating the Multi-Tenant Hospital Management System (HMS) backend.

**Base Path:** `/api/v1/hospital/nurse`  
**Shared Clinical Path:** `/api/v1/hospital/clinical`  
**All protected endpoints require:** `Authorization: Bearer <access_token>`

Standard Response Envelope:
```json
{
  "success": true,
  "data": { ... }
}
```

Standard Error Envelope:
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
1. [Architecture & Multi-Tenancy Overview](#1-architecture--multi-tenancy-overview)
2. [Clinical Safety Guards & Access Control](#2-clinical-safety-guards--access-control)
3. [The 5 Dedicated Nurse Tables (PART T3.2)](#3-the-5-dedicated-nurse-tables-part-t32)
4. [Existing Database Alterations (PART T3.1)](#4-existing-database-alterations-part-t31)
5. [Module 1: Staffing, Bed Assignments & Shift Break Cover](#5-module-1-staffing-bed-assignments--shift-break-cover)
6. [Module 2: Live Ward Board & Bedside Workspace](#6-module-2-live-ward-board--bedside-workspace)
7. [Module 3: Inpatient Admissions & Bed Transfers](#7-module-3-inpatient-admissions--bed-transfers)
8. [Module 4: Vitals, NEWS2 / PEWS & Clinical Escalation Alerts](#8-module-4-vitals-news2--pews--clinical-escalation-alerts)
9. [Module 5: Outpatient (OPD) Vitals Station](#9-module-5-outpatient-opd-vitals-station)
10. [Module 6: Intake-Output Fluid Balance & Continuous Infusions](#10-module-6-intake-output-fluid-balance--continuous-infusions)
11. [Module 7: Medication Administration Record (MAR)](#11-module-7-medication-administration-record-mar)
12. [Module 8: Controlled Drug (Narcotics) Shift Count & Reconciliation](#12-module-8-controlled-drug-narcotics-shift-count--reconciliation)
13. [Module 9: Bedside Blood Transfusion & Adverse Reaction Protocol](#13-module-9-bedside-blood-transfusion--adverse-reaction-protocol)
14. [Module 10: Doctor Verbal Orders, Read-Back & Co-Signature](#14-module-10-doctor-verbal-orders-read-back--co-signature)
15. [Module 11: Nursing Tasks, Delegations & Shift Carry-Over](#15-module-11-nursing-tasks-delegations--shift-carry-over)
16. [Module 12: Diagnostic Specimen Sample Collection](#16-module-12-diagnostic-specimen-sample-collection)
17. [Module 13: Nursing Care Plans & Periodic Goal Evaluations](#17-module-13-nursing-care-plans--periodic-goal-evaluations)
18. [Module 14: Invasive Lines, Drains, Catheters & VIP Phlebitis Scoring](#18-module-14-invasive-lines-drains-catheters--vip-phlebitis-scoring)
19. [Module 15: Pressure Injury Wound Staging & Photo Attachments](#19-module-15-pressure-injury-wound-staging--photo-attachments)
20. [Module 16: Emergency Desk, Acuity Triage & MLC Protocols](#20-module-16-emergency-desk-acuity-triage--mlc-protocols)
21. [Module 17: Code Blue / Resuscitation Event Timeline](#21-module-17-code-blue--resuscitation-event-timeline)
22. [Module 18: Daily Crash Cart Inspection & Tamper-Evident Seals](#22-module-18-daily-crash-cart-inspection--tamper-evident-seals)
23. [Module 19: Operating Theatre (OT) Checklists & Surgical Counts](#23-module-19-operating-theatre-ot-checklists--surgical-counts)
24. [Module 20: PACU Aldrete Scoring & Ward Transfer Clearance](#24-module-20-pacu-aldrete-scoring--ward-transfer-clearance)
25. [Module 21: Critical Care (ICU & NICU) Specialized Flow Sheets](#25-module-21-critical-care-icu--nicu-specialized-flow-sheets)
26. [Module 22: Labour Room Partograph & Newborn Delivery Protocol](#26-module-22-labour-room-partograph--newborn-delivery-protocol)
27. [Module 23: Dialysis Session Flow Sheet & Ultrafiltration Monitoring](#27-module-23-dialysis-session-flow-sheet--ultrafiltration-monitoring)
28. [Module 24: Discharge Readiness, Belongings & Mortuary Body Handover](#28-module-24-discharge-readiness-belongings--mortuary-body-handover)
29. [Module 25: Clinical Incident & Sentinel Event Reporting](#29-module-25-clinical-incident--sentinel-event-reporting)
30. [Module 26: Unit Dashboard & Real-Time Polling Updates](#30-module-26-unit-dashboard--real-time-polling-updates)
31. [Module 27: Regulatory Clinical Reports & PDF Generation](#31-module-27-regulatory-clinical-reports--pdf-generation)
32. [Module 28: Offline Downtime Paper-Chart Recovery & Reconciliation](#32-module-28-offline-downtime-paper-chart-recovery--reconciliation)
33. [Module 29: Automated Background Scheduled Jobs](#33-module-29-automated-background-scheduled-jobs)
34. [Complete API Route Matrix](#34-complete-api-route-matrix)

---

## 1. Architecture & Multi-Tenancy Overview

The Nurse Portal provides the real-time clinical bedside execution tier for the HMS SaaS backend. It operates alongside the Super Admin, Hospital Admin, Receptionist, Doctor, Pharmacy, Lab, and Billing backends on the **same PostgreSQL 16 database and Prisma schema**.

1. **Strict PostgreSQL Row-Level Security (RLS):**
   * Forced RLS on all clinical and nursing tables:
     ```sql
     ALTER TABLE medication_administrations ENABLE ROW LEVEL SECURITY;
     ALTER TABLE medication_administrations FORCE ROW LEVEL SECURITY;
     ```
   * Set on every database session by `tenantContext` middleware:
     ```sql
     SET LOCAL app.hospital_id = '<hospital_uuid>';
     SET LOCAL app.user_id = '<user_uuid>';
     ```
2. **Suspended Hospital Clinical Continuum:**
   * If a hospital subscription is suspended, administrative, billing, and new elective admissions are blocked (`requireHospitalActive`), but **inpatient clinical care for already admitted patients continues without disruption**.
3. **Strict 5 New Tables Rule:**
   * Exactly 5 new tables (`medication_administrations`, `nurse_assignments`, `patient_devices`, `incidents`, `controlled_drug_register`) exist. All other clinical data reuses core tables (`observations`, `clinical_notes`, `tasks`, `handovers`, `service_orders`, `surgeries`, `charges`).

---

## 2. Clinical Safety Guards & Access Control

### 2.1 Middleware Pipeline
Every request to `/api/v1/hospital/nurse` passes through the standard security pipeline:
`authenticate` -> `tenantContext` -> `requirePasswordChanged` -> `requireHospitalActive` -> `authorize(moduleKey, action)` -> `branchScope` -> `nurseAccess(encounterId)` -> `requireNurseCredential` -> `validate(ZodSchema)` -> `controller`.

### 2.2 Dynamic Nurse Access Criteria (`nurseAccess`)
Full charting access to a patient encounter is granted if **ANY** of the following is true:
1. **Direct Active Bed Assignment:** An active row in `nurse_assignments` allocates the patient's current bed to the requesting nurse (primary, break cover, or reassignment).
2. **Duty Roster In-Charge:** The user is logged as `charge_nurse` or `nursing_superintendent` on duty for the patient's ward in `duty_roster` (superintendents cover all hospital wards).
3. **Specialized Area Role:**
   - Active OT/Recovery nurse for a surgery in progress for this patient.
   - Emergency/Triage nurse on duty in the Emergency department for an emergency encounter.
   - OPD vitals nurse on duty in the assigned clinical department today.
   - Dialysis nurse for today's active hemodialysis session.
4. **Receiving Ward Nurse:** The nurse is assigned to the destination ward of an initiated transfer handover.
5. **Active Break-Glass Grant:** A non-expired emergency access grant in `access_grants` with an audited clinical reason.

*If none match, the endpoint returns HTTP 403 `NURSE_ACCESS_DENIED`, or allows only summary ward-board level details (bed code, patient initials, status).*

### 2.3 Statutory Charting Credential Check (`requireNurseCredential`)
* By statutory nursing council regulations, clinical chart entries must record the nurse's valid professional registration number.
* The system checks `users.profile.clinical.registration_no` and verifies that `registration_expiry` is in the future.
* If expired or missing, all chart-writing endpoints reject with **HTTP 403 `CREDENTIAL_INVALID`**.

### 2.4 Second-Person Witness Verification (Dual-Nurse Sign-Off)
* High-risk actions (Controlled drug shift counts, high-alert medication administration, blood product pre-checks, crash cart broken seal verification, and body/belongings releases) require a second licensed nurse.
* The second nurse verifies with her credentials via `POST /nurse/auth/confirm`, which returns a **single-use cryptographic confirmation token valid for 120 seconds**.
* The server consumes this token, confirms `witnessNurseId !== primaryNurseId`, and records both user IDs in the audit log and clinical record.

### 2.5 Patient Wristband Barcode Verification
* Dosing, blood administration, and sample collections require `{ identityMethod: 'scan' | 'manual', scannedValue? }`.
* When `'scan'` is selected, `scannedValue` must match `patient.patientNo` or the hospital wristband token.
* A mismatch immediately aborts the action with **HTTP 409 `PATIENT_MISMATCH`** and logs a security incident.

---

## 3. The 5 Dedicated Nurse Tables (PART T3.2)

```
┌─────────────────────────────────┐       ┌─────────────────────────────────┐
│   medication_administrations    │       │        nurse_assignments        │
├─────────────────────────────────┤       ├─────────────────────────────────┤
│ id (PK, UUID)                   │       │ id (PK, UUID)                   │
│ hospital_id (FK -> hospitals)   │       │ hospital_id (FK -> hospitals)   │
│ patient_id (FK -> patients)     │       │ ward_id (FK -> locations)       │
│ encounter_id (FK -> encounters) │       │ nurse_user_id (FK -> users)     │
│ medication_order_id (FK)        │       │ bed_ids (uuid[])                │
│ service_order_id (FK, blood)    │       │ shift_date (date)               │
│ kind (scheduled/prn/stat/etc.)  │       │ shift_name (varchar)            │
│ due_at, given_at (timestamptz)  │       │ status (active/break_cover/etc.)│
│ given_by, double_checked_by (FK)│       │ break_cover_nurse_id (FK)       │
│ status (due/given/held/refused) │       └─────────────────────────────────┘
│ dose_given, route, batch_no     │
│ infusion, transfusion (JSONB)   │       ┌─────────────────────────────────┐
│ downtime_entry (boolean)        │       │         patient_devices         │
└─────────────────────────────────┘       ├─────────────────────────────────┤
                                          │ id (PK, UUID)                   │
┌─────────────────────────────────┐       │ hospital_id (FK -> hospitals)   │
│            incidents            │       │ patient_id (FK -> patients)     │
├─────────────────────────────────┤       │ encounter_id (FK -> encounters) │
│ id (PK, UUID)                   │       │ device_type (cannula/cvc/foley) │
│ hospital_id (FK -> hospitals)   │       │ inserted_at, inserted_by        │
│ incident_no (varchar)           │       │ anatomical_site, size_gauge     │
│ incident_type (fall/med_error)  │       │ vip_score (0-5 phlebitis score) │
│ severity (near_miss/harm/etc.)  │       │ removed_at, removal_reason      │
│ affected_encounter_id (FK)      │       └─────────────────────────────────┘
│ reported_by, reported_at        │
│ root_cause_review (JSONB)       │       ┌─────────────────────────────────┐
│ status (reported/investigating) │       │    controlled_drug_register     │
└─────────────────────────────────┘       ├─────────────────────────────────┤
                                          │ id (PK, UUID)                   │
                                          │ hospital_id (FK -> hospitals)   │
                                          │ ward_id (FK -> locations)       │
                                          │ drug_item_id (FK -> items)      │
                                          │ physical_count, system_count    │
                                          │ count_discrepancy (integer)     │
                                          │ shift_name, shift_date          │
                                          │ counted_by, witnessed_by (FK)   │
                                          └─────────────────────────────────┘
```

---

## 4. Existing Database Alterations (PART T3.1)

1. **`observations`:**
   - Extended `obs_type` list: `temp`, `pulse`, `bp_sys`, `bp_dia`, `rr`, `spo2`, `o2_support`, `o2_flow`, `avpu`, `gcs`, `pain`, `sugar`, `weight`, `height`, `bmi`, `ews`, `sedation`, `vent_mode`, `fio2`, `peep`, `vent_rate`, `tidal_volume`, `intake`, `output`, `contractions`, `fetal_hr`, `cervix_cm`, `liquor`, `feed`, `phototherapy`, `apgar`, `dialysis_fluid_removed`, `recovery_score`.
   - Added columns: `sub_type varchar(30)`, `note varchar(200)`, `downtime_entry boolean DEFAULT false`.
2. **`clinical_notes`:**
   - Extended `note_type` CHECK: `'nursing_note'`, `'nursing_admission_assessment'`, `'risk_assessment'`, `'care_plan'`, `'care_plan_evaluation'`, `'preop_checklist'`, `'ot_safety_checklist'`, `'ot_counts'`, `'recovery_record'`, `'transfusion_record'`, `'transfer_handover'`, `'discharge_education'`, `'last_offices'`, `'body_handover'`, `'belongings'`, `'partograph_summary'`, `'delivery_nursing'`, `'dialysis_session'`, `'triage'`.
   - Added column: `downtime_entry boolean DEFAULT false`.
3. **`tasks`:**
   - Extended `task_type` CHECK: `'nursing'`, `'sample_collection'`.
   - Added columns: `encounter_id uuid`, `patient_id uuid`, `service_order_id uuid`, `care_plan_note_id uuid`, `not_done_reason text`, `carried_over_count int DEFAULT 0`, `delegated_from uuid`.
4. **`handovers`:**
   - Extended `scope` CHECK: adds `'break_cover'`, `'nurse_shift'`.
5. **`surgeries`:**
   - `readiness.checklist_done` set from pre-op nursing checklist.
   - Implants appended to `surgeries.implants`.
6. **`encounters`:**
   - `discharge.tracker` tracks `{ nursing_ready: { done_at, by } }`.

---

## 5. Module 1: Staffing, Bed Assignments & Shift Break Cover

### 5.1 Shift Assignment Creation
* The Ward In-Charge / Charge Nurse assigns beds to staff nurses at shift commencement:
  ```http
  POST /api/v1/hospital/nurse/staffing/assignments
  {
    "wardId": "123e4567-e89b-12d3-a456-426614174000",
    "nurseUserId": "223e4567-e89b-12d3-a456-426614174001",
    "bedIds": ["bed-1", "bed-2", "bed-3"],
    "shiftName": "Morning",
    "shiftDate": "2026-10-24"
  }
  ```
* Enforces single-active-assignment per bed. Overlapping active assignments for the same bed are flagged.

### 5.2 Break Cover Handover Protocol
* When a nurse leaves for meals or breaks (30–60 min), clinical coverage must not lapse:
  ```http
  POST /api/v1/hospital/nurse/staffing/break-cover
  {
    "assignmentId": "...",
    "coveringNurseUserId": "...",
    "durationMinutes": 45,
    "breakNotes": "Bed 1 IV infusion running at 100ml/hr. Bed 3 post-op vitals due at 14:00."
  }
  ```
* The system transitions the primary assignment to `status = 'break_cover'` and links `break_cover_nurse_id`. The covering nurse immediately gains full charting access under `nurseAccess`.
* Returning from break calls `POST /staffing/break-cover/resume`, returning full primary responsibility.

---

## 6. Module 2: Live Ward Board & Bedside Workspace

### 6.1 Interactive Ward Board (`GET /ward-board`)
* Displays an all-bed grid for the ward with color-coded bed statuses:
  - Green (`available`), Red (`occupied`), Yellow (`cleaning`), Grey (`blocked`).
* For occupied beds, displays real-time patient badges:
  - Current NEWS2 / PEWS score with severity indicator.
  - Active high-alert medication flags (Insulin, Heparin, Narcotics).
  - Number of pending nursing tasks and overdue vitals.
  - Invasive line / catheter dwelling days.

### 6.2 Bedside Workspace (`GET /patients/:encounterId/workspace`)
* Comprehensive single-patient view providing the nurse with:
  - Demographic ribbon (UHID, Name, Age, Gender, Blood Group).
  - Allergy banner (highlighted red if active drug allergies exist; green if NKDA).
  - Active Doctor Medication Orders & next 3 scheduled doses.
  - Invasive devices in situ with insertion date and VIP phlebitis score.
  - Active Care Plan goals and nursing intervention tasks.
  - Latest 24-hour Intake/Output balance total.

---

## 7. Module 3: Inpatient Admissions & Bed Transfers

### 7.1 Receiving Patient into Inpatient Bed
* Front-desk or ER marks the bed allocated; the receiving ward nurse confirms arrival:
  ```http
  POST /api/v1/hospital/nurse/admissions/:encounterId/receive-bed
  {
    "bedId": "bed-101",
    "identityMethod": "scan",
    "scannedValue": "UHID-100234",
    "valublesTaken": true,
    "admittedWithBystander": "Wife (Sunita)"
  }
  ```
* Sets `encounter.status = 'admitted'`, updates bed status to `occupied`, and initialises the initial vital chart.

### 7.2 Comprehensive Nursing Admission Assessment
* Mandatory clinical assessment completed within 2 hours of admission:
  ```http
  POST /api/v1/hospital/nurse/admissions/:encounterId/assessment
  {
    "mobilityScore": "assisted",
    "fallRisk": "high", // Morse Fall Scale >= 45
    "bradenScore": 14,   // Moderate pressure ulcer risk
    "allergiesConfirmed": true,
    "nutritionalStatus": "normal",
    "baselineVitals": { "pulse": 82, "bpSys": 120, "bpDia": 80, "spo2": 98 }
  }
  ```
* Automatically schedules periodic Braden / Morse re-assessments as nursing tasks.

### 7.3 Inter-Ward Transfer Handover
* Transferring a patient (e.g., Ward to ICU):
  - Outgoing nurse initiates transfer note with SBAR summary:
    `POST /admissions/:encounterId/transfer-handover`
  - Receiving nurse inspects patient, verifies wristband, and completes acceptance:
    `POST /admissions/:encounterId/accept-transfer`
  - Transactionally updates `encounters.currentBedId`, records `encounter_locations` departure/arrival timestamps, and frees the previous bed for housekeeping.

---

## 8. Module 4: Vitals, NEWS2 / PEWS & Clinical Escalation Alerts

### 8.1 Physiological Vital Charting
* Vitals logged via `POST /api/v1/hospital/nurse/vitals/:encounterId`:
  ```json
  {
    "pulse": 118,
    "bpSys": 88,
    "bpDia": 56,
    "temp": 38.8,
    "rr": 26,
    "spo2": 91,
    "o2Support": "nasal_cannula",
    "o2Flow": 4,
    "avpu": "voice",
    "painScore": 6
  }
  ```
* Atomically persists individual records in `observations` with `recorded_role = 'nurse'`.

### 8.2 National Early Warning Score 2 (NEWS2) Engine
* Evaluates 7 physiological parameters for adult patients:
  - Respiration rate, $\text{SpO}_2$ scale (Scale 1 standard, Scale 2 hypercapnic respiratory failure), supplemental oxygen, systolic BP, pulse rate, consciousness level (AVPU), and temperature.
* **Extreme Single-Parameter Rule:** Any individual parameter scoring 3 (e.g., Systolic BP $\le 90$ or Pulse $\ge 131$) elevates the risk category to Medium automatically.
* **Escalation Hierarchy:**
  - **NEWS2 Score 1–4 (Low Risk):** Ward nurse monitoring every 4–6 hours.
  - **NEWS2 Score 5–6 or single-parameter 3 (Medium Risk):** Triggers **Level 1 Alert** to Treating Doctor and Ward In-charge; monitoring frequency increased to hourly.
  - **NEWS2 Score $\ge 7$ (High / Critical Risk):** Triggers **Level 2 Emergency Alert** (`vital_abnormal`), notifying the Medical Emergency Team (MET) / ICU registrar; requires urgent medical review within 15 minutes.

### 8.3 Pediatric Early Warning Score (PEWS)
* Applied automatically for patients aged $< 16$ years:
  - Behavior/neurological state, cardiovascular parameters (capillary refill $>2\text{s}$, tachycardia), respiratory parameters (retractions, grunting, tachypnea).
  - Score $\ge 5$ immediately triggers a Level 2 Emergency Alert.

---

## 9. Module 5: Outpatient (OPD) Vitals Station

* Outpatient vitals station triage before doctor consultation:
  ```http
  GET /api/v1/hospital/nurse/opd-vitals/queue?departmentId=...
  POST /api/v1/hospital/nurse/opd-vitals/:encounterId
  {
    "heightCm": 172,
    "weightKg": 74.5,
    "bpSys": 128,
    "bpDia": 82,
    "pulse": 76,
    "spo2": 99,
    "temp": 36.8
  }
  ```
* Computes BMI automatically ($25.18\text{ kg/m}^2$).
* Links recorded observations to the outpatient encounter, updating the queue status for the doctor's consultation desk.

---

## 10. Module 6: Intake-Output Fluid Balance & Continuous Infusions

### 10.1 Fluid Intake & Output Charting
* Intake entries (`POST /intake-output/:encounterId/intake`):
  - `sub_type`: `'oral'`, `'iv'`, `'feed'`, `'blood'`.
* Output entries (`POST /intake-output/:encounterId/output`):
  - `sub_type`: `'urine'`, `'drain'`, `'vomit'`, `'stool'`, `'ng'`, `'other'`.
* Rolling 24-hour summary (`GET /intake-output/:encounterId/summary`):
  - Returns total intake, total output, net balance ($\pm\text{mL}$), and cumulative urine output in $\text{mL/kg/hour}$.
  - Highlights oliguria alarm if urine output $< 0.5\text{ mL/kg/h}$ for 2 consecutive hours.

### 10.2 Continuous IV Infusion Flow Sheet & Titration
* Infusions logged via `POST /mar/:encounterId/infusions`:
  - Events: `'start'`, `'rate_change'`, `'bag_change'`, `'pause'`, `'stop'`.
  - Rate changes automatically post corresponding IV fluid intake volume observations to maintain true fluid balance.

---

## 11. Module 7: Medication Administration Record (MAR)

### 11.1 Scheduled Dosing Lifecycle
* **`POST /mar/:administrationId/give`:**
  - Validates wristband barcode (`scannedValue`).
  - Records `given_at`, `given_by`, `dose_given`, `route`, `site`, `batch_no`.
  - If drug is flagged `isHighAlert: true`, verifies `secondPersonToken` and records `double_checked_by`.
  - Database immutability trigger blocks unauthorized post-administration modification.
* **Exceptions Handling:**
  - `POST /mar/:administrationId/not-given`: records clinical reason (e.g. vomiting, NPO for surgery).
  - `POST /mar/:administrationId/hold`: doctor requested hold pending lab results.
  - `POST /mar/:administrationId/refuse`: patient refusal, requiring doctor intimation.

### 11.2 PRN (Pro Re Nata / As Needed) Medications
* Administering a PRN dose:
  `POST /mar/:encounterId/prn` with `reason` (e.g., "Post-op breakthrough pain 7/10").
* Automatically schedules a mandatory **45-minute post-administration task** in `tasks` to record `prn_effect` (e.g., "Pain score reduced to 2/10").

### 11.3 STAT (Immediate) Orders
* Single immediate dose administration:
  `POST /mar/:encounterId/stat` with barcode verification and immediate closure.

---

## 12. Module 8: Controlled Drug (Narcotics) Shift Count & Reconciliation

* Statutory register for Schedule X / NDPS medications (Morphine, Fentanyl, Pethidine, Midazolam).
* Shift handover count:
  ```http
  POST /api/v1/hospital/nurse/mar/controlled-drugs/count
  {
    "wardId": "icu-ward",
    "drugItemId": "morphine-10mg-ampoule",
    "shiftName": "Night to Morning Handover",
    "physicalCount": 18,
    "secondPersonToken": "<dual_nurse_token>"
  }
  ```
* Server compares `physicalCount` against expected ledger balance from `controlled_drug_register`.
* **Zero Discrepancy Rule:** Any discrepancy ($>0$ or $<0$) immediately logs an incident, alerts the Nursing Superintendent and Chief Pharmacist, and flags the register row for clinical inquiry.

---

## 13. Module 9: Bedside Blood Transfusion & Adverse Reaction Protocol

### 13.1 Pre-Transfusion Verification (2 Nurses at Bedside)
* `POST /mar/:encounterId/transfusions/pre-check`:
  - Both nurses check Blood Bag Unit No, Donor Blood Group, Patient Blood Group, Cross-match compatibility certificate, and Expiry Date.
  - Requires `secondPersonToken`.
  - Initiates baseline vitals logging.

### 13.2 15-Minute Monitoring & Adverse Reaction Halting
* Critical reaction check at 15 minutes:
  `POST /mar/:administrationId/transfusion-check`
* If reaction symptoms occur (Fever $\ge 1^\circ\text{C}$ rise, chills, urticaria, hypotension, dyspnea):
  1. Transfusion status is immediately switched to `'halted'`.
  2. Creates a **Level 2 Emergency Alert** (`transfusion_reaction`).
  3. Sends urgent notifications to the Blood Bank and Treating Consultant.
  4. Auto-generates sample return instructions for blood bag and post-transfusion patient EDTA tubes.

---

## 14. Module 10: Doctor Verbal Orders, Read-Back & Co-Signature

* Emergency telephonic or verbal orders accepted during resuscitation or critical deterioration:
  ```http
  POST /api/v1/hospital/nurse/mar/:encounterId/verbal-order
  {
    "orderingDoctorUserId": "doctor-uuid",
    "drugName": "Inj Furosemide",
    "dose": "40",
    "doseUnit": "mg",
    "route": "IV",
    "emergencyIndication": "Acute pulmonary edema, SpO2 dropping",
    "readBackConfirmed": true
  }
  ```
* The nurse verifies `readBackConfirmed = true`.
* The server creates an active medication order flagged `is_verbal = true` and schedules an administrative task requiring the doctor's digital co-signature within statutory 24 hours.

---

## 15. Module 11: Nursing Tasks, Delegations & Shift Carry-Over

* Daily nursing tasks (`wound_dressing`, `foley_catheter_care`, `rbs_check`, `position_change`):
  - Created manually or generated from clinical care plans and doctor orders.
* **Delegation:** A Senior Nurse can delegate non-invasive tasks to Nursing Aides (`delegated_from = seniorNurseId`).
* **Shift Carry-Over:** Incomplete tasks carry over to the next shift, incrementing `carried_over_count`. Tasks carried over $\ge 2$ times escalate to the Ward Charge Nurse.

---

## 16. Module 12: Diagnostic Specimen Sample Collection

* Blood, urine, and sputum collections linked to `service_orders`:
  ```http
  POST /api/v1/hospital/nurse/tasks/collect-sample
  {
    "serviceOrderId": "order-uuid",
    "identityMethod": "scan",
    "scannedValue": "UHID-100234",
    "specimenBarcode": "LAB-B-998822",
    "collectionSite": "Left antecubital fossa"
  }
  ```
* Updates `service_orders.details` with `{ specimen_barcode, collected_at, collected_by, sent_to_lab_at, collection_assigned_to: 'nurse' }`.

---

## 17. Module 13: Nursing Care Plans & Periodic Goal Evaluations

* Structured Florence Nightingale / NANDA-style care plans:
  - `POST /tasks/:encounterId/care-plans`: establishes Nursing Diagnoses (e.g., "Impaired Gas Exchange"), Expected Outcomes, and Interventions.
  - `POST /tasks/:carePlanId/evaluate`: records progress (`'resolved'`, `'progressing'`, `'unresolved'`) and appends an evaluation note to `clinical_notes`.

---

## 18. Module 14: Invasive Lines, Drains, Catheters & VIP Phlebitis Scoring

### 18.1 Device Insertion & Tracking (`patient_devices`)
* Tracks peripheral IV lines, PICC, Central Venous Lines, Foley Catheters, Intercostal Drains (ICD), and Tracheostomies.
* Logs insertion date, anatomical site, gauge size, and sterile barrier precautions.

### 18.2 Visual Infusion Phlebitis (VIP) Scoring
* Every shift evaluation:
  - Score 0: No signs of phlebitis (continue line).
  - Score 1–2: Slight pain or redness (monitor closely).
  - **Score $\ge 3$:** Erythema, induration, cord formation. Triggers a **Level 1 Device Complication Alert**, prompting immediate catheter removal and re-site.

---

## 19. Module 15: Pressure Injury Wound Staging & Photo Attachments

* Wound assessment records:
  - Staging: Stage 1 (non-blanchable erythema) through Stage 4 (full thickness tissue loss), Unstageable, or Deep Tissue Injury (DTI).
  - Anatomic site, length $\times$ width $\times$ depth in cm, exudate amount, bed tissue color (granulation/slough/eschar).
* **Photo Metadata Attachments:** Secure S3-compatible URLs attached with nurse timestamp for healing progress tracking.

---

## 20. Module 16: Emergency Desk, Acuity Triage & MLC Protocols

### 20.1 Emergency Acuity Triage (5-Level ESI / ATS)
* Acuity Categories:
  - **Level 1 (Resuscitation - Red):** Immediate life threat (cardiac arrest, severe trauma). Triggers **Level 2 Emergency Red Triage Alert** to resuscitation team.
  - **Level 2 (Emergent - Orange):** High risk, chest pain, stroke signs within window. Doctor review $< 10$ mins.
  - **Level 3 (Urgent - Yellow):** Stable vitals, moderate distress, requires multi-resource workup.
  - **Level 4 (Less Urgent - Green):** Minor injuries, single resource.
  - **Level 5 (Non-Urgent - Blue):** Routine OPD complaints presenting to ER.

### 20.2 Medico-Legal Case (MLC) Protocol
* If `isMlc = true` (RTA, assault, poisoning, burns):
  - Generates official MLC Record Number (`MLC-YYYY-XXXXX`).
  - Records police station intimation details, brought-by constable badge number, and alcohol breath analysis.
  - Raises **Level 1 MLC Clinical Alert**.

---

## 21. Module 17: Code Blue / Resuscitation Event Timeline

* Live Code Blue logging during cardiac or respiratory arrest:
  ```http
  POST /api/v1/hospital/nurse/emergency/:encounterId/code-blue
  {
    "eventType": "cpr_cycle",
    "eventTime": "2026-10-24T09:30:00Z",
    "rhythm": "VF",
    "shockEnergyJoules": 200,
    "drugsGiven": [{ "drug": "Adrenaline 1mg IV", "time": "09:31:00Z" }]
  }
  ```
* Provides a real-time countdown timer for 3-minute Adrenaline redosing intervals.
* Event concludes with either Return of Spontaneous Circulation (ROSC) or Termination of Resuscitation certified by the Team Leader.

---

## 22. Module 18: Daily Crash Cart Inspection & Tamper-Evident Seals

* Shift inspection across Emergency, ICU, and OT wards:
  - Oxygen cylinder pressure ($\ge 1000\text{ psi}$ verified).
  - Defibrillator daily self-test and battery charge.
  - Suction apparatus functioning.
  - Airway box (endotracheal tubes, stylets, working laryngoscope bulbs).
  - Tamper-evident lock seal tag number verified.
* If seal is broken or narcotics drawer inspected, **requires dual-nurse verification token**.
* Failing inspection generates a Level 2 Alert to Bio-Medical Engineering.

---

## 23. Module 19: Operating Theatre (OT) Checklists & Surgical Counts

### 23.1 WHO Surgical Safety Checklist
* 3 Crucial Steps:
  1. **Sign In (Before Induction):** Patient identity confirmed, surgical site marked, pulse oximeter working, allergy and difficult airway checked.
  2. **Time Out (Before Incision):** Entire team pause; surgeon, anesthesiologist, and nurse verbally confirm patient, procedure, critical steps, and antibiotic prophylaxis given.
  3. **Sign Out (Before Leaving OT):** Nurse verbally confirms procedure performed, sponge/needle counts correct, and specimen labeled.

### 23.2 4-Stage Surgical Sponge & Instrument Counts
* Tracked at: (1) Initial setup, (2) Before closure of cavity, (3) After closure of cavity, (4) Final skin closure.
* **Count Discrepancy Protocol:** If counts do not tally, surgery cannot proceed to wound dressing without a wound re-exploration or portable surgical X-ray. Triggers an immediate **Level 2 OT Count Discrepancy Alert**.

---

## 24. Module 20: PACU Aldrete Scoring & Ward Transfer Clearance

* Post-Anesthesia Care Unit discharge criteria:
  - Assesses Activity, Respiration, Circulation (BP within 20% of pre-op), Consciousness, and $\text{O}_2$ Saturation.
  - **Strict Threshold Rule:** Total score **must be $\ge 9 / 10$** with conscious airway reflexes before patient transfer to general ward is permitted.

---

## 25. Module 21: Critical Care (ICU & NICU) Specialized Flow Sheets

### 25.1 Adult ICU Mechanical Ventilation Flow Sheet
* Charting:
  - Mode: `'volume_control'`, `'pressure_control'`, `'simv'`, `'cpap_ps'`, `'bipap'`.
  - Parameters: $\text{FiO}_2$ (21–100%), PEEP ($\text{cmH}_2\text{O}$), Tidal Volume ($\text{mL}$), Respiratory Rate, Peak Inspiratory Pressure (PIP).
  - Richmond Agitation-Sedation Scale (RASS: $-5$ to $+4$).
  - Glasgow Coma Scale (GCS: Eye 4, Verbal 5, Motor 6).

### 25.2 Neonatal Intensive Care (NICU) Flow Sheet
* Charting:
  - Precise weight in grams.
  - Incubator / Radiant warmer temperature.
  - Phototherapy monitoring (single, double, LED).
  - Feeds: EBM (Expressed Breast Milk) / Formula via OG/NG tube, gastric aspirate residual volume ($\text{mL}$), and intolerance alert if residue $> 50\%$ of feed.

---

## 26. Module 22: Labour Room Partograph & Newborn Delivery Protocol

### 26.1 Partograph Progression
* Cervical dilatation in cm vs time (Alert Line & Action Line).
* Fetal Heart Rate (FHR), uterine contraction frequency and duration per 10 mins.
* State of liquor: `'intact'`, `'clear'`, `'meconium'`, `'blood'`.
* **Fetal Distress Alert:** FHR $< 110$ bpm (bradycardia), $> 160$ bpm (tachycardia), or thick meconium triggers a **Level 2 Fetal Distress Alert** to the Obstetrician.

### 26.2 Newborn Delivery Record & APGAR Scoring
* Records time of birth, birth weight, sex, singleton/twin.
* Evaluates APGAR Score at 1 minute and 5 minutes (Appearance, Pulse, Grimace, Activity, Respiration).
* **Automatic Neonate Entity Provisioning:** Automatically provisions a new `Patient` row with patient number `BABY-OF-<MOTHER-UHID>` and an associated child `Encounter` linked via `parentEncounterId`.

---

## 27. Module 23: Dialysis Session Flow Sheet & Ultrafiltration Monitoring

* Hemodialysis tracking:
  - Vascular access check (AV Fistula, Graft, Permcath).
  - Pre-dialysis weight vs Dry weight $\rightarrow$ Ultrafiltration (UF) Goal in litres.
  - Heparin loading and maintenance infusion.
  - Blood flow rate ($Q_b$, $150\text{--}400\text{ mL/min}$), Dialysate flow rate ($Q_d$, $500\text{--}800\text{ mL/min}$).
  - Actual fluid removed logged in `observations` as `dialysis_fluid_removed` and integrated into 24-hour output.

---

## 28. Module 24: Discharge Readiness, Belongings & Mortuary Body Handover

### 28.1 Discharge Nursing Readiness Checklist
* Verifies:
  - Patient & family discharge education given.
  - All indwelling devices removed (cannulas, catheters).
  - Take-home medications explained.
  - Follow-up appointment confirmed.
* Sets `encounters.discharge.tracker.nursing_ready = { done_at, by }` to allow billing desk final discharge clearance.

### 28.2 Personal Belongings Release
* Documents inventory of cash, jewellery, mobile devices, and clothes handed over to next-of-kin with dual-nurse witness verification and receiver signature.

### 28.3 Last Offices & Mortuary Body Handover
* Following certified clinical death:
  - Completes Last Offices protocol (lines removed, orifices packed, identification tags attached to wrist and body shroud).
  - Body handover release: verifies mortuary staff or relative photo ID proof, death intimation copy, and police clearance for MLC deaths.

---

## 29. Module 25: Clinical Incident & Sentinel Event Reporting

* Inpatient incident reporting into `incidents`:
  - Categories: `'medication_error'`, `'patient_fall'`, `'needle_stick_injury'`, `'device_malfunction'`, `'specimen_error'`, `'pressure_injury_acquired'`, `'sentinel_event'`.
  - Severity: `'near_miss'`, `'no_harm'`, `'minor'`, `'moderate'`, `'severe'`, `'death'`.
  - Any incident rated `moderate`, `severe`, or `death` triggers a **Level 2 Sentinel Event Alert** to the Medical Director and Quality Assurance head.

---

## 30. Module 26: Unit Dashboard & Real-Time Polling Updates

* **`GET /dashboard`:** Ward occupancy summary, active patients, next-hour due doses count, overdue vitals count, and pending tasks count.
* **`GET /updates?since=<timestamp>`:** High-frequency station polling feed delivering:
  - Newly triggered clinical alerts.
  - Newly prescribed medication orders.
  - Doses due in the upcoming hour.
  - Newly assigned tasks.

---

## 31. Module 27: Regulatory Clinical Reports & PDF Generation

* PDF streams with standard `application/pdf` headers:
  - `GET /reports/ward-census?wardId=...`: Inpatient occupancy census and active diagnosis roster.
  - `GET /reports/mar/:encounterId`: Official 24-hour MAR administration record sheet with allergy warnings and nursing sign-offs.
  - `GET /reports/handover/:handoverId`: SBAR shift handover printout.
  - `GET /reports/belongings-body/:encounterId?type=belongings|body_handover`: Legal personal property release receipt or mortuary release gate pass.

---

## 32. Module 28: Offline Downtime Paper-Chart Recovery & Reconciliation

* When network or server availability is interrupted, nurses maintain standard paper clinical charts.
* Recovery reconciliation (`POST /downtime/batch`):
  - Ingests batch historical observations, clinical notes, and medication doses.
  - Preserves original recorded timestamps from the paper records.
  - Systematically stamps every record with **`downtime_entry: true`**.
* `GET /downtime/audit-log`: Provides hospital accreditation inspectors with an audit trail of all downtime-reconciled records.

---

## 33. Module 29: Automated Background Scheduled Jobs

1. **`nurse-mar-schedule-generator` (`0 */6 * * *`):** Runs every 6 hours; scans active admitted encounters and pre-generates scheduled administration entries for the upcoming 24 hours.
2. **`nurse-overdue-tasks-checker` (`*/30 * * * *`):** Runs every 30 minutes; identifies overdue pending tasks, increments `carried_over_count`, and raises alerts for urgent tasks.
3. **`nurse-crash-cart-reminder` (`0 8 * * *` IST):** Scans all critical wards (ER, ICU, OT) daily at 08:00 AM IST; verifies completion of the daily inspection checklist and triggers an alert if uninspected.

---

## 34. Complete API Route Matrix

| Category | Method | Endpoint Path | Summary | Access Rule |
|---|---|---|---|---|
| **Auth** | `POST` | `/auth/confirm` | Generates 2-min dual-nurse witness token | Authenticated Nurse |
| **Staffing** | `POST` | `/staffing/assignments` | Assign beds to staff nurse for shift | Charge Nurse / Admin |
| **Staffing** | `POST` | `/staffing/break-cover` | Hand over beds for meal/rest break | Charge Nurse / Nurse |
| **Staffing** | `POST` | `/staffing/break-cover/resume` | Resume primary bed assignment after break | Primary Nurse |
| **Ward Board** | `GET` | `/ward-board` | Live ward occupancy & patient acuity board | Nurse on duty |
| **Patients** | `GET` | `/patients/my` | List patients assigned to requesting nurse | Active assignment |
| **Patients** | `GET` | `/patients/:encounterId/workspace`| Full bedside workspace & clinical ribbon | `nurseAccess` |
| **Patients** | `POST` | `/patients/break-glass` | Emergency access grant with reason | Authenticated Nurse |
| **Admissions** | `POST` | `/admissions/:encounterId/receive-bed`| Receive patient into allocated bed | Destination nurse |
| **Admissions** | `POST` | `/admissions/:encounterId/assessment` | Initial nursing admission assessment | `nurseAccess` + Credential |
| **Admissions** | `POST` | `/admissions/:encounterId/transfer-handover`| Initiate inter-ward transfer handover | Current ward nurse |
| **Admissions** | `POST` | `/admissions/:encounterId/accept-transfer`| Accept incoming transferred patient | Receiving ward nurse |
| **Vitals** | `POST` | `/vitals/:encounterId` | Record vitals, NEWS2/PEWS calculation | `nurseAccess` + Credential |
| **Vitals** | `GET` | `/vitals/:encounterId/history` | Historical vitals flow sheet | `nurseAccess` |
| **Vitals** | `POST` | `/vitals/:encounterId/correct` | Clinical error correction with audit | Senior Nurse |
| **OPD Vitals**| `GET` | `/opd-vitals/queue` | Outpatient vitals station queue | OPD Nurse |
| **OPD Vitals**| `POST` | `/opd-vitals/:encounterId` | Record OPD pre-consult vitals & BMI | OPD Nurse + Credential |
| **I/O** | `POST` | `/intake-output/:encounterId/intake` | Chart fluid intake (oral/IV/feed/blood)| `nurseAccess` + Credential |
| **I/O** | `POST` | `/intake-output/:encounterId/output` | Chart fluid output (urine/drain/stool) | `nurseAccess` + Credential |
| **I/O** | `GET` | `/intake-output/:encounterId/summary`| 24-hour rolling balance & urine rate | `nurseAccess` |
| **MAR** | `GET` | `/mar/:encounterId/chart` | Patient Medication Administration Record | `nurseAccess` |
| **MAR** | `POST` | `/mar/:administrationId/give` | Administer scheduled dose with barcode | `nurseAccess` + Credential |
| **MAR** | `POST` | `/mar/:administrationId/not-given` | Mark dose not given with reason | `nurseAccess` + Credential |
| **MAR** | `POST` | `/mar/:encounterId/prn` | Administer PRN dose & set 45m review | `nurseAccess` + Credential |
| **MAR** | `POST` | `/mar/:administrationId/prn-effect`| Record 45m PRN pain/effect outcome | `nurseAccess` + Credential |
| **MAR** | `POST` | `/mar/:encounterId/stat` | Administer immediate STAT dose | `nurseAccess` + Credential |
| **MAR** | `POST` | `/mar/:encounterId/infusions` | Start, titrate, pause continuous IV | `nurseAccess` + Credential |
| **Narcotics** | `POST` | `/mar/controlled-drugs/count` | Shift shift narcotic inventory witness | Dual-Nurse Witness Token |
| **Blood** | `POST` | `/mar/:encounterId/transfusions/pre-check`| Bedside blood 2-nurse verification | Dual-Nurse Witness Token |
| **Blood** | `POST` | `/mar/:administrationId/transfusion-check`| 15m vitals check & adverse reaction | `nurseAccess` + Credential |
| **Verbal Order**| `POST` | `/mar/:encounterId/verbal-order` | Log emergency doctor verbal order | `nurseAccess` + Credential |
| **Tasks** | `POST` | `/tasks` | Create inpatient nursing care task | `nurseAccess` + Credential |
| **Tasks** | `POST` | `/tasks/:taskId/complete` | Complete nursing task | Assigned nurse |
| **Tasks** | `POST` | `/tasks/:taskId/delegate` | Delegate task to assistant nurse / aide | Senior nurse |
| **Specimens** | `POST` | `/tasks/collect-sample` | Collect lab specimen with wristband scan| `nurseAccess` + Credential |
| **Care Plans** | `POST` | `/tasks/:encounterId/care-plans` | Create Florence/NANDA care plan | `nurseAccess` + Credential |
| **Care Plans** | `POST` | `/tasks/:carePlanId/evaluate` | Periodic goal progress evaluation | `nurseAccess` + Credential |
| **Devices** | `POST` | `/devices` | Register inserted cannula, line, catheter| `nurseAccess` + Credential |
| **Devices** | `POST` | `/devices/:deviceId/check` | VIP phlebitis scoring & site check | `nurseAccess` + Credential |
| **Devices** | `POST` | `/devices/:deviceId/remove` | Document device removal & integrity | `nurseAccess` + Credential |
| **Wounds** | `POST` | `/encounters/:encounterId/wounds` | Pressure injury staging & dimensions | `nurseAccess` + Credential |
| **Wounds** | `POST` | `/devices/:deviceId/photos` | Attach photographic wound evidence | `nurseAccess` + Credential |
| **Emergency** | `GET` | `/emergency/board` | Live ER acuity queue (ESI / ATS) | Emergency Nurse |
| **Emergency** | `POST` | `/emergency/:encounterId/triage` | Acuity triage (Red/Orange/Yellow) & MLC | ER Nurse + Credential |
| **Code Blue** | `POST` | `/emergency/:encounterId/code-blue` | Resuscitation timeline & CPR events | ER / ICU Nurse |
| **Crash Cart** | `POST` | `/emergency/crash-cart/inspect` | Daily emergency cart verification | Nurse + Witness (if broken)|
| **OT** | `POST` | `/ot/:surgeryId/preop-checklist` | Pre-op surgical nursing clearance | Ward / OT Nurse |
| **OT** | `POST` | `/ot/:surgeryId/who-checklist` | WHO Sign In / Time Out / Sign Out | OT Circulating Nurse |
| **OT** | `POST` | `/ot/:surgeryId/counts` | 4-stage sponge & instrument counts | OT Scrub & Circulating |
| **PACU** | `POST` | `/ot/:surgeryId/pacu-assessment`| Aldrete recovery score ($\ge 9$ ward) | PACU Nurse |
| **ICU** | `POST` | `/icu/:encounterId/chart` | Vent settings, PEEP, FiO2, RASS, GCS | ICU Nurse + Credential |
| **NICU** | `POST` | `/icu/:encounterId/nicu-chart` | Gram weight, incubator, phototherapy | NICU Nurse + Credential |
| **Labour** | `POST` | `/labour/:encounterId/partograph`| Cervix cm, FHR, contractions, liquor | Labour Nurse + Credential |
| **Labour** | `POST` | `/labour/:encounterId/delivery` | Delivery record, APGAR, baby entity | Labour Nurse + Credential |
| **Daycare** | `POST` | `/daycare/:encounterId/dialysis` | Vascular access, UF goal, heparin, vitals| Dialysis Nurse + Credential |
| **Discharge** | `POST` | `/discharge/:encounterId/education`| Discharge education checklist | `nurseAccess` + Credential |
| **Discharge** | `POST` | `/discharge/:encounterId/nursing-ready`| Mark patient nursing-ready for exit | `nurseAccess` + Credential |
| **Death** | `POST` | `/death/:encounterId/last-offices` | Complete post-mortem last offices | `nurseAccess` + Credential |
| **Death** | `POST` | `/death/:encounterId/belongings`| Hand over personal effects to family | Dual-Nurse Witness Token |
| **Death** | `POST` | `/death/:encounterId/body-handover` | Release deceased body to mortuary | Dual-Nurse Witness Token |
| **Incidents** | `POST` | `/incidents` | Report fall, med error, sentinel event | Any Nurse + Credential |
| **Incidents** | `POST` | `/incidents/:incidentId/review` | Root cause analysis & closure | Nursing Superintendent |
| **Dashboard** | `GET` | `/dashboard` | Ward occupancy, due meds, task counts | Inpatient Nurse |
| **Updates** | `GET` | `/updates?since=` | Real-time incremental station poll | Nurse workstation |
| **Reports** | `GET` | `/reports/ward-census` | Inpatient Bed Occupancy Report PDF | Nurse / Admin |
| **Reports** | `GET` | `/reports/mar/:encounterId` | 24-hour MAR Sheet PDF | Inpatient Nurse |
| **Reports** | `GET` | `/reports/handover/:handoverId` | SBAR Shift Handover Summary PDF | Inpatient Nurse |
| **Reports** | `GET` | `/reports/belongings-body/:encounterId`| Belongings / Body Handover PDF | Inpatient Nurse |
| **Downtime** | `POST` | `/downtime/batch` | Batch paper chart recovery entry | Nurse + Credential |
| **Downtime** | `GET` | `/downtime/audit-log` | Audit reconciliation of downtime records| Nurse In-Charge |

---

*Document Version: 1.0.0 (Production Release)*  
*Module: Hospital Inpatient & Critical Care Nursing (`src/modules/hospital/nurse/`)*  
*Compliance: JCI, NABH & Statutory State Nursing Council Standards*
