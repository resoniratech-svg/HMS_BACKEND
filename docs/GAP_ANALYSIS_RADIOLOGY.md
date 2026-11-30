# Gap Analysis: Radiology Portal Backend

## 1. Executive Summary

This document establishes the comprehensive Gap Analysis for building the **Radiology Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The existing backend platform currently provides:
1. **Super Admin Platform (11 tables):** System governance, tenant hospitals, subscription plans, invoices, master items, global templates, support tickets, data imports, platform settings, password requests, and audit logs.
2. **Hospital Admin Portal (16 tables):** Tenant locations (branches, wards, rooms, beds, counters, OT rooms, stores), clinical and administrative departments, hospital settings (counters, escalation matrices, clinical rules, lab rules), roles, parties (insurers, TPAs, suppliers, referral partners), price items (tariffs, packages), rules, approvals, coupons, compliance records, tasks (housekeeping, maintenance), MRD entries, pharmacy/store inventory items, stock documents, stock movements, and notifications.
3. **Receptionist / Shared Core Data Layer (9 tables):** Patients (EMPI, demographics, payer profiles), encounters (OPD visits, IPD admissions, Emergency triage, Day-Care sessions, Tele-consultations, Diagnostic walk-ins), encounter locations (bed occupancy, transfer tracking), service orders (diagnostic and procedure orders), charges (unified billing line items), bills (invoices), payments (receipts, deposits, refunds), cash ledgers, and cash ledger entries.
4. **Doctor / Shared Clinical Layer (12 tables):** Clinical notes (progress notes, discharge summaries), diagnoses, allergies, medication orders (inpatient & outpatient), observations (vital signs & scores), surgeries (pre-op, intra-op, post-op), handovers (doctor shift and cross-cover), alerts (clinical deterioration escalations), favourites, last viewed, access grants (break-glass, delegations), duty roster (shift assignments), and results-gating services.
5. **Nurse Portal Layer (5 tables):** Medication administrations, nurse assignments, patient devices, incidents, and controlled drug register. Sample collection tasks and transfusion recording are wired with nursing workflows.
6. **Laboratory Portal Layer (7 tables):** Specimens, lab results, lab reports, qc runs, blood donors, blood units, and crossmatches.

The **Radiology Portal** introduces the diagnostic imaging execution layer: multi-modality worklist management (X-ray, CT, MRI, USG, Mammography, Fluoroscopy, DEXA), machine/room slot scheduling with double-booking prevention, pre-scan safety screening (eGFR/kidney check from lab results, pregnancy gating for ionising radiation, MRI implant clearance, contrast allergy), technician scanning and dose recording, image handling (PACS modality worklist and study-received integration or direct upload), structured radiologist reporting with immutability and versioning, critical imaging findings escalation, bedside/portable imaging requests, statutory PC-PNDT Form F compliance for obstetric ultrasound (with strict foetal sex concealment), contrast reaction emergency handling, contrast and consumables inventory billing, radiation safety (TLD badges and patient dose tracking), teleradiology reading partner routing, and shift handovers.

To prevent architectural bloat and strictly adhere to the **4-Table Rule (PART T3.2)**, exactly 4 new tables are created:
1. `imaging_studies` (accession lifecycle, scheduling, safety screening, scan execution, images, and contrast/dose metrics)
2. `radiology_reports` (versioned structured reports, preliminary/signed workflow, addenda, amendments, critical call logs, and viewer links)
3. `obstetric_forms` (statutory PC-PNDT Form F register, indications, and patient/doctor declarations without foetal sex)
4. `staff_dose_records` (radiation personnel TLD badge monitoring, exposure periods, mSv doses, and over-limit notifications)

Targeted non-breaking enhancements will be applied to existing tables (`service_orders`, `master_items`, `locations`, `qc_runs`, `parties`, `tasks`, `handovers`, `favourites`, `incidents`, `hospital_settings`, and `charges`).

---

## 2. Existing Infrastructure & Reusable Platform Assets

| Infrastructure Area | Existing Asset / Path | Reusable Capability for Radiology Portal |
|---|---|---|
| **Runtime & Language** | Node.js 20 LTS, Express 4, TypeScript Strict | Consistent runtime environment, strict typing, async/await error propagation. |
| **Database & ORM** | PostgreSQL 16, Prisma ORM 5.22 | Schema migrations, Prisma models, type-safe query client, transactions, and raw SQL triggers / exclusion constraints (`btree_gist`). |
| **Multi-Tenant Context** | `src/modules/hospital/common/tenantContext.ts` | Injects `req.hospitalId`, runs `withTenantSession()` injecting `app.hospital_id` and `app.user_id` into PostgreSQL session for RLS. |
| **Active Hospital Guard** | `src/modules/hospital/common/requireHospitalActive.ts` | Suspended tenant handling: ensures imaging processing for admitted/emergency patients continues without interruption. |
| **Role Authorization** | `src/modules/hospital/common/hospitalAuthorize.ts` | Evaluates `roles.permissions + users.extra_access ∩ package modules`. |
| **Clinical Credential Guard** | `src/modules/hospital/doctor/common/requireClinicalCredential.ts` & `src/utils/clinicalWriting.ts` | Validates statutory council registration (`users.profile.clinical.registration_no` with future `registration_expiry`); enforces HTTP 403 `CREDENTIAL_INVALID` for radiologist preliminary/signing/addenda/amendments and Form F declarations. |
| **Branch Scoping** | `src/modules/hospital/common/branchScope.ts` | Scopes order, room, and study processing to user's assigned branch. |
| **Audit Logging** | `src/utils/audit.ts` (`audit_logs` table) | Mandated for every accession, safety decision, scan start/end, image receipt, report draft/sign/amend, critical call, and handover. |
| **Atomic Numbering** | `src/modules/hospital/common/numbering.ts` | Concurrency-safe sequence generation with row-level locks on `hospital_settings.counters` (`accession`, `radiology_report`, `pcpndt_register`). |
| **Order Flow Core Service** | `src/modules/hospital/core/orders.core.ts` | Release hooks on OPD payment (`releaseOrdersOnPaymentCore`) and auto-release for IPD/Emergency (`createServiceOrderCore`). |
| **Charges Core Service** | `src/modules/hospital/core/charges.core.ts` | Reused for posting consumable charges (contrast, films, CDs, syringes) and additional study charges. |
| **Shared Escalation & Alerts** | `src/modules/hospital/clinical/escalation/escalation.service.ts` | Reused for `CRITICAL_RADIOLOGY_FINDING` escalation (ordering doctor -> duty doctor -> primary consultant -> MOD). |
| **Shared Results Gating** | `src/modules/hospital/clinical/results-gating/resultsGating.service.ts` | Reused for results ready notifications (`notifyResultToNurse`), critical notifications, and discharge gating checks. |
| **Shared Handovers** | `src/modules/hospital/clinical/handovers/` | Shift handover creation, acknowledgement, and escalation tracking with scope `'radiology_shift'`. |
| **Store & Stock Movements** | `src/modules/hospital/store/` | Live stock tracking, indents, receipt, and consumption movements for radiology store items (contrast, films, CDs, syringes). |
| **Incidents Core Service** | `src/modules/hospital/nurse/incidents/` | Reused for logging severe contrast reaction incidents (`contrast_reaction`). |
| **Allergies & Lab Gating** | `src/modules/hospital/doctor/prescriptions/` & `LabResult` table | Direct lookup of patient allergies (contrast allergy check) and latest serum creatinine / eGFR for contrast safety clearance. |
| **Compliance Records** | `compliance_records` table | Tracking AERB equipment licences, PC-PNDT centre registrations, and RSO appointments. |
| **Notifications Service** | `src/modules/hospital/notifications/` | Real-time push, in-app notifications, SMS, and WhatsApp alerts for preparation reminders, report readiness, and critical alerts. |
| **Templating & PDF** | `src/utils/pdf.ts`, `templateRenderer.ts` | Generating printable radiology reports, PC-PNDT Form F declarations, monthly registers, and CD jewel case labels. |
| **Job Scheduling** | `src/jobs/index.ts` & `src/jobs/hospital/index.ts` | Background cron scheduler (Asia/Kolkata) for STAT tracking, TAT breaches, machine startup reminders, no-show markers, and PC-PNDT reports. |

---

## 3. Detailed Gap Analysis by Functional Area

### 3.1 Worklist & Order Release Lifecycle
* **Current State:**
  * `service_orders` supports `order_type = 'radiology'` and `status = 'placed' | 'released'`.
  * Core order release hook exists for `lab` (`onLabOrderReleased`), setting `lab_status` and creating specimens.
  * No `rad_status` column or radiology worklist lifecycle exists on `service_orders`.
* **Gaps to Address:**
  * Add `rad_status varchar(15)` with CHECK constraint: `'awaiting_payment'`, `'to_schedule'`, `'scheduled'`, `'checked_in'`, `'on_hold'`, `'in_progress'`, `'scanned'`, `'images_received'`, `'preliminary'`, `'signed'`, `'released'`, `'no_show'`, `'cancelled'`.
  * Create `onRadiologyOrderReleased` hook in `src/modules/hospital/core/orders.core.ts`:
    - OPD orders: set `rad_status = 'awaiting_payment'`. When bill paid -> `rad_status = 'to_schedule'`, calculate `tat_due_at`, auto-create `imaging_studies` record.
    - IPD / ER orders: release immediately upon creation (`rad_status = 'to_schedule'`).
    - Compatible order grouping: group simultaneous orders of compatible modality/body part (e.g. CT Chest + Abdomen) under a single accession study.
    - Walk-in modalities: if modality is configured as walk-in in `hospital_settings.radiology`, allow skipping slot scheduling.
  * Implement worklist filtering endpoints (`GET /radiology/worklist`, `GET /radiology/stat-board`, `GET /radiology/reporting-queue`, `GET /radiology/orders/:id`).

### 3.2 Machine Scheduling & Room Slot Engine
* **Current State:**
  * `locations` table exists with `location_type` (ward, room, bed, opd_clinic, ot_room, counter, store, lab).
  * No `imaging_room` type or machine/modality slot allocation engine.
* **Gaps to Address:**
  * Update `locations.location_type` CHECK to add `'imaging_room'`.
  * Define `imaging_room` attributes: `modality`, `machines` array (`code`, `make`, `model`, `licence_record_id`, `pacs_ae_title`, `status`, `down_since`, `down_reason`), `working_hours`, `breaks`, `emergency_slots`.
  * Slot calculation engine: compute discrete slots based on room working hours, breaks, machine downtime, existing bookings, and procedure `slot_minutes`.
  * Concurrency double-booking protection: PostgreSQL exclusion constraint using `btree_gist`:
    ```sql
    ALTER TABLE imaging_studies ADD CONSTRAINT no_slot_overlap
      EXCLUDE USING gist (room_id WITH =, machine_code WITH =,
        tstzrange(scheduled_start, scheduled_end) WITH &&)
      WHERE (status IN ('scheduled','checked_in','in_progress') AND scheduled_start IS NOT NULL);
    ```
  * Machine breakdown handling (`POST /rooms/:id/machines/:code/down`): marks machine status `'down'`, lists affected scheduled studies, triggers patient/ward notifications, and blocks new slot bookings. Machine recovery (`POST /rooms/:id/machines/:code/up`).
  * Patient preparation notifications (SMS / WhatsApp / print) and IPD nursing tasks (`task_type = 'imaging_prep'`).

### 3.3 Check-in & Pre-Scan Safety Screening
* **Current State:**
  * Patient check-in only exists for OPD queue and IPD admission.
  * No multi-modality safety screening checklists, eGFR/kidney lookups, or pregnancy screening gates.
* **Gaps to Address:**
  * Two-factor identity confirmation at check-in and scan start (`scan` vs `manual`); mismatch throws HTTP 409 `PATIENT_MISMATCH` with audit entry.
  * Modality-specific safety checklist engine configured via `hospital_settings.radiology`:
    - **Kidney Safety Gate:** Query `lab_results` for latest serum creatinine / eGFR within configured lookback days. If eGFR < threshold or missing for contrast CT/MRI -> set study `safety.result = 'on_hold'` (`SAFETY_NOT_CLEARED`).
    - **Pregnancy Gate:** If female patient in configured age range undergoing ionising procedure (X-ray, CT, Fluoro, Mammo, DEXA) -> mandatory LMP date / pregnancy test result.
    - **MRI Implant Gate:** Mandatory checklist for pacemakers, aneurysm clips, cochlear implants, metal foreign bodies, claustrophobia. Non-MRI-safe device blocks scan.
    - **Allergy Check:** Cross-reference `allergies` table for contrast media reactions.
    - **Sedation:** Fasting confirmation and anaesthetist requirement tracking.
  * Consents upload (`contrast`, `interventional`, `sedation`).
  * Safety decision override: radiologist/ordering doctor can review on-hold studies and record `decision: proceed | alternative | cancel` with clinical justification.

### 3.4 Scan Execution, Consumables & Image Management
* **Current State:**
  * No imaging study execution, radiation dose capture, contrast tracking, or consumable billing linkage.
* **Gaps to Address:**
  * Start study (`POST /studies/:id/start`): verifies cleared safety status and required consents; logs technician, room, machine, and radiologist protocol.
  * Contrast administration logging (`POST /studies/:id/contrast`): agent, dose, route, batch number, administered by.
  * Severe contrast reaction workflow (`POST /studies/:id/contrast-reaction`): generates high-priority clinical alert (`CRITICAL_CONTRAST_REACTION`), logs incident (`incident_type = 'contrast_reaction'`), and notifies care team to update patient allergy records.
  * Radiation dose logging: DLP, CTDIvol, DAP, mAs, kVp.
  * Repeats tracking: repeat views with mandatory reason to monitor reject/repeat analytics.
  * Automatic stock consumption & billing (`POST /studies/:id/consumables`): creates `stock_movements` from radiology store and posts billing `charges` (`source_type = 'consumable'`).
  * Bedside/portable requests (`task_type = 'portable_request'`): assignment to technician tablet, bedside verification, portable scan execution, and ward nurse notification.

### 3.5 PACS Integration & Image Worklist Feed
* **Current State:**
  * No interface for external PACS, DICOM worklist brokers, or image viewer link generation.
* **Gaps to Address:**
  * Modality Worklist (MWL) broker feed (`GET /radiology/pacs/worklist?machine=`): returns DICOM-compatible worklist items keyed by accession number.
  * PACS notification webhook (`POST /radiology/pacs/study-received`): receives study metadata (`accession_no`, `study_instance_uid`, `series_count`, `image_count`, `viewer_url`) and transitions study status to `'images_received'`.
  * Authenticated via per-hospital PACS hashed interface key stored in `hospital_settings.pacs` with optional IP allowlisting.
  * Direct file upload fallback: Multer + S3 storage for DICOM / JPEG / PNG / PDF files with signed temporary URLs.
  * Viewer link resolver (`GET /studies/:id/viewer-link`): generates short-lived HMAC-signed viewer URLs for doctor portal, nurse portal, and patient app.

### 3.6 Structured Reporting, Versioning & Immutability
* **Current State:**
  * `lab_reports` exists for pathology; no radiology reporting engine exists.
* **Gaps to Address:**
  * Create `radiology_reports` table with versioning (`version`, `previous_version_id`, `status: 'draft' | 'preliminary' | 'signed' | 'amended' | 'superseded'`).
  * PostgreSQL immutability trigger: prevent direct modification of signed/superseded reports except addenda appends, print counter increments, and release flags.
  * Preliminary report workflow: permitted for emergency/night coverage; releases report as "preliminary", replaced by final signed report.
  * Digital signing transaction:
    - Enforce radiologist clinical credential check (`registration_no` with valid future expiry).
    - Enforce PC-PNDT Form F completion gate if obstetric.
    - Update `radiology_reports.status = 'signed'`.
    - Update `imaging_studies.status = 'reported'`.
    - Update `service_orders.result_status = 'final'`, `rad_status = 'signed' -> 'released'`.
    - Release result via shared clinical imaging result service (`src/modules/hospital/clinical/imaging-results/`).
    - Trigger notifications to ordering doctor, care team, and ward nurse (results gating).
  * Addendum workflow: append-only JSON array (`text`, `by`, `at`) with notifications to doctors and nurses.
  * Amendment workflow: clones content into new draft report version (`version + 1`) with mandatory `amend_reason`; old version transitions to `'superseded'` upon sign.
  * Second opinion requests and radiologist recommendations for additional studies (creates `addon_status = 'requested'` order requiring doctor confirmation).

### 3.7 Critical Findings Escalation
* **Current State:**
  * `Alert` table and `createEscalatingAlert` helper exist for clinical vitals and critical lab values.
* **Gaps to Address:**
  * Radiologist marks `is_critical = true` on report or study.
  * Dispatches `CRITICAL_RADIOLOGY_FINDING` alert to ordering doctor, ward duty doctor, and assigned nurse.
  * Critical finding call log (`POST /reports/:id/critical-call`): records informed person, timestamp, read-back verification (`read_back: boolean`), and notes.
  * Escalation timer (every 5 min cron): if unacknowledged within hospital configured SLA -> escalates (duty doctor -> primary consultant -> MOD).

### 3.8 Obstetric Ultrasound & PC-PNDT Compliance
* **Current State:**
  * No PC-PNDT tracking or statutory Form F management.
* **Gaps to Address:**
  * Create `obstetric_forms` table: 1-to-1 link with `imaging_studies`, unique `register_no`.
  * PC-PNDT Gate: verify ultrasound machine has active registration in `compliance_records` and performing/signing radiologist is listed in `hospital_settings.radiology.pcpndt_authorised_user_ids`. Block with HTTP 403 `PCPNDT_NOT_AUTHORISED` if invalid.
  * **Zero Foetal Sex Tolerance:** Absolute prohibition on storing, displaying, or communicating foetal sex. Reject JSON keys and validate free-text fields (findings, impression, indications) against configurable keyword list (`boy`, `girl`, `male`, `female`, `gender`, `sex`, etc.); throws HTTP 422 `FOETAL_SEX_DISCLOSURE_PROHIBITED`.
  * Form F completion requirement: report signing strictly blocked until patient declaration (signature/thumbprint scan) and doctor declaration are recorded.
  * Monthly PC-PNDT register generation (`GET /radiology/pcpndt/register`, `GET /radiology/pcpndt/register/pdf`).

### 3.9 Radiation Safety & TLD Dosimeter Badges
* **Current State:**
  * No radiation safety monitoring or personnel badge dose records.
* **Gaps to Address:**
  * Create `staff_dose_records` table: links `user_id`, `badge_no`, monitoring period (`period_from`, `period_to`), `dose_msv`, `over_limit`, and uploaded badge report.
  * Over-limit alert: automatically flags exposure exceeding statutory thresholds (e.g. > 20 mSv/year or > 5 mSv/quarter investigation trigger) and triggers Level 3 escalating alert (`AERB_DOSE_LIMIT_EXCEEDED`) notifying Radiology In-Charge and Radiation Safety Officer.
  * Endpoints: `POST /radiology/radiation-safety/dose-records`, `POST /radiology/radiation-safety/dose-records/bulk`, `GET /radiology/radiation-safety/dose-records`, `GET /radiology/radiation-safety/dose-summary`.

### 3.10 Teleradiology & Outsourced Reading
* **Current State:**
  * `parties` table supports external vendors (`party_type = 'supplier' | 'insurer' | 'tpa' | 'outsourced_lab'`).
* **Gaps to Address:**
  * Extend `parties.party_type` to include `'reading_partner'`.
  * Endpoints:
    - Partner registration: `POST /radiology/teleradiology/partners`, `GET /radiology/teleradiology/partners`.
    - Study dispatch: `POST /radiology/studies/:id/teleradiology/dispatch` records partner party ID, sent timestamp, committed TAT hours, fee, and secure transfer metadata.
    - Partner report receipt: `POST /radiology/studies/:id/teleradiology/receive` records partner radiologist name, medical registration number, report text, and attached PDF.
  * Policy-based cosign enforcement: if `hospital_settings.radiology.teleradiology_cosign_required = true`, report remains draft until signed by in-house radiologist; otherwise releases directly with partner credentials.
  * Partner reading costs logged in study metadata for Accounts verification.

### 3.11 Contrast & Consumables Store
* **Current State:**
  * Hospital store module exists for pharmacy and general stores.
* **Gaps to Address:**
  * Radiology store location (`location_type = 'store'`, `store_type = 'radiology'`).
  * Contrast agents, syringes, films, CDs, and catheters tracked by batch and expiry.
  * Daily contrast reaction emergency kit check (`POST /radiology/equipment/kit-check` logged in `qc_runs`).
  * Consumable requisition indents to central store.

### 3.12 Equipment Log & Quality Control
* **Current State:**
  * `qc_runs` exists for laboratory analysers.
* **Gaps to Address:**
  * Add `department varchar(12) NOT NULL DEFAULT 'lab' CHECK (department IN ('lab','radiology'))` to `qc_runs`.
  * Add `entry_type` values: `'startup_check'`, `'quality_check'` (phantom tests), `'kit_check'`.
  * Endpoints:
    - Startup check: `POST /radiology/equipment/:code/startup-check`
    - Phantom/Quality test: `POST /radiology/equipment/:code/quality-check`
    - Contrast kit check: `POST /radiology/equipment/kit-check`
    - General log: `POST /radiology/equipment/log`, `GET /radiology/equipment/log`

### 3.13 Shift Handover & Analytics
* **Current State:**
  * Shared clinical handovers exists for doctor shift.
* **Gaps to Address:**
  * Add scope `'radiology_shift'` to `handovers`.
  * Auto-compile shift pending items (`GET /radiology/handover/summary`): active patients in department, pending scans (STAT, routine, portable), un-reported studies, unacknowledged critical findings, down machines, today's kit check status.
  * Handover issuance: `POST /radiology/handover` (sets 30m acknowledgment deadline).
  * Incoming shift acknowledgement: `POST /radiology/handover/:id/acknowledge`.
  * Overdue escalation via scheduled cron job.
  * Dashboard & Analytics:
    - Real-time live dashboard: `GET /radiology/dashboard`
    - Volume analytics: `GET /radiology/analytics/volume`
    - Turnaround time metrics: `GET /radiology/analytics/tat`
    - Machine utilization: `GET /radiology/analytics/machine-utilization`
    - Repeat view analysis: `GET /radiology/analytics/repeats`
    - Contrast adverse reactions: `GET /radiology/analytics/contrast-reactions`
    - Radiation dose trends: `GET /radiology/analytics/radiation-dose`
    - Critical findings acknowledgment metrics: `GET /radiology/analytics/critical-findings`

---

## 4. Architecture & Integration Plan

```
                                  ┌──────────────────────────────┐
                                  │   Doctor / Clinical Portal   │
                                  │   (Orders, Gating, Review)   │
                                  └──────────────▲───────────────┘
                                                 │
                   ┌─────────────────────────────┼─────────────────────────────┐
                   │                             │                             │
    [OPD Paid / IPD Placed]             [Critical Alerts]            [Result Notification]
                   │                             │                             │
┌──────────────────▼─────────────────┐   ┌───────┴──────────────┐   ┌──────────┴───────────┐
│        service_orders              │   │  clinical/escalation │   │  results-gating      │
│  (rad_status, priority, tat_due)   │   │  (CRITICAL_RAD_FIND) │   │  (Reviewed gate)     │
└──────────────────┬─────────────────┘   └──────────────────────┘   └──────────────────────┘
                   │
                   │ onRadiologyOrderReleased
                   ▼
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│                             RADIOLOGY PORTAL BACKEND                                     │
│                                                                                          │
│  ┌─────────────────────────┐  Slot Engine  ┌──────────────────────────────────────────┐  │
│  │     imaging_studies     │◄─────────────►│    locations (imaging_room, machines)    │  │
│  │ (accession, safety,     │               │ (no_slot_overlap EXCLUDE btree_gist)     │  │
│  │  scan, contrast, dose)  │               └──────────────────────────────────────────┘  │
│  └───────────┬─────────────┘                                                             │
│              │                                                                           │
│              ├──────────────────────┬──────────────────────────────┬──────────────────┐  │
│              │                      │                              │                  │  │
│              ▼                      ▼                              ▼                  ▼  │
│  ┌───────────────────────┐ ┌───────────────────┐ ┌───────────────────┐ ┌─────────────┐  │
│  │   radiology_reports   │ │  obstetric_forms  │ │ staff_dose_records│ │   qc_runs   │  │
│  │ (v1, v2, preliminary, │ │ (PC-PNDT Form F,  │ │ (TLD badges, mSv, │ │ (equipment, │  │
│  │  signed, immutability)│ │  no foetal sex)   │ │  over-limit alerts│ │  startup/QC)│  │
│  └───────────┬───────────┘ └───────────────────┘ └───────────────────┘ └─────────────┘  │
│              │                                                                           │
│              ▼                                                                           │
│  ┌─────────────────────────────────────────┐                                             │
│  │  clinical/imaging-results/              │                                             │
│  │  (Shared read service: doc/nurse/app)   │                                             │
│  └─────────────────────────────────────────┘                                             │
└──────────────────────────────────────────────────────────────────────────────────────────┘
                   │
                   ├──► PACS Integration (MWL worklist broker + study-received webhook)
                   ├──► Store & Inventory (Consumable stock movements & patient charges)
                   └──► Scheduled Jobs (STAT tracking, TAT breaches, No-shows, PC-PNDT)
```

---

## 5. Phased Implementation Roadmap (PART T8)

* **Phase 0:** Gap Analysis, Data Model Architecture, and Assumptions documentation (`docs/GAP_ANALYSIS_RADIOLOGY.md`, `docs/DATA_MODEL_RADIOLOGY.md`, `docs/ASSUMPTIONS_RADIOLOGY.md`).
* **Phase 1:** Database migrations (changes to existing tables + 4 new tables + `btree_gist` slot exclusion constraint + RLS policies + report immutability trigger), access control middleware (`radiologyAccess`, sub-roles), clinical credential and PC-PNDT gates, atomic numbering, procedure masters, and imaging room setup.
* **Phase 2:** Worklist, release hooks & study creation, slot engine & scheduling (reschedule, cancel, no-show, machine downtime, preparation tasks), check-in & multi-modality safety screening (kidney/eGFR lookup, pregnancy gating, MRI checklist, allergy checks, holds, and consent uploads).
* **Phase 3:** Scan execution & image management (start/end, contrast logging, severe contrast reaction alert + incident, radiation dose, consumables billing & stock movements, direct image upload), PACS interface (MWL feed, study-received webhook, signed viewer URLs), and bedside/portable imaging requests.
* **Phase 4:** Structured reporting engine (draft, preliminary, sign, return, append-only addendum, versioned amendment, second opinion, additional study recommendation), critical findings escalation & call logs, search, PDF printing, and film/CD media issue registers.
* **Phase 5:** Obstetric ultrasound (PC-PNDT Form F, declarations, zero foetal sex keyword validator, register & monthly report), Form F PDF generation, and statutory monthly register landscape PDF export.
* **Phase 6:** Radiation safety (staff dose records, AERB statutory threshold alerts, summaries) and equipment QC log (startup checks, quality checks, kit checks, calibration, maintenance).
* **Phase 7:** Teleradiology (reading partner dispatch, report ingestion, co-sign policy enforcement) and shift handover (automated summary compilation, handover issuance, incoming staff acknowledgment).
* **Phase 8:** Real-time operational dashboard, analytics endpoints, 8 background cron jobs (`node-cron` with `Asia/Kolkata`), full test suite verification, and final documentation checklist.
* **Phase 9:** Capstone Multi-Module Integration & End-to-End Operational Lifecycles (`tests/modules/hospital/radiology_phase9.test.ts`), modeling and validating all clinical, statutory, and cross-functional lifecycles (Routine OPD with contrast & safety override, STAT trauma panic read-back, severe anaphylaxis emergency protocol, obstetric ultrasound & Form F under PC-PNDT, teleradiology co-sign governance, bedside portable ICU radiography, radiation safety dose escalation under AERB, radiologist shift continuity, post-signing addenda & versioned amendments, and machine breakdown dynamic rescheduling). Full test suite: 209 passing tests across 9 suites.
