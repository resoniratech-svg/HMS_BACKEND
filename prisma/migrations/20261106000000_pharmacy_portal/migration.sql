-- Pharmacy Portal Backend Migration
-- Exactly 2 New Tables (dispensations, drug_recalls) + Schema Alterations (bills, charges, medication_orders, stock_movements, stock_documents, approvals, controlled_drug_register) + RLS Policies + Allowed Views

-- 1. Schema Changes to existing tables (PART T3.1)

-- 1.1 bills
ALTER TABLE bills DROP CONSTRAINT IF EXISTS bills_bill_type_check;
ALTER TABLE bills ADD CONSTRAINT bills_bill_type_check
  CHECK (bill_type::text = ANY (ARRAY[
    'opd'::character varying, 'lab'::character varying, 'radiology'::character varying,
    'procedure'::character varying, 'ipd_interim'::character varying, 'ipd_final'::character varying,
    'emergency'::character varying, 'daycare'::character varying,
    'pharmacy_rx'::character varying, 'pharmacy_walkin'::character varying, 'otc'::character varying,
    'pharmacy_staff'::character varying, 'pharmacy_discharge'::character varying
  ]::text[]));

ALTER TABLE bills ALTER COLUMN encounter_id DROP NOT NULL;
ALTER TABLE bills ALTER COLUMN patient_id DROP NOT NULL;

ALTER TABLE bills DROP CONSTRAINT IF EXISTS bills_patient_encounter_conditional_check;
ALTER TABLE bills ADD CONSTRAINT bills_patient_encounter_conditional_check
  CHECK (
    (bill_type IN ('otc', 'pharmacy_walkin')) OR
    (patient_id IS NOT NULL AND encounter_id IS NOT NULL)
  );

ALTER TABLE bills ADD COLUMN IF NOT EXISTS customer jsonb;
ALTER TABLE bills ADD COLUMN IF NOT EXISTS outside_prescriber jsonb;
ALTER TABLE bills ADD COLUMN IF NOT EXISTS dispensation_id uuid;

CREATE INDEX IF NOT EXISTS idx_bills_dispensation_id ON bills (dispensation_id);

-- 1.2 charges
ALTER TABLE charges DROP CONSTRAINT IF EXISTS charges_source_type_check;
ALTER TABLE charges ADD CONSTRAINT charges_source_type_check
  CHECK (source_type::text = ANY (ARRAY[
    'consultation'::character varying, 'lab'::character varying, 'radiology'::character varying,
    'procedure'::character varying, 'nursing'::character varying, 'bed_stay'::character varying,
    'pharmacy'::character varying, 'pharmacy_return'::character varying, 'consumable'::character varying,
    'misc'::character varying, 'blood_bank'::character varying, 'bed_day'::character varying,
    'anaesthesia'::character varying, 'doctor_visit'::character varying, 'surgery'::character varying
  ]::text[]));

ALTER TABLE charges DROP CONSTRAINT IF EXISTS charges_gross_non_negative_check;
ALTER TABLE charges ADD CONSTRAINT charges_gross_non_negative_check
  CHECK (gross >= 0 OR source_type = 'pharmacy_return');

ALTER TABLE charges ADD COLUMN IF NOT EXISTS source_ref varchar(60);
CREATE INDEX IF NOT EXISTS idx_charges_source_ref ON charges (hospital_id, source_type, source_ref);

-- 1.3 medication_orders
ALTER TABLE medication_orders DROP CONSTRAINT IF EXISTS medication_orders_pharmacy_status_check;
ALTER TABLE medication_orders ADD CONSTRAINT medication_orders_pharmacy_status_check
  CHECK (pharmacy_status IS NULL OR pharmacy_status::text = ANY (ARRAY[
    'pending'::character varying, 'verified'::character varying, 'dispensed'::character varying,
    'partly_dispensed'::character varying, 'queried'::character varying, 'out_of_stock'::character varying,
    'substituted'::character varying, 'cancelled'::character varying
  ]::text[]));

ALTER TABLE medication_orders ADD COLUMN IF NOT EXISTS pharmacy_query jsonb;
ALTER TABLE medication_orders ADD COLUMN IF NOT EXISTS supplied_until timestamptz;
CREATE INDEX IF NOT EXISTS idx_med_orders_pharmacy_status ON medication_orders (hospital_id, pharmacy_status, context);

-- 1.4 stock_movements
ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS mrp numeric(12,2);
ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS purchase_rate numeric(12,2);
ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS schedule varchar(5);
ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS mfg_date date;
ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS reference_type varchar(20);
ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS reference_id uuid;
ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS reason varchar(60);

CREATE INDEX IF NOT EXISTS idx_stock_movements_reference ON stock_movements (hospital_id, reference_type, reference_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_fefo ON stock_movements (hospital_id, location_id, item_id, expiry_date, batch_no);

-- 1.5 stock_documents
ALTER TABLE stock_documents DROP CONSTRAINT IF EXISTS stock_documents_doc_type_check;
ALTER TABLE stock_documents ADD CONSTRAINT stock_documents_doc_type_check
  CHECK (doc_type::text = ANY (ARRAY[
    'requisition'::character varying, 'purchase_order'::character varying, 'grn'::character varying,
    'issue'::character varying, 'return_to_store'::character varying, 'return_to_supplier'::character varying,
    'adjustment'::character varying, 'transfer'::character varying, 'stock_audit'::character varying,
    'purchase_request'::character varying
  ]::text[]));

-- 1.6 approvals
ALTER TABLE approvals DROP CONSTRAINT IF EXISTS approvals_approval_type_check;
ALTER TABLE approvals ADD CONSTRAINT approvals_approval_type_check
  CHECK (approval_type::text = ANY (ARRAY[
    'discount'::character varying, 'refund'::character varying, 'bill_cancellation'::character varying,
    'credit_discharge'::character varying, 'write_off'::character varying, 'referral_commission'::character varying,
    'expenditure'::character varying, 'cash_difference'::character varying, 'purchase_order'::character varying,
    'stock_adjustment'::character varying, 'price_exception'::character varying, 'role_change'::character varying,
    'mod_review'::character varying, 'supplier_return'::character varying
  ]::text[]));

-- 1.7 controlled_drug_register
ALTER TABLE controlled_drug_register ADD COLUMN IF NOT EXISTS register_scope varchar(10) NOT NULL DEFAULT 'ward';
ALTER TABLE controlled_drug_register DROP CONSTRAINT IF EXISTS controlled_drug_register_register_scope_check;
ALTER TABLE controlled_drug_register ADD CONSTRAINT controlled_drug_register_register_scope_check
  CHECK (register_scope IN ('ward', 'pharmacy'));

ALTER TABLE controlled_drug_register DROP CONSTRAINT IF EXISTS controlled_drug_register_hospital_id_ward_id_item_id_shift__key;
ALTER TABLE controlled_drug_register DROP CONSTRAINT IF EXISTS controlled_drug_register_hospital_id_ward_id_item_id_shift_scope_key;
ALTER TABLE controlled_drug_register ADD CONSTRAINT controlled_drug_register_hospital_id_ward_id_item_id_shift_scope_key
  UNIQUE (hospital_id, ward_id, item_id, shift_date, shift_name, register_scope);

-- 2. New Table: dispensations (PART T3.2)
CREATE TABLE IF NOT EXISTS dispensations (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id         uuid NOT NULL REFERENCES hospitals(id),
  branch_id           uuid REFERENCES locations(id),
  dispense_no         varchar(25) NOT NULL,
  kind                varchar(15) NOT NULL CHECK (kind IN (
                        'opd_rx', 'walkin', 'otc', 'staff',
                        'ipd_supply', 'stat', 'ward_indent', 'discharge'
                      )),
  store_id            uuid NOT NULL REFERENCES locations(id),
  patient_id          uuid REFERENCES patients(id),
  encounter_id        uuid REFERENCES encounters(id),
  customer            jsonb,
  prescription_no     varchar(25),
  stock_document_id   uuid REFERENCES stock_documents(id),
  lines               jsonb NOT NULL,
  bill_id             uuid REFERENCES bills(id),
  charges_posted      boolean NOT NULL DEFAULT false,
  dispensed_by        uuid NOT NULL REFERENCES users(id),
  witness_by          uuid REFERENCES users(id),
  status              varchar(12) NOT NULL DEFAULT 'completed' CHECK (status IN (
                        'draft', 'completed', 'partly', 'cancelled'
                      )),
  cancel_reason       text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, dispense_no)
);

CREATE INDEX IF NOT EXISTS idx_dispensations_patient ON dispensations (hospital_id, patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dispensations_encounter ON dispensations (hospital_id, encounter_id);
CREATE INDEX IF NOT EXISTS idx_dispensations_prescription_no ON dispensations (hospital_id, prescription_no);
CREATE INDEX IF NOT EXISTS idx_dispensations_lines ON dispensations USING gin (lines jsonb_path_ops);

ALTER TABLE dispensations ENABLE ROW LEVEL SECURITY;
ALTER TABLE dispensations FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS dispensations_tenant_isolation ON dispensations;
CREATE POLICY dispensations_tenant_isolation ON dispensations
  FOR ALL
  USING (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid)
  WITH CHECK (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid);

-- Link FK from bills to dispensations
ALTER TABLE bills DROP CONSTRAINT IF EXISTS bills_dispensation_fk;
ALTER TABLE bills ADD CONSTRAINT bills_dispensation_fk
  FOREIGN KEY (dispensation_id) REFERENCES dispensations(id);

-- 3. New Table: drug_recalls (PART T3.2)
CREATE TABLE IF NOT EXISTS drug_recalls (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id         uuid NOT NULL REFERENCES hospitals(id),
  recall_no           varchar(20) NOT NULL,
  item_id             uuid NOT NULL REFERENCES items(id),
  batch_nos           text[] NOT NULL,
  source              varchar(30) NOT NULL,
  notice_file         jsonb,
  reason              text NOT NULL,
  recalled_at         date NOT NULL,
  blocked_by          uuid NOT NULL REFERENCES users(id),
  quantity_blocked    numeric(12,2) NOT NULL DEFAULT 0,
  affected            jsonb NOT NULL DEFAULT '[]',
  doctors_informed_at timestamptz,
  status              varchar(10) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, recall_no)
);

CREATE INDEX IF NOT EXISTS idx_drug_recalls_item ON drug_recalls (hospital_id, item_id, status);

ALTER TABLE drug_recalls ENABLE ROW LEVEL SECURITY;
ALTER TABLE drug_recalls FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS drug_recalls_tenant_isolation ON drug_recalls;
CREATE POLICY drug_recalls_tenant_isolation ON drug_recalls
  FOR ALL
  USING (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid)
  WITH CHECK (hospital_id = (NULLIF(current_setting('app.hospital_id', true), ''))::uuid);

-- 4. Allowed Views (PART T3.2 Notes)
CREATE OR REPLACE VIEW stock_balances_view AS
SELECT
  sm.hospital_id,
  sm.location_id AS store_id,
  sm.item_id,
  i.name AS item_name,
  i.code AS item_code,
  i.attributes->>'brand' AS brand,
  i.attributes->>'generic' AS generic,
  i.attributes->>'strength' AS strength,
  i.attributes->>'dosage_form' AS dosage_form,
  COALESCE(sm.schedule, i.attributes->>'schedule', 'none') AS schedule,
  sm.batch_no,
  sm.expiry_date,
  COALESCE(sm.mrp, 0) AS mrp,
  COALESCE(sm.purchase_rate, 0) AS purchase_rate,
  SUM(sm.qty) AS available_qty,
  CASE
    WHEN sm.expiry_date < CURRENT_DATE THEN 'expired'
    WHEN sm.expiry_date <= CURRENT_DATE + INTERVAL '30 days' THEN 'expiring_30'
    WHEN sm.expiry_date <= CURRENT_DATE + INTERVAL '60 days' THEN 'expiring_60'
    WHEN sm.expiry_date <= CURRENT_DATE + INTERVAL '90 days' THEN 'expiring_90'
    ELSE 'available'
  END AS expiry_status
FROM stock_movements sm
JOIN items i ON sm.item_id = i.id
GROUP BY
  sm.hospital_id, sm.location_id, sm.item_id, i.name, i.code,
  i.attributes, sm.schedule, sm.batch_no, sm.expiry_date, sm.mrp, sm.purchase_rate
HAVING SUM(sm.qty) > 0;

CREATE OR REPLACE VIEW near_expiry_view AS
SELECT *
FROM stock_balances_view
WHERE expiry_status IN ('expired', 'expiring_30', 'expiring_60', 'expiring_90');

CREATE OR REPLACE VIEW h1_x_register_view AS
SELECT
  d.hospital_id,
  d.id AS dispensation_id,
  d.dispense_no,
  d.created_at AS dispensed_at,
  d.patient_id,
  COALESCE(p.full_name, d.customer->>'name') AS patient_name,
  COALESCE(p.mobile, d.customer->>'mobile') AS patient_mobile,
  (line->'prescriber'->>'name') AS prescriber_name,
  (line->'prescriber'->>'registration_no') AS prescriber_reg_no,
  (line->>'item_id')::uuid AS item_id,
  (line->>'name') AS medicine_name,
  (line->>'brand') AS brand_name,
  (line->>'batch_no') AS batch_no,
  (line->>'schedule') AS schedule,
  (line->>'qty')::numeric AS qty_dispensed,
  d.bill_id,
  b.bill_no
FROM dispensations d
CROSS JOIN LATERAL jsonb_array_elements(d.lines) AS line
LEFT JOIN patients p ON d.patient_id = p.id
LEFT JOIN bills b ON d.bill_id = b.id
WHERE line->>'schedule' IN ('H1', 'X')
  AND d.status = 'completed';

CREATE OR REPLACE VIEW pharmacy_sales_view AS
SELECT
  b.hospital_id,
  b.id AS bill_id,
  b.bill_no,
  b.bill_type,
  b.created_at AS billed_at,
  b.patient_id,
  COALESCE(p.full_name, b.customer->>'name') AS customer_name,
  COALESCE(p.mobile, b.customer->>'mobile') AS customer_mobile,
  (b.totals->>'gross')::numeric AS gross,
  (b.totals->>'discount')::numeric AS discount,
  (b.totals->>'coupon')::numeric AS coupon,
  (b.totals->>'taxable')::numeric AS taxable,
  (b.totals->>'cgst')::numeric AS cgst,
  (b.totals->>'sgst')::numeric AS sgst,
  (b.totals->>'round_off')::numeric AS round_off,
  (b.totals->>'net')::numeric AS net,
  b.status,
  b.counter_id,
  b.ledger_id,
  b.created_by AS billed_by,
  d.id AS dispensation_id,
  d.dispense_no,
  d.store_id
FROM bills b
LEFT JOIN dispensations d ON b.dispensation_id = d.id
LEFT JOIN patients p ON b.patient_id = p.id
WHERE b.bill_type IN ('pharmacy_rx', 'pharmacy_walkin', 'otc', 'pharmacy_staff', 'pharmacy_discharge');

-- handovers (add 'pharmacy_shift' to scope check)
ALTER TABLE handovers DROP CONSTRAINT IF EXISTS handovers_scope_check;
ALTER TABLE handovers ADD CONSTRAINT handovers_scope_check
  CHECK (scope IN ('doctor_shift','doctor_cross_cover','nurse_shift','lab_shift','radiology_shift','pharmacy_shift'));
