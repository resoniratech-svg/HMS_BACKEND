-- HR Portal Backend Migration
-- Exactly 7 New Tables (employees, job_openings, candidates, leave_requests, attendance, payroll_runs, payslips)
-- + Schema Alterations (duty_roster, approvals, payments_out)
-- + Data Backfill (create employees for existing users and set employee_id on duty_roster)
-- + PostgreSQL btree_gist Extension & Exclusion Constraint on duty_roster
-- + PostgreSQL RLS Policies + Allowed Analytical Views

-- ─────────────────────────────────────────────────────────────────────────────
-- 0. Enable btree_gist extension for temporal exclusion constraints
-- ─────────────────────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Create the 7 New Tables (PART T3.2)
-- ─────────────────────────────────────────────────────────────────────────────

-- 1.1 employees
CREATE TABLE IF NOT EXISTS employees (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id         uuid NOT NULL REFERENCES hospitals(id),
  branch_id           uuid REFERENCES locations(id),
  employee_code       varchar(20) NOT NULL,
  user_id             uuid UNIQUE REFERENCES users(id),
  full_name           varchar(150) NOT NULL,
  gender              varchar(10),
  dob                 date,
  mobile              varchar(15),
  email               varchar(160),
  personal            jsonb NOT NULL DEFAULT '{}',
  job                 jsonb NOT NULL DEFAULT '{}',
  joining_date        date,
  statutory_enc       text,
  bank_enc            text,
  salary              jsonb NOT NULL DEFAULT '[]',
  advances            jsonb NOT NULL DEFAULT '[]',
  credentials         jsonb NOT NULL DEFAULT '[]',
  trainings           jsonb NOT NULL DEFAULT '[]',
  documents           jsonb NOT NULL DEFAULT '[]',
  leave_entitlements  jsonb NOT NULL DEFAULT '{}',
  status              varchar(10) NOT NULL DEFAULT 'active',
  exit                jsonb NOT NULL DEFAULT '{}',
  history             jsonb NOT NULL DEFAULT '[]',
  created_by          uuid,
  updated_by          uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT employees_hospital_code_key UNIQUE (hospital_id, employee_code)
);

ALTER TABLE employees DROP CONSTRAINT IF EXISTS employees_status_check;
ALTER TABLE employees ADD CONSTRAINT employees_status_check
  CHECK (status IN ('active', 'on_notice', 'exited'));

CREATE INDEX IF NOT EXISTS idx_employees_hospital_status ON employees (hospital_id, status);
CREATE INDEX IF NOT EXISTS idx_employees_hospital_branch ON employees (hospital_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_employees_user_id ON employees (user_id);

-- 1.2 job_openings
CREATE TABLE IF NOT EXISTS job_openings (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  opening_no      varchar(20) NOT NULL,
  position        varchar(120) NOT NULL,
  role_code       varchar(30),
  department_id   uuid REFERENCES departments(id),
  branch_id       uuid REFERENCES locations(id),
  posts           int NOT NULL CHECK (posts > 0),
  employment_type varchar(15) NOT NULL,
  requirements    jsonb NOT NULL DEFAULT '{}',
  salary_range    jsonb,
  status          varchar(10) NOT NULL DEFAULT 'open',
  requested_by    uuid REFERENCES users(id),
  approved_by     uuid REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT job_openings_hospital_no_key UNIQUE (hospital_id, opening_no)
);

ALTER TABLE job_openings DROP CONSTRAINT IF EXISTS job_openings_status_check;
ALTER TABLE job_openings ADD CONSTRAINT job_openings_status_check
  CHECK (status IN ('open', 'on_hold', 'filled', 'closed'));

CREATE INDEX IF NOT EXISTS idx_job_openings_hospital_status ON job_openings (hospital_id, status);
CREATE INDEX IF NOT EXISTS idx_job_openings_dept ON job_openings (hospital_id, department_id);

-- 1.3 candidates
CREATE TABLE IF NOT EXISTS candidates (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id    uuid NOT NULL REFERENCES hospitals(id),
  opening_id     uuid NOT NULL REFERENCES job_openings(id),
  full_name      varchar(150) NOT NULL,
  mobile         varchar(15),
  email          varchar(160),
  source         varchar(15),
  resume         jsonb,
  details        jsonb NOT NULL DEFAULT '{}',
  stage          varchar(20) NOT NULL DEFAULT 'applied',
  interviews     jsonb NOT NULL DEFAULT '[]',
  offer          jsonb,
  employee_id    uuid REFERENCES employees(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE candidates DROP CONSTRAINT IF EXISTS candidates_source_check;
ALTER TABLE candidates ADD CONSTRAINT candidates_source_check
  CHECK (source IS NULL OR source IN ('advertisement', 'referral', 'agency', 'walk_in', 'other'));

ALTER TABLE candidates DROP CONSTRAINT IF EXISTS candidates_stage_check;
ALTER TABLE candidates ADD CONSTRAINT candidates_stage_check
  CHECK (stage IN ('applied','shortlisted','interview_scheduled','interviewed','selected',
                   'offered','offer_accepted','joined','rejected','withdrawn','offer_declined'));

CREATE INDEX IF NOT EXISTS idx_candidates_pipeline ON candidates (hospital_id, opening_id, stage);
CREATE INDEX IF NOT EXISTS idx_candidates_employee_id ON candidates (employee_id);

-- 1.4 leave_requests
CREATE TABLE IF NOT EXISTS leave_requests (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id      uuid NOT NULL REFERENCES hospitals(id),
  request_no       varchar(20) NOT NULL,
  employee_id      uuid NOT NULL REFERENCES employees(id),
  leave_type       varchar(20) NOT NULL,
  from_date        date NOT NULL,
  to_date          date NOT NULL,
  half_day         varchar(10),
  days             numeric(5,1) NOT NULL,
  reason           text,
  document         jsonb,
  handover_to      uuid REFERENCES employees(id),
  status           varchar(12) NOT NULL DEFAULT 'pending',
  approval_chain   jsonb NOT NULL DEFAULT '[]',
  roster_conflicts jsonb NOT NULL DEFAULT '[]',
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT leave_requests_hospital_no_key UNIQUE (hospital_id, request_no),
  CONSTRAINT leave_requests_date_range_check CHECK (to_date >= from_date)
);

ALTER TABLE leave_requests DROP CONSTRAINT IF EXISTS leave_requests_half_day_check;
ALTER TABLE leave_requests ADD CONSTRAINT leave_requests_half_day_check
  CHECK (half_day IS NULL OR half_day IN ('first_half', 'second_half'));

ALTER TABLE leave_requests DROP CONSTRAINT IF EXISTS leave_requests_status_check;
ALTER TABLE leave_requests ADD CONSTRAINT leave_requests_status_check
  CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'shortened'));

CREATE INDEX IF NOT EXISTS idx_leave_requests_employee_dates ON leave_requests (hospital_id, employee_id, from_date, to_date);
CREATE INDEX IF NOT EXISTS idx_leave_requests_status ON leave_requests (hospital_id, status);

-- 1.5 attendance
CREATE TABLE IF NOT EXISTS attendance (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id      uuid NOT NULL REFERENCES hospitals(id),
  employee_id      uuid NOT NULL REFERENCES employees(id),
  work_date        date NOT NULL,
  roster_ids       uuid[] NOT NULL DEFAULT '{}',
  punches          jsonb NOT NULL DEFAULT '[]',
  first_in         timestamptz,
  last_out         timestamptz,
  status           varchar(12) NOT NULL,
  late_minutes     int NOT NULL DEFAULT 0,
  overtime_minutes int NOT NULL DEFAULT 0,
  night_shift      boolean NOT NULL DEFAULT false,
  on_call_count    int NOT NULL DEFAULT 0,
  regularisation   jsonb,
  locked           boolean NOT NULL DEFAULT false,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attendance_hospital_employee_date_key UNIQUE (hospital_id, employee_id, work_date)
);

ALTER TABLE attendance DROP CONSTRAINT IF EXISTS attendance_status_check;
ALTER TABLE attendance ADD CONSTRAINT attendance_status_check
  CHECK (status IN ('present', 'late', 'early_leave', 'absent', 'leave', 'weekly_off',
                    'holiday', 'on_duty', 'half_day'));

CREATE INDEX IF NOT EXISTS idx_attendance_hospital_date ON attendance (hospital_id, work_date, status);
CREATE INDEX IF NOT EXISTS idx_attendance_employee_date ON attendance (hospital_id, employee_id, work_date);
CREATE INDEX IF NOT EXISTS idx_attendance_locked ON attendance (hospital_id, work_date, locked);

-- 1.6 payroll_runs
CREATE TABLE IF NOT EXISTS payroll_runs (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id    uuid NOT NULL REFERENCES hospitals(id),
  branch_id      uuid REFERENCES locations(id),
  month          date NOT NULL,
  run_no         int NOT NULL DEFAULT 1,
  status         varchar(20) NOT NULL DEFAULT 'draft',
  totals         jsonb NOT NULL DEFAULT '{}',
  approvals      jsonb NOT NULL DEFAULT '[]',
  rerun_reason   text,
  payment_out_id uuid REFERENCES payments_out(id),
  created_by     uuid,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payroll_runs_hospital_branch_month_run_key UNIQUE (hospital_id, branch_id, month, run_no)
);

ALTER TABLE payroll_runs DROP CONSTRAINT IF EXISTS payroll_runs_status_check;
ALTER TABLE payroll_runs ADD CONSTRAINT payroll_runs_status_check
  CHECK (status IN ('draft', 'approved', 'sent_to_accounts', 'paid', 'payslips_released', 'superseded'));

CREATE UNIQUE INDEX IF NOT EXISTS one_active_payroll_per_month ON payroll_runs (hospital_id, branch_id, month)
  WHERE status <> 'superseded';
CREATE INDEX IF NOT EXISTS idx_payroll_runs_status ON payroll_runs (hospital_id, status);

-- 1.7 payslips
CREATE TABLE IF NOT EXISTS payslips (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id       uuid NOT NULL REFERENCES hospitals(id),
  payroll_run_id    uuid NOT NULL REFERENCES payroll_runs(id),
  employee_id       uuid NOT NULL REFERENCES employees(id),
  days_in_month     numeric(5,1) NOT NULL,
  payable_days      numeric(5,1) NOT NULL,
  lop_days          numeric(5,1) NOT NULL DEFAULT 0,
  earnings          jsonb NOT NULL,
  deductions        jsonb NOT NULL,
  employer_contrib  jsonb NOT NULL DEFAULT '[]',
  gross             numeric(12,2) NOT NULL,
  total_deductions  numeric(12,2) NOT NULL,
  net_pay           numeric(12,2) NOT NULL,
  ytd               jsonb NOT NULL DEFAULT '{}',
  bank_snapshot_enc text,
  released_at       timestamptz,
  file              jsonb,
  CONSTRAINT payslips_run_employee_key UNIQUE (payroll_run_id, employee_id)
);

CREATE INDEX IF NOT EXISTS idx_payslips_employee ON payslips (hospital_id, employee_id);
CREATE INDEX IF NOT EXISTS idx_payslips_run ON payslips (hospital_id, payroll_run_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Schema Changes to Existing Tables (PART T3.1)
-- ─────────────────────────────────────────────────────────────────────────────

-- 2.1 duty_roster
ALTER TABLE duty_roster
  ADD COLUMN IF NOT EXISTS employee_id uuid,
  ADD COLUMN IF NOT EXISTS area_type varchar(15) NOT NULL DEFAULT 'ward',
  ADD COLUMN IF NOT EXISTS area_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS speciality_code varchar(30),
  ADD COLUMN IF NOT EXISTS duty_kind varchar(20) NOT NULL DEFAULT 'shift',
  ADD COLUMN IF NOT EXISTS period_key varchar(10),
  ADD COLUMN IF NOT EXISTS published_at timestamptz,
  ADD COLUMN IF NOT EXISTS published_by uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS absent boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS absent_reason varchar(60),
  ADD COLUMN IF NOT EXISTS replaced_by_id uuid REFERENCES duty_roster(id),
  ADD COLUMN IF NOT EXISTS override_reason text,
  ADD COLUMN IF NOT EXISTS history jsonb NOT NULL DEFAULT '[]';

ALTER TABLE duty_roster ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE duty_roster DROP CONSTRAINT IF EXISTS duty_roster_user_or_employee_check;
ALTER TABLE duty_roster ADD CONSTRAINT duty_roster_user_or_employee_check
  CHECK (user_id IS NOT NULL OR employee_id IS NOT NULL);

ALTER TABLE duty_roster DROP CONSTRAINT IF EXISTS duty_roster_area_type_check;
ALTER TABLE duty_roster ADD CONSTRAINT duty_roster_area_type_check
  CHECK (area_type IN ('ward','icu','nicu','ot','emergency','opd','reception','pharmacy','lab','radiology','accounts','mod','it','housekeeping','other'));

ALTER TABLE duty_roster DROP CONSTRAINT IF EXISTS duty_roster_duty_kind_check;
ALTER TABLE duty_roster ADD CONSTRAINT duty_roster_duty_kind_check
  CHECK (duty_kind IN ('shift','on_call','backup_on_call'));

-- Drop old status check before migrating status
ALTER TABLE duty_roster DROP CONSTRAINT IF EXISTS duty_roster_status_check;

-- Migrate legacy status 'planned' -> 'published'
UPDATE duty_roster SET status = 'published' WHERE status = 'planned';

ALTER TABLE duty_roster ADD CONSTRAINT duty_roster_status_check
  CHECK (status IN ('draft','published','swapped','cancelled'));

-- Drop legacy unique constraint
ALTER TABLE duty_roster DROP CONSTRAINT IF EXISTS duty_roster_user_id_starts_at_key;

-- Sync area_ids from ward_ids for existing ward records
UPDATE duty_roster
SET area_ids = ward_ids
WHERE area_ids = '{}' AND ward_ids IS NOT NULL AND array_length(ward_ids, 1) > 0;

-- Foreign key from duty_roster to employees
ALTER TABLE duty_roster DROP CONSTRAINT IF EXISTS roster_employee_fk;
ALTER TABLE duty_roster ADD CONSTRAINT roster_employee_fk
  FOREIGN KEY (employee_id) REFERENCES employees(id);

-- 2.2 payments_out
ALTER TABLE payments_out
  ADD COLUMN IF NOT EXISTS payroll_run_id uuid,
  ADD COLUMN IF NOT EXISTS employee_id uuid;

DROP VIEW IF EXISTS payables_view CASCADE;
DROP VIEW IF EXISTS tds_view CASCADE;
DROP VIEW IF EXISTS day_book_view CASCADE;

ALTER TABLE payments_out ALTER COLUMN payee_type TYPE varchar(30);

ALTER TABLE payments_out DROP CONSTRAINT IF EXISTS payout_payroll_fk;
ALTER TABLE payments_out ADD CONSTRAINT payout_payroll_fk
  FOREIGN KEY (payroll_run_id) REFERENCES payroll_runs(id);

ALTER TABLE payments_out DROP CONSTRAINT IF EXISTS payout_employee_fk;
ALTER TABLE payments_out ADD CONSTRAINT payout_employee_fk
  FOREIGN KEY (employee_id) REFERENCES employees(id);

ALTER TABLE payments_out DROP CONSTRAINT IF EXISTS payments_out_payee_type_check;
ALTER TABLE payments_out ADD CONSTRAINT payments_out_payee_type_check
  CHECK (payee_type IN (
    'supplier','salary_batch','doctor','referral_partner','partner','patient_refund',
    'statutory','other','employee_settlement','salary_advance'
  ));

CREATE OR REPLACE VIEW payables_view AS
 SELECT sd.hospital_id,
    sd.id AS ref_id,
    'supplier_grn'::text AS payable_type,
    sd.party_id,
    p.name AS payee_name,
    sd.doc_no::text AS doc_reference,
    sd.supplier_invoice ->> 'invoice_no'::text AS invoice_no,
    COALESCE((sd.totals ->> 'net'::text)::numeric, 0::numeric) AS gross_amount,
    COALESCE((sd.supplier_invoice ->> 'paid_amount'::text)::numeric, 0::numeric) AS paid_amount,
    COALESCE((sd.totals ->> 'net'::text)::numeric, 0::numeric) - COALESCE((sd.supplier_invoice ->> 'paid_amount'::text)::numeric, 0::numeric) AS balance_due,
    COALESCE((sd.supplier_invoice ->> 'due_date'::text)::date, sd.created_at::date) AS due_date,
    sd.created_at::date AS bill_date
   FROM stock_documents sd
     JOIN parties p ON p.id = sd.party_id
  WHERE sd.doc_type::text = 'grn'::text AND (COALESCE(sd.supplier_invoice ->> 'payment_status'::text, 'unpaid'::text) = ANY (ARRAY['unpaid'::text, 'partly'::text]))
UNION ALL
 SELECT po.hospital_id,
    po.id AS ref_id,
    po.payee_type::text AS payable_type,
    po.payee_party_id AS party_id,
    COALESCE(p.name, u.name, 'Other'::character varying) AS payee_name,
    po.voucher_no::text AS doc_reference,
    po.reference::text AS invoice_no,
    po.gross AS gross_amount,
    0::numeric AS paid_amount,
    po.net AS balance_due,
    COALESCE(po.paid_on, po.created_at::date) AS due_date,
    po.created_at::date AS bill_date
   FROM payments_out po
     LEFT JOIN parties p ON p.id = po.payee_party_id
     LEFT JOIN users u ON u.id = po.payee_user_id
  WHERE po.status::text = ANY (ARRAY['draft'::character varying, 'pending_approval'::character varying, 'approved'::character varying]::text[]);

CREATE OR REPLACE VIEW tds_view AS
 SELECT po.hospital_id,
    'deducted'::text AS tds_direction,
    po.id AS record_id,
    po.voucher_no AS reference_no,
    COALESCE(po.paid_on, po.created_at::date) AS record_date,
    po.payee_type AS party_kind,
    COALESCE(p.name, u.name) AS party_name,
    COALESCE(p.attributes ->> 'pan'::text, u.profile ->> 'pan'::text) AS pan,
    po.tds_section,
    po.gross AS base_amount,
    po.tds_amount,
    po.net AS net_paid
   FROM payments_out po
     LEFT JOIN parties p ON p.id = po.payee_party_id
     LEFT JOIN users u ON u.id = po.payee_user_id
  WHERE po.status::text = 'paid'::text AND po.tds_amount > 0::numeric
UNION ALL
 SELECT p.hospital_id,
    'suffered'::text AS tds_direction,
    p.id AS record_id,
    p.payment_no AS reference_no,
    p.business_date AS record_date,
    'payer'::text AS party_kind,
    NULL::text AS party_name,
    NULL::text AS pan,
    '194J'::character varying(10) AS tds_section,
    p.amount + p.tds_amount AS base_amount,
    p.tds_amount,
    p.amount AS net_paid
   FROM payments p
  WHERE p.payment_type::text = 'payer_receipt'::text AND p.tds_amount > 0::numeric;

CREATE OR REPLACE VIEW day_book_view AS
 SELECT payments.hospital_id,
    'payment_in'::text AS txn_type,
    payments.id AS txn_id,
    payments.payment_no AS reference_no,
    payments.business_date AS txn_date,
    payments.amount,
    0::numeric AS debit,
    payments.amount AS credit,
    payments.payment_type AS category,
    payments.remarks AS description,
    payments.created_at
   FROM payments
  WHERE payments.status::text = 'done'::text
UNION ALL
 SELECT payments_out.hospital_id,
    'payment_out'::text AS txn_type,
    payments_out.id AS txn_id,
    payments_out.voucher_no AS reference_no,
    COALESCE(payments_out.paid_on, payments_out.created_at::date) AS txn_date,
    payments_out.net AS amount,
    payments_out.net AS debit,
    0::numeric AS credit,
    payments_out.payee_type AS category,
    payments_out.reference AS description,
    payments_out.created_at
   FROM payments_out
  WHERE payments_out.status::text = 'paid'::text
UNION ALL
 SELECT cash_ledger_entries.hospital_id,
    'cash_entry'::text AS txn_type,
    cash_ledger_entries.id AS txn_id,
    COALESCE(cash_ledger_entries.voucher_no, cash_ledger_entries.id::text::character varying) AS reference_no,
    cash_ledger_entries.created_at::date AS txn_date,
    cash_ledger_entries.amount,
        CASE
            WHEN cash_ledger_entries.direction::text = 'out'::text THEN cash_ledger_entries.amount
            ELSE 0::numeric
        END AS debit,
        CASE
            WHEN cash_ledger_entries.direction::text = 'in'::text THEN cash_ledger_entries.amount
            ELSE 0::numeric
        END AS credit,
    cash_ledger_entries.entry_type AS category,
    cash_ledger_entries.reason AS description,
    cash_ledger_entries.created_at
   FROM cash_ledger_entries
  WHERE cash_ledger_entries.status::text = 'counted'::text;

-- 2.3 approvals
ALTER TABLE approvals DROP CONSTRAINT IF EXISTS approvals_approval_type_check;
ALTER TABLE approvals ADD CONSTRAINT approvals_approval_type_check
  CHECK (approval_type::text = ANY (ARRAY[
    'discount'::character varying, 'refund'::character varying, 'bill_cancellation'::character varying,
    'credit_discharge'::character varying, 'write_off'::character varying, 'referral_commission'::character varying,
    'expenditure'::character varying, 'cash_difference'::character varying, 'purchase_order'::character varying,
    'stock_adjustment'::character varying, 'price_exception'::character varying, 'role_change'::character varying,
    'mod_review'::character varying, 'supplier_return'::character varying,
    'payment_out'::character varying, 'payer_write_off'::character varying,
    'roster_swap'::character varying, 'roster_override'::character varying,
    'salary_advance'::character varying, 'payroll_run'::character varying,
    'exit_settlement'::character varying, 'leave_long'::character varying
  ]::text[]));

-- 2.4 hospital_settings
ALTER TABLE hospital_settings DROP CONSTRAINT IF EXISTS hospital_settings_section_check;
ALTER TABLE hospital_settings ADD CONSTRAINT hospital_settings_section_check
  CHECK (section::text = ANY (ARRAY[
    'counters'::text, 'pricing'::text, 'clinical'::text, 'nursing'::text, 'mrd'::text,
    'store'::text, 'notifications'::text, 'inspections'::text, 'subscription'::text,
    'lab'::text, 'lab_interfaces'::text, 'print'::text, 'setup_wizard'::text, 'shifts'::text,
    'live_tracking'::text, 'escalation'::text, 'cash_ledger'::text, 'profile'::text,
    'opd'::text, 'numbering'::text, 'pharmacy'::text, 'billing'::text, 'radiology'::text,
    'pacs'::text, 'accounts'::text, 'hr'::text
  ]::text[]));

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Data Backfill: Create Employees for Existing Users & Link duty_roster
-- ─────────────────────────────────────────────────────────────────────────────

INSERT INTO employees (
  id, hospital_id, branch_id, employee_code, user_id, full_name, mobile, email,
  job, status, created_at, updated_at
)
SELECT
  gen_random_uuid(),
  u.hospital_id,
  u.branch_id,
  COALESCE(u.employee_code, 'EMP-' || UPPER(SUBSTRING(REPLACE(u.id::text, '-', ''), 1, 8))),
  u.id,
  u.name,
  u.mobile,
  u.email,
  jsonb_build_object(
    'role_code', u.role,
    'sub_role', u.sub_role,
    'department_id', u.department_id,
    'employment_type', 'permanent'
  ),
  'active',
  u.created_at,
  now()
FROM users u
WHERE u.hospital_id IS NOT NULL
ON CONFLICT (hospital_id, employee_code) DO NOTHING;

-- Link duty_roster to employees
UPDATE duty_roster dr
SET employee_id = e.id
FROM employees e
WHERE dr.user_id = e.user_id
  AND dr.employee_id IS NULL;

-- If any historical shifts overlap for the same employee, resolve them cleanly before applying exclusion constraint
WITH overlapping_shifts AS (
  SELECT d1.id
  FROM duty_roster d1
  JOIN duty_roster d2 ON d1.employee_id = d2.employee_id AND d1.id != d2.id
  WHERE tstzrange(d1.starts_at, d1.ends_at) && tstzrange(d2.starts_at, d2.ends_at)
    AND d1.status IN ('draft', 'published') AND d1.absent = false
    AND d2.status IN ('draft', 'published') AND d2.absent = false
    AND (d1.created_at > d2.created_at OR (d1.created_at = d2.created_at AND d1.id > d2.id))
)
UPDATE duty_roster
SET status = 'cancelled'
WHERE id IN (SELECT id FROM overlapping_shifts);

-- Add btree_gist exclusion constraint on duty_roster per employee
ALTER TABLE duty_roster DROP CONSTRAINT IF EXISTS duty_roster_overlap_exclude;
ALTER TABLE duty_roster ADD CONSTRAINT duty_roster_overlap_exclude
  EXCLUDE USING gist (
    employee_id WITH =,
    tstzrange(starts_at, ends_at) WITH &&
  ) WHERE (status IN ('draft', 'published') AND absent = false);

CREATE INDEX IF NOT EXISTS idx_duty_roster_coverage
  ON duty_roster (hospital_id, status, starts_at, ends_at)
  WHERE absent = false;

CREATE INDEX IF NOT EXISTS idx_duty_roster_employee
  ON duty_roster (employee_id, starts_at, ends_at);

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. PostgreSQL Row-Level Security (RLS) Policies (PART T3.2)
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE employees FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS employees_tenant_isolation ON employees;
CREATE POLICY employees_tenant_isolation ON employees
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE job_openings ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_openings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS job_openings_tenant_isolation ON job_openings;
CREATE POLICY job_openings_tenant_isolation ON job_openings
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE candidates FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS candidates_tenant_isolation ON candidates;
CREATE POLICY candidates_tenant_isolation ON candidates
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE leave_requests FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS leave_requests_tenant_isolation ON leave_requests;
CREATE POLICY leave_requests_tenant_isolation ON leave_requests
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS attendance_tenant_isolation ON attendance;
CREATE POLICY attendance_tenant_isolation ON attendance
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE payroll_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_runs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payroll_runs_tenant_isolation ON payroll_runs;
CREATE POLICY payroll_runs_tenant_isolation ON payroll_runs
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE payslips ENABLE ROW LEVEL SECURITY;
ALTER TABLE payslips FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payslips_tenant_isolation ON payslips;
CREATE POLICY payslips_tenant_isolation ON payslips
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Analytical Views (PART T3.2)
-- ─────────────────────────────────────────────────────────────────────────────

-- 5.1 on_duty_now_view
CREATE OR REPLACE VIEW on_duty_now_view AS
SELECT
  dr.id AS roster_id,
  dr.hospital_id,
  dr.employee_id,
  dr.user_id,
  e.full_name AS employee_name,
  e.job->>'role_code' AS role_code,
  e.job->>'sub_role' AS sub_role,
  dr.area_type,
  dr.area_ids,
  dr.ward_ids,
  dr.shift_name,
  dr.starts_at,
  dr.ends_at,
  dr.duty_kind,
  dr.speciality_code
FROM duty_roster dr
JOIN employees e ON dr.employee_id = e.id
WHERE dr.status = 'published'
  AND dr.absent = false
  AND now() >= dr.starts_at
  AND now() <= dr.ends_at;

-- 5.2 roster_coverage_view
CREATE OR REPLACE VIEW roster_coverage_view AS
SELECT
  dr.hospital_id,
  dr.duty_date,
  dr.area_type,
  dr.shift_name,
  COUNT(dr.id) FILTER (WHERE dr.status = 'published' AND dr.absent = false) AS assigned_count,
  COUNT(dr.id) FILTER (WHERE dr.absent = true) AS absent_count,
  COUNT(dr.replaced_by_id) AS replaced_count
FROM duty_roster dr
GROUP BY dr.hospital_id, dr.duty_date, dr.area_type, dr.shift_name;

-- 5.3 leave_balance_view
CREATE OR REPLACE VIEW leave_balance_view AS
SELECT
  e.id AS employee_id,
  e.hospital_id,
  e.employee_code,
  e.full_name,
  e.leave_entitlements
FROM employees e;

-- 5.4 headcount_view
CREATE OR REPLACE VIEW headcount_view AS
SELECT
  e.hospital_id,
  e.branch_id,
  e.job->>'department_id' AS department_id,
  e.job->>'role_code' AS role_code,
  e.job->>'employment_type' AS employment_type,
  e.status,
  COUNT(e.id) AS count
FROM employees e
GROUP BY e.hospital_id, e.branch_id, e.job->>'department_id', e.job->>'role_code', e.job->>'employment_type', e.status;

-- 5.5 payroll_cost_view
CREATE OR REPLACE VIEW payroll_cost_view AS
SELECT
  pr.hospital_id,
  pr.branch_id,
  pr.month,
  pr.status,
  pr.totals->>'gross' AS total_gross,
  pr.totals->>'net' AS total_net,
  pr.totals->>'employer_pf' AS total_employer_pf,
  pr.totals->>'employer_esi' AS total_employer_esi
FROM payroll_runs pr
WHERE pr.status IN ('approved', 'sent_to_accounts', 'paid', 'payslips_released');
