-- Manager on Duty (MOD) Portal Backend Migration
-- Exactly 2 New Tables (mod_shifts, mod_log_entries)
-- + Schema Alterations (alerts, incidents, approvals, encounters, duty_roster, tasks, handovers, hospital_settings)
-- + PostgreSQL RLS Policies + Append-Only Trigger + Allowed Analytical Views

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Create the 2 New Tables (PART T3.2)
-- ─────────────────────────────────────────────────────────────────────────────

-- 1.1 mod_shifts
CREATE TABLE IF NOT EXISTS mod_shifts (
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
  started_at           timestamptz,                   -- first login / handover acknowledged
  status               varchar(15) NOT NULL DEFAULT 'open'
                       CHECK (status IN ('open', 'handed_over', 'acknowledged', 'closed')),
  incoming_handover_id uuid REFERENCES handovers(id),
  outgoing_handover_id uuid REFERENCES handovers(id),
  rounds               jsonb NOT NULL DEFAULT '[]'::jsonb,
    -- [{round_no, due_at, started_at, ended_at, areas:[{area, items:[{code, result: ok|issue|na, note, photo, task_id}]}]}]
  summary              jsonb NOT NULL DEFAULT '{}'::jsonb,
    -- counts snapshot at close (escalations, approvals, staffing, complaints, incidents, codes, deaths, admissions, discharges, diversion minutes)
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_mod_shifts_hospital_shift_no UNIQUE (hospital_id, shift_no)
);

CREATE INDEX IF NOT EXISTS idx_mod_shifts_lookup ON mod_shifts (hospital_id, branch_id, starts_at DESC);
CREATE INDEX IF NOT EXISTS idx_mod_shifts_status ON mod_shifts (hospital_id, status);

-- 1.2 mod_log_entries
CREATE TABLE IF NOT EXISTS mod_log_entries (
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
  CONSTRAINT chk_mod_log_status_type CHECK (entry_type IN ('code', 'emergency_mode', 'diversion') OR status = 'done'),
  CONSTRAINT chk_mod_log_done_ended CHECK (status <> 'done' OR entry_type NOT IN ('code', 'diversion', 'emergency_mode') OR ended_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_mod_log_shift ON mod_log_entries (hospital_id, mod_shift_id, started_at);
CREATE INDEX IF NOT EXISTS idx_mod_log_type_status ON mod_log_entries (hospital_id, entry_type, status);
CREATE INDEX IF NOT EXISTS idx_mod_log_patient ON mod_log_entries (hospital_id, patient_id);

CREATE UNIQUE INDEX IF NOT EXISTS one_active_emergency_mode ON mod_log_entries
  (hospital_id, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE entry_type = 'emergency_mode' AND status = 'active';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Alterations to Existing Tables (PART T3.1)
-- ─────────────────────────────────────────────────────────────────────────────

-- 2.1 alerts
ALTER TABLE alerts
  ADD COLUMN IF NOT EXISTS assigned_to   uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS closed_by     uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS closed_at     timestamptz,
  ADD COLUMN IF NOT EXISTS mod_shift_id  uuid REFERENCES mod_shifts(id),
  ADD COLUMN IF NOT EXISTS mod_level_at  timestamptz;

ALTER TABLE alerts DROP CONSTRAINT IF EXISTS alerts_mod_closure_check;
ALTER TABLE alerts ADD CONSTRAINT alerts_mod_closure_check CHECK (
  status <> 'closed' OR mod_level_at IS NULL OR action_note IS NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_alerts_mod_level ON alerts (hospital_id, mod_level_at, status);

-- 2.2 incidents
ALTER TABLE incidents DROP CONSTRAINT IF EXISTS incidents_incident_type_check;
ALTER TABLE incidents ADD CONSTRAINT incidents_incident_type_check CHECK (
  incident_type::text = ANY (ARRAY[
    'fall'::text, 'medication_error'::text, 'equipment_failure'::text, 'sentinel_event'::text,
    'transfusion_reaction'::text, 'contrast_reaction'::text, 'wrong_patient'::text,
    'needle_stick'::text, 'pressure_sore'::text, 'violence'::text, 'complaint'::text,
    'it_downtime'::text, 'device_loss'::text, 'fire'::text, 'missing_patient'::text,
    'bomb_threat'::text, 'security'::text, 'code_event'::text, 'other'::text
  ]::text[])
);

ALTER TABLE incidents DROP CONSTRAINT IF EXISTS incidents_status_check;
ALTER TABLE incidents ADD CONSTRAINT incidents_status_check CHECK (
  status IN ('reported', 'under_review', 'resolved', 'closed')
);

ALTER TABLE incidents
  ADD COLUMN IF NOT EXISTS complaint      jsonb,
  ADD COLUMN IF NOT EXISTS department_id  uuid REFERENCES departments(id),
  ADD COLUMN IF NOT EXISTS mod_shift_id   uuid REFERENCES mod_shifts(id),
  ADD COLUMN IF NOT EXISTS assigned_to    uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS escalated_to   varchar(20);

CREATE INDEX IF NOT EXISTS idx_incidents_mod_shift ON incidents (hospital_id, mod_shift_id, incident_type);

-- 2.3 approvals
ALTER TABLE approvals DROP CONSTRAINT IF EXISTS approvals_approval_type_check;
ALTER TABLE approvals ADD CONSTRAINT approvals_approval_type_check
  CHECK (approval_type::text = ANY (ARRAY[
    'discount'::text, 'refund'::text, 'bill_cancellation'::text,
    'credit_discharge'::text, 'write_off'::text, 'referral_commission'::text,
    'expenditure'::text, 'cash_difference'::text, 'purchase_order'::text,
    'stock_adjustment'::text, 'price_exception'::text, 'role_change'::text,
    'mod_review'::text, 'supplier_return'::text,
    'payment_out'::text, 'payer_write_off'::text,
    'roster_swap'::text, 'roster_override'::text,
    'salary_advance'::text, 'payroll_run'::text,
    'exit_settlement'::text, 'leave_long'::text,
    'emergency_purchase'::text, 'bed_release'::text
  ]::text[]));

ALTER TABLE approvals DROP CONSTRAINT IF EXISTS approvals_status_check;
ALTER TABLE approvals ADD CONSTRAINT approvals_status_check CHECK (
  status IN ('pending', 'approved', 'rejected', 'forwarded')
);

ALTER TABLE approvals
  ADD COLUMN IF NOT EXISTS forwarded_by         uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS forwarded_at         timestamptz,
  ADD COLUMN IF NOT EXISTS forward_reason       text,
  ADD COLUMN IF NOT EXISTS decided_out_of_hours boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_approvals_mod_status ON approvals (hospital_id, status, approval_type);

-- 2.4 encounters
ALTER TABLE encounters
  ADD COLUMN IF NOT EXISTS mlc_details jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 2.5 duty_roster
ALTER TABLE duty_roster DROP CONSTRAINT IF EXISTS duty_roster_duty_kind_check;
ALTER TABLE duty_roster ADD CONSTRAINT duty_roster_duty_kind_check CHECK (
  duty_kind IN ('shift', 'on_call', 'overtime', 'leave_cover', 'temp_move')
);

-- 2.6 tasks
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_task_type_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_task_type_check CHECK (
  task_type IN (
    'housekeeping','mrd_deficiency','inspection_action','maintenance','repair','nursing',
    'sample_collection','recollection','home_collection','imaging_prep','portable_request',
    'it_ticket','access_request','round_issue','other'
  )
);

-- 2.7 handovers
ALTER TABLE handovers DROP CONSTRAINT IF EXISTS handovers_scope_check;
ALTER TABLE handovers ADD CONSTRAINT handovers_scope_check CHECK (
  scope IN (
    'doctor_shift', 'doctor_cross_cover', 'nurse_shift', 'lab_shift',
    'radiology_shift', 'pharmacy_shift', 'accounts_shift', 'cashier_shift',
    'accounts', 'it_shift', 'it', 'mod_shift'
  )
);

-- 2.8 hospital_settings
ALTER TABLE hospital_settings DROP CONSTRAINT IF EXISTS hospital_settings_section_check;
ALTER TABLE hospital_settings ADD CONSTRAINT hospital_settings_section_check
  CHECK (section::text = ANY (ARRAY[
    'counters'::text, 'pricing'::text, 'clinical'::text, 'nursing'::text, 'mrd'::text,
    'store'::text, 'notifications'::text, 'inspections'::text, 'subscription'::text,
    'lab'::text, 'lab_interfaces'::text, 'print'::text, 'setup_wizard'::text, 'shifts'::text,
    'live_tracking'::text, 'escalation'::text, 'cash_ledger'::text, 'profile'::text,
    'opd'::text, 'numbering'::text, 'pharmacy'::text, 'billing'::text, 'radiology'::text,
    'pacs'::text, 'accounts'::text, 'hr'::text, 'it'::text, 'mod'::text
  ]::text[]));

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Row-Level Security (RLS) Policies
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE mod_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE mod_shifts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mod_shifts_tenant_isolation ON mod_shifts;
CREATE POLICY mod_shifts_tenant_isolation ON mod_shifts
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid)
  WITH CHECK (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE mod_log_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE mod_log_entries FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mod_log_entries_tenant_isolation ON mod_log_entries;
CREATE POLICY mod_log_entries_tenant_isolation ON mod_log_entries
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid)
  WITH CHECK (hospital_id = current_setting('app.hospital_id', true)::uuid);

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Append-Only Trigger on mod_log_entries
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION enforce_mod_log_append_only()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Hard deletion is strictly prohibited on mod_log_entries (Rule 12).';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.entry_type NOT IN ('code', 'diversion', 'emergency_mode') THEN
      RAISE EXCEPTION 'Updates are only permitted for active code, diversion, or emergency_mode entries.';
    END IF;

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

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Analytical Views (PART T3)
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE VIEW bed_crisis_view AS
SELECT
  b.hospital_id,
  b.branch_id,
  COUNT(*) FILTER (WHERE b.location_type = 'bed' AND b.bed_status = 'available') AS available_beds,
  COUNT(*) FILTER (WHERE b.location_type = 'bed' AND b.bed_status = 'cleaning') AS cleaning_beds,
  COUNT(*) FILTER (WHERE b.location_type = 'bed' AND b.bed_status = 'reserved') AS reserved_beds,
  COUNT(*) FILTER (WHERE b.location_type = 'bed' AND b.bed_status = 'occupied') AS occupied_beds,
  COUNT(*) FILTER (WHERE b.location_type = 'bed' AND b.bed_status = 'blocked') AS blocked_beds,
  COUNT(*) FILTER (WHERE b.location_type = 'bed' AND b.attributes->'temp_release' IS NOT NULL) AS temp_released_beds
FROM locations b
WHERE b.location_type = 'bed' AND b.status = 'active'
GROUP BY b.hospital_id, b.branch_id;
