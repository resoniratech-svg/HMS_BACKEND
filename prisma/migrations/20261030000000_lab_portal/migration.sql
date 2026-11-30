-- Laboratory Portal Backend Migration
-- Exactly 7 New Tables + Schema Alterations (service_orders, parties, tasks, hospital_settings, charges) + RLS Policies + Immutability Trigger + Allowed Views

-- 1. Schema Changes to existing tables (PART T3.1)

-- 1.1 service_orders
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS lab_status varchar(25)
  CHECK (lab_status IN ('awaiting_payment','to_collect','collected','in_transit','received','rejected','in_process','entered','verified','approved','released','sent_out','cancelled'));
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS tat_due_at timestamptz;
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS restricted boolean NOT NULL DEFAULT false;
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS addon_of_order_id uuid REFERENCES service_orders(id);
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS addon_status varchar(12)
  CHECK (addon_status IN ('requested','confirmed','declined'));

CREATE INDEX IF NOT EXISTS idx_service_orders_lab_worklist
  ON service_orders (hospital_id, order_type, lab_status, priority);

-- 1.2 parties (add 'lab_partner' to party_type check)
ALTER TABLE parties DROP CONSTRAINT IF EXISTS parties_party_type_check;
ALTER TABLE parties ADD CONSTRAINT parties_party_type_check
  CHECK (party_type IN ('insurer', 'tpa', 'supplier', 'corporate', 'referral_partner', 'lab_partner'));

-- 1.3 tasks (add 'recollection' and 'home_collection' to task_type check)
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_task_type_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_task_type_check
  CHECK (task_type IN ('housekeeping','mrd_deficiency','inspection_action','maintenance','repair','nursing','sample_collection','recollection','home_collection','other'));

-- 1.4 hospital_settings (add 'lab' and 'lab_interfaces' to section check)
ALTER TABLE hospital_settings DROP CONSTRAINT IF EXISTS hospital_settings_section_check;
ALTER TABLE hospital_settings ADD CONSTRAINT hospital_settings_section_check
  CHECK (section IN (
    'counters', 'pricing', 'clinical', 'nursing', 'mrd', 'store',
    'notifications', 'inspections', 'subscription', 'lab', 'lab_interfaces',
    'print', 'setup_wizard', 'shifts', 'live_tracking', 'escalation',
    'cash_ledger', 'profile', 'opd', 'numbering', 'pharmacy', 'billing'
  ));

-- 1.5 charges (add 'blood_bank' to source_type check)
ALTER TABLE charges DROP CONSTRAINT IF EXISTS charges_source_type_check;
ALTER TABLE charges ADD CONSTRAINT charges_source_type_check
  CHECK (source_type IN (
    'consultation', 'lab', 'radiology', 'procedure', 'nursing',
    'bed_stay', 'pharmacy', 'consumable', 'misc', 'blood_bank',
    'bed_day', 'anaesthesia', 'doctor_visit', 'surgery'
  ));


-- 2. The Exactly 7 New Tables (PART T3.2)

-- 2.1 specimens
CREATE TABLE IF NOT EXISTS specimens (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id        uuid NOT NULL REFERENCES hospitals(id),
  branch_id          uuid REFERENCES locations(id),
  barcode            varchar(30) NOT NULL,
  patient_id         uuid NOT NULL REFERENCES patients(id),
  encounter_id       uuid NOT NULL REFERENCES encounters(id),
  order_ids          uuid[] NOT NULL,
  sample_type        varchar(30) NOT NULL,
  container          varchar(30) NOT NULL,
  section            varchar(30),
  collected_at       timestamptz,
  collected_by       uuid REFERENCES users(id),
  collected_where    varchar(15) CHECK (collected_where IN ('counter','bedside','home','ot','other')),
  identity_method    varchar(6) CHECK (identity_method IN ('scan','manual')),
  conditions         jsonb NOT NULL DEFAULT '{}',
  sent_at            timestamptz,
  received_at        timestamptz,
  received_by        uuid REFERENCES users(id),
  status             varchar(12) NOT NULL DEFAULT 'labelled' CHECK (status IN
                     ('labelled','collected','in_transit','received','rejected',
                      'in_process','completed','sent_out','discarded')),
  reject_reason      varchar(30),
  reject_note        text,
  recollection_of_id uuid REFERENCES specimens(id),
  storage            jsonb,
  outsourced         jsonb,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, barcode)
);

CREATE INDEX IF NOT EXISTS idx_specimens_hospital_status_received ON specimens (hospital_id, status, received_at);
CREATE INDEX IF NOT EXISTS idx_specimens_order_ids_gin ON specimens USING gin (order_ids);
CREATE INDEX IF NOT EXISTS idx_specimens_patient ON specimens (hospital_id, patient_id);

-- 2.2 lab_reports
CREATE TABLE IF NOT EXISTS lab_reports (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id         uuid NOT NULL REFERENCES hospitals(id),
  report_no           varchar(25) NOT NULL,
  order_id            uuid NOT NULL REFERENCES service_orders(id),
  patient_id          uuid NOT NULL REFERENCES patients(id),
  encounter_id        uuid NOT NULL REFERENCES encounters(id),
  version             int NOT NULL DEFAULT 1,
  report_kind         varchar(15) NOT NULL DEFAULT 'standard' CHECK (report_kind IN
                      ('standard','microbiology','histopathology','cytology','outsourced')),
  status              varchar(12) NOT NULL DEFAULT 'draft' CHECK (status IN
                      ('draft','verified','preliminary','approved','amended','superseded')),
  test_master_version int,
  interpretation      text,
  details             jsonb NOT NULL DEFAULT '{}',
  attachments         jsonb NOT NULL DEFAULT '[]',
  restricted          boolean NOT NULL DEFAULT false,
  auto_released       boolean NOT NULL DEFAULT false,
  approved_by         uuid REFERENCES users(id),
  approved_at         timestamptz,
  released            jsonb NOT NULL DEFAULT '{}',
  previous_version_id uuid REFERENCES lab_reports(id),
  amend_reason        text,
  critical_calls      jsonb NOT NULL DEFAULT '[]',
  qc_override         jsonb,
  print_count         int NOT NULL DEFAULT 0,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, report_no, version)
);

CREATE INDEX IF NOT EXISTS idx_lab_reports_order_version ON lab_reports (hospital_id, order_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_lab_reports_status ON lab_reports (hospital_id, status);
CREATE INDEX IF NOT EXISTS idx_lab_reports_patient ON lab_reports (hospital_id, patient_id);

-- 2.3 lab_results
CREATE TABLE IF NOT EXISTS lab_results (
  id               bigserial PRIMARY KEY,
  hospital_id      uuid NOT NULL REFERENCES hospitals(id),
  order_id         uuid NOT NULL REFERENCES service_orders(id),
  specimen_id      uuid REFERENCES specimens(id),
  patient_id       uuid NOT NULL REFERENCES patients(id),
  report_id        uuid REFERENCES lab_reports(id),
  parameter_code   varchar(40) NOT NULL,
  parameter_name   varchar(120) NOT NULL,
  value_num        numeric(14,4),
  value_text       varchar(300),
  unit             varchar(20),
  range_low        numeric(14,4),
  range_high       numeric(14,4),
  range_text       varchar(120),
  flag             varchar(20) CHECK (flag IN ('normal','low','high','critical_low','critical_high','abnormal')),
  is_critical      boolean NOT NULL DEFAULT false,
  previous_value   numeric(14,4),
  previous_at      timestamptz,
  delta_warning    boolean NOT NULL DEFAULT false,
  delta_comment    text,
  method           varchar(60),
  analyser_code    varchar(40),
  source           varchar(10) NOT NULL CHECK (source IN ('machine','manual','calculated','outsourced')),
  reruns           jsonb NOT NULL DEFAULT '[]',
  comment          text,
  entered_by       uuid REFERENCES users(id),
  entered_at       timestamptz NOT NULL DEFAULT now(),
  verified_by      uuid REFERENCES users(id),
  verified_at      timestamptz,
  status           varchar(10) NOT NULL DEFAULT 'entered' CHECK (status IN ('machine','entered','verified','superseded'))
);

CREATE INDEX IF NOT EXISTS idx_lab_results_cumulative ON lab_results (hospital_id, patient_id, parameter_code, entered_at DESC);
CREATE INDEX IF NOT EXISTS idx_lab_results_order ON lab_results (hospital_id, order_id);
CREATE INDEX IF NOT EXISTS idx_lab_results_report ON lab_results (hospital_id, report_id);

-- 2.4 qc_runs
CREATE TABLE IF NOT EXISTS qc_runs (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id    uuid NOT NULL REFERENCES hospitals(id),
  entry_type     varchar(12) NOT NULL CHECK (entry_type IN ('internal_qc','eqas','calibration','maintenance','breakdown')),
  analyser_code  varchar(40) NOT NULL,
  test_code      varchar(40),
  parameter_code varchar(40),
  control_level  varchar(20),
  control_lot    varchar(40),
  value_num      numeric(14,4),
  target_mean    numeric(14,4),
  target_sd      numeric(14,4),
  rule_result    varchar(10) CHECK (rule_result IN ('pass','warning','reject')),
  rules_broken   text[] NOT NULL DEFAULT '{}',
  details        jsonb NOT NULL DEFAULT '{}',
  action_taken   text,
  run_at         timestamptz NOT NULL DEFAULT now(),
  run_by         uuid REFERENCES users(id),
  accepted_by    uuid REFERENCES users(id),
  accepted_at    timestamptz
);

CREATE INDEX IF NOT EXISTS idx_qc_runs_analyser ON qc_runs (hospital_id, analyser_code, run_at DESC);

-- 2.5 blood_donors
CREATE TABLE IF NOT EXISTS blood_donors (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id   uuid NOT NULL REFERENCES hospitals(id),
  donor_no      varchar(20) NOT NULL,
  full_name     varchar(150) NOT NULL,
  gender        varchar(10) NOT NULL,
  dob           date,
  mobile        varchar(15),
  address       jsonb NOT NULL DEFAULT '{}',
  blood_group   varchar(5),
  donor_type    varchar(12) NOT NULL CHECK (donor_type IN ('voluntary','replacement','camp')),
  deferral      jsonb,
  donations     jsonb NOT NULL DEFAULT '[]',
  patient_id    uuid REFERENCES patients(id),
  status        varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','deferred','inactive')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, donor_no)
);

CREATE INDEX IF NOT EXISTS idx_blood_donors_search ON blood_donors (hospital_id, blood_group, status);

-- 2.6 blood_units
CREATE TABLE IF NOT EXISTS blood_units (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  unit_no         varchar(30) NOT NULL,
  donor_id        uuid REFERENCES blood_donors(id),
  donation_no     varchar(30),
  parent_unit_id  uuid REFERENCES blood_units(id),
  external_source jsonb,
  component       varchar(15) NOT NULL CHECK (component IN ('whole_blood','prbc','platelets','ffp','cryo','other')),
  blood_group     varchar(5) NOT NULL,
  volume_ml       int,
  collected_at    timestamptz,
  expires_at      timestamptz NOT NULL,
  tests           jsonb NOT NULL DEFAULT '{}',
  status          varchar(14) NOT NULL DEFAULT 'quarantine' CHECK (status IN
                  ('quarantine','available','reserved','crossmatched','issued',
                   'returned','discarded','expired')),
  storage         jsonb,
  issue           jsonb,
  return_info     jsonb,
  discard_reason  varchar(60),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, unit_no)
);

CREATE INDEX IF NOT EXISTS idx_blood_units_inventory ON blood_units (hospital_id, status, blood_group, component, expires_at);

-- 2.7 crossmatches
CREATE TABLE IF NOT EXISTS crossmatches (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id       uuid NOT NULL REFERENCES hospitals(id),
  crossmatch_no     varchar(25) NOT NULL,
  order_id          uuid NOT NULL REFERENCES service_orders(id),
  patient_id        uuid NOT NULL REFERENCES patients(id),
  encounter_id      uuid NOT NULL REFERENCES encounters(id),
  component         varchar(15) NOT NULL,
  units_requested   int NOT NULL,
  urgency           varchar(10) NOT NULL CHECK (urgency IN ('routine','urgent','emergency')),
  patient_samples   uuid[] NOT NULL DEFAULT '{}',
  patient_group     varchar(5),
  tests             jsonb NOT NULL DEFAULT '[]',
  reserved_until    timestamptz,
  issued_unit_ids   uuid[] NOT NULL DEFAULT '{}',
  emergency_issue   jsonb,
  reaction          jsonb,
  status            varchar(15) NOT NULL DEFAULT 'requested' CHECK (status IN
                    ('requested','sample_received','grouped','crossmatched','reserved',
                     'issued','partially_issued','completed','cancelled')),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, crossmatch_no)
);

CREATE INDEX IF NOT EXISTS idx_crossmatches_order ON crossmatches (hospital_id, order_id);
CREATE INDEX IF NOT EXISTS idx_crossmatches_patient ON crossmatches (hospital_id, patient_id, status);


-- 3. Row-Level Security (RLS) on hospital_id

ALTER TABLE specimens ENABLE ROW LEVEL SECURITY;
ALTER TABLE specimens FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS specimens_tenant_isolation ON specimens;
CREATE POLICY specimens_tenant_isolation ON specimens
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE lab_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_reports FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lab_reports_tenant_isolation ON lab_reports;
CREATE POLICY lab_reports_tenant_isolation ON lab_reports
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE lab_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_results FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lab_results_tenant_isolation ON lab_results;
CREATE POLICY lab_results_tenant_isolation ON lab_results
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE qc_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE qc_runs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS qc_runs_tenant_isolation ON qc_runs;
CREATE POLICY qc_runs_tenant_isolation ON qc_runs
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE blood_donors ENABLE ROW LEVEL SECURITY;
ALTER TABLE blood_donors FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS blood_donors_tenant_isolation ON blood_donors;
CREATE POLICY blood_donors_tenant_isolation ON blood_donors
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE blood_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE blood_units FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS blood_units_tenant_isolation ON blood_units;
CREATE POLICY blood_units_tenant_isolation ON blood_units
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE crossmatches ENABLE ROW LEVEL SECURITY;
ALTER TABLE crossmatches FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crossmatches_tenant_isolation ON crossmatches;
CREATE POLICY crossmatches_tenant_isolation ON crossmatches
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);


-- 4. Immutability Trigger for Approved Lab Reports

CREATE OR REPLACE FUNCTION trg_enforce_lab_report_immutability()
RETURNS trigger AS $$
BEGIN
  IF OLD.status IN ('approved', 'superseded') THEN
    -- Allow updating only release info, print_count, and status transition to superseded
    IF (OLD.interpretation IS DISTINCT FROM NEW.interpretation OR
        OLD.details IS DISTINCT FROM NEW.details OR
        OLD.attachments IS DISTINCT FROM NEW.attachments OR
        OLD.approved_by IS DISTINCT FROM NEW.approved_by OR
        OLD.approved_at IS DISTINCT FROM NEW.approved_at) THEN
      RAISE EXCEPTION 'APPROVED_LAB_REPORT_IMMUTABLE: Cannot modify approved lab report % version %. Create an amendment instead.',
        OLD.report_no, OLD.version USING ERRCODE = '23505';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS enforce_lab_report_immutability ON lab_reports;
CREATE TRIGGER enforce_lab_report_immutability
  BEFORE UPDATE ON lab_reports
  FOR EACH ROW
  EXECUTE FUNCTION trg_enforce_lab_report_immutability();


-- 5. Allowed Views

CREATE OR REPLACE VIEW lab_worklist_view AS
SELECT
  so.id AS order_id,
  so.hospital_id,
  so.order_no,
  so.order_type,
  so.service_code,
  so.service_name,
  so.priority,
  so.lab_status,
  so.result_status,
  so.tat_due_at,
  so.restricted,
  so.created_at AS ordered_at,
  p.id AS patient_id,
  p.patient_no,
  p.full_name AS patient_name,
  p.gender,
  p.dob,
  e.id AS encounter_id,
  e.encounter_no,
  e.encounter_type,
  u.name AS doctor_name,
  ARRAY(
    SELECT sp.barcode FROM specimens sp WHERE so.id = ANY(sp.order_ids)
  ) AS barcodes
FROM service_orders so
JOIN patients p ON so.patient_id = p.id
JOIN encounters e ON so.encounter_id = e.id
LEFT JOIN users u ON so.ordered_by = u.id
WHERE so.order_type IN ('lab', 'blood')
  AND so.status NOT IN ('cancelled');

CREATE OR REPLACE VIEW stat_board_view AS
SELECT
  so.id AS order_id,
  so.hospital_id,
  so.order_no,
  so.service_name,
  so.lab_status,
  so.tat_due_at,
  p.patient_no,
  p.full_name AS patient_name,
  e.encounter_no,
  e.encounter_type,
  ROUND(EXTRACT(EPOCH FROM (now() - so.created_at)) / 60) AS elapsed_minutes,
  CASE WHEN so.tat_due_at IS NOT NULL AND now() > so.tat_due_at THEN true ELSE false END AS is_breached
FROM service_orders so
JOIN patients p ON so.patient_id = p.id
JOIN encounters e ON so.encounter_id = e.id
WHERE so.order_type = 'lab'
  AND so.priority = 'stat'
  AND so.lab_status NOT IN ('approved', 'released', 'cancelled');

CREATE OR REPLACE VIEW blood_inventory_view AS
SELECT
  hospital_id,
  blood_group,
  component,
  status,
  COUNT(*) AS unit_count,
  COUNT(*) FILTER (WHERE expires_at <= (now() + INTERVAL '3 days')) AS expiring_soon_count
FROM blood_units
GROUP BY hospital_id, blood_group, component, status;

CREATE OR REPLACE VIEW tat_view AS
SELECT
  lr.hospital_id,
  lr.order_id,
  lr.report_no,
  lr.version,
  so.service_code,
  so.service_name,
  so.priority,
  so.created_at AS ordered_at,
  sp.collected_at,
  sp.received_at,
  lr.approved_at,
  ROUND(EXTRACT(EPOCH FROM (sp.collected_at - so.created_at)) / 60) AS collection_tat_minutes,
  ROUND(EXTRACT(EPOCH FROM (sp.received_at - sp.collected_at)) / 60) AS transit_tat_minutes,
  ROUND(EXTRACT(EPOCH FROM (lr.approved_at - sp.received_at)) / 60) AS lab_tat_minutes,
  ROUND(EXTRACT(EPOCH FROM (lr.approved_at - so.created_at)) / 60) AS total_tat_minutes,
  CASE WHEN so.tat_due_at IS NOT NULL AND lr.approved_at > so.tat_due_at THEN true ELSE false END AS tat_breached
FROM lab_reports lr
JOIN service_orders so ON lr.order_id = so.id
LEFT JOIN specimens sp ON so.id = ANY(sp.order_ids)
WHERE lr.status IN ('approved', 'amended', 'superseded');
