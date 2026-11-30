# Gap Analysis: IT Portal Backend

## 1. Executive Summary

This document establishes the comprehensive Gap Analysis for building the **IT Portal Backend (REST API)** within the existing multi-tenant SaaS Hospital Management System (HMS).

The existing backend platform currently comprises:
1. **Super Admin Platform (11 tables):** System governance, tenant hospitals, subscription plans, invoices, master items (ICD-10, drug schedules, tariff templates), global templates, support tickets, data imports, platform settings, password requests, and audit logs. It governs platform integrations (email server, SMS, WhatsApp, payment gateway, ABDM) and platform support tickets.
2. **Hospital Admin Portal (16 tables):** Tenant locations (branches, wards, rooms, counters, OT rooms, stores), clinical and administrative departments, hospital settings (counters, escalation matrices, clinical rules, pharmacy rules, numbering), roles, parties, price items, rules, approvals, coupons, compliance records, tasks, MRD entries, items, stock documents, stock movements, notifications, Subscription & Support (raise platform tickets, approve support access).
3. **Receptionist / Shared Core Layer (9 tables):** Patients, encounters, encounter locations, service orders, charges, bills, payments, cash ledgers, cash ledger entries.
4. **Doctor / Shared Clinical Layer (12 tables):** Clinical notes, diagnoses, allergies, medication orders, observations, surgeries, handovers, alerts, favourites, last viewed, access grants, duty roster.
5. **Nurse Portal Layer (5 tables):** Medication administrations, nurse assignments, patient devices, incidents, controlled drug register. Nurse makes hourly downtime printouts and supports downtime back-entry.
6. **Laboratory and Radiology Portals:** Lab specimens, lab results, QC runs, blood bank, analyser interface (`lab_interfaces`), imaging studies, PACS interface (`pacs`).
7. **Pharmacy Portal Layer (2 tables):** Dispensations, drug recalls, stock movements, OTC/walk-in billing, IPD ward medication supplies.
8. **Accounts Portal Layer (5 tables):** Payer cases, payer invoices, payments out, bank items, account closes.
9. **HR Portal Layer (7 tables):** Employees, job openings, candidates, leave requests, attendance (biometric/face machine imports), payroll runs, payslips. HR exit checklist contains `it_assets_returned`.
10. **Manager on Duty (MOD):** Shows IT downtime and exposes hospital-modes.

The **IT Portal** serves as the digital, hardware, integration, and operational continuity backbone of the hospital:
- Registers and tracks every hospital device and IT asset (computers, laptops, tablets, phones, label printers, wristband printers, receipt printers, laser printers, barcode scanners, queue screens, attendance machines, interface bridges, image server links, network devices).
- Governs print routing for **every portal and place** in the hospital (mapping print types: wristbands, sample labels, receipts, bills, prescriptions, discharge summaries, lab reports, radiology reports, admission forms, consent, ledgers, vouchers, payslips to mapped, default, and backup printers).
- Provides secure user access support (unlocking locked accounts, triggering temporary-password resets delivered directly to the user's registered phone/email, logging out sessions from compromised/lost devices, inspecting authentication audit logs, reporting access issues to Hospital Admin).
- Monitors real-time integration health across 8 core interfaces (lab analysers, PACS, attendance machines, SMS, WhatsApp, email, payment gateway, ABDM) without ever accessing patient clinical data.
- Rotates and manages cryptographically secure interface keys with graceful overlap periods and IP allow-lists.
- Operates the hospital IT Helpdesk ticketing system (handling tickets raised by staff across all portals via self-service `/api/v1/hospital/me/it/tickets` or directly by IT, with SLA timers, auto-escalation to MOD, and two-way escalation to platform support tickets).
- Manages planned and unplanned downtime lifecycles (broadcasting system-wide banners via `system-status`, notifying the MOD, coordinating nurse hourly downtime printouts, and controlling the post-recovery "back-entry window" for clinical and administrative portals).
- Executes IT shift handovers and generates comprehensive hardware, ticket, and integration operational reports.
- Enforces IT asset recovery for exiting staff, synchronizing directly with the HR exit checklist (`it_assets_returned`).

### Strict Architectural Invariants & Database Rules
1. **Strict 3-New-Table Rule (PART T3.2):** Exactly 3 new tables are introduced:
   - `devices`
   - `integration_events`
   - `downtime_events`
   Plus targeted, non-breaking schema modifications to existing tables (`tasks`, `support_tickets`, `hospital_settings`, `incidents`).
2. **Absolute Data Shielding (Rule 1, PART T2):** IT staff **never** read patient demographics, clinical notes, diagnoses, prescriptions, lab values, radiology reports, bills, tariffs, cash drawers, employee salaries, bank account numbers, or statutory identifiers. Route-level tests explicitly verify that IT tokens are forbidden from accessing clinical, billing, payroll, and role-configuration routes.
3. **Zero Knowledge of Passwords & Keys (Rule 2 & 5):** Temporary passwords generated during reset are dispatched via SMS/email directly to the user and never returned in API responses. Interface keys are displayed in plaintext **exactly once** upon creation/rotation, stored as one-way cryptographic hashes, and cannot be retrieved later.
4. **Physical Printing Abstraction (PART T1):** The backend does not drive physical printer hardware. It resolves the target printer queue/name and paper/label dimensions from hospital print-routing settings; client workstations print through the browser or local print agent.

---

## 2. Existing Infrastructure & Reusable Platform Assets

| Infrastructure Area | Existing Asset / Path | Reusable Capability for IT Portal |
|---|---|---|
| **Runtime & Language** | Node.js 20 LTS, Express 4, TypeScript Strict | Consistent runtime environment, strict typing, async/await error propagation. |
| **Database & ORM** | PostgreSQL 16, Prisma ORM 5.22 | Multi-tenant RLS, type-safe queries, relational integrity. |
| **Multi-Tenant Context** | `src/modules/hospital/common/tenantContext.ts` | Injects `req.hospitalId`, runs `withTenantSession()` injecting `app.hospital_id` and `app.user_id` into PostgreSQL session for RLS. |
| **Active Hospital Guard** | `src/modules/hospital/common/requireHospitalActive.ts` | IT routes (`/devices`, `/access`, `/downtime`) must remain accessible when a hospital is suspended to enable operational support. |
| **Authentication & Sessions** | `src/middleware/authenticate.ts`, `RefreshToken` model | Token verification, session tracking, and user session revocation (`logout-all`). |
| **Password Reset Services** | `src/modules/auth/`, `PasswordResetRequest` model | Reused for IT-initiated password resets; temporary passwords dispatched via user's registered communication channels. |
| **Role Authorization** | `src/modules/hospital/common/hospitalAuthorize.ts`, `src/config/roleTemplates.ts` | Role `it` with sub-roles `it_admin` and `it_helpdesk` already defined with module `it_management`. |
| **Branch Scoping** | `src/modules/hospital/common/branchScope.ts` | Scopes devices, tickets, and branch-specific downtime to user's assigned branch. |
| **Audit Logging** | `src/utils/audit.ts` (`audit_logs` table) | Audits device moves, status changes, unlocks, resets, session logouts, mapping edits, key rotations, downtime events. |
| **Atomic Numbering** | `src/modules/hospital/common/numbering.ts` | Sequence generation for tickets (`tasks`), and downtime numbers (`downtime_no`). |
| **Cryptography Utilities** | `src/utils/crypto.ts` | Cryptographic random generation, SHA-256 hashing, timing-safe equality comparison (`timingSafeEqual`). |
| **Notifications Service** | `src/modules/hospital/notifications/` | Real-time notifications for ticket SLA breaches, downtime banners, integration amber/red alerts, password resets. |
| **Platform Support Tickets** | `src/modules/support/support.service.ts` | Linking hospital IT tickets to platform `support_tickets` (`hospital_task_id`), propagating status updates back to IT. |
| **File Storage** | `src/middleware/upload.ts` (Multer + disk/S3 storage) | Storing device attachment documents, ticket screenshots, and generated report PDFs. |
| **Document Generation** | `exceljs`, `pdfkit` | Excel device import/export; PDF downtime summaries, reports, and test print pages. |
| **Task Engine** | `tasks` table (`src/modules/hospital/setup/tasks/`) | Extended to store IT tickets (`it_ticket`) and access requests (`access_request`) with category, device, thread, and resolution fields. |
| **Shift Handover Engine** | `handovers` table (`src/modules/hospital/doctor/handover.service.ts`) | Reused directly by extending `handovers_scope_check` to include `'it_shift'` and `'it'`, preserving shift continuity without new tables. |

---

## 3. Access Control & Strict Security Boundaries (PART T2)

### 3.1 Middleware Execution Pipeline
All IT portal endpoints follow the strict middleware chain:
```text
authenticate 
  -> tenantContext 
  -> requirePasswordChanged 
  -> requireHospitalActive (allows IT device/access/downtime support when suspended)
  -> itAuthorize(allowedSubRoles) [enforces moduleKey 'it_management' and sub-role it_admin vs it_helpdesk]
  -> branchScope 
  -> validate(schema) 
  -> controller
```

### 3.2 Sub-Role Capabilities Matrix
| Feature / Action | `it_admin` | `it_helpdesk` | Non-IT Staff (`/me/it`) | Hospital Admin |
|---|---|---|---|---|
| View IT Dashboard | Full | Full | None | Full |
| Device Register (view, search) | Full | Full | View place device | Full |
| Device Add, Move, Edit | Allowed | Single place | None | Allowed |
| Device Status (working, down, spare, lost) | Allowed | Allowed | None | Allowed |
| Device Repair & Retire | Allowed | None | None | Allowed |
| Device Import (Excel) | Allowed | None | None | Allowed |
| Print Mapping (view, resolve) | Full | Full | Read routing | Full |
| Print Mapping (edit rules, copy) | Full | Single place | None | Full |
| Test Print Execution | Allowed | Allowed | None | Allowed |
| User Access List & Summary | Whitelisted fields | Whitelisted fields | None | Full users |
| Account Unlock | Allowed (reason) | Allowed (reason) | None | Allowed |
| Password Reset (temporary) | Allowed (reason) | Allowed (reason) | None | Allowed |
| Logout All Sessions | Allowed (reason) | Allowed (reason) | None | Allowed |
| Access Request to Admin | Create | Create | None | Resolve |
| Security Watch Dashboard | Full | Read-only | None | Full |
| Integration Health Dashboard | Full | Read-only | None | Full |
| Integration Key Rotation | Allowed | Forbidden | None | Forbidden |
| Allowed IPs Configuration | Allowed | Forbidden | None | Forbidden |
| Retry Integration Event | Allowed | Forbidden | None | Forbidden |
| IT Tickets Queue (view, filter) | All | All | Own tickets | All |
| IT Ticket Raise | Allowed | Allowed | Allowed (`/me/it`) | Allowed |
| IT Ticket Assign, Comment, Status | Allowed | Allowed | Comment on own | Allowed |
| Link Device to Ticket | Allowed | Allowed | Auto/select | Allowed |
| Escalate to Platform Support | Allowed | Forbidden | None | Allowed |
| Resolve / Close Ticket | Allowed | Allowed | Confirm resolved | Allowed |
| Downtime Declare / Schedule | Allowed | Forbidden | None | View banner |
| Downtime Start / End | Allowed | Forbidden | None | View banner |
| Downtime Notes / Timeline | Allowed | Allowed | None | Allowed |
| Back-Entry Window Control | Allowed | Forbidden | Back-entry writes | View banner |
| Handover Draft / Post / Ack | Allowed | Allowed | None | Read-only |
| Reports Generation & Export | Full | Read-only | None | Full |
| IT Settings Configuration | Full | Forbidden | None | Full |

### 3.3 Strict Data Whitelisting (Rule 1)
- **User List Whitelist:** When IT queries `GET /api/v1/hospital/it/users`, the response contains strictly:
  `{ id, name, employeeCode, role, subRole, department: { id, name }, branch: { id, name }, status, lastLoginAt, locked: boolean, activeSessionsCount: number }`.
  Field projections completely omit: `passwordHash`, `tempPasswordHash`, `profile.clinical`, bank details, statutory IDs, salary, personal documents.
- **Integration Events Whitelist:** Contains only telemetry: `id, integration, source_code, event, ok, error_code, error_text, reference, retryable, occurred_at`. No patient names, UHIDs, clinical observations, or monetary values.
- **Route-Level Prohibitions:** IT tokens attempting to call `/api/v1/hospital/clinical/*`, `/doctor/*`, `/nurse/*`, `/billing/*`, `/accounts/*`, `/hr/payroll/*`, `/roles` or modifying user roles/departments receive immediate HTTP 403 `FORBIDDEN_FOR_IT`.

---

## 4. Module-by-Module Gap Analysis (Modules 1 - 9)

### Module 1: Dashboard (`/dashboard`, `/updates?since=`)
- **Current State:** Hospital Admin, Doctor, Nurse, Accounts have role dashboards. No IT dashboard exists.
- **Required Capabilities:**
  - Real-time metric cards: devices down/in repair (by area), printers with errors, open tickets (by priority, oldest first), tickets waiting on platform, locked accounts, integrations with failures in last hour, undelivered notifications (SMS/WhatsApp/email) today, warranties expiring in 30 days, downtime status (none/active/back-entry), devices to collect from exiting staff.
  - Quick action shortcuts: New ticket, Unlock user, Test printer, Declare downtime.
  - Streaming/Polling updates via `GET /updates?since=timestamp`.
- **Implementation Gap:** Create `src/modules/hospital/it/dashboard/` with service aggregating view queries across `devices`, `tasks`, `integration_events`, `downtime_events`, `users`, and `employees`.

### Module 2: Devices & Assets (`/devices`)
- **Current State:** No hardware asset register exists. `locations` exists for places, `employees` exists for staff.
- **Required Capabilities:**
  - Full hardware catalog: `asset_tag`, `device_type` (15 types), `make`, `model`, `serial_no`, `name` (system print queue name), `location_id`, `issued_to`, `status` (`working`, `down`, `in_repair`, `spare`, `lost`, `retired`), `status_reason`, `capabilities` (JSON: paper sizes, label dimensions, colour), `interface_code`, `warranty` (vendor, contract no, type, expiry), `purchase_date`, `repairs` array, `documents` array, `history` log.
  - Single creation and bulk Excel import with dry-run validation and batch confirmation.
  - Device actions: Move location, Issue to staff / Return, Change status (working/down/spare/lost - lost triggers optional incident and MOD alert), Send to repair / Return from repair, Retire (immutable record, never deleted), Attach documents.
  - HR Exit Integration: `GET /devices/exit-collections` identifies leaving employees holding issued devices. `POST /devices/exit-collections/:employeeId/complete` confirms return and sets `employees.exit.checklist.it_assets_returned = true`.
- **Implementation Gap:** Build `src/modules/hospital/it/devices/` including Excel parsing with `exceljs`, incident linkage, and HR checklist synchronization.

### Module 3: Printer & Device Mapping (`/mapping`)
- **Current State:** `hospital_settings.print` stores general print template options (margins, headers), but no place-to-printer resolution engine exists.
- **Required Capabilities:**
  - Place-specific mapping stored in `hospital_settings.it.print_routing`:
    `places[locationId] = { default_printer_id, backup_printer_id, by_type: { [printType]: { device_id, paper_size, label_size } } }`.
  - Resolution hierarchy:
    1. Place mapping for specific `printType` (if assigned and printer status is `working`).
    2. Place `backup_printer_id` (if mapped printer is down/in_repair, and backup is `working`).
    3. Place `default_printer_id` (if backup down or unmapped, provided it supports the required paper/label size).
    4. Fallback to `{ method: 'browser' }` (client browser print dialog).
  - Bulk copy mapping from one location to multiple target locations (e.g. copying Ward 1 setup to all wards).
  - Test print generator: generates PDF test page stamped with timestamp, target printer name, location, and user details.
  - Shared core export: `resolvePrinter(locationId, printType)` used by every portal.
- **Implementation Gap:** Build `src/modules/hospital/it/mapping/` and shared service `src/modules/hospital/core/print-routing.core.ts`.

### Module 4: User Access Support (`/users`, `/security-watch`)
- **Current State:** Hospital Admin manages user roles and creation. No IT support portal exists for password reset, account unlock, or session termination.
- **Required Capabilities:**
  - Whitelisted user list and summary with lock status and active session count.
  - Account Unlock: resets `failed_login_count = 0` and `locked_until = null`. Requires business reason, logs audit event, dispatches notification to user.
  - Temporary Password Reset: generates secure random temporary password, sets `must_change_password = true`, dispatches credential via email/SMS. API response returns only `{ sentTo: maskedEmailOrPhone }`. IT never sees the password.
  - Logout All Sessions: revokes all active `refresh_tokens` for the user. Requires reason.
  - Access Request to Admin: creates `tasks` of type `access_request` assigned to Hospital Admin when user needs role/permission change.
  - Security Watch: aggregates `audit_logs` auth events (failed logins, lockouts, logins during unusual hours or outside allowed networks). Flags suspicious activity for IT action.
- **Implementation Gap:** Build `src/modules/hospital/it/access/` consuming `audit_logs`, `users`, and `refresh_tokens`.

### Module 5: Integration Health & Interface Keys (`/integrations`)
- **Current State:** Lab interface checks dummy hardcoded key. Radiology PACS checks `hospital_settings.pacs`. HR attendance has dummy webhook key. No unified health telemetry or key lifecycle exists.
- **Required Capabilities:**
  - Live Health Board: evaluates 8 integrations (`lab_analyser`, `pacs`, `attendance`, `sms`, `whatsapp`, `email`, `payment_gateway`, `abdm`).
  - Status Determination:
    - **Green:** Healthy, messages received within `expected_interval_min`.
    - **Amber:** Minor latency or failures $\ge$ `amber_failures` in window.
    - **Red:** No message within threshold or failures $\ge$ `red_failures`.
  - Integration Events Telemetry: `integration_events` table stores lightweight telemetry (source, event type, ok, error code, reference).
  - Retries: allows resending failed notifications (SMS/WhatsApp/email) and re-checking pending payment gateway verifications.
  - Interface Key Lifecycle (`interface-keys` core service):
    - Generates 32-byte cryptographic keys.
    - Stores SHA-256 hash and `key_last4`.
    - Rotates key: moves active hash to `previous_key_hash` with `previous_valid_until = now() + overlapMinutes`.
    - Enforces IP allow-list.
    - Timing-safe hash verification.
    - Returns plain key **exactly once** in response.
  - Platform Ticket Pre-Fill: creates `support_tickets` pre-populated with integration error diagnostics.
- **Implementation Gap:** Build `src/modules/hospital/it/integrations/`, `src/modules/hospital/core/integration-events.core.ts`, and `src/modules/hospital/core/interface-keys.core.ts`.

### Module 6: IT Tickets (`/tickets`, `/me/it/tickets`)
- **Current State:** `tasks` table exists for nursing/general clinical tasks, but lacks IT ticket categories, threads, device links, SLA timers, and platform escalation.
- **Required Capabilities:**
  - Self-service endpoint `/api/v1/hospital/me/it/tickets` for all hospital staff. Auto-populates reporter, location, device if known.
  - IT management queue with filters: `status`, `priority`, `category`, `assigned`, `location`.
  - Priority derivation: patient-care locations (ICU, Emergency, OT, Pharmacy) marked urgent automatically if impacting care.
  - SLA computation: `response_due_at` calculated from `hospital_settings.it.ticket_targets`.
  - Threaded conversation: `thread` JSONB array supporting internal vs visible-to-raiser comments and attachments.
  - Device linking: linking a device to a ticket with option to auto-mark device as `down`.
  - Platform Ticket Escalation: creates linked platform `support_ticket` (`platform_ticket_id` / `hospital_task_id`), sets status `waiting_platform`. Status changes on platform ticket propagate back to IT ticket.
  - Resolution & Auto-Close: sets `resolved_at`, `resolution`, and `auto_close_at`. Confirmation by raiser closes ticket; daily cron auto-closes past grace period.
- **Implementation Gap:** Build `src/modules/hospital/it/tickets/` and self-service routes `src/modules/hospital/it/tickets/selfService.routes.ts`.

### Module 7: Downtime Management (`/downtime`)
- **Current State:** Portals have no system-wide downtime coordination. Nurse portal has placeholders for offline charts.
- **Required Capabilities:**
  - Planned Downtime: schedule future maintenance, notify staff in advance, auto-activate at `scheduled_start`.
  - Unplanned Downtime: declare immediate outage (`internet`, `power`, `network`, `platform`, `maintenance`, `device`, `other`).
  - Active Downtime Governance:
    - Unique partial index ensures only one open downtime per hospital/branch.
    - Broadcasts system banner via shared `GET /api/v1/hospital/core/system-status`.
    - Alerts Manager on Duty (MOD) immediately.
    - Provides verified list of latest hourly downtime printouts per ward (from Nurse portal storage) with file age verification.
    - Timeline log for incident updates.
  - Downtime Recovery & Back-Entry Window:
    - Ending downtime transitions status to `back_entry` with `back_entry_until = ended_at + back_entry_hours`.
    - Shared helper `isBackEntryPermitted(hospitalId, areaId, performedAt)` validates that retrospective entries in doctor, nurse, lab, pharmacy are flagged `downtime_entry = true` only during this window.
    - Manual or automated closure of back-entry window tallies summary counts of back-entered records across tables and generates PDF downtime summary.
  - Downtime Readiness Checklist: periodic audit of ward paper forms, backup power, and printout freshness.
- **Implementation Gap:** Build `src/modules/hospital/it/downtime/` and shared core service `src/modules/hospital/core/system-status.core.ts`.

### Module 8: Handover (`/handover`)
- **Current State:** Clinical doctor/nurse handovers exist (`Handover` model). IT shift continuity has no dedicated support.
- **Required Capabilities:**
  - Auto-drafting handover summary: open urgent/high tickets, devices down/in repair, integrations in red/amber state, active/back-entry downtime status, pending platform escalations.
  - Submission by outgoing IT staff using the shared `handovers` table (`scope: 'it_shift'`).
  - Formal acknowledgment by incoming IT staff (enforcing self-acknowledgment protection: sender cannot acknowledge own handover).
  - Escalation alert to `it_admin` and MOD if handover remains unacknowledged after shift grace period (evaluated every 10 min).
- **Implementation Gap:** Build `src/modules/hospital/it/handover/` utilizing the existing `handovers` table (`scope: 'it_shift'`), satisfying the 3-new-table database rule.

### Module 9: Reports & Settings (`/reports`, `/settings`)
- **Current State:** Platform reports cover clinical and revenue metrics.
- **Required Capabilities:**
  - Reports:
    - Tickets report (by category, area, priority, response & resolution SLA compliance, repeat device failures).
    - Devices report (by type, location, status, age, warranty/AMC expiry).
    - Printer issues & volume report.
    - Integration uptime and failure analysis.
    - Message delivery report (SMS, WhatsApp, email delivery rates & costs).
    - Login support & security watch report (unlocks, resets, lockouts).
    - Downtime report (frequency, MTTR, back-entry volumes).
    - Assets issued & exit recovery report.
  - Settings: Manage `hospital_settings.it` section (SLA targets, health thresholds, downtime back-entry hours, security watch thresholds, event retention).
- **Implementation Gap:** Build `src/modules/hospital/it/reports/` and `src/modules/hospital/it/settings/`.

---

## 5. End-to-End IT Flows Gap Analysis (Flows F1 - F14)

| Flow Code | Flow Description | Participating Modules & Entities | Key Operations & Invariants | Gap in Existing Codebase |
|---|---|---|---|---|
| **F1** | New Counter Setup | `locations`, `devices`, `hospital_settings.it` | Admin creates counter -> IT registers PC, scanner, receipt printer -> maps print routing -> test print succeeds -> counter operational. | Missing device registration, mapping UI/API, test print generator. |
| **F2** | Printer Failure & Backup Routing | `tasks`, `devices`, `print-routing` | Wristband printer fails -> ticket raised -> IT marks device `down` -> `resolvePrinter` dynamically diverts jobs to backup printer -> repair completed -> device restored to `working` -> ticket resolved. | Missing printer status hook in print resolution; print-routing core service missing. |
| **F3** | Locked Account Support | `users`, `audit_logs`, `notifications` | User locked after failed logins -> IT receives call -> verifies identity -> unlocks user (`failed_login_count=0`, `locked_until=null`) with mandatory reason -> user notified. | Missing dedicated IT unlock controller with whitelisted payload and audit enforcement. |
| **F4** | Forgotten Password Reset | `users`, `PasswordResetRequest`, SMS/Email | User requests reset -> IT triggers reset with reason -> temporary password sent to registered email/mobile -> `mustChangePassword=true` enforced -> IT never sees password. | Missing IT-initiated reset endpoint that reuses forgot-password logic without password disclosure. |
| **F5** | Lost Tablet & Security Protocol | `devices`, `refresh_tokens`, `incidents`, MOD | Tablet reported missing -> IT revokes all user sessions on device -> marks device `lost` -> triggers `device_loss` incident -> MOD alerted. | Missing session purge by user, device status transition to `lost`, incident generation. |
| **F6** | Lab Analyser Health Diagnostics | `integration_events`, `lab_interfaces` | Analyser silent > 30 min -> health status turns RED -> IT alerts bridge tech -> issue resolved -> messages resume -> status recovers to GREEN. | Missing health calculation engine, telemetry recording in lab controller. |
| **F7** | Interface Key Rotation | `hospital_settings`, `interface-keys` | Key rotation initiated -> new 32-byte key generated -> plaintext returned ONCE -> old key valid for configured overlap (e.g. 60m) -> timing-safe verification. | Missing key rotation service, overlap validation logic, plain-key one-time return. |
| **F8** | SMS Gateway Delivery Failure | `integration_events`, `support_tickets` | High SMS delivery failures -> health turns AMBER/RED -> IT investigates credit exhaustion -> escalates to platform support ticket. | Missing notification webhook telemetry logging and platform ticket pre-fill. |
| **F9** | Unplanned Internet Outage & Downtime | `downtime_events`, `system-status`, MOD | Outage strikes -> IT declares downtime -> system-status banner active -> MOD alerted -> nurse uses hourly printouts -> connectivity restored -> back-entry window opened -> records entered -> window closed. | Missing `downtime_events` table, system-status service, back-entry verification helper. |
| **F10** | Planned System Maintenance | `downtime_events`, `system-status` | IT schedules maintenance for Sunday 02:00 -> advance banners broadcast -> scheduled job auto-starts downtime -> maintenance completes -> downtime closed. | Missing scheduled downtime start job and advance notice banner logic. |
| **F11** | Software Bug Escalation | `tasks`, `support_tickets` | Staff reports calculation error -> IT ticket raised -> IT escalates to platform support -> `support_ticket` created with `hospital_task_id` -> platform fix deployed -> IT ticket auto-updated. | Missing two-way linkage between hospital tasks and platform support tickets. |
| **F12** | Staff Exit Hardware Collection | `devices`, `employees.exit` | HR registers resignation -> IT exit-collections shows pending laptop -> IT collects asset -> marks returned -> updates `employees.exit.checklist.it_assets_returned`. | Missing exit-collections query and HR checklist mutation. |
| **F13** | Warranty & AMC Expiry Tracking | `devices`, `notifications`, Admin | Maintenance contract expiring in 30 days -> scheduled job flags device -> IT admin and Hospital Admin notified for renewal. | Missing warranty monitoring scheduled job. |
| **F14** | IT Shift Handover | `Handover`, MOD, Notifications | Shift concludes -> outgoing tech drafts handover -> incoming tech acknowledges -> unacknowledged handover escalates to IT admin then MOD. | Missing IT-specific handover draft aggregation and acknowledgment tracker. |

---

## 6. Functional Rules & Invariants (Rules G1 - G10, C1 - C6)

1. **Rule G1 (Zero Clinical/Financial Visibility):** IT role permissions strictly exclude patient, clinical, billing, and salary tables. The user list returns strictly whitelisted administrative properties.
2. **Rule G2 (Zero Password Visibility):** Password reset endpoints trigger out-of-band delivery to the user's registered phone/email. The plaintext password is never rendered, logged, or returned via the API.
3. **Rule G3 (Mandatory Audit with Justification):** Account unlocks, password resets, and session terminations require a non-empty `reason` parameter and are recorded in `audit_logs`.
4. **Rule G4 (Dynamic Print Routing Resolution):** Print requests resolve in exact order: Place Type Mapping -> Place Backup (if mapped printer is `down`) -> Place Default (if capable) -> Browser Print.
5. **Rule G5 (Secure Key Lifecycle & Overlap):** Interface keys are revealed once upon generation, hashed at rest, verified with constant-time comparison, and accept previous keys only during the designated overlap window.
6. **Rule G6 (Automated Integration Telemetry):** Zero messages within the expected window or failure counts exceeding thresholds transition health to Amber or Red, generating immediate IT notifications.
7. **Rule G7 (Downtime Governance & Back-Entry Window):** Active downtime manifests across all portals via `system-status` banners. Post-recovery, entries marked `downtime_entry = true` are valid only if executed within the active back-entry window and performed within the downtime interval.
8. **Rule G8 (Platform Ticket Linkage):** Escalated tickets maintain two-way UUID linkages (`hospital_task_id` $\leftrightarrow$ `platform_ticket_id`). IT staff do not receive patient data access through platform tickets.
9. **Rule G9 (Asset Immutability & Exit Clearance):** Devices are never hard-deleted; they transition to `retired` or `lost`. Exiting personnel cannot clear HR IT checklist until all assigned devices are marked returned.
10. **Rule G10 (Comprehensive Action Auditing):** Every administrative mutation by IT is written to `audit_logs` with actor, timestamp, tenant context, and state diff.

---

## 7. Background Scheduled Jobs Analysis (PART T6 / PART I)

The IT portal requires 10 distinct scheduled jobs running in `Asia/Kolkata` timezone via `node-cron`:

| Cadence | Job Name | Action & Escalation Path |
|---|---|---|
| **Every 5 min (`*/5 * * * *`)** | `evaluateIntegrationHealth` | Evaluates message recency and error counts per integration. Triggers alerts on Amber/Red status transitions; notifies on recovery to Green. |
| **Every 1 min (`* * * * *`)** | `manageDowntimeLifecycle` | Starts planned downtimes reaching `scheduled_start`. Automatically closes back-entry windows reaching `back_entry_until` and compiles summary counts. |
| **Every 5 min (`*/5 * * * *`)** | `evaluateTicketSlas` | Evaluates response and resolution SLAs. Escalates breached tickets to assignee, then `it_admin`. Escalates unassigned urgent tickets in patient-care areas to MOD. |
| **Hourly (`0 * * * *`)** | `verifyDowntimePrintouts` | Verifies existence and timestamp of hourly ward downtime files generated by the nurse portal. Alerts IT if any ward's file exceeds `printout_max_age_min` (60 min). |
| **Daily 00:00 midnight (`0 0 * * *`)** | `autoCloseResolvedTickets` | Automatically closes tickets in `resolved` status whose `auto_close_at` has passed. |
| **Daily 06:00 (`0 6 * * *`)** | `trackWarrantiesAndRepairs` | Alerts `it_admin` and Hospital Admin for warranties/AMCs expiring in 30 and 7 days. Flags devices in `in_repair` status past `expected_back`. |
| **Every 15 min (`*/15 * * * *`)** | `evaluateSecurityWatch` | Scans `audit_logs` for failed logins exceeding thresholds, unauthorized IPs, or unusual hours. Alerts IT. |
| **Weekly Sun 02:00 (`0 2 * * 0`)**| `archiveIntegrationEvents` | Rolls older `integration_events` exceeding retention days into aggregated `daily_summary` rows, then purges granular logs. |
| **Configured offsets**| `plannedDowntimeReminders`| Sends advance reminder notifications to staff at configured intervals (e.g. 24h, 1h) prior to planned maintenance. |
| **Every 10 min (`*/10 * * * *`)** | `monitorHandoverStatus` | Pre-fills handover draft. If unacknowledged within 30 minutes of shift end, alerts `it_admin`, then MOD. |

All jobs must be strictly idempotent and record system actions in `audit_logs` under user role `system`.

---

## 8. Implementation Roadmap (Phases 0 - 8 matching PART T8)

- **Phase 0:** Read codebase and schema; produce comprehensive `docs/GAP_ANALYSIS_IT.md`, `docs/DATA_MODEL_IT.md`, and `docs/ASSUMPTIONS_IT.md`. Wait for approval.
- **Phase 1:** Migrations (`tasks`, `support_tickets`, `hospital_settings`, `incidents`, and exactly 3 new tables: `devices`, `integration_events`, `downtime_events`), RLS policies, analytical views, sub-role authorization, field whitelisting, and shared core services skeleton (`print-routing`, `integration-events`, `system-status`, `interface-keys`).
- **Phase 2:** Devices & Assets register, Excel import/export, lifecycle transitions (move, issue/return, status, repair, retire), HR exit collection synchronization, and Printer & Device Mapping with test page generator.
- **Phase 3:** User Access Support (whitelisted user catalog, account unlock, secure temporary-password reset, session revocation, login history, access requests to Admin, and Security Watch).
- **Phase 4:** Integration health board, event telemetry recording across lab, PACS, attendance, notifications, payments, and ABDM; retry engine; interface key rotation with overlap and IP filtering.
- **Phase 5:** IT Tickets engine (staff self-service `/me/it/tickets`, IT queue, assignment, threads, status workflow, device linking, platform escalation, and SLA tracking).
- **Phase 6:** Downtime lifecycle (planned scheduling, unplanned declaration, system-status banner broadcasting, MOD alert, printouts check, back-entry window validator, closure summary) and Handover engine.
- **Phase 7:** IT Dashboard, Reports engine, Settings management, and the 10 scheduled cron jobs.
- **Phase 8:** Full test suite (unit, integration, permission boundaries, concurrency, and security tests), OpenAPI documentation, and final delivery checklist.
