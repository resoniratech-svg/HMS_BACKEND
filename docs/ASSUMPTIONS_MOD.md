# Assumptions & Operational Invariants: Manager on Duty (MOD) Portal

## 1. Scope & Domain Boundaries
1. **Multi-Tenant SaaS Model:** Every query and write operation executes within tenant isolation (`hospital_id` with PostgreSQL Row-Level Security). Hospital branch scoping applies to beds, devices, and operational queues based on user assignments.
2. **Strict Invariant: Zero Clinical & Billing Writes:** The MOD portal has zero capability or endpoints to create or mutate clinical notes, diagnoses, prescriptions, lab values, radiology reports, tariffs/price items, charges, or invoices.
3. **Strict 2-New-Table Rule:** Only `mod_shifts` and `mod_log_entries` are added to the database. All other operational structures leverage targeted extensions to existing tables (`alerts`, `incidents`, `approvals`, `locations`, `encounters`, `duty_roster`, `tasks`, `handovers`, `hospital_settings`).
4. **Append-Only Logging:** `mod_log_entries` acts as the definitive legal and operational record. Updates are restricted strictly to active long-running events (`code`, `diversion`, `emergency_mode`) to set end times, outcomes, and debrief notes. No hard deletions are permitted.

## 2. MOD On Duty & Shift Lifecycle
1. **Roster Authority:** The active MOD is identified by a published, non-absent `duty_roster` row with `area_type = 'mod'` covering the current time. In multi-branch setups, branch-specific rosters apply.
2. **Handover Overlap:** During shift handover windows where incoming and outgoing shifts overlap, the outgoing MOD retains write authority until the incoming MOD formally acknowledges the handover (`POST /mod/shift/start`).
3. **Acting MOD Appointment:** If no rostered MOD is available, only the Hospital Admin or Medical Superintendent can appoint an acting MOD (`POST /mod/shifts/acting`) with a mandatory justification.
4. **Fallback Escalation Chain:** If no MOD is on duty or acting, escalations route through the fallback list configured in `hospital_settings.mod.fallback_users` (e.g., Medical Superintendent, Hospital Admin).
5. **Read-Only Administrative Visibility:** Users assigned the `mod_operations` permission who are not currently on duty can view the dashboard and logs, but cannot execute operational mutations.

## 3. Bed Management & Crisis Interventions
1. **Bed Allocation Authority Remains with Reception:** The MOD does not allocate or admit patients directly to beds; that remains with the receptionist/admission desk. The MOD expedites beds by prioritizing housekeeping, escalating stuck discharge steps, and releasing blocked beds.
2. **Releasable vs Non-Releasable Bed Blocks:**
   - Permitted: `infection_control` (with clearance note), `staffing`, and `other`.
   - Forbidden: `repair`, `maintenance`, and `equipment` (structural/electrical/safety hazard).
3. **Auto-Restore Block Cycle:** A temporarily released bed automatically reverts to its original blocked status and reason when the surge patient is discharged and the bed completes terminal cleaning (`cleaning` -> `available`).

## 4. Emergency Modes & Diversion
1. **Ambulance Diversion:** Diversion is a temporary operational measure triggered when ER, ICU, or critical diagnostics (e.g., CT/MRI) are overwhelmed. It requires a specific reason and scope (all, trauma, stroke, ICU, ct, pediatric). Diversion duration is capped at a maximum of 4 hours per episode unless explicitly renewed or terminated.
2. **Mass Casualty Mode:** Triggers hospital-wide surge protocols: enables bulk quick-registration at the emergency desk, alerts disaster contact groups, opens surge beds, and places a hold notice on elective admissions.
3. **Single Active Mode Invariant:** Exactly one mass casualty / disaster mode can be active per branch at any given time.

## 5. Staffing & HR Integration
1. **Out-of-Hours Absences:** When a nurse or staff member calls in absent out of hours, the MOD records the absence directly in `duty_roster` via the HR roster service.
2. **Replacement Invariants:** Replacements are validated against HR's 11-rule validation engine (area eligibility, skills, certifications, rest intervals). If a rule violation occurs, the MOD can only proceed by providing an explicit override reason, which automatically logs a `roster_override` approval.
3. **Temporary Moves:** Temporary staff redeployment (`temp_move`) shortens the original roster entry and creates a linked new entry for the target ward, notifying both affected charge nurses.

## 6. Financial & Operational Approvals
1. **Strict Limits:** The MOD can decide only approval types specified in `hospital_settings.mod.limits` (discount, refund, credit discharge, compassion write-off, emergency purchase, roster override, cash difference, bed release).
2. **Out-of-Hours Window:** Decisions are permitted only during configured out-of-hours windows (nights, weekends, holidays) or when the Hospital Admin is explicitly flagged as unavailable.
3. **Above-Limit Policy:** Requests exceeding configured MOD monetary thresholds can **only** be forwarded to Hospital Admin.
4. **Self-Approval Prohibition:** The system rejects any approval where `decided_by` matches `requested_by`.
5. **Emergency Purchases & Cash Variances:** Emergency purchases raised by pharmacy/store out-of-hours alert the requester upon approval to procure immediately, and notify Accounts/Admin for post-facto reconciliation. Cash counter variances at shift closure are sign-off permissible only within the `cash_difference` limit.

## 7. Special Patients & Legal Compliance
1. **Restricted Access:** VIP and restricted patient records conceal operational details from standard views. Viewing requires invoking `POST /mod/patients/:id/open` with a mandatory reason, audited via `access_grants` (`grant_type = 'break_glass'`).
2. **MLC & Police Tracking:** Tracks police intimations, Investigating Officer visits, injury certificates, and personal belongings custody without modifying clinical wound notes.
3. **Absconded Patients:** Documents immediate notifications dispatched to local police stations for absconded patients (particularly MLC or pediatric cases).
4. **Demise & Media Handling:** MOD coordinates family support and verifies mortuary/MCCD administrative status during patient demise without modifying medical certification of cause of death. Media enquiries are logged with standard communications responses without releasing clinical records.

## 8. Scheduled Automations
1. **Timezone:** All cron jobs execute in `Asia/Kolkata`.
2. **Idempotency & System Audit:** All scheduled jobs are strictly idempotent and write actions to `audit_logs` under user ID `'system'`.
3. **Cadence:**
   - Every 1 min: Promotion of overdue alerts to MOD level, re-notifications, fallback routing.
   - Every 5 min: Red-item dashboard checks and notifications.
   - Every 15 min: Staffing coverage gap scans for upcoming 2 hours.
   - Scheduled round times: Inspection reminders and missed round alerts.
   - Shift end: Handover pre-fill and acknowledgement monitoring.
   - 08:00 daily: Automated morning operational summary dispatched to Hospital Admin.

## 9. Cross-Portal Role Boundaries (PART J)
1. **Clinical Non-Interference:** Clinical orders, medication dosages, nursing care plans, and diagnostic interpretations belong exclusively to licensed medical personnel. The MOD functions as an operational enabler, resource mobilizer, and escalation unblocker.
2. **Bed Allocation Separation:** The MOD resolves bed blocks, accelerates housekeeping turnaround, and handles diversion, but physical patient admission and allocation remain with the Reception / Admission Desk.
3. **Billing Independence:** Tariffs, master price items, and billing calculations cannot be modified by the MOD; financial interventions are strictly limited to authorized approval waivers within limits.
