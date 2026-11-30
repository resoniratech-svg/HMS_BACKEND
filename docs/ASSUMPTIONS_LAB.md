# Assumptions & Operational Decisions: Laboratory Portal Backend

This document records the core assumptions, operational rules, and architectural decisions for the **Laboratory (Lab Technician) Portal Backend (REST API)** in accordance with **PART A**, **PART B**, **PART C**, and **PART T1 - T8** of the specification.

---

## 1. Statutory Roles, Sub-Roles & Credential Governance

1. **Role Identification & Sub-Roles (PART B):**
   * Primary Role Code: `lab_technician`.
   * Standard Sub-Roles supported:
     * `phlebotomist` – Sample collection at the counter, bedside (when assigned), and home collection; container labeling; hand-over of specimens to accessioning.
     * `lab_technician` – Specimen receipt (accept / reject), bench processing, machine runs, result entry, technical verification, internal QC, reagent maintenance, and outsourced batch dispatch.
     * `pathologist` – Lab in-charge / approver: reviews and approves (digitally signs) diagnostic reports, handles critical value escalations, approves amendments, authors histopathology/cytology reports, finalizes microbiology reports, configures test master parameters, and reviews QC runs. (Microbiologists work under this sub-role).
     * `blood_bank_technician` – Donor registration, screening, phlebotomy bleeding, mandatory TTI testing, component separation, inventory management, grouping, crossmatching, unit issue, returns, discards, and transfusion reaction investigations. (Blood bank medical officer approval is exercised via the `pathologist` sub-role).

2. **Pathologist Clinical Credential Verification (PART T2):**
   * Pathologist approval, digital signing, report amendments, QC overrides, test master modifications, and emergency blood release authorization records require a valid medical council registration number.
   * Verified against `users.profile.clinical.registration_no` with `registration_expiry` strictly in the future.
   * If missing or expired, the operation is blocked with HTTP 403 `CREDENTIAL_INVALID`.
   * A daily 06:00 IST cron job verifies expiring registrations, suspends signing privileges, and alerts the pathologist and Hospital Admin.

3. **Clinical Operational Boundaries (What Lab Staff CANNOT Do - PART B):**
   * Lab staff **cannot**:
     * Alter service tariffs, pricing items, or collect patient billing payments at the lab counter (all billing occurs at reception).
     * Place new diagnostic orders on their own (except requesting an add-on / reflex test, which remains unbilled and unreleased until explicitly confirmed by the ordering doctor).
     * Access patient clinical progress notes, doctor prescriptions, or full medical records outside the order-specific clinical question and shared diagnosis.
     * Release a diagnostic report without pathologist approval (except for tests explicitly configured by Hospital Admin as "auto-release on technician verification" for normal, non-critical results).

---

## 2. Lab Access Control & Information Privacy (`labAccess`)

1. **Lab Access Scope (PART T2):**
   * Lab staff interact with patient data exclusively through released `service_orders`, active `specimens`, and `crossmatches`.
   * Accessible patient context is strictly limited to: patient full name, age, gender, UHID / patient number, bed/ward location or OPD/ER status, pregnancy flag, blood-relevant allergies, clinical question from the order, and diagnostic indication text shared by the clinician.
2. **Restricted & Sensitive Tests (PART C8, T2):**
   * Tests configured with `restricted = true` (e.g., HIV serology, genetic markers, paternity) are sequestered.
   * Result entries and reports are visible only to the specific technician and pathologist processing the specimen, and to the ordering doctor upon approval.
   * General lab staff cannot browse restricted results.
   * Approved restricted reports are withheld from the patient app until the ordering doctor performs clinical pre/post-test counselling and explicitly triggers patient release via `POST /reports/:id/release-patient`.

---

## 3. Order Release, Priority & Turnaround Time (TAT)

1. **Order Release Lifecycle (PART C1, C7):**
   * OPD and walk-in orders reach the lab worklist only after full payment is received at reception (`payment_status = 'paid'`); before payment, they remain visible as `lab_status = 'awaiting_payment'`.
   * IPD, Emergency, and Corporate/Credit patients release immediately upon placement (`payment_status = 'deferred'`, `lab_status = 'to_collect'`).
   * Emergency STAT orders are never gated on billing or upfront payment.
2. **Priority Hierarchy (PART C2):**
   * Strict priority sorting across worklists: `stat` (emergency) -> `urgent` -> `routine`.
   * Target TAT deadlines (`tat_due_at`) are calculated dynamically upon order release:
     $$\text{tat\_due\_at} = \text{released\_at} + \text{tat\_minutes}[\text{priority}]$$
   * Elapsed time and impending breaches trigger proactive visual warnings on the STAT board and automated background escalations.

---

## 4. Specimen Accessioning, Container Grouping & Identification

1. **Patient Identity Confirmation (Rule 2 & PART T2):**
   * Prior to container label printing or specimen collection, patient identity must be verified using:
     * `scan`: Wristband barcode / UHID QR scan.
     * `manual`: Two-point identifier verification (full name + UHID or date of birth).
   * Mismatches immediately abort the collection workflow with HTTP 409 `PATIENT_MISMATCH` and generate an audit alert.
2. **Intelligent Container Grouping (PART T5):**
   * The collection engine groups multiple test orders for a patient by `sample_type` and `container` (and section if configured).
   * Each distinct physical container receives exactly one unique accession barcode (e.g. `LAB-YYMM-XXXXX`). A barcode is never reused.
3. **Sample Rejection & Recollection Tasking (PART C4, Rule 4):**
   * If a specimen fails quality inspection upon receipt (haemolysis, clotting, insufficient volume, leakage, transport delay), it is rejected with a standardized reason.
   * Rejection automatically:
     1. Transitions specimen status to `'rejected'`.
     2. Generates an urgent `recollection` task assigned to nursing (for IPD/ER) or phlebotomy (for OPD).
     3. Raises a high-priority notification to the ordering clinician.
     4. Keeps the underlying `service_orders` open with `lab_status = 'rejected'`.

---

## 5. Result Calculation, Flags & Delta Governance

1. **Reference Range Resolution (PART T5):**
   * Biological reference intervals are resolved dynamically from the test master:
     1. Matching patient gender (`all`, `male`, `female`).
     2. Matching patient age in days at the time of specimen collection ($$age\_days = (collected\_at - dob)$$).
     3. Matching pregnancy flag for female patients.
   * Resolved reference intervals (`range_low`, `range_high`, `range_text`) are stamped immutably onto each `lab_results` record.
2. **Automated Flag Assignment:**
   * Values are evaluated against limits:
     * `critical_low`: Value $\le$ parameter critical low limit.
     * `critical_high`: Value $\ge$ parameter critical high limit.
     * `low`: Value $<$ reference low.
     * `high`: Value $>$ reference high.
     * `normal`: Value within reference interval.
     * `abnormal`: Non-numeric choice mismatch or qualitative reactive finding.
3. **Delta Checks & Clinical Safety Blocking (Rule 6):**
   * Compares the current numerical value with the patient's most recent previously verified result for the same parameter:
     $$\text{Delta \%} = \frac{|\text{value}_{\text{current}} - \text{value}_{\text{previous}}|}{\text{value}_{\text{previous}}} \times 100$$
   * If Delta % exceeds `delta_percent`, `delta_warning` is flagged `true`.
   * Technical verification and pathologist approval are strictly blocked with HTTP 409 `DELTA_COMMENT_REQUIRED` unless a rerun is performed or a documented technician justification is provided.
4. **Calculated Formulas Safety (PART T5):**
   * Mathematical indices (e.g. eGFR via CKD-EPI, LDL via Friedewald formula, A/G Ratio, MCH, Anion Gap) are evaluated using a sandboxed mathematical parser with strict AST token whitelisting. JavaScript `eval()` or `Function()` constructors are prohibited.

---

## 6. Quality Control (QC) & Analyser Gatekeeper

1. **Westgard Multi-Rule Evaluation (PART T5):**
   * Evaluates internal QC runs against target mean and standard deviation (SD):
     * **1-2s (Warning):** One control observation exceeding $\pm 2\text{SD}$. Triggers warning; run is permitted.
     * **1-3s (Rejection):** One control observation exceeding $\pm 3\text{SD}$. Reject run.
     * **2-2s (Rejection):** Two consecutive control observations exceeding $+2\text{SD}$ or $-2\text{SD}$. Reject run.
     * **R-4s (Rejection):** Difference between two control levels within a run exceeding $4\text{SD}$. Reject run.
2. **Daily QC Approval Gate (Rule 12):**
   * Pathologist approval of machine-generated results checks that the associated analyser has passed / accepted internal QC for that test today.
   * If QC has failed or has not been run, approval is blocked with HTTP 409 `QC_NOT_PASSED`.
   * Pathologists can bypass the block only by logging an authorized QC override with clinical justification (`qc_override` JSONB).

---

## 7. Machine Analyser Interface Integration

1. **Interface Architecture (PART T1):**
   * The backend does not communicate directly via RS-232 serial, ASTM, or raw HL7 MLLP.
   * Hospital-side middleware (or vendor LIS interface bridge) queries `GET /api/v1/hospital/lab/interface/worklist` and posts parsed results as JSON to `POST /api/v1/hospital/lab/interface/results`.
2. **Interface Authentication (PART T2):**
   * Authenticated using a per-hospital pre-shared interface API key.
   * Hashed using SHA-256 and stored in `hospital_settings.section = 'lab_interfaces'`.
   * Optional CIDR IP allow-listing.
   * No user session cookie is required. All interface actions are audited under the identity `user = "interface:<analyser_code>"`.
3. **Unverified Machine Results:**
   * Results ingested via the interface are stamped `source = 'machine'` and `status = 'machine'`.
   * They cannot be released directly; a registered technician must review and verify them before pathologist approval.

---

## 8. Report Approval, Immutability & Multi-Version Amendments

1. **Approval Transaction & Results Gating (PART C3, T5):**
   * Pathologist approval executes atomically:
     1. Verifies pathologist council registration validity.
     2. Verifies daily analyser QC status.
     3. Stamps `lab_reports.status = 'approved'`, `approved_by`, and `approved_at`.
     4. Updates `service_orders.lab_status = 'approved'`, `result_status = 'final'`, and `result_ready_at = now()`.
     5. Emits `result_ready` notifications to the ordering clinician and assigned nurse via the shared clinical escalation engine.
     6. Releases non-restricted reports to the patient app / WhatsApp.
2. **Approved Report Immutability (Rule 8 & 11):**
   * Once approved, a report version and its result rows cannot be edited or deleted.
   * Enforced via PostgreSQL trigger `trg_enforce_lab_report_immutability`.
3. **Amendment Versioning (Rule 11):**
   * To amend an approved report, the pathologist calls `POST /reports/:id/amend` with a mandatory reason.
   * The system creates Version $N+1$ in `'draft'` status and duplicates previous results for correction.
   * When Version $N+1$ is approved, Version $N$ is transitioned to `'superseded'`, `service_orders.result_status` is updated to `'amended'`, and doctor and nurse are notified of the amended findings.

---

## 9. Critical Values & Emergency Escalation

1. **Critical Value Triggers (PART C4):**
   * Any result flagged `critical_low` or `critical_high` marks `service_orders.is_critical = true`.
   * If configured for early alert on STAT tests, alerts can trigger at technician entry; otherwise, on pathologist approval.
2. **Multi-Channel Alert Escalation:**
   * Dispatches high-priority level-3 alert to:
     1. Ordering Doctor.
     2. Ward Duty Doctor / Resident.
     3. Assigned Bedside Nurse.
   * Requires doctor acknowledgement within hospital-configured window (default 15 minutes).
   * Unacknowledged alerts automatically escalate: Duty Doctor $\to$ Primary Consultant $\to$ Manager on Duty (MOD).
3. **Mandatory Telephone Call Log (PART C4):**
   * Laboratory technician logs verbal communication: informed clinician name, role, timestamp, read-back confirmation (mandatory), and clinical notes. Stored permanently in `lab_reports.critical_calls`.

---

## 10. Blood Bank Safety & Regulatory Standards

1. **Two-Sample Rule for Blood Grouping (PART T5):**
   * Before non-emergency blood issue, patient ABO and Rh grouping must be verified on two independently collected, distinct blood specimens.
2. **Transfusion-Transmissible Infection (TTI) Quarantine:**
   * Whole blood and components remain in `'quarantine'` status until mandatory testing returns non-reactive for: HIV-1/2, HBsAg, HCV, Syphilis (VDRL), and Malaria.
   * Any reactive finding immediately transitions unit to `'discarded'` and locks release.
3. **Crossmatch & Reservation Window:**
   * Compatible crossmatched units are placed in `'reserved'` status for a maximum of 48 hours (configurable).
   * An hourly background job automatically cancels expired reservations, returning units to `'available'` and alerting the ordering doctor.
4. **Blood Unit Issue & Double-Check:**
   * Issue requires:
     1. Unit is in `'reserved'` or `'crossmatched'` status with a documented compatible crossmatch.
     2. Unit has not expired.
     3. Recipient identity verification via wristband scan or manual 2-identifier check.
   * Automatically posts blood bank charges (`source_type = 'blood_bank'`) to patient billing.
5. **Emergency Uncrossmatched Issue (Rule 14):**
   * Permitted only under extreme life-threatening trauma/haemorrhage with documented doctor emergency authorization (`emergency_issue` JSONB). O-Negative PRBC units are issued immediately; crossmatch is completed retrospectively.
6. **Return & Cold Chain Limits (Rule 15):**
   * Unused units returned from the ward can be restocked only if:
     1. Returned within **30 minutes** of issue.
     2. Continuous cold chain temperature compliance ($2^\circ\text{C} - 6^\circ\text{C}$) is verified.
   * Units returned past 30 minutes or with broken cold chain are marked `'discarded'` with regulatory disposal documentation.
