# Gap Analysis: Manager on Duty (MOD) Portal Backend

## 1. Executive Summary

This document establishes the comprehensive **Gap Analysis** for building the **Manager on Duty (MOD) Portal Backend (REST API)** within the existing multi-tenant SaaS Hospital Management System (HMS).

The platform currently operates across several specialized functional pillars:
1. **Super Admin Platform (11 tables):** Multi-tenant governance, subscription tiers, platform settings, invoices, master items, platform support tickets, audit logs.
2. **Hospital Admin Portal (16 tables):** Locations hierarchy, clinical/administrative departments, hospital settings (counters, escalation matrices, clinical rules, pharmacy rules, numbering), roles, approvals engine, coupons, compliance, tasks, MRD entries, items, inventory movements, notifications.
3. **Receptionist / Shared Core Layer (9 tables):** Patients, encounters, encounter locations, service orders, charges, bills, payments, cash ledgers, and cash ledger entries. Includes bed-flow state machine and basic discharge tracker.
4. **Doctor / Shared Clinical Layer (12 tables):** Clinical notes, diagnoses, allergies, medication orders, observations, surgeries, handovers, alerts, favourites, last viewed, access grants, duty roster. Includes alerts-escalation service.
5. **Nurse Portal Layer (5 tables):** Medication administrations, nurse assignments, patient devices, incidents, controlled drug register.
6. **Laboratory, Radiology, and Pharmacy Portals:** Lab specimens, lab results, QC runs, blood bank; imaging studies, radiology reports, obstetric forms; dispensations, drug recalls.
7. **Accounts Portal Layer (5 tables):** Payer cases, payer invoices, payments out, bank items, account closes.
8. **HR Portal Layer (7 tables):** Employees, job openings, candidates, leave requests, attendance records, payroll runs, payslips, extended duty roster (published shifts, on-call rota, absence, replacements, 11-rule validation engine).
9. **IT Portal Layer (3 tables):** Devices & hardware register, integration telemetry events, system-wide downtime lifecycles & back-entry coordination.

### The Role of Manager on Duty (MOD)
The **Manager on Duty (MOD)** is the senior hospital administrator on active shift duty holding hospital-wide operational authority:
- **Live Operational Oversight:** Watches the whole hospital live across census, bed occupancy, emergency queue, ICU/NICU capacity, pending discharges, staffing coverage, critical escalations, equipment status, and special patients.
- **Final Level of Escalation:** Serves as the ultimate destination for clinical and operational alerts that pass unacknowledged through lower tiers (assigned nurse -> charge nurse -> duty doctor -> primary consultant -> nursing superintendent -> manager on duty).
- **Bed Board & Crisis Resolution:** Resolves bed shortages, expedites housekeeping cleaning, pushes stuck discharge steps, coordinates inter-ward transfers, suggests step-downs to doctors, temporarily releases non-repair blocked beds within strict rules, and initiates/terminates ambulance diversion.
- **Out-of-Hours Staffing Management:** Handles unplanned staff absences out of hours, assigns replacements through HR checks engine with audited overrides, coordinates temporary inter-ward moves, and calls in on-call medical consultants.
- **Delegated Financial & Administrative Approvals:** Decides time-critical out-of-hours requests within strict monetary limits set by Hospital Admin (discounts, refunds, credit discharges, compassion write-offs, emergency purchases, roster overrides, cash difference sign-offs, temporary bed releases).
- **Patient Complaints & Incident Response:** Receives, investigates, and resolves patient/attendant grievances; reviews clinical and operational incidents occurring during the shift.
- **Special Patients Coordination:** Manages medico-legal cases (MLC) and police intimations, VIP and restricted patient security arrangements, media enquiry handling, critical patient monitoring, family support during patient deaths, and LAMA/absconded patient police intimations.
- **Emergency Codes & Mass Casualty Management:** Activates and coordinates hospital emergency codes (Code Blue, Code Red, Code Pink, Code Black, Code Grey), and triggers Mass Casualty / Disaster mode (enabling bulk quick registration, opening surge beds, and holding elective admissions).
- **MOD Shift Rounds & Checklist:** Executes mandatory physical rounds across wards, critical care, emergency, diagnostics, support facilities, and utility plants, converting identified issues directly into tracked housekeeping/maintenance tasks.
- **Continuous Audit Log & Handover:** Maintains an append-only timeline of every operational action, generates structured pre-filled handovers for incoming MODs, and compiles morning operational summaries for executive leadership.

---

## 2. Invariants & Architectural Rules

| Rule # | Requirement | Implementation Invariant in Codebase |
|---|---|---|
| **Rule 1** | **Rostered MOD Authority** | Only the user with a published, non-absent `duty_roster` row with `area_type = 'mod'` covering the current time (branch-aware), or an appointed acting MOD, can perform MOD write operations. Other users with `mod_operations` access have read-only visibility. |
| **Rule 2** | **Action Note on Escalation Closure** | An escalation reaching MOD level cannot be closed without a non-empty `action_note` detailing the resolution. Enforced at service level and PostgreSQL CHECK constraint. |
| **Rule 3** | **Zero Clinical, Financial, or Login Mutation** | The MOD **never** modifies clinical notes, diagnoses, prescriptions, lab/radiology results, price items, bills, charges, user accounts, passwords, or security roles. Service-level checks and route-level tests enforce this. |
| **Rule 4** | **Strict Approval Limits & Self-Approval Ban** | MOD can only decide approval types designated as MOD-decidable, only within configured monetary limits, and only out-of-hours (or when Admin is flagged unavailable). Anything exceeding limits can only be forwarded to Admin. Self-approval (`decided_by = requested_by`) is blocked at database and service levels. |
| **Rule 5** | **Staffing Invariants & HR Integration** | Staffing absence and replacements invoke the HR roster service. Replacements run through the 11-rule validation engine; overrides require an explicit reason and generate an auto-decided `roster_override` approval. Temporary moves split and re-publish roster rows. |
| **Rule 6** | **Non-Repair Bed Release & Auto-Restore** | Releasing a blocked bed is permitted **only** for `infection_control` (with clearance note), `staffing`, and `other`. It is **strictly prohibited** for `repair`, `maintenance`, and `equipment`. The bed returns to 'blocked' with the original reason upon subsequent cleaning completion. |
| **Rule 7** | **Explicit Start, Reason & End for Modes** | Ambulance diversion and mass casualty mode require explicit reason and scope, set active log entries, and remain visible to reception and emergency dashboards until explicitly ended with an outcome summary. At most one emergency mode may be active per branch at any time. |
| **Rule 8** | **Restricted Patient Shield & Reason Required** | Viewing operational details of restricted (VIP / MLC / restricted flag) patients requires invoking `POST /mod/patients/:id/open` with an audited justification, reusing `access_grants` (`grant_type = 'break_glass'`). |
| **Rule 9** | **Mandatory Transactional MOD Logging** | Every single MOD write endpoint writes to `mod_log_entries` within the **same database transaction** as the action itself. Failure of the log write causes complete rollback of the business mutation. |
| **Rule 10** | **Handover Continuity & Alerting** | Open escalations, complaints, and incidents automatically carry over into the outgoing handover draft. Shift transitions require explicit incoming MOD acknowledgement. Unacknowledged handovers trigger automated escalations to Medical Superintendent / Admin. |
| **Rule 11** | **Emergency Treatment Non-Blocking** | Emergency clinical care is never halted due to billing or payer approval. The MOD has authority to clear operational blockers (e.g., credit discharge approval) within configured limits. |
| **Rule 12** | **Append-Only Immutability & Zero Deletions** | Nothing in the MOD module is hard-deleted. `mod_log_entries` rows are append-only; database trigger permits `UPDATE` only to set `ended_at`, `status`, `outcome`, and `details` for active modes/codes/diversion. |

---

## 3. Database Gap Analysis

### 3.1 Strict 2-New-Table Rule (PART T3.2)
Only **2 new tables** are created:
1. `mod_shifts`: Tracks shift lifecycle, roster linkage, acting appointments, incoming/outgoing handovers, round completion, and closed shift summary metrics.
2. `mod_log_entries`: Append-only audit log of every operational event, call, note, round finding, code timeline, ambulance diversion, and disaster mode.

### 3.2 Required Changes to Existing Tables (PART T3.1)

| Table | Current State | Required Modifications | Gap / Reason |
|---|---|---|---|
| `alerts` | Stores clinical/operational alerts; lacks MOD assignment, closure tracking, and shift FK. | Add `assigned_to` uuid REFERENCES users(id), `closed_by` uuid REFERENCES users(id), `closed_at` timestamptz, `mod_shift_id` uuid REFERENCES mod_shifts(id), `mod_level_at` timestamptz. Add CHECK constraint enforcing `action_note` when closing at MOD level. | Needed to track when alert reached MOD, which shift handled it, who was delegated, and require resolution notes. |
| `incidents` | Tracks clinical/nursing incidents; types: fall, medication_error, etc. Statuses: reported, under_review, closed. | Add types to `incident_type` CHECK: `'fire'`, `'missing_patient'`, `'bomb_threat'`, `'security'`, `'code_event'`. Add `'resolved'` to `status` CHECK. Add columns: `complaint` jsonb, `department_id` uuid REFERENCES departments(id), `mod_shift_id` uuid REFERENCES mod_shifts(id), `assigned_to` uuid REFERENCES users(id), `escalated_to` varchar(20). | Allows MOD to handle complaints (stored in `incidents` with `incident_type = 'complaint'`), manage emergency code incidents, and hand over to quality/admin. |
| `approvals` | Generic approvals table for discounts, refunds, cancellations, write-offs. | Add types to `approval_type` CHECK: `'emergency_purchase'`, `'bed_release'`, `'roster_override'`. Add `'forwarded'` to `status` CHECK. Add columns: `forwarded_by` uuid, `forwarded_at` timestamptz, `forward_reason` text, `decided_out_of_hours` boolean NOT NULL DEFAULT false. | Supports MOD out-of-hours decisioning, forwarding above-limit items to Admin, emergency purchases, and audit of temp bed releases. |
| `locations` | Beds have `bed_status`, `bed_status_at`, `block_reason`, `block_until`, `attributes`. | Leverage `attributes.temp_release`: `{ reason, by, at, mod_shift_id, original_block_reason, restore_block: true }`. Update bed-flow service to restore block on cleaning -> available transition. | Enables temporary clinical utilization of non-repair blocked beds during crisis with automated restoration upon discharge. |
| `encounters` | Contains `mlc` boolean, `mlc_no` varchar, `discharge` jsonb. Lacks structured police intimation/visit tracking. | Add `mlc_details` jsonb NOT NULL DEFAULT '{}' (`police_station`, `officer`, `intimation_at`, `intimation_mode`, `reference`, `copy_file`, `visits`, `belongings_register_status`, `injury_certificate_status`). Document `discharge.absconded_report` in discharge JSON. | Full legal tracking of MLC intimations, IO visits, injury certificates, and police reporting for absconded patients. |
| `duty_roster` | `duty_kind` is varchar(20) defaulted to `'shift'`. `area_type = 'mod'` already exists. | Ensure `duty_kind` allows `'temp_move'`. Link replacement rows with `replaced_by_id` and audit in `history`. | Enables MOD to temporarily redeploy ward nurses out of hours while maintaining complete HR shift lineage. |
| `tasks` | General hospital tasks table with `priority` and `task_type`. | Ensure `task_type` allows `'round_issue'`. Support priority `'urgent'` for priority cleaning tasks. | Connects MOD round inspection defects to responsible department heads and prioritizes turnaround of crisis beds. |
| `handovers` | Handover entity with `scope` varchar(20). | Ensure `scope = 'mod_shift'` is utilized. Link `mod_shifts.incoming_handover_id` and `outgoing_handover_id`. | Formalizes shift-to-shift transition, draft generation, and acknowledgement tracking between outgoing and incoming MODs. |
| `hospital_settings` | Stores JSON configurations per section. | Add section `'mod'` containing approval limits, out-of-hours windows, fallback chains, response thresholds, round checklists, emergency codes, diversion reasons, mass casualty surge beds, and morning summary rules. | Gives Hospital Admin complete configurable governance over MOD operational boundaries and alerting triggers. |

---

## 4. Module & Endpoint Coverage Analysis

| Module # | Functional Area | Planned Route Base | Key Capabilities & Endpoints |
|---|---|---|---|
| **1** | **Shift & Context** | `/api/v1/hospital/mod/shift` | Current shift detection, shift start (handover ack), acting MOD appointment, shift history & details. |
| **2** | **Dashboard** | `/api/v1/hospital/mod/dashboard` | Live census, bed availability, queue metrics, red/amber alerts, equipment downtime, polling `/updates?since=`. |
| **3** | **Escalations** | `/api/v1/hospital/mod/escalations` | MOD queue of unacknowledged clinical/operational alerts, patient summary, key contacts, acknowledge, call, assign, action, close. |
| **4** | **Bed Board & Crisis** | `/api/v1/hospital/mod/beds`, `/diversion` | Whole-hospital bed occupancy, crisis view (waiting vs freeing), clean priority, temp release, step-down suggestions, diversion start/end, referral coordination. |
| **5** | **Discharges & Flow** | `/api/v1/hospital/mod/discharges`, `/flow` | Discharge tracker steps with pending duration, stuck step escalation, notify owner, delay reasons, ER/OT/STAT delays. |
| **6** | **Staffing** | `/api/v1/hospital/mod/staffing` | On-duty staff by ward/department, coverage gaps, on-call directory, mark absent, find eligible candidates, assign replacement, temporary inter-ward moves, call-ins. |
| **7** | **Approvals** | `/api/v1/hospital/mod/approvals` | Queue of pending MOD-decidable approvals, approve within limits, reject, forward to Admin, request info, emergency purchase initiation. |
| **8** | **Complaints** | `/api/v1/hospital/mod/complaints` | Record complaint, assign owner, action, resolve, escalate to Admin/Quality, close, generate acknowledgement PDF. |
| **9** | **Incidents** | `/api/v1/hospital/mod/incidents` | Shift incidents review, MOD reporting, immediate actions, family/police informed, handover to Quality for RCA. |
| **10** | **Special Patients** | `/api/v1/hospital/mod/special` | Medico-legal cases (MLC), VIP/restricted arrangements & media logs, break-glass operational view, critical EWS patients, deaths & family support, LAMA/absconded police tracking. |
| **11** | **Emergency Codes** | `/api/v1/hospital/mod/codes`, `/emergency-mode` | Code activation (Blue, Red, Pink, Black, Grey), group notifications, arrival/action logging, code termination with debrief; Mass Casualty mode activation/termination. |
| **12** | **MOD Rounds** | `/api/v1/hospital/mod/rounds` | Checklist per area, inspection results (OK/Issue/NA), issue photos, auto-task creation (`round_issue`), missed round detection. |
| **13** | **MOD Log** | `/api/v1/hospital/mod/log` | Automatic chronological shift timeline, manual notes, phone calls, PDF export. |
| **14** | **Handover** | `/api/v1/hospital/mod/handover` | Auto-drafted handover containing open escalations/complaints/incidents, submit, incoming MOD acknowledge, timeout alerting. |
| **15** | **Reports & Summary** | `/api/v1/hospital/mod/reports`, `/summary` | Exportable analytics across escalations, approvals, staffing, bed crisis, diversion, complaints, incidents; 08:00 morning summary. |
| **16** | **Settings** | `/api/v1/hospital/mod/settings` | Admin/Superintendent configuration of MOD limits, thresholds, checklists, emergency codes, and contact groups. |
| **Core** | **Shared Core APIs** | `/api/v1/hospital/core/` | Read-only endpoints for reception and emergency portals: `/hospital-modes` (active diversion & mass casualty), `/mod-on-duty` (current MOD details). |

---

## 5. Architectural Integrations & Shared Services

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                              MANAGER ON DUTY (MOD) PORTAL                              │
│                      Base Path: /api/v1/hospital/mod                                   │
└────────┬──────────────────────┬──────────────────────┬───────────────────┬─────────────┘
         │                      │                      │                   │
         ▼                      ▼                      ▼                   ▼
┌──────────────────┐   ┌──────────────────┐   ┌─────────────────┐  ┌─────────────────────┐
│   mod-on-duty    │   │  hospital-modes  │   │     mod-log     │  │  alerts-escalation  │
│  (Shared Core)   │   │  (Shared Core)   │   │  (Shared Core)  │  │  (Shared Clinical)  │
├──────────────────┤   ├──────────────────┤   ├─────────────────┤  ├─────────────────────┤
│ Resolves rostered│   │ Active diversion │   │ Transactional   │  │ Promotes alerts to  │
│ MOD or acting    │   │ & mass casualty  │   │ append-only     │  │ MOD level; handles   │
│ record; fallback │   │ flags for ER and │   │ logging of all  │  │ re-notification and │
│ chain resolution │   │ reception desks  │   │ MOD operations  │  │ fallback to Admin   │
└────────┬─────────┘   └────────┬─────────┘   └────────┬────────┘  └──────────┬──────────┘
         │                      │                      │                      │
         └──────────────────────┴──────────┬───────────┴──────────────────────┘
                                           ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                           EXISTING PLATFORM SERVICES REUSED                            │
│  • Bed-Flow Core Service (bed release, temporary release, auto-restore block)          │
│  • HR Roster Service (11-rule validation engine, absence, replacement, temp-move)      │
│  • Housekeeping Service (urgent cleaning priority tasks)                               │
│  • Approvals Engine (MOD limits, forward to Admin, self-approval prevention)           │
│  • Break-Glass Access Grants (restricted patient operational view)                     │
│  • Notification Service (In-App Push, SMS, WhatsApp, Email)                            │
│  • Sequence Numbering Generator (Atomic counter locking via PostgreSQL SELECT FOR UPDATE│
│  • Multi-Tenant Session RLS (hospital_id isolation via withTenantSession)              │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 6. Implementation Phasing Strategy (PART T8)

- **Phase 0:** Codebase exploration, Gap Analysis (`docs/GAP_ANALYSIS_MOD.md`), Data Model Specification (`docs/DATA_MODEL_MOD.md`), Assumptions Document (`docs/ASSUMPTIONS_MOD.md`). *[Current Phase]*
- **Phase 1:** Database migrations, PostgreSQL RLS & triggers, `mod-on-duty`, `hospital-modes`, `mod-log` shared services, access middleware & restricted patient shield.
- **Phase 2:** Live Dashboard, polling endpoint, and Alerts Escalation integration (MOD queue, assignment, action, closure).
- **Phase 3:** Bed Board, Crisis View, priority cleaning, temporary bed release with auto-restore, ambulance diversion, and Discharges & Flow tracking.
- **Phase 4:** Staffing management (coverage gaps, absences, replacements with HR checks, temporary moves) and Approvals within MOD limits (emergency purchase flow).
- **Phase 5:** Complaints management, Incidents review, and Special Patients (MLC intimations/visits, VIP arrangements, critical patients, deaths, absconded).
- **Phase 6:** Emergency Codes (Code Blue/Red/Pink/Grey/Black), Mass Casualty mode, and MOD physical inspection rounds.
- **Phase 7:** MOD Log export, Handover workflow (draft, submit, acknowledge, timeout alert), operational reports, morning summary, and scheduled cron jobs.
- **Phase 8:** Comprehensive Jest & Supertest test suite covering all functional rules and invariants; documentation and final verification checklist.

---

## 7. Operational Flows Gap Analysis (PART F)

The MOD portal bridges the 18 end-to-end operational scenarios that occur across shifts:

| Flow # | Flow Title | Platform Trigger & Current Gap | MOD Resolution Flow | Target Endpoints |
|---|---|---|---|---|
| **F1** | **Shift Start** | Incoming MOD arrives; handover must be reviewed and acknowledged. | Loads pre-filled handover from previous shift; verifies open items; acknowledges handover -> starts shift. | `GET /shift/current`, `POST /shift/start`, `GET /rounds/checklist` |
| **F2** | **Unanswered Critical Alert** | Patient vitals abnormal (e.g. BP 86/54); nurse and doctor unacknowledged. | Promoted to MOD queue; MOD calls duty doctor/consultant; doctor acknowledges and acts; MOD logs action and closes alert. | `GET /escalations`, `POST /escalations/:id/call`, `POST /escalations/:id/action`, `POST /escalations/:id/close` |
| **F3** | **Night ICU Bed Crisis** | Emergency patient requires urgent ICU bed, but all ICU beds are occupied. | MOD reviews bed crisis view; identifies step-down candidate; messages intensivist; prioritizes cleaning; bed allocated. | `GET /beds/crisis`, `POST /beds/step-down-suggestion`, `POST /beds/:id/clean-priority` |
| **F4** | **Ambulance Diversion** | Critical diagnostic equipment (e.g. CT scanner) fails overnight. | MOD initiates ambulance diversion for trauma/head injury; ER desk and reception see active banner; diversion lifted when repaired. | `POST /diversion/start`, `GET /diversion/active`, `POST /diversion/:id/end` |
| **F5** | **Nurse Absent Out-of-Hours** | Night duty nurse calls in sick; ward staffing ratio breached. | MOD logs absence in roster; queries eligible replacement candidates via HR checks engine; assigns cover (or overrides with reason). | `POST /staffing/roster/:id/absent`, `GET /staffing/roster/:id/candidates`, `POST /staffing/roster/:id/replace` |
| **F6** | **Stuck Discharge** | Patient advised discharge waiting > 2 hours for insurance TPA clearance. | MOD checks stuck discharge tracker; calls insurance desk; if after-hours delay, approves credit discharge within limits. | `GET /discharges?stuckOnly=true`, `POST /discharges/:id/notify-owner`, `POST /approvals/:id/approve` |
| **F7** | **Night Refund / Discount** | Emergency patient attendant demands tariff discount/refund above cashier limit. | Cashier raises approval; MOD reviews justification; approves within limits or forwards to Admin if above ceiling. | `GET /approvals?status=pending`, `POST /approvals/:id/approve`, `POST /approvals/:id/forward` |
| **F8** | **Emergency Medicine Purchase** | Critical lifesaving medicine stock-out in inpatient pharmacy overnight. | Pharmacist raises emergency purchase; MOD approves within monetary limit; item procured from 24/7 external vendor. | `POST /approvals/emergency-purchase`, `GET /approvals/:id` |
| **F9** | **Patient Complaint** | Angry attendant reports long wait times and rude communication. | MOD meets attendant in person; logs complaint; assigns charge nurse for corrective action; resolves complaint; prints ack PDF. | `POST /complaints`, `POST /complaints/:id/action`, `POST /complaints/:id/resolve`, `GET /complaints/:id/acknowledgement` |
| **F10** | **Clinical Incident** | Patient sustains unobserved fall in ward bathroom. | Nurse reports incident; MOD conducts operational review; verifies doctor examination, patient safety, and family notification; hands to Quality. | `GET /incidents`, `POST /incidents/:id/review`, `POST /incidents/:id/handover-to-quality` |
| **F11** | **Patient Demise Overnight** | Code blue patient pronounced dead by treating doctor. | MOD supports grieving family; coordinates counselling room; checks MCCD and mortuary handover; evaluates indigent waiver request. | `GET /special/deaths`, `POST /special/deaths/:id/family-support`, `POST /approvals/:id/approve` |
| **F12** | **Medico-Legal Case (MLC)** | Road traffic accident patient admitted with major trauma. | MOD verifies MLC status; logs police station intimation; safe-keeps belongings; logs Investigating Officer (IO) visit. | `GET /special/mlc`, `PATCH /special/mlc/:id`, `POST /special/mlc/:id/police-visit` |
| **F13** | **VIP Patient Admission** | Dignitary admitted; media enquiries and crowds gathering. | MOD sets visitor access restrictions and hospital security cordons; operational view opened only with break-glass reason; media logs kept. | `GET /special/vip`, `POST /patients/:id/open`, `POST /special/vip/:id/arrangements`, `POST /special/media-enquiry` |
| **F14** | **Mass Casualty Disaster** | Multiple trauma casualties arriving simultaneously from highway accident. | MOD triggers Mass Casualty Mode: reception switches to bulk quick registration; surge beds opened; elective admissions held. | `POST /emergency-mode/start`, `GET /emergency-mode/active`, `POST /emergency-mode/:id/end` |
| **F15** | **Hospital Fire (Code Red)** | Smoke detected in electrical substation room. | MOD triggers Code Red; sends automated emergency alerts to fire team and management; records action timeline; creates incident report. | `POST /codes/start`, `POST /codes/:id/arrival`, `POST /codes/:id/action`, `POST /codes/:id/end` |
| **F16** | **Unclosed Cashier Counter** | Evening outpatient billing counter unclosed with cash variance. | MOD alerted via red dashboard item; contacts cashier; reviews cash difference explanation; approves variance sign-off within limits. | `GET /dashboard`, `POST /approvals/:id/approve`, `POST /log/note` |
| **F17** | **MOD Physical Inspection Round** | Scheduled 02:00 hospital walkthrough. | MOD completes checklists across ER, ICU, wards, and utilities; logs unsealed crash cart; system creates `round_issue` task for charge nurse. | `GET /rounds/checklist`, `POST /rounds/start`, `PUT /rounds/:roundNo/areas/:area`, `POST /rounds/:roundNo/end` |
| **F18** | **Shift Handover & Morning Summary** | Shift completion at 08:00. | System compiles auto-drafted handover; outgoing MOD adds notes and submits; incoming MOD acknowledges; morning summary PDF emailed to Admin. | `GET /handover/draft`, `POST /handover`, `POST /handover/:id/acknowledge`, `GET /summary/morning` |

---

## 8. Cross-Portal Touchpoints & Integration (PART J)

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                              CROSS-PORTAL INTEGRATION MAP                              │
├──────────────────────┬─────────────────────────────────────────────────────────────────┤
│ Portal Layer         │ MOD Interaction Touchpoints                                     │
├──────────────────────┼─────────────────────────────────────────────────────────────────┤
│ **Doctor / Clinical**│ Receives escalations for unacknowledged critical alerts/results;│
│                      │ Coordinates on-call consultant call-ins via published rota;     │
│                      │ Suggests step-downs (decision stays strictly with doctors);     │
│                      │ Never modifies clinical notes, orders, or prescriptions.        │
├──────────────────────┼─────────────────────────────────────────────────────────────────┤
│ **Nurse**            │ Monitors nurse-to-patient staffing ratios per ward;             │
│                      │ Handles overnight staff absences and temporary reassignments;   │
│                      │ Reviews ward-reported clinical incidents (falls, errors);       │
│                      │ Verifies mortuary transfer and body handover status.            │
├──────────────────────┼─────────────────────────────────────────────────────────────────┤
│ **Reception / Core** │ Monitors emergency triage wait queues and bed occupancy board;  │
│                      │ Exposes active ambulance diversion & mass casualty flags;       │
│                      │ Bed allocation remains with reception; MOD expedites cleaning;  │
│                      │ Tracks unclosed cashier counters and cash difference waivers.   │
├──────────────────────┼─────────────────────────────────────────────────────────────────┤
│ **HR Portal**        │ Leverages published `duty_roster` with `area_type = 'mod'`;     │
│                      │ Staffing replacements run through HR 11-rule validation engine; │
│                      │ Temporary moves shorten and re-publish linked roster rows;      │
│                      │ HR reviews out-of-hours staffing adjustments the next morning.  │
├──────────────────────┼─────────────────────────────────────────────────────────────────┤
│ **Accounts**         │ Resolves discharge bottlenecks awaiting payer/TPA approval;     │
│                      │ Approves credit discharges and compassion waivers within limits;│
│                      │ Forwards above-limit refund/discount requests to Hospital Admin.│
├──────────────────────┼─────────────────────────────────────────────────────────────────┤
│ **Diagnostics**      │ Tracks unacknowledged critical laboratory values and STAT delays;│
│ **(Lab/Radiology)**  │ Monitors analyzer and imaging scanner downtime (CT/MRI);        │
│                      │ Triggers ambulance diversion when critical modalities fail.     │
├──────────────────────┼─────────────────────────────────────────────────────────────────┤
│ **Pharmacy**         │ Approves out-of-hours emergency medicine purchases for stock-outs│
│                      │ Tracks pharmacy discharge medication return delays.             │
├──────────────────────┼─────────────────────────────────────────────────────────────────┤
│ **Hospital Admin**   │ Governs MOD limits, checklists, codes, and contact groups;      │
│                      │ Receives forwarded approvals exceeding MOD monetary limits;     │
│                      │ Receives automated 08:00 executive morning summary PDF.         │
├──────────────────────┼─────────────────────────────────────────────────────────────────┤
│ **IT Portal**        │ Displays active IT downtimes and system events on MOD dashboard;│
│                      │ Flags offline integration endpoints affecting patient flow.     │
└──────────────────────┴─────────────────────────────────────────────────────────────────┘
```

---

## 9. Automated Background Tasks (PART T6 & PART I)

All background jobs run in timezone `Asia/Kolkata`, are strictly idempotent, and write execution audit logs under user ID `'system'`:

1. **Every 1 Minute — Escalation Promotion & Fallback:**
   - Evaluates open clinical and operational alerts across the facility.
   - Promotes unacknowledged alerts to `manager_on_duty` level, setting `to_user_id`, `mod_level_at`, and `mod_shift_id`.
   - Sends in-app push and SMS/WhatsApp notifications.
   - Re-notifies the on-duty MOD if unacknowledged after `mod_escalation_renotify_minutes` (default 5 min).
   - Cascades unacknowledged alerts to `fallback_users` after `final_fallback_minutes` (default 15 min).
2. **Every 5 Minutes — Dashboard Red-Item Detection:**
   - Scans for terminal bed cleaning duration > threshold (default 45 min).
   - Scans for stuck discharge steps > threshold (default 30 min).
   - Scans for emergency triage wait times exceeding thresholds (Red: 0m, Yellow: 15m, Green: 60m).
   - Scans for unclosed cashier counters following shift change.
   - Dispatches de-duplicated red-alert notifications to the active MOD.
3. **Every 15 Minutes — Staffing Ratio & Coverage Gaps:**
   - Scans ward and critical care rosters for uncovered shifts and ratio breaches over the current shift and upcoming 2 hours.
   - Flags critical shortages on the MOD dashboard staffing card.
4. **Configured Round Times (`22:00`, `02:00`, `06:00`):**
   - Sends physical inspection round reminders to the MOD.
   - Flags missed rounds if inspection has not started within 30 minutes of scheduled time.
5. **Shift End — Handover Compilation & Timeout Alert:**
   - Pre-compiles the outgoing MOD handover draft aggregating open escalations, bed state, critical patients, and open complaints/incidents.
   - Triggers high-priority alerts to Medical Superintendent / Hospital Admin if the incoming MOD fails to acknowledge handover within `handover_ack_minutes` (default 30 min).
6. **Daily 08:00 — Executive Morning Summary:**
   - Aggregates overnight operational metrics (census, admissions, discharges, crisis bed releases, diversion duration, codes, complaints, deaths).
   - Generates executive morning summary PDF and emails it to configured administrative recipients.
