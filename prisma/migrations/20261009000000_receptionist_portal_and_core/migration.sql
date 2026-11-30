-- Receptionist Portal & Shared Clinical Core Migration
-- 9 New Tables + Schema Alterations + RLS Policies + Trigram Indexing

-- 1. Enable pg_trgm extension for fuzzy name searches and duplicate detection
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 2. Schema Changes to existing tables (PART R8)

-- 2.1 Update parties table to allow 'referral_partner'
ALTER TABLE parties ALTER COLUMN party_type TYPE varchar(25);
ALTER TABLE parties DROP CONSTRAINT IF EXISTS parties_party_type_check;
ALTER TABLE parties ADD CONSTRAINT parties_party_type_check
  CHECK (party_type IN ('corporate','insurer','tpa','scheme','supplier','referral_partner'));

-- 2.2 Update data_imports table to allow 'patients_hospital'
ALTER TABLE data_imports ALTER COLUMN import_type TYPE varchar(30);
ALTER TABLE data_imports DROP CONSTRAINT IF EXISTS data_imports_import_type_check;
ALTER TABLE data_imports ADD CONSTRAINT data_imports_import_type_check
  CHECK (import_type IN ('patients','staff','price_list','drug_stock','wards_beds','referral_partners','inspections_history','patients_hospital'));

-- 3. Exactly 9 New Tables (PART R9)

-- 3.1 patients
CREATE TABLE IF NOT EXISTS patients (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id       uuid NOT NULL REFERENCES hospitals(id),
  patient_no        varchar(20) NOT NULL,
  title             varchar(10) NOT NULL,
  full_name         varchar(150) NOT NULL,
  gender            varchar(10) NOT NULL CHECK (gender IN ('male','female','other','unknown')),
  dob               date,
  dob_estimated     boolean NOT NULL DEFAULT false,
  mobile            varchar(15),
  alt_mobile        varchar(15),
  email             varchar(160),
  city              varchar(80),
  address           jsonb NOT NULL DEFAULT '{}',
  abha_number       varchar(20),
  id_proof          jsonb NOT NULL DEFAULT '{}',
  guardian          jsonb NOT NULL DEFAULT '{}',
  blood_group       varchar(5),
  profile           jsonb NOT NULL DEFAULT '{}',
  payer             jsonb NOT NULL DEFAULT '{"type":"cash"}',
  referral          jsonb NOT NULL DEFAULT '{}',
  consents          jsonb NOT NULL DEFAULT '[]',
  flags             text[] NOT NULL DEFAULT '{}',
  mother_patient_id uuid REFERENCES patients(id),
  merged_into_id    uuid REFERENCES patients(id),
  documents         jsonb NOT NULL DEFAULT '[]',
  status            varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','merged','inactive')),
  created_by        uuid,
  updated_by        uuid,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, patient_no)
);

CREATE INDEX IF NOT EXISTS idx_patients_hospital_mobile ON patients (hospital_id, mobile);
CREATE INDEX IF NOT EXISTS idx_patients_hospital_abha ON patients (hospital_id, abha_number);
CREATE INDEX IF NOT EXISTS idx_patients_full_name_trgm ON patients USING gin (full_name gin_trgm_ops);

-- 3.2 encounters
CREATE TABLE IF NOT EXISTS encounters (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id         uuid NOT NULL REFERENCES hospitals(id),
  branch_id           uuid REFERENCES locations(id),
  patient_id          uuid NOT NULL REFERENCES patients(id),
  encounter_type      varchar(15) NOT NULL CHECK (encounter_type IN
                      ('opd','emergency','ipd','daycare','teleconsult','diagnostic_walkin')),
  encounter_no        varchar(25) NOT NULL,
  visit_number        int,
  visit_kind          varchar(15) CHECK (visit_kind IN ('new','follow_up','free_follow_up')),
  department_id       uuid REFERENCES departments(id),
  doctor_user_id      uuid REFERENCES users(id),
  care_team           jsonb NOT NULL DEFAULT '[]',
  parent_encounter_id uuid REFERENCES encounters(id),
  series_id           uuid,
  scheduled_at        timestamptz,
  slot_minutes        int,
  channel             varchar(15),
  arrived_at          timestamptz,
  token_no            int,
  priority            varchar(15),
  queue_status        varchar(20) CHECK (queue_status IN
                      ('booked','arrived','waiting','vitals_done','with_doctor',
                       'awaiting_results','completed','skipped','no_show','cancelled')),
  triage_level        varchar(10),
  mlc                 boolean NOT NULL DEFAULT false,
  mlc_no              varchar(30),
  pre_alert           jsonb,
  payer               jsonb NOT NULL DEFAULT '{"type":"cash"}',
  referral            jsonb NOT NULL DEFAULT '{}',
  admission           jsonb NOT NULL DEFAULT '{}',
  current_bed_id      uuid REFERENCES locations(id),
  admitted_at         timestamptz,
  discharge           jsonb NOT NULL DEFAULT '{}',
  discharged_at       timestamptz,
  status              varchar(25) NOT NULL DEFAULT 'open' CHECK (status IN
                      ('booked','open','admitted','discharge_advised',
                       'closed','cancelled','merged')),
  cancel_reason       text,
  created_by          uuid,
  updated_by          uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, encounter_no)
);

CREATE INDEX IF NOT EXISTS idx_encounters_hospital_patient ON encounters (hospital_id, patient_id);
CREATE INDEX IF NOT EXISTS idx_encounters_doctor_scheduled ON encounters (hospital_id, doctor_user_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_encounters_type_status ON encounters (hospital_id, encounter_type, status);
CREATE INDEX IF NOT EXISTS idx_encounters_parent ON encounters (parent_encounter_id);

-- 3.3 encounter_locations
CREATE TABLE IF NOT EXISTS encounter_locations (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id   uuid NOT NULL REFERENCES hospitals(id),
  encounter_id  uuid NOT NULL REFERENCES encounters(id),
  bed_id        uuid NOT NULL REFERENCES locations(id),
  status        varchar(10) NOT NULL CHECK (status IN ('reserved','occupied','released','cancelled')),
  reserved_at   timestamptz NOT NULL DEFAULT now(),
  reserved_by   uuid,
  occupied_at   timestamptz,
  occupied_by   uuid,
  released_at   timestamptz,
  released_by   uuid,
  reason        varchar(255),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_encounter_locations_encounter ON encounter_locations (hospital_id, encounter_id);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_per_bed ON encounter_locations (bed_id)
  WHERE status IN ('reserved','occupied');

-- 3.4 service_orders
CREATE TABLE IF NOT EXISTS service_orders (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id      uuid NOT NULL REFERENCES hospitals(id),
  encounter_id     uuid NOT NULL REFERENCES encounters(id),
  patient_id       uuid NOT NULL REFERENCES patients(id),
  order_no         varchar(25) NOT NULL,
  order_type       varchar(12) NOT NULL CHECK (order_type IN ('lab','radiology','procedure')),
  service_code     varchar(40) NOT NULL,
  service_name     varchar(200) NOT NULL,
  priority         varchar(10) NOT NULL DEFAULT 'routine' CHECK (priority IN ('routine','urgent','stat')),
  ordered_by       uuid REFERENCES users(id),
  outside_doctor   jsonb,
  payment_status   varchar(10) NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','paid','deferred','waived')),
  released_at      timestamptz,
  status           varchar(20) NOT NULL DEFAULT 'placed' CHECK (status IN
                   ('placed','released','in_progress','completed','cancelled')),
  clinical         jsonb NOT NULL DEFAULT '{}',
  charge_id        uuid,
  created_by       uuid,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, order_no)
);

CREATE INDEX IF NOT EXISTS idx_service_orders_payment_status ON service_orders (hospital_id, encounter_id, payment_status);
CREATE INDEX IF NOT EXISTS idx_service_orders_status ON service_orders (hospital_id, order_type, status);

-- 3.5 charges
CREATE TABLE IF NOT EXISTS charges (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id          uuid NOT NULL REFERENCES hospitals(id),
  encounter_id         uuid NOT NULL REFERENCES encounters(id),
  patient_id           uuid NOT NULL REFERENCES patients(id),
  source_type          varchar(20) NOT NULL CHECK (source_type IN
                       ('consultation','lab','radiology','procedure','bed_day',
                        'nursing','doctor_visit','icu','pharmacy','ot','surgery',
                        'anaesthesia','package','consumable','misc')),
  source_id            uuid,
  price_item_id        uuid REFERENCES price_items(id),
  service_code         varchar(40) NOT NULL,
  service_name         varchar(200) NOT NULL,
  service_date         date NOT NULL,
  qty                  numeric(10,2) NOT NULL DEFAULT 1,
  rate                 numeric(12,2) NOT NULL,
  gross                numeric(12,2) NOT NULL,
  discount             numeric(12,2) NOT NULL DEFAULT 0,
  discount_reason      text,
  discount_by          uuid,
  discount_approval_id uuid REFERENCES approvals(id),
  coupon_id            uuid REFERENCES coupons(id),
  gst_percent          numeric(5,2) NOT NULL DEFAULT 0,
  net                  numeric(12,2) NOT NULL,
  payer_share          numeric(12,2) NOT NULL DEFAULT 0,
  patient_share        numeric(12,2) NOT NULL,
  non_payable          boolean NOT NULL DEFAULT false,
  doctor_user_id       uuid REFERENCES users(id),
  bill_id              uuid,
  status               varchar(10) NOT NULL DEFAULT 'unbilled' CHECK (status IN ('unbilled','billed','cancelled')),
  posted_by            uuid,
  posted_at            timestamptz NOT NULL DEFAULT now(),
  cancel_reason        text
);

CREATE INDEX IF NOT EXISTS idx_charges_encounter_status ON charges (hospital_id, encounter_id, status);

-- 3.6 bills
CREATE TABLE IF NOT EXISTS bills (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id        uuid NOT NULL REFERENCES hospitals(id),
  branch_id          uuid REFERENCES locations(id),
  bill_no            varchar(25) NOT NULL,
  bill_type          varchar(15) NOT NULL CHECK (bill_type IN
                     ('opd','lab','radiology','procedure','ipd_interim','ipd_final','emergency','daycare')),
  encounter_id       uuid NOT NULL REFERENCES encounters(id),
  patient_id         uuid NOT NULL REFERENCES patients(id),
  payer              jsonb NOT NULL DEFAULT '{"type":"cash"}',
  totals             jsonb NOT NULL,
  status             varchar(20) NOT NULL DEFAULT 'draft' CHECK (status IN
                     ('draft','pending_approval','awaiting_payer','unpaid',
                      'partially_paid','paid','credit','cancelled','refunded')),
  counter_id         uuid REFERENCES locations(id),
  ledger_id          uuid,
  verification       jsonb NOT NULL DEFAULT '{}',
  locked             boolean NOT NULL DEFAULT false,
  cancel_approval_id uuid REFERENCES approvals(id),
  print_count        int NOT NULL DEFAULT 0,
  created_by         uuid,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, bill_no)
);

ALTER TABLE charges ADD CONSTRAINT charges_bill_fk FOREIGN KEY (bill_id) REFERENCES bills(id);
CREATE INDEX IF NOT EXISTS idx_charges_bill_id ON charges (bill_id);
CREATE INDEX IF NOT EXISTS idx_bills_encounter ON bills (hospital_id, encounter_id);
CREATE INDEX IF NOT EXISTS idx_bills_creator_date ON bills (hospital_id, created_by, created_at);
CREATE INDEX IF NOT EXISTS idx_bills_status ON bills (hospital_id, status);

-- 3.7 payments
CREATE TABLE IF NOT EXISTS payments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id   uuid NOT NULL REFERENCES hospitals(id),
  payment_no    varchar(25) NOT NULL,
  payment_type  varchar(15) NOT NULL CHECK (payment_type IN
                ('receipt','deposit','refund','deposit_applied','deposit_refund')),
  encounter_id  uuid REFERENCES encounters(id),
  patient_id    uuid REFERENCES patients(id),
  bill_id       uuid REFERENCES bills(id),
  amount        numeric(12,2) NOT NULL CHECK (amount > 0),
  splits        jsonb NOT NULL,
  cash_amount   numeric(12,2) NOT NULL DEFAULT 0,
  counter_id    uuid REFERENCES locations(id),
  ledger_id     uuid,
  approval_id   uuid REFERENCES approvals(id),
  status        varchar(10) NOT NULL DEFAULT 'done' CHECK (status IN ('done','cancelled')),
  remarks       text,
  created_by    uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, payment_no)
);

CREATE INDEX IF NOT EXISTS idx_payments_encounter ON payments (hospital_id, encounter_id);
CREATE INDEX IF NOT EXISTS idx_payments_ledger ON payments (hospital_id, ledger_id);
CREATE INDEX IF NOT EXISTS idx_payments_bill ON payments (bill_id);

-- 3.8 cash_ledgers
CREATE TABLE IF NOT EXISTS cash_ledgers (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id            uuid NOT NULL REFERENCES hospitals(id),
  ledger_no              varchar(25) NOT NULL,
  ledger_type            varchar(10) NOT NULL DEFAULT 'counter' CHECK (ledger_type IN ('counter','main')),
  counter_id             uuid REFERENCES locations(id),
  user_id                uuid NOT NULL REFERENCES users(id),
  shift_name             varchar(30),
  opened_at              timestamptz NOT NULL DEFAULT now(),
  opening_balance        numeric(12,2) NOT NULL,
  opening_denoms         jsonb NOT NULL DEFAULT '{}',
  opening_received_from  uuid REFERENCES cash_ledgers(id),
  opening_difference     numeric(12,2) NOT NULL DEFAULT 0,
  closed_at              timestamptz,
  expected_closing       numeric(12,2),
  counted_closing        numeric(12,2),
  closing_denoms         jsonb,
  difference             numeric(12,2),
  difference_reason      text,
  difference_approval_id uuid REFERENCES approvals(id),
  handover               jsonb,
  non_cash_summary       jsonb,
  status                 varchar(15) NOT NULL DEFAULT 'open' CHECK (status IN
                         ('open','closed','handed_over','received')),
  UNIQUE (hospital_id, ledger_no)
);

CREATE UNIQUE INDEX IF NOT EXISTS one_open_ledger_per_user_counter ON cash_ledgers (user_id, counter_id)
  WHERE status = 'open';

ALTER TABLE payments ADD CONSTRAINT payments_ledger_fk FOREIGN KEY (ledger_id) REFERENCES cash_ledgers(id);

-- 3.9 cash_ledger_entries
CREATE TABLE IF NOT EXISTS cash_ledger_entries (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id   uuid NOT NULL REFERENCES hospitals(id),
  ledger_id     uuid NOT NULL REFERENCES cash_ledgers(id),
  entry_type    varchar(15) NOT NULL CHECK (entry_type IN
                ('expenditure','adjustment','float_in','float_out','bank_deposit','other_receipt')),
  category_code varchar(30),
  amount        numeric(12,2) NOT NULL CHECK (amount > 0),
  direction     varchar(3) NOT NULL CHECK (direction IN ('in','out')),
  reason        text NOT NULL,
  paid_to       varchar(120),
  attachment    jsonb,
  approval_id   uuid REFERENCES approvals(id),
  status        varchar(10) NOT NULL DEFAULT 'counted' CHECK (status IN ('pending','counted','rejected')),
  created_by    uuid,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cash_ledger_entries_ledger ON cash_ledger_entries (hospital_id, ledger_id);

-- 4. Enable Row Level Security (RLS) on all 9 new tables
DO $$
DECLARE
  tbl text;
  tables text[] := ARRAY[
    'patients',
    'encounters',
    'encounter_locations',
    'service_orders',
    'charges',
    'bills',
    'payments',
    'cash_ledgers',
    'cash_ledger_entries'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I;', tbl || '_tenant_isolation', tbl);
    EXECUTE format('CREATE POLICY %I ON %I USING (hospital_id = current_setting(''app.hospital_id'', true)::uuid);', tbl || '_tenant_isolation', tbl);
  END LOOP;
END $$;
