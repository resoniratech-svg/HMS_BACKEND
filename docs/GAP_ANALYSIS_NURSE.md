# Gap Analysis: Nurse Portal Backend

## 1. Executive Summary

This document establishes the comprehensive Gap Analysis for building the **Nurse Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The existing backend codebase already provides:
1. **Super Admin Platform (11 tables):** System governance, tenant hospitals, subscription plans, invoices, master items, global templates, support tickets, data imports, platform settings, password requests, and audit logs.
2. **Hospital Admin Portal (16 tables):** Tenant locations (branches, wards, rooms, beds, counters, OT rooms), clinical/administrative departments, hospital settings (counters, escalation matrices, clinical rules), roles, parties (insurers, TPAs, suppliers, referral partners), price items (tariffs, packages), rules, approvals, coupons, compliance records, tasks (housekeeping, maintenance), MRD entries, pharmacy/store inventory items, stock documents, stock movements, and notifications.
3. **Receptionist / Shared Core Data Layer (9 tables):** Patients (EMPI, demographics, payer profiles), encounters (OPD visits, IPD admissions, Emergency triage, Day-Care sessions, Tele-consultations, Diagnostic walk-ins), encounter locations (bed occupancy, transfer tracking), service orders (diagnostic and procedure orders), charges (unified billing line items), bills (invoices), payments (receipts, deposits, refunds), cash ledgers, and cash ledger entries.
4. **Doctor / Shared Clinical Layer (12 tables):** Clinical notes (progress notes, discharge summaries), diagnoses, allergies, medication orders (inpatient & outpatient), observations (vital signs & scores), surgeries (pre-op, intra-op, post-op), handovers (doctor shift and cross-cover), alerts (clinical deterioration escalations), favourites, last viewed, access grants (break-glass, delegations), and duty roster (shift assignments).

The **Nurse Portal** introduces the bedside execution, continuous patient monitoring, medication administration, nursing assessments, task execution, shift continuity, and ward-level operational governance layer. It covers general wards, ICU/NICU, Operation Theatre (OT) and recovery, Emergency & Triage, OPD vitals station, Labour room, Dialysis / Day-Care, and Discharge / Death workflows.

To prevent architectural bloat and adhere to the strict **5-table rule (PART T3.2)**, exactly 5 new tables are added:
1. `medication_administrations`
2. `nurse_assignments`
3. `patient_devices`
4. `incidents`
5. `controlled_drug_register`

Targeted non-breaking enhancements will be applied to existing tables (`observations`, `clinical_notes`, `tasks`, `handovers`, `service_orders`, `surgeries`, `encounters`, `stock_documents`, and `charges`).

---

## 2. Existing Infrastructure & Reusable Platform Assets

| Infrastructure Area | Existing Asset / Path | Reusable Capability for Nurse Portal |
|---|---|---|
| **Runtime & Language** | Node.js 20 LTS, Express 4, TypeScript Strict | Consistent runtime environment, strict typing, async/await error propagation. |
| **Database & ORM** | PostgreSQL 16, Prisma ORM 5.22 | Schema migrations, Prisma models, type-safe query client, transactions, and raw SQL triggers. |
| **Multi-Tenant Context** | `src/modules/hospital/common/tenantContext.ts` | Injects `req.hospitalId`, runs `withTenantSession()` injecting `app.hospital_id` and `app.user_id` into PostgreSQL session for RLS. |
| **Active Hospital Guard** | `src/modules/hospital/common/requireHospitalActive.ts` | Suspended tenant handling: ensures clinical care for already admitted patients continues without interruption. |
| **Role Authorization** | `src/modules/hospital/common/hospitalAuthorize.ts` | Evaluates `roles.permissions + users.extra_access ∩ package modules`. |
| **Statutory Clinical Credential** | `src/modules/hospital/doctor/common/requireClinicalCredential.ts` & `src/utils/clinicalWriting.ts` | Validates nursing council registration (`users.profile.clinical.registration_no` with future `registration_expiry`); enforces HTTP 403 `CREDENTIAL_INVALID`. |
| **Branch Scoping** | `src/modules/hospital/common/branchScope.ts` | Scopes patient and ward visibility to nurse's assigned branch. |
| **Audit Logging** | `src/utils/audit.ts` (`audit_logs` table) | Mandated for every patient record open, break-glass event, dose administration, vitals recording, controlled drug entry, incident report, and handover. |
| **Atomic Numbering** | `src/modules/hospital/common/numbering.ts` | Concurrency-safe sequence generation with row-level locks on `hospital_settings.counters` (`incident_no`, `task_no`). |
| **Bed-Flow Core Service** | `src/modules/hospital/core/bed-flow.core.ts` | Reused for `receiveBedCore` (reserved -> occupied) and `transferBedCore` (closing old bed -> cleaning, opening new bed -> occupied). |
| **Charges Core Service** | `src/modules/hospital/core/charges.core.ts` | Reused for posting consumable and ward service charges (`source_type = 'consumable'`). |
| **Shared Observations** | `src/modules/hospital/clinical/observations/` | Core observation engine with NEWS2 early warning score calculation and abnormal value detection. |
| **Shared Handovers** | `src/modules/hospital/clinical/handovers/` | Shift handover creation, acknowledgement, and escalation tracking. |
| **Shared Medication Orders** | `src/modules/hospital/clinical/medication-orders/` | Verification status checks and drug safety validation. |
| **Duty Roster Service** | `src/modules/hospital/clinical/duty-roster/` | Roster lookups for charge nurses, superintendents, and duty staff. |
| **Store & Stock Movements** | `src/modules/hospital/store/` | Live stock tracking, indents (`requisition`), and returns (`return_to_store`). |
| **Notifications Service** | `src/modules/hospital/notifications/` | Real-time push, in-app notifications, SMS, and WhatsApp alerts. |
| **Templating & PDF** | `src/utils/pdf.ts`, `templateRenderer.ts` | Generating printable ward lists, 24h MAR snapshots, handover sheets, belongings lists, and body handover forms. |
| **Job Scheduling** | `src/jobs/index.ts` & `src/jobs/hospital/index.ts` | Background cron scheduler (Asia/Kolkata) for overdue doses, overdue vitals, registration checks, and downtime snapshots. |

---

## 3. Module-by-Module Gap Analysis (23 Modules + Top Bar)

### 3.1 Module 1: Dashboard
* **Current State:** Doctor dashboard computes OPD queue, admitted patients, ready lab results, and unacknowledged alerts. Hospital Admin dashboard computes occupancy and revenue.
* **Nurse Requirements:**
  * Assigned beds this shift with patient snapshots (name, bed, diagnosis, consultant, red allergies, NPO/diet, fall risk, isolation, DNR).
  * Doses due in the next hour and overdue doses.
  * Vitals due / overdue across assigned beds.
  * Tasks due / overdue (including carried-over tasks).
  * New or modified doctor orders since shift start (flagged "changed").
  * Newly published lab/radiology results requiring nurse awareness.
  * Open alerts & deteriorations (critical first).
  * High EWS patients.
  * Incoming admissions (reserved beds) and pending transfers (in/out).
  * Expected discharges today and pending indents.
  * Quick actions: Start medication round, Record vitals, Acknowledge alert, Receive patient, Write handover.
* **Gaps to Address:** Build `GET /api/v1/hospital/nurse/dashboard` aggregating live shift data based on `nurse_assignments` and patient status. Build `GET /api/v1/hospital/nurse/updates?since=` for near real-time polling.

### 3.2 Module 2: My Patients (This Shift) & Nursing Workspace
* **Current State:** Doctor workspace (`/api/v1/hospital/doctor/patients/:encounterId/workspace`) aggregates medical timeline and clinical notes.
* **Nurse Requirements:**
  * Shift-specific patient list (`GET /api/v1/hospital/nurse/my-patients`).
  * Bedside-optimized Workspace (`GET /api/v1/hospital/nurse/patients/:encounterId/workspace`):
    * Header: Patient demographics, bed code, consultant, ALLERGIES (in red), critical tags (DNR, isolation, fall risk, NPO, MLC, VIP).
    * Tabs: Summary, Timeline, Vitals & Scores, MAR, Intake/Output, Assessments & Care Plans, Tasks & Orders, Lines/Drains/Wounds, Nursing Notes, Results (read), Doctor Notes (read), Documents, Handover History.
    * Actions: Record vitals, Give dose, Add I/O, Add nursing note, Escalate, Enter verbal order, Collect sample, Raise indent.
  * Patient timeline (`GET /api/v1/hospital/nurse/encounters/:id/timeline?since=`).
  * Audit logging on open (`POST /api/v1/hospital/nurse/encounters/:id/viewed`).
  * Break-glass grant (`POST /api/v1/hospital/nurse/patients/:id/break-glass`).
* **Gaps to Address:** Create dedicated nurse workspace endpoints with bedside card serialization and strict role-based data projection.

### 3.3 Module 3: Ward Board
* **Current State:** Location model tracks bed status (`available`, `reserved`, `occupied`, `cleaning`, `blocked`), but lacks nursing acuity overlay, assigned nurse mapping, overdue dose counts, and charge nurse ratio tracking.
* **Nurse Requirements:**
  * Complete ward grid (`GET /api/v1/hospital/nurse/ward-board?ward=`): every bed with status colour, patient initials, assigned nurse, EWS indicator, overdue doses/tasks count, new results badge, isolation/fall icons, expected discharge.
  * Charge Nurse / Superintendent view: Nurse-to-patient ratio vs configured standard, unassigned beds (highlighted red), shift handover acknowledgement progress, staff present.
  * Bed assignment & reassignment controls directly from the ward board.
* **Gaps to Address:** Implement `ward-board` controller aggregating locations, current `nurse_assignments`, latest EWS observations, and pending tasks/doses.

### 3.4 Module 4: Admissions & Transfers
* **Current State:** Reception reserves beds; `bed-flow.core.ts` supports `receiveBedCore` and `transferBedCore`, but there are no nurse endpoints to execute identity verification and trigger admission assessments.
* **Nurse Requirements:**
  * Incoming list (`GET /api/v1/hospital/nurse/incoming?ward=`): Reserved beds awaiting arrival.
  * Receive in bed (`POST /api/v1/hospital/nurse/beds/:bedId/receive`):
    * Verifies patient identity (scan or manual wristband match).
    * Calls `receiveBedCore()` (bed status `reserved -> occupied`, encounter location `occupied_at` / `occupied_by`).
    * Bed daily charges begin from this timestamp.
    * Automatically generates initial nursing admission assessment task and first vitals prompt.
  * Transfer out (`POST /api/v1/hospital/nurse/encounters/:id/transfer-handover`): SBAR note (`note_type = 'transfer_handover'`) documenting drips, lines, last doses, belongings.
  * Incoming transfers (`GET /api/v1/hospital/nurse/transfers/incoming`): List of patients with transfer handovers pending acceptance.
  * Accept transfer (`POST /api/v1/hospital/nurse/transfers/:id/accept`): Calls `bed-flow.core.ts` to release old bed to `cleaning` and mark new bed `occupied`; switches bed charges at exact accept time.
  * Alert charge nurse if a reserved bed is not received within the hospital threshold (e.g., 30 mins).
* **Gaps to Address:** Implement admission arrival, identity verification, transfer handover, and acceptance workflows.

### 3.5 Module 5: Vitals & Scores
* **Current State:** Shared `observations` table supports vitals and NEWS2 EWS calculation (`obsCtrl.postObservations`), but lacks nurse-specific scheduling checks, multi-parameter charting, downtime flags, and quick bedside sets.
* **Nurse Requirements:**
  * Post vitals set (`POST /api/v1/hospital/nurse/encounters/:id/vitals`): Records batch of observations (`temp`, `pulse`, `bp_sys`, `bp_dia`, `rr`, `spo2`, `o2_support`, `o2_flow`, `avpu`, `gcs`, `pain`, `sugar`, `weight`, `height`, `bmi`). Automatically computes EWS. If abnormal, creates clinical alert and prompts immediate escalation.
  * Historical chart data (`GET /api/v1/hospital/nurse/encounters/:id/vitals?from=&to=`): Trends and graphs.
  * Overdue vitals query (`GET /api/v1/hospital/nurse/vitals/due?ward=`).
  * Strike-through correction (`POST /api/v1/hospital/nurse/observations/:id/correct`): Preserves original row, creates corrected row, links `corrected_by_id`.
* **Gaps to Address:** Extend `observations` schema (add `sub_type`, `note`, `downtime_entry`). Wire EWS threshold evaluation to escalation alerts.

### 3.6 Module 6: Medication Chart (MAR) & Administration
* **Current State:** Doctor prescribes in `medication_orders`. There is no table or mechanism for recording individual dose administration, PRN justification, high-alert second checks, controlled drug witnessing, or infusion/transfusion tracking.
* **Nurse Requirements:**
  * 48-Hour Dose Schedule Generation: When a medication order becomes active/verified, automatically generate scheduled `medication_administrations` rows (`status = 'due'`).
  * Order changes/stops: Immediately cancel future 'due' doses, create new rows with `change_flag = true`, and alert the nurse.
  * MAR View (`GET /api/v1/hospital/nurse/encounters/:id/mar?date=`): Matrix of orders and dose slots.
  * Medication Round (`GET /api/v1/hospital/nurse/medication-round?from=&to=`): Doses due across assigned patients.
  * Give Dose (`POST /api/v1/hospital/nurse/administrations/:id/give`):
    * Identity confirmation (barcode scan vs wristband).
    * Guard: Order active and not stopped; pharmacy dispensed (or STAT / own supply).
    * High-alert medication: Requires `confirmToken` from second nurse (`double_checked_by`).
    * Controlled drug: Requires `confirmToken` from witness nurse (`witnessed_by`); atomically inserts entry in `controlled_drug_register`.
    * Records `given_at`, `given_by`, `dose_given`, `route`, `site`, `batch_no`.
  * Not Given / Hold / Refuse (`POST /api/v1/hospital/nurse/administrations/:id/not-given`, `/hold`): Mandatory reason; dispatches `DOSE_NOT_GIVEN` alert to doctor.
  * PRN & STAT doses (`POST /api/v1/hospital/nurse/encounters/:id/prn`, `/stat`): Reason required; checks max daily limit; records subsequent effect (`/prn-effect`).
  * Change acknowledgement (`POST /api/v1/hospital/nurse/administrations/:id/acknowledge-change`).
  * Dose Correction (`POST /api/v1/hospital/nurse/administrations/:id/correct`): Strike-through with reason.
  * Infusion events (`POST /api/v1/hospital/nurse/encounters/:id/infusions/:orderId/event`): start, rate_change, bag_change, stop.
  * Blood Transfusion (`POST /api/v1/hospital/nurse/encounters/:id/transfusions`, `PATCH /transfusions/:id`): Blood order verification, unit number, 2-nurse check, pre/15-min/post vitals, reaction watch.
  * Verbal Orders (`POST /api/v1/hospital/nurse/encounters/:id/verbal-orders`): Creates medication order with `is_verbal = true`, `read_back = true`, enters co-sign queue with deadline.
* **Gaps to Address:** Build new table `medication_administrations`, schedule generation service, double-check verification engine, and transfusion tracking.

### 3.7 Module 7: Intake / Output & Infusions
* **Current State:** Basic intake/output numbers can be stored as raw observations, but there is no structured sub-typing, cumulative shift/24h balancing, or low urine output alerts.
* **Nurse Requirements:**
  * Post I/O (`POST /api/v1/hospital/nurse/encounters/:id/io`):
    * Intake: oral, iv, feed, blood (ml, time).
    * Output: urine, drain, vomit, stool, ng, other (ml, time, color/characteristics).
  * Balance Query (`GET /api/v1/hospital/nurse/encounters/:id/io-balance?period=shift|24h`): Running cumulative balances, totals, net fluid balance.
  * Oliguria / Anuria warning: Alert doctor if urine output < 0.5 ml/kg/h.
* **Gaps to Address:** Extend `observations` with `sub_type` and build I/O aggregation service.

### 3.8 Module 8: Assessments & Care Plans
* **Current State:** `clinical_notes` stores general notes, but lacks specialized nursing assessment note types and care plan evaluation lifecycles.
* **Nurse Requirements:**
  * Post Assessment (`POST /api/v1/hospital/nurse/encounters/:id/assessments`):
    * Admission Nursing Assessment (Allergies confirmed, own medicines list, mobility, skin, pain, belongings, fall risk score, Braden pressure sore score, nutrition, isolation needs).
    * Periodic assessments (Pain, fall risk, Braden, GCS).
  * Care Plan (`POST /api/v1/hospital/nurse/encounters/:id/care-plan`): Problems, goals, nursing interventions with scheduled frequencies. Interventions automatically generate scheduled `tasks`.
  * Evaluate Care Plan (`POST /api/v1/hospital/nurse/care-plans/:noteId/evaluate`).
  * General Nursing Notes (`POST /api/v1/hospital/nurse/encounters/:id/nursing-notes`).
* **Gaps to Address:** Expand `clinical_notes.note_type` CHECK constraint; implement care plan to task generation.

### 3.9 Module 9: Tasks & Orders
* **Current State:** `tasks` table is currently used only for housekeeping and maintenance (`source_type = 'location'`), missing patient linkage, clinical task types, carry-over counters, and nursing delegation.
* **Nurse Requirements:**
  * Expand `tasks` table: Add `patient_id`, `encounter_id`, `service_order_id`, `care_plan_note_id`, `not_done_reason`, `carried_over_count`, `delegated_from`.
  * Task List (`GET /api/v1/hospital/nurse/tasks?scope=mine|ward&status=`): Categorized into monitoring, dressing, catheter care, sugar check, positioning, etc.
  * Task Execution:
    * Done (`POST /api/v1/hospital/nurse/tasks/:id/done`): Timestamp, user, notes.
    * Not Done (`POST /api/v1/hospital/nurse/tasks/:id/not-done`): Mandatory reason; increments `carried_over_count` and reassigns to next shift.
    * Delegate (`POST /api/v1/hospital/nurse/tasks/:id/delegate`): Reassign to another nurse on the ward.
    * Escalate (`POST /api/v1/hospital/nurse/tasks/:id/escalate`).
  * Bedside Sample Collection:
    * List pending collections (`GET /api/v1/hospital/nurse/sample-collections?ward=`).
    * Collect sample (`POST /api/v1/hospital/nurse/sample-collections/:orderId/collect`): Identity confirmed, specimen barcode attached, timestamp recorded.
    * Send to lab (`POST /api/v1/hospital/nurse/sample-collections/:orderId/sent`).
* **Gaps to Address:** Alter `tasks` schema, create task occurrence generation from `service_orders` (`order_type = 'nursing_task'`) and care plans, and build sample collection workflow.

### 3.10 Module 10: Lines, Drains & Wounds
* **Current State:** No dedicated table or tracking for invasive lines, surgical drains, or wound progression.
* **Nurse Requirements:**
  * Create table `patient_devices` (lines, drains, tubes, wounds, pressure sores).
  * Register device (`POST /api/v1/hospital/nurse/encounters/:id/devices`): Type, anatomical site, size, insertion date/time, inserted by, review due date, details.
  * Shift check (`POST /api/v1/hospital/nurse/devices/:id/check`): Site condition, patency, drain output volume, dressing status.
  * Device removal (`POST /api/v1/hospital/nurse/devices/:id/remove`): Removed at, by, reason.
  * Photo attachment (`POST /api/v1/hospital/nurse/devices/:id/photo`): Secure upload to S3/uploads for wound healing audit.
  * Due alerts: Review/change due date tracking and alerts.
* **Gaps to Address:** Implement `patient_devices` table and management service.

### 3.11 Module 11: Indents & Returns
* **Current State:** `stock_documents` exists for store inventory, but lacks nurse requisition workflows, medication-order linking, return-to-store credit links, and ward consumable billing.
* **Nurse Requirements:**
  * Pharmacy Indent (`POST /api/v1/hospital/nurse/indents`): Creates `stock_documents` (`doc_type = 'requisition'`, `from_location_id` = ward store, `to_location_id` = pharmacy store, `priority` = 'routine'|'urgent'|'stat', line items linked to `medication_order_id` and `encounter_id`).
  * Indent list & receive (`GET /api/v1/hospital/nurse/indents`, `POST /indents/:id/receive`): Nurse acknowledges received items.
  * Patient Returns (`POST /api/v1/hospital/nurse/returns`): Unused patient medicines returned (`doc_type = 'return_to_store'`) for pharmacy credit against charges.
  * Consumable Usage (`POST /api/v1/hospital/nurse/consumables/use`): Deducts from ward stock (`stock_movements`) and automatically posts billable charge (`charges` with `source_type = 'consumable'`).
  * Controlled Drug Register: Balance management per shift in `controlled_drug_register` (`opening_balance`, `received`, `given`, `wasted`, `returned`, `closing_balance`, `checked_by` 2 nurses, `discrepancy`).
* **Gaps to Address:** Build `controlled_drug_register` table and integrate ward indents, returns, and consumable charges.

### 3.12 Module 12: Alerts & Escalations
* **Current State:** Doctor portal has `alerts` table and basic escalation checks.
* **Nurse Requirements:**
  * Nurse Alerts Queue (`GET /api/v1/hospital/nurse/alerts?status=`): Abnormal vitals, overdue doses, critical lab results, pending handovers, overdue tasks, lines due for change.
  * Acknowledge Alert (`POST /api/v1/hospital/nurse/alerts/:id/acknowledge`).
  * Escalate to Doctor (`POST /api/v1/hospital/nurse/encounters/:id/escalate`): SBAR structured message, urgency level, dispatches alert to duty doctor and primary consultant with response timer.
  * Code Blue / Rapid Response (`POST /api/v1/hospital/nurse/encounters/:id/code-blue`): High-priority broadcast alerting resuscitation team, duty doctor, and MOD.
* **Gaps to Address:** Implement nurse escalation routes, SBAR messaging payload, and code blue broadcast.

### 3.13 Module 13: Handover
* **Current State:** Doctor shift handovers exist in `handovers` table.
* **Nurse Requirements:**
  * Shift-end Pre-fill (`GET /api/v1/hospital/nurse/handovers/draft?shift=`): Automated SBAR compilation for all assigned patients (Situation, Background, Assessment, Recommendation, pending tasks, doses due, results pending, family concerns).
  * Submit Handover (`POST /api/v1/hospital/nurse/handovers`): Stores `handovers` with `scope = 'nurse_shift'` or `'break_cover'`.
  * Incoming Handovers (`GET /api/v1/hospital/nurse/handovers/pending`).
  * Acknowledge Handover (`POST /api/v1/hospital/nurse/handovers/:id/acknowledge`): Incoming nurse acknowledges per-patient or batch. If not acknowledged within window -> alert charge nurse -> MOD.
  * Shift Close Gate (`POST /api/v1/hospital/nurse/shift/close`): Outgoing nurse cannot close shift if there are unacknowledged critical alerts unless overridden by charge nurse with reason.
  * Break Cover Handover (`POST /api/v1/hospital/nurse/assignments/break-cover`).
* **Gaps to Address:** Extend `handovers.scope` CHECK to include `'break_cover'`. Build SBAR compiler and shift-close validation gate.

### 3.14 Module 14: Pre-op & OT
* **Current State:** `surgeries` table tracks surgical procedures, team, and readiness JSON, but lacks endpoints for ward pre-op verification, intra-op WHO surgical safety checklist, count verification, and recovery scores.
* **Nurse Requirements:**
  * Ward Pre-op Checklist (`POST /api/v1/hospital/nurse/surgeries/:id/preop-checklist`): Identity, consents signed, site marked, NPO duration, pre-op meds, dentures/jewellery removed, blood arranged -> updates `surgeries.readiness.checklist_done = true`.
  * Today's OT Schedule (`GET /api/v1/hospital/nurse/ot/today?room=`).
  * WHO Safety Checklist (`POST /api/v1/hospital/nurse/surgeries/:id/ot/sign-in`, `/time-out`, `/sign-out`): Sign-in (before anaesthesia), Time-out (before incision), Sign-out (before leaving room).
  * Surgical Counts (`POST /api/v1/hospital/nurse/surgeries/:id/ot/counts`): Swabs, needles, instruments counted before and after. **Mismatch strictly blocks sign-out and triggers surgeon alert.**
  * OT Consumables & Implants (`POST /surgeries/:id/ot/consumables`, `/implants`): Logs implants (serial/lot) and charges consumables.
  * Surgical Actual Times (`POST /surgeries/:id/ot/times`): In-room, anaesthesia start, incision, closure, out-of-room.
  * Recovery Room Monitoring (`POST /surgeries/:id/recovery`, `/recovery/handover`): Vitals every 15 mins, Aldrete recovery score, handover back to ward/ICU.
* **Gaps to Address:** Build OT safety checklist, count mismatch validation, and recovery score monitoring services.

### 3.15 Module 15: ICU / NICU
* **Current State:** Doctor ICU note exists, but no hourly flow sheet or specialized NICU charting exists.
* **Nurse Requirements:**
  * ICU Chart (`GET/POST /api/v1/hospital/nurse/icu/chart/:encounterId`): Hourly vitals, mechanical ventilation parameters (`vent_mode`, `fio2`, `peep`, `vent_rate`, `tidal_volume`), sedation scores (RASS), GCS, continuous infusions with titration rates, hourly I/O, invasive line monitoring, turning/positioning schedule.
  * NICU Chart (`GET/POST /api/v1/hospital/nurse/nicu/chart/:encounterId`): Daily weight, incubator temperature, heart rate, SpO2, feeds (formula, EBM, volume, route, tolerance), phototherapy tracking, weight-based dose checks, parent visits. Link baby encounter to mother.
* **Gaps to Address:** Hourly ICU/NICU matrix aggregation and flow sheet controllers.

### 3.16 Module 16: Emergency & Triage
* **Current State:** Reception registers emergency encounters, doctor treats, but triage scoring and emergency bedside flow sheets are missing.
* **Nurse Requirements:**
  * Emergency Board (`GET /api/v1/hospital/nurse/emergency/board`): Live waiting board color-coded by triage acuity and wait time.
  * Triage Assessment (`POST /api/v1/hospital/nurse/emergency/:encounterId/triage`): Triage colour category (Red, Orange, Yellow, Green), initial vitals, chief complaint, MLC flag (alerts MOD), pregnancy status.
  * Emergency Bedside Care: STAT medication execution with exact second-level timestamps, 15-minute vitals for red triage patients, procedures assisted.
  * Belongings Register (`POST /api/v1/hospital/nurse/emergency/:encounterId/belongings`): Inventory of valuables kept or handed to attendant.
* **Gaps to Address:** Implement emergency triage endpoints and board serialization.

### 3.17 Module 17: OPD Vitals Station
* **Current State:** Reception books OPD tokens; doctor calls tokens. No designated nursing station exists to record pre-consultation vitals.
* **Nurse Requirements:**
  * Department Queue (`GET /api/v1/hospital/nurse/opd-vitals/queue?department=`): List of arrived patients waiting for vitals.
  * Record Vitals & Ready (`POST /api/v1/hospital/nurse/opd-vitals/:encounterId`): Record vitals set, automatically calculate BMI, set `vitals_done = true`, and move patient token to doctor's ready queue.
* **Gaps to Address:** Build OPD vitals queue and execution endpoints.

### 3.18 Module 18: Labour Room
* **Current State:** No obstetrical labour progress tracking or delivery recording exists.
* **Nurse Requirements:**
  * Partograph Charting (`POST/GET /api/v1/hospital/nurse/encounters/:id/partograph`): Every 30 mins: uterine contractions (frequency, duration), fetal heart rate (FHR), maternal vitals, cervical dilation (cm), liquor status, oxytocin/fluids given. Alerts on abnormal FHR (< 110 or > 160) or delayed progress.
  * Delivery Nursing Record (`POST /api/v1/hospital/nurse/encounters/:id/delivery-nursing`): Delivery time, mode, newborn sex, birth weight, 1-min & 5-min Apgar scores, cord clamping, third stage management.
  * Newborn Registration Bridge (`POST /api/v1/hospital/nurse/encounters/:id/newborn`): Invokes core reception registration to create newborn patient/encounter linked to mother.
* **Gaps to Address:** Implement partograph charting and delivery nursing controllers.

### 3.19 Module 19: Dialysis / Day-Care
* **Current State:** Reception books day-care encounters; doctor writes notes; no nursing dialysis run sheet exists.
* **Nurse Requirements:**
  * Day-Care Sessions List (`GET /api/v1/hospital/nurse/daycare/sessions?date=`).
  * Dialysis Run Sheet (`POST /api/v1/hospital/nurse/daycare/:encounterId/session`): Pre-dialysis weight and BP, vascular access check, machine ID, dialyzer type, heparin dose, ultrafiltration target, intra-dialytic vitals (every 30 mins), fluid removed, post-dialysis weight, same-day discharge clearance.
* **Gaps to Address:** Build dialysis session monitoring endpoints.

### 3.20 Module 20: Discharge & Death
* **Current State:** Doctor advises discharge in encounter; doctor creates death certificate / MCCD. Reception releases bed.
* **Nurse Requirements:**
  * Discharge Education (`POST /api/v1/hospital/nurse/encounters/:id/discharge-education`): Checklist covering medications, wound care, diet, follow-up date, warning signs.
  * Nursing Ready Gate (`POST /api/v1/hospital/nurse/encounters/:id/nursing-ready`):
    * Verifies discharge education note signed.
    * Verifies all lines/cannulas/catheters removed or documented.
    * Verifies unused medications returned to pharmacy via indent.
    * Sets `encounters.discharge.tracker.nursing_ready = { done_at, by }`.
  * Death Workflow:
    * Doctor enters death transaction -> automatically cancels future scheduled doses.
    * Last Offices Note (`POST /api/v1/hospital/nurse/encounters/:id/last-offices`): Body preparation, line removal (per policy), packing.
    * Belongings Handover (`POST /api/v1/hospital/nurse/encounters/:id/belongings`).
    * Body Handover (`POST /api/v1/hospital/nurse/encounters/:id/body-handover`): Handover to mortuary or family with witness names, relationship, ID proof, signatures.
  * Printable Handover & Belongings forms (`GET /encounters/:id/prints/:template`).
* **Gaps to Address:** Build discharge checklist verification, `nursing_ready` tracker step, and death care endpoints.

### 3.21 Module 21: Incidents
* **Current State:** No clinical incident reporting system exists.
* **Nurse Requirements:**
  * Create table `incidents` (shared with MOD and quality review).
  * Report Incident (`POST /api/v1/hospital/nurse/incidents`): Type (`fall`, `medication_error`, `wrong_patient`, `needle_stick`, `pressure_sore`, `transfusion_reaction`, `equipment_failure`, `violence`, `complaint`, `other`), patient, location, harm level (`none`, `minor`, `moderate`, `severe`, `death`), description, immediate action taken, persons informed.
  * My Incidents (`GET /api/v1/hospital/nurse/incidents?mine=true`, `GET /incidents/:id`).
  * Review Incident (`PATCH /api/v1/hospital/nurse/incidents/:id/review`): For nursing superintendent, MOD, and hospital admin quality committee.
* **Gaps to Address:** Build `incidents` table, schema, and workflow.

### 3.22 Module 22: Bed Assignment & Staffing
* **Current State:** `duty_roster` assigns staff to hospital wards and shifts. There is no shift bed allocation engine to assign individual beds to bedside nurses.
* **Nurse Requirements:**
  * Create table `nurse_assignments` (ward, shift, nurse, bed IDs, valid from/to, assignment type: primary, break cover, reassignment).
  * View Staffing & Ratio (`GET /api/v1/hospital/nurse/staffing?ward=&date=`): Compares nurse-to-patient ratio against ward standards.
  * Create / Update Assignments (`POST /api/v1/hospital/nurse/assignments`, `PATCH /assignments/:id`, `POST /assignments/:id/end`).
  * Break Cover (`POST /api/v1/hospital/nurse/assignments/break-cover`): Temporary delegation of bed coverage during meal/tea breaks.
  * Mark Absent & Reassign (`POST /api/v1/hospital/nurse/staffing/absent`): Flags roster gap alert to HR and MOD.
* **Gaps to Address:** Implement `nurse_assignments` table, ratio validation, and shift assignment management.

### 3.23 Module 23: Reports
* **Current State:** Hospital admin has census and billing reports. Doctor has target reports.
* **Nurse Requirements:**
  * Report endpoint (`GET /api/v1/hospital/nurse/reports/:report?ward=&from=&to=&format=`):
    * `census`: Ward bed occupancy and admissions/transfers.
    * `dose-timeliness`: Doses given on time, late, missed (with breakdown of reasons).
    * `vitals-compliance`: Compliance against scheduled vitals orders.
    * `escalations`: Early warning escalations and doctor response times.
    * `handover-rate`: Handover submission and acknowledgement compliance.
    * `tasks`: Nursing tasks completed vs carried over.
    * `falls`: Inpatient fall incident registry.
    * `pressure-sores`: Hospital-acquired pressure sore incidence and stages.
    * `incidents`: Summary of clinical incidents by category and harm level.
    * `devices-due`: Lines, catheters, and drains overdue for replacement.
    * `io`: Shift and 24h intake/output balances.
    * `icu`: ICU/NICU ventilator days, line days, and acuity stats.
    * `indents`: Ward pharmacy indents and pending delivery turnaround.
    * `controlled-drugs`: Ward narcotic registers, closing balances, and discrepancy logs.
* **Gaps to Address:** Build report aggregation queries with JSON/CSV/PDF export.

### 3.24 Top Bar & Shared Clinical Actions
* **Current State:** Top bar notification and search endpoints exist for admin/doctor.
* **Nurse Requirements:**
  * Second-Person Confirmation Token (`POST /api/v1/hospital/nurse/auth/confirm`): Authenticates second nurse via password/PIN; returns a single-use token valid for 2 minutes for high-alert double-checks or controlled drug witnessing. Must enforce `second_user_id <> current_user_id`.
  * Downtime Operations:
    * Printable Ward List (`GET /api/v1/hospital/nurse/downtime/ward-list?ward=`).
    * Printable 24h MAR Sheet (`GET /api/v1/hospital/nurse/downtime/mar?ward=`).
    * Back-entry Batch (`POST /api/v1/hospital/nurse/downtime/back-entry`): Marks entries with `downtime_entry = true`.

---

## 4. Database Gap Analysis

### 4.1 Changes to Existing Tables (PART T3.1)

1. **`observations`**:
   * Add column `sub_type varchar(30)` (intake: oral/iv/feed/blood; output: urine/drain/vomit/stool/ng/other).
   * Add column `note varchar(200)`.
   * Add column `downtime_entry boolean NOT NULL DEFAULT false`.
   * Ensure `obs_type` varchar length is sufficient for longer types (e.g. `dialysis_fluid_removed` is 22 chars; adjust to `varchar(30)`).

2. **`clinical_notes`**:
   * Expand `note_type` column length and CHECK constraint to include:
     `'nursing_note'`, `'nursing_admission_assessment'`, `'risk_assessment'`, `'care_plan'`, `'care_plan_evaluation'`, `'preop_checklist'`, `'ot_safety_checklist'`, `'ot_counts'`, `'recovery_record'`, `'transfusion_record'`, `'transfer_handover'`, `'discharge_education'`, `'last_offices'`, `'body_handover'`, `'belongings'`, `'partograph_summary'`, `'delivery_nursing'`, `'dialysis_session'`, `'triage'`.
   * Add column `downtime_entry boolean NOT NULL DEFAULT false`.

3. **`tasks`**:
   * Expand `task_type` CHECK to include `'nursing'`, `'sample_collection'`.
   * Add columns:
     * `patient_id uuid REFERENCES patients(id)`
     * `encounter_id uuid REFERENCES encounters(id)`
     * `service_order_id uuid REFERENCES service_orders(id)`
     * `care_plan_note_id uuid REFERENCES clinical_notes(id)`
     * `not_done_reason text`
     * `carried_over_count int NOT NULL DEFAULT 0`
     * `delegated_from uuid REFERENCES users(id)`
   * Add index on `(hospital_id, encounter_id, status, due_at)`.

4. **`handovers`**:
   * Expand `scope` CHECK to include `'break_cover'`.
   * Document JSON content structure for per-patient SBAR, pending tasks, doses due, and acknowledgement flags.

5. **`service_orders`**:
   * Document JSON `details` structure for sample collection (`specimen_barcode`, `collected_at`, `collected_by`, `sent_to_lab_at`, `collection_assigned_to`).

6. **`surgeries`**:
   * Leverage `readiness.checklist_done`, actual times, and implants JSON attributes.

7. **`encounters`**:
   * Support `discharge.tracker` step `'nursing_ready'` (`{ done_at, by }`).

8. **`stock_documents`**:
   * Support ward pharmacy indents with `doc_type = 'requisition'`, priority in totals, and line references to `medication_order_id` and `encounter_id`.
   * Support returns with `doc_type = 'return_to_store'`.

9. **`charges`**:
   * Ensure consumable charges use `source_type = 'consumable'` and `source_id = stock movement ID`.

### 4.2 Exactly 5 New Tables (PART T3.2)

1. **`medication_administrations`**: Every dose (scheduled, PRN, STAT, infusion events, blood transfusions).
2. **`nurse_assignments`**: Shift-level bed allocation to bedside nurses.
3. **`patient_devices`**: Register of invasive lines, catheters, surgical drains, and wounds.
4. **`incidents`**: Clinical incident reporting, harm classification, and governance review.
5. **`controlled_drug_register`**: Ward-level shift narcotic balance, administration log, and discrepancy tracking.

---

## 5. Security, Tenancy & Access Control (PART T2)

### 5.1 Middleware Sequence
All nurse endpoints execute the following mandatory pipeline:
```
authenticate -> tenantContext -> requirePasswordChanged -> requireHospitalActive (clinical exception) -> hospitalAuthorize(moduleKey, action) -> branchScope -> nurseAccess -> validate -> controller
```

### 5.2 `nurseAccess(encounterId)` Rules
Full clinical access is granted if ANY of the following 5 criteria is met:
1. Active `nurse_assignments` row currently assigns the patient's bed to the user (primary, break cover, or reassignment).
2. User is `charge_nurse` or `nursing_superintendent` on duty (`duty_roster`) for the ward (superintendent: all wards).
3. Area roles:
   * OT / recovery nurse for a surgery in progress for the patient.
   * Emergency / triage nurse on duty in emergency for an emergency encounter.
   * OPD vitals nurse for today's OPD visit in her assigned department.
   * Dialysis nurse for today's session.
4. Receiving nurse for a pending transfer into her ward.
5. Active break-glass grant (`access_grants`) with reason.

Otherwise, only ward-board summary access is allowed. Restricted patients (`VIP`, `MLC`, `restricted`) always require an explicit reason (audited).

### 5.3 Statutory Credential Verification
Every clinical charting write operation verifies that `users.profile.clinical.registration_no` exists and `registration_expiry > now()`. Returns HTTP 403 `CREDENTIAL_INVALID` if missing or expired.

### 5.4 Second-Person Confirmation Tokens
High-alert medications and controlled drug witnessing require confirmation by a second nurse:
* Endpoint `POST /api/v1/hospital/nurse/auth/confirm` verifies second user's credentials.
* Issues an HMAC/JWT confirmation token valid for **2 minutes**, single-use.
* Enforces `secondUserId !== currentUserId`.

### 5.5 Identity Confirmation (Barcode / Wristband)
Administration, bedside sample collection, and blood transfusions require:
```json
{
  "identityMethod": "scan" | "manual",
  "scannedValue": "string"
}
```
If `scannedValue` does not match the patient's wristband identifier (`patients.patient_no`), the transaction is blocked with HTTP 409 `PATIENT_MISMATCH` and audited.

---

## 6. Scheduled Jobs & Automation (PART T6)

| Frequency / Schedule | Job Name | Responsibility |
|---|---|---|
| **Every 5 minutes** | `nurse-overdue-doses` | Marks doses overdue (past admin window, default 30m); alerts assigned nurse, then charge nurse. |
| **Every 5 minutes** | `nurse-overdue-vitals` | Flags overdue vitals monitoring orders; alerts nurse. |
| **Every 5 minutes** | `nurse-alert-escalation` | Evaluates escalation timers; advances unacknowledged alerts to next level. |
| **Every 5 minutes** | `nurse-handover-timeout` | Checks pending handovers; alerts charge nurse -> MOD if unacknowledged. |
| **Every 15 minutes** | `nurse-unreceived-beds` | Checks reserved beds not received within set time; alerts charge nurse. |
| **Every 15 minutes** | `nurse-tasks-overdue` | Alerts nurse of overdue clinical/care-plan tasks. |
| **Every 15 minutes** | `nurse-devices-review-due` | Alerts nurse of lines, drains, and catheters due for change/review. |
| **Shift Start** | `nurse-unassigned-beds` | Detects occupied beds without an active nurse assignment; alerts charge nurse, then MOD. |
| **30m before Shift End** | `nurse-prefill-handover` | Auto-compiles SBAR draft for each nurse's assigned patients. |
| **Hourly** | `nurse-downtime-snapshots` | Generates printable ward list and 24h MAR PDF snapshots for offline continuity. |
| **Daily 00:30** | `nurse-extend-dose-schedules` | Generates next 48h scheduled dose rows for active orders; opens controlled-drug register rows for upcoming shifts. |
| **Daily 06:00** | `nurse-statutory-expiries` | Checks nurse council registration expiries (suspends charting, alerts nurse, superintendent, HR); flags fall & pressure sore reassessments due. |

---

## 7. Implementation Roadmap (Phases 0 to 10)

* **Phase 0:** Read codebase and schema; write `docs/GAP_ANALYSIS_NURSE.md`, `docs/DATA_MODEL_NURSE.md`, and `docs/ASSUMPTIONS_NURSE.md`. Wait for approval.
* **Phase 1:** Migrations (schema changes + 5 tables + RLS + correction triggers), `nurseAccess`, credential check, identity confirmation, second-person confirmation tokens, break-glass.
* **Phase 2:** Bed assignment & staffing, My Patients / workspace, Ward Board, receive in bed, transfer handover / accept.
* **Phase 3:** Vitals & EWS with alerts, OPD vitals station, intake / output, infusions.
* **Phase 4:** Medication chart: schedule generation, give / not given / hold / PRN / STAT, high-alert double check, controlled-drug witness and register, transfusions, verbal orders, change flags, corrections.
* **Phase 5:** Assessments & care plans, nursing notes, tasks (orders, care plan, carry-over), sample collection, devices, indents, returns, consumables.
* **Phase 6:** Alerts & escalation, code blue, handover (draft, SBAR, acknowledgement, break cover, shift close rules).
* **Phase 7:** Pre-op & OT (checklist, sign-in / time-out / sign-out, counts, consumables, implants, times, recovery), ICU / NICU charts, Emergency & triage.
* **Phase 8:** Labour room, dialysis / day-care, discharge (education, nursing ready), death (last offices, body handover, belongings), incidents.
* **Phase 9:** Dashboard, reports, downtime prints and back-entry, scheduled jobs.
* **Phase 10:** Full test suite, docs (`docs/NURSE_FLOW.md`), final checklist mapping.
