# Manager on Duty (MOD) Portal - Operational Architecture & Flow Specification

**Hospital Management System (HMS) - Multi-Tenant SaaS Backend**  
**Technology Stack:** Node.js 20 LTS · Express 4 + TypeScript (strict) · PostgreSQL 16 · Prisma ORM · Zod · node-cron (Asia/Kolkata) · pdfkit

---

## 1. Architectural Overview & Design Philosophy

The **Manager on Duty (MOD)** is the executive operational commander of the hospital facility during out-of-hours shifts (nights, weekends, and public holidays). The MOD portal provides 360-degree real-time operational visibility, rapid incident response, bottleneck clearance, and administrative continuity across all hospital departments.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        MANAGER ON DUTY (MOD)                          │
├───────────────────┬───────────────────┬────────────────────────────────┤
│  Live Dashboard   │ Bed Board & Flow  │ Emergency Codes & Disaster     │
│  • Bed crisis     │ • Turnaround      │ • Code Blue/Red/Pink           │
│  • ER wait times  │ • Temp bed unblock│ • Mass casualty mode           │
│  • Escalations    │ • Auto-restore    │ • Ambulance diversion (max 4h) │
├───────────────────┼───────────────────┼────────────────────────────────┤
│ Staffing & Moves  │ Financial Bounds  │ Governance & Special Patients  │
│ • Roster gaps     │ • MOD limits      │ • Police MLC intimations       │
│ • HR rule checks  │ • Forwarding      │ • VIP shield (break-glass)     │
│ • Temp ward moves │ • No self-approval│ • Death checklist & Absconded  │
├───────────────────┼───────────────────┼────────────────────────────────┤
│ Physical Rounds   │ Shift Handover    │ Operational Chronicle & Cron   │
│ • Checkpoints     │ • Live draft      │ • Append-only mod_log_entries  │
│ • Issue tasks     │ • 30-min takeover │ • Morning summary at 07:00     │
│ • Photo evidence  │ • Dual sign-off   │ • PDF / CSV export registers   │
└───────────────────┴───────────────────┴────────────────────────────────┘
```

### Core Invariants & Security Boundaries:
1. **Zero Clinical Mutation (Rule 1):** The MOD never mutates patient clinical records, doctor notes, diagnoses, allergies, prescriptions, lab results, or radiology findings.
2. **Zero Financial Mutation (Rule 2):** The MOD never alters master price items, bills, invoices, ledger entries, or cash drawers directly.
3. **Automated Audit Logging (Rule 3):** Every MOD write action is atomic and logged to `mod_log_entries` in the exact same database transaction.
4. **Append-Only Immutability (Rule 4):** PostgreSQL trigger `trg_mod_log_append_only` strictly forbids hard deletes on `mod_log_entries` and permits status updates only for active long-running records (`code`, `diversion`, `emergency_mode`).
5. **No Self-Approval (Rule 5):** Database check constraint `approvals_decided_requested_check` guarantees `decided_by <> requested_by`. Approvals exceeding delegated limits must be forwarded to the Hospital Admin.
6. **Bed Safety Guard (Rule 11):** The MOD is strictly forbidden from unblocking beds blocked for `repair`, `maintenance`, or `equipment` (HTTP 403 `BLOCKED_REASON_NOT_MOD_RELEASABLE`).

---

## 2. Access Control Pipeline & Shift Lifecycle

Every incoming request to `/api/v1/hospital/mod/*` flows through an Express middleware pipeline:
```
authenticate -> tenantContext -> requireHospitalActive -> branchScope -> modShiftContext -> validate -> controller
```

### MOD on Duty Resolution (`src/modules/hospital/core/mod-on-duty.service.ts`):
1. **Rostered MOD:** The user with a published, non-absent `duty_roster` row with `area_type = 'mod'` covering the current wall-clock timestamp (branch-aware).
2. **Acting MOD Delegation:** If no rostered MOD is active, an Admin or Medical Superintendent can appoint an Acting MOD via `POST /api/v1/hospital/mod/shift/acting` with an audited operational rationale.
3. **Fallback Chain:** If no MOD is active, escalations route to the hospital fallback chain in `hospital_settings.mod` (Medical Superintendent, Hospital Admin).

---

## 3. Bed Board, Crisis Index & Priority Cleaning

The Bed Board (`GET /api/v1/hospital/mod/beds/board` and `GET /api/v1/hospital/mod/beds/crisis`) tracks facility capacity:
- **Crisis Index:** Computed per ward group and overall facility:
  $$\text{Occupancy \%} = \frac{\text{Occupied Beds}}{\text{Total Operational Capacity}} \times 100$$
  - Normal ($< 85\%$) | Amber ($85\% - 95\%$) | Red / Crisis ($\ge 95\%$ or ICU $< 2$ beds).
- **Priority Cleaning:** `POST /api/v1/hospital/mod/beds/:id/priority-clean` creates an urgent housekeeping task (`priority: 'urgent'`, `task_type: 'housekeeping'`) with a 30-minute target SLA.
- **Temporary Bed Release & Auto-Restore Hook (Rule 11):**
  - MOD can release blocked beds only for `infection_control` (with clearance note), `staffing`, or `other`.
  - When the bed is subsequently cleaned and released after patient occupancy, the bed-flow service automatically restores the bed to `bed_status = 'blocked'` with the original block reason unless permanently cleared by Hospital Admin.

---

## 4. Ambulance Diversion Protocol & 4-Hour Ceiling (Rule 10)

When critical facilities (ICU, trauma, CT, stroke care) reach saturation, the MOD can declare ambulance diversion:
- **Scope Options:** `all`, `trauma`, `stroke`, `icu`, `ct`.
- **Duration Ceiling:** Hard statutory ceiling of **maximum 4 hours (240 minutes)**. Declaring durations $> 240$ min returns HTTP 400 (`DIVERSION_MAX_DURATION_EXCEEDED`).
- **Emergency Desk Notification:** When diversion is active, emergency desk, triage reception, and ambulance drivers see the diversion banner via `GET /api/v1/hospital/core/hospital-modes`.
- **Automated Stand-down:** If not manually stood down earlier, background job `mod-diversion-expiry` automatically expires the diversion at 240 minutes and logs an event in `mod_log_entries`.

---

## 5. Inpatient Discharges & Bottleneck Expediting

The Inpatient Flow Tracker (`GET /api/v1/hospital/mod/discharges/flow`) maps patients from discharge order to bed vacating:
- Stages: `consultant_summary` $\to$ `pharmacy_clearance` $\to$ `billing_settlement` $\to$ `tpa_approval` $\to$ `transport_exit`.
- Any stage taking $> 120$ minutes is flagged as a bottleneck.
- `POST /api/v1/hospital/mod/discharges/:id/expedite` dispatches high-priority notifications to department supervisors with root-cause categorization.

---

## 6. Out-of-Hours Staffing Management

When scheduled staff are absent overnight:
- `POST /api/v1/hospital/mod/staffing/absence`: Marks roster entry absent and flags ward staffing gap.
- `POST /api/v1/hospital/mod/staffing/replacement`: Assigns replacement staff after verifying HR constraints:
  - 12-hour mandatory rest gap between shifts.
  - Weekly overtime cap compliance.
- `POST /api/v1/hospital/mod/staffing/temp-move`: Temporarily redeploys an on-duty nurse or staff member to an understaffed ward for the remainder of a shift (`duty_kind: 'temp_move'`).

---

## 7. Delegated Approvals Governance

MOD can decide approvals within delegated limits (`POST /api/v1/hospital/mod/approvals/:id/decide`):
- Eligible types: `discount`, `refund`, `credit_discharge`, `write_off`, `emergency_purchase`, `bed_release`.
- Hard limit validation against `hospital_settings.mod.approval_limits`:
  - If requested amount $\le$ limit $\implies$ MOD may approve/reject.
  - If requested amount $>$ limit $\implies$ HTTP 403 `APPROVAL_ABOVE_MOD_LIMIT`; MOD must use `POST /approvals/:id/forward` to route to Hospital Admin.
- Self-approval strictly forbidden: `decided_by <> requested_by`.

---

## 8. Operational Complaints & Critical Incidents

- **Complaints (`/complaints`):** Tracks operational complaints across billing, cleanliness, wait times, food, and staff conduct. Resolves complaints with response notes and satisfaction ratings (`yes`, `no`, `unknown`).
- **Incidents (`/incidents`):** Logs and reviews clinical and facility incidents (`fire`, `missing_patient`, `bomb_threat`, `security`, `code_event`). Includes root-cause review and escalation to Quality or Hospital Admin.

---

## 9. Special Patients & Restricted Break-Glass Protocol

- **Police Medico-Legal Cases (MLC):** Tracks police station intimation dates, dispatch modes, investigating officer details, and formal police visits.
- **VIP Patient Protocol:** Restricts patient identity and clinical records. MOD has operational overview (room, bed, nurse supervisor). Detailed breakdown requires audited break-glass (`POST /patients/:id/open`).
- **In-House Deaths:** Tracks death verification, mortuary handover, police intimation for MLC deaths, and property release.
- **LAMA & Absconded Patients:** Tracks Left Against Medical Advice and absconded patients with automated police intimation logging.

---

## 10. Emergency Codes & Mass Casualty Mode

- **Emergency Codes (`/codes`):** Activates and logs Code Blue (Cardiac Arrest), Code Red (Fire), Code Pink (Infant Abduction), Code Grey (Security), Code Black (Bomb Threat).
  - Responder team arrival tracking with second-level accuracy.
  - Controlled code deactivation with all-clear broadcasting.
- **Mass Casualty Mode (`/codes/mass-casualty`):** Activated during external disasters:
  - Suspends elective admissions.
  - Activates designated surge capacity wards.
  - Enables bulk emergency casualty registration.

---

## 11. MOD Physical Inspection Rounds

The MOD conducts scheduled physical rounds across high-risk areas (Emergency, ICU, Pharmacy, CSSD, OT):
- Maintained in `mod_shifts.rounds` JSONB with event logging in `mod_log_entries`.
- Checkpoints recorded with status (`ok`, `issue`, `na`), photos, and observations.
- Urgent findings auto-dispatch maintenance or nursing tasks with `task_type = 'round_issue'`.
- Shift rounds conclude with executive recommendations for morning leadership.

---

## 12. Shift Handover & Continuity Workflow

1. Outgoing MOD reviews compiled operational briefing draft (`GET /handover/draft`).
2. Outgoing MOD submits formal shift handover dossier (`POST /handover/submit`) with critical follow-ups. Outgoing shift marked `handed_over`; 30-minute takeover timer begins.
3. Incoming MOD reviews and acknowledges handover (`POST /handover/:id/acknowledge`), closing the outgoing shift and activating the incoming shift.
4. Formal PDF dossier generated via `GET /handover/:id/pdf`.

---

## 13. Executive Morning Summary & Background Scheduled Jobs

### Morning Executive Summary (`/reports/morning-summary`):
Synthesizes overnight activity (00:00 to 08:00):
- Midnight bed census and occupancy %.
- Overnight admissions and discharge breakdowns.
- Deaths, MLC intimations, and VIP admissions.
- Emergency code activations and ambulance diversion minutes.
- Printable PDF report (`GET /reports/morning-summary/pdf`) with executive sign-off blocks.

### Background Scheduled Cron Jobs (`node-cron` with `Asia/Kolkata`):
1. `mod-morning-summary` (`0 7,8 * * *`): Compiles morning summary and notifies administrators.
2. `mod-handover-timeout` (`*/15 * * * *`): Escalates pending handovers exceeding the 30-minute takeover SLA.
3. `mod-diversion-expiry` (`*/5 * * * *`): Auto-expires diversions reaching the 4-hour statutory ceiling.
4. `mod-round-reminder` (`*/30 * * * *`): Reminds active MOD to conduct physical inspection rounds.
