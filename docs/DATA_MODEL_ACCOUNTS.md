# Data Model Architecture: Accounts Portal Backend

## 1. Overview & Architectural Principles

This document defines the comprehensive **Data Model Architecture** for the **Accounts Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The data model strictly complies with the following foundational architectural mandates:

1. **Strict 5-New-Table Rule (PART T3.2):** Exactly 5 new tables are created:
   * `payer_cases` (insurance, government scheme, and corporate credit cases per encounter)
   * `payer_invoices` (corporate monthly consolidated invoices and payer statements)
   * `payments_out` (disbursements for suppliers, salaries, doctor payouts, commissions, partners, refunds, statutory)
   * `bank_items` (card/UPI settlements, cheques received/issued, cash deposits, bank statement lines)
   * `account_closes` (monthly financial close checklist, balance snapshots, and fiscal lock state)
   No other tables, shadow entities, or redundant tracking tables are permitted. All other accounts workflows map directly into these 5 tables and targeted non-breaking enhancements to existing tables.
2. **PostgreSQL Row-Level Security (RLS):** Every new table includes `hospital_id uuid NOT NULL REFERENCES hospitals(id)` with `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. Queries execute within isolated tenant database sessions parameterized by `current_setting('app.hospital_id', true)::uuid`. Application-level filtering (`where: { hospitalId }`) is enforced as defense-in-depth.
3. **Fiscal Period Immutability (Month Lock):**
   * Once a fiscal month is closed in `account_closes`, all historical financial records are locked.
   * Both a PostgreSQL database trigger (`trg_enforce_month_lock`) and application service guards reject any INSERT, UPDATE, or DELETE on financial records (`payments`, `payments_out`, `cash_ledger_entries`, `bank_items`, `payer_cases` settlement fields, `bills` and `charges` financial fields) whose business date falls in a closed month (HTTP 409 `MONTH_CLOSED`).
   * Corrections to closed periods are strictly recorded as explicit reversing entries dated in an active open month with mandatory audit reasons.
4. **Zero Physical Deletions:** No bills, payments, ledger entries, payer cases, vouchers, or statements are physically deleted. Cancellations, write-offs, and voids use explicit status transitions with mandatory reasons and supervisor approvals.
5. **Exact Decimal Precision (Zero Floating Point):** All currency amounts, percentages, and balances use PostgreSQL `numeric(12,2)` / `numeric(5,2)` and runtime `Decimal` instances (`decimal.js` / `Prisma.Decimal`).
6. **Double-Action Prevention & Strict Concurrency:**
   * One open Main Cash Ledger per hospital branch per business date (`UNIQUE (hospital_id, branch_id, business_date) WHERE ledger_type = 'main'`).
   * One active payer case per encounter (`UNIQUE INDEX one_open_case_per_encounter ON payer_cases (encounter_id) WHERE status NOT IN ('closed','converted_to_cash','not_eligible')`).
   * Concurrency-safe atomic updates prevent double handover receipts, double payments out, and duplicate claim settlements.

---

## 2. Changes to Existing Tables (PART T3.1)

### 2.1 `encounters`
* **Purpose:** Clinical visit and inpatient admission records.
* **Why Changes are Needed:** Accounts needs direct, indexed columns for payer type, approved amounts, and payer lifecycle status (replacing slow JSON extraction) while maintaining full backwards compatibility with existing consumers reading `encounters.payer` JSON.
* **Schema Modifications:**
  * Add `payer_type varchar(12) NOT NULL DEFAULT 'cash' CHECK (payer_type IN ('cash','insurance','scheme','corporate','reimbursement'))`.
  * Add `payer_party_id uuid REFERENCES parties(id)`.
  * Add `payer_case_id uuid` (FK to `payer_cases.id` after table creation).
  * Add `approved_amount numeric(12,2)`.
  * Add `payer_status varchar(20)` (`'none'`, `'pending'`, `'approved'`, `'final_approved'`, `'rejected'`).
  * Add composite index `(hospital_id, payer_type, payer_status)`.
  * Backfill data from existing `encounters.payer` JSON.
* **SQL DDL:**
  ```sql
  ALTER TABLE encounters
    ADD COLUMN IF NOT EXISTS payer_type varchar(12) NOT NULL DEFAULT 'cash',
    ADD COLUMN IF NOT EXISTS payer_party_id uuid REFERENCES parties(id),
    ADD COLUMN IF NOT EXISTS payer_case_id uuid,
    ADD COLUMN IF NOT EXISTS approved_amount numeric(12,2),
    ADD COLUMN IF NOT EXISTS payer_status varchar(20) DEFAULT 'none';

  ALTER TABLE encounters DROP CONSTRAINT IF EXISTS encounters_payer_type_check;
  ALTER TABLE encounters ADD CONSTRAINT encounters_payer_type_check
    CHECK (payer_type IN ('cash','insurance','scheme','corporate','reimbursement'));

  ALTER TABLE encounters DROP CONSTRAINT IF EXISTS encounters_payer_status_check;
  ALTER TABLE encounters ADD CONSTRAINT encounters_payer_status_check
    CHECK (payer_status IS NULL OR payer_status IN ('none','pending','approved','final_approved','rejected'));

  CREATE INDEX IF NOT EXISTS idx_encounters_payer_status
    ON encounters (hospital_id, payer_type, payer_status);

  -- Data Backfill from payer JSON:
  UPDATE encounters
  SET
    payer_type = COALESCE(NULLIF(payer->>'type', ''), 'cash'),
    approved_amount = CASE
      WHEN (payer->>'approved_amount') ~ '^[0-9]+(\.[0-9]+)?$' THEN (payer->>'approved_amount')::numeric(12,2)
      WHEN (payer->>'preAuthAmount') ~ '^[0-9]+(\.[0-9]+)?$' THEN (payer->>'preAuthAmount')::numeric(12,2)
      ELSE NULL
    END,
    payer_status = CASE
      WHEN payer->>'status' IN ('none','pending','approved','final_approved','rejected') THEN payer->>'status'
      WHEN payer->>'preauth_status' IN ('none','pending','approved','final_approved','rejected') THEN payer->>'preauth_status'
      ELSE 'none'
    END
  WHERE payer IS NOT NULL AND payer != '{}'::jsonb;
  ```

### 2.2 `bills`
* **Purpose:** Financial invoices for patient and customer services.
* **Why Changes are Needed:** Accounts verifies bills and flags discrepancies back to counter users. Bills for insured and corporate encounters must link to corporate invoices and store payer attribution directly.
* **Schema Modifications:**
  * Add `verification_status varchar(10) NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending','verified','flagged'))`.
  * Add index on `(hospital_id, verification_status, created_at)`.
  * Add `payer_type varchar(12)`.
  * Add `payer_party_id uuid REFERENCES parties(id)`.
  * Add `payer_invoice_id uuid` (FK to `payer_invoices.id`).
* **SQL DDL:**
  ```sql
  ALTER TABLE bills
    ADD COLUMN IF NOT EXISTS verification_status varchar(10) NOT NULL DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS payer_type varchar(12),
    ADD COLUMN IF NOT EXISTS payer_party_id uuid REFERENCES parties(id),
    ADD COLUMN IF NOT EXISTS payer_invoice_id uuid;

  ALTER TABLE bills DROP CONSTRAINT IF EXISTS bills_verification_status_check;
  ALTER TABLE bills ADD CONSTRAINT bills_verification_status_check
    CHECK (verification_status IN ('pending','verified','flagged'));

  CREATE INDEX IF NOT EXISTS idx_bills_verification
    ON bills (hospital_id, verification_status, created_at);

  CREATE INDEX IF NOT EXISTS idx_bills_payer_invoice
    ON bills (hospital_id, payer_invoice_id);
  ```

### 2.3 `charges`
* **Purpose:** Line items on patient running bills.
* **Status:** `payer_share`, `patient_share`, and `non_payable` already exist on `charges`. These fields are actively recalculated and updated by the shared **Payer-Split Service** (`src/modules/hospital/core/payer/payerSplit.service.ts`).

### 2.4 `payments`
* **Purpose:** Financial payments, receipts, and refunds.
* **Why Changes are Needed:** Accounts records institutional settlements (`payer_receipt`) where `patient_id` may be NULL, receives patient due collections (`patient_due_receipt`), records TDS withheld by payers, tracks business accounting dates, and associates payments with bank reconciliation items.
* **Schema Modifications:**
  * Update `payment_type` CHECK constraint to include `'payer_receipt'` and `'patient_due_receipt'`.
  * Add `payer_case_id uuid REFERENCES payer_cases(id)`.
  * Add `payer_invoice_id uuid REFERENCES payer_invoices(id)`.
  * Add `tds_amount numeric(12,2) NOT NULL DEFAULT 0`.
  * Add `business_date date NOT NULL DEFAULT CURRENT_DATE`.
  * Add `bank_item_id uuid` (FK to `bank_items.id`).
  * Relax `patient_id` and `encounter_id` constraints to permit NULL when `payment_type = 'payer_receipt'`.
* **SQL DDL:**
  ```sql
  ALTER TABLE payments
    ADD COLUMN IF NOT EXISTS payer_case_id uuid,
    ADD COLUMN IF NOT EXISTS payer_invoice_id uuid,
    ADD COLUMN IF NOT EXISTS tds_amount numeric(12,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS business_date date NOT NULL DEFAULT CURRENT_DATE,
    ADD COLUMN IF NOT EXISTS bank_item_id uuid;

  ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_payment_type_check;
  ALTER TABLE payments ADD CONSTRAINT payments_payment_type_check
    CHECK (payment_type IN (
      'receipt', 'refund', 'deposit', 'deposit_applied', 'deposit_refund',
      'settlement', 'payer_receipt', 'patient_due_receipt'
    ));

  CREATE INDEX IF NOT EXISTS idx_payments_business_date
    ON payments (hospital_id, business_date);

  CREATE INDEX IF NOT EXISTS idx_payments_payer_case
    ON payments (hospital_id, payer_case_id);

  CREATE INDEX IF NOT EXISTS idx_payments_payer_invoice
    ON payments (hospital_id, payer_invoice_id);
  ```

### 2.5 `cash_ledgers`
* **Purpose:** Daily cash registers and shift drawers.
* **Why Changes are Needed:** Support the daily hospital Main Cash Ledger per branch, business date tracking, and day close timestamps.
* **Schema Modifications:**
  * Add `business_date date DEFAULT CURRENT_DATE`.
  * Add `day_closed_at timestamptz`.
  * Add `day_closed_by uuid REFERENCES users(id)`.
  * Add UNIQUE partial index for main ledgers: `UNIQUE (hospital_id, branch_id, business_date) WHERE ledger_type = 'main'`.
* **SQL DDL:**
  ```sql
  ALTER TABLE cash_ledgers
    ADD COLUMN IF NOT EXISTS business_date date DEFAULT CURRENT_DATE,
    ADD COLUMN IF NOT EXISTS day_closed_at timestamptz,
    ADD COLUMN IF NOT EXISTS day_closed_by uuid REFERENCES users(id);

  CREATE UNIQUE INDEX IF NOT EXISTS uq_main_cash_ledger_daily
    ON cash_ledgers (hospital_id, branch_id, business_date)
    WHERE ledger_type = 'main';
  ```

### 2.6 `cash_ledger_entries`
* **Purpose:** Cash drawer line-item transactions.
* **Why Changes are Needed:** Accounts records counter cash handovers, petty cash vouchers, cash floats to counter drawers, physical counted denominations, and bank cash deposits.
* **Schema Modifications:**
  * Update `entry_type` CHECK constraint to include: `'handover_in'`, `'petty_cash'`, `'float_to_counter'`, `'payer_cash_receipt'`.
  * Add `source_ledger_id uuid REFERENCES cash_ledgers(id)`.
  * Add `voucher_no varchar(25)`.
  * Add `counted_amount numeric(12,2)`.
  * Add `difference numeric(12,2)`.
  * Add `difference_reason text`.
  * Add `bank_item_id uuid`.
* **SQL DDL:**
  ```sql
  ALTER TABLE cash_ledger_entries
    ADD COLUMN IF NOT EXISTS source_ledger_id uuid REFERENCES cash_ledgers(id),
    ADD COLUMN IF NOT EXISTS voucher_no varchar(25),
    ADD COLUMN IF NOT EXISTS counted_amount numeric(12,2),
    ADD COLUMN IF NOT EXISTS difference numeric(12,2),
    ADD COLUMN IF NOT EXISTS difference_reason text,
    ADD COLUMN IF NOT EXISTS bank_item_id uuid;

  ALTER TABLE cash_ledger_entries DROP CONSTRAINT IF EXISTS cash_ledger_entries_entry_type_check;
  ALTER TABLE cash_ledger_entries ADD CONSTRAINT cash_ledger_entries_entry_type_check
    CHECK (entry_type IN (
      'expenditure', 'adjustment', 'float_in', 'float_out', 'bank_deposit',
      'other_receipt', 'handover_in', 'petty_cash', 'float_to_counter', 'payer_cash_receipt'
    ));

  CREATE INDEX IF NOT EXISTS idx_cash_ledger_entries_source_ledger
    ON cash_ledger_entries (hospital_id, source_ledger_id);
  ```

### 2.7 `approvals`
* **Purpose:** Multi-level approval engine for administrative and financial decisions.
* **Why Changes are Needed:** Expand approval types to cover disbursements above limits (`payment_out`) and uncollectible insurance/scheme write-offs (`payer_write_off`).
* **Schema Modifications:**
  * Update `approval_type` CHECK constraint to include `'payment_out'` and `'payer_write_off'`.
* **SQL DDL:**
  ```sql
  ALTER TABLE approvals DROP CONSTRAINT IF EXISTS approvals_approval_type_check;
  ALTER TABLE approvals ADD CONSTRAINT approvals_approval_type_check
    CHECK (approval_type IN (
      'discount', 'cancellation', 'refund', 'credit_discharge',
      'cash_difference', 'stock_adjustment', 'supplier_return',
      'referral_commission', 'payment_out', 'payer_write_off'
    ));
  ```

### 2.8 `stock_documents`
* **Purpose:** Goods receipt notes (GRN), store transfers, and supplier returns.
* **Why Changes are Needed:** Supplier invoice tracking for accounts payable. Tracks payment due date, paid amounts, payment status, and supplier credit notes.
* **Schema Modifications:**
  * `supplier_invoice` JSON gains: `due_date`, `paid_amount`, `payment_status` (`'unpaid'`, `'partly'`, `'paid'`).
  * `return_to_supplier` documents gain: `credit_amount`, `adjusted_amount`.

### 2.9 `hospital_settings`
* **Purpose:** System configuration sections.
* **Why Changes are Needed:** Stores accounts parameters: cash limits, enhancement alert %, awaiting-payer alert minutes, deposit-refund alert days, due reminder schedules, card/UPI MDR %, bank accounts, TDS sections & rates, GST mappings, chart of accounts heads, payment approval limits, and export formats.
* **Schema Modifications:**
  * Update `section` CHECK constraint to include `'accounts'`.

### 2.10 `parties`
* **Purpose:** External entities (insurers, TPAs, schemes, corporate clients, vendors, partners).
* **Why Changes are Needed:** Reused directly. Attributes JSON stores payee PAN and bank account details for electronic disbursements.

### 2.11 `handovers`
* **Purpose:** Multi-departmental shift handover continuity.
* **Why Changes are Needed:** Support Accounts department shift and cashier handovers with formal sign-offs and timeout escalations.
* **Schema Modifications:**
  * Update `handovers_scope_check` constraint to include `'accounts'`, `'accounts_shift'`, and `'cashier_shift'`.
* **SQL DDL:**
  ```sql
  ALTER TABLE handovers DROP CONSTRAINT IF EXISTS handovers_scope_check;
  ALTER TABLE handovers ADD CONSTRAINT handovers_scope_check
    CHECK (scope::text = ANY (ARRAY[
      'ward'::text, 'unit'::text, 'department'::text, 'hospital'::text,
      'doctor_shift'::text, 'nurse_shift'::text, 'duty_doctor'::text,
      'lab'::text, 'radiology'::text, 'pharmacy'::text,
      'accounts'::text, 'accounts_shift'::text, 'cashier_shift'::text
    ]));
  ```

---

## 3. New Tables (PART T3.2 - Exactly 5)

### 3.1 `payer_cases`
* **Purpose:** Manages the full lifecycle of an Insurance (TPA), Government Scheme (Aarogyasri / PM-JAY), or Corporate credit case linked to a clinical encounter.
* **SQL DDL:**
  ```sql
  CREATE TABLE payer_cases (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    hospital_id           uuid NOT NULL REFERENCES hospitals(id),
    branch_id             uuid REFERENCES locations(id),
    case_no               varchar(25) NOT NULL,
    case_type             varchar(10) NOT NULL CHECK (case_type IN ('insurance','scheme','corporate')),
    encounter_id          uuid NOT NULL REFERENCES encounters(id),
    patient_id            uuid NOT NULL REFERENCES patients(id),
    payer_party_id        uuid NOT NULL REFERENCES parties(id),     -- Insurer / Scheme / Company
    tpa_party_id          uuid REFERENCES parties(id),              -- TPA intermediary (optional)
    policy                jsonb NOT NULL DEFAULT '{}',
      -- policy_no, member_id, card_id, family_id, validity, sum_insured, balance,
      -- room_limit, co_pay_percent, exclusions, authorisation_letter, documents[]
    eligibility           varchar(12) CHECK (eligibility IN ('pending','eligible','not_eligible')),
    package               jsonb,                                     -- Scheme package: { code, name, amount, price_item_id }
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
    conditions            jsonb NOT NULL DEFAULT '{}',               -- room_limit, co_pay, non_payable_codes[], notes
    deductions            jsonb NOT NULL DEFAULT '[]',               -- [{ reason, amount }]
    events                jsonb NOT NULL DEFAULT '[]',
      -- [{ type, at, amount, reference, documents[], by, doctor_query_id }]
    claim                 jsonb NOT NULL DEFAULT '{}',               -- { submitted_at, mode, reference, checklist{}, pack_file }
    settlement            jsonb NOT NULL DEFAULT '{}',               -- { amount, date, utr, cheque, tds, deductions[], payment_id }
    write_off_approval_id uuid REFERENCES approvals(id),
    followups             jsonb NOT NULL DEFAULT '[]',               -- Scheme follow-up consultation reminders
    next_action_at        timestamptz,
    assigned_to           uuid REFERENCES users(id),
    closed_at             timestamptz,
    created_by            uuid,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now(),
    UNIQUE (hospital_id, case_no)
  );

  -- Only one open/active payer case per encounter
  CREATE UNIQUE INDEX one_open_case_per_encounter ON payer_cases (encounter_id)
    WHERE status NOT IN ('closed','converted_to_cash','not_eligible');

  CREATE INDEX idx_payer_cases_status_action
    ON payer_cases (hospital_id, case_type, status, next_action_at);

  CREATE INDEX idx_payer_cases_patient
    ON payer_cases (hospital_id, patient_id);

  -- Add FK on encounters
  ALTER TABLE encounters
    ADD CONSTRAINT enc_payer_case_fk
    FOREIGN KEY (payer_case_id) REFERENCES payer_cases(id);

  -- Enable RLS
  ALTER TABLE payer_cases ENABLE ROW LEVEL SECURITY;
  ALTER TABLE payer_cases FORCE ROW LEVEL SECURITY;
  CREATE POLICY payer_cases_tenant_isolation ON payer_cases
    USING (hospital_id = current_setting('app.hospital_id', true)::uuid);
  ```

### 3.2 `payer_invoices`
* **Purpose:** Corporate monthly consolidated invoices and periodic institutional statements.
* **SQL DDL:**
  ```sql
  CREATE TABLE payer_invoices (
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

  CREATE INDEX idx_payer_invoices_payer_status
    ON payer_invoices (hospital_id, payer_party_id, status);

  -- Add FK on bills
  ALTER TABLE bills
    ADD CONSTRAINT bills_payer_invoice_fk
    FOREIGN KEY (payer_invoice_id) REFERENCES payer_invoices(id);

  -- Enable RLS
  ALTER TABLE payer_invoices ENABLE ROW LEVEL SECURITY;
  ALTER TABLE payer_invoices FORCE ROW LEVEL SECURITY;
  CREATE POLICY payer_invoices_tenant_isolation ON payer_invoices
    USING (hospital_id = current_setting('app.hospital_id', true)::uuid);
  ```

### 3.3 `payments_out`
* **Purpose:** Centralized disbursements register for supplier payables, staff salary batches, doctor payouts, referral partner commissions, partner dues, approved bank refunds, and statutory tax remittances.
* **SQL DDL:**
  ```sql
  CREATE TABLE payments_out (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    hospital_id           uuid NOT NULL REFERENCES hospitals(id),
    voucher_no            varchar(25) NOT NULL,
    payee_type            varchar(15) NOT NULL CHECK (payee_type IN (
                            'supplier','salary_batch','doctor','referral_partner',
                            'partner','patient_refund','statutory','other'
                          )),
    payee_party_id        uuid REFERENCES parties(id),
    payee_user_id         uuid REFERENCES users(id),       -- For doctor payouts or staff
    period_from           date,
    period_to             date,
    statement             jsonb NOT NULL DEFAULT '{}',
      -- doctor payout lines: [{ charge_id, patient, service, base, rule, amount }]
      -- supplier invoices: [{ stock_document_id, invoice_no, amount, credit_adjusted }]
      -- salary batch: [{ employee_user_id, net, account_masked }]
      -- statutory: { type, period }
    gross                 numeric(12,2) NOT NULL CHECK (gross >= 0),
    tds_section           varchar(10),
    tds_amount            numeric(12,2) NOT NULL DEFAULT 0,
    net                   numeric(12,2) NOT NULL,
    mode                  varchar(15) CHECK (mode IN ('bank_transfer','cheque','cash','upi')),
    bank_account_code     varchar(20),
    reference             varchar(60),                     -- UTR / Cheque number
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

  CREATE INDEX idx_payments_out_payee_status
    ON payments_out (hospital_id, payee_type, status, paid_on);

  -- Enable RLS
  ALTER TABLE payments_out ENABLE ROW LEVEL SECURITY;
  ALTER TABLE payments_out FORCE ROW LEVEL SECURITY;
  CREATE POLICY payments_out_tenant_isolation ON payments_out
    USING (hospital_id = current_setting('app.hospital_id', true)::uuid);
  ```

### 3.4 `bank_items`
* **Purpose:** Tracks bank reconciliation transactions: expected card/UPI settlements, cheques received and issued, cash deposits from safe, and imported bank statement lines.
* **SQL DDL:**
  ```sql
  CREATE TABLE bank_items (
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
    amount            numeric(12,2) NOT NULL,          -- Positive for credit, negative for debit
    charges           numeric(12,2) NOT NULL DEFAULT 0, -- MDR / Bank charges
    reference         varchar(80),
    description       text,
    expected_amount   numeric(12,2),
    status            varchar(12) NOT NULL DEFAULT 'expected' CHECK (status IN (
                        'expected','deposited','matched','cleared','bounced','unmatched'
                      )),
    links             jsonb NOT NULL DEFAULT '[]',     -- [{ type, id, amount }]
    import_batch      varchar(30),
    created_by        uuid,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now()
  );

  CREATE INDEX idx_bank_items_recon
    ON bank_items (hospital_id, bank_account_code, txn_date, status);

  -- Enable RLS
  ALTER TABLE bank_items ENABLE ROW LEVEL SECURITY;
  ALTER TABLE bank_items FORCE ROW LEVEL SECURITY;
  CREATE POLICY bank_items_tenant_isolation ON bank_items
    USING (hospital_id = current_setting('app.hospital_id', true)::uuid);
  ```

### 3.5 `account_closes`
* **Purpose:** Implements monthly fiscal closing, checklist verification, financial totals snapshots, and month locking.
* **SQL DDL:**
  ```sql
  CREATE TABLE account_closes (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    hospital_id  uuid NOT NULL REFERENCES hospitals(id),
    branch_id    uuid REFERENCES locations(id),
    month        date NOT NULL,                       -- First day of closed month (e.g. 2026-10-01)
    checklist    jsonb NOT NULL,                      -- Item -> { ok: boolean, detail: string }
    summary      jsonb NOT NULL DEFAULT '{}',         -- Snapshot of collections, revenue, dues
    closed_by    uuid NOT NULL REFERENCES users(id),
    closed_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (hospital_id, branch_id, month)
  );

  -- Enable RLS
  ALTER TABLE account_closes ENABLE ROW LEVEL SECURITY;
  ALTER TABLE account_closes FORCE ROW LEVEL SECURITY;
  CREATE POLICY account_closes_tenant_isolation ON account_closes
    USING (hospital_id = current_setting('app.hospital_id', true)::uuid);
  ```

---

## 4. Month Lock Trigger & Database Functions

### 4.1 Month Lock Trigger Function
```sql
CREATE OR REPLACE FUNCTION fn_enforce_month_lock()
RETURNS trigger AS $$
DECLARE
  v_hospital_id uuid;
  v_biz_date date;
  v_closed_count int;
BEGIN
  -- Determine hospital_id and business date based on table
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
      -- Get business date from parent cash_ledger
      SELECT business_date INTO v_biz_date FROM cash_ledgers
      WHERE id = (CASE WHEN TG_OP = 'DELETE' THEN OLD.ledger_id ELSE NEW.ledger_id END);
    WHEN 'bank_items' THEN
      v_biz_date := CASE WHEN TG_OP = 'DELETE' THEN OLD.txn_date ELSE NEW.txn_date END;
    WHEN 'bills' THEN
      v_biz_date := (CASE WHEN TG_OP = 'DELETE' THEN OLD.created_at ELSE NEW.created_at END)::date;
    WHEN 'charges' THEN
      v_biz_date := CASE WHEN TG_OP = 'DELETE' THEN OLD.service_date ELSE NEW.service_date END;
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
        USING ERRCODE = '23505'; -- Custom error code mapping
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$ LANGUAGE plpgsql;

-- Attach triggers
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
```

---

## 5. Allowed PostgreSQL Views (PART T3.2)

Per specification, zero additional tables are permitted, but analytical database views are allowed:

### 5.1 `receivables_view`
Aggregates all hospital receivables across Insurers, Schemes, Corporates, and Patients with ageing:
```sql
CREATE OR REPLACE VIEW receivables_view AS
SELECT
  pc.hospital_id,
  pc.id AS ref_id,
  'payer_case' AS ref_type,
  pc.case_type AS payer_type,
  pc.payer_party_id,
  p.name AS payer_name,
  pc.case_no AS reference_no,
  COALESCE(pc.approved_final, pc.approved_current, 0) AS total_amount,
  COALESCE((pc.settlement->>'amount')::numeric, 0) AS received_amount,
  (COALESCE(pc.approved_final, pc.approved_current, 0) - COALESCE((pc.settlement->>'amount')::numeric, 0)) AS outstanding_balance,
  pc.created_at::date AS due_since,
  CURRENT_DATE - pc.created_at::date AS age_days,
  CASE
    WHEN (CURRENT_DATE - pc.created_at::date) <= 30 THEN '0-30'
    WHEN (CURRENT_DATE - pc.created_at::date) <= 60 THEN '31-60'
    WHEN (CURRENT_DATE - pc.created_at::date) <= 90 THEN '61-90'
    ELSE '90+'
  END AS bucket
FROM payer_cases pc
JOIN parties p ON p.id = pc.payer_party_id
WHERE pc.status IN ('approved','enhanced','final_approved','claim_submitted','claim_query','short_settled')

UNION ALL

SELECT
  pi.hospital_id,
  pi.id AS ref_id,
  'corporate_invoice' AS ref_type,
  'corporate' AS payer_type,
  pi.payer_party_id,
  p.name AS payer_name,
  pi.invoice_no AS reference_no,
  pi.total AS total_amount,
  (pi.received + pi.tds_received) AS received_amount,
  pi.balance AS outstanding_balance,
  pi.period_to AS due_since,
  CURRENT_DATE - pi.period_to AS age_days,
  CASE
    WHEN (CURRENT_DATE - pi.period_to) <= 30 THEN '0-30'
    WHEN (CURRENT_DATE - pi.period_to) <= 60 THEN '31-60'
    WHEN (CURRENT_DATE - pi.period_to) <= 90 THEN '61-90'
    ELSE '90+'
  END AS bucket
FROM payer_invoices pi
JOIN parties p ON p.id = pi.payer_party_id
WHERE pi.status IN ('sent','part_paid')

UNION ALL

SELECT
  b.hospital_id,
  b.id AS ref_id,
  'patient_due' AS ref_type,
  'patient' AS payer_type,
  NULL::uuid AS payer_party_id,
  pt.full_name AS payer_name,
  b.bill_no AS reference_no,
  (b.totals->>'net')::numeric AS total_amount,
  (b.totals->>'paid')::numeric AS received_amount,
  (b.totals->>'balance')::numeric AS outstanding_balance,
  b.created_at::date AS due_since,
  CURRENT_DATE - b.created_at::date AS age_days,
  CASE
    WHEN (CURRENT_DATE - b.created_at::date) <= 30 THEN '0-30'
    WHEN (CURRENT_DATE - b.created_at::date) <= 60 THEN '31-60'
    WHEN (CURRENT_DATE - b.created_at::date) <= 90 THEN '61-90'
    ELSE '90+'
  END AS bucket
FROM bills b
JOIN patients pt ON pt.id = b.patient_id
WHERE (b.totals->>'balance')::numeric > 0 AND b.status != 'cancelled';
```

### 5.2 `payables_view`
Aggregates supplier payables and approved unexecuted disbursements:
```sql
CREATE OR REPLACE VIEW payables_view AS
SELECT
  sd.hospital_id,
  sd.id AS ref_id,
  'supplier_grn' AS payable_type,
  sd.party_id,
  p.name AS payee_name,
  sd.doc_no AS doc_reference,
  sd.supplier_invoice->>'invoice_no' AS invoice_no,
  COALESCE((sd.totals->>'net')::numeric, 0) AS gross_amount,
  COALESCE((sd.supplier_invoice->>'paid_amount')::numeric, 0) AS paid_amount,
  (COALESCE((sd.totals->>'net')::numeric, 0) - COALESCE((sd.supplier_invoice->>'paid_amount')::numeric, 0)) AS balance_due,
  (sd.supplier_invoice->>'due_date')::date AS due_date,
  sd.created_at::date AS bill_date
FROM stock_documents sd
JOIN parties p ON p.id = sd.party_id
WHERE sd.doc_type = 'grn'
  AND COALESCE(sd.supplier_invoice->>'payment_status', 'unpaid') IN ('unpaid','partly')

UNION ALL

SELECT
  po.hospital_id,
  po.id AS ref_id,
  po.payee_type AS payable_type,
  po.payee_party_id AS party_id,
  COALESCE(p.name, u.full_name, 'Other') AS payee_name,
  po.voucher_no AS doc_reference,
  po.reference AS invoice_no,
  po.gross AS gross_amount,
  0::numeric AS paid_amount,
  po.net AS balance_due,
  COALESCE(po.paid_on, po.created_at::date) AS due_date,
  po.created_at::date AS bill_date
FROM payments_out po
LEFT JOIN parties p ON p.id = po.payee_party_id
LEFT JOIN users u ON u.id = po.payee_user_id
WHERE po.status IN ('draft','approved');
```

---

## 6. Prisma Schema Additions

```prisma
// ─── 46. payer_cases ──────────────────────────────────────────────────────────
model PayerCase {
  id                 String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId         String    @map("hospital_id") @db.Uuid
  branchId           String?   @map("branch_id") @db.Uuid
  caseNo             String    @map("case_no") @db.VarChar(25)
  caseType           String    @map("case_type") @db.VarChar(10)
  encounterId        String    @map("encounter_id") @db.Uuid
  patientId          String    @map("patient_id") @db.Uuid
  payerPartyId       String    @map("payer_party_id") @db.Uuid
  tpaPartyId         String?   @map("tpa_party_id") @db.Uuid
  policy             Json      @default("{}")
  eligibility        String?   @db.VarChar(12)
  package            Json?
  estimateAmount     Decimal?  @map("estimate_amount") @db.Decimal(12, 2)
  status             String    @default("new") @db.VarChar(22)
  approvedInitial    Decimal?  @map("approved_initial") @db.Decimal(12, 2)
  approvedCurrent    Decimal?  @map("approved_current") @db.Decimal(12, 2)
  approvedFinal      Decimal?  @map("approved_final") @db.Decimal(12, 2)
  conditions         Json      @default("{}")
  deductions         Json      @default("[]")
  events             Json      @default("[]")
  claim              Json      @default("{}")
  settlement         Json      @default("{}")
  writeOffApprovalId String?   @map("write_off_approval_id") @db.Uuid
  followups          Json      @default("[]")
  nextActionAt       DateTime? @map("next_action_at") @db.Timestamptz
  assignedTo         String?   @map("assigned_to") @db.Uuid
  closedAt           DateTime? @map("closed_at") @db.Timestamptz
  createdBy          String?   @map("created_by") @db.Uuid
  createdAt          DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt          DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital         Hospital  @relation(fields: [hospitalId], references: [id])
  branch           Location? @relation(fields: [branchId], references: [id])
  encounter        Encounter @relation(fields: [encounterId], references: [id])
  patient          Patient   @relation(fields: [patientId], references: [id])
  payerParty       Party     @relation("PayerPartyCases", fields: [payerPartyId], references: [id])
  tpaParty         Party?    @relation("TpaPartyCases", fields: [tpaPartyId], references: [id])
  writeOffApproval Approval? @relation("PayerCaseWriteOffApproval", fields: [writeOffApprovalId], references: [id])
  assignedUser     User?     @relation("PayerCaseAssignedUser", fields: [assignedTo], references: [id])

  encounters       Encounter[] @relation("EncounterPayerCase")
  payments         Payment[]   @relation("PaymentPayerCase")

  @@unique([hospitalId, caseNo])
  @@index([hospitalId, caseType, status, nextActionAt])
  @@map("payer_cases")
}

// ─── 47. payer_invoices ───────────────────────────────────────────────────────
model PayerInvoice {
  id           String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId   String    @map("hospital_id") @db.Uuid
  invoiceNo    String    @map("invoice_no") @db.VarChar(25)
  payerPartyId String    @map("payer_party_id") @db.Uuid
  periodFrom   DateTime  @map("period_from") @db.Date
  periodTo     DateTime  @map("period_to") @db.Date
  billIds      String[]  @map("bill_ids") @db.Uuid
  amount       Decimal   @db.Decimal(12, 2)
  gst          Json      @default("{}")
  total        Decimal   @db.Decimal(12, 2)
  received     Decimal   @default(0) @db.Decimal(12, 2)
  tdsReceived  Decimal   @default(0) @map("tds_received") @db.Decimal(12, 2)
  balance      Decimal   @db.Decimal(12, 2)
  sentAt       DateTime? @map("sent_at") @db.Timestamptz
  status       String    @default("draft") @db.VarChar(12)
  file         Json?
  createdBy    String?   @map("created_by") @db.Uuid
  createdAt    DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt    DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital   Hospital @relation(fields: [hospitalId], references: [id])
  payerParty Party    @relation(fields: [payerPartyId], references: [id])

  bills    Bill[]    @relation("BillPayerInvoice")
  payments Payment[] @relation("PaymentPayerInvoice")

  @@unique([hospitalId, invoiceNo])
  @@index([hospitalId, payerPartyId, status])
  @@map("payer_invoices")
}

// ─── 48. payments_out ─────────────────────────────────────────────────────────
model PaymentOut {
  id                String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId        String    @map("hospital_id") @db.Uuid
  voucherNo         String    @map("voucher_no") @db.VarChar(25)
  payeeType         String    @map("payee_type") @db.VarChar(15)
  payeePartyId      String?   @map("payee_party_id") @db.Uuid
  payeeUserId       String?   @map("payee_user_id") @db.Uuid
  periodFrom        DateTime? @map("period_from") @db.Date
  periodTo          DateTime? @map("period_to") @db.Date
  statement         Json      @default("{}")
  gross             Decimal   @db.Decimal(12, 2)
  tdsSection        String?   @map("tds_section") @db.VarChar(10)
  tdsAmount         Decimal   @default(0) @map("tds_amount") @db.Decimal(12, 2)
  net               Decimal   @db.Decimal(12, 2)
  mode              String?   @db.VarChar(15)
  bankAccountCode   String?   @map("bank_account_code") @db.VarChar(20)
  reference         String?   @db.VarChar(60)
  paidOn            DateTime? @map("paid_on") @db.Date
  approvalId        String?   @map("approval_id") @db.Uuid
  status            String    @default("draft") @db.VarChar(18)
  cashLedgerEntryId String?   @map("cash_ledger_entry_id") @db.Uuid
  createdBy         String?   @map("created_by") @db.Uuid
  createdAt         DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt         DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital        Hospital         @relation(fields: [hospitalId], references: [id])
  payeeParty      Party?           @relation(fields: [payeePartyId], references: [id])
  payeeUser       User?            @relation("PaymentOutPayeeUser", fields: [payeeUserId], references: [id])
  approval        Approval?        @relation("PaymentOutApproval", fields: [approvalId], references: [id])
  cashLedgerEntry CashLedgerEntry? @relation("PaymentOutCashEntry", fields: [cashLedgerEntryId], references: [id])

  @@unique([hospitalId, voucherNo])
  @@index([hospitalId, payeeType, status, paidOn])
  @@map("payments_out")
}

// ─── 49. bank_items ───────────────────────────────────────────────────────────
model BankItem {
  id              String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId      String    @map("hospital_id") @db.Uuid
  bankAccountCode String    @map("bank_account_code") @db.VarChar(20)
  itemType        String    @map("item_type") @db.VarChar(20)
  txnDate         DateTime  @map("txn_date") @db.Date
  valueDate       DateTime? @map("value_date") @db.Date
  amount          Decimal   @db.Decimal(12, 2)
  charges         Decimal   @default(0) @db.Decimal(12, 2)
  reference       String?   @db.VarChar(80)
  description     String?   @db.Text
  expectedAmount  Decimal?  @map("expected_amount") @db.Decimal(12, 2)
  status          String    @default("expected") @db.VarChar(12)
  links           Json      @default("[]")
  importBatch     String?   @map("import_batch") @db.VarChar(30)
  createdBy       String?   @map("created_by") @db.Uuid
  createdAt       DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt       DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital Hospital @relation(fields: [hospitalId], references: [id])

  payments          Payment[]         @relation("PaymentBankItem")
  cashLedgerEntries CashLedgerEntry[] @relation("CashEntryBankItem")

  @@index([hospitalId, bankAccountCode, txnDate, status])
  @@map("bank_items")
}

// ─── 50. account_closes ───────────────────────────────────────────────────────
model AccountClose {
  id         String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId String   @map("hospital_id") @db.Uuid
  branchId   String?  @map("branch_id") @db.Uuid
  month      DateTime @db.Date
  checklist  Json
  summary    Json     @default("{}")
  closedBy   String   @map("closed_by") @db.Uuid
  closedAt   DateTime @default(now()) @map("closed_at") @db.Timestamptz

  hospital Hospital  @relation(fields: [hospitalId], references: [id])
  branch   Location? @relation(fields: [branchId], references: [id])
  user     User      @relation(fields: [closedBy], references: [id])

  @@unique([hospitalId, branchId, month])
  @@map("account_closes")
}
```
