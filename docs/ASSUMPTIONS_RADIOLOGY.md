# Assumptions & Operational Decisions: Radiology Portal Backend

This document records the core assumptions, operational rules, and architectural decisions for the **Radiology Portal Backend (REST API)** in accordance with **PART A**, **PART B**, **PART C**, and **PART T1 - T8** of the specification.

---

## 1. Statutory Roles, Sub-Roles & Credential Governance

1. **Role Identification & Sub-Roles (PART B, T2):**
   * Primary Role Code: `radiology`.
   * Standard Sub-Roles supported:
     * `radiology_desk`: Receives released orders, schedules machine/room slots, dispatches preparation instructions, checks in patients, prints/issues films and CDs, and manages the radiology reception queue.
     * `radiology_technician`: Safety screening, patient positioning, performs scans (including bedside/portable X-ray in wards/ICU), logs contrast agent administration, records radiation dose and consumables, uploads images, marks studies scanned, and performs daily equipment checks.
     * `radiologist`: Protocols imaging studies (e.g. with/without contrast), supervises contrast administration and interventional procedures, drafts/signs reports, issues preliminary reports for emergencies, logs critical finding calls, approves department-shared report templates, signs PC-PNDT Form F declarations, reviews outsourced teleradiology reads, and exercises Radiology In-Charge duties (schedules, radiation safety, legal registers).

2. **Radiologist Clinical Credential Verification (PART T2):**
   * Drafting preliminary reports, digital signing, issuing addenda, authoring amendments, and completing PC-PNDT Form F doctor declarations strictly require an active medical council registration.
   * Verified against `users.profile.clinical.registration_no` with `registration_expiry` strictly in the future.
   * If missing or expired, the operation is blocked with HTTP 403 `CREDENTIAL_INVALID`.
   * A daily 06:00 IST cron job audits expiring registrations, suspends signing privileges, and alerts the radiologist and Hospital Admin.

3. **PC-PNDT Authorization Gate (PART T2, C8):**
   * Under the Pre-Conception and Pre-Natal Diagnostic Techniques (PC-PNDT) Act, obstetric ultrasound scans may only be performed and signed:
     - On ultrasound machines with an active registration certificate registered in `compliance_records` (`record_type = 'licence'`).
     - By radiologists explicitly registered and listed in `hospital_settings.radiology.pcpndt_authorised_user_ids`.
   * If either check fails, the operation is blocked with HTTP 403 `PCPNDT_NOT_AUTHORISED`.

4. **Clinical Operational Boundaries (What Radiology Staff CANNOT Do - PART B):**
   * Radiology staff **cannot**:
     * Alter service tariffs, pricing items, or collect patient billing payments at the radiology desk (all billing and cash handling occur at reception/cashier).
     * Place new diagnostic orders on their own (a radiologist may recommend an additional study, which creates an unbilled `service_order` with `addon_status = 'requested'` that requires the ordering doctor's explicit confirmation before billing and scheduling).
     * View general clinical progress notes, doctor prescriptions, or full medical history outside the imaging order's clinical question and diagnosis text shared by the clinician.
     * Release a diagnostic report without a valid radiologist signature.
     * Record, display, or communicate foetal sex under any circumstances.

---

## 2. Radiology Access Scope & Patient Privacy (`radiologyAccess`)

1. **Information Scoping (PART T2):**
   * Radiology staff interact with patient records exclusively through released `service_orders` and `imaging_studies`.
   * Accessible patient context is strictly limited to: patient full name, age, gender, UHID / patient number, ward/bed or OPD/ER location, weight (for contrast/sedation dosing), pregnancy status/LMP, contrast/drug allergies, latest kidney function (creatinine/eGFR), implanted devices/prostheses, clinical question from the order, and diagnostic indication text shared by the ordering clinician.
2. **Identity Confirmation at Desk and Scanner (PART T2, D):**
   * Two-point identity confirmation is enforced at Check-in (`POST /studies/:id/check-in`) and Scan Start (`POST /studies/:id/start`).
   * Payload: `{ identityMethod: 'scan' | 'manual', scannedValue? }`.
   * If identity fails to match, the system blocks the workflow with HTTP 409 `PATIENT_MISMATCH` and records an immediate security audit entry.

---

## 3. Order Release, Priority & Turnaround Time (TAT)

1. **Order Release Lifecycle (PART C1, C7, T5):**
   * OPD and walk-in orders reach the radiology worklist only after full payment is received at reception (`payment_status = 'paid'`); before payment, they remain visible as `rad_status = 'awaiting_payment'`.
   * IPD, Emergency, and Corporate/Credit patients release immediately upon placement (`payment_status = 'deferred'`, `rad_status = 'to_schedule'`).
   * Emergency STAT orders are never gated on billing or upfront payment.
2. **Compatible Order Grouping:**
   * When an encounter has multiple simultaneous orders for compatible body regions and modality (e.g. CT Chest + CT Abdomen), the order release hook groups them into a single `imaging_studies` record with `order_ids = [orderId1, orderId2]`, sharing a single accession number and machine slot.
3. **Turnaround Time Targets:**
   * Targets are derived from `master_items.data.tat_minutes`:
     - Scan routine vs STAT (e.g. 120m vs 30m).
     - Report routine vs STAT (e.g. 240m vs 60m).
   * Scheduled cron monitors nearing/breached TATs and escalates to Radiology In-Charge (and ordering doctor for STAT).

---

## 4. Slot Engine & Double-Booking Protection

1. **Engine Mechanics:**
   * Available slots are computed dynamically from room working hours, scheduled breaks, machine active status, and procedure duration (`slot_minutes`).
   * Emergency slots (`emergency_slots`) are reserved during peak operating hours for STAT/ER arrivals.
   * Walk-in modalities (configured in `hospital_settings.radiology.walk_in_modalities`, e.g. routine chest X-ray) can bypass slot booking and enter the queue directly.
2. **Concurrency Protection:**
   * A PostgreSQL GiST exclusion constraint (`btree_gist` extension) enforces slot exclusivity on `(room_id, machine_code, tstzrange(scheduled_start, scheduled_end))` across active booking statuses (`scheduled`, `checked_in`, `in_progress`). Concurrent overlap attempts result in HTTP 409 `SLOT_TAKEN`.
3. **Machine Breakdown Impact:**
   * When a machine is marked down (`POST /rooms/:id/machines/:code/down`), all scheduled studies in the downtime window are flagged and compiled for rescheduling, patients and wards are notified, and new bookings on the machine are blocked (HTTP 409 `MACHINE_DOWN`).

---

## 5. Pre-Scan Safety Screening & Gating

1. **Multi-Modality Safety Checklists (PART E Module 4, T5):**
   * **Kidney Safety Gate:** CT with iodinated contrast and MRI with gadolinium query `lab_results` for the patient's latest serum creatinine and eGFR within `hospital_settings.radiology.egfr_lookback_days` (default 30 days). If missing, or if eGFR < `egfr_threshold` (default 30 mL/min/1.73m²), the study transitions to `safety.result = 'on_hold'` (HTTP 409 `SAFETY_NOT_CLEARED`).
   * **Pregnancy Gate:** All ionising radiation procedures (X-ray, CT, fluoroscopy, mammography, DEXA) on female patients within childbearing age (configured range 12–55 years) require recorded LMP date and/or pregnancy test result.
   * **MRI Metal / Implant Gate:** Detailed checklist covering pacemakers, aneurysm clips, neurostimulators, cochlear implants, and metal fragments. Any non-MRI-safe device blocks scan initiation.
   * **Allergy Check:** Cross-references `allergies` table; history of contrast reaction automatically places the study on hold.
2. **Safety Decisions & Overrides:**
   * An on-hold study can be unblocked only by an explicit clinical decision recorded by a radiologist or treating consultant (`POST /studies/:id/safety/decision` with `decision: proceed | alternative | cancel` and documented clinical justification, e.g. hydration protocol for borderline renal function).
3. **Mandatory Consents:**
   * Scans requiring contrast, sedation, or interventional procedures require uploaded signed consent forms before scan start (HTTP 409 `CONSENT_REQUIRED`).

---

## 6. Scan Execution, Contrast, Dose & Consumables

1. **Technician Execution:**
   * Technician verifies patient identity, logs machine code, confirms radiologist protocol, and starts scan.
   * Contrast media: records agent name, dose, administration route, batch number, and administrator.
2. **Severe Contrast Reaction Incident Workflow (PART E Module 5, C4):**
   * If contrast reaction occurs (`POST /studies/:id/contrast-reaction`):
     - Scan is stopped immediately.
     - Urgent clinical alert is dispatched to ordering clinician, ward duty doctor, and emergency response team.
     - Formal incident is created in `incidents` (`incident_type = 'contrast_reaction'`).
     - Notification is sent to nursing and doctor teams to add the contrast agent to the patient's permanent `allergies` list.
3. **Radiation Dose & Repeat Views:**
   * Technician logs dose metrics (DLP, CTDIvol, DAP, mAs, kVp) where applicable.
   * Repeat views require mandatory selection of reason (e.g. patient motion, incorrect positioning, equipment artifact) to feed quality analytics.
4. **Consumables Stock Deduction & Billing:**
   * Syringes, contrast vials, films, and CDs logged during scan automatically create `stock_movements` from the radiology store and post `charges` (`source_type = 'consumable'`) to the patient's bill.

---

## 7. PACS & Image Management

1. **Modality Worklist (MWL) Feed:**
   * Exposes `GET /radiology/pacs/worklist?machine=` returning standard DICOM Modality Worklist fields keyed by accession number.
2. **PACS Study-Received Webhook:**
   * PACS posts study metadata (`POST /radiology/pacs/study-received`) including `accession_no`, `study_instance_uid`, `series_count`, `image_count`, and `viewer_url`.
   * Authenticated via per-hospital hashed PACS key stored in `hospital_settings.pacs` with optional IP allowlist.
   * Transitions study status to `'images_received'`.
3. **Direct File Upload Fallback:**
   * In facilities without PACS, technician uploads DICOM / JPG / PNG / PDF files to S3-compatible storage.
4. **Viewer Links:**
   * Short-lived, HMAC-signed viewer URLs are generated on demand for doctors, nurses, and consented patients.

---

## 8. Reporting, Immutability & Clinical Results Gating

1. **Report Lifecycle & Immutability (PART C6, T3.2):**
   * Reports transition through `'draft'` -> `'preliminary'` (optional, for ER/night coverage) -> `'signed'`.
   * Signed reports are locked via a PostgreSQL trigger.
   * Addenda are append-only to preserve the original findings.
   * Amendments create a new version row (`version + 1`) with mandatory `amend_reason`. The previous report transitions to `'superseded'` upon signing of the amendment.
2. **Doctor Results Gating (PART C3):**
   * When a report is signed:
     - `service_orders.result_status = 'final'` (or `'preliminary'`).
     - `service_orders.rad_status = 'signed'` -> `'released'`.
     - Result is attached to the shared clinical imaging result service (`src/modules/hospital/clinical/imaging-results/`).
     - Ordering doctor, care team, and ward nurse receive notifications.
     - Doctor portal results-gating rules prevent inpatient discharge and surgery clearance until the ordering doctor marks the imaging report Reviewed.
3. **Critical Findings Protocol (PART C4, E Module 7):**
   * Flagging `is_critical = true` raises an immediate `CRITICAL_RADIOLOGY_FINDING` alert via the shared escalation engine.
   * Radiologist logs telephone call details (`POST /reports/:id/critical-call`): recipient doctor name, timestamp, and read-back confirmation.
   * Unacknowledged alerts escalate automatically at 15m intervals (duty doctor -> consultant -> Manager on Duty).
4. **Additional Study Recommendations:**
   * Radiologist recommendation creates an unbilled `service_order` with `addon_status = 'requested'` linked via `addon_of_order_id`. The ordering doctor confirms the recommendation in the doctor portal, which transitions it to `'confirmed'`, posts charges, and moves it to `'to_schedule'`.

---

## 9. Statutory PC-PNDT Compliance for Obstetric Ultrasound

1. **Absolute Foetal Sex Concealment Mandate (PART C8, E Module 10):**
   * Zero tolerance for foetal sex determination, recording, or communication.
   * No column or JSON key for foetal sex exists anywhere in the data model.
   * All report impressions, findings, clinical indications, and Form F free-text are evaluated against a strict keyword denial list (`boy`, `girl`, `male`, `female`, `gender`, `sex`, `son`, `daughter`). Any matching content is rejected with HTTP 422 `FOETAL_SEX_DISCLOSURE_PROHIBITED`.
2. **Form F Completion Gate:**
   * Any obstetric ultrasound scan automatically creates an `obstetric_forms` record.
   * Report signing is strictly blocked (HTTP 409 `FORM_F_INCOMPLETE`) until:
     - Statutory Form F fields are filled.
     - Patient declaration (signed scan / thumb impression) is uploaded.
     - Radiologist declaration is signed with valid credentials.
     - Form status is marked `'complete'`.
3. **Statutory Register & Monthly Returns:**
   * System generates the statutory PC-PNDT register and monthly returns report for the appropriate authority by the 5th of each month.

---

## 10. Radiation Safety & Equipment Maintenance (AERB Compliance)

1. **Staff Radiation Dose Monitoring (`staff_dose_records`):**
   * TLD / OSL badge readings recorded per staff member per monitoring period (typically quarterly).
   * **AERB Statutory Limits (AERB Safety Series No. AERB/SS/3):**
     - Annual Cumulative Limit: 20 mSv/year.
     - Investigation Trigger: > 5.0 mSv in any single monitoring cycle / quarter.
     - Gestational Limit: Female radiation workers who declare pregnancy have a statutory dose limit of 1.0 mSv during the entire remaining gestation period.
   * If a dose reading or cumulative year total breaches statutory limits, the system:
     - Sets `over_limit = true`.
     - Automatically creates a high-priority Level 3 escalating alert (`AERB_DOSE_LIMIT_EXCEEDED`).
     - Directly notifies the staff worker and the Radiation Safety Officer (RSO) for mandatory duty rotation and health screening.
2. **Equipment QC Checks (`qc_runs` with `department = 'radiology'`):**
   * **Daily Startup Check (`startup_check`):** Verifies machine interlocks, warming up cycle, emergency stop functionality, and laser alignment before clinical scanning commences.
   * **Quality Assurance / Phantom Tests (`quality_check`):** Periodic CT/MRI/X-ray calibration and phantom uniformity scans with tolerance thresholds.
   * **Contrast Reaction Emergency Kit Check (`kit_check`):** Daily mandatory inspection verifying availability, seals, and non-expiry of emergency adrenaline, hydrocortisone, chlorpheniramine, oxygen, and resuscitation equipment.
   * Machine breakdowns and maintenance events are logged with audit trails.

---

## 11. Teleradiology & Outsourced Reading

1. **Reading Partner Dispatch:**
   * Night-time, overflow, or sub-specialty studies can be dispatched to registered reading partners (`party_type = 'reading_partner'`).
   * Study records `teleradiology` metadata: `{ partner_party_id, partner_name, sent_at, tat_committed_hours, fee, status: 'dispatched' }`.
2. **Partner Report Ingestion & Co-Sign Policy:**
   * Reading partner returns structured text (findings, impression, recommendations, technique) with partner radiologist name and medical council registration number.
   * Zero-tolerance PC-PNDT foetal sex check (`validateNoFoetalSexDisclosure`) runs before ingestion.
   * **Co-Sign Policy (`hospital_settings.radiology.teleradiology_cosign_required`):**
     - If `true` (default): Report is ingested with `status: 'draft'`, `partnerAuthor` metadata, and in-house radiologist team is alerted for mandatory co-signature.
     - If `false`: Report is auto-signed and released directly, attributing authorship to the partner radiologist, updating related orders to `'signed'` and `'final'`.
   * Partner reading fee is stored in study details for accounts / vendor reconciliation.

---

## 12. Radiology Shift Handover (`handovers` with `scope = 'radiology_shift'`)

1. **Automated Operational State Compilation:**
   * At shift end, system auto-aggregates:
     - Active patients in department (checked-in, in-progress).
     - Pending scans (STAT, routine, and pending portable requests).
     - Un-reported studies (scanned, images received, preliminary).
     - Critical findings pending doctor acknowledgment / contact.
     - Equipment status (down machines, open maintenance issues).
     - Today's contrast reaction emergency kit verification status.
2. **Handover Issuance & Acknowledgment:**
   * Outgoing staff adds notes, critical follow-ups, and equipment concerns.
   * Handover is recorded with `ack_due_at = now() + 30 minutes`.
   * Incoming staff reviews and acknowledges (`POST /radiology/handover/:id/acknowledge`).
   * If unacknowledged within 30 minutes, system raises an unacknowledged handover escalation alert.

---

## 13. Scheduled Jobs & Automation

1. **Runtime Specifications (PART T6):**
   * All background jobs execute using `node-cron` with Indian Standard Time (`Asia/Kolkata`).
   * Every job is idempotent and records an audit log entry under user role `'system'`.
2. **Job Frequencies:**
   * **Every 5 min:** Critical finding escalation (shared); STAT studies not scanned/reported within target -> Radiology In-Charge.
   * **Every 15 min:** TAT breaches -> In-Charge (ordering doctor for STAT); checked-in patients not started within threshold -> desk; portable requests pending -> duty technician.
   * **Daily 18:00:** Tomorrow's booking preparation reminders (SMS/WhatsApp to OPD patients; tasks to IPD nurses).
   * **Daily 23:30:** Scheduled studies not checked in -> marked `'no_show'`, notifying ordering doctor and reception.
   * **Daily 07:00:** Machine startup check reminders; expiring contrast/consumables alert; contrast reaction kit check reminder.
   * **Daily 06:00:** Medical council registration expiry check (suspending signing privileges); machine AERB licence and PC-PNDT centre registration expiry reminders.
   * **Monthly (1st):** PC-PNDT register and monthly report compiled for in-charge; staff TLD badge dose submission reminders; over-limit dose alerts.
   * **Shift End:** Shift handover pre-fill compilation; unacknowledged handover escalation.

---

## 14. Operational Dashboard & Analytics (PART E Modules 1 & 14)

1. **Real-Time Operational Dashboard (`GET /radiology/dashboard`):**
   * Live queue status counts across the clinical workflow:
     - Orders awaiting scheduling (`to_schedule`)
     - Scheduled appointments today
     - Checked-in patients waiting for scan
     - Scans actively in-progress
     - Scanned studies pending radiologist reporting
     - Preliminary emergency reports issued
     - Unacknowledged critical findings
     - Down machines & rooms in maintenance
     - Pending portable/bedside study tasks
     - Modality volume breakdown today
2. **Operational Analytics (`GET /radiology/analytics/*`):**
   * **Volume Analytics (`/volume`)**: Modality breakdown (X-ray, CT, MRI, USG, mammography, fluoroscopy, DEXA), top procedures, and walk-in vs scheduled breakdown over any date range.
   * **TAT Analytics (`/tat`)**: Scan duration (started to ended) and reporting turnaround time (ended to signed) compliance %, median minutes, and 95th percentile metrics.
   * **Machine Utilization (`/machine-utilization`)**: Operating volume, scans per machine, and downtime tracking.
   * **Repeat Scans (`/repeats`)**: Percentage of repeated scan views and categorical breakdown of root causes (patient movement, positioning errors, high/low exposure, metal artifacts).
   * **Contrast Reactions (`/contrast-reactions`)**: Breakdown of adverse drug reactions by clinical severity (mild, moderate, severe) and contrast agent brand.
   * **Radiation Dose Trends (`/radiation-dose`)**: Procedure-level average Dose-Length Product (DLP in mGy*cm for CT) and Dose-Area Product (DAP in Gy*cm² for X-ray/fluoroscopy).
   * **Critical Findings (`/critical-findings`)**: Cumulative critical alert counts and mean time to treating doctor verbal/written acknowledgement.

