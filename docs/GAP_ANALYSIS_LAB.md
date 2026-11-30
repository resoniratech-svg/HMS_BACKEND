# Gap Analysis: Laboratory (Lab Technician) Portal Backend

## 1. Executive Summary

This document establishes the comprehensive Gap Analysis for building the **Laboratory (Lab Technician) Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The existing backend platform currently provides:
1. **Super Admin Platform (11 tables):** System governance, tenant hospitals, subscription plans, invoices, master items, global templates, support tickets, data imports, platform settings, password requests, and audit logs.
2. **Hospital Admin Portal (16 tables):** Tenant locations (branches, wards, rooms, beds, counters, OT rooms, stores), clinical and administrative departments, hospital settings (counters, escalation matrices, clinical rules, lab rules), roles, parties (insurers, TPAs, suppliers, referral partners), price items (tariffs, packages), rules, approvals, coupons, compliance records, tasks (housekeeping, maintenance), MRD entries, pharmacy/store inventory items, stock documents, stock movements, and notifications.
3. **Receptionist / Shared Core Data Layer (9 tables):** Patients (EMPI, demographics, payer profiles), encounters (OPD visits, IPD admissions, Emergency triage, Day-Care sessions, Tele-consultations, Diagnostic walk-ins), encounter locations (bed occupancy, transfer tracking), service orders (diagnostic and procedure orders), charges (unified billing line items), bills (invoices), payments (receipts, deposits, refunds), cash ledgers, and cash ledger entries.
4. **Doctor / Shared Clinical Layer (12 tables):** Clinical notes (progress notes, discharge summaries), diagnoses, allergies, medication orders (inpatient & outpatient), observations (vital signs & scores), surgeries (pre-op, intra-op, post-op), handovers (doctor shift and cross-cover), alerts (clinical deterioration escalations), favourites, last viewed, access grants (break-glass, delegations), duty roster (shift assignments), and results-gating services.
5. **Nurse Portal Layer (5 tables):** Medication administrations, nurse assignments, patient devices, incidents, and controlled drug register. Sample collection tasks and transfusion recording are wired with nursing workflows.

The **Laboratory Portal** introduces the diagnostic execution, specimen management, analytical result entry, multi-level verification and approval, critical value escalation, microbiology, histopathology/cytology, outsourced lab routing, internal and external quality control, reagent management, hospital lab test master governance, blood bank operations, home phlebotomy, and shift handover layer.

To prevent architectural bloat and strictly adhere to the **7-Table Rule (PART T3.2)**, exactly 7 new tables are created:
1. `specimens` (sample containers and accession lifecycle)
2. `lab_results` (individual parameter measurements, reference flags, and rerun audit)
3. `lab_reports` (per-order panel report headers, versions, signatures, interpretations, attachments)
4. `qc_runs` (internal quality control, Levey-Jennings tracking, EQAS, equipment calibration/maintenance)
5. `blood_donors` (donor registry, screening, and whole blood donations)
6. `blood_units` (component inventory, infection screening, quarantine, crossmatching, issue, and returns)
7. `crossmatches` (transfusion requests, grouping, crossmatch testing, reservation, and emergency issue)

Targeted non-breaking enhancements will be applied to existing tables (`service_orders`, `master_items`, `parties`, `tasks`, `hospital_settings`, and `charges`).

---

## 2. Existing Infrastructure & Reusable Platform Assets

| Infrastructure Area | Existing Asset / Path | Reusable Capability for Lab Portal |
|---|---|---|
| **Runtime & Language** | Node.js 20 LTS, Express 4, TypeScript Strict | Consistent runtime environment, strict typing, async/await error propagation. |
| **Database & ORM** | PostgreSQL 16, Prisma ORM 5.22 | Schema migrations, Prisma models, type-safe query client, transactions, and raw SQL triggers. |
| **Multi-Tenant Context** | `src/modules/hospital/common/tenantContext.ts` | Injects `req.hospitalId`, runs `withTenantSession()` injecting `app.hospital_id` and `app.user_id` into PostgreSQL session for RLS. |
| **Active Hospital Guard** | `src/modules/hospital/common/requireHospitalActive.ts` | Suspended tenant handling: ensures diagnostic processing for admitted/emergency patients continues without interruption. |
| **Role Authorization** | `src/modules/hospital/common/hospitalAuthorize.ts` | Evaluates `roles.permissions + users.extra_access ∩ package modules`. |
| **Statutory Clinical Credential** | `src/modules/hospital/doctor/common/requireClinicalCredential.ts` & `src/utils/clinicalWriting.ts` | Validates council registration (`users.profile.clinical.registration_no` with future `registration_expiry`); enforces HTTP 403 `CREDENTIAL_INVALID` for pathologist signing. |
| **Branch Scoping** | `src/modules/hospital/common/branchScope.ts` | Scopes order and specimen processing to technician's assigned branch. |
| **Audit Logging** | `src/utils/audit.ts` (`audit_logs` table) | Mandated for every specimen receipt/rejection, result entry/verification, approval, critical call, blood issue, and handover. |
| **Atomic Numbering** | `src/modules/hospital/common/numbering.ts` | Concurrency-safe sequence generation with row-level locks on `hospital_settings.counters` (`barcode`, `report_no`, `donor_no`, `unit_no`, `crossmatch_no`). |
| **Charges Core Service** | `src/modules/hospital/core/charges.core.ts` | Reused for posting add-on test charges and blood bank charges (`source_type = 'blood_bank'`). |
| **Order Flow Core Service** | `src/modules/hospital/core/orders.core.ts` | Release hooks on OPD payment (`releaseOrdersOnPaymentCore`) and auto-release for IPD/Emergency (`createServiceOrderCore`). |
| **Shared Escalation & Alerts** | `src/modules/hospital/clinical/escalation/escalation.service.ts` | Reused for `CRITICAL_LAB_VALUE` escalation (ordering doctor -> duty doctor -> primary consultant -> MOD). |
| **Shared Results Gating** | `src/modules/hospital/clinical/results-gating/resultsGating.service.ts` | Reused for results ready notifications (`notifyResultToNurse`), critical notifications, and discharge gating checks. |
| **Shared Handovers** | `src/modules/hospital/clinical/handovers/` | Shift handover creation, acknowledgement, and escalation tracking with scope `'lab_shift'`. |
| **Store & Stock Movements** | `src/modules/hospital/store/` | Live stock tracking, indents (`requisition`), receipt (`grn`), and consumption (`issue`/movement) for lab store reagents. |
| **Notifications Service** | `src/modules/hospital/notifications/` | Real-time push, in-app notifications, SMS, and WhatsApp alerts for report readiness and critical alerts. |
| **Templating & PDF** | `src/utils/pdf.ts`, `templateRenderer.ts` | Generating printable lab reports, barcode container labels, registers, and Levey-Jennings summaries. |
| **Job Scheduling** | `src/jobs/index.ts` & `src/jobs/hospital/index.ts` | Background cron scheduler (Asia/Kolkata) for STAT tracking, TAT breaches, QC alerts, blood expiry, and registration checks. |

---

## 3. Module-by-Module Gap Analysis (18 Modules + Interface)

### 3.1 Module 1: Dashboard & Updates
* **Current State:** Doctor dashboard computes OPD queues, admitted patients, and unreviewed results. Nurse dashboard aggregates assigned beds, due doses, and vitals.
* **Lab Requirements:**
  * Live operational metrics:
    * Orders awaiting collection (counter, bedside, home).
    * Samples in transit from wards/OT.
    * Samples received today and pending processing grouped by section.
    * Results entered awaiting technician verification.
    * Verified results awaiting pathologist approval.
    * Open/unacknowledged critical values and emergency escalations.
    * Re-collections pending.
    * Active STAT orders with elapsed age and target breach countdown.
    * TAT breaches today across sections.
    * Outsourced samples awaiting partner results.
    * Daily QC status per analyser (passed, warning, rejected, not run).
    * Blood bank metrics: open crossmatch requests, blood units expiring within 3 days.
    * Pending shift handovers requiring acknowledgement.
  * Quick actions: Barcode scan lookup, Start STAT test, Batch approve reports, Call critical value.
  * Real-time polling endpoint: `GET /updates?since=`.
* **Gaps to Address:** Build `GET /api/v1/hospital/lab/dashboard` aggregating live cross-table metrics and `GET /api/v1/hospital/lab/updates?since=`.

---

### 3.2 Module 2: Worklist & Order Management
* **Current State:** `service_orders` holds diagnostic orders with `order_type = 'lab'`. Orders are filtered by encounter or doctor. No lab bench or section view exists.
* **Lab Requirements:**
  * Universal lab worklist (`GET /worklist`) supporting filtering by `section`, `status` (`lab_status`), `priority` (`routine`, `urgent`, `stat`), `date`, `ward`, and `ordering_doctor`.
  * Dedicated STAT Board (`GET /stat-board`): Emergency orders sorted strictly by TAT urgency and elapsed time.
  * Detailed single order view (`GET /orders/:id`) returning clinical question, shared diagnosis, patient age/gender/pregnancy, specimen linkage, and historical results.
  * Order cancellation (`POST /orders/:id/cancel`): Enforces doctor cancellation approval or lab rejection reason; blocks cancellation if sample is already in-process or approved.
* **Gaps to Address:** Add `lab_status`, `tat_due_at`, `restricted`, `addon_of_order_id`, and `addon_status` to `service_orders`. Implement `lab.worklist.controller.ts` and `lab.worklist.service.ts`.

---

### 3.3 Module 3: Sample Collection (Counter, Bedside & Home)
* **Current State:** Phlebotomy collection is currently represented only as generic nursing tasks (`tasks` table) without tube grouping, barcode allocation, or identity confirmation.
* **Lab Requirements:**
  * Queue management (`GET /collection/queue?point=counter|bedside|home`).
  * Intelligent Container Grouping (`POST /collection/plan`): Combines multiple lab orders into minimal required containers based on test master rules (`sample_type`, `container`, `section`).
  * Barcode Label Generation (`POST /collection/labels`):
    * Verifies patient identity (`scan` of wristband or `manual` 2-identifier confirmation); blocks with HTTP 409 `PATIENT_MISMATCH` on error.
    * Generates unique container accession barcodes (e.g. `LAB-YYMM-XXXXX`).
    * Produces printable barcode label PDF with patient UHID, name, age/gender, tests, container colour, and collection timestamp.
    * Creates `specimens` rows with status `'labelled'`.
  * Collection Recording (`POST /specimens/:barcode/collected`): Records phlebotomist ID, collected timestamp, collection site, fasting status, post-meal conditions, and volume.
  * Patient Refusal (`POST /specimens/:barcode/refused`): Records structured reason, notifies ordering doctor, and updates task.
  * Dispatch to Lab (`POST /specimens/send`): Transitions barcodes to `'in_transit'`.
* **Gaps to Address:** Create `specimens` table. Implement `collection.service.ts` with barcode generation, container grouping algorithms, and PDF label printing.

---

### 3.4 Module 4: Sample Receipt & Accessioning
* **Current State:** No accessioning or specimen quality check exists. Orders transition directly from placed to completed in mock doctor flows.
* **Lab Requirements:**
  * Barcode scan inspection (`POST /receipt/scan`): Retrieves specimen details, associated orders, collection conditions, and transit duration.
  * Sample Acceptance (`POST /specimens/:barcode/accept`): Assigns lab section bench, assigns sample rack/shelf storage location (`storage` JSONB), and sets status `'received'`.
  * Sample Rejection (`POST /specimens/:barcode/reject`):
    * Standard reject reasons: `haemolysed`, `clotted`, `insufficient_volume`, `wrong_container`, `unlabelled`, `delayed_transport`, `leaked`, `other`.
    * Creates a high-priority `recollection` task for nursing or phlebotomy.
    * Immediately alerts the ordering doctor via `Alert` escalation.
    * Keeps the original `service_orders` open with `lab_status = 'rejected'`.
  * Batch Accessioning (`POST /receipt/batch`): Rapid bulk acceptance for high-volume morning collection runs.
  * Storage Tracking (`PATCH /specimens/:barcode/storage`): Updates rack/shelf position and discard retention schedule.
* **Gaps to Address:** Implement `receipt.service.ts`, wiring specimen validation, automated recollection task generation, and storage management.

---

### 3.5 Module 5: Result Entry & Calculation Engine
* **Current State:** Doctor portal has a placeholder `POST /orders/:id/review` and generic `observations`. No parameter-level lab result structure exists.
* **Lab Requirements:**
  * Result Entry Template (`GET /orders/:id/entry`):
    * Resolves test parameters from test master (`master_items`).
    * Dynamically resolves reference ranges matching patient gender, age in days, and pregnancy status.
    * Loads previous parameter result for delta comparisons.
  * Result Submission (`POST /orders/:id/results`):
    * Compares input values against reference ranges to assign flags (`normal`, `low`, `high`, `critical_low`, `critical_high`, `abnormal`).
    * Identifies critical values and marks `is_critical = true`.
    * Delta Check: Computes percentage change from previous verified value; if change > `delta_percent`, sets `delta_warning = true` and requires `delta_comment` or rerun.
    * Automated Safe Formulas: Evaluates calculated parameters (e.g., eGFR, LDL, A/G ratio, anion gap, RBC indices) using a secure whitelisted math expression parser without `eval`.
  * Rerun & Dilution (`POST /results/:id/rerun`): Appends rerun history (`{ value, reason, at, by }`) to `reruns` JSONB.
  * Machine Printout / Image Attachments (`POST /orders/:id/results/attachments`).
  * Technical Verification (`POST /orders/:id/verify`): Senior technician verifies results; blocks if unacknowledged delta warnings exist.
* **Gaps to Address:** Create `lab_results` table. Build mathematical formula evaluator and reference range resolver in `results.service.ts`.

---

### 3.6 Interface: Analyser Middleware Integration
* **Current State:** No automated interface exists.
* **Lab Requirements:**
  * Host-Query Worklist (`GET /interface/worklist?analyser=`): Allows hospital LIS middleware/bridge to fetch pending orders by analyser code.
  * Machine Results Ingestion (`POST /interface/results`):
    * Authenticated via per-hospital interface key stored hashed in `hospital_settings.section = 'lab_interfaces'`.
    * Accepts machine-transmitted results per barcode.
    * Records results in `lab_results` with `source = 'machine'` and `status = 'machine'`.
    * Audits action as `user = "interface:<analyser>"`.
    * Requires technician manual verification before approval.
  * Machine QC Ingestion (`POST /interface/qc`): Directly logs analyser control runs into `qc_runs`.
* **Gaps to Address:** Build `interface.auth.middleware.ts` (API key authentication) and `interface.service.ts`.

---

### 3.7 Module 6: Verification & Approval Engine
* **Current State:** Doctor marks orders reviewed. No formal pathologist sign-off or multi-version report lifecycle exists.
* **Lab Requirements:**
  * Pathologist Queue (`GET /approval/queue?section=`): Filters verified results requiring medical validation.
  * Report Approval (`POST /orders/:id/approve`):
    * Pathologist sub-role and valid medical council registration check (`users.profile.clinical.registration_no` with future expiry; 403 `CREDENTIAL_INVALID`).
    * Daily QC gate check: Verifies analyser has a passed/accepted internal QC run today; blocks with 409 `QC_NOT_PASSED` unless an authorized pathologist QC override exists.
    * Atomic Transaction: Locks `lab_reports` row, links `lab_results` to report, updates `service_orders.lab_status = 'approved'` and `result_status = 'final'`, emits `result_ready` notifications to doctor and assigned nurse, and sets patient app release unless restricted.
  * Batch Approval (`POST /approve-batch`): Batch-approves normal reports; rejects batch if any report has critical values or delta warnings.
  * Return to Technician (`POST /orders/:id/return`): Returns results with rejection comment for re-measurement or rerun.
  * Add-On / Reflex Request (`POST /orders/:id/addon-request`): Creates an add-on `service_order` with `addon_status = 'requested'`; doctor confirms in doctor portal before charge is posted and sample is run.
  * Report Amendment (`POST /reports/:id/amend`):
    * Approved reports are immutable; amendment creates a new version (e.g. Version 2) with mandatory reason.
    * Copies previous results for correction.
    * On re-approval, marks previous version `'superseded'`, updates `service_orders.result_status = 'amended'`, and alerts doctor and nurse.
  * Restricted Test Release (`POST /reports/:id/release-patient`): Doctor explicitly authorizes patient app release for sensitive tests (HIV, genetic markers).
* **Gaps to Address:** Create `lab_reports` table. Implement PostgreSQL immutability trigger for approved reports. Build `approval.service.ts`.

---

### 3.8 Module 7: Critical Values Governance
* **Current State:** Doctor portal has `critical-ack` endpoint for orders. No structured lab call-log or phone read-back tracking exists.
* **Lab Requirements:**
  * Active Critical Values List (`GET /critical?status=`): Displays all unacknowledged critical values with elapsed duration and escalation status.
  * Structured Phone Call Log (`POST /reports/:id/critical-call`):
    * Records verbal notification: informed person name, role, timestamp, read-back confirmed (boolean), and notes.
    * Saves into `lab_reports.critical_calls` JSONB.
  * Re-alert & Manual Escalation (`POST /critical/:alertId/re-alert`, `POST /critical/:alertId/escalate`).
  * Automatic Escalation Matrix: Shared escalation service triggers alerts to ordering doctor -> duty doctor -> primary consultant -> Manager on Duty (MOD).
* **Gaps to Address:** Build `critical.service.ts` integrating with `Alert` table and shared `escalation.service.ts`.

---

### 3.9 Module 8: Lab Reports, Delivery & Cumulative Trend
* **Current State:** Generic PDF generation exists for invoices and prescriptions. No specialized diagnostic lab report format exists.
* **Lab Requirements:**
  * Multi-parameter search (`GET /reports?patient=&barcode=&order=&from=&to=&test=`).
  * Versioned Report Retrieval (`GET /reports/:id`).
  * Standard Diagnostic PDF (`GET /reports/:id/print`):
    * Hospital header, patient demographics block, sample accession and timestamps (collected, received, reported).
    * Structured results table: parameter name, observed value, unit, biological reference interval, flag indicator, test methodology.
    * Pathologist digital signature block, registration number, amendment status watermark ("AMENDED REPORT - V2"), reprint duplicate watermark.
  * Multi-Channel Delivery (`POST /reports/:id/send`): Email, WhatsApp, and patient app sync.
  * Cumulative Trend View (`GET /patients/:id/cumulative?parameter=`): Chronological historical values of a parameter for disease progression monitoring.
* **Gaps to Address:** Implement `reports.service.ts` and PDF generation template `LAB_REPORT` in `src/utils/pdf.ts`.

---

### 3.10 Module 9: Microbiology Workflow
* **Current State:** No multi-stage culture or antibiotic sensitivity tracking exists.
* **Lab Requirements:**
  * Multi-Stage Reporting (`POST /orders/:id/micro/stage`):
    * Stage 1: Specimen receipt & Gram stain / direct microscopy -> Preliminary release (doctor notified).
    * Stage 2: Incubation observation (growth vs no growth at 24h, 48h, 72h).
  * Organism Identification (`POST /orders/:id/micro/organism`): Records identified genus/species.
  * Antibiotic Susceptibility Testing (AST) (`POST /orders/:id/micro/sensitivity`):
    * Antibiotic panel with results (`sensitive`, `intermediate`, `resistant`) and MIC/zone values.
    * Multi-Drug Resistant (MDR) tagging triggering infection control alerts.
  * Final Report Generation: Overwrites preliminary release with final approved version.
* **Gaps to Address:** Implement `microbiology.service.ts` storing structured culture stages in `lab_reports.details`.

---

### 3.11 Module 10: Histopathology & Cytology Workflow
* **Current State:** No surgical pathology accessioning, grossing, or block/slide tracking exists.
* **Lab Requirements:**
  * Surgical Specimen Accessioning & Gross Examination (`POST /orders/:id/histo/gross`): Gross description, specimen dimensions, weight, and block count.
  * Block Processing (`POST /orders/:id/histo/blocks`): Cassette labelling, tissue embedding tracking.
  * Slide Preparation (`POST /orders/:id/histo/slides`): Microtomy slide numbers, routine H&E and special/IHC stains.
  * Microscopic Description (`POST /orders/:id/histo/microscopy`).
  * Pathological Diagnosis & ICD-O Coding (`POST /orders/:id/histo/diagnosis`).
  * Block & Slide Storage Registry (`GET /histo/blocks`, `POST /histo/blocks/:id/retrieval`): Archive cabinet/drawer tracking for slide borrowing and second opinions.
  * Post-Discharge Report Notification: Alerts operating surgeon even if patient has been discharged.
* **Gaps to Address:** Implement `histopathology.service.ts` storing surgical pathology details in `lab_reports.details`.

---

### 3.12 Module 11: Outsourced Tests Management
* **Current State:** `parties` table supports `supplier` and `insurer`. No lab referral partner type exists.
* **Lab Requirements:**
  * Partner Lab Registry: Extend `party_type` to include `'lab_partner'`.
  * Specimen Dispatch (`POST /outsourced/dispatch`):
    * Batch grouping of specimens.
    * Packing condition (ambient, frozen, refrigerated), courier partner, tracking number, dispatched timestamp, and expected turnaround.
    * Transitions specimens to `'sent_out'`.
  * Outsourced Tracking (`GET /outsourced?status=`): Monitors pending outsourced batches and flags overdue turnaround times.
  * Result Upload & Verification (`POST /orders/:id/outsourced-result`): Uploads external reference lab PDF report and/or transcribed parameter values for pathologist review.
* **Gaps to Address:** Extend `parties` CHECK constraint; implement `outsourced.service.ts`.

---

### 3.13 Module 12: Quality Control (QC) & Equipment Management
* **Current State:** No laboratory QC or instrument maintenance logging exists.
* **Lab Requirements:**
  * Internal QC Logging (`POST /qc/runs`): Analyser code, parameter code, control level (Low/Normal/High), lot number, measured value, target mean, and standard deviation (SD).
  * Automated Westgard Rule Engine: Evaluates 1-2s (warning), 1-3s (rejection), 2-2s (rejection), R-4s, 4-1s, 10x rules.
  * Levey-Jennings Chart Data (`GET /qc/levey-jennings`): Returns chronological values, target mean, ±1SD, ±2SD, ±3SD limits.
  * Daily QC Status (`GET /qc/status-today`): Live dashboard indicating passed/failed/missing QC per analyser.
  * Pathologist QC Approval (`POST /qc/runs/:id/accept`).
  * Pathologist QC Override (`POST /qc/override`): Allows temporary result release with documented justification when QC is pending recalibration.
  * External Quality Assessment Scheme (EQAS) (`POST /qc/eqas`): Logs survey results, Z-scores, and performance evaluations.
  * Equipment Calibration & Maintenance Log (`POST /equipment/log`): Tracks routine preventive maintenance, calibrations, and breakdown logs.
* **Gaps to Address:** Create `qc_runs` table. Build Westgard rule engine in `qc.service.ts`.

---

### 3.14 Module 13: Reagents & Consumables
* **Current State:** `items` and `stock_movements` manage pharmacy and central hospital store inventory.
* **Lab Requirements:**
  * Lab Store Reagent Stock (`GET /reagents/stock`): Scoped to location type `'store'` with `store_type = 'lab'`.
  * Indents to Central Store (`POST /reagents/indent`): Creates `stock_documents` requisition for lab test kits, vacutainers, and reagents.
  * Reagent Receipt (`POST /reagents/receive`): Acknowledges goods receipt into lab store.
  * Lot Opening & On-Board Stability (`POST /reagents/:itemId/open`): Records opened timestamp and calculates stability expiry. Requires QC validation on new lot.
  * Consumption Tracking (`POST /reagents/consume`): Automated deduction per test run or manual batch consumption.
* **Gaps to Address:** Integrate `reagents.service.ts` with existing `src/modules/hospital/store/` services.

---

### 3.15 Module 14: Lab Test Master (Hospital Lab Configuration)
* **Current State:** `master_items` stores global templates. No hospital-specific lab test master override with complex parameters, ranges, or formulas exists.
* **Lab Requirements:**
  * View Global & Local Test Master (`GET /test-master?section=`, `GET /test-master/:code`).
  * Hospital Local Test Customization (`PUT /test-master/:code`, `POST /test-master`):
    * Extends `master_items.data` for `lab_test`:
      * Section, sample type, primary container, volume.
      * Parameter definitions (code, name, unit, decimals, result type, choice options).
      * Reference intervals by age brackets (days), gender, and pregnancy flag.
      * Critical low and critical high limits.
      * Delta percentage check threshold.
      * Calculated formula definition.
      * TAT targets in minutes (routine, urgent, stat).
      * Outsourced flags and partner linkage.
      * Restricted / sensitive test flag.
      * Auto-release eligibility flag.
      * Standard interpretation comments.
    * Hospital modifications fork a local copy (`hospital_id` set) and increment version counter. Approved reports permanently store the version used.
* **Gaps to Address:** Extend `master_items` validation schema and implement `test-master.service.ts`.

---

### 3.16 Module 15: Blood Bank Operations
* **Current State:** Blood orders are captured in `service_orders` (`order_type = 'blood'`). Nurse portal records transfusion in `clinical_notes`. Blood inventory, donor registry, crossmatch testing, and regulatory registers are missing.
* **Lab Requirements:**
  * Donor Registry & Screening (`GET/POST /donors`, `POST /donors/:id/screening`): Full donor history, voluntary/replacement status, physical exam (Hb, BP, weight, pulse), and deferral tracking.
  * Blood Donation & Bleed Log (`POST /donors/:id/donations`): Bag number, volume, adverse donor reactions; creates Whole Blood unit.
  * Mandatory Transfusion-Transmissible Infection (TTI) Testing (`POST /units/:id/tests`): Mandatory screening for HIV, HBsAg, HCV, Syphilis, and Malaria. Reactive units immediately quarantined and flagged for discard.
  * Component Separation (`POST /units/:id/separate`): Splits Whole Blood into Packed Red Blood Cells (PRBC), Fresh Frozen Plasma (FFP), Platelet Concentrate, and Cryoprecipitate. Each component receives distinct unit number, volume, expiry, and storage temperature.
  * Release from Quarantine (`POST /units/:id/release-from-quarantine`): Transitions non-reactive units to `'available'`.
  * Blood Inventory Management (`GET /inventory?group=&component=&status=`).
  * Crossmatch & Compatibility Workflow:
    * Blood Request Reception (`GET /requests`, `POST /requests/:orderId/accept`).
    * Sample Receipt & Two-Sample Verification (`POST /crossmatches/:id/sample`): Enforces two independently collected patient samples for blood grouping before non-emergency issue.
    * Patient Grouping & Rh Typing (`POST /crossmatches/:id/group`).
    * Serological Crossmatching (`POST /crossmatches/:id/test`): Major/minor crossmatch recording (`compatible` vs `incompatible`).
    * Unit Reservation (`POST /crossmatches/:id/reserve`): Reserves compatible unit up to configured reservation hours (default 48h).
  * Blood Issue (`POST /crossmatches/:id/issue`):
    * Verifies patient identity (scan or manual).
    * Checks unit is compatible, not expired, and in reserved/crossmatched status.
    * Automatically posts blood bank charges (`source_type = 'blood_bank'`) via charges core service.
  * Emergency Uncrossmatched Issue (`POST /crossmatches/:id/emergency-issue`):
    * Immediate issue of O-Negative / uncrossmatched units on documented doctor authorization.
    * Post-issue crossmatching completed retrospectively.
  * Unit Return & Discard (`POST /units/:id/return`, `POST /units/:id/discard`):
    * Returns accepted back into inventory only if returned within 30 minutes and cold chain verified.
    * Overdue/warm returns marked for discard with regulatory discard reason.
  * Transfusion Reaction Investigation (`POST /crossmatches/:id/reaction`): Investigates clerical checks, repeat grouping, crossmatch, and direct antiglobulin tests.
  * Statutory Registers (`GET /registers/:kind`): Donor register, issue register, discard register as mandated by National Blood Transfusion Council / FDA regulations.
* **Gaps to Address:** Create `blood_donors`, `blood_units`, and `crossmatches` tables. Implement `blood-bank.service.ts`.

---

### 3.17 Module 16: Home Phlebotomy Collection
* **Current State:** No home visit scheduling or field collection exists.
* **Lab Requirements:**
  * Home Collection Booking Queue (`GET /home-collections?date=&phlebotomist=`).
  * Field Assignment (`POST /home-collections/:taskId/assign`): Assigns home visit task to a phlebotomist.
  * Bedside/Home Collection Completion (`POST /home-collections/:taskId/collected`):
    * Identity confirmation at doorstep.
    * Pre-printed / mobile-printed barcode sample collection.
    * Optional doorstep payment recording against phlebotomist's cash ledger.
    * Handover to lab accessioning upon return.
* **Gaps to Address:** Add task types `'home_collection'` and `'recollection'` to `tasks`. Implement `home-collection.service.ts`.

---

### 3.18 Module 17: Shift Handover & Continuity
* **Current State:** Doctor and Nurse handovers exist in `handovers` table.
* **Lab Requirements:**
  * Handover Draft Generation (`GET /handover/draft`):
    * Automatically aggregates open operational items: samples received not processed, results entered not verified, verified not approved, unacknowledged critical values, pending re-collections, STAT orders in progress, outsourced batches pending, active analyser breakdowns, open blood requests, and reserved units.
  * Submit Handover (`POST /handover`): Outgoing lab technician adds shift notes and logs handover with `scope = 'lab_shift'`.
  * Acknowledge Handover (`POST /handover/:id/acknowledge`): Incoming technician reviews and confirms acceptance. Unacknowledged handovers escalate to lab in-charge and MOD.
* **Gaps to Address:** Implement `lab.handover.service.ts` reusing `handovers` table.

---

### 3.19 Module 18: Lab Analytics & Governance
* **Current State:** General hospital revenue and occupancy reports exist. No specialized lab operational analytics exist.
* **Lab Requirements:**
  * Specialized Analytical Reporting (`GET /analytics/:report?from=&to=&section=&format=`):
    * `tests`: Workload volume by test, section, doctor, ward, OPD.
    * `tat`: Turnaround time analysis (collection -> receipt -> result -> approval) with percentage target breaches.
    * `rejections`: Specimen rejection rates, causes, and recollection turnaround.
    * `critical`: Critical value occurrence rate, notification duration, and acknowledgement latency.
    * `reruns`: Rerun and dilution frequency by analyser and test.
    * `qc`: Westgard failure rates and Levey-Jennings summaries.
    * `outsourced`: Volume, partner TAT performance, and delay rates.
    * `workload`: Tests processed and verified per technician.
    * `reagents`: Consumption vs test volume reconciliation.
    * `blood-bank`: Donations, component yield, transfusion issue rate, discards, and reaction rates.
* **Gaps to Address:** Implement `analytics.service.ts` with CSV/JSON/PDF export capabilities.

---

## 4. Background Scheduled Jobs (PART T6)

| Job Name | Interval / Cron | Objective | Alert Recipient |
|---|---|---|---|
| `lab-stat-breaches` | Every 5 min | Identifies STAT orders exceeding collection, receipt, or result time targets. | Lab In-Charge / Duty Pathologist |
| `lab-tat-breaches` | Every 15 min | Identifies routine/urgent orders breaching test master TAT limits. | Lab In-Charge & Ordering Doctor |
| `lab-transit-delays` | Every 15 min | Identifies specimens collected but not received within transport limit (default 60m). | Phlebotomy Supervisor / Lab Accessioning |
| `lab-recollection-overdue` | Every 15 min | Identifies unfulfilled sample recollection tasks. | Assignee (Nurse / Phlebotomist) |
| `lab-crossmatch-expiry` | Hourly | Automatically releases reserved crossmatched units whose `reserved_until` has lapsed back to `available`. | Ordering Doctor & Blood Bank Tech |
| `lab-qc-morning-check` | Daily 07:00 IST | Identifies active analysers without a passed QC run today. | Senior Technician & Lab In-Charge |
| `lab-reagent-expiry` | Daily 07:00 IST | Checks reagent lots approaching expiry or exceeding opened stability limit. | Lab Store Manager |
| `lab-blood-expiry-warning`| Daily 08:00 IST | Alerts on blood components expiring within 3 days; transitions expired units to `expired`. | Blood Bank Technician |
| `lab-outsourced-overdue` | Daily 08:00 IST | Alerts on outsourced samples past expected partner result date. | Lab In-Charge |
| `lab-shift-handover-audit`| Shift End | Verifies shift handover generation; escalates unacknowledged handovers. | Lab In-Charge -> MOD |
| `lab-credential-check` | Daily 06:00 IST | Verifies pathologist medical council registration expiration; suspends signing. | Pathologist, Hospital Admin, HR |
| `lab-specimen-discard` | Daily 06:00 IST | Generates daily discard list for specimens exceeding retention shelf-life. | Lab Housekeeping / Accessioning |

---

## 5. Summary of Required Modifications & Additions

1. **New Tables (Exactly 7):**
   * `specimens`
   * `lab_results`
   * `lab_reports`
   * `qc_runs`
   * `blood_donors`
   * `blood_units`
   * `crossmatches`
2. **Existing Tables Modified:**
   * `service_orders` (add `lab_status`, `tat_due_at`, `restricted`, `addon_of_order_id`, `addon_status`)
   * `master_items` (extend `data` JSON schema for `lab_test`)
   * `parties` (add `'lab_partner'` to `party_type` CHECK)
   * `tasks` (add `'recollection'`, `'home_collection'` to `task_type` CHECK)
   * `hospital_settings` (add `'lab'`, `'lab_interfaces'` to `section` CHECK)
   * `charges` (add `'blood_bank'` to `source_type` CHECK)
3. **Database Views:**
   * `lab_worklist_view`, `stat_board_view`, `blood_inventory_view`, `tat_view`
4. **New Module Root:**
   * `src/modules/hospital/lab/` (18 sub-modules + analyser interface)
   * `src/modules/hospital/clinical/lab-results/` (shared read service)
