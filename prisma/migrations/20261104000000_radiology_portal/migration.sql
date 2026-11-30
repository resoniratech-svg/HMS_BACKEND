-- Radiology Portal Backend Migration
-- Exactly 4 New Tables + Schema Alterations (service_orders, locations, qc_runs, parties, tasks, handovers, favourites, incidents, hospital_settings) + btree_gist Exclusion Constraint + RLS Policies + Immutability Trigger + Allowed Views

-- 0. Enable btree_gist extension for slot exclusion constraints
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1. Schema Changes to existing tables (PART T3.1)

-- 1.1 service_orders
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS rad_status varchar(15)
  CHECK (rad_status IN (
    'awaiting_payment','to_schedule','scheduled','checked_in',
    'on_hold','in_progress','scanned','images_received',
    'preliminary','signed','released','no_show','cancelled'
  ));

CREATE INDEX IF NOT EXISTS idx_service_orders_rad_worklist
  ON service_orders (hospital_id, order_type, rad_status, priority);

-- 1.2 locations (add 'imaging_room' to location_type check)
ALTER TABLE locations DROP CONSTRAINT IF EXISTS locations_location_type_check;
ALTER TABLE locations ADD CONSTRAINT locations_location_type_check
  CHECK (location_type IN ('branch', 'building', 'floor', 'ward', 'room', 'bed', 'counter', 'store', 'ot', 'queue_screen', 'imaging_room'));

-- 1.3 qc_runs (department and entry_type check)
ALTER TABLE qc_runs ADD COLUMN IF NOT EXISTS department varchar(12) NOT NULL DEFAULT 'lab'
  CHECK (department IN ('lab','radiology'));
ALTER TABLE qc_runs ALTER COLUMN entry_type TYPE varchar(20);
ALTER TABLE qc_runs DROP CONSTRAINT IF EXISTS qc_runs_entry_type_check;
ALTER TABLE qc_runs ADD CONSTRAINT qc_runs_entry_type_check
  CHECK (entry_type IN ('internal_qc','eqas','calibration','maintenance','breakdown','startup_check','quality_check','kit_check'));

-- 1.4 parties (add 'reading_partner' to party_type check)
ALTER TABLE parties DROP CONSTRAINT IF EXISTS parties_party_type_check;
ALTER TABLE parties ADD CONSTRAINT parties_party_type_check
  CHECK (party_type IN ('insurer', 'tpa', 'supplier', 'corporate', 'referral_partner', 'lab_partner', 'reading_partner'));

-- 1.5 tasks (add 'imaging_prep' and 'portable_request' to task_type check)
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_task_type_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_task_type_check
  CHECK (task_type IN ('housekeeping','mrd_deficiency','inspection_action','maintenance','repair','nursing','sample_collection','recollection','home_collection','imaging_prep','portable_request','other'));

-- 1.6 handovers (add 'radiology_shift' to scope check)
ALTER TABLE handovers DROP CONSTRAINT IF EXISTS handovers_scope_check;
ALTER TABLE handovers ADD CONSTRAINT handovers_scope_check
  CHECK (scope IN ('doctor_shift','doctor_cross_cover','nurse_shift','lab_shift','radiology_shift'));

-- 1.7 favourites (add 'radiology_template' to kind check)
ALTER TABLE favourites DROP CONSTRAINT IF EXISTS favourites_kind_check;
ALTER TABLE favourites ADD CONSTRAINT favourites_kind_check
  CHECK (kind IN ('medicine','prescription_template','prescription','order_set','note_template','clinical_note','advice','lab_template','radiology_template'));

-- 1.8 incidents (add 'contrast_reaction' to incident_type check)
ALTER TABLE incidents DROP CONSTRAINT IF EXISTS incidents_incident_type_check;
ALTER TABLE incidents ADD CONSTRAINT incidents_incident_type_check
  CHECK (incident_type IN ('fall','medication_error','equipment_failure','sentinel_event','transfusion_reaction','contrast_reaction','other'));

-- 1.9 hospital_settings (add 'radiology' and 'pacs' to section check)
ALTER TABLE hospital_settings DROP CONSTRAINT IF EXISTS hospital_settings_section_check;
ALTER TABLE hospital_settings ADD CONSTRAINT hospital_settings_section_check
  CHECK (section IN (
    'counters', 'pricing', 'clinical', 'nursing', 'mrd', 'store',
    'notifications', 'inspections', 'subscription', 'lab', 'lab_interfaces',
    'print', 'setup_wizard', 'shifts', 'live_tracking', 'escalation',
    'cash_ledger', 'profile', 'opd', 'numbering', 'pharmacy', 'billing',
    'radiology', 'pacs'
  ));


-- 2. The Exactly 4 New Tables (PART T3.2)

-- 2.1 imaging_studies
CREATE TABLE IF NOT EXISTS imaging_studies (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id        uuid NOT NULL REFERENCES hospitals(id),
  branch_id          uuid REFERENCES locations(id),
  accession_no       varchar(25) NOT NULL,
  order_ids          uuid[] NOT NULL,
  patient_id         uuid NOT NULL REFERENCES patients(id),
  encounter_id       uuid NOT NULL REFERENCES encounters(id),
  procedure_code     varchar(40) NOT NULL,
  procedure_name     varchar(200) NOT NULL,
  modality           varchar(15) NOT NULL CHECK (modality IN
                     ('xray','ct','mri','usg','mammography','fluoroscopy','dexa','other')),
  body_part          varchar(60),
  side               varchar(10) CHECK (side IN ('left','right','bilateral','na')),
  room_id            uuid REFERENCES locations(id),
  machine_code       varchar(40),
  scheduled_start    timestamptz,
  scheduled_end      timestamptz,
  walk_in            boolean NOT NULL DEFAULT false,
  preparation        jsonb NOT NULL DEFAULT '{}',
  checked_in_at      timestamptz,
  checked_in_by      uuid REFERENCES users(id),
  identity_method    varchar(6) CHECK (identity_method IN ('scan','manual')),
  weight_kg          numeric(6,2),
  safety             jsonb NOT NULL DEFAULT '{}',
  consents           jsonb NOT NULL DEFAULT '[]',
  protocol           varchar(200),
  protocolled_by     uuid REFERENCES users(id),
  technician_id      uuid REFERENCES users(id),
  started_at         timestamptz,
  ended_at           timestamptz,
  contrast           jsonb,
  sedation_given     jsonb,
  radiation_dose     jsonb,
  repeats            jsonb NOT NULL DEFAULT '[]',
  images             jsonb NOT NULL DEFAULT '{}',
  portable           jsonb,
  teleradiology      jsonb,
  media_issues       jsonb NOT NULL DEFAULT '[]',
  status             varchar(16) NOT NULL DEFAULT 'to_schedule' CHECK (status IN
                     ('to_schedule','scheduled','checked_in','on_hold','in_progress',
                      'scanned','images_received','reported','cancelled','no_show')),
  cancel_reason      text,
  created_by         uuid,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, accession_no)
);

CREATE INDEX IF NOT EXISTS idx_imaging_studies_status_sched
  ON imaging_studies (hospital_id, status, scheduled_start);

CREATE INDEX IF NOT EXISTS idx_imaging_studies_order_ids
  ON imaging_studies USING gin (order_ids);

-- Exclusion constraint for slot double-booking protection
ALTER TABLE imaging_studies DROP CONSTRAINT IF EXISTS no_slot_overlap;
ALTER TABLE imaging_studies ADD CONSTRAINT no_slot_overlap
  EXCLUDE USING gist (room_id WITH =, machine_code WITH =,
    tstzrange(scheduled_start, scheduled_end) WITH &&)
  WHERE (status IN ('scheduled','checked_in','in_progress') AND scheduled_start IS NOT NULL);

-- 2.2 radiology_reports
CREATE TABLE IF NOT EXISTS radiology_reports (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id          uuid NOT NULL REFERENCES hospitals(id),
  report_no            varchar(25) NOT NULL,
  study_id             uuid NOT NULL REFERENCES imaging_studies(id),
  patient_id           uuid NOT NULL REFERENCES patients(id),
  encounter_id         uuid NOT NULL REFERENCES encounters(id),
  version              int NOT NULL DEFAULT 1,
  status               varchar(12) NOT NULL DEFAULT 'draft' CHECK (status IN
                       ('draft','preliminary','signed','amended','superseded')),
  technique            text,
  comparison           text,
  comparison_study_ids uuid[] NOT NULL DEFAULT '{}',
  findings             text,
  impression           text NOT NULL DEFAULT '',
  recommendations      text,
  measurements         jsonb NOT NULL DEFAULT '{}',
  template_id          uuid REFERENCES favourites(id),
  is_critical          boolean NOT NULL DEFAULT false,
  critical_calls       jsonb NOT NULL DEFAULT '[]',
  author_id            uuid REFERENCES users(id),
  partner_author       jsonb,
  signed_by            uuid REFERENCES users(id),
  signed_at            timestamptz,
  addenda              jsonb NOT NULL DEFAULT '[]',
  previous_version_id  uuid REFERENCES radiology_reports(id),
  amend_reason         text,
  second_opinion       jsonb,
  released             jsonb NOT NULL DEFAULT '{}',
  print_count          int NOT NULL DEFAULT 0,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, report_no, version)
);

CREATE INDEX IF NOT EXISTS idx_radiology_reports_study_version
  ON radiology_reports (hospital_id, study_id, version DESC);

CREATE INDEX IF NOT EXISTS idx_radiology_reports_status
  ON radiology_reports (hospital_id, status);

-- Report immutability function and trigger
CREATE OR REPLACE FUNCTION enforce_radiology_report_immutability()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status IN ('signed', 'superseded') THEN
    -- Allow appending to addenda
    IF NEW.addenda IS DISTINCT FROM OLD.addenda AND
       jsonb_array_length(NEW.addenda) > jsonb_array_length(OLD.addenda) AND
       NEW.technique = OLD.technique AND
       NEW.findings = OLD.findings AND
       NEW.impression = OLD.impression THEN
      RETURN NEW;
    END IF;

    -- Allow updating released metadata, print_count, critical_calls, or is_critical
    IF (NEW.released IS DISTINCT FROM OLD.released OR 
        NEW.print_count IS DISTINCT FROM OLD.print_count OR 
        NEW.critical_calls IS DISTINCT FROM OLD.critical_calls OR
        NEW.is_critical IS DISTINCT FROM OLD.is_critical) AND
       NEW.technique = OLD.technique AND
       NEW.findings = OLD.findings AND
       NEW.impression = OLD.impression THEN
      RETURN NEW;
    END IF;

    -- Allow transition from signed to superseded when amendment signed
    IF OLD.status = 'signed' AND NEW.status = 'superseded' THEN
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'ALREADY_SIGNED: Signed radiology reports are immutable. Use addendum or amendment.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_radiology_report_immutability ON radiology_reports;
CREATE TRIGGER trg_radiology_report_immutability
  BEFORE UPDATE ON radiology_reports
  FOR EACH ROW
  EXECUTE FUNCTION enforce_radiology_report_immutability();

-- 2.3 obstetric_forms
CREATE TABLE IF NOT EXISTS obstetric_forms (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id         uuid NOT NULL REFERENCES hospitals(id),
  register_no         varchar(25) NOT NULL,
  study_id            uuid NOT NULL UNIQUE REFERENCES imaging_studies(id),
  patient_id          uuid NOT NULL REFERENCES patients(id),
  machine_code        varchar(40) NOT NULL,
  form_data           jsonb NOT NULL,
  patient_declaration jsonb,
  doctor_declaration  jsonb,
  status              varchar(10) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','complete')),
  completed_at        timestamptz,
  completed_by        uuid REFERENCES users(id),
  created_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, register_no)
);

CREATE INDEX IF NOT EXISTS idx_obstetric_forms_patient
  ON obstetric_forms (hospital_id, patient_id);

-- 2.4 staff_dose_records
CREATE TABLE IF NOT EXISTS staff_dose_records (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id   uuid NOT NULL REFERENCES hospitals(id),
  user_id       uuid NOT NULL REFERENCES users(id),
  badge_no      varchar(30) NOT NULL,
  period_from   date NOT NULL,
  period_to     date NOT NULL,
  dose_msv      numeric(8,3),
  over_limit    boolean NOT NULL DEFAULT false,
  report_file   jsonb,
  notes         text,
  created_by    uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, user_id, period_from)
);

CREATE INDEX IF NOT EXISTS idx_staff_dose_records_user
  ON staff_dose_records (hospital_id, user_id, period_from DESC);


-- 3. Row-Level Security (RLS) Policies

ALTER TABLE imaging_studies ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_studies FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS imaging_studies_tenant_isolation ON imaging_studies;
CREATE POLICY imaging_studies_tenant_isolation ON imaging_studies
  FOR ALL USING (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid)
  WITH CHECK (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid);

ALTER TABLE radiology_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE radiology_reports FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS radiology_reports_tenant_isolation ON radiology_reports;
CREATE POLICY radiology_reports_tenant_isolation ON radiology_reports
  FOR ALL USING (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid)
  WITH CHECK (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid);

ALTER TABLE obstetric_forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE obstetric_forms FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS obstetric_forms_tenant_isolation ON obstetric_forms;
CREATE POLICY obstetric_forms_tenant_isolation ON obstetric_forms
  FOR ALL USING (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid)
  WITH CHECK (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid);

ALTER TABLE staff_dose_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_dose_records FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_dose_records_tenant_isolation ON staff_dose_records;
CREATE POLICY staff_dose_records_tenant_isolation ON staff_dose_records
  FOR ALL USING (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid)
  WITH CHECK (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid);


-- 4. Database Views (PART T3.2)

CREATE OR REPLACE VIEW radiology_worklist_view AS
SELECT
  so.id AS order_id,
  so.hospital_id,
  so.order_no,
  so.service_code,
  so.service_name,
  so.priority,
  so.payment_status,
  so.rad_status,
  so.tat_due_at,
  so.clinical_question,
  so.details,
  p.id AS patient_id,
  p.patient_no,
  p.full_name AS patient_name,
  p.gender,
  p.dob,
  e.id AS encounter_id,
  e.encounter_no,
  e.encounter_type,
  ist.id AS study_id,
  ist.accession_no,
  ist.modality,
  ist.body_part,
  ist.side,
  ist.room_id,
  ist.machine_code,
  ist.scheduled_start,
  ist.scheduled_end,
  ist.status AS study_status
FROM service_orders so
JOIN patients p ON so.patient_id = p.id
JOIN encounters e ON so.encounter_id = e.id
LEFT JOIN imaging_studies ist ON so.id = ANY(ist.order_ids)
WHERE so.order_type = 'radiology'
  AND so.status NOT IN ('cancelled');

CREATE OR REPLACE VIEW reporting_queue_view AS
SELECT
  ist.id AS study_id,
  ist.hospital_id,
  ist.accession_no,
  ist.procedure_code,
  ist.procedure_name,
  ist.modality,
  ist.body_part,
  ist.status AS study_status,
  ist.ended_at AS scanned_at,
  p.patient_no,
  p.full_name AS patient_name,
  e.encounter_no,
  e.encounter_type,
  rr.id AS report_id,
  rr.report_no,
  rr.status AS report_status,
  rr.version,
  ROUND(EXTRACT(EPOCH FROM (now() - COALESCE(ist.ended_at, ist.created_at))) / 60) AS waiting_minutes
FROM imaging_studies ist
JOIN patients p ON ist.patient_id = p.id
JOIN encounters e ON ist.encounter_id = e.id
LEFT JOIN radiology_reports rr ON ist.id = rr.study_id AND rr.version = (
  SELECT MAX(version) FROM radiology_reports WHERE study_id = ist.id
)
WHERE ist.status IN ('scanned', 'images_received')
   OR (rr.status = 'preliminary');

CREATE OR REPLACE VIEW room_calendar_view AS
SELECT
  ist.id AS study_id,
  ist.hospital_id,
  ist.room_id,
  ist.machine_code,
  ist.accession_no,
  ist.modality,
  ist.procedure_name,
  ist.scheduled_start,
  ist.scheduled_end,
  ist.status,
  p.patient_no,
  p.full_name AS patient_name
FROM imaging_studies ist
JOIN patients p ON ist.patient_id = p.id
WHERE ist.scheduled_start IS NOT NULL
  AND ist.status IN ('scheduled', 'checked_in', 'in_progress');
