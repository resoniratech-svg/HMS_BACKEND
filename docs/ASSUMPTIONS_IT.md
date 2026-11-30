# Assumptions & Operational Decisions: IT Portal Backend

This document records the foundational assumptions, operational boundaries, security decisions, and architectural configurations for the **IT Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS), in accordance with **PART A - PART J** and **PART T1 - T8** of the prompt specification.

---

## 1. IT Role Scope, Sub-Roles & Access Boundaries

1. **Role Identification & Sub-Roles (PART B, PART T2):**
   * Primary Role Code: `it`.
   * Standard Sub-Roles supported:
     * `it_admin`: Hardware fleet governance, asset tags, vendor contracts, print routing configuration and bulk copy rules, downtime scheduling, declaration and termination, interface key rotation, allowed IP whitelist updates, platform ticket escalations, settings, and full operational reports.
     * `it_helpdesk`: Everyday staff support, ticket management (open, assign, comment, resolve), user account unlocks, temporary-password reset triggers, user session termination, device operational status changes (`working`, `down`, `spare`), single-place print mapping edits, test page prints, and shift handover drafting.
2. **Operational Boundaries (What IT CANNOT Do - PART B, Rule G1, Rule G8):**
   * IT staff **never** create user accounts, assign user roles, modify sub-roles, change department assignments, grant extra permissions, or alter branch scoping. All user provisioning and role governance remains strictly reserved for the Hospital Administrator.
   * If a user requests a new account or permission change, IT submits a structured access request (`POST /users/:id/access-request`), which creates an `access_request` task for the Hospital Admin.
   * IT staff **never** view patient clinical data, doctor progress notes, nursing observations, diagnoses, prescriptions, lab values, radiology reports, discharge summaries, or MRD dossiers.
   * IT staff **never** view billing data, tariff rates, patient bills, cash ledger balances, insurance claims, doctor payouts, staff salaries, bank accounts, or decrypted HR personal data.
   * Route-level permission checks ensure any attempt by an IT token to hit clinical, billing, payroll, or role-administration endpoints returns HTTP 403 `FORBIDDEN_FOR_IT`.

---

## 2. Physical Printing Abstraction & Routing Architecture (PART T1, Rule C1, G4)

1. **Hardware Driver Independence:**
   * The HMS backend **does not** communicate directly with physical printer ports, CUPS daemons, or USB/network hardware sockets.
   * Physical printing is managed at the client tier:
     * Every portal's print endpoint (e.g., reception receipt print, nurse wristband print, doctor prescription print, lab sample barcode print) calls the shared core `resolvePrinter(locationId, printType)` service.
     * The API response returns the document payload (PDF URL/stream or ZPL/label data) bundled with resolved printer metadata:
       ```json
       {
         "document_url": "/api/v1/hospital/reception/bills/b-001/pdf",
         "printer": {
           "device_id": "c1a11111-0000-0000-0000-000000000005",
           "name": "REC_RECEIPT_PRN_01",
           "device_type": "receipt_printer",
           "method": "agent",
           "paper_size": "roll_80mm",
           "label_size": null
         }
       }
       ```
     * The client workstation either routes the print job through a lightweight local print agent running on the computer (which listens on localhost or receives agent webhooks mapped to local OS printer queues) or falls back to standard client browser printing (`method: 'browser'`).
2. **Resolution Fallback Algorithm:**
   * Step 1: Query `hospital_settings.it.print_routing.places[locationId].by_type[printType]`. If defined and the device status is `working`, select it.
   * Step 2: If the mapped printer is `down` or `in_repair`, select `backup_printer_id` for that place, provided its status is `working`.
   * Step 3: If backup is unassigned or down, check `default_printer_id` for that place. Verify via `capabilities` that the default printer can handle the requested print type and dimensions (e.g. wristband/label size).
   * Step 4: If no suitable printer is working, return `{ method: 'browser', printer: null }`.

---

## 3. User Access Support & Security Watch (PART T2, Rule G2, G3)

1. **Zero Password Knowledge (Rule G2):**
   * IT staff cannot read or extract passwords, password hashes, or temporary passwords.
   * When IT triggers a password reset (`POST /users/:id/reset-password`), the backend reuses the platform forgot-password token generator to create an out-of-band temporary credential, flags `users.must_change_password = true`, and dispatches the temporary credential directly to the user's verified mobile (via SMS/WhatsApp) or email.
   * The API response strictly returns: `{ success: true, message: "Temporary password sent to user", sentTo: "a***@hospital.com" }`.
2. **Mandatory Audit & Reason (Rule G3):**
   * Unlocking an account (`failed_login_count = 0`, `locked_until = null`), resetting a password, and revoking all active refresh tokens require a non-empty `reason` string in the request body.
   * Each action writes an immutable record to `audit_logs` specifying actor, timestamp, affected user, and business justification.
3. **Security Watch Telemetry:**
   * Queries authentication events from `audit_logs` within a configurable sliding window (default 15 minutes).
   * Identifies:
     * Excessive failed logins per user account ($\ge 5$ within 15 min).
     * Excessive failed logins per client IP address ($\ge 15$ within 15 min).
     * Logins originating from IP addresses outside `hospital_settings.it.security_watch.allowed_networks`.
     * Logins during unusual hours (default: 23:00 to 05:00 for non-shift staff).
   * New suspicious patterns generate alerts to IT for review and Admin escalation.

---

## 4. Integration Health & Cryptographic Key Lifecycle (PART T2, Rule G5, G6)

1. **Integration Telemetry Purity (Rule 1):**
   * `integration_events` stores purely technical diagnostic metadata across 8 systems (`lab_analyser`, `pacs`, `attendance`, `sms`, `whatsapp`, `email`, `payment_gateway`, `abdm`).
   * The `reference` column contains only opaque tokens (e.g. sample barcode, accession number, gateway payment ID, notification message ID). Patient names, MRNs, phone numbers, email contents, clinical observations, or payment cardholder details are prohibited by whitelist filtering in `integration-events.core.ts`.
2. **Status Determination Engine (Rule G6):**
   * Health is evaluated dynamically per integration and source:
     * **Green:** Recent successful communication within `expected_interval_min`.
     * **Amber:** Communication delayed or failure count $\ge$ `amber_failures` within the sliding window.
     * **Red:** No messages received beyond the allowed threshold, or failure count $\ge$ `red_failures`.
   * Transitions to Amber or Red trigger alerts to IT; Red triggers immediate alert to `it_admin`.
   * When an integration resumes successful communication, a recovery alert to Green is dispatched.
3. **Interface Key One-Time Revelation & Overlap Grace Period (Rule G5):**
   * Key generation produces a 32-byte cryptographically secure random token (`crypto.randomBytes(32).toString('hex')`).
   * Stored in `hospital_settings` as a SHA-256 hash alongside `key_last4`.
   * The plaintext key is returned in the API response **exactly once**. It is never retrievable again.
   * During key rotation, the existing hash is preserved as `previous_key_hash` with an expiration timestamp (`previous_valid_until = now() + 24 hours`, providing a full 24-hour transition window for external bridge machines and analysers).
   * Middleware verifies incoming requests using constant-time string comparison (`crypto.timingSafeEqual`) against `key_hash` or unexpired `previous_key_hash`.
   * IP address filtering (`allowed_ips`) is enforced if configured.

---

## 5. Downtime Governance & Clinical Back-Entry Window (PART T5, Rule C4, G7)

1. **Downtime Declaration & Single Active State Invariant:**
   * Only one open downtime record (`status IN ('active', 'back_entry')`) can exist per hospital branch at any time (enforced by partial unique index `one_open_downtime`).
   * Declaring downtime (planned or unplanned) updates status to `active`, sets `started_at`, alerts the Manager on Duty (MOD), and publishes the active downtime banner to `GET /api/v1/hospital/core/system-status`.
2. **Offline Care Continuity (Hourly Printouts):**
   * During active downtime, clinical wards operate on paper forms and pre-generated ward charts.
   * The Nurse portal hourly cron generates ward patient census and MAR (Medication Administration Record) sheets stored under `uploads/hospitals/<id>/downtime/<wardId>/`.
   * IT's `/downtime/printouts` endpoint verifies that every ward has a generated file whose age does not exceed `hospital_settings.it.downtime.printout_max_age_min` (default 60 min).
3. **Back-Entry Window Protocol:**
   * Ending downtime transitions status to `back_entry` and sets `back_entry_until = ended_at + back_entry_hours` (default 24 hours).
   * During this window, clinical and billing staff transcribe paper records into the HMS.
   * The shared validator `isBackEntryPermitted(hospitalId, areaId, performedAt)` verifies that:
     1. An active `back_entry` window currently exists for that area.
     2. The retroactive record's `performed_at` timestamp falls strictly between `started_at` and `ended_at` of that downtime event.
     3. The transaction is marked `downtime_entry: true`.
   * Once `back_entry_until` expires (or IT closes it manually), the system tallies back-entered records across clinical notes, observations, medication administrations, lab results, and bills, recording final counts in `downtime_events.summary`.

---

## 6. IT Helpdesk Tickets & Platform Escalation (PART T5, Rule G8)

1. **Self-Service & Auto-Priority:**
   * Staff across any portal can raise tickets via `POST /api/v1/hospital/me/it/tickets`.
   * If a ticket is raised from a designated patient-care location (`patient_care_location_ids` e.g. ICU, Emergency, OT, Delivery Room) and marked as impacting care, priority is automatically set to `urgent`.
   * Response and resolution SLA deadlines (`response_due_at`, `due_at`) are automatically computed from `hospital_settings.it.ticket_targets`.
2. **Thread Visibility:**
   * Comments in `tasks.thread` contain a `visible_to_raiser` boolean. Internal IT technical notes remain hidden from regular staff; client-facing updates are visible in the user's self-service portal.
3. **Platform Support Linkage (Rule G8):**
   * When an issue stems from software defects or platform infrastructure, `it_admin` can escalate the ticket (`POST /tickets/:id/escalate-platform`).
   * This generates a platform `support_ticket` with `hospital_task_id = task.id`, and updates the IT ticket status to `waiting_platform`.
   * When platform engineers post updates or change support ticket status, notifications and status updates propagate back to the linked hospital IT ticket.
   * IT never receives patient data access through platform tickets; platform support access to patient data requires Hospital Admin approval.

---

## 7. Hardware Asset Recovery & HR Exit Checklist (PART B, Rule G9)

1. **Hardware Immutability:**
   * Devices are never physically deleted from the database. When decommissioned, their status becomes `retired` or `lost` with detailed business justifications.
2. **HR Exit Synchronization:**
   * When an employee enters notice period or resigns, `GET /devices/exit-collections` lists all devices where `devices.issued_to = employee.id` and status is not `returned`.
   * Upon physical handover and inspection, IT calls `POST /devices/exit-collections/:employeeId/complete`.
   * The backend marks all issued devices as `spare` or `working` in the IT store, appends device history logs, and directly updates `employees.exit.checklist.it_assets_returned = true`.

---

## 8. IT Shift Handover & Escalation (PART B, PART T5)

1. **Table Reuse Under 3-New-Table Rule:**
   * IT shift handovers reuse the existing `handovers` table by adding `'it_shift'` and `'it'` to `handovers_scope_check`.
   * Drafts automatically compile pending items across the hospital: open urgent/high tickets, devices in `down` or `in_repair` state, integrations in `amber` or `red` state, and active or back-entry downtime events.
2. **Shift Continuity & Anti-Self-Acknowledgment:**
   * Outgoing IT staff submits the handover (`POST /handover`).
   * Incoming IT staff acknowledges the handover (`POST /handover/:id/ack`).
   * Self-acknowledgment is strictly prohibited: the user who drafted the handover cannot acknowledge their own handover.
   * Background cron evaluates unacknowledged handovers every 10 minutes (`*/10 * * * *`). If unacknowledged within 30 minutes of shift end, an escalation notification is dispatched to `it_admin`, followed by MOD alert.
