# Gap Analysis: Doctor Portal Backend

## 1. Executive Summary

This document establishes the comprehensive Gap Analysis for building the **Doctor Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The existing backend codebase already provides:
1. **Super Admin Platform (11 tables):** System governance, tenant hospitals, subscription plans, invoices, master items, global templates, support tickets, data imports, platform settings, password requests, and audit logs.
2. **Hospital Admin Portal (16 tables):** Tenant locations (branches, wards, rooms, beds, counters, OT rooms), clinical/administrative departments, hospital settings (counters, escalation matrices, clinical rules), roles, parties (insurers, TPAs, suppliers, referral partners), price items (tariffs, packages), rules, approvals, coupons, compliance records, tasks (housekeeping, maintenance), MRD entries, pharmacy/store inventory items, stock documents, stock movements, and notifications.
3. **Receptionist / Shared Core Data Layer (9 tables):** Patients (EMPI, demographics, payer profiles), encounters (OPD visits, IPD admissions, Emergency triage, Day-Care sessions, Tele-consultations, Diagnostic walk-ins), encounter locations (bed occupancy, transfer tracking), service orders (diagnostic and procedure orders), charges (unified billing line items), bills (invoices), payments (receipts, deposits, refunds), cash ledgers, and cash ledger entries.
4. **Core Services:** Order placement, bed reservation, bed transfer, bed release, charge posting, billing preview/creation, and receipt accounting.

The **Doctor Portal** introduces the clinical decision-making, diagnostic review, prescribing, inter-departmental collaboration, surgical, inpatient care, and clinical governance layer. It covers Outpatient (OPD), Inpatient (IPD), Emergency, Surgery/OT, ICU/NICU, Day-care, and Discharge workflows.

To prevent architectural bloat and adhere to the strict **12-table rule (PART T3)**, exactly 12 new tables are added alongside targeted non-breaking enhancements to existing tables (`service_orders`, `encounters`, `mrd_entries`, `charges`, `approvals`, and `notifications`).

---

## 2. Existing Infrastructure & Reusable Platform Assets

| Infrastructure Area | Existing Asset / Path | Reusable Capability for Doctor Portal |
|---|---|---|
| **Runtime & Language** | Node.js 20 LTS, Express 4, TypeScript Strict | Consistent runtime environment, strict typing, async/await error propagation. |
| **Database & ORM** | PostgreSQL 16, Prisma ORM 5.22 | Reused for schema migrations, models, type-safe client, and raw SQL where needed. |
| **Multi-Tenant Context** | `src/modules/hospital/common/tenantContext.ts` | Injects `req.hospitalId`, runs `withTenantSession()` injecting `app.hospital_id` and `app.user_id` into PostgreSQL session for RLS. |
| **Active Hospital Guard** | `src/modules/hospital/common/requireHospitalActive.ts` | Suspended tenant handling: must be adapted so that **clinical endpoints for already admitted patients remain accessible** during suspension. |
| **Role Authorization** | `src/modules/hospital/common/hospitalAuthorize.ts` | Evaluates `roles.permissions + users.extra_access ∩ package modules`. |
| **Statutory Clinical Writing Check** | `src/utils/clinicalWriting.ts` & `hospitalAuthorize.ts` | Validates council registration (`users.profile.clinical.registration_no` and `registration_expiry > now()`); enforces HTTP 403 `CREDENTIAL_INVALID` when missing/expired. |
| **Branch Scoping** | `src/modules/hospital/common/branchScope.ts` | Scopes patient and encounter visibility to doctor's assigned branch where applicable. |
| **Audit Logging** | `src/utils/audit.ts` (`audit_logs` table) | Mandated for every patient record open, break-glass event, clinical note sign/amend, order, prescription, gating override, and death transaction. |
| **Atomic Numbering** | `src/modules/hospital/common/numbering.ts` | Concurrency-safe sequence generation with row-level locks on `hospital_settings.counters` (`prescription_no`, `surgery_no`, `mccd_no`). |
| **Clinical Shield (Rule 2)** | `src/modules/hospital/common/clinicalShield.ts` | Redacts clinical notes, diagnoses, test results, and prescriptions from non-clinical roles (receptionist, billing clerk). |
| **Approvals Engine** | `src/modules/hospital/approvals/approvals.service.ts` | Reused for discounts exceeding the doctor's discretionary limit. |
| **Price Catalogs & Tariffs**| `src/modules/hospital/pricing/pricing.service.ts` | Reused to resolve surgery charges, assistant fees, anaesthesia fees, OT charges, and doctor visit charges from `price_items`. |
| **Notifications Service** | `src/modules/hospital/notifications/notifications.service.ts` | In-app user notifications and email alerts (differentiated from clinical escalations in the new `alerts` table). |
| **Templating & PDF** | `src/utils/pdf.ts`, `templateRenderer.ts`, `templateCatalogue.ts` | Reused for rendering OPD prescription sheets, discharge summaries, notes, and certificates. |
| **Job Scheduling** | `src/jobs/index.ts` (`node-cron`, `Asia/Kolkata`) | Infrastructure for 5-min alert escalation, 15-min consult/readiness checks, hourly co-sign checks, daily 06:00 registration checks, and daily 23:00 OPD audits. |
| **Live Stock Accounting** | `src/modules/hospital/store/` (`stock_movements`, `items`) | Computing live available pharmacy stock by aggregating movements for item linked to `drug_code` in pharmacy stores. |

---

## 3. Module-by-Module Gap Analysis (18 Sidebar Modules + Top Bar)

### 3.1 Module 1: Dashboard
* **Current State:** Hospital Admin dashboard computes administrative and census metrics; Reception dashboard computes token and front-desk cash metrics.
* **Doctor Requirements:**
  * Today's OPD statistics: Booked, arrived, waiting, currently with doctor, completed.
  * Admitted patients under care team grouped by ward, sorted by acuity/critical alerts first.
  * Diagnostic reports ready for review (unreviewed lab and radiology), with critical findings highlighted.
  * Open alerts & escalations awaiting acknowledgement.
  * Items pending co-signature (resident notes, nurse verbal orders, discharge drafts).
  * Consult requests awaiting acceptance or reply.
  * Surgeries scheduled for today and tomorrow with readiness indicators.
  * Discharges advised awaiting final summary sign-off.
  * Duty doctor: Handover awaiting acknowledgement.
  * Monthly clinical target progression: OPD visits, admissions, surgeries, and attributed revenue vs monthly target.
  * Pending insurance / Aarogyasri clinical queries.
  * Quick action triggers: Call next OPD patient, review reports, acknowledge alert, co-sign, open patient workspace.
* **Gaps to Address:** Build `GET /api/v1/hospital/doctor/dashboard` aggregating data across `encounters`, `service_orders`, `clinical_notes`, `medication_orders`, `surgeries`, `alerts`, `handovers`, `duty_roster`, and `charges`.

### 3.2 Module 2: OPD Queue
* **Current State:** Reception queue service manages appointment tokens and reception check-in. Vitals recording is partially modelled.
* **Doctor Requirements:**
  * Filter queue by target date (defaults to today) and doctor (`doctorUserId` or assigned department).
  * Display tokens, patient demographics (name, age, gender, UHID), visit kind (new, follow-up, free follow-up), waiting time, payer, and priority.
  * Display pre-recorded nursing vitals directly on queue cards with abnormal flags (e.g., BP > 140/90, SpO2 < 95).
  * Status progression: `waiting` -> `with_doctor` (`POST /opd-queue/:encounterId/start`) -> `awaiting_results` -> `completed`.
  * Actions: Start consultation, skip (move to skipped status), recall (restore skipped token to waiting), transfer to another doctor (with mandatory reason, updating `encounters.doctor_user_id` and audit).
  * Support tele-consultation appointments with video link indicator.
* **Gaps to Address:** Build OPD queue controller, consultation status transition actions, doctor-to-doctor transfer endpoints, and integration with pre-recorded triage vitals.

### 3.3 Module 3: My Patients
* **Current State:** Generic encounter listing exists; no concept of care-team relationship or shift coverage.
* **Doctor Requirements:**
  * Multi-tab patient list:
    1. `opd`: OPD visits today.
    2. `admitted`: Inpatient care-team patients where user is primary consultant, treating doctor, or care-team member.
    3. `covered`: Patients in wards covered by the doctor's active shift from `duty_roster`.
    4. `icu`: Patients currently occupying beds in ICU/NICU units.
    5. `discharged`: Patients discharged within the past 30 days under the doctor's care.
    6. `followups`: Patients with scheduled follow-ups due.
  * Indicators per row: Ward/bed, day of stay, post-operative day (POD), primary diagnosis, user's care role, unreviewed results count, open alerts count, missed doses count, and **"New items count"** since doctor's last view (via `last_viewed` table).
  * Actions: Open workspace, write round note, order tests, prescribe, request transfer, advise discharge.
* **Gaps to Address:** Create `GET /api/v1/hospital/doctor/my-patients?tab=...` with care-team filtering, duty-ward resolution, and delta calculation against `last_viewed`.

### 3.4 Module 4: Consultation / Patient Workspace
* **Current State:** Only administrative patient profile and encounter header exist.
* **Doctor Requirements:**
  * **Header:** Sticky banner displaying patient name, age, gender, UHID, encounter no, ward/bed, payer, primary consultant, verified allergies banner in bold red, flags (VIP, MLC, isolation, fall risk, DNR), diet/NPO status, and current location.
  * **Summary Panel:** Active diagnoses, current scheduled medications, latest vitals trend, latest key lab/radiology findings, procedures done, current treatment plan, pending items.
  * **Timeline Panel:** Chronological feed of all clinical notes, orders, results, medication doses (given/missed/held), vitals, ward transfers, and documents. Highlight items created after `last_viewed.viewed_at`. Filter by event type and date.
  * **Vitals & Charts:** Tabular and graphical vitals history (temperature, pulse, BP sys/dia, SpO2, respiratory rate, pain, weight, height, BMI, blood sugar, GCS, Early Warning Score EWS), intake/output balance (24h cumulative).
  * **Notes (Sub-module 4.1):** 21 distinct clinical note types (OPD consultation, emergency, admission, round, consult request/reply, pre-anaesthesia, operation, anaesthesia record, procedure, transfer, death, resuscitation, LAMA advice, referral out, discharge summary, delivery, newborn exam, ICU daily, daycare plan, daycare session, addendum). Structured JSON content + free text. Immutable once signed; amendments create a linked new version. Resident notes flag `cosign_required = true`.
  * **Diagnoses (Sub-module 4.2):** ICD-10 code lookup or free text, type (`provisional`, `final`, `secondary`), primary flag, status (`active`, `resolved`, `error`).
  * **Allergies:** Categorized as `drug`, `food`, or `other`. Substance, drug code, reaction, severity (`mild`, `moderate`, `severe`), source (`patient_told` vs `documented`), status (`active`, `inactive`), verified by doctor.
  * **Care Team:** Members, care role (`primary_consultant`, `treating_doctor`, `consultant`, `anaesthetist`, `intensivist`, `neonatologist`, `emergency_doctor`), from/to timestamps. Ability for primary consultant or treating doctor to add/remove specialists.
  * **Documents:** Clinical consent forms, outside records, diagnostic uploads.
  * **Billing Summary:** Non-editable view of running charges, deposit balance, payer approval. Discretionary discount button within doctor limit.
  * **Last Viewed Tracking:** Updating `last_viewed` on open (`POST /encounters/:id/viewed`).
  * **Break-Glass Mechanism:** When doctor has no natural access via care-team, duty, emergency, consult, or OPD queue, allow temporary 4-hour break-glass grant (`POST /patients/:id/break-glass`) requiring mandatory justification, audited and notified to Hospital Admin.
* **Gaps to Address:** Build all workspace endpoints, note creation/signing/amendment lifecycle, diagnosis manager, allergy manager, care team manager, timeline aggregator, and break-glass engine.

### 3.5 Module 5: Reports & Images (Results & Gating)
* **Current State:** `service_orders` stores basic order metadata; no diagnostic result attachment or review workflow exists.
* **Doctor Requirements:**
  * List all diagnostic results for doctor's patients: pending, preliminary, final, amended. Critical findings highlighted in red.
  * View lab reports: structured parameters, units, reference intervals, high/low flags, historical trend comparisons.
  * View radiology studies: images/attachments, radiologist interpretation, sign-off details.
  * Actions: Mark as Reviewed (`POST /orders/:id/review` and bulk review `POST /results/review-bulk`), add review comment.
  * Acknowledge critical results (`POST /orders/:id/acknowledge-critical`) with audit.
  * **Results Gating (Rule 4 & C3):** Critical safety gate blocking final diagnosis entry, treatment medication change, surgical start (`in_ot`), and discharge summary sign-off until all relevant pending/final results are marked "Reviewed". Provide emergency gating override endpoint with mandatory reason (`POST /encounters/:id/gating-override`).
* **Gaps to Address:** Modify `service_orders` table schema with review and critical columns; build results listing, review endpoints, critical acknowledgement, and `resultsGating.service.ts`.

### 3.6 Module 6: Round Notes & Inpatient Progress
* **Current State:** No clinical progress notes or round tracking.
* **Doctor Requirements:**
  * Ward round listing: patients in ward, post-op day or admission day of stay, last round note timestamp, latest vitals, new items, pending tests, missed doses, nurse escalations.
  * Write round note: subjective complaints, examination findings (wound, drains, system checks), results reviewed, updated clinical plan, orders.
  * On note signature: primary consultant is immediately notified with "New" badge.
  * Primary consultant can co-sign, reply (threaded note), or add instructions that automatically spawn service orders and nursing tasks.
  * Optional rounds checklist: Mark patient as "seen today".
  * Automatic doctor visit billing: First signed round/ICU note per doctor per day automatically posts a `doctor_visit` charge to the encounter.
* **Gaps to Address:** Implement round note workflow, consultant threaded replies, and automated `doctor_visit` charge posting integration with `charges.core.ts`.

### 3.7 Module 7: Ward Duty & Handover
* **Current State:** No duty roster or shift handover tables.
* **Doctor Requirements:**
  * **Shift Intake:** On shift start, display duty doctor's assigned wards (from `duty_roster`), ward patient snapshot, latest vitals and trends, changes since previous shift, pending results, open alerts, and incoming handover.
  * **Handover Acknowledged:** Mandatory acknowledgement of previous shift's handover (`POST /handovers/:id/acknowledge`). If unacknowledged within threshold (e.g., 30 mins), escalate to Charge Nurse and Manager on Duty (MOD).
  * **Shift End Handover:** Structured SBAR (Situation, Background, Assessment, Recommendation), pre-filled with data, pending items to chase, and overnight precautions (`POST /handovers`).
  * **Leave Delegation:** Doctor can delegate patients, co-sign queue, and alerts to another doctor for a defined date range (`POST /delegations`).
* **Gaps to Address:** Build `duty_roster`, `handovers`, and `access_grants` (delegation) tables and endpoints, along with pre-filled SBAR aggregation logic.

### 3.8 Module 8: Emergency
* **Current State:** Emergency quick registration creates encounter with `encounterType = 'emergency'` and `triageLevel`.
* **Doctor Requirements:**
  * Emergency tracking board: Patients sorted strictly by triage acuity colour (Red, Orange, Yellow, Green), not token sequence. Display arrival elapsed time, assigned doctor, pending tests, disposition status, unknown/MLC flags, and ambulance pre-alerts.
  * Take patient: Assign emergency doctor to encounter care team.
  * Emergency note: Arrival triage, primary survey (ABCDE), secondary survey, treatments administered with timestamps.
  * Immediate STAT orders: Diagnostic tests and medications release immediately without awaiting billing payment (Rule C9 & 18).
  * Emergency Disposition (`POST /emergency/:encounterId/disposition`):
    * Discharge home: prescription + emergency summary.
    * Admit: ward/ICU admission request.
    * OT: emergency surgery request with readiness override.
    * Refer out: transfer-out letter.
    * LAMA: LAMA advice note.
    * Death: resuscitation record + death note.
* **Gaps to Address:** Build emergency board controller, emergency note serializer, STAT order auto-release integration, and disposition state machine.

### 3.9 Module 9: Surgery
* **Current State:** Locations table supports `location_type = 'ot_room'`, but no surgical scheduling or perioperative records exist.
* **Doctor Requirements:**
  * Surgery booking: Patient, procedure code/name, side/site, primary surgeon, assistant surgeon, anaesthetist, anaesthesia type, planned start, expected duration, OT room, implants required, blood requirements, package price item.
  * Pre-Op Readiness Gate: Surgery status cannot transition to `in_ot` without:
    1. Pre-anaesthesia check (PAC) completed with ASA grade and fitness.
    2. Signed consents: Surgery consent, Anaesthesia consent, Blood consent.
    3. Pre-op checklist completed by nurse.
    4. Relevant diagnostic investigations reviewed.
    * Emergency override allows bypassing readiness with mandatory recorded reason.
  * Intra-Op Records: Operation note (surgeon), Anaesthesia record (anaesthetist), implants serial numbers, histopathology specimen orders.
  * Post-Op Orders: Post-anaesthesia recovery orders, IV fluids, analgesia, drain monitoring, diet timeline.
  * Automated Billing: On signing operation note and anaesthesia record, automatically post charges: `surgery_fee`, `assistant_fee`, `anaesthesia_fee`, `ot_charge`, and `recovery_charge` from `price_items` mapped to surgeon.
* **Gaps to Address:** Build `surgeries` table, readiness evaluation engine, operation/anaesthesia note handlers, and automated surgical charge posting.

### 3.10 Module 10: ICU / NICU
* **Current State:** No specialized intensive care views.
* **Doctor Requirements:**
  * ICU Board: Bed-wise patient cards with real-time vitals trends, ventilator/oxygen support parameters, running continuous infusions and titration rates, pending labs, Early Warning Scores, ICU day count.
  * Actions: ICU daily progress note, infusion orders with titration rules, ventilator instruction orders, step-down transfer request to general ward.
  * NICU Board: Maternal link (`mother_patient_id`), birth weight, gestational age, phototherapy orders, incubator tracking.
  * Weight-Based Pediatric/NICU Dose Calculator (`POST /encounters/:id/dose-calculator`): Accepts drug code and current weight; computes recommended dose, volume, frequency, and safe ceiling limits.
* **Gaps to Address:** Build ICU/NICU board queries, dose calculation utility, and step-down transfer integration.

### 3.11 Module 11: Consults
* **Current State:** Consultations are not modelled as inter-physician orders.
* **Doctor Requirements:**
  * Ordering a consult: Speciality, specific doctor (optional), priority (routine 4h vs urgent 30m), clinical question. Creates a `service_orders` record with `order_type = 'consult'`.
  * Consults inbox: Incoming consult requests (assigned to doctor or doctor's speciality) and outgoing requests.
  * Actions: Accept consult, decline/redirect consult with reason, reply (`POST /consults/:orderId/reply`) by creating a linked `clinical_notes` (type `consult_reply`).
  * Escalation: Overdue consults trigger escalation alert to the Department Head.
* **Gaps to Address:** Consult order creation, consult inbox filtering, reply workflow, and overdue scheduler job.

### 3.12 Module 12: Discharge
* **Current State:** Reception portal handles discharge desk financial clearance and bed release, but doctor clinical discharge advice and summary do not exist.
* **Doctor Requirements:**
  * Discharge Advice (`POST /encounters/:id/discharge-advice`): Blocked if relevant diagnostic results are unreviewed (Rule C3 & 4). Records discharge type, planned discharge date/time, and initial instructions.
  * Discharge Summary (`clinical_notes` type `discharge_summary`):
    * Pre-populated with admission date, discharge date, stay duration, primary and secondary diagnoses, procedures performed (from surgeries), presenting complaints, course in hospital (including ICU stay), transfusion history, discharge vitals, discharge medications, dietary advice, physical activity restrictions, urgent red-flag warning signs ("return immediately if..."), and scheduled follow-up date (with weekday and consulting doctor).
    * Drafted by resident/treating doctor; signed by primary consultant.
    * Print output formatted per hospital template; option to dispatch to patient via WhatsApp/SMS.
  * Special Discharge Types:
    * LAMA (Left Against Medical Advice): LAMA advice note explaining risks.
    * Transferred Out: Referral letter with clinical summary and receiving facility details.
    * Absconded: Formal clinical note documenting time of disappearance.
    * Expired: Death transaction (Module 4.1 death note, resuscitation record, MCCD draft, stopping all active orders).
  * Discharge Tracker: Cross-departmental tracking showing advice given -> summary signed -> pharmacy returns -> billing clearance -> settlement -> bed released.
  * Post-Discharge Pending Results: Results arriving after discharge notify the primary consultant, who can mark "Informed patient".
* **Gaps to Address:** Build discharge advice endpoints, discharge summary pre-population engine, discharge tracker endpoint, and post-discharge result notification logic.

### 3.13 Module 13: Co-Sign Queue
* **Current State:** No signature delegation or co-signature tracking.
* **Doctor Requirements:**
  * Queue of items awaiting consultant co-signature:
    1. Resident/treating doctor clinical notes (`cosign_required = true`).
    2. Verbal/telephone medication orders entered by nurses.
    3. Discharge summaries drafted by junior doctors.
    4. Consult replies needing consultant sign-off.
  * Display statutory deadline (default 24h from entry).
  * Actions: Co-sign, co-sign with comment, return for correction (with comment), reject (with reason).
  * Overdue escalation: Remind consultant; if still unaddressed, escalate to Medical Superintendent / Hospital Admin.
* **Gaps to Address:** Build `GET /api/v1/hospital/doctor/cosign-queue` and `POST /cosign/:type/:id/approve|return|reject` endpoints.

### 3.14 Module 14: Alerts (Clinical Alerting & Escalation)
* **Current State:** The `notifications` table handles standard in-app notifications. No clinical acknowledge/escalate state machine exists.
* **Doctor Requirements:**
  * Dedicated `alerts` table for clinical safety events:
    * `CRITICAL_LAB_VALUE`, `CRITICAL_RADIOLOGY_FINDING`, `ABNORMAL_VITALS`, `HIGH_EWS`, `MISSED_MEDICATION_DOSE`, `NURSE_ESCALATION`, `HANDOVER_PENDING`, `CONSULT_OVERDUE`.
  * Multi-level escalation: Level 1 (Duty Doctor) -> Level 2 (Primary Consultant) -> Level 3 (Manager on Duty / Medical Superintendent).
  * Each alert tracks acknowledgement deadline (`ack_due_at`), acknowledging user, timestamp, and optional clinical action note.
  * Actions: Acknowledge, acknowledge and act (opens relevant order/note), escalate manually, reassign to colleague.
  * Automated 5-minute background job to advance unacknowledged alerts to next level.
* **Gaps to Address:** Create `alerts` table, alert insertion hooks, alert management endpoints, and 5-minute node-cron escalation worker.

### 3.15 Module 15: Coupons & Discounts
* **Current State:** Hospital Admin coupon engine and approval engine exist. Receptionist can apply discounts up to desk limit.
* **Doctor Requirements:**
  * Doctor Discretionary Discount: Doctor can grant discount on own patient's consultation, IPD bill, or surgery fees (amount or percentage, with mandatory reason).
  * Limit Evaluation: If discount is within doctor's limit (configured in doctor profile or hospital settings), it applies directly; if exceeding limit, it automatically creates an entry in `approvals` table (`approval_type = 'discount'`). Doctors cannot approve their own discount requests.
  * Coupon Issuance: Doctor can issue coupons to patients if permitted by hospital coupon campaign rules.
  * History: View history of discounts and coupons authorized by the doctor.
* **Gaps to Address:** Implement doctor discount endpoint (`POST /encounters/:id/discounts`), coupon issuance endpoint, and discount history queries.

### 3.16 Module 16: My Schedule & Delegation
* **Current State:** User profiles store basic `opd_schedule`.
* **Doctor Requirements:**
  * View OPD schedule: Consultation days, time slots, consultation room.
  * Mark unavailability / leave requests: Specify date range and reason; flag booked appointments for front-desk rescheduling.
  * View on-call and ward duty roster assignments (from `duty_roster`).
  * Leave Delegation: Create delegation grant (`access_grants` with `grant_type = 'delegation'`) transferring patient access, co-sign queue, and alerts to a covering doctor during absence.
* **Gaps to Address:** Build schedule viewing endpoint, leave unavailability endpoint, and delegation grant management.

### 3.17 Module 17: My Revenue & Target
* **Current State:** `hospital/targets` models doctor targets; no revenue computation from clinical billing.
* **Doctor Requirements:**
  * Track current month performance vs targets: OPD consultation count, IPD admission count, surgery count, gross revenue generated.
  * Attribution: Inpatient revenue attributes to `encounters.revenue_doctor_id` (initialized to primary admitting consultant, updated upon formal care transfer). Procedure and visit revenue attribute to performing doctor.
  * Revenue breakdown by service type: Consultations, Lab, Radiology, Procedures, Bed stay, Surgery, Pharmacy.
  * List contributing patients with financial totals (non-financial clinical details masked for non-treating staff; doctor sees own patient details).
* **Gaps to Address:** Build revenue calculation service reading from `charges` and `encounters`, daily 23:00 snapshot job, and doctor revenue API endpoints.

### 3.18 Module 18: Templates & Favourites
* **Current State:** Platform templates table exists for system-wide templates.
* **Doctor Requirements:**
  * Doctor personal favourites and department-shared templates:
    1. `medicine`: Frequently prescribed drugs with pre-configured dosage pattern, route, timing, and instructions.
    2. `prescription_template`: Full prescription sets (e.g., "Adult Viral Fever", "Acute Gastroenteritis").
    3. `order_set`: Bundled diagnostic and nursing orders (e.g., "Pre-Op Laparoscopy Workup", "DKA Admission Protocol").
    4. `note_template`: Pre-formatted clinical note boilerplates.
    5. `advice`: Standard lifestyle, dietary, and post-procedure instructions.
  * Sharing: Department Head can share templates department-wide.
  * Actions: Create, update, share, delete (own only).
* **Gaps to Address:** Create `favourites` table, CRUD endpoints, and department sharing filters.

---

## 4. Prescribing & Medication Lifecycle (PART H)

* **Current State:** No medication order or prescription line tables exist. Receptionist billing charges price items, but does not handle clinical pharmacotherapy.
* **Doctor Requirements:**
  1. **Drug Master Lookup with Live Stock (H1, H2):**
     * Search master drugs by generic name, brand name, or composition.
     * Allow free-text items for uncatalogued products, marked as "not in stock list".
     * Standard form prefixes: TAB, CAP, SYP, INJ, LOTION, CREAM, GEL, OINT, SHAMPOO, SOAP, OIL, DROPS, INHALER, OTH.
     * Dosage patterns: Morning-Afternoon-Night (e.g., `1-0-1`, `0-0-1`, `10ml-10ml-10ml`).
     * Real-time pharmacy stock lookup (In Stock / Low / Out of Stock based on `stock_movements` in pharmacy stores). Suggest in-stock alternatives with identical composition and strength when out of stock. Live stock is strictly for doctor view and is **never printed** on prescriptions (Rule 7).
  2. **Clinical Safety Checks (H3, Rule 6):**
     * **Allergy Check:** Compares drug code and composition keywords against patient's active allergies. If conflict exists, prescribing is blocked unless doctor supplies an explicit clinical override reason (`ALLERGY_CONFLICT`).
     * **Drug Interaction Check:** Evaluates interactions against currently active medications.
     * **Duplicate Therapy Check:** Detects identical therapeutic class or active molecule already running.
     * **Dose & Renal Safety:** Checks adult/pediatric weight-based dose limits; checks latest Serum Creatinine / eGFR lab results to flag renal dose adjustments.
     * **Pregnancy & Schedule Warning:** Flags Schedule H, H1, X drugs and pregnancy contraindications.
  3. **Prescription Lifecycle & IPD Orders (H7, H8):**
     * Draft -> Signed. Signed orders are immutable.
     * IPD extras: Start/stop times, STAT vs PRN vs Scheduled, infusion rates and titration rules, maximum PRN doses per day.
     * Modifying or stopping an IPD medication: Transaction marks old order stopped/modified (`stop_at = now()`), creates new order (`replaced_by_id` link), and generates high-priority alerts for current and next-shift ward nurses (Rule 8).
     * Verbal/Telephone Orders: Entered by ward nurse with `verbal_order = true`; placed in doctor's co-sign queue with 24h deadline.
     * Pharmacy loopback: Pharmacy status updates (`pending`, `verified`, `dispensed`, `partly_dispensed`, `out_of_stock`, `substituted`).
  4. **Discharge Medications (H9):**
     * Selected from active inpatient medications (reconciled: continue, modify, stop) plus new discharge medications. Included in discharge summary.
  5. **OPD Prescription Sheet Printing (H6):**
     * Generated from hospital template: Hospital branding, doctor details with council registration number, patient block, clinical findings, formatted Rx table, advice, warning signs, next visit date with weekday, doctor digital/manual signature line.
* **Gaps to Address:** Build `medication_orders` table, prescribing safety check engine (`prescriptionCheck.service.ts`), live pharmacy stock resolver, modify/stop transaction logic, and prescription PDF generator.

---

## 5. Access Control & Patient Access Rules (PART T2)

* **Current State:** Generic `authenticate -> tenantContext -> requireHospitalActive -> hospitalAuthorize -> branchScope` pipeline.
* **Doctor Requirements:**
  * Extended Middleware Pipeline:
    $$\text{authenticate} \rightarrow \text{tenantContext} \rightarrow \text{requirePasswordChanged} \rightarrow \text{requireHospitalActive} \rightarrow \text{hospitalAuthorize} \rightarrow \text{branchScope} \rightarrow \text{patientAccess} \rightarrow \text{validate} \rightarrow \text{controller}$$
  * **Patient Access Verification (`patientAccess`):**
    Full clinical access granted if **ANY** condition is satisfied:
    1. User is in `encounters.care_team` (active from/to range) of an open encounter of the patient, or is `encounters.doctor_user_id`.
    2. User is on duty now (`duty_roster`) for the ward of the patient's current bed (`encounters.current_bed_id` -> room -> ward).
    3. User is assigned or on duty in emergency for an emergency encounter.
    4. User is the consultant of an open consult order (`service_orders` where `consult_to_user_id = user.id`).
    5. User holds an active delegation grant (`access_grants` where `grant_type = 'delegation'` and `to_user_id = user.id`) from a doctor with access.
    6. OPD: Patient is in user's queue today or patient had a prior visit with user (historical clinical continuity).
    * If none match: summary-only access (name, age, location) and break-glass endpoint (`POST /patients/:id/break-glass` with reason) granting 4 hours of access, audited and notified to Admin.
    * Restricted Patients (VIP / MLC): Always require an explicit reason even for care team members (audited).
  * **Clinical Writing Credential Check:**
    Before any sign/create action on clinical entities, verify user has `users.profile.clinical.registration_no` and `registration_expiry > now()`; otherwise return HTTP 403 `CREDENTIAL_INVALID`.
  * **Suspended Hospital Access:**
    In `requireHospitalActive`, if hospital status is `suspended`, clinical endpoints for already admitted patients remain accessible to safeguard human life.
  * **Field Filtering:**
    Shared serializers ensure non-clinical roles (receptionist, billing, support) never receive clinical note content, diagnoses, results, or prescriptions.
* **Gaps to Address:** Implement `patientAccess.ts` middleware, `breakGlass.service.ts`, registration validation enhancements, and clinical serializers.

---

## 6. Shared Clinical Architecture (PART T4 & PART L)

The Doctor portal establishes the **Shared Clinical Services layer** in `src/modules/hospital/clinical/`, which will be reused and extended by subsequent portals:
1. `observations`: Recording and correcting vitals, scores (GCS, EWS), blood sugar, intake/output.
2. `medication-orders`: Pharmacy verification status updates, verbal orders by nurses.
3. `alerts-escalation`: Clinical safety alerts, multi-tier escalation, acknowledge/escalate hooks.
4. `handovers`: Inter-shift SBAR handovers for doctors, nurses, and MOD.
5. `care-team-access`: Dynamic care team assignment, delegation, and break-glass grants.
6. `results-gating`: Diagnostic result review status, critical value acknowledgement, and gating overrides.
7. `duty-roster`: Shift roster mapping doctors and nurses to wards and emergency units.

---

## 7. Scheduled Background Jobs (PART T6)

| Frequency | Job Name | Primary Responsibility |
|---|---|---|
| **Every 5 min** | `alertEscalation.ts` | Advance unacknowledged clinical alerts through escalation chain (Duty Doctor -> Consultant -> MOD); check pending handover acknowledgements. |
| **Every 15 min** | `clinicalReminders15m.ts` | Escalate overdue consults to Department Head; alert surgeon and anaesthetist if surgery starts within 2h and readiness is incomplete; end expired break-glass and delegation grants. |
| **Hourly** | `cosignAndResultsHourly.ts` | Remind consultants of pending co-sign items nearing deadline; report overdue co-signs to Medical Superintendent; remind doctors of unreviewed lab/radiology results. |
| **Daily 06:00** | `dailyRegistrationCheck.ts` | Check doctor medical council registration expiries; suspend signing access if expired and alert Admin/HR; remind doctors of discharges advised yesterday without signed summary. |
| **Daily 23:00** | `dailyOpdAuditAndRevenue.ts` | Remind doctors of unclosed OPD visits; take daily revenue and clinical target snapshot. |

All jobs will be registered in `src/jobs/hospital/` running with `Asia/Kolkata` timezone, built strictly idempotent, and audited under actor `system`.

---

## 8. Summary of Gaps & Implementation Roadmap

1. **Phase 0:** Read codebase and schema; produce `docs/GAP_ANALYSIS_DOCTOR.md`, `docs/DATA_MODEL_DOCTOR.md`, and `docs/ASSUMPTIONS_DOCTOR.md` (no code). Wait for user approval.
2. **Phase 1:** Database migrations (schema updates + 12 new tables + RLS + immutability trigger), `patientAccess` middleware, credential check, break-glass / delegation grants, duty roster, `last_viewed`, and `/updates` polling.
3. **Phase 2:** Patient workspace (header, summary, timeline, vitals, allergies, diagnoses, care team, documents, billing summary) and shared observations.
4. **Phase 3:** OPD queue, consultation notes, orders (including payment-based release), results view, review actions, critical acknowledgement, results gating with override.
5. **Phase 4:** Prescribing (search with live stock, safety checks, favourites, sign, print/send, pharmacy status loop, IPD modify/stop, discharge medications).
6. **Phase 5:** IPD: admission request, admission/round notes, consultant notifications, co-sign queue, verbal orders, transfers, consults.
7. **Phase 6:** Duty & handover, alerts with escalation (5-min job), emergency board and disposition.
8. **Phase 7:** Surgery (request, schedule, readiness, pre-anaesthesia, operation note, anaesthesia record, post-op orders, charges) and ICU/NICU (boards, dose calculator).
9. **Phase 8:** Discharge (advice, summary, types, tracker, print/send), death transaction, LAMA, referral out, certificates, payer queries.
10. **Phase 9:** Discounts & coupons, schedule/unavailability, delegations, revenue & target, favourites, dashboard, doctor visit charges, scheduled jobs, shared clinical endpoints for later portals.
11. **Phase 10:** Full Jest test suite, documentation, and final checklist verification.
