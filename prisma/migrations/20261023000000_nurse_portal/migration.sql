-- Nurse Portal Backend Migration
-- Exactly 5 New Tables + Schema Alterations (observations, clinical_notes, tasks, handovers) + RLS Policies + Immutability Triggers + Allowed Views

-- 1. Schema Changes to existing tables (PART T3.1)

-- 1.1 observations
ALTER TABLE observations ALTER COLUMN obs_type TYPE varchar(30);
ALTER TABLE observations ADD COLUMN IF NOT EXISTS sub_type varchar(30);
ALTER TABLE observations ADD COLUMN IF NOT EXISTS note varchar(200);
ALTER TABLE observations ADD COLUMN IF NOT EXISTS downtime_entry boolean NOT NULL DEFAULT false;

-- 1.2 clinical_notes
ALTER TABLE clinical_notes ALTER COLUMN note_type TYPE varchar(40);
ALTER TABLE clinical_notes DROP CONSTRAINT IF EXISTS clinical_notes_note_type_check;
ALTER TABLE clinical_notes ADD CONSTRAINT clinical_notes_note_type_check
  CHECK (note_type IN (
    'opd_consultation','emergency','admission','round',
    'consult_request','consult_reply','pre_anaesthesia',
    'operation','anaesthesia_record','procedure','transfer',
    'death','resuscitation','lama_advice','referral_out',
    'discharge_summary','delivery','newborn_exam',
    'icu_daily','daycare_plan','daycare_session','addendum','other',
    'nursing_note','nursing_admission_assessment','risk_assessment',
    'care_plan','care_plan_evaluation','preop_checklist',
    'ot_safety_checklist','ot_counts','recovery_record',
    'transfusion_record','transfer_handover','discharge_education',
    'last_offices','body_handover','belongings','partograph_summary',
    'delivery_nursing','dialysis_session','triage'
  ));
ALTER TABLE clinical_notes ADD COLUMN IF NOT EXISTS downtime_entry boolean NOT NULL DEFAULT false;

-- 1.3 tasks
ALTER TABLE tasks ALTER COLUMN task_type TYPE varchar(25);
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_task_type_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_task_type_check
  CHECK (task_type IN ('housekeeping','mrd_deficiency','inspection_action','maintenance','repair','nursing','sample_collection','other'));

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS patient_id uuid REFERENCES patients(id);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS encounter_id uuid REFERENCES encounters(id);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS service_order_id uuid REFERENCES service_orders(id);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS care_plan_note_id uuid REFERENCES clinical_notes(id);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS not_done_reason text;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS carried_over_count int NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS delegated_from uuid REFERENCES users(id);

CREATE INDEX IF NOT EXISTS idx_tasks_nurse_encounter ON tasks (hospital_id, encounter_id, status, due_at);

-- 1.4 handovers
ALTER TABLE handovers DROP CONSTRAINT IF EXISTS handovers_scope_check;
ALTER TABLE handovers ADD CONSTRAINT handovers_scope_check
  CHECK (scope IN ('doctor_shift','nurse_shift','transfer','mod_shift','lab_shift','pharmacy_shift','reception_shift','it_shift','break_cover'));


-- 2. The Exactly 5 New Tables (PART T3.2)

-- 2.1 medication_administrations
CREATE TABLE IF NOT EXISTS medication_administrations (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id          uuid NOT NULL REFERENCES hospitals(id),
  patient_id           uuid NOT NULL REFERENCES patients(id),
  encounter_id         uuid NOT NULL REFERENCES encounters(id),
  medication_order_id  uuid REFERENCES medication_orders(id),   -- NULL only for blood transfusion
  service_order_id     uuid REFERENCES service_orders(id),      -- blood orders
  kind                 varchar(15) NOT NULL CHECK (kind IN
                       ('scheduled','prn','stat','infusion_event','transfusion')),
  due_at               timestamptz,                             -- scheduled doses
  status               varchar(15) NOT NULL DEFAULT 'due' CHECK (status IN
                       ('due','given','not_given','held','refused','late','cancelled','in_progress','completed')),
  given_at             timestamptz,
  given_by             uuid REFERENCES users(id),
  dose_given           varchar(40),
  dose_unit            varchar(15),
  route                varchar(20),
  site                 varchar(40),
  batch_no             varchar(40),
  reason               varchar(200),                            -- not given / held / refused / late / PRN reason
  prn_effect           varchar(200),
  prn_effect_at        timestamptz,
  double_checked_by    uuid REFERENCES users(id),               -- high-alert
  witnessed_by         uuid REFERENCES users(id),               -- controlled drug
  identity_method      varchar(6) CHECK (identity_method IN ('scan','manual')),
  infusion             jsonb,                                   -- {event: start|rate_change|bag_change|stop, rate, unit, volume}
  transfusion          jsonb,                                   -- {unit_no, checkers[2], start, end, volume, vitals[], reaction}
  change_flag          boolean NOT NULL DEFAULT false,          -- schedule changed by doctor (needs nurse ack)
  change_ack_by        uuid REFERENCES users(id),
  change_ack_at        timestamptz,
  correction_of_id     uuid REFERENCES medication_administrations(id),
  correction_reason    text,
  downtime_entry       boolean NOT NULL DEFAULT false,
  created_at           timestamptz NOT NULL DEFAULT now(),
  CHECK (double_checked_by IS NULL OR double_checked_by <> given_by),
  CHECK (witnessed_by IS NULL OR witnessed_by <> given_by)
);

CREATE INDEX IF NOT EXISTS idx_med_admin_encounter_due ON medication_administrations (hospital_id, encounter_id, due_at);
CREATE INDEX IF NOT EXISTS idx_med_admin_status_due ON medication_administrations (hospital_id, status, due_at);

-- 2.2 nurse_assignments
CREATE TABLE IF NOT EXISTS nurse_assignments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  ward_id         uuid NOT NULL REFERENCES locations(id),
  nurse_user_id   uuid NOT NULL REFERENCES users(id),
  bed_ids         uuid[] NOT NULL,
  shift_date      date NOT NULL,
  shift_name      varchar(30) NOT NULL,
  valid_from      timestamptz NOT NULL,
  valid_to        timestamptz NOT NULL,
  assignment_type varchar(15) NOT NULL DEFAULT 'primary' CHECK (assignment_type IN
                  ('primary','break_cover','reassignment')),
  assigned_by     uuid NOT NULL REFERENCES users(id),
  status          varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended','cancelled')),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_nurse_assign_nurse_valid ON nurse_assignments (hospital_id, nurse_user_id, valid_from, valid_to);
CREATE INDEX IF NOT EXISTS idx_nurse_assign_beds_gin ON nurse_assignments USING gin (bed_ids);

-- 2.3 patient_devices
CREATE TABLE IF NOT EXISTS patient_devices (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id    uuid NOT NULL REFERENCES hospitals(id),
  patient_id     uuid NOT NULL REFERENCES patients(id),
  encounter_id   uuid NOT NULL REFERENCES encounters(id),
  device_type    varchar(20) NOT NULL CHECK (device_type IN
                 ('iv_cannula','central_line','urinary_catheter','ng_tube',
                  'drain','tracheostomy','wound','pressure_sore','other')),
  site           varchar(80),
  size           varchar(30),
  inserted_at    timestamptz,
  inserted_by    uuid REFERENCES users(id),
  review_due_at  timestamptz,
  details        jsonb NOT NULL DEFAULT '{}',   -- wound stage, size cm, dressing
  checks         jsonb NOT NULL DEFAULT '[]',   -- [{at, by, condition, output_ml, photo}]
  removed_at     timestamptz,
  removed_by     uuid REFERENCES users(id),
  removal_reason varchar(200),
  status         varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','removed')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_patient_devices_status_review ON patient_devices (hospital_id, encounter_id, status, review_due_at);

-- 2.4 incidents
CREATE TABLE IF NOT EXISTS incidents (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  branch_id       uuid REFERENCES locations(id),
  incident_no     varchar(20) NOT NULL,
  incident_type   varchar(25) NOT NULL CHECK (incident_type IN
                  ('fall','medication_error','wrong_patient','needle_stick',
                   'pressure_sore','transfusion_reaction','equipment_failure',
                   'violence','complaint','other')),
  patient_id      uuid REFERENCES patients(id),
  encounter_id    uuid REFERENCES encounters(id),
  occurred_at     timestamptz NOT NULL,
  location_id     uuid REFERENCES locations(id),
  description     text NOT NULL,
  harm_level      varchar(10) NOT NULL CHECK (harm_level IN ('none','minor','moderate','severe','death')),
  immediate_action text,
  informed        jsonb NOT NULL DEFAULT '[]',     -- [{role, user_id, at}]
  reported_by     uuid NOT NULL REFERENCES users(id),
  status          varchar(15) NOT NULL DEFAULT 'reported' CHECK (status IN ('reported','under_review','closed')),
  review          jsonb NOT NULL DEFAULT '{}',     -- findings, actions, reviewed_by, closed_at
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, incident_no)
);

-- 2.5 controlled_drug_register
CREATE TABLE IF NOT EXISTS controlled_drug_register (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id      uuid NOT NULL REFERENCES hospitals(id),
  ward_id          uuid NOT NULL REFERENCES locations(id),
  item_id          uuid NOT NULL REFERENCES items(id),
  shift_date       date NOT NULL,
  shift_name       varchar(30) NOT NULL,
  opening_balance  numeric(10,2) NOT NULL,
  received         numeric(10,2) NOT NULL DEFAULT 0,
  given            numeric(10,2) NOT NULL DEFAULT 0,   -- from administrations
  wasted           numeric(10,2) NOT NULL DEFAULT 0,
  returned         numeric(10,2) NOT NULL DEFAULT 0,
  closing_balance  numeric(10,2),
  counted_balance  numeric(10,2),
  checked_by       uuid[] NOT NULL DEFAULT '{}',        -- two nurses
  discrepancy      numeric(10,2),
  discrepancy_action text,
  entries          jsonb NOT NULL DEFAULT '[]',          -- [{type: receive|give|waste|return, qty, admin_id, witness, at}]
  status           varchar(15) NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','discrepancy')),
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, ward_id, item_id, shift_date, shift_name)
);


-- 3. Row-Level Security (RLS) for the 5 New Tables

ALTER TABLE medication_administrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_administrations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS med_admin_tenant_isolation ON medication_administrations;
CREATE POLICY med_admin_tenant_isolation ON medication_administrations
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE nurse_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE nurse_assignments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nurse_assign_tenant_isolation ON nurse_assignments;
CREATE POLICY nurse_assign_tenant_isolation ON nurse_assignments
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE patient_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_devices FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS patient_devices_tenant_isolation ON patient_devices;
CREATE POLICY patient_devices_tenant_isolation ON patient_devices
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE incidents FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS incidents_tenant_isolation ON incidents;
CREATE POLICY incidents_tenant_isolation ON incidents
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE controlled_drug_register ENABLE ROW LEVEL SECURITY;
ALTER TABLE controlled_drug_register FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS controlled_drug_tenant_isolation ON controlled_drug_register;
CREATE POLICY controlled_drug_tenant_isolation ON controlled_drug_register
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);


-- 4. Triggers for Immutability and Corrections

CREATE OR REPLACE FUNCTION trg_block_immutable_administration()
RETURNS TRIGGER AS $$
BEGIN
  -- Allow transitions from 'due' to execution statuses
  IF OLD.status = 'due' AND NEW.status IN ('given', 'not_given', 'held', 'refused', 'late', 'cancelled', 'in_progress', 'completed') THEN
    RETURN NEW;
  END IF;

  -- Allow updating PRN effect on given dose
  IF OLD.status = 'given' AND OLD.prn_effect IS NULL AND NEW.prn_effect IS NOT NULL THEN
    RETURN NEW;
  END IF;

  -- Allow acknowledging doctor schedule changes
  IF OLD.change_flag = true AND NEW.change_ack_by IS NOT NULL THEN
    RETURN NEW;
  END IF;

  -- Allow updating transfusion reaction or vitals in transfusion JSON
  IF OLD.kind = 'transfusion' AND OLD.status IN ('in_progress', 'completed') THEN
    RETURN NEW;
  END IF;

  -- Allow setting correction link on old row
  IF NEW.correction_reason IS NOT NULL AND OLD.correction_reason IS NULL THEN
    RETURN NEW;
  END IF;

  -- Otherwise, block any update to executed rows
  RAISE EXCEPTION 'Executed medication administration record is permanently immutable. Use strike-through correction.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS check_medication_administration_immutability ON medication_administrations;
CREATE TRIGGER check_medication_administration_immutability
BEFORE UPDATE ON medication_administrations
FOR EACH ROW EXECUTE FUNCTION trg_block_immutable_administration();


-- 5. Allowed Views (mar_view, ward_board_view, my_patients_view, io_balance_view)

CREATE OR REPLACE VIEW mar_view AS
SELECT
  ma.id AS administration_id,
  ma.hospital_id,
  ma.patient_id,
  ma.encounter_id,
  ma.medication_order_id,
  ma.kind,
  ma.due_at,
  ma.status,
  ma.given_at,
  ma.given_by,
  ma.dose_given,
  ma.dose_unit,
  ma.route,
  ma.site,
  ma.batch_no,
  ma.reason,
  ma.prn_effect,
  ma.prn_effect_at,
  ma.double_checked_by,
  ma.witnessed_by,
  ma.change_flag,
  ma.change_ack_by,
  ma.change_ack_at,
  ma.correction_of_id,
  mo.name AS medication_name,
  mo.strength,
  mo.frequency_code,
  mo.controlled_drug,
  mo.status AS order_status
FROM medication_administrations ma
LEFT JOIN medication_orders mo ON mo.id = ma.medication_order_id;

CREATE OR REPLACE VIEW ward_board_view AS
SELECT
  loc.id AS bed_id,
  loc.hospital_id,
  loc.code AS bed_code,
  loc.name AS bed_name,
  loc.bed_status,
  loc.parent_id AS room_id,
  room.parent_id AS ward_id,
  enc.id AS encounter_id,
  enc.encounter_no,
  p.id AS patient_id,
  p.patient_no,
  p.full_name AS patient_name,
  p.gender,
  p.dob,
  p.flags AS patient_flags,
  enc.status AS encounter_status,
  enc.admitted_at
FROM locations loc
LEFT JOIN locations room ON room.id = loc.parent_id
LEFT JOIN encounters enc ON enc.current_bed_id = loc.id AND enc.status IN ('admitted', 'open', 'in_consultation')
LEFT JOIN patients p ON p.id = enc.patient_id
WHERE loc.location_type = 'bed';

CREATE OR REPLACE VIEW io_balance_view AS
SELECT
  hospital_id,
  encounter_id,
  sub_type,
  obs_type,
  SUM(COALESCE(value_num, 0)) AS total_volume,
  DATE(recorded_at) AS record_date
FROM observations
WHERE obs_type IN ('intake', 'output') AND status = 'valid'
GROUP BY hospital_id, encounter_id, sub_type, obs_type, DATE(recorded_at);
