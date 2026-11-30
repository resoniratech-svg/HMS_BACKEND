-- Accounts Portal Backend Migration
-- Exactly 5 New Tables (payer_cases, payer_invoices, payments_out, bank_items, account_closes)
-- + Schema Alterations (encounters, bills, payments, cash_ledgers, cash_ledger_entries, approvals)
-- + Data Backfill from encounters.payer JSON
-- + PostgreSQL RLS Policies + Month Lock Trigger Function + Allowed Analytical Views

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Schema Changes to Existing Tables (PART T3.1)
-- ─────────────────────────────────────────────────────────────────────────────

-- 1.1 encounters
ALTER TABLE encounters
  ADD COLUMN IF NOT EXISTS payer_type varchar(12) NOT NULL DEFAULT 'cash',
  ADD COLUMN IF NOT EXISTS payer_party_id uuid REFERENCES parties(id),
  ADD COLUMN IF NOT EXISTS payer_case_id uuid,
  ADD COLUMN IF NOT EXISTS approved_amount numeric(12,2),
  ADD COLUMN IF NOT EXISTS payer_status varchar(20) DEFAULT 'none';

ALTER TABLE encounters DROP CONSTRAINT IF EXISTS encounters_payer_type_check;
ALTER TABLE encounters ADD CONSTRAINT encounters_payer_type_check
  CHECK (payer_type::text = ANY (ARRAY['cash'::text, 'insurance'::text, 'scheme'::text, 'corporate'::text, 'reimbursement'::text]));

ALTER TABLE encounters DROP CONSTRAINT IF EXISTS encounters_payer_status_check;
ALTER TABLE encounters ADD CONSTRAINT encounters_payer_status_check
  CHECK (payer_status IS NULL OR payer_status::text = ANY (ARRAY['none'::text, 'pending'::text, 'approved'::text, 'final_approved'::text, 'rejected'::text]));

CREATE INDEX IF NOT EXISTS idx_encounters_payer_status
  ON encounters (hospital_id, payer_type, payer_status);

-- Backfill from encounters.payer JSON
UPDATE encounters
SET
  payer_type = CASE
    WHEN payer->>'type' IN ('cash', 'insurance', 'scheme', 'corporate', 'reimbursement') THEN payer->>'type'
    ELSE 'cash'
  END,
  approved_amount = CASE
    WHEN (payer->>'approved_amount') ~ '^[0-9]+(\.[0-9]+)?$' THEN (payer->>'approved_amount')::numeric(12,2)
    WHEN (payer->>'preAuthAmount') ~ '^[0-9]+(\.[0-9]+)?$' THEN (payer->>'preAuthAmount')::numeric(12,2)
    ELSE NULL
  END,
  payer_status = CASE
    WHEN payer->>'status' IN ('none', 'pending', 'approved', 'final_approved', 'rejected') THEN payer->>'status'
    WHEN payer->>'preauth_status' IN ('none', 'pending', 'approved', 'final_approved', 'rejected') THEN payer->>'preauth_status'
    ELSE 'none'
  END
WHERE payer IS NOT NULL AND payer != '{}'::jsonb;

-- 1.2 bills
ALTER TABLE bills
  ADD COLUMN IF NOT EXISTS verification_status varchar(10) NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS payer_type varchar(12),
  ADD COLUMN IF NOT EXISTS payer_party_id uuid REFERENCES parties(id),
  ADD COLUMN IF NOT EXISTS payer_invoice_id uuid;

ALTER TABLE bills DROP CONSTRAINT IF EXISTS bills_verification_status_check;
ALTER TABLE bills ADD CONSTRAINT bills_verification_status_check
  CHECK (verification_status::text = ANY (ARRAY['pending'::text, 'verified'::text, 'flagged'::text]));

CREATE INDEX IF NOT EXISTS idx_bills_verification
  ON bills (hospital_id, verification_status, created_at);

CREATE INDEX IF NOT EXISTS idx_bills_payer_invoice
  ON bills (hospital_id, payer_invoice_id);

-- 1.2b parties (add 'scheme' per PART T3.1)
ALTER TABLE parties DROP CONSTRAINT IF EXISTS parties_party_type_check;
ALTER TABLE parties ADD CONSTRAINT parties_party_type_check
  CHECK (party_type IN ('insurer', 'tpa', 'scheme', 'corporate', 'supplier', 'referral_partner', 'lab_partner', 'reading_partner'));

-- 1.3 payments
ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS payer_case_id uuid,
  ADD COLUMN IF NOT EXISTS payer_invoice_id uuid,
  ADD COLUMN IF NOT EXISTS tds_amount numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS business_date date NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS bank_item_id uuid;

ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_payment_type_check;
ALTER TABLE payments ADD CONSTRAINT payments_payment_type_check
  CHECK (payment_type::text = ANY (ARRAY[
    'receipt'::character varying, 'refund'::character varying, 'deposit'::character varying,
    'deposit_applied'::character varying, 'deposit_refund'::character varying, 'settlement'::character varying,
    'payer_receipt'::character varying, 'patient_due_receipt'::character varying
  ]::text[]));

CREATE INDEX IF NOT EXISTS idx_payments_business_date
  ON payments (hospital_id, business_date);

CREATE INDEX IF NOT EXISTS idx_payments_payer_case
  ON payments (hospital_id, payer_case_id);

CREATE INDEX IF NOT EXISTS idx_payments_payer_invoice
  ON payments (hospital_id, payer_invoice_id);

-- 1.4 cash_ledgers
ALTER TABLE cash_ledgers
  ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES locations(id),
  ADD COLUMN IF NOT EXISTS business_date date DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS day_closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS day_closed_by uuid REFERENCES users(id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_main_cash_ledger_daily
  ON cash_ledgers (hospital_id, branch_id, business_date)
  WHERE ledger_type = 'main';

-- 1.5 cash_ledger_entries
ALTER TABLE cash_ledger_entries
  ALTER COLUMN entry_type TYPE varchar(25),
  ADD COLUMN IF NOT EXISTS source_ledger_id uuid REFERENCES cash_ledgers(id),
  ADD COLUMN IF NOT EXISTS voucher_no varchar(25),
  ADD COLUMN IF NOT EXISTS counted_amount numeric(12,2),
  ADD COLUMN IF NOT EXISTS difference numeric(12,2),
  ADD COLUMN IF NOT EXISTS difference_reason text,
  ADD COLUMN IF NOT EXISTS bank_item_id uuid;

ALTER TABLE cash_ledger_entries DROP CONSTRAINT IF EXISTS cash_ledger_entries_entry_type_check;
ALTER TABLE cash_ledger_entries ADD CONSTRAINT cash_ledger_entries_entry_type_check
  CHECK (entry_type::text = ANY (ARRAY[
    'expenditure'::character varying, 'adjustment'::character varying, 'float_in'::character varying,
    'float_out'::character varying, 'bank_deposit'::character varying, 'other_receipt'::character varying,
    'handover_in'::character varying, 'petty_cash'::character varying, 'float_to_counter'::character varying,
    'payer_cash_receipt'::character varying
  ]::text[]));

CREATE INDEX IF NOT EXISTS idx_cash_ledger_entries_source_ledger
  ON cash_ledger_entries (hospital_id, source_ledger_id);

-- 1.6 approvals
ALTER TABLE approvals DROP CONSTRAINT IF EXISTS approvals_approval_type_check;
ALTER TABLE approvals ADD CONSTRAINT approvals_approval_type_check
  CHECK (approval_type::text = ANY (ARRAY[
    'discount'::character varying, 'refund'::character varying, 'bill_cancellation'::character varying,
    'credit_discharge'::character varying, 'write_off'::character varying, 'referral_commission'::character varying,
    'expenditure'::character varying, 'cash_difference'::character varying, 'purchase_order'::character varying,
    'stock_adjustment'::character varying, 'price_exception'::character varying, 'role_change'::character varying,
    'mod_review'::character varying, 'supplier_return'::character varying,
    'payment_out'::character varying, 'payer_write_off'::character varying
  ]::text[]));

-- 1.7 hospital_settings
ALTER TABLE hospital_settings DROP CONSTRAINT IF EXISTS hospital_settings_section_check;
ALTER TABLE hospital_settings ADD CONSTRAINT hospital_settings_section_check
  CHECK (section::text = ANY (ARRAY[
    'counters'::text, 'pricing'::text, 'clinical'::text, 'nursing'::text, 'mrd'::text,
    'store'::text, 'notifications'::text, 'inspections'::text, 'subscription'::text,
    'lab'::text, 'lab_interfaces'::text, 'print'::text, 'setup_wizard'::text, 'shifts'::text,
    'live_tracking'::text, 'escalation'::text, 'cash_ledger'::text, 'profile'::text,
    'opd'::text, 'numbering'::text, 'pharmacy'::text, 'billing'::text, 'radiology'::text,
    'pacs'::text, 'accounts'::text
  ]));

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. New Table 1: payer_cases (PART T3.2)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payer_cases (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id           uuid NOT NULL REFERENCES hospitals(id),
  branch_id             uuid REFERENCES locations(id),
  case_no               varchar(25) NOT NULL,
  case_type             varchar(10) NOT NULL CHECK (case_type IN ('insurance','scheme','corporate')),
  encounter_id          uuid NOT NULL REFERENCES encounters(id),
  patient_id            uuid NOT NULL REFERENCES patients(id),
  payer_party_id        uuid NOT NULL REFERENCES parties(id),
  tpa_party_id          uuid REFERENCES parties(id),
  policy                jsonb NOT NULL DEFAULT '{}',
  eligibility           varchar(12) CHECK (eligibility IN ('pending','eligible','not_eligible')),
  package               jsonb,
  estimate_amount       numeric(12,2),
  status                varchar(22) NOT NULL DEFAULT 'new' CHECK (status IN (
                          'new','verified','not_eligible','preauth_submitted','query_raised',
                          'query_answered','approved','enhancement_requested','enhanced',
                          'final_requested','final_approved','claim_submitted','claim_query',
                          'settled','short_settled','rejected','appeal','converted_to_cash',
                          'closed'
                        )),
  approved_initial      numeric(12,2),
  approved_current      numeric(12,2),
  approved_final        numeric(12,2),
  conditions            jsonb NOT NULL DEFAULT '{}',
  deductions            jsonb NOT NULL DEFAULT '[]',
  events                jsonb NOT NULL DEFAULT '[]',
  claim                 jsonb NOT NULL DEFAULT '{}',
  settlement            jsonb NOT NULL DEFAULT '{}',
  write_off_approval_id uuid REFERENCES approvals(id),
  followups             jsonb NOT NULL DEFAULT '[]',
  next_action_at        timestamptz,
  assigned_to           uuid REFERENCES users(id),
  closed_at             timestamptz,
  created_by            uuid,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, case_no)
);

CREATE UNIQUE INDEX IF NOT EXISTS one_open_case_per_encounter ON payer_cases (encounter_id)
  WHERE status NOT IN ('closed','converted_to_cash','not_eligible');

CREATE INDEX IF NOT EXISTS idx_payer_cases_status_action
  ON payer_cases (hospital_id, case_type, status, next_action_at);

CREATE INDEX IF NOT EXISTS idx_payer_cases_patient
  ON payer_cases (hospital_id, patient_id);

ALTER TABLE encounters DROP CONSTRAINT IF EXISTS enc_payer_case_fk;
ALTER TABLE encounters ADD CONSTRAINT enc_payer_case_fk
  FOREIGN KEY (payer_case_id) REFERENCES payer_cases(id);

ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_payer_case_fk;
ALTER TABLE payments ADD CONSTRAINT payments_payer_case_fk
  FOREIGN KEY (payer_case_id) REFERENCES payer_cases(id);

ALTER TABLE payer_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE payer_cases FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payer_cases_tenant_isolation ON payer_cases;
CREATE POLICY payer_cases_tenant_isolation ON payer_cases
  FOR ALL
  USING (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid)
  WITH CHECK (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. New Table 2: payer_invoices (PART T3.2)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payer_invoices (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  invoice_no      varchar(25) NOT NULL,
  payer_party_id  uuid NOT NULL REFERENCES parties(id),
  period_from     date NOT NULL,
  period_to       date NOT NULL,
  bill_ids        uuid[] NOT NULL,
  amount          numeric(12,2) NOT NULL,
  gst             jsonb NOT NULL DEFAULT '{}',
  total           numeric(12,2) NOT NULL,
  received        numeric(12,2) NOT NULL DEFAULT 0,
  tds_received    numeric(12,2) NOT NULL DEFAULT 0,
  balance         numeric(12,2) NOT NULL,
  sent_at         timestamptz,
  status          varchar(12) NOT NULL DEFAULT 'draft' CHECK (status IN (
                    'draft','sent','part_paid','paid','written_off','cancelled'
                  )),
  file            jsonb,
  created_by      uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, invoice_no)
);

CREATE INDEX IF NOT EXISTS idx_payer_invoices_payer_status
  ON payer_invoices (hospital_id, payer_party_id, status);

ALTER TABLE bills DROP CONSTRAINT IF EXISTS bills_payer_invoice_fk;
ALTER TABLE bills ADD CONSTRAINT bills_payer_invoice_fk
  FOREIGN KEY (payer_invoice_id) REFERENCES payer_invoices(id);

ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_payer_invoice_fk;
ALTER TABLE payments ADD CONSTRAINT payments_payer_invoice_fk
  FOREIGN KEY (payer_invoice_id) REFERENCES payer_invoices(id);

ALTER TABLE payer_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE payer_invoices FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payer_invoices_tenant_isolation ON payer_invoices;
CREATE POLICY payer_invoices_tenant_isolation ON payer_invoices
  FOR ALL
  USING (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid)
  WITH CHECK (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid);

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. New Table 3: payments_out (PART T3.2)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payments_out (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id           uuid NOT NULL REFERENCES hospitals(id),
  voucher_no            varchar(25) NOT NULL,
  payee_type            varchar(15) NOT NULL CHECK (payee_type IN (
                          'supplier','salary_batch','doctor','referral_partner',
                          'partner','patient_refund','statutory','other'
                        )),
  payee_party_id        uuid REFERENCES parties(id),
  payee_user_id         uuid REFERENCES users(id),
  period_from           date,
  period_to             date,
  statement             jsonb NOT NULL DEFAULT '{}',
  gross                 numeric(12,2) NOT NULL CHECK (gross >= 0),
  tds_section           varchar(10),
  tds_amount            numeric(12,2) NOT NULL DEFAULT 0,
  net                   numeric(12,2) NOT NULL,
  mode                  varchar(15) CHECK (mode IN ('bank_transfer','cheque','cash','upi')),
  bank_account_code     varchar(20),
  reference             varchar(60),
  paid_on               date,
  approval_id           uuid REFERENCES approvals(id),
  status                varchar(18) NOT NULL DEFAULT 'draft' CHECK (status IN (
                          'draft','pending_approval','approved','paid','cancelled'
                        )),
  cash_ledger_entry_id  uuid REFERENCES cash_ledger_entries(id),
  created_by            uuid,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, voucher_no)
);

CREATE INDEX IF NOT EXISTS idx_payments_out_payee_status
  ON payments_out (hospital_id, payee_type, status, paid_on);

ALTER TABLE payments_out ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments_out FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payments_out_tenant_isolation ON payments_out;
CREATE POLICY payments_out_tenant_isolation ON payments_out
  FOR ALL
  USING (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid)
  WITH CHECK (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid);

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. New Table 4: bank_items (PART T3.2)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS bank_items (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id       uuid NOT NULL REFERENCES hospitals(id),
  bank_account_code varchar(20) NOT NULL,
  item_type         varchar(20) NOT NULL CHECK (item_type IN (
                      'card_settlement','upi_settlement','cheque_received',
                      'cheque_issued','cash_deposit','statement_line',
                      'payer_transfer','other'
                    )),
  txn_date          date NOT NULL,
  value_date        date,
  amount            numeric(12,2) NOT NULL,
  charges           numeric(12,2) NOT NULL DEFAULT 0,
  reference         varchar(80),
  description       text,
  expected_amount   numeric(12,2),
  status            varchar(12) NOT NULL DEFAULT 'expected' CHECK (status IN (
                      'expected','deposited','matched','cleared','bounced','unmatched'
                    )),
  links             jsonb NOT NULL DEFAULT '[]',
  import_batch      varchar(30),
  created_by        uuid,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bank_items_recon
  ON bank_items (hospital_id, bank_account_code, txn_date, status);

ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_bank_item_fk;
ALTER TABLE payments ADD CONSTRAINT payments_bank_item_fk
  FOREIGN KEY (bank_item_id) REFERENCES bank_items(id);

ALTER TABLE cash_ledger_entries DROP CONSTRAINT IF EXISTS cash_entries_bank_item_fk;
ALTER TABLE cash_ledger_entries ADD CONSTRAINT cash_entries_bank_item_fk
  FOREIGN KEY (bank_item_id) REFERENCES bank_items(id);

ALTER TABLE bank_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_items FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bank_items_tenant_isolation ON bank_items;
CREATE POLICY bank_items_tenant_isolation ON bank_items
  FOR ALL
  USING (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid)
  WITH CHECK (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid);

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. New Table 5: account_closes (PART T3.2)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS account_closes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id  uuid NOT NULL REFERENCES hospitals(id),
  branch_id    uuid REFERENCES locations(id),
  month        date NOT NULL,
  checklist    jsonb NOT NULL,
  summary      jsonb NOT NULL DEFAULT '{}',
  closed_by    uuid NOT NULL REFERENCES users(id),
  closed_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, branch_id, month)
);

ALTER TABLE account_closes ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_closes FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS account_closes_tenant_isolation ON account_closes;
CREATE POLICY account_closes_tenant_isolation ON account_closes
  FOR ALL
  USING (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid)
  WITH CHECK (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid);

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. Month Lock Trigger Function (PART T3.2 Notes)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_enforce_month_lock()
RETURNS trigger AS $$
DECLARE
  v_hospital_id uuid;
  v_biz_date date;
  v_closed_count int;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_hospital_id := OLD.hospital_id;
  ELSE
    v_hospital_id := NEW.hospital_id;
  END IF;

  CASE TG_TABLE_NAME
    WHEN 'payments' THEN
      v_biz_date := CASE WHEN TG_OP = 'DELETE' THEN OLD.business_date ELSE NEW.business_date END;
    WHEN 'payments_out' THEN
      v_biz_date := CASE WHEN TG_OP = 'DELETE' THEN OLD.paid_on ELSE NEW.paid_on END;
    WHEN 'cash_ledger_entries' THEN
      SELECT business_date INTO v_biz_date FROM cash_ledgers
      WHERE id = (CASE WHEN TG_OP = 'DELETE' THEN OLD.ledger_id ELSE NEW.ledger_id END);
    WHEN 'bank_items' THEN
      v_biz_date := CASE WHEN TG_OP = 'DELETE' THEN OLD.txn_date ELSE NEW.txn_date END;
    ELSE
      v_biz_date := CURRENT_DATE;
  END CASE;

  IF v_biz_date IS NOT NULL THEN
    SELECT COUNT(*) INTO v_closed_count
    FROM account_closes
    WHERE hospital_id = v_hospital_id
      AND month = date_trunc('month', v_biz_date)::date;

    IF v_closed_count > 0 THEN
      RAISE EXCEPTION 'MONTH_CLOSED: Financial transactions dated in a closed fiscal month (%) are immutable.',
        to_char(v_biz_date, 'YYYY-MM')
        USING ERRCODE = '23505';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_lock_payments ON payments;
CREATE TRIGGER trg_lock_payments
  BEFORE INSERT OR UPDATE OR DELETE ON payments
  FOR EACH ROW EXECUTE FUNCTION fn_enforce_month_lock();

DROP TRIGGER IF EXISTS trg_lock_payments_out ON payments_out;
CREATE TRIGGER trg_lock_payments_out
  BEFORE INSERT OR UPDATE OR DELETE ON payments_out
  FOR EACH ROW EXECUTE FUNCTION fn_enforce_month_lock();

DROP TRIGGER IF EXISTS trg_lock_cash_entries ON cash_ledger_entries;
CREATE TRIGGER trg_lock_cash_entries
  BEFORE INSERT OR UPDATE OR DELETE ON cash_ledger_entries
  FOR EACH ROW EXECUTE FUNCTION fn_enforce_month_lock();

DROP TRIGGER IF EXISTS trg_lock_bank_items ON bank_items;
CREATE TRIGGER trg_lock_bank_items
  BEFORE INSERT OR UPDATE OR DELETE ON bank_items
  FOR EACH ROW EXECUTE FUNCTION fn_enforce_month_lock();

-- ─────────────────────────────────────────────────────────────────────────────
-- 8. Allowed Analytical Views (PART T3.2 Notes)
-- ─────────────────────────────────────────────────────────────────────────────

-- 8.1 receivables_view
CREATE OR REPLACE VIEW receivables_view AS
SELECT
  pc.hospital_id,
  pc.id AS ref_id,
  'payer_case'::text AS ref_type,
  pc.case_type::text AS payer_type,
  pc.payer_party_id,
  p.name AS payer_name,
  pc.case_no::text AS reference_no,
  COALESCE(pc.approved_final, pc.approved_current, 0::numeric) AS total_amount,
  COALESCE((pc.settlement->>'amount')::numeric, 0::numeric) AS received_amount,
  (COALESCE(pc.approved_final, pc.approved_current, 0::numeric) - COALESCE((pc.settlement->>'amount')::numeric, 0::numeric)) AS outstanding_balance,
  pc.created_at::date AS due_since,
  (CURRENT_DATE - pc.created_at::date) AS age_days,
  CASE
    WHEN (CURRENT_DATE - pc.created_at::date) <= 30 THEN '0-30'::text
    WHEN (CURRENT_DATE - pc.created_at::date) <= 60 THEN '31-60'::text
    WHEN (CURRENT_DATE - pc.created_at::date) <= 90 THEN '61-90'::text
    ELSE '90+'::text
  END AS bucket
FROM payer_cases pc
JOIN parties p ON p.id = pc.payer_party_id
WHERE pc.status IN ('approved','enhanced','final_approved','claim_submitted','claim_query','short_settled')

UNION ALL

SELECT
  pi.hospital_id,
  pi.id AS ref_id,
  'corporate_invoice'::text AS ref_type,
  'corporate'::text AS payer_type,
  pi.payer_party_id,
  p.name AS payer_name,
  pi.invoice_no::text AS reference_no,
  pi.total AS total_amount,
  (pi.received + pi.tds_received) AS received_amount,
  pi.balance AS outstanding_balance,
  pi.period_to AS due_since,
  (CURRENT_DATE - pi.period_to) AS age_days,
  CASE
    WHEN (CURRENT_DATE - pi.period_to) <= 30 THEN '0-30'::text
    WHEN (CURRENT_DATE - pi.period_to) <= 60 THEN '31-60'::text
    WHEN (CURRENT_DATE - pi.period_to) <= 90 THEN '61-90'::text
    ELSE '90+'::text
  END AS bucket
FROM payer_invoices pi
JOIN parties p ON p.id = pi.payer_party_id
WHERE pi.status IN ('sent','part_paid')

UNION ALL

SELECT
  b.hospital_id,
  b.id AS ref_id,
  'patient_due'::text AS ref_type,
  'patient'::text AS payer_type,
  NULL::uuid AS payer_party_id,
  COALESCE(pt.full_name, 'Patient') AS payer_name,
  b.bill_no::text AS reference_no,
  COALESCE((b.totals->>'net')::numeric, 0::numeric) AS total_amount,
  COALESCE((b.totals->>'paid')::numeric, 0::numeric) AS received_amount,
  COALESCE((b.totals->>'balance')::numeric, 0::numeric) AS outstanding_balance,
  b.created_at::date AS due_since,
  (CURRENT_DATE - b.created_at::date) AS age_days,
  CASE
    WHEN (CURRENT_DATE - b.created_at::date) <= 30 THEN '0-30'::text
    WHEN (CURRENT_DATE - b.created_at::date) <= 60 THEN '31-60'::text
    WHEN (CURRENT_DATE - b.created_at::date) <= 90 THEN '61-90'::text
    ELSE '90+'::text
  END AS bucket
FROM bills b
LEFT JOIN patients pt ON pt.id = b.patient_id
WHERE COALESCE((b.totals->>'balance')::numeric, 0::numeric) > 0 AND b.status != 'cancelled';

-- 8.2 payables_view
CREATE OR REPLACE VIEW payables_view AS
SELECT
  sd.hospital_id,
  sd.id AS ref_id,
  'supplier_grn'::text AS payable_type,
  sd.party_id,
  p.name AS payee_name,
  sd.doc_no::text AS doc_reference,
  (sd.supplier_invoice->>'invoice_no')::text AS invoice_no,
  COALESCE((sd.totals->>'net')::numeric, 0::numeric) AS gross_amount,
  COALESCE((sd.supplier_invoice->>'paid_amount')::numeric, 0::numeric) AS paid_amount,
  (COALESCE((sd.totals->>'net')::numeric, 0::numeric) - COALESCE((sd.supplier_invoice->>'paid_amount')::numeric, 0::numeric)) AS balance_due,
  COALESCE((sd.supplier_invoice->>'due_date')::date, sd.created_at::date) AS due_date,
  sd.created_at::date AS bill_date
FROM stock_documents sd
JOIN parties p ON p.id = sd.party_id
WHERE sd.doc_type = 'grn'
  AND COALESCE(sd.supplier_invoice->>'payment_status', 'unpaid') IN ('unpaid','partly')

UNION ALL

SELECT
  po.hospital_id,
  po.id AS ref_id,
  po.payee_type::text AS payable_type,
  po.payee_party_id AS party_id,
  COALESCE(p.name, u.name, 'Other') AS payee_name,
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
WHERE po.status IN ('draft','pending_approval','approved');

-- 8.3 collections_view
CREATE OR REPLACE VIEW collections_view AS
SELECT
  p.hospital_id,
  p.id AS payment_id,
  p.payment_no,
  p.payment_type,
  p.amount,
  p.cash_amount,
  p.splits,
  p.business_date,
  p.counter_id,
  p.ledger_id,
  p.status,
  p.created_at,
  b.bill_no,
  b.bill_type,
  pt.id AS patient_id,
  pt.patient_no,
  pt.full_name AS patient_name
FROM payments p
LEFT JOIN bills b ON b.id = p.bill_id
LEFT JOIN patients pt ON pt.id = p.patient_id
WHERE p.status = 'done';

-- 8.4 day_book_view
CREATE OR REPLACE VIEW day_book_view AS
SELECT
  hospital_id,
  'payment_in'::text AS txn_type,
  id AS txn_id,
  payment_no AS reference_no,
  business_date AS txn_date,
  amount,
  0::numeric AS debit,
  amount AS credit,
  payment_type AS category,
  remarks AS description,
  created_at
FROM payments
WHERE status = 'done'

UNION ALL

SELECT
  hospital_id,
  'payment_out'::text AS txn_type,
  id AS txn_id,
  voucher_no AS reference_no,
  COALESCE(paid_on, created_at::date) AS txn_date,
  net AS amount,
  net AS debit,
  0::numeric AS credit,
  payee_type AS category,
  reference AS description,
  created_at
FROM payments_out
WHERE status = 'paid'

UNION ALL

SELECT
  hospital_id,
  'cash_entry'::text AS txn_type,
  id AS txn_id,
  COALESCE(voucher_no, id::text) AS reference_no,
  created_at::date AS txn_date,
  amount,
  CASE WHEN direction = 'out' THEN amount ELSE 0::numeric END AS debit,
  CASE WHEN direction = 'in' THEN amount ELSE 0::numeric END AS credit,
  entry_type AS category,
  reason AS description,
  created_at
FROM cash_ledger_entries;

-- 8.5 gst_view
CREATE OR REPLACE VIEW gst_view AS
SELECT
  b.hospital_id,
  'outward'::text AS supply_direction,
  b.id AS doc_id,
  b.bill_no AS doc_no,
  b.created_at::date AS doc_date,
  b.bill_type AS supply_type,
  COALESCE((b.totals->>'taxable')::numeric, (b.totals->>'net')::numeric, 0::numeric) AS taxable_amount,
  COALESCE((b.totals->>'cgst')::numeric, 0::numeric) AS cgst_amount,
  COALESCE((b.totals->>'sgst')::numeric, 0::numeric) AS sgst_amount,
  COALESCE((b.totals->>'igst')::numeric, 0::numeric) AS igst_amount,
  COALESCE((b.totals->>'gst')::numeric, (b.totals->>'cgst')::numeric + (b.totals->>'sgst')::numeric, 0::numeric) AS total_gst,
  COALESCE((b.totals->>'net')::numeric, 0::numeric) AS total_amount
FROM bills b
WHERE b.status != 'cancelled';

-- 8.6 tds_view
CREATE OR REPLACE VIEW tds_view AS
SELECT
  po.hospital_id,
  'deducted'::text AS tds_direction,
  po.id AS record_id,
  po.voucher_no AS reference_no,
  COALESCE(po.paid_on, po.created_at::date) AS record_date,
  po.payee_type AS party_kind,
  COALESCE(p.name, u.name) AS party_name,
  COALESCE(p.attributes->>'pan', u.profile->>'pan') AS pan,
  po.tds_section,
  po.gross AS base_amount,
  po.tds_amount,
  po.net AS net_paid
FROM payments_out po
LEFT JOIN parties p ON p.id = po.payee_party_id
LEFT JOIN users u ON u.id = po.payee_user_id
WHERE po.status = 'paid' AND po.tds_amount > 0

UNION ALL

SELECT
  p.hospital_id,
  'suffered'::text AS tds_direction,
  p.id AS record_id,
  p.payment_no AS reference_no,
  p.business_date AS record_date,
  'payer'::text AS party_kind,
  NULL::text AS party_name,
  NULL::text AS pan,
  '194J'::varchar(10) AS tds_section,
  (p.amount + p.tds_amount) AS base_amount,
  p.tds_amount,
  p.amount AS net_paid
FROM payments p
WHERE p.payment_type = 'payer_receipt' AND p.tds_amount > 0;

-- 8.7 handovers scope update
ALTER TABLE handovers DROP CONSTRAINT IF EXISTS handovers_scope_check;
ALTER TABLE handovers ADD CONSTRAINT handovers_scope_check CHECK (scope IN ('doctor_shift', 'doctor_cross_cover', 'nurse_shift', 'lab_shift', 'radiology_shift', 'pharmacy_shift', 'accounts_shift', 'cashier_shift', 'accounts'));
