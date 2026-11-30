-- Doctor Portal Backend Migration
-- 12 New Tables + Schema Alterations (service_orders, encounters) + RLS Policies + Immutability Triggers + Views

-- 1. Schema Changes to existing tables (PART T3.1)

-- 1.1 service_orders
ALTER TABLE service_orders ALTER COLUMN order_type TYPE varchar(15);
ALTER TABLE service_orders DROP CONSTRAINT IF EXISTS service_orders_order_type_check;
ALTER TABLE service_orders ADD CONSTRAINT service_orders_order_type_check
  CHECK (order_type IN ('lab','radiology','procedure','diet','nursing_task','consult','blood'));

ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS clinical_question text;
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS result_status varchar(12) NOT NULL DEFAULT 'none';
ALTER TABLE service_orders DROP CONSTRAINT IF EXISTS service_orders_result_status_check;
ALTER TABLE service_orders ADD CONSTRAINT service_orders_result_status_check
  CHECK (result_status IN ('none','pending','preliminary','final','amended'));

ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS result_ready_at timestamptz;
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS is_critical boolean NOT NULL DEFAULT false;
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS critical_ack_by uuid REFERENCES users(id);
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS critical_ack_at timestamptz;
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES users(id);
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS review_comment text;
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS consult_to_user_id uuid REFERENCES users(id);
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS consult_speciality varchar(30);
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS consult_reply_note_id uuid;
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}';

-- 1.2 encounters
ALTER TABLE encounters ADD COLUMN IF NOT EXISTS revenue_doctor_id uuid REFERENCES users(id);
ALTER TABLE encounters ADD COLUMN IF NOT EXISTS expired_at timestamptz;
ALTER TABLE encounters DROP CONSTRAINT IF EXISTS encounters_status_check;
ALTER TABLE encounters ADD CONSTRAINT encounters_status_check
  CHECK (status IN ('booked','open','admitted','in_consultation','awaiting_results','completed','discharge_advised','discharged','closed','cancelled','merged','expired'));

-- 2. The Exactly 12 New Tables (PART T3.2)

-- 2.1 clinical_notes
CREATE TABLE IF NOT EXISTS clinical_notes (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id         uuid NOT NULL REFERENCES hospitals(id),
  patient_id          uuid NOT NULL REFERENCES patients(id),
  encounter_id        uuid NOT NULL REFERENCES encounters(id),
  note_type           varchar(25) NOT NULL CHECK (note_type IN
                      ('opd_consultation','emergency','admission','round',
                       'consult_request','consult_reply','pre_anaesthesia',
                       'operation','anaesthesia_record','procedure','transfer',
                       'death','resuscitation','lama_advice','referral_out',
                       'discharge_summary','delivery','newborn_exam',
                       'icu_daily','daycare_plan','daycare_session','addendum')),
  content             jsonb NOT NULL,
  free_text           text,
  author_id           uuid NOT NULL REFERENCES users(id),
  author_role         varchar(50) NOT NULL,
  written_at          timestamptz NOT NULL DEFAULT now(),
  applies_at          timestamptz NOT NULL DEFAULT now(),
  late_entry          boolean NOT NULL DEFAULT false,
  status              varchar(15) NOT NULL DEFAULT 'draft' CHECK (status IN
                      ('draft','signed','cosign_pending','cosigned','returned','amended')),
  signed_at           timestamptz,
  cosign_required     boolean NOT NULL DEFAULT false,
  cosigner_id         uuid REFERENCES users(id),
  cosign_due_at       timestamptz,
  cosigned_at         timestamptz,
  cosign_comment      text,
  previous_version_id uuid REFERENCES clinical_notes(id),
  amend_reason        text,
  parent_note_id      uuid REFERENCES clinical_notes(id),
  surgery_id          uuid,
  restricted          boolean NOT NULL DEFAULT false,
  attachments         jsonb NOT NULL DEFAULT '[]',
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_clinical_notes_lookup ON clinical_notes (hospital_id, encounter_id, note_type);
CREATE INDEX IF NOT EXISTS idx_clinical_notes_cosign ON clinical_notes (hospital_id, cosigner_id, status);
CREATE INDEX IF NOT EXISTS idx_clinical_notes_patient ON clinical_notes (hospital_id, patient_id);

-- Link service_orders.consult_reply_note_id FK now that clinical_notes exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_service_orders_consult_reply'
  ) THEN
    ALTER TABLE service_orders
      ADD CONSTRAINT fk_service_orders_consult_reply
      FOREIGN KEY (consult_reply_note_id) REFERENCES clinical_notes(id);
  END IF;
END $$;

-- 2.2 diagnoses
CREATE TABLE IF NOT EXISTS diagnoses (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id   uuid NOT NULL REFERENCES hospitals(id),
  patient_id    uuid NOT NULL REFERENCES patients(id),
  encounter_id  uuid REFERENCES encounters(id),
  code          varchar(15),
  text          varchar(300) NOT NULL,
  dx_type       varchar(12) NOT NULL CHECK (dx_type IN ('provisional','final','secondary')),
  is_primary    boolean NOT NULL DEFAULT false,
  status        varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','resolved','error')),
  recorded_by   uuid NOT NULL REFERENCES users(id),
  recorded_at   timestamptz NOT NULL DEFAULT now(),
  resolved_at   timestamptz
);

CREATE INDEX IF NOT EXISTS idx_diagnoses_patient_status ON diagnoses (hospital_id, patient_id, status);
CREATE INDEX IF NOT EXISTS idx_diagnoses_encounter ON diagnoses (hospital_id, encounter_id);

-- 2.3 allergies
CREATE TABLE IF NOT EXISTS allergies (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id  uuid NOT NULL REFERENCES hospitals(id),
  patient_id   uuid NOT NULL REFERENCES patients(id),
  category     varchar(10) NOT NULL CHECK (category IN ('drug','food','other')),
  substance    varchar(150) NOT NULL,
  drug_code    varchar(40),
  reaction     varchar(200),
  severity     varchar(10) CHECK (severity IN ('mild','moderate','severe')),
  source       varchar(15) NOT NULL CHECK (source IN ('patient_told','documented')),
  status       varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  verified_by  uuid REFERENCES users(id),
  verified_at  timestamptz,
  created_by   uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_allergies_patient ON allergies (hospital_id, patient_id, status);

-- 2.4 medication_orders
CREATE TABLE IF NOT EXISTS medication_orders (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id       uuid NOT NULL REFERENCES hospitals(id),
  patient_id        uuid NOT NULL REFERENCES patients(id),
  encounter_id      uuid NOT NULL REFERENCES encounters(id),
  prescription_no   varchar(25) NOT NULL,
  context           varchar(10) NOT NULL CHECK (context IN ('opd','ipd','discharge','emergency')),
  line_no           int NOT NULL,
  drug_code         varchar(40),
  is_free_text      boolean NOT NULL DEFAULT false,
  name              varchar(200) NOT NULL,
  form_prefix       varchar(10) NOT NULL,
  strength          varchar(60),
  composition       varchar(300),
  dose              varchar(40),
  dose_unit         varchar(15),
  pattern           varchar(30),
  frequency_code    varchar(20) NOT NULL,
  route             varchar(20) NOT NULL,
  timing            varchar(40),
  duration_value    int,
  duration_unit     varchar(10) CHECK (duration_unit IN ('days','weeks','months','continue')),
  quantity          numeric(10,2),
  instruction       varchar(300),
  substitution_ok   boolean NOT NULL DEFAULT true,
  order_kind        varchar(10) NOT NULL DEFAULT 'scheduled' CHECK (order_kind IN ('scheduled','prn','stat','infusion')),
  infusion          jsonb,
  prn_max_per_day   int,
  start_at          timestamptz,
  stop_at           timestamptz,
  controlled_drug   boolean NOT NULL DEFAULT false,
  prescriber_id     uuid NOT NULL REFERENCES users(id),
  status            varchar(12) NOT NULL DEFAULT 'draft' CHECK (status IN
                    ('draft','signed','verified','active','held','modified','stopped',
                     'completed','cancelled')),
  signed_at         timestamptz,
  stop_reason       text,
  replaced_by_id    uuid REFERENCES medication_orders(id),
  pharmacy_status   varchar(20) CHECK (pharmacy_status IN
                    ('pending','verified','dispensed','partly_dispensed','out_of_stock','substituted')),
  pharmacy_note     text,
  overrides         jsonb NOT NULL DEFAULT '[]',
  verbal_order      boolean NOT NULL DEFAULT false,
  entered_by        uuid REFERENCES users(id),
  cosign_due_at     timestamptz,
  cosigned_at       timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_med_orders_encounter ON medication_orders (hospital_id, encounter_id, status);
CREATE INDEX IF NOT EXISTS idx_med_orders_prescription ON medication_orders (hospital_id, prescription_no);
CREATE INDEX IF NOT EXISTS idx_med_orders_patient ON medication_orders (hospital_id, patient_id);

-- 2.5 observations
CREATE TABLE IF NOT EXISTS observations (
  id              bigserial PRIMARY KEY,
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  patient_id      uuid NOT NULL REFERENCES patients(id),
  encounter_id    uuid NOT NULL REFERENCES encounters(id),
  obs_type        varchar(20) NOT NULL,
  value_num       numeric(10,2),
  value_text      varchar(100),
  unit            varchar(15),
  abnormal        boolean NOT NULL DEFAULT false,
  recorded_at     timestamptz NOT NULL,
  entered_at      timestamptz NOT NULL DEFAULT now(),
  recorded_by     uuid NOT NULL REFERENCES users(id),
  recorded_role   varchar(50) NOT NULL,
  set_id          uuid,
  status          varchar(10) NOT NULL DEFAULT 'valid' CHECK (status IN ('valid','corrected')),
  corrected_by_id bigint REFERENCES observations(id)
);

CREATE INDEX IF NOT EXISTS idx_observations_trend ON observations (hospital_id, encounter_id, obs_type, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_observations_set ON observations (hospital_id, set_id);

-- 2.6 surgeries
CREATE TABLE IF NOT EXISTS surgeries (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id           uuid NOT NULL REFERENCES hospitals(id),
  patient_id            uuid NOT NULL REFERENCES patients(id),
  encounter_id          uuid NOT NULL REFERENCES encounters(id),
  surgery_no            varchar(25) NOT NULL,
  procedure_code        varchar(40) NOT NULL,
  procedure_name        varchar(200) NOT NULL,
  side_site             varchar(60),
  team                  jsonb NOT NULL,
  anaesthesia_type      varchar(15) CHECK (anaesthesia_type IN ('ga','spinal','epidural','local','sedation','none')),
  ot_room_id            uuid REFERENCES locations(id),
  planned_start         timestamptz NOT NULL,
  planned_minutes       int,
  actual                jsonb NOT NULL DEFAULT '{}',
  readiness             jsonb NOT NULL DEFAULT '{}',
  implants              jsonb NOT NULL DEFAULT '[]',
  blood_required        jsonb,
  package_price_item_id uuid REFERENCES price_items(id),
  priority              varchar(10) NOT NULL DEFAULT 'elective' CHECK (priority IN ('elective','urgent','emergency')),
  status                varchar(15) NOT NULL DEFAULT 'requested' CHECK (status IN
                        ('requested','scheduled','in_preop','in_ot','in_recovery',
                         'completed','cancelled','postponed')),
  cancel_reason         text,
  created_by            uuid REFERENCES users(id),
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, surgery_no)
);

CREATE INDEX IF NOT EXISTS idx_surgeries_schedule ON surgeries (hospital_id, planned_start, ot_room_id);
CREATE INDEX IF NOT EXISTS idx_surgeries_encounter ON surgeries (hospital_id, encounter_id);

-- Link clinical_notes.surgery_id FK to surgeries
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'notes_surgery_fk'
  ) THEN
    ALTER TABLE clinical_notes
      ADD CONSTRAINT notes_surgery_fk
      FOREIGN KEY (surgery_id) REFERENCES surgeries(id);
  END IF;
END $$;

-- 2.7 handovers
CREATE TABLE IF NOT EXISTS handovers (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  scope           varchar(20) NOT NULL CHECK (scope IN
                  ('doctor_shift','nurse_shift','transfer','mod_shift','lab_shift',
                   'pharmacy_shift','reception_shift','it_shift')),
  from_user_id    uuid NOT NULL REFERENCES users(id),
  to_user_id      uuid REFERENCES users(id),
  ward_ids        uuid[] NOT NULL DEFAULT '{}',
  encounter_id    uuid REFERENCES encounters(id),
  shift_date      date,
  shift_name      varchar(30),
  content         jsonb NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  ack_due_at      timestamptz,
  acknowledged_by uuid REFERENCES users(id),
  acknowledged_at timestamptz,
  status          varchar(15) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','acknowledged','escalated'))
);

CREATE INDEX IF NOT EXISTS idx_handovers_user_status ON handovers (hospital_id, to_user_id, status);
CREATE INDEX IF NOT EXISTS idx_handovers_shift ON handovers (hospital_id, shift_date, scope);

-- 2.8 alerts
CREATE TABLE IF NOT EXISTS alerts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  patient_id      uuid REFERENCES patients(id),
  encounter_id    uuid REFERENCES encounters(id),
  alert_type      varchar(40) NOT NULL,
  level           smallint NOT NULL DEFAULT 1,
  message         text NOT NULL,
  source_type     varchar(30),
  source_id       varchar(60),
  to_user_id      uuid REFERENCES users(id),
  to_role_code    varchar(50),
  ack_due_at      timestamptz,
  acknowledged_by uuid REFERENCES users(id),
  acknowledged_at timestamptz,
  action_note     text,
  escalations     jsonb NOT NULL DEFAULT '[]',
  status          varchar(15) NOT NULL DEFAULT 'open' CHECK (status IN ('open','acknowledged','escalated','closed')),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_alerts_user_status ON alerts (hospital_id, to_user_id, status);
CREATE INDEX IF NOT EXISTS idx_alerts_escalation ON alerts (hospital_id, status, ack_due_at);

-- 2.9 favourites
CREATE TABLE IF NOT EXISTS favourites (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id   uuid NOT NULL REFERENCES hospitals(id),
  owner_user_id uuid REFERENCES users(id),
  department_id uuid REFERENCES departments(id),
  kind          varchar(25) NOT NULL CHECK (kind IN
                ('medicine','prescription_template','order_set','note_template','advice')),
  name          varchar(120) NOT NULL,
  content       jsonb NOT NULL,
  shared        boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (owner_user_id IS NOT NULL OR department_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_favourites_owner ON favourites (hospital_id, owner_user_id, kind);
CREATE INDEX IF NOT EXISTS idx_favourites_dept ON favourites (hospital_id, department_id, kind) WHERE shared = true;

-- 2.10 last_viewed
CREATE TABLE IF NOT EXISTS last_viewed (
  hospital_id  uuid NOT NULL REFERENCES hospitals(id),
  user_id      uuid NOT NULL REFERENCES users(id),
  encounter_id uuid NOT NULL REFERENCES encounters(id),
  viewed_at    timestamptz NOT NULL,
  PRIMARY KEY (user_id, encounter_id)
);

CREATE INDEX IF NOT EXISTS idx_last_viewed_encounter ON last_viewed (hospital_id, encounter_id);

-- 2.11 access_grants
CREATE TABLE IF NOT EXISTS access_grants (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id   uuid NOT NULL REFERENCES hospitals(id),
  grant_type    varchar(12) NOT NULL CHECK (grant_type IN ('delegation','break_glass')),
  from_user_id  uuid REFERENCES users(id),
  to_user_id    uuid NOT NULL REFERENCES users(id),
  patient_id    uuid REFERENCES patients(id),
  scope         jsonb NOT NULL DEFAULT '{}',
  reason        text,
  valid_from    timestamptz NOT NULL,
  valid_to      timestamptz NOT NULL,
  status        varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended','revoked')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_access_grants_lookup ON access_grants (hospital_id, to_user_id, status, valid_to);

-- 2.12 duty_roster
CREATE TABLE IF NOT EXISTS duty_roster (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id  uuid NOT NULL REFERENCES hospitals(id),
  user_id      uuid NOT NULL REFERENCES users(id),
  role_group   varchar(20) NOT NULL,
  duty_date    date NOT NULL,
  shift_name   varchar(30) NOT NULL,
  starts_at    timestamptz NOT NULL,
  ends_at      timestamptz NOT NULL,
  ward_ids     uuid[] NOT NULL DEFAULT '{}',
  on_call      boolean NOT NULL DEFAULT false,
  status       varchar(10) NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','swapped','cancelled')),
  created_by   uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, starts_at)
);

CREATE INDEX IF NOT EXISTS idx_duty_roster_window ON duty_roster (hospital_id, starts_at, ends_at);

-- 3. Row Level Security (RLS) on all 12 tables
DO $$
DECLARE
  tbl text;
  tables text[] := ARRAY[
    'clinical_notes',
    'diagnoses',
    'allergies',
    'medication_orders',
    'observations',
    'surgeries',
    'handovers',
    'alerts',
    'favourites',
    'last_viewed',
    'access_grants',
    'duty_roster'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I;', tbl || '_tenant_isolation', tbl);
    EXECUTE format('CREATE POLICY %I ON %I USING (hospital_id = current_setting(''app.hospital_id'', true)::uuid);', tbl || '_tenant_isolation', tbl);
  END LOOP;
END $$;

-- 4. Signed Immutability Database Trigger
CREATE OR REPLACE FUNCTION trg_prevent_signed_clinical_update()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status IN ('signed', 'cosigned') AND NEW.content <> OLD.content THEN
    RAISE EXCEPTION 'SIGNED_RECORD_IMMUTABLE: Signed clinical notes cannot be modified. Create an amendment with previous_version_id.'
      USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_clinical_notes_immutable ON clinical_notes;
CREATE TRIGGER trg_clinical_notes_immutable
BEFORE UPDATE ON clinical_notes
FOR EACH ROW EXECUTE FUNCTION trg_prevent_signed_clinical_update();

-- 5. Permitted Database Views
CREATE OR REPLACE VIEW patient_summary AS
SELECT
  p.id AS patient_id,
  p.hospital_id,
  p.patient_no,
  p.full_name,
  p.gender,
  p.dob,
  p.flags,
  (
    SELECT json_agg(json_build_object('substance', a.substance, 'severity', a.severity, 'reaction', a.reaction))
    FROM allergies a
    WHERE a.patient_id = p.id AND a.status = 'active'
  ) AS active_allergies,
  (
    SELECT json_agg(json_build_object('code', d.code, 'text', d.text, 'type', d.dx_type, 'is_primary', d.is_primary))
    FROM diagnoses d
    WHERE d.patient_id = p.id AND d.status = 'active'
  ) AS active_diagnoses
FROM patients p;

CREATE OR REPLACE VIEW results_pending_review AS
SELECT
  so.id AS order_id,
  so.hospital_id,
  so.encounter_id,
  so.patient_id,
  so.order_no,
  so.order_type,
  so.service_code,
  so.service_name,
  so.result_status,
  so.result_ready_at,
  so.is_critical,
  so.reviewed_at,
  e.doctor_user_id AS attending_doctor_id,
  e.encounter_no,
  p.patient_no,
  p.full_name AS patient_name
FROM service_orders so
JOIN encounters e ON e.id = so.encounter_id
JOIN patients p ON p.id = so.patient_id
WHERE so.result_status IN ('preliminary', 'final', 'amended')
  AND so.reviewed_at IS NULL;

CREATE OR REPLACE VIEW my_patients AS
SELECT
  e.id AS encounter_id,
  e.hospital_id,
  e.encounter_no,
  e.encounter_type,
  e.status AS encounter_status,
  e.patient_id,
  p.patient_no,
  p.full_name AS patient_name,
  p.gender,
  p.dob,
  e.doctor_user_id,
  e.care_team,
  e.current_bed_id,
  e.admitted_at,
  e.discharged_at,
  e.revenue_doctor_id
FROM encounters e
JOIN patients p ON p.id = e.patient_id
WHERE e.status = 'open';
