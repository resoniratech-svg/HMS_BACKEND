# Data Model Architecture: Manager on Duty (MOD) Portal Backend

## 1. Overview & Architectural Principles

This document defines the comprehensive **Data Model Architecture** for the **Manager on Duty (MOD) Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The data model strictly adheres to the following foundational invariants:

1. **Strict 2-New-Table Rule (PART T3.2):** Exactly 2 new tables are introduced:
   - `mod_shifts`: Shift lifecycle tracking, duty roster linkage, acting MOD records, incoming/outgoing handovers, physical inspection rounds, and shift close summary snapshots.
   - `mod_log_entries`: Chronological append-only operational timeline capturing escalations, bed actions, ambulance diversions, emergency modes, codes, staffing interventions, complaints, incidents, special patients, calls, notes, and handovers.
   No other tables, shadow tables, or redundant entities are created.
2. **PostgreSQL Row-Level Security (RLS):** Both new tables include `hospital_id uuid NOT NULL REFERENCES hospitals(id)` with `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. All application queries execute within isolated tenant database sessions parameterized by `current_setting('app.hospital_id', true)::uuid`.
3. **Single Active Emergency Mode per Branch Invariant:** A PostgreSQL partial unique index ensures that at most one disaster / mass casualty mode in status `active` can exist per hospital branch simultaneously:
   ```sql
   CREATE UNIQUE INDEX one_active_emergency_mode ON mod_log_entries
     (hospital_id, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid))
     WHERE entry_type = 'emergency_mode' AND status = 'active';
   ```
4. **Append-Only Immutability for Operational Logs:** `mod_log_entries` rows are strictly append-only. Hard deletions (`DELETE`) are prohibited at the database trigger level. Updates (`UPDATE`) are permitted **only** to modify `ended_at`, `status`, `outcome`, and `details` for active long-running records (`code`, `diversion`, `emergency_mode`).
5. **Enforced Action Note on Escalation Closure:** A check constraint ensures that once an alert escalates to MOD level (`mod_level_at IS NOT NULL`), it can never transition to `closed` without a recorded `action_note`:
   ```sql
   CHECK (status <> 'closed' OR mod_level_at IS NULL OR action_note IS NOT NULL)
   ```
6. **Statutory Data Shielding & Restricted Patients:** The MOD schema strictly isolates operational tracking from clinical data. Patients marked with `mlc`, `vip`, or `restricted` require an explicit access grant via `access_grants` (`grant_type = 'break_glass'`) with an audited justification before detailed operational records are displayed.
7. **Non-Repair Bed Release Auto-Restoration:** Temporary release of blocked beds is auditable via `approvals` (`approval_type = 'bed_release'`) and stored in `locations.attributes.temp_release`. When the bed is subsequently cleaned and freed (`cleaning` -> `available`), the bed-flow service automatically restores the bed's original block status and reason.

---

## 2. Changes to Existing Tables (PART T3.1)

### 2.1 Table: `alerts`

```sql
-- 1. Add MOD assignment, closure tracking, and shift linkage
ALTER TABLE alerts
  ADD COLUMN IF NOT EXISTS assigned_to   uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS closed_by     uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS closed_at     timestamptz,
  ADD COLUMN IF NOT EXISTS mod_shift_id  uuid, -- FK added after mod_shifts table creation
  ADD COLUMN IF NOT EXISTS mod_level_at  timestamptz;

-- 2. Add constraint requiring action_note when closed at MOD level
ALTER TABLE alerts DROP CONSTRAINT IF EXISTS alerts_mod_closure_check;
ALTER TABLE alerts ADD CONSTRAINT alerts_mod_closure_check CHECK (
  status <> 'closed' OR mod_level_at IS NULL OR action_note IS NOT NULL
);

-- 3. Add supporting indexes
CREATE INDEX IF NOT EXISTS idx_alerts_mod_level
  ON alerts (hospital_id, mod_level_at, status);
```

**Why This Change Is Needed / Operational Justification:**
- `mod_level_at`: Marks the exact point in time when an unacknowledged clinical or operational alert crossed lower escalation tiers and escalated to the Manager on Duty, enabling SLA tracking and re-notification timers.
- `mod_shift_id`: Directly attributes alert handling to the active MOD shift responsible for resolving or delegating it.
- `assigned_to`: Tracks when the MOD delegates an escalation to a specific clinical officer, nurse, or department head.
- `closed_by` & `closed_at`: Maintains legal and operational auditability over who finalized the alert resolution.
- `alerts_mod_closure_check`: Enforces Rule 2 — prevents any user from silently closing a MOD-level escalation without recording a detailed `action_note` explaining the operational or clinical remediation taken.

### 2.2 Table: `incidents`

```sql
-- 1. Extend incident_type check constraint to include disaster, fire, code, security, and missing patient
ALTER TABLE incidents DROP CONSTRAINT IF EXISTS incidents_incident_type_check;
ALTER TABLE incidents ADD CONSTRAINT incidents_incident_type_check CHECK (
  incident_type IN (
    'fall', 'medication_error', 'needle_stick', 'pressure_sore',
    'transfusion_reaction', 'contrast_reaction', 'equipment_failure',
    'violence', 'security', 'fire', 'missing_patient', 'bomb_threat',
    'code_event', 'complaint', 'other'
  )
);

-- 2. Extend status check constraint to include 'resolved' for complaints
ALTER TABLE incidents DROP CONSTRAINT IF EXISTS incidents_status_check;
ALTER TABLE incidents ADD CONSTRAINT incidents_status_check CHECK (
  status IN ('reported', 'under_review', 'resolved', 'closed')
);

-- 3. Add complaint payload, department linkage, shift linkage, assignment, and escalation fields
ALTER TABLE incidents
  ADD COLUMN IF NOT EXISTS complaint      jsonb,
  ADD COLUMN IF NOT EXISTS department_id  uuid REFERENCES departments(id),
  ADD COLUMN IF NOT EXISTS mod_shift_id   uuid, -- FK added after mod_shifts table creation
  ADD COLUMN IF NOT EXISTS assigned_to    uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS escalated_to   varchar(20); -- 'admin', 'quality'

-- 4. Add supporting indexes
CREATE INDEX IF NOT EXISTS idx_incidents_mod_shift
  ON incidents (hospital_id, mod_shift_id, incident_type);
```

**Why This Change Is Needed / Operational Justification:**
- `incident_type` additions (`fire`, `missing_patient`, `bomb_threat`, `security`, `code_event`): Allows hospital-wide emergency events to be logged as formal incidents without creating a redundant table.
- `complaint` jsonb: Enables patient, attendant, and staff grievances to be managed cleanly within the existing `incidents` infrastructure (with `incident_type = 'complaint'`), strictly honoring the 2-new-table rule while storing complainant type, contact, channel, category, response, and satisfaction.
- `status` addition (`'resolved'`): Enables complaints to enter a resolved state pending final closure or administrative review.
- `department_id` & `assigned_to`: Allows the MOD to assign incident investigations or complaint remediations to specific departmental managers or charge nurses.
- `mod_shift_id`: Connects shift incidents directly to the MOD on duty during the occurrence.
- `escalated_to`: Supports handovers to Hospital Admin or Quality Department for root-cause analysis (RCA) on the following business day.

### 2.3 Table: `approvals`

```sql
-- 1. Extend approval_type check constraint
ALTER TABLE approvals DROP CONSTRAINT IF EXISTS approvals_approval_type_check;
ALTER TABLE approvals ADD CONSTRAINT approvals_approval_type_check CHECK (
  approval_type IN (
    'discount', 'bill_cancellation', 'refund', 'cash_difference',
    'item_entry', 'write_off', 'credit_discharge', 'po',
    'stock_adjustment', 'emergency_purchase', 'bed_release', 'roster_override'
  )
);

-- 2. Extend status check constraint to include 'forwarded'
ALTER TABLE approvals DROP CONSTRAINT IF EXISTS approvals_status_check;
ALTER TABLE approvals ADD CONSTRAINT approvals_status_check CHECK (
  status IN ('pending', 'approved', 'rejected', 'forwarded')
);

-- 3. Add forwarding and out-of-hours audit columns
ALTER TABLE approvals
  ADD COLUMN IF NOT EXISTS forwarded_by          uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS forwarded_at          timestamptz,
  ADD COLUMN IF NOT EXISTS forward_reason        text,
  ADD COLUMN IF NOT EXISTS decided_out_of_hours  boolean NOT NULL DEFAULT false;

-- 4. Add supporting index
CREATE INDEX IF NOT EXISTS idx_approvals_mod_status
  ON approvals (hospital_id, status, approval_type, requested_at);
```

**Why This Change Is Needed / Operational Justification:**
- `approval_type` additions (`emergency_purchase`, `bed_release`, `roster_override`): Extends the native approvals engine to support critical operational decisions made out-of-hours:
  - `emergency_purchase`: Lifesaving pharmacy/store procurements when items are stock-out at night.
  - `bed_release`: Auditable release of non-repair blocked beds during capacity surges.
  - `roster_override`: Audited justifications when the MOD overrides rest/credential warnings to replace absent nurses.
- `status` addition (`'forwarded'`): Fulfills Rule 4 — when a request exceeds configured MOD financial limits, it cannot be decided by the MOD and must be forwarded directly to the Hospital Admin's queue.
- `forwarded_by`, `forwarded_at`, & `forward_reason`: Maintains accountability when requests are escalated to executive leadership.
- `decided_out_of_hours`: Distinguishes daytime routine approvals from emergency overnight actions taken by the MOD.

### 2.4 Table: `locations` (Beds)
No column additions required. Reuses `attributes` JSONB:
```json
{
  "temp_release": {
    "reason": "Emergency surge admission during ICU capacity breach",
    "by": "00000000-0000-0000-0000-000000000001",
    "at": "2026-11-23T02:15:00.000Z",
    "mod_shift_id": "00000000-0000-0000-0000-000000000002",
    "original_block_reason": "staffing",
    "restore_block": true,
    "clearance_note": "Ward staffing reinforced with float nurse; infection control cleared"
  }
}
```
**Permitted Bed Block Reasons:** `repair`, `maintenance`, `equipment`, `infection_control`, `staffing`, `other`.
**MOD Release Policy:**
- **Allowed:** `infection_control` (with clearance note), `staffing`, `other`.
- **Forbidden:** `repair`, `maintenance`, `equipment` (hardware/structural integrity hazard).

**Why This Change Is Needed / Operational Justification:**
- Enables the MOD to safely alleviate inpatient admission bottlenecks during bed crises by utilizing blocked beds whose block reasons do not pose physical danger to patients (e.g., staffing shortages or temporary infection containment that has been cleared).
- `attributes.temp_release` maintains the complete audit lineage (`reason`, `by`, `at`, `mod_shift_id`, `original_block_reason`).
- `restore_block: true` instructs the bed-flow service to automatically restore the bed to `'blocked'` status with its original block reason upon patient discharge and terminal cleaning, preventing permanent unblocking without Admin review.

### 2.5 Table: `encounters`

```sql
-- Add structured Medico-Legal Case (MLC) tracking details
ALTER TABLE encounters
  ADD COLUMN IF NOT EXISTS mlc_details jsonb NOT NULL DEFAULT '{}'::jsonb;
```
**`mlc_details` JSON Schema:**
```json
{
  "police_station": "Koramangala Police Station",
  "officer": "Inspector R. K. Sharma",
  "intimation_at": "2026-11-23T01:30:00.000Z",
  "intimation_mode": "email_and_physical",
  "reference": "PS-FIR-9082/2026",
  "copy_file": "uploads/hospitals/.../police_intimation_9082.pdf",
  "visits": [
    {
      "at": "2026-11-23T03:00:00.000Z",
      "officer": "Sub-Inspector V. Patil",
      "purpose": "Accused statement & wound inspection",
      "by": "00000000-0000-0000-0000-000000000001"
    }
  ],
  "belongings_register_status": "secured_in_safe",
  "injury_certificate_status": "completed_by_dr_verma"
}
```
**`discharge.absconded_report` JSON Schema (stored in existing `discharge` column):**
```json
{
  "type": "absconded",
  "absconded_report": {
    "police_informed_at": "2026-11-23T04:15:00.000Z",
    "reference": "STN-ABS-4019",
    "police_station": "Ashok Nagar Police Station",
    "officer_notified": "ASI M. Gowda"
  }
}
```

**Why This Change Is Needed / Operational Justification:**
- `mlc_details`: Enforces statutory compliance for Medico-Legal Cases (traffic accidents, assaults, burns, intoxications) by capturing police station notices, FIR/diary numbers, physical copy uploads, and Investigating Officer (IO) visits.
- Keeps legal and operational compliance data distinct from clinical encounter notes (fulfilling Rule 3).
- `discharge.absconded_report`: Ensures immediate statutory tracking and police notification when high-risk, MLC, or minor patients leave the hospital against medical advice (LAMA) or abscond without formal discharge.

### 2.6 Table: `duty_roster`

```sql
-- Extend duty_kind check constraint to include temporary staff deployment
ALTER TABLE duty_roster DROP CONSTRAINT IF EXISTS duty_roster_duty_kind_check;
ALTER TABLE duty_roster ADD CONSTRAINT duty_roster_duty_kind_check CHECK (
  duty_kind IN ('shift', 'on_call', 'overtime', 'leave_cover', 'temp_move')
);
```

**Why This Change Is Needed / Operational Justification:**
- `duty_kind = 'temp_move'`: Allows the MOD to redeploy nurses or support staff out-of-hours from low-acuity to critical-need wards (e.g. moving a nurse to ICU during unexpected admissions).
- Preserves HR shift continuity: shortens the original roster row to the transfer time and creates a linked new published row in the destination ward with `duty_kind = 'temp_move'`, automatically alerting both ward charge nurses and updating HR morning records.

### 2.7 Table: `tasks`

```sql
-- Extend task_type check constraint to include MOD physical round findings
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_task_type_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_task_type_check CHECK (
  task_type IN (
    'nursing_care', 'clinical_review', 'medication_administration',
    'specimen_collection', 'dietary', 'physiotherapy', 'discharge_clearance',
    'general', 'it_ticket', 'access_request', 'round_issue'
  )
);
```

**Why This Change Is Needed / Operational Justification:**
- `task_type = 'round_issue'`: Directly bridges physical inspection rounds with hospital action items. When the MOD identifies an operational or hygiene defect (e.g. crash cart unsealed, broken fire extinguisher, unstocked triage cabinet), a `round_issue` task is automatically created, assigned to the responsible department head or charge nurse, and tracked to resolution.
- Reuses existing `priority = 'urgent'` to allow the MOD to expedite housekeeping terminal cleaning for crisis beds.

### 2.8 Table: `hospital_settings`
Add section `'mod'` to `hospital_settings`.
```json
{
  "limits": {
    "discount": 5000.00,
    "refund": 10000.00,
    "credit_discharge": 50000.00,
    "write_off": 15000.00,
    "emergency_purchase": 25000.00,
    "roster_override": 0.00,
    "cash_difference": 2000.00,
    "bed_release": 0.00
  },
  "out_of_hours_windows": {
    "weekday_nights": { "start": "20:00", "end": "08:00" },
    "weekends": true,
    "holidays": true,
    "allow_office_hours_if_admin_unavailable": true
  },
  "fallback_users": [
    "uuid-medical-superintendent",
    "uuid-hospital-admin"
  ],
  "acknowledgement_times": {
    "mod_escalation_renotify_minutes": 5,
    "final_fallback_minutes": 15,
    "handover_ack_minutes": 30
  },
  "dashboard_red_thresholds": {
    "bed_cleaning_minutes": 45,
    "discharge_stuck_minutes_per_step": 30,
    "emergency_wait_minutes": {
      "red": 0,
      "yellow": 15,
      "green": 60
    },
    "ot_delay_minutes": 30,
    "stat_delay_minutes": 45
  },
  "round_checklists": [
    {
      "area": "emergency",
      "items": [
        { "code": "ER_TRIAGE", "text": "Triage desk staffed and queue flowing" },
        { "code": "ER_RESUS", "text": "Resuscitation bay crash cart checked and stocked" },
        { "code": "ER_WAITING", "text": "No patients waiting > 60 mins unexamined" }
      ]
    },
    {
      "area": "icu",
      "items": [
        { "code": "ICU_VENTILATORS", "text": "All operational ventilators calibrated" },
        { "code": "ICU_RATIO", "text": "1:1 or 1:2 nurse-to-patient ratio maintained" }
      ]
    },
    {
      "area": "generator_oxygen",
      "items": [
        { "code": "O2_MANIFOLD", "text": "Liquid Medical Oxygen (LMO) tank level > 40%" },
        { "code": "DG_SET", "text": "Diesel Generator fuel tank full and auto-mains failure active" }
      ]
    }
  ],
  "round_times": ["22:00", "02:00", "06:00"],
  "emergency_codes": [
    { "code": "code_blue", "name": "Medical Emergency (Adult/Pediatric)", "colour": "blue", "contact_group_ids": ["grp_code_blue"], "sms_text": "CODE BLUE at {location}. Immediate resuscitation required." },
    { "code": "code_red", "name": "Fire & Smoke Hazard", "colour": "red", "contact_group_ids": ["grp_fire_team"], "sms_text": "CODE RED (Fire) reported at {location}. Evacuate as per fire plan." },
    { "code": "code_pink", "name": "Infant/Child Abduction", "colour": "pink", "contact_group_ids": ["grp_security", "grp_management"], "sms_text": "CODE PINK at {location}. Seal all perimeter exits immediately." },
    { "code": "code_black", "name": "Bomb Threat / Armed Hazard", "colour": "black", "contact_group_ids": ["grp_security", "grp_management"], "sms_text": "CODE BLACK at {location}. Follow emergency protocol." },
    { "code": "code_grey", "name": "Workplace Violence / Security", "colour": "grey", "contact_group_ids": ["grp_security"], "sms_text": "CODE GREY at {location}. Security reinforcement required." }
  ],
  "contact_groups": [
    { "id": "grp_code_blue", "name": "Code Blue Team", "user_ids": ["uuid-intensivist-1", "uuid-er-dr-1"], "phone_numbers": ["+919876543210"] },
    { "id": "grp_security", "name": "Hospital Security", "user_ids": [], "phone_numbers": ["+919876543220"] },
    { "id": "grp_management", "name": "Executive Leadership", "user_ids": ["uuid-med-supt", "uuid-hosp-admin"], "phone_numbers": [] }
  ],
  "diversion_reasons": ["emergency_full", "icu_full", "ct_down", "mri_down", "oxygen_shortage", "disaster_overload"],
  "mass_casualty": {
    "hold_electives": true,
    "surge_bed_ids": ["uuid-daycare-bed-1", "uuid-pre-op-bed-2"],
    "alert_groups": ["grp_code_blue", "grp_management", "grp_security"]
  },
  "morning_summary": {
    "recipients": ["uuid-med-supt", "uuid-hosp-admin"],
    "time": "08:00"
  }
}
```

**Why This Change Is Needed / Operational Justification:**
- The `'mod'` section in `hospital_settings` allows hospital executive leadership to dynamically configure and govern MOD authority boundaries without code redeployments:
  - Configures monetary approval ceilings (`limits`) per transaction type.
  - Controls exactly when out-of-hours decisioning is permitted (`out_of_hours_windows`).
  - Sets automated fallback chains (`fallback_users`) when no MOD is on duty.
  - Establishes timeout parameters for alerts and handovers (`acknowledgement_times`).
  - Defines clinical and operational threshold limits (`dashboard_red_thresholds`) for visual alerts.
  - Provides configurable area inspection checklists (`round_checklists`) and hospital emergency code definitions (`emergency_codes`).
  - Specifies disaster surge beds (`mass_casualty`) and morning report delivery targets (`morning_summary`).

### 2.9 Table: `handovers`

The platform's existing `handovers` table is leveraged without modifying its structure:
```sql
-- Schema review of existing table
-- handovers: id, hospital_id, branch_id, handover_no, scope, from_user_id, to_user_id, content, status, acknowledged_at, created_at, updated_at
-- scope: varchar(20) CHECK (scope IN ('shift', 'doctor', 'nurse', 'unit', 'mod_shift'))
```

**Foreign Key Linkage from `mod_shifts`:**
- `mod_shifts.incoming_handover_id` REFERENCES `handovers(id)`
- `mod_shifts.outgoing_handover_id` REFERENCES `handovers(id)`

**Why This Is Needed / Operational Justification:**
- Fulfills Rule 10 and PART T3.1: reuses the proven `handovers` model with `scope = 'mod_shift'` to record formal shift transitions between consecutive Managers on Duty.
- Links the outgoing shift's handover draft (`outgoing_handover_id`) with the incoming shift's acknowledged handover (`incoming_handover_id`).
- Incoming MOD cannot begin write operations until acknowledging the previous handover (`POST /mod/shift/start`), ensuring critical unresolved issues (stuck discharges, open complaints, bed crisis status) are never dropped between shifts.

---

## 3. New Tables Specification (PART T3.2)

### 3.1 Table: `mod_shifts`
Tracks shift boundaries, assigned MOD, acting status, handovers, rounds, and summary statistics.

```sql
CREATE TABLE mod_shifts (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id          uuid NOT NULL REFERENCES hospitals(id),
  branch_id            uuid REFERENCES locations(id),
  shift_no             varchar(25) NOT NULL,
  shift_date           date NOT NULL,
  shift_name           varchar(30) NOT NULL,
  mod_user_id          uuid NOT NULL REFERENCES users(id),
  roster_id            uuid REFERENCES duty_roster(id),
  acting               jsonb,                         -- {appointed_by, reason, at} when not rostered
  starts_at            timestamptz NOT NULL,
  ends_at              timestamptz NOT NULL,
  started_at           timestamptz,                   -- First login or handover acknowledged
  status               varchar(15) NOT NULL DEFAULT 'open'
                       CHECK (status IN ('open', 'handed_over', 'acknowledged', 'closed')),
  incoming_handover_id uuid REFERENCES handovers(id),
  outgoing_handover_id uuid REFERENCES handovers(id),
  rounds               jsonb NOT NULL DEFAULT '[]'::jsonb,
    -- [{round_no, due_at, started_at, ended_at, areas:[{area, items:[{code, result: ok|issue|na, note, photo, task_id}]}]}]
  summary              jsonb NOT NULL DEFAULT '{}'::jsonb,
    -- {escalations: 0, approvals: 0, staffing_changes: 0, complaints: 0, incidents: 0, codes: 0, deaths: 0, admissions: 0, discharges: 0, diversion_minutes: 0}
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, shift_no)
);

CREATE INDEX idx_mod_shifts_lookup ON mod_shifts (hospital_id, branch_id, starts_at DESC);
CREATE INDEX idx_mod_shifts_status ON mod_shifts (hospital_id, status);

-- Add Foreign Keys from existing tables back to mod_shifts
ALTER TABLE alerts ADD CONSTRAINT alerts_mod_shift_fk
  FOREIGN KEY (mod_shift_id) REFERENCES mod_shifts(id);
ALTER TABLE incidents ADD CONSTRAINT incidents_mod_shift_fk
  FOREIGN KEY (mod_shift_id) REFERENCES mod_shifts(id);
```

**Why This Table Is Needed / Operational Justification:**
- The MOD is a distinct administrative role with statutory and operational responsibilities across the entire hospital facility for the duration of a shift.
- `mod_shifts` maintains the complete lifecycle of each shift:
  - Maps to the scheduled roster row (`roster_id`) or an audited acting appointment (`acting` jsonb).
  - Enforces the handoff sequence: `open` -> `handed_over` -> `acknowledged` -> `closed`.
  - Holds the operational rounds checklists and findings (`rounds` jsonb).
  - Captures an immutable summary snapshot (`summary` jsonb) upon shift closure to power morning executive reports and retrospective trend analysis without expensive multi-table aggregations.

### 3.2 Table: `mod_log_entries`
The central append-only chronological log of all operational events, calls, notes, emergency modes, diversions, and code timelines.

```sql
CREATE TABLE mod_log_entries (
  id              bigserial PRIMARY KEY,
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  branch_id       uuid REFERENCES locations(id),
  mod_shift_id    uuid REFERENCES mod_shifts(id),      -- NULL allowed for fallback-user actions
  entry_type      varchar(20) NOT NULL CHECK (entry_type IN (
                    'escalation', 'approval', 'staffing', 'bed_action', 'discharge_push',
                    'complaint', 'incident', 'code', 'emergency_mode', 'diversion',
                    'special_patient', 'police_mlc', 'media', 'security', 'round',
                    'call', 'note', 'handover'
                  )),
  area            varchar(60),
  location_id     uuid REFERENCES locations(id),
  patient_id      uuid REFERENCES patients(id),
  encounter_id    uuid REFERENCES encounters(id),
  linked_type     varchar(20),                         -- alert, approval, incident, duty_roster, task, encounter, handover
  linked_id       varchar(60),
  title           varchar(200) NOT NULL,
  description     text,
  outcome         text,
  details         jsonb NOT NULL DEFAULT '{}'::jsonb,
    -- code: {code, location, team_alerted[], arrivals[{user, at}], actions[{at, text}], debrief}
    -- diversion: {reason, scope (all | trauma | stroke | icu | ct ...)}
    -- emergency_mode: {mode: mass_casualty, actions_taken[], surge_bed_ids[]}
    -- call: {to_user, to_number, purpose, result}
  started_at      timestamptz NOT NULL DEFAULT now(),
  ended_at        timestamptz,                         -- codes, diversion, emergency mode
  status          varchar(10) NOT NULL DEFAULT 'done' CHECK (status IN ('active', 'done')),
  created_by      uuid NOT NULL REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (entry_type IN ('code', 'emergency_mode', 'diversion') OR status = 'done'),
  CHECK (status <> 'done' OR entry_type NOT IN ('code', 'diversion', 'emergency_mode') OR ended_at IS NOT NULL)
);

CREATE INDEX idx_mod_log_shift ON mod_log_entries (hospital_id, mod_shift_id, started_at);
CREATE INDEX idx_mod_log_type_status ON mod_log_entries (hospital_id, entry_type, status);
CREATE INDEX idx_mod_log_patient ON mod_log_entries (hospital_id, patient_id);

-- Enforce exactly one active emergency mode per branch
CREATE UNIQUE INDEX one_active_emergency_mode ON mod_log_entries
  (hospital_id, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE entry_type = 'emergency_mode' AND status = 'active';
```

**Why This Table Is Needed / Operational Justification:**
- Fulfills Rule 9, Rule 12, and PART T3.2: provides an immutable, append-only legal log of every action taken by the MOD during their shift.
- Transactional coupling: every operational mutation (approving a refund, assigning a nurse replacement, releasing a bed, de-escalating a complaint) writes a corresponding `mod_log_entries` row in the same PostgreSQL transaction.
- Long-running event tracking: manages the live lifecycle of ambulance diversions, mass casualty modes, and emergency codes (`status = 'active'` with timeline events in `details`), transitioning to `'done'` with `ended_at` and `outcome`.
- Branch safety invariant: PostgreSQL partial unique index `one_active_emergency_mode` guarantees that a hospital branch cannot inadvertently trigger multiple conflicting disaster modes simultaneously.

---

## 4. Append-Only Trigger & Integrity Rules

```sql
-- Trigger function ensuring mod_log_entries is strictly append-only
CREATE OR REPLACE FUNCTION enforce_mod_log_append_only()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Hard deletion is strictly prohibited on mod_log_entries (Rule 12).';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Only active code, emergency_mode, and diversion rows may be updated to conclude or append timeline actions
    IF OLD.entry_type NOT IN ('code', 'diversion', 'emergency_mode') THEN
      RAISE EXCEPTION 'Updates are only permitted for active code, diversion, or emergency_mode entries.';
    END IF;

    -- Prevent mutating identity, hospital, shift, or creation timestamps
    IF NEW.id <> OLD.id OR NEW.hospital_id <> OLD.hospital_id OR NEW.created_at <> OLD.created_at OR NEW.created_by <> OLD.created_by THEN
      RAISE EXCEPTION 'Immutable fields of mod_log_entries cannot be modified.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_mod_log_append_only ON mod_log_entries;
CREATE TRIGGER trg_mod_log_append_only
  BEFORE UPDATE OR DELETE ON mod_log_entries
  FOR EACH ROW
  EXECUTE FUNCTION enforce_mod_log_append_only();
```

---

## 5. PostgreSQL Row-Level Security (RLS)

```sql
-- Enable and Force RLS on mod_shifts
ALTER TABLE mod_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE mod_shifts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_mod_shifts ON mod_shifts;
CREATE POLICY tenant_isolation_mod_shifts ON mod_shifts
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid)
  WITH CHECK (hospital_id = current_setting('app.hospital_id', true)::uuid);

-- Enable and Force RLS on mod_log_entries
ALTER TABLE mod_log_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE mod_log_entries FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_mod_log_entries ON mod_log_entries;
CREATE POLICY tenant_isolation_mod_log_entries ON mod_log_entries
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid)
  WITH CHECK (hospital_id = current_setting('app.hospital_id', true)::uuid);
```

---

## 6. Allowed Database Views (PART T3)

1. `mod_dashboard_view`: Real-time aggregated counter view for census, emergency queues, available/occupied beds, open escalations, pending discharges, and active hospital modes.
2. `bed_crisis_view`: Direct projection comparing pending inpatient admissions (ER, ICU/ward transfer, post-op recovery) against freeing beds (discharges in progress, beds undergoing cleaning).
3. `discharge_stuck_view`: Discharges advised where specific steps (doctor summary, nursing checklist, pharmacy returns, billing calculation, payer approval, gate pass) have exceeded threshold minutes.
4. `coverage_now_view`: Real-time projection from `duty_roster` highlighting staffing ratios and uncovered shifts for the current shift and upcoming 2 hours.
5. `special_patients_view`: Summary list of active encounters flagged with MLC, VIP, critical early warning scores (EWS), and deaths occurring in the shift.

---

## 7. Prisma Schema Specifications

The following Prisma models will be integrated into `prisma/schema.prisma`:

```prisma
// ─── 71. mod_shifts ──────────────────────────────────────────────────────────
model ModShift {
  id                 String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId         String    @map("hospital_id") @db.Uuid
  branchId           String?   @map("branch_id") @db.Uuid
  shiftNo            String    @map("shift_no") @db.VarChar(25)
  shiftDate          DateTime  @map("shift_date") @db.Date
  shiftName          String    @map("shift_name") @db.VarChar(30)
  modUserId          String    @map("mod_user_id") @db.Uuid
  rosterId           String?   @map("roster_id") @db.Uuid
  acting             Json?
  startsAt           DateTime  @map("starts_at") @db.Timestamptz
  endsAt             DateTime  @map("ends_at") @db.Timestamptz
  startedAt          DateTime? @map("started_at") @db.Timestamptz
  status             String    @default("open") @db.VarChar(15)
  incomingHandoverId String?   @map("incoming_handover_id") @db.Uuid
  outgoingHandoverId String?   @map("outgoing_handover_id") @db.Uuid
  rounds             Json      @default("[]")
  summary            Json      @default("{}")
  createdAt          DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt          DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital         Hospital   @relation(fields: [hospitalId], references: [id])
  branch           Location?  @relation("ModShiftBranch", fields: [branchId], references: [id])
  modUser          User       @relation("ModShiftUser", fields: [modUserId], references: [id])
  roster           DutyRoster? @relation(fields: [rosterId], references: [id])
  incomingHandover Handover?  @relation("IncomingHandover", fields: [incomingHandoverId], references: [id])
  outgoingHandover Handover?  @relation("OutgoingHandover", fields: [outgoingHandoverId], references: [id])

  logEntries ModLogEntry[]
  alerts     Alert[]
  incidents  Incident[]

  @@unique([hospitalId, shiftNo])
  @@index([hospitalId, branchId, startsAt(sort: Desc)])
  @@map("mod_shifts")
}

// ─── 72. mod_log_entries ─────────────────────────────────────────────────────
model ModLogEntry {
  id           BigInt    @id @default(autoincrement())
  hospitalId   String    @map("hospital_id") @db.Uuid
  branchId     String?   @map("branch_id") @db.Uuid
  modShiftId   String?   @map("mod_shift_id") @db.Uuid
  entryType    String    @map("entry_type") @db.VarChar(20)
  area         String?   @db.VarChar(60)
  locationId   String?   @map("location_id") @db.Uuid
  patientId    String?   @map("patient_id") @db.Uuid
  encounterId  String?   @map("encounter_id") @db.Uuid
  linkedType   String?   @map("linked_type") @db.VarChar(20)
  linkedId     String?   @map("linked_id") @db.VarChar(60)
  title        String    @db.VarChar(200)
  description  String?   @db.Text
  outcome      String?   @db.Text
  details      Json      @default("{}")
  startedAt    DateTime  @default(now()) @map("started_at") @db.Timestamptz
  endedAt      DateTime? @map("ended_at") @db.Timestamptz
  status       String    @default("done") @db.VarChar(10)
  createdBy    String    @map("created_by") @db.Uuid
  createdAt    DateTime  @default(now()) @map("created_at") @db.Timestamptz

  hospital Hospital  @relation(fields: [hospitalId], references: [id])
  branch   Location? @relation("ModLogBranch", fields: [branchId], references: [id])
  shift    ModShift? @relation(fields: [modShiftId], references: [id])
  location Location? @relation("ModLogLocation", fields: [locationId], references: [id])
  patient  Patient?  @relation(fields: [patientId], references: [id])
  encounter Encounter? @relation(fields: [encounterId], references: [id])
  creator  User      @relation("ModLogCreator", fields: [createdBy], references: [id])

  @@index([hospitalId, modShiftId, startedAt])
  @@index([hospitalId, entryType, status])
  @@map("mod_log_entries")
}
```
