-- Migration: 20261007000000_hospital_admin_portal
-- Implements Phase 1 database schema for Hospital Admin Portal:
-- 1. Alters users, templates, master_items
-- 2. Creates the 16 new tables (locations, departments, hospital_settings, roles, parties, price_items,
--    rules, approvals, coupons, compliance_records, tasks, mrd_entries, items, stock_documents,
--    stock_movements, notifications)
-- 3. Creates view stock_balances
-- 4. Enables and forces Row-Level Security (RLS) on all 16 new tables
-- 5. Backfills roles for existing hospital_admin users

-- =============================================================================
-- 1. CREATE NEW TABLES FIRST (to satisfy foreign keys from users)
-- =============================================================================

-- 1.1 locations
CREATE TABLE IF NOT EXISTS locations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id      uuid NOT NULL REFERENCES hospitals(id),
  parent_id        uuid REFERENCES locations(id),
  branch_id        uuid REFERENCES locations(id),
  location_type    varchar(15) NOT NULL CHECK (location_type IN
                   ('branch','building','floor','ward','room','bed',
                    'counter','store','ot','queue_screen')),
  code             varchar(30) NOT NULL,
  name             varchar(120) NOT NULL,
  attributes       jsonb NOT NULL DEFAULT '{}',
  bed_status       varchar(10) CHECK (bed_status IN
                   ('available','reserved','occupied','cleaning','blocked')),
  bed_status_at    timestamptz,
  block_reason     varchar(30),
  block_until      date,
  status           varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_by       uuid,
  updated_by       uuid,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, location_type, code),
  CHECK ((location_type = 'bed') = (bed_status IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_locations_type_branch ON locations (hospital_id, location_type, branch_id);
CREATE INDEX IF NOT EXISTS idx_locations_parent ON locations (hospital_id, parent_id);

-- 1.2 departments
CREATE TABLE IF NOT EXISTS departments (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id      uuid NOT NULL REFERENCES hospitals(id),
  branch_id        uuid REFERENCES locations(id),
  code             varchar(30) NOT NULL,
  name             varchar(120) NOT NULL,
  dept_type        varchar(12) NOT NULL CHECK (dept_type IN ('clinical','diagnostic','support','admin')),
  speciality_code  varchar(30),
  head_user_id     uuid,
  vitals_required  boolean NOT NULL DEFAULT true,
  status           varchar(10) NOT NULL DEFAULT 'active',
  created_by       uuid,
  updated_by       uuid,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, code)
);

-- 1.3 hospital_settings
CREATE TABLE IF NOT EXISTS hospital_settings (
  hospital_id  uuid NOT NULL REFERENCES hospitals(id),
  section      varchar(30) NOT NULL CHECK (section IN
               ('profile','shifts','escalation','clinical','billing',
                'cash_ledger','pharmacy','numbering','print','notifications',
                'live_tracking','opd','counters','setup_wizard')),
  value        jsonb NOT NULL,
  version      int NOT NULL DEFAULT 1,
  updated_by   uuid,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (hospital_id, section)
);

-- 1.4 roles
CREATE TABLE IF NOT EXISTS roles (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id       uuid NOT NULL REFERENCES hospitals(id),
  code              varchar(50) NOT NULL,
  name              varchar(100) NOT NULL,
  base_role_code    varchar(30) NOT NULL,
  sub_role_code     varchar(50),
  is_custom         boolean NOT NULL DEFAULT false,
  template_version  int,
  description       text,
  permissions       jsonb NOT NULL DEFAULT '{}',
  status            varchar(10) NOT NULL DEFAULT 'active',
  created_by        uuid,
  updated_by        uuid,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, code)
);

-- =============================================================================
-- 2. ALTER EXISTING TABLES
-- =============================================================================

-- 2.1 users table modifications
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_role_check";
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_check";
ALTER TABLE "users" ADD CONSTRAINT "users_role_check"
  CHECK ( (hospital_id IS NULL AND role IN ('super_admin','support_engineer','platform_finance'))
       OR (hospital_id IS NOT NULL) );

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "role_id" uuid REFERENCES roles(id) ON DELETE SET NULL;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "sub_role" varchar(50);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "branch_id" uuid REFERENCES locations(id) ON DELETE SET NULL;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "department_id" uuid REFERENCES departments(id) ON DELETE SET NULL;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "employee_code" varchar(30);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "profile" jsonb NOT NULL DEFAULT '{}';
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "extra_access" jsonb NOT NULL DEFAULT '{}';
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "login_channels" text[] NOT NULL DEFAULT '{web}';
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "exit_date" date;

CREATE INDEX IF NOT EXISTS idx_users_hospital_role ON users (hospital_id, role);
CREATE INDEX IF NOT EXISTS idx_users_hospital_branch ON users (hospital_id, branch_id);

-- Wire foreign key for department head_user_id back to users
ALTER TABLE "departments" DROP CONSTRAINT IF EXISTS "departments_head_user_id_fkey";
ALTER TABLE "departments" ADD CONSTRAINT "departments_head_user_id_fkey"
  FOREIGN KEY (head_user_id) REFERENCES users(id) ON DELETE SET NULL;

-- 2.2 templates table modifications
ALTER TABLE "templates" ADD COLUMN IF NOT EXISTS "hospital_id" uuid REFERENCES hospitals(id) ON DELETE CASCADE;
ALTER TABLE "templates" DROP CONSTRAINT IF EXISTS "templates_code_key";
CREATE UNIQUE INDEX IF NOT EXISTS idx_templates_code_hospital_uniq
  ON templates (code, COALESCE(hospital_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX IF NOT EXISTS idx_templates_code_hospital ON templates (code, hospital_id);

-- 2.3 master_items table modifications
ALTER TABLE "master_items" ADD COLUMN IF NOT EXISTS "hospital_id" uuid REFERENCES hospitals(id) ON DELETE CASCADE;
ALTER TABLE "master_items" DROP CONSTRAINT IF EXISTS "master_items_master_type_code_key";
CREATE UNIQUE INDEX IF NOT EXISTS idx_master_items_type_code_hospital_uniq
  ON master_items (master_type, code, COALESCE(hospital_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX IF NOT EXISTS idx_master_type_code_hospital ON master_items (master_type, code, hospital_id);

-- =============================================================================
-- 3. REMAINING NEW TABLES
-- =============================================================================

-- 3.5 parties
CREATE TABLE IF NOT EXISTS parties (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id  uuid NOT NULL REFERENCES hospitals(id),
  party_type   varchar(12) NOT NULL CHECK (party_type IN
               ('corporate','insurer','tpa','scheme','supplier')),
  code         varchar(30) NOT NULL,
  name         varchar(150) NOT NULL,
  gstin        varchar(15),
  contact      jsonb NOT NULL DEFAULT '{}',
  attributes   jsonb NOT NULL DEFAULT '{}',
  status       varchar(10) NOT NULL DEFAULT 'active',
  created_by   uuid,
  updated_by   uuid,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, party_type, code)
);

-- 3.6 price_items
CREATE TABLE IF NOT EXISTS price_items (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  price_type      varchar(20) NOT NULL CHECK (price_type IN
                  ('consultation','opd_service','procedure','bed_charge',
                   'nursing_charge','doctor_visit','icu_charge','daycare_charge',
                   'surgery_fee','assistant_fee','anaesthesia_fee','ot_charge',
                   'recovery_charge','package','lab_test','lab_panel',
                   'home_collection','urgent_surcharge','radiology',
                   'contrast_charge')),
  item_code       varchar(40) NOT NULL,
  name            varchar(200) NOT NULL,
  department_id   uuid REFERENCES departments(id),
  doctor_user_id  uuid REFERENCES users(id),
  bed_type_code   varchar(30),
  party_id        uuid REFERENCES parties(id),
  amount          numeric(12,2) NOT NULL CHECK (amount >= 0),
  gst_percent     numeric(5,2) NOT NULL DEFAULT 0,
  attributes      jsonb NOT NULL DEFAULT '{}',
  effective_from  date NOT NULL,
  effective_to    date,
  version         int NOT NULL DEFAULT 1,
  status          varchar(10) NOT NULL DEFAULT 'active',
  created_by      uuid,
  updated_by      uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_price_items_lookup
  ON price_items (hospital_id, price_type, item_code, party_id, doctor_user_id, effective_from);

-- 3.7 rules
CREATE TABLE IF NOT EXISTS rules (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id    uuid NOT NULL REFERENCES hospitals(id),
  rule_type      varchar(20) NOT NULL CHECK (rule_type IN
                 ('discount_limit','doctor_payout','referral_commission',
                  'pharmacy_pricing','coupon_rule','doctor_target',
                  'attribution')),
  subject_type   varchar(15) NOT NULL CHECK (subject_type IN
                 ('hospital','role','user','partner_type','partner','department')),
  subject_id     varchar(60),
  period_month   date,
  params         jsonb NOT NULL,
  effective_from date NOT NULL DEFAULT CURRENT_DATE,
  effective_to   date,
  status         varchar(10) NOT NULL DEFAULT 'active',
  created_by     uuid,
  updated_by     uuid,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rules_lookup ON rules (hospital_id, rule_type, subject_type, subject_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_rules_doctor_target ON rules (hospital_id, subject_id, period_month)
  WHERE rule_type = 'doctor_target';

-- 3.8 approvals
CREATE TABLE IF NOT EXISTS approvals (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id      uuid NOT NULL REFERENCES hospitals(id),
  branch_id        uuid REFERENCES locations(id),
  approval_no      varchar(20) NOT NULL,
  approval_type    varchar(25) NOT NULL CHECK (approval_type IN
                   ('discount','refund','bill_cancellation','credit_discharge',
                    'write_off','referral_commission','expenditure',
                    'cash_difference','purchase_order','stock_adjustment',
                    'price_exception','role_change','mod_review')),
  source_type      varchar(30) NOT NULL,
  source_id        uuid,
  amount           numeric(12,2),
  reason           text NOT NULL,
  payload          jsonb NOT NULL DEFAULT '{}',
  requested_by     uuid NOT NULL REFERENCES users(id),
  requested_role   varchar(50) NOT NULL,
  requested_at     timestamptz NOT NULL DEFAULT now(),
  status           varchar(15) NOT NULL DEFAULT 'pending' CHECK (status IN
                   ('pending','approved','rejected','info_requested','expired','cancelled')),
  decided_by       uuid REFERENCES users(id),
  decided_role     varchar(50),
  decided_at       timestamptz,
  decision_comment text,
  delegated_to     uuid REFERENCES users(id),
  delegated_until  timestamptz,
  UNIQUE (hospital_id, approval_no),
  CHECK (decided_by IS NULL OR decided_by <> requested_by)
);
CREATE INDEX IF NOT EXISTS idx_approvals_lookup ON approvals (hospital_id, status, approval_type);

-- 3.9 coupons
CREATE TABLE IF NOT EXISTS coupons (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id             uuid NOT NULL REFERENCES hospitals(id),
  code                    varchar(20) NOT NULL,
  rule_id                 uuid REFERENCES rules(id),
  coupon_type             varchar(15) NOT NULL CHECK (coupon_type IN
                          ('referral','goodwill','camp','corporate','festival')),
  patient_id              uuid,
  patient_name            varchar(120) NOT NULL,
  value_type              varchar(10) NOT NULL CHECK (value_type IN ('amount','percent')),
  value                   numeric(12,2) NOT NULL CHECK (value > 0),
  max_value               numeric(12,2),
  services                text[] NOT NULL,
  valid_from              date NOT NULL,
  valid_till              date NOT NULL,
  uses_allowed            int NOT NULL DEFAULT 1,
  uses_count              int NOT NULL DEFAULT 0,
  referral_of_patient_id  uuid,
  issued_by               uuid REFERENCES users(id),
  issue_reason            text,
  used_on                 jsonb NOT NULL DEFAULT '[]',
  status                  varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN
                          ('active','used','expired','cancelled')),
  cancel_reason           text,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, code)
);

-- 3.10 compliance_records
CREATE TABLE IF NOT EXISTS compliance_records (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id       uuid NOT NULL REFERENCES hospitals(id),
  branch_id         uuid REFERENCES locations(id),
  record_type       varchar(10) NOT NULL CHECK (record_type IN ('inspection','licence')),
  record_no         varchar(20) NOT NULL,
  category          varchar(10) CHECK (category IN ('external','internal')),
  authority         varchar(40),
  department_id     uuid REFERENCES departments(id),
  area              varchar(120),
  title             varchar(200) NOT NULL,
  inspector         jsonb NOT NULL DEFAULT '{}',
  event_date        date,
  checklist_code    varchar(30),
  checklist_answers jsonb NOT NULL DEFAULT '[]',
  score_percent     numeric(5,2),
  result            varchar(25) CHECK (result IN ('passed','passed_with_observations','failed')),
  findings          jsonb NOT NULL DEFAULT '[]',
  licence_number    varchar(60),
  expiry_date       date,
  next_due_date     date,
  reminder_days     int[] NOT NULL DEFAULT '{30,7,1}',
  attachments       jsonb NOT NULL DEFAULT '[]',
  status            varchar(10) NOT NULL DEFAULT 'open' CHECK (status IN
                    ('open','closed','active','expired')),
  created_by        uuid,
  updated_by        uuid,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, record_no)
);

-- 3.11 tasks
CREATE TABLE IF NOT EXISTS tasks (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id        uuid NOT NULL REFERENCES hospitals(id),
  branch_id          uuid REFERENCES locations(id),
  task_no            varchar(20) NOT NULL,
  task_type          varchar(20) NOT NULL CHECK (task_type IN
                     ('housekeeping','mrd_deficiency','inspection_action','other')),
  source_type        varchar(30),
  source_id          uuid,
  location_id        uuid REFERENCES locations(id),
  title              varchar(200) NOT NULL,
  details            jsonb NOT NULL DEFAULT '{}',
  priority           varchar(8) NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  assigned_user_id   uuid REFERENCES users(id),
  assigned_role_code varchar(50),
  due_at             timestamptz,
  started_at         timestamptz,
  completed_at       timestamptz,
  verified_by        uuid REFERENCES users(id),
  verified_at        timestamptz,
  status             varchar(12) NOT NULL DEFAULT 'pending' CHECK (status IN
                     ('pending','in_progress','done','verified','closed','reopened','cancelled')),
  proof              jsonb NOT NULL DEFAULT '[]',
  comment            text,
  created_by         uuid,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, task_no)
);
CREATE INDEX IF NOT EXISTS idx_tasks_lookup ON tasks (hospital_id, task_type, status, due_at);

-- 3.12 mrd_entries
CREATE TABLE IF NOT EXISTS mrd_entries (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id   uuid NOT NULL REFERENCES hospitals(id),
  branch_id     uuid REFERENCES locations(id),
  entry_type    varchar(15) NOT NULL CHECK (entry_type IN
                ('file_check','certificate','birth','death','mlc',
                 'record_request','scan')),
  entry_no      varchar(20) NOT NULL,
  patient_id    uuid,
  admission_id  uuid,
  restricted    boolean NOT NULL DEFAULT false,
  data          jsonb NOT NULL DEFAULT '{}',
  attachments   jsonb NOT NULL DEFAULT '[]',
  status        varchar(12) NOT NULL DEFAULT 'open' CHECK (status IN
                ('open','incomplete','complete','closed','issued','released','rejected')),
  legal_hold    boolean NOT NULL DEFAULT false,
  created_by    uuid,
  updated_by    uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, entry_no)
);

-- 3.13 items
CREATE TABLE IF NOT EXISTS items (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  item_type       varchar(10) NOT NULL CHECK (item_type IN ('store','drug')),
  code            varchar(40) NOT NULL,
  name            varchar(200) NOT NULL,
  category        varchar(40) NOT NULL,
  unit            varchar(20) NOT NULL,
  pack            jsonb NOT NULL DEFAULT '{}',
  hsn             varchar(10),
  gst_percent     numeric(5,2) NOT NULL DEFAULT 0,
  reorder_level   numeric(12,2) NOT NULL DEFAULT 0,
  min_stock       numeric(12,2) NOT NULL DEFAULT 0,
  max_stock       numeric(12,2),
  batch_tracked   boolean NOT NULL DEFAULT false,
  expiry_tracked  boolean NOT NULL DEFAULT false,
  attributes      jsonb NOT NULL DEFAULT '{}',
  status          varchar(10) NOT NULL DEFAULT 'active',
  created_by      uuid,
  updated_by      uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, code)
);

-- 3.14 stock_documents
CREATE TABLE IF NOT EXISTS stock_documents (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id       uuid NOT NULL REFERENCES hospitals(id),
  branch_id         uuid REFERENCES locations(id),
  doc_type          varchar(20) NOT NULL CHECK (doc_type IN
                    ('requisition','purchase_order','grn','issue',
                     'return_to_store','return_to_supplier','adjustment',
                     'transfer','stock_audit')),
  doc_no            varchar(25) NOT NULL,
  from_location_id  uuid REFERENCES locations(id),
  to_location_id    uuid REFERENCES locations(id),
  department_id     uuid REFERENCES departments(id),
  party_id          uuid REFERENCES parties(id),
  related_doc_id    uuid REFERENCES stock_documents(id),
  lines             jsonb NOT NULL,
  totals            jsonb NOT NULL DEFAULT '{}',
  supplier_invoice  jsonb,
  approval_id       uuid REFERENCES approvals(id),
  status            varchar(20) NOT NULL DEFAULT 'draft' CHECK (status IN
                    ('draft','submitted','approved','rejected','sent',
                     'partially_received','received','posted','cancelled')),
  created_by        uuid,
  updated_by        uuid,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, doc_type, doc_no)
);

-- 3.15 stock_movements
CREATE TABLE IF NOT EXISTS stock_movements (
  id            bigserial PRIMARY KEY,
  hospital_id   uuid NOT NULL REFERENCES hospitals(id),
  item_id       uuid NOT NULL REFERENCES items(id),
  location_id   uuid NOT NULL REFERENCES locations(id),
  batch_no      varchar(40),
  expiry_date   date,
  qty           numeric(12,2) NOT NULL,
  rate          numeric(12,2),
  movement_type varchar(20) NOT NULL,
  document_id   uuid REFERENCES stock_documents(id),
  created_by    uuid,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_stock_movements_lookup
  ON stock_movements (hospital_id, item_id, location_id, batch_no);

-- 3.16 notifications
CREATE TABLE IF NOT EXISTS notifications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id),
  user_id     uuid NOT NULL REFERENCES users(id),
  type        varchar(50) NOT NULL,
  title       varchar(200) NOT NULL,
  body        text,
  link        varchar(300),
  data        jsonb NOT NULL DEFAULT '{}',
  read_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_lookup
  ON notifications (hospital_id, user_id, read_at);

-- =============================================================================
-- 4. VIEW: stock_balances
-- =============================================================================
CREATE OR REPLACE VIEW stock_balances AS
SELECT
  hospital_id,
  item_id,
  location_id,
  batch_no,
  expiry_date,
  SUM(qty) AS qty
FROM stock_movements
GROUP BY hospital_id, item_id, location_id, batch_no, expiry_date;

-- =============================================================================
-- 5. ROW LEVEL SECURITY (RLS) POLICIES ON ALL 16 NEW TABLES
-- =============================================================================

DO $$
DECLARE
  tbl text;
  tables text[] := ARRAY[
    'locations', 'departments', 'hospital_settings', 'roles', 'parties',
    'price_items', 'rules', 'approvals', 'coupons', 'compliance_records',
    'tasks', 'mrd_entries', 'items', 'stock_documents', 'stock_movements',
    'notifications'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I_tenant_isolation ON %I;', tbl, tbl);
    EXECUTE format('CREATE POLICY %I_tenant_isolation ON %I AS PERMISSIVE FOR ALL USING (hospital_id = NULLIF(current_setting(''app.hospital_id'', true), '''')::uuid) WITH CHECK (hospital_id = NULLIF(current_setting(''app.hospital_id'', true), '''')::uuid);', tbl, tbl);
  END LOOP;
END $$;

-- =============================================================================
-- 6. BACKFILL EXISTING HOSPITAL_ADMIN USERS
-- =============================================================================
DO $$
DECLARE
  h RECORD;
  r_id uuid;
BEGIN
  FOR h IN SELECT DISTINCT hospital_id FROM users WHERE hospital_id IS NOT NULL LOOP
    SELECT id INTO r_id FROM roles WHERE hospital_id = h.hospital_id AND code = 'ROLE_HOSPITAL_ADMIN';
    IF r_id IS NULL THEN
      INSERT INTO roles (
        id, hospital_id, code, name, base_role_code, is_custom, template_version,
        description, permissions, status
      ) VALUES (
        gen_random_uuid(), h.hospital_id, 'ROLE_HOSPITAL_ADMIN', 'Hospital Administrator',
        'hospital_admin', false, 1,
        'Full hospital administrative setup, pricing, staff roles, approvals, stores, housekeeping and reports.',
        '{"registration":["view","create","edit","approve","export","print"],"opd":["view","create","edit","approve","export","print"],"billing":["view","create","edit","approve","export","print"],"reports":["view","export","print"],"housekeeping":["view","create","edit","approve"],"medical_records":["view","approve","export","print"],"store":["view","create","edit","approve","export"],"insurance":["view","approve"],"aarogyasri":["view","approve"],"coupons":["view","create","edit","approve"],"inspections":["view","create","edit","approve","export","print"]}'::jsonb,
        'active'
      ) RETURNING id INTO r_id;
    END IF;
    UPDATE users
    SET role_id = r_id, sub_role = 'hospital_admin'
    WHERE hospital_id = h.hospital_id AND role = 'hospital_admin' AND role_id IS NULL;
  END LOOP;
END $$;
