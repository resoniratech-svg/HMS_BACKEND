# Assumptions & Design Decisions: Doctor Portal Backend

This document records the core assumptions, operational rules, and design decisions for the **Doctor Portal Backend (REST API)** in accordance with **PART A**, **PART B**, **PART C**, and **PART T1 - T7** of the specification.

---

## 1. Statutory Clinical Role & Credential Governance

1. **Role Identification & Sub-Roles (PART B):**
   * Primary Role Code: `doctor`.
   * Default Sub-Roles supported:
     * `opd_consultant` – OPD consultations, tele-consults, prescription generation, outpatient test ordering.
     * `primary_consultant` – Attending consultant of record; owns inpatient care plans, approves admission/discharge, co-signs resident notes, performs surgery.
     * `treating_doctor` – Resident, physician, or registrar conducting daily rounds, progress notes, and drafting discharge summaries.
     * `duty_doctor` – Ward or night coverage doctor assigned via `duty_roster`; responds to nurse deteriorations, handles night orders and handovers.
     * `emergency_doctor` – Emergency triage board management, immediate STAT orders, resuscitation, and emergency dispositions.
     * `anaesthetist` – Pre-anaesthesia checks (PAC), anaesthesia records, post-op recovery orders.
     * `intensivist` – ICU bed care, hourly vitals reviews, mechanical ventilation orders, continuous infusions, step-down orders.
     * `neonatologist` – NICU care, weight-based calculations, baby examination and admission.
   * A single user may hold multiple clinical sub-roles (e.g., OPD consultant and primary consultant).

2. **Statutory Clinical Writing Check (Rule 1 & T2):**
   * Prior to signing or creating any clinical record (notes, diagnoses, allergies, orders, prescriptions, surgeries, death records), the system verifies that `users.profile.clinical.registration_no` exists and `registration_expiry` is in the future.
   * If registration is missing or expired, the operation is blocked with HTTP 403 `CREDENTIAL_INVALID`.
   * A daily 06:00 background job automatically checks expiring registrations, suspends signing privileges, and raises notifications to the Hospital Admin and HR.

3. **Clinical Shield & Field Filtering (Rule 14 & T2):**
   * Non-clinical roles (receptionists, cashiers, accounts clerks, hospital admin assistants) are strictly shielded from viewing clinical notes, diagnoses, laboratory test values, radiological images/reports, and prescriptions.
   * Shared serializers (`clinicalShield.ts`) automatically redact clinical details when non-clinical roles query encounters or service orders.

---

## 2. Patient Access Rules & Break-Glass Workflow (PART T2)

1. **Access Matrix (`patientAccess`):**
   * Full clinical access is permitted if ANY of the following 6 conditions is true:
     1. User is in `encounters.care_team` (active from/to window) or is `encounters.doctor_user_id`.
     2. User is on duty now (`duty_roster`) for the ward of the patient's current bed (`encounters.current_bed_id`).
     3. User is the emergency doctor assigned to or on duty in emergency for an emergency encounter.
     4. User is the consultant of an open consult order on the patient (`service_orders.consult_to_user_id = user.id`).
     5. User holds an active delegation grant (`access_grants.grant_type = 'delegation'`) from a doctor who has access.
     6. OPD: Patient is in the user's queue today or had a prior visit with the doctor (clinical continuity).
   * Otherwise, the doctor only receives summary-level information (name, age, gender, location).

2. **Break-Glass Access (Rule 2 & T2):**
   * A doctor lacking natural access who needs urgent clinical access may call `POST /api/v1/hospital/doctor/patients/:id/break-glass` with a mandatory clinical reason.
   * This creates an `access_grants` record (`grant_type = 'break_glass'`) granting full access for exactly **4 hours**.
   * The break-glass event is logged in `audit_logs` and an urgent notification is dispatched to the Hospital Admin / Medical Superintendent.
   * Restricted patients (flags: `VIP`, `MLC`, `restricted`) ALWAYS require an explicit justification, even for assigned care-team doctors.

---

## 3. Results Gating & Critical Diagnostic Alerts (Rules 4, 5 & C3, C4)

1. **Results Gating Mechanics (`resultsGating.service.ts`):**
   * Any diagnostic order (`service_orders`) with `result_status IN ('preliminary', 'final', 'amended')` where `reviewed_at IS NULL` is considered a **blocking order**.
   * Blocking orders strictly prevent the following actions:
     * Entering or signing a **Final Diagnosis**.
     * Modifying treatment medications or starting new medications marked as "treatment change".
     * Moving a surgery status to `in_ot` (start of surgery).
     * Signing a **Discharge Summary** or advising discharge.
   * **Emergency Gating Override:** In urgent or life-threatening scenarios, doctors can override the block via `POST /encounters/:id/gating-override` providing a mandatory rationale. The override is audited and recorded as an addendum to the clinical record.

2. **Critical Value Handling:**
   * When a diagnostic test yields a critical panic value or acute radiological finding (`service_orders.is_critical = true`), a level-1 alert is posted in `alerts`.
   * The alert must be acknowledged within the hospital's escalation window (default 15 minutes). If unacknowledged, it automatically escalates: Duty Doctor $\rightarrow$ Primary Consultant $\rightarrow$ Manager on Duty (MOD).

---

## 4. Prescribing, Live Stock & Safety Checks (PART H)

1. **Live Pharmacy Stock Lookup (H2, Rule 7):**
   * Real-time stock is computed dynamically from `stock_movements` for inventory items linked to the drug's code across active pharmacy stores.
   * Stock status displays as: `In Stock`, `Low Stock` (below reorder level), or `Out of Stock`.
   * For out-of-stock items, the prescribing interface suggests alternative in-stock formulations possessing identical chemical composition and strength.
   * **Rule 7:** Live stock levels, pharmacy store locations, and reorder levels are strictly displayed on the doctor's screen and are **never included in printed or dispatched prescription payloads**.

2. **Prescription Safety Validation Checks (H3, Rule 6):**
   * **Allergy Block:** Automatically cross-references drug codes and composition keywords against the patient's verified active `allergies`. If a conflict is detected, prescribing is blocked with HTTP 409 `ALLERGY_CONFLICT` unless an explicit clinical override reason is provided.
   * **Drug Interactions:** Cross-references active medications against drug master interaction lists or known interaction matrices.
   * **Duplicate Therapy:** Warns if an active order with the same therapeutic class or composition is already running.
   * **Renal Function Adjustment:** Inspects the encounter's latest Serum Creatinine / eGFR lab values. If abnormal, prompts the doctor with renal dose adjustment guidelines.
   * **Weight-Based Calculation:** For pediatric and neonatal patients, validates doses against current weight and maximum ceiling doses.

3. **IPD Medication Modification & Verbal Orders (H8, Rule 8, 9):**
   * Modifying or stopping an IPD medication stops the old order immediately (`stop_at = now()`), creates the new order row (`replaced_by_id` link), and generates high-priority alerts to the ward's current and next-shift nurses.
   * Verbal / telephone orders taken by nurses on the doctor's behalf have `verbal_order = true` and must be co-signed by the ordering doctor within 24 hours.

---

## 5. Perioperative Surgery Workflow & Automated Billing (PART C & G5)

1. **Pre-Operative Readiness Gate (Rule 12):**
   * Transitioning surgery status to `in_ot` is blocked with HTTP 409 `SURGERY_NOT_READY` unless:
     1. Pre-anaesthesia check (PAC) is completed and fitness is recorded.
     2. Signed consents are verified (Surgery Consent, Anaesthesia Consent, Blood Consent).
     3. Pre-op checklist has been completed by the ward nurse.
     4. Required diagnostic investigations are reviewed.
   * Emergency surgeries may bypass this gate using an emergency override with recorded reason.

2. **Automated Surgical & Visit Charge Posting:**
   * Signing an **Operation Note** automatically generates `surgery_fee`, `assistant_fee`, and `ot_charge` line items in `charges` using prices from `price_items` mapped to the primary surgeon.
   * Signing an **Anaesthesia Record** automatically generates `anaesthesia_fee` and `recovery_charge`.
   * Signing the first **Round Note** or **ICU Daily Note** per doctor per calendar day automatically posts a `doctor_visit` charge.

---

## 6. Death & Discharge Transactions (PART C & G9, G10)

1. **Death Transaction (Rule 15):**
   * Executing a patient death transaction (`POST /encounters/:id/death`) runs as an atomic database transaction:
     1. Creates a signed `death` note and resuscitation record.
     2. Sets `encounters.status = 'expired'` and `encounters.expired_at = now()`.
     3. Automatically stops all active inpatient `medication_orders` (`status = 'stopped'`, `stop_reason = 'Patient expired'`).
     4. Cancels unstarted `service_orders` (`status = 'cancelled'`); pending lab specimens already collected remain active to ensure post-mortem results are reported.
     5. Notifies the Primary Consultant and Manager on Duty (MOD).
     6. Creates a task in `tasks` for Medical Records (MRD) for death register entry and MCCD issuance.

2. **Discharge Summary Sign-off:**
   * Junior doctors (residents) may draft discharge summaries (`status = 'cosign_pending'`).
   * The Primary Consultant must co-sign the discharge summary to finalize it.
   * Signing the discharge summary generates formatted print sheets and optional WhatsApp/SMS messages to the patient.

---

## 7. Real-Time Communication & Polling Fallback (PART T1)

1. **Event Dispatch & Polling Endpoint:**
   * Where WebSocket / Server-Sent Events (SSE) infrastructure is present, the doctor backend emits events: `new_observation`, `result_ready`, `alert`, `note_signed`, `cosign_request`, `handover_pending`.
   * For decoupled or mobile clients, the backend exposes the polling endpoint:
     `GET /api/v1/hospital/doctor/updates?since=<ISO_TIMESTAMP>`
     returning all new alerts, critical results, co-sign requests, and patient badges since the specified timestamp.

---

## 8. Scheduled Background Tasks (PART T6)

All recurring background tasks execute under `node-cron` pinned to `Asia/Kolkata` time, designed strictly idempotent and logged in `audit_logs` under actor `system`:
* **5-Minute Alert Escalator:** Advances unacknowledged critical results, abnormal vitals, and handover alerts.
* **15-Minute Consult & Readiness Monitor:** Escalate overdue consult requests to Department Heads; checks surgeries starting within 2 hours lacking readiness criteria; expires elapsed break-glass and delegation grants.
* **Hourly Co-sign & Diagnostic Reminder:** Reminds doctors of approaching co-sign deadlines; notifies Medical Superintendent of overdue resident notes; reminds doctors of unreviewed lab/radiology reports.
* **Daily 06:00 Credential Audit:** Evaluates doctor registration expiries; suspends signing permissions for expired practitioners and alerts Administration; reminds doctors of uncompleted discharge summaries from yesterday.
* **Daily 23:00 OPD Sweep & Revenue Snapshot:** Flags unclosed OPD consultation visits and refreshes daily revenue/target figures.
