# Assumptions & Design Decisions: Nurse Portal Backend

This document records the core assumptions, operational rules, and design decisions for the **Nurse Portal Backend (REST API)** in accordance with **PART A**, **PART B**, **PART C**, and **PART T1 - T8** of the specification.

---

## 1. Statutory Nurse Role, Sub-Roles & Credential Governance

1. **Role Identification & Sub-Roles (PART B):**
   * Primary Role Code: `nurse`.
   * Standard Sub-Roles supported:
     * `nursing_superintendent` – All wards: staffing overview, nurse-to-patient ratios, roster gap audits, clinical incidents, and nursing quality governance.
     * `charge_nurse` – Ward supervisor for a shift: assigns beds to bedside nurses, monitors ward board, handles temporary reassignments and break cover, confirms handovers, acts as first escalation level, approves ward indents, witnesses controlled drugs.
     * `staff_nurse_ward` – Bedside care of assigned beds in general / private wards; also covers OPD vitals station when assigned.
     * `staff_nurse_icu` – Critical care bedside nurse (1:1 or 1:2 ratio): hourly monitoring, complex infusions, mechanical ventilation parameters.
     * `staff_nurse_nicu` – Neonatal critical care: incubator monitoring, weight-based calculations, feeds, phototherapy, mother-infant linkage.
     * `staff_nurse_ot` – Operating theatre scrub and circulating nurse: WHO surgical safety checklist, surgical counts, consumables, implants, patient timings.
     * `staff_nurse_emergency` – Emergency treatment nurse: immediate STAT doses, 15-minute vitals for high-acuity patients, resuscitation assistance.
     * `triage_nurse` – Emergency triage nurse: initial quick vitals, triage colour category (Red/Orange/Yellow/Green), chief complaint, medico-legal case (MLC) flagging.
   * Special areas (OPD vitals station, labour room, dialysis / day-care) utilize standard sub-roles mapped via ward/department configurations.

2. **Statutory Clinical Charting Credential Check (Rule 2 & PART T2):**
   * Prior to writing or signing any chart entry (vitals, administrations, assessments, care plans, nursing notes, incident reports), the system verifies that `users.profile.clinical.registration_no` exists and `registration_expiry` is strictly in the future.
   * If missing or expired, the operation is blocked with HTTP 403 `CREDENTIAL_INVALID`.
   * A daily 06:00 background job automatically checks expiring registrations, suspends charting privileges, and notifies the nurse, nursing superintendent, and HR.

3. **Clinical Boundaries (What the Nurse CANNOT Do - PART B):**
   * The nurse **cannot**:
     * Prescribe or modify medication orders (only enter verbal orders for doctor's co-signature).
     * Author or amend diagnoses.
     * Modify service tariffs, prices, or billing line items.
     * Allocate or release beds (receptionist prerogative).
     * Edit laboratory test results or radiology reports.
     * View patients outside assigned beds without ward-board summary restriction or recorded break-glass justification.

---

## 2. Nurse Access Control, Break-Glass & Second-Person Witness Tokens

1. **Nurse Access Matrix (`nurseAccess` - PART T2):**
   * Full clinical workspace access to an encounter is permitted if ANY of the following 5 criteria holds:
     1. User has an ACTIVE `nurse_assignments` record covering the patient's current bed (`assignment_type IN ('primary', 'break_cover', 'reassignment')`).
     2. User is on duty (`duty_roster`) as `charge_nurse` for the patient's ward, or as `nursing_superintendent` (all wards).
     3. User is an area nurse:
        * OT / recovery nurse for a surgery in progress for the patient.
        * Emergency / triage nurse on duty in emergency for an emergency encounter.
        * OPD vitals nurse for today's OPD visit in her assigned department.
        * Dialysis nurse for today's session.
     4. User is a receiving nurse for a pending transfer into her ward.
     5. User holds an active break-glass grant (`access_grants`).
   * Otherwise, access is restricted to ward-board summary only (bed code, initials, status).
   * Restricted patients (`VIP`, `MLC`, `restricted`) ALWAYS require an explicit justification, even for the assigned nurse (audited).

2. **Second-Person Confirmation Tokens (Double-Check / Witness - PART T2):**
   * High-alert medications (e.g., insulin, heparin, concentrated electrolytes, chemotherapy) require a double-check by a second registered nurse.
   * Controlled drugs (narcotics) require a witness by a second registered nurse.
   * The second nurse confirms credentials via `POST /api/v1/hospital/nurse/auth/confirm` using password or PIN.
   * Returns a cryptographically signed confirmation token valid for **2 minutes**, single-use only.
   * Enforces `second_nurse_user_id !== current_user_id`.

3. **Suspended Hospital Exception (PART T2):**
   * While administrative features and new admissions are halted when a hospital subscription is suspended, clinical endpoints for already admitted patients remain active to ensure patient safety.

---

## 3. Patient Identity Confirmation & Barcode Rules

1. **Mandatory Patient Identification Guard (Rule 4 & PART T2):**
   * Dose administration, bedside sample collection, and blood transfusion verification require:
     ```json
     {
       "identityMethod": "scan" | "manual",
       "scannedValue": "string"
     }
     ```
   * The barcode scanner functions as keyboard input emitting plain-text strings.
   * In `'scan'` mode, `scannedValue` must match the patient's wristband identifier (`patients.patient_no` or hospital wristband format).
   * Mismatch immediately terminates the transaction with HTTP 409 `PATIENT_MISMATCH` and triggers a high-severity security audit log.

---

## 4. Bed-Flow & Transfer Continuity

1. **Bed Allocation & Occupancy (Rule 3 & PART C6):**
   * Receptionist reserves a bed (`bedStatus = 'reserved'`).
   * Clicking "Received in bed" (`POST /beds/:bedId/receive`) calls `bed-flow.core.ts` (`receiveBedCore`), transitioning bed to `'occupied'`.
   * Bed daily accommodation charges strictly begin from the `occupied_at` timestamp.
   * Receipt automatically triggers the initial admission nursing assessment task.

2. **Patient Transfer Workflow (PART C6 & F4):**
   * Sending nurse writes a transfer handover (`note_type = 'transfer_handover'`) documenting current drips, lines, pending results, and belongings.
   * Receiving nurse accepts the transfer (`POST /transfers/:id/accept`), which invokes `transferBedCore()`.
   * Old bed transitions to `'cleaning'`, triggering a housekeeping task.
   * New bed transitions to `'occupied'`.
   * Bed charges switch over at the exact time of transfer acceptance.

---

## 5. Medication Administration & Controlled Drug Register

1. **48-Hour Dose Schedule Generation:**
   * When a doctor signs and pharmacy verifies a medication order, `medication_administrations` rows with `status = 'due'` are automatically generated for the next 48 hours based on frequency, timing pattern, and duration.
   * A daily 00:30 background job rolls this schedule forward.

2. **Doctor Modifications & Stop Orders (Rule 6, 9 & PART C4):**
   * Modifying or stopping an order immediately cancels future `'due'` administration rows (`status = 'cancelled'`).
   * Any replacement order creates new rows flagged with `change_flag = true`.
   * The assigned nurse and next shift see this flag and must acknowledge it.
   * Stopped or cancelled orders cannot be administered.

3. **Give Dose Verification:**
   * Verifies order status is active.
   * Verifies pharmacy has dispensed/supplied the drug (except for STAT orders in emergency or patient's own supply).
   * Verifies patient identity.
   * For high-alert drugs, verifies second-nurse `confirmToken`.
   * For controlled drugs, verifies witness `confirmToken` and atomically writes a `'give'` entry in `controlled_drug_register`.

4. **Not Given, Held, or Refused Doses (Rule 7 & PART C3):**
   * A mandatory reason must be recorded (`patient_refused`, `npo`, `vomiting`, `not_available`, `patient_away`, `held_by_doctor`, `other`).
   * An urgent alert `DOSE_NOT_GIVEN` is dispatched to the treating doctor.

5. **PRN & STAT Doses:**
   * PRN requires an indication and checks maximum daily dosage limit. Subsequent clinical effect (e.g. pain score after 1 hour) is recorded via `/prn-effect`.
   * STAT doses record exact execution timestamp and bypass standard pharmacy pre-dispensing in emergency settings.

6. **Controlled Drug Shift Balances:**
   * At each shift change, two nurses physically count narcotics and record `counted_balance` in `controlled_drug_register`.
   * Any discrepancy (`counted_balance !== closing_balance`) transitions the register to `'discrepancy'`, flags an immediate alert to the charge nurse and pharmacy in-charge, and requires recorded discrepancy action.

---

## 6. Vitals, EWS Scoring & Escalations

1. **Vital Signs Recording & NEWS2 EWS (Rule 8 & PART C3):**
   * Vitals are written in a single transaction with a unique `set_id`.
   * National Early Warning Score (NEWS2) is automatically computed.
   * Parameter thresholds (e.g., Systolic BP < 90, SpO2 < 92%, Pulse > 120, Temp > 102°F, EWS >= 3) trigger clinical alerts.

2. **Escalation Protocol (PART C3 & Module 12):**
   * Nurses can escalate deterioration via SBAR format.
   * Unacknowledged alerts follow an automated escalation ladder:
     `Duty Doctor (10 min) -> Primary Consultant (15 min) -> Medical Officer of the Day / MOD`.

---

## 7. Handover, Carried-Over Tasks & Shift Close Rules

1. **Shift Handover Continuity (Rule 11, 12 & PART C2):**
   * 30 minutes before shift end, the system pre-fills an SBAR summary for each assigned patient.
   * Nurse reviews, amends, and submits the handover.
   * Incoming nurse must acknowledge the handover per patient or in bulk.
   * Overdue acknowledgements escalate to the charge nurse, then MOD.

2. **Carried-Over Tasks (Rule 12):**
   * Tasks marked "not done" require a reason, increment `carried_over_count`, and are automatically assigned to the incoming nurse. No task is ever discarded.

3. **Shift Close Gate (Rule 11):**
   * An outgoing nurse cannot close her shift if there are unacknowledged critical alerts, unless overridden by the charge nurse with a recorded justification.

---

## 8. Specialized Clinical Areas

1. **Operating Theatre & Recovery (Rule 13, 14 & Module 14):**
   * Ward pre-op checklist must be complete to mark surgery readiness (`readiness.checklist_done = true`).
   * Surgical counts (swabs, needles, instruments) must match before sign-out. Count mismatch strictly blocks OT sign-out and alerts the surgeon.
   * Consumables used in OT post as billable charges and reduce OT store inventory.

2. **ICU & NICU (Module 15):**
   * ICU charting supports hourly vitals, ventilator parameters (`vent_mode`, `fio2`, `peep`), and infusion titrations.
   * NICU charting tracks daily weights, incubator temperature, feeds, phototherapy, and links the newborn to the mother's record.

3. **Emergency & Triage (Module 16):**
   * Triage nurse assigns colour category (`Red`, `Orange`, `Yellow`, `Green`), records initial vitals, chief complaint, and MLC status.
   * Red patients require vitals recorded at minimum every 15 minutes.
   * Emergency treatment never waits for financial clearance.

4. **Labour Room (Module 18):**
   * Partograph records contractions, fetal heart rate, maternal vitals, cervical dilation, and liquor every 30 minutes.
   * Delivery note captures birth weight, time, and 1-min / 5-min Apgar scores.
   * Newborn bridge triggers reception registration.

5. **Dialysis & Day-Care (Module 19):**
   * Pre- and post-dialysis weight, ultrafiltration volume removed, and intra-dialytic vitals are monitored for same-day discharge.

6. **Discharge & Death (Module 20):**
   * Nursing-ready discharge step verifies discharge education, line removal, and medication return.
   * In the event of death, doctor's death transaction automatically cancels future scheduled doses; nurse completes last offices, belongings inventory, and body handover documentation.

7. **Incidents (Module 21):**
   * Reports falls, medication errors, needle-sticks, pressure sores, and transfusion reactions with harm levels (`none` to `death`).
   * Reviewed by nursing superintendent and MOD.

8. **IT Downtime Continuity (Module 24 & Rule 15):**
   * Hourly background jobs store printable ward lists and 24-hour MAR PDF snapshots.
   * Back-entries created after recovery are explicitly flagged with `downtime_entry = true`.

## 9. Decisions from the logic review (2026-10-24)

See `docs/REVIEW_NURSE.md` for the findings these resolve.

1. **Who manages bed assignments:** the hospital admin, a user with sub-role `nursing_superintendent`, or a nurse rostered (`duty_roster`) as `charge_nurse` for that ward at that moment. A `charge_nurse` sub-role alone, without a roster entry, is not enough (PART T2: "on duty").
2. **High-alert drugs:** `hospital_settings.clinical.high_alert_drugs` (lower-case names). Defaults: insulin, heparin, potassium chloride, kcl. A drug is high-alert when its name, drug code or composition contains a listed entry. Chemotherapy is a drug class and cannot be matched by name; hospitals add their agents to the list.
3. **Dose times:** `hospital_settings.clinical.dose_slot_times` (IST). Defaults: morning 08:00, afternoon 14:00, evening 18:00, night 21:00. A three-part pattern (1-0-1) uses morning, afternoon and night; a four-part pattern uses all four. Classic codes keep fixed hours (BD 09/21, TDS 06/14/22, Q6H 00/06/12/18…). `ALT_DAYS` doses every second day from the order start, `WEEKLY_2` days 0 and 3, `WEEKLY_3` days 0, 2 and 4, `MONTHLY` the start day-of-month.
4. **Give-dose supply guard:** a dose needs `pharmacy_status` dispensed or partly dispensed, except a STAT in an emergency encounter and a verbal order (spec: "executes at once").
5. **Patient's own medicines (open):** the schema has nowhere to mark an order as own supply, so such doses are currently refused as awaiting pharmacy. This needs a decision: a new column (database rule: ask first) or another marker.
6. **Verbal-order co-sign:** only the doctor named on the verbal order, never the nurse who entered it. Doctors co-sign at `POST /api/v1/hospital/clinical/verbal-orders/:orderId/cosign`.
7. **Death:** a nurse never declares death. Code blue `declared_dead` raises a level-3 alert to the treating doctor; last offices and body handover need the doctor's death transaction (`encounter.status = 'expired'`).
8. **Transfer accept:** reception's transfer (bed-flow core) releases the old bed and reserves the new one; the receiving nurse's accept only occupies that reserved bed.
