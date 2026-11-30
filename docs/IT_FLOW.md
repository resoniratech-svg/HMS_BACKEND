# Hospital IT Portal – Operational Flows & System Architecture

## 1. System Overview & Architecture

The **Hospital IT Portal** is a high-availability, multi-tenant administrative and operations module designed for hospital IT engineers, system administrators, and helpdesk technicians. It operates in the same codebase (Node.js 20 LTS + Express + TypeScript + PostgreSQL + Prisma) and database as the Super Admin, Hospital Admin, Clinical (Doctor, Nurse, MOD), Diagnostic (Laboratory, Radiology), and Operations (Pharmacy, Accounts, HR, Reception) portals.

### Multi-Tenant Isolation & Security Rules
1. **Row-Level Tenant Scoping:** Every query enforces `hospital_id` tenancy. Branch scoping (`branch_id`) is strictly observed for hardware and user management.
2. **Data Shielding (Strict Rule 1):** The IT portal strictly isolates technical operations from clinical, billing, and salary records:
   - IT endpoints **never** read patient demographics, clinical notes, diagnosis codes, prescriptions, bills, tariffs, or salary details.
   - User listings for IT return strictly administrative and authentication metadata: name, employee code, role, sub-role, department, branch, status, locked status, failed login count, and last login timestamp.
   - User credential resets trigger out-of-band delivery (email / SMS) directly to the employee; temporary passwords and unhashed secrets are **never** returned across the API or readable by IT staff.
   - Interface keys (Lab, PACS, HR attendance) are generated cryptographically, returned in plaintext exactly once in the creation/rotation response, and stored strictly as SHA-256 hashes.
3. **Database Footprint Invariant:** Exactly **3 new tables** are introduced:
   - `devices`: Central register of computing assets, peripherals, and clinical interface hardware.
   - `integration_events`: Structured telemetry and event ledger for interface bridges.
   - `downtime_events`: Outage lifecycle registry, timeline logs, and retroactive back-entry window controller.
   All other functionality reuses existing tables (`tasks`, `support_tickets`, `hospital_settings`, `handovers`, `incidents`, `users`, `audit_logs`).

---

## 2. Personas & Access Control

Access control uses the standardized pipeline:
`authenticate -> tenantContext -> requirePasswordChanged -> requireHospitalActive -> itAuthorize() -> branchScope -> validate -> controller`

### Roles & Responsibilities

| Role / Sub-Role | Key Capabilities | Prohibited Operations |
|---|---|---|
| **`it_admin`** | Full IT authority: Device registry, mapping configuration, interface key generation & rotation, IP CIDR filtering, downtime declaration & back-entry closure, platform support ticket escalation, hospital IT settings, and operational reporting. | Cannot alter user roles, sub-roles, permissions, billing, or salary. Cannot read patient clinical records. |
| **`it_helpdesk`** | Helpdesk queue: Manage IT tickets, user unlock, temporary password reset (out-of-band), revoke active sessions (log-out all), view authentication audit logs, toggle device operational status, send test prints, add downtime timeline notes, and draft shift handovers. | Cannot rotate interface keys, cannot schedule/declare downtimes, cannot escalate to platform support, cannot modify global hospital IT settings, cannot generate executive reports. |
| **Hospital Staff (Doctor, Nurse, MOD, Pharmacy, Lab, Reception)** | Self-Service IT Portal (`/api/v1/hospital/me/it/tickets`): Submit IT tickets, check status, view technician thread messages marked visible to raiser, add raiser replies. | Cannot view other staff tickets, devices, or access management queues. |
| **MOD (Medical Officer of Day)** | Subscribes to real-time `system-status` banners during active downtimes and back-entry windows; synchronized with MOD hospital emergency modes. | Cannot access raw IT queues without explicit IT credentials. |
| **HR Executive** | Coordinates onboarding device allocation and exit clearance verification (`it_assets_returned`). | Cannot bypass IT asset return signoff. |

---

## 3. Operational Flows (F1 – F14)

### Flow F1: Operational Dashboard & Real-Time Polling
- **Endpoint:** `GET /api/v1/hospital/it/dashboard` and `GET /api/v1/hospital/it/dashboard/updates?since=` (alias `GET /api/v1/hospital/it/updates`)
- **Workflow:**
  1. The IT portal UI loads the operational dashboard card metrics:
     - `devicesDown`: Count of offline / in-repair hardware.
     - `printersInError`: Count of label/wristband/receipt/laser printers in fault state.
     - `openTickets`: Tickets grouped by priority (`urgent`, `high`, `normal`, `low`, `total`).
     - `ticketsWaitingOnPlatform`: Escalated tickets pending SaaS platform resolution.
     - `lockedAccounts`: Users currently locked due to failed login attempts.
     - `failedLoginsLastHour`: Brute-force / authentication failures in the last 60 minutes.
     - `integrationFailuresLastHour`: Telemetry failure events in the last 60 minutes.
     - `warrantiesExpiringIn30Days`: Assets whose vendor warranty expires within 30 days.
     - `activeDowntime`: Current active outage or retroactive back-entry window.
     - `activeShiftHandover`: Pending IT shift handover awaiting acknowledgment.
  2. The browser initiates high-frequency delta polling via `GET /updates?since=<timestamp>`.
  3. The server checks task updates, device updates, integration failures, and downtime events, returning lightweight boolean flags and updated tallies.

### Flow F2: Device & Asset Lifecycle Management
- **Endpoint:** `/api/v1/hospital/it/devices`
- **Workflow:**
  1. **Registration:** Technicians register computing assets, printers, scanners, and interface bridges with asset tags, serial numbers, make/model, device types, locations, and capabilities.
  2. **Bulk Import:** Batch upload via Excel (`.xlsx`) validating required columns and creating devices in bulk.
  3. **Relocation:** Moving a device updates `location_id` and appends an entry to the immutable JSON `history` array.
  4. **Status Transitions:** Transitions between `working`, `offline`, `in_repair`, and `retired`. Moving to `in_repair` captures vendor, expected return date, and repair ticket notes in JSON `repairs`.
  5. **Documentation:** Attaching purchase invoices, warranty cards, and calibration certificates via Multer to secure S3 storage.

### Flow F3: Physical Custody & HR Exit Asset Collection
- **Endpoint:** `/api/v1/hospital/it/devices/:id/issue` and `/return`
- **Workflow:**
  1. Devices (laptops, barcode scanners, tablets) are issued to staff employees (`issuedTo`), capturing employee code, department, and issue timestamp.
  2. When an employee returns hardware, IT marks the device returned, recording inspection condition and return timestamp.
  3. **HR Exit Coordination:** When an employee resigns, the HR module creates an exit checklist item `it_assets_returned`. IT checks `/devices/exit-collections/:employeeId`. When all issued devices are returned, IT flags `it_assets_returned: true`, unblocking HR final settlement.

### Flow F4: Shared Printer & Device Mapping
- **Endpoints:**
  - IT configuration: `/api/v1/hospital/it/mapping/places`
  - Core resolution: `/api/v1/hospital/core/print-routing`
  - Test print: `/api/v1/hospital/it/mapping/test-print`
- **Workflow:**
  1. `it_admin` configures default and backup printers for each hospital location (OPD desk, triage, billing counter, lab collection, inpatient ward) and maps document types (`wristband`, `sample_label`, `receipt`, `bill`, `prescription`, `discharge_summary`, `lab_report`, `radiology_report`, `payslip`, `generic`).
  2. The configuration is stored in `hospital_settings` under section `it`, key `print_routing`.
  3. **Runtime Resolution:** When any clinical or administrative portal requests a document print, the shared core service `resolvePrinter(hospitalId, locationId, printType)` evaluates:
     - Specific `by_type` printer for the given location.
     - Fallback to location's `default_printer_id`.
     - Fallback to location's `backup_printer_id` if primary is offline.
     - Fallback to nearest department/branch printer.
  4. The document payload (PDF / label ZPL) is returned alongside target printer metadata (device name, network queue, paper size, label dimensions). The client prints via browser dialog or local print agent.
  5. IT can trigger test print documents via `POST /mapping/test-print` to verify queue connectivity and formatting.

### Flow F5: User Access Support
- **Endpoints:** `/api/v1/hospital/it/users`
- **Workflow:**
  1. Helpdesk searches user accounts by name, employee code, role, department, or lock status.
  2. **Account Unlock:** Clears `failed_login_count` and `locked_until`, writes audit log entry, and emits an in-app notification.
  3. **Temporary Password Reset:** Generates a secure temporary password. Hashes and stores the temporary credential. Dispatches the temporary password **out-of-band** to the user's verified email or mobile. The API response returns masked contact information (`j***n@hospital.com`, `******1234`), never exposing the password.
  4. **Session Revocation (Log Out All):** Revokes all active JWT refresh tokens in `refresh_tokens`, forcing re-authentication across all mobile and workstation sessions. Requires a documented support reason.
  5. **Authentication History:** Inspects `audit_logs` filtering for authentication events (`auth.login`, `auth.login_failed`, `auth.lockout`, `auth.logout`), providing timestamps, client IP addresses, and user-agent strings.

### Flow F6: Security Watch Threat Monitoring
- **Endpoint:** `/api/v1/hospital/it/security-watch`
- **Workflow:**
  1. Security Watch scans audit logs over rolling time windows (default 15 minutes).
  2. Identifies:
     - Brute-force attacks against individual user accounts (`failed_logins_per_user >= 5`).
     - Distributed password spraying or IP-based brute force (`failed_logins_per_ip >= 15`).
     - Logins during unusual hours (default 22:00 to 06:00 IST).
     - Logins from IP addresses outside configured allowed subnets.
  3. Aggregates actionable alerts, flags locked accounts, and triggers automated in-app alerts to IT administrators.

### Flow F7: Staff Self-Service IT Support
- **Endpoint:** `/api/v1/hospital/me/it/tickets`
- **Workflow:**
  1. Any logged-in hospital employee accesses the self-service ticket endpoint to raise hardware, software, network, printer, or login issues.
  2. Patient-care areas (ICU, OT, Emergency) automatically default to `urgent` priority based on `hospital_settings.it.patient_care_location_ids`.
  3. Raisers view ticket progress (`open`, `assigned`, `waiting_user`, `waiting_vendor`, `waiting_platform`, `resolved`, `closed`).
  4. Raisers communicate through the message thread, viewing messages marked `visible_to_raiser: true` and appending raiser responses.

### Flow F8: IT Ticket Queue & SLA Management
- **Endpoint:** `/api/v1/hospital/it/tickets`
- **Workflow:**
  1. Tickets arrive in the central IT queue categorized by device, category, priority, and location.
  2. Target response and resolution times (`response_due_at`, `resolved_at`) are calculated dynamically from `hospital_settings.it.ticket_targets` (e.g. Urgent: 15 min response, 120 min resolution).
  3. Technicians assign tickets, update status, and communicate through threaded notes. Internal technical notes are tagged `visible_to_raiser: false`.
  4. When resolved, the technician records resolution notes and the ticket transitions to `resolved`.
  5. An `auto_close_at` timer is scheduled (default 3 days). If the user does not reopen the ticket, background cron jobs transition the ticket to `closed`.

### Flow F9: Two-Way Platform Escalation
- **Endpoint:** `/api/v1/hospital/it/tickets/:id/escalate-platform`
- **Workflow:**
  1. If an IT ticket stems from a SaaS platform bug, multi-tenant integration failure, or cloud infrastructure incident, `it_admin` escalates the ticket.
  2. An upstream `support_tickets` entry is generated linking `hospital_task_id: ticket.id`.
  3. The local IT ticket status updates to `waiting_platform`.
  4. When Super Admin updates or resolves the platform ticket, two-way synchronization appends timeline updates to the hospital IT ticket and notifies the local technician.

### Flow F10: Integration Health & Telemetry
- **Endpoints:**
  - Health & Telemetry: `/api/v1/hospital/it/integrations/health`, `/events`
  - Replay / Retry: `/api/v1/hospital/it/integrations/events/:id/retry`
- **Workflow:**
  1. Interface bridges (HL7 Lab analyser, DICOM PACS, Biometric attendance, SMS, WhatsApp, Payment Gateway, ABDM) record events via `integrationEvents.record()`.
  2. Data shielding ensures payload references contain identifiers only (accession numbers, message IDs, transaction refs)—no patient names or clinical findings.
  3. The health monitor evaluates failure counts across rolling windows against amber/red thresholds.
  4. Failed events marked `retryable: true` can be manually or automatically re-queued. Replaying marks the parent event retried and generates a linked child execution event.

### Flow F11: Cryptographic Interface Key Rotation
- **Endpoint:** `/api/v1/hospital/it/integrations/keys/rotate`
- **Workflow:**
  1. Interface keys for automated machine ingestion (Lab analyser, PACS, Attendance) are managed by `it_admin`.
  2. Rotating an interface key generates a cryptographically random token (`crypto.randomBytes(32).toString('hex')`).
  3. The current key hash moves to `previous_key_hash` with a **24-hour overlap validity window** (`previous_valid_until`).
  4. The new key's SHA-256 hash, last 4 digits, creation timestamp, and allowed CIDR IP networks are stored in `hospital_settings`.
  5. The plain key is returned **once** in the rotation response and cannot be retrieved again.
  6. Incoming interface bridge HTTP requests validate against either the active key or the unexpired previous key using constant-time string comparison (`crypto.timingSafeEqual`).

### Flow F12: Planned Maintenance & Unplanned Outage Lifecycle
- **Endpoints:**
  - Schedule: `POST /api/v1/hospital/it/downtime/schedule`
  - Immediate Declare: `POST /api/v1/hospital/it/downtime/declare`
  - Timeline Note: `POST /api/v1/hospital/it/downtime/:id/note`
  - End Outage: `POST /api/v1/hospital/it/downtime/:id/end`
- **Workflow:**
  1. **Planned Maintenance:** Scheduled in advance with reason, scheduled time window, affected locations, and operational instructions (`status: 'scheduled'`). Sequential numbering generates numbers like `DT-2026-27/00001`. Background jobs send staff reminders 2.5 hours prior.
  2. **Unplanned Outage:** Immediate declaration transitions status directly to `active`, sends high-priority notifications to MOD and clinical heads, and broadcasts system banner via `system-status`.
  3. **Concurrency Invariant:** The system strictly enforces `one_open_downtime` per hospital/branch, blocking concurrent active downtime declarations.
  4. **Timeline Notes:** Throughout the outage, technicians post timestamped notes tracking diagnostics, vendor interactions, and recovery progress.

### Flow F13: Downtime Back-Entry Window & Clinical Incident Linkage
- **Endpoints:**
  - End Outage & Open Back-Entry: `POST /api/v1/hospital/it/downtime/:id/end`
  - Close Back-Entry: `POST /api/v1/hospital/it/downtime/:id/close-back-entry`
  - Back-Entry Validator: `isBackEntryPermitted(hospitalId, locationId, performedAt)`
- **Workflow:**
  1. Ending downtime transitions status to `back_entry` and sets `backEntryUntil` (default 24h post-outage).
  2. Clinical portals display the post-outage back-entry banner. Doctors, nurses, and technicians enter offline paper records marked `downtime_entry: true`.
  3. The core `isBackEntryPermitted` validator ensures:
     - An active or back-entry downtime exists.
     - The location falls within affected outage areas.
     - Current time has not exceeded `backEntryUntil`.
     - The record's clinical `performedAt` timestamp falls inside the actual outage interval (`startedAt <= performedAt <= endedAt`).
  4. Closing back-entry aggregates summary counts of observations, prescriptions, and notes entered retroactively.
  5. If `createIncident: true`, a linked clinical incident is automatically registered in the `incidents` table (`incident_type: 'it_downtime'`), ensuring hospital accreditation and clinical governance compliance.

### Flow F14: Shift Handover & Continuity
- **Endpoints:** `/api/v1/hospital/it/handover`
- **Workflow:**
  1. At shift end, outgoing technicians call `GET /handover/draft`. The system auto-compiles:
     - Open urgent/high tickets.
     - Devices currently offline or in repair.
     - Degraded or failing integrations.
     - Active downtime or back-entry state.
     - Active IT roster.
  2. Outgoing technician reviews, adds operational notes and watch items, selects incoming technician, and submits (`POST /handover`).
  3. Status enters `pending` with a **30-minute acknowledgment window** (`ackDueAt`).
  4. **Self-Acknowledgment Protection:** The system forbids outgoing technicians from acknowledging their own handover (`CANNOT_SELF_ACKNOWLEDGE`).
  5. Incoming technician reviews tickets, checks physical devices, adds acknowledgment note, and completes acknowledgment (`POST /:id/acknowledge`), establishing a clear chain of custody.
