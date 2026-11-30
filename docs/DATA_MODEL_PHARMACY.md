# Data Model Architecture: Pharmacy Portal Backend

## 1. Overview & Architectural Principles

This document defines the comprehensive **Data Model Architecture** for the **Pharmacy (Pharmacist) Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The data model strictly complies with the following foundational architectural mandates:

1. **Strict 2-New-Table Rule (PART T3.2):** Exactly 2 new tables are created:
   * `dispensations` (every dispensing event across OPD, walk-in, OTC, IPD, STAT, ward indents, and discharge)
   * `drug_recalls` (quarantine tracking of recalled batches, affected patient tracing, and clinician notification)
   No other tables, shadow entities, or redundant tracking tables are permitted. All pharmacy operations, billing, inventory, controlled registers, and shift tracking map directly into these 2 tables and targeted non-breaking enhancements to existing tables.
2. **PostgreSQL Row-Level Security (RLS):** Every new table includes `hospital_id uuid NOT NULL REFERENCES hospitals(id)` with `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. Queries execute within isolated tenant database sessions parameterized by `current_setting('app.hospital_id', true)::uuid`. Application-level filtering (`where: { hospitalId }`) is enforced as defense-in-depth.
3. **Execution Immutability of Dispensations:**
   * Completed dispensations are legally binding pharmaceutical records and are immutable.
   * Corrections, cancellations, or patient returns do not modify the original dispensation row; they create reversal stock movements, status transitions (`cancelled` with mandatory reason), or separate return documents.
4. **Zero Physical Deletions:** No bills, dispensations, stock movements, controlled drug registers, or recalls are physically deleted from the database. Cancellations and write-offs use explicit status transitions with mandatory reasons and supervisor approvals.
5. **Decimal Precision (No Floating Point):** All money arithmetic (rates, MRP, taxable base, CGST, SGST, discounts, net, round-off) uses PostgreSQL `numeric(12,2)` / `numeric(10,2)` and runtime `Decimal` instances (`decimal.js` / `Prisma.Decimal`).
6. **Non-Negative Stock Invariant:** Stock balance for any `(store_id, item_id, batch_no)` can never be negative. Enforced inside locked transactions with row-level locks or advisory locks.

---

## 2. Changes to Existing Tables (PART T3.1)

### 2.1 `bills`
* **Purpose:** Financial invoices for hospital services.
* **Why Changes are Needed:** Pharmacy issues retail prescription bills, walk-in customer invoices, OTC bills, and staff bills. Walk-in and OTC customers may not be registered hospital patients. Pharmacy bills must also link directly to the underlying physical dispensation and carry GST tax breakdown.
* **Schema Modifications:**
  * Update `bill_type` CHECK constraint to include: `'pharmacy_rx'`, `'pharmacy_walkin'`, `'otc'`, `'pharmacy_staff'`, `'pharmacy_discharge'`.
  * Relax `patient_id` and `encounter_id` to be NULLABLE, with a conditional CHECK constraint: they are mandatory for all bill types except `'otc'` and `'pharmacy_walkin'`.
  * Add `customer jsonb`: Stores customer demographics for unregistered walk-in / OTC sales (`{ "name": string, "mobile": string, "age": number, "gender": string }`).
  * Add `outside_prescriber jsonb`: Stores outside doctor metadata for walk-in prescription sales (`{ "name": string, "registration_no": string, "clinic": string, "prescription_file": object }`).
  * Add `dispensation_id uuid REFERENCES dispensations(id)`: Links the bill to its physical dispensing record.
  * Standardize `totals jsonb` structure for pharmacy bills: `{ "gross": number, "discount": number, "coupon": number, "taxable": number, "cgst": number, "sgst": number, "round_off": number, "net": number, "paid": number, "balance": number }`.
* **SQL DDL:**
  ```sql
  -- Drop existing bill_type check and recreate with pharmacy types
  ALTER TABLE bills DROP CONSTRAINT IF EXISTS bills_bill_type_check;
  ALTER TABLE bills ADD CONSTRAINT bills_bill_type_check
    CHECK (bill_type IN (
      'opd', 'lab', 'radiology', 'procedure', 'ipd_interim', 'ipd_final',
      'emergency', 'daycare', 'pharmacy_rx', 'pharmacy_walkin', 'otc',
      'pharmacy_staff', 'pharmacy_discharge'
    ));

  -- Make patient_id and encounter_id nullable with conditional check
  ALTER TABLE bills ALTER COLUMN patient_id DROP NOT NULL;
  ALTER TABLE bills ALTER COLUMN encounter_id DROP NOT NULL;

  ALTER TABLE bills DROP CONSTRAINT IF EXISTS bills_patient_encounter_conditional_check;
  ALTER TABLE bills ADD CONSTRAINT bills_patient_encounter_conditional_check
    CHECK (
      (bill_type IN ('otc', 'pharmacy_walkin')) OR
      (patient_id IS NOT NULL AND encounter_id IS NOT NULL)
    );

  -- Add customer, outside_prescriber, and dispensation_id
  ALTER TABLE bills ADD COLUMN IF NOT EXISTS customer jsonb;
  ALTER TABLE bills ADD COLUMN IF NOT EXISTS outside_prescriber jsonb;
  ALTER TABLE bills ADD COLUMN IF NOT EXISTS dispensation_id uuid;

  CREATE INDEX IF NOT EXISTS idx_bills_dispensation_id ON bills (dispensation_id);
  ```

### 2.2 `payments`
* **Purpose:** Financial payments and refunds.
* **Why Changes are Needed:** Reused directly. `patient_id` and `encounter_id` are already nullable in payments. Pharmacy receipts and refunds link to `bill_id` and `ledger_id`. Payment splits support cash, card, and UPI.

### 2.3 `cash_ledgers` & `cash_ledger_entries`
* **Purpose:** Counter cash drawer shift tracking.
* **Why Changes are Needed:** Reused directly. Pharmacy counters are registered as `locations` of type `'counter'` with `attributes.counter_kind = 'pharmacy'` and `attributes.store_id = '<pharmacy_store_id>'`. The cash ledger enforces shift opening, physical denominations, cash sales aggregation, petty cash entries, and closing discrepancy checks.

### 2.4 `charges`
* **Purpose:** Universal clinical billing ledger for patient encounters.
* **Why Changes are Needed:** IPD medication issues post pharmacy charges to the patient's running bill (`source_type = 'pharmacy'`). Returned IPD medicines require negative credit adjustments (`source_type = 'pharmacy_return'`). We must update the `gross` constraint to permit negative amounts exclusively for returns, and add a line reference column.
* **Schema Modifications:**
  * Update `source_type` CHECK constraint to include `'pharmacy_return'`.
  * Update gross amount constraint to permit negative values only when `source_type = 'pharmacy_return'`: `CHECK (gross >= 0 OR source_type = 'pharmacy_return')`.
  * Add `source_ref varchar(60)`: Line reference within the dispensation (e.g. `dispensation_id:line_index`).
* **SQL DDL:**
  ```sql
  ALTER TABLE charges DROP CONSTRAINT IF EXISTS charges_source_type_check;
  ALTER TABLE charges ADD CONSTRAINT charges_source_type_check
    CHECK (source_type IN (
      'consultation', 'lab', 'radiology', 'procedure', 'bed_day',
      'nursing', 'doctor_visit', 'icu', 'pharmacy', 'pharmacy_return',
      'ot', 'surgery', 'anaesthesia', 'package', 'consumable', 'misc', 'blood_bank'
    ));

  ALTER TABLE charges DROP CONSTRAINT IF EXISTS charges_gross_non_negative_check;
  ALTER TABLE charges ADD CONSTRAINT charges_gross_non_negative_check
    CHECK (gross >= 0 OR source_type = 'pharmacy_return');

  ALTER TABLE charges ADD COLUMN IF NOT EXISTS source_ref varchar(60);
  CREATE INDEX IF NOT EXISTS idx_charges_source_ref ON charges (hospital_id, source_type, source_ref);
  ```

### 2.5 `medication_orders`
* **Purpose:** Inpatient and outpatient prescriptions written by physicians.
* **Why Changes are Needed:** Pharmacy needs to track pharmacist verification queries back to the doctor, record supply duration coverage for IPD wards, and update dispensing lifecycle states.
* **Schema Modifications:**
  * Update `pharmacy_status` CHECK constraint to include: `'queried'` (existing statuses: `'draft'`, `'pending'`, `'dispensed'`, `'partly_dispensed'`, `'cancelled'`).
  * Add `pharmacy_query jsonb`: Contains structured query and answer thread: `{ "question": string, "by": uuid, "at": timestamptz, "answer": string, "answered_by": uuid, "answered_at": timestamptz }`.
  * Add `supplied_until timestamptz`: Indicates the timestamp up to which IPD doses have been physically supplied to the ward.
* **SQL DDL:**
  ```sql
  ALTER TABLE medication_orders DROP CONSTRAINT IF EXISTS medication_orders_pharmacy_status_check;
  ALTER TABLE medication_orders ADD CONSTRAINT medication_orders_pharmacy_status_check
    CHECK (pharmacy_status IS NULL OR pharmacy_status IN (
      'pending', 'dispensed', 'partly_dispensed', 'queried', 'out_of_stock', 'substituted', 'cancelled'
    ));

  ALTER TABLE medication_orders ADD COLUMN IF NOT EXISTS pharmacy_query jsonb;
  ALTER TABLE medication_orders ADD COLUMN IF NOT EXISTS supplied_until timestamptz;

  CREATE INDEX IF NOT EXISTS idx_medication_orders_pharmacy_status
    ON medication_orders (hospital_id, pharmacy_status, context);
  ```

### 2.6 `items` (Hospital Formulary / Drugs)
* **Purpose:** Catalog of pharmaceutical and store items.
* **Why Changes are Needed:** Items with `item_type = 'drug'` require validated JSON attributes for statutory schedules, therapeutic substitutes, clinical alerts, and dispensing restrictions.
* **Schema Attributes Validation for Drugs:**
  * `generic`: string (generic molecule name).
  * `composition`: string (active chemical composition and strength, e.g. "Paracetamol 500mg").
  * `brand`: string (trade / brand name, e.g. "Calpol").
  * `manufacturer`: string (pharmaceutical manufacturer).
  * `strength`: string (e.g. "500 mg", "10 mg/5ml").
  * `dosage_form`: string (e.g. "tablet", "capsule", "syrup", "injection", "ointment").
  * `pack`: object (e.g. `{ "size": 10, "unit": "strip" }`).
  * `schedule`: string (optional: `"H"`, `"H1"`, `"X"`, `"G"`, `"S"`, `"OTC"`).
  * `hsn`: string (HSN code for GST).
  * `gst_percent`: number (e.g. 5, 12, 18).
  * `reorder_level`: number (minimum stock threshold).
  * `rack`: string (shelf / bin location in primary pharmacy).
  * `substitutes`: array of item UUIDs having identical composition and strength.
  * `high_alert`: boolean (requires double-check warning).
  * `controlled`: boolean (Schedule X / narcotic; requires witness token).
  * `otc_allowed`: boolean (can be sold without prescription).
  * `barcode`: string (primary packaging barcode).
  * `master_code`: string (link to global drug master in `master_items`).
  * `local_reason`: string (clinical rationale for non-master formulary additions).

### 2.7 `stock_movements`
* **Purpose:** Ledger of all physical inventory inflows and outflows.
* **Why Changes are Needed:** Pharmacy stock movements require financial valuations (MRP, purchase rate), batch-level schedule overrides, manufacturing dates, polymorphic references (dispensations, bills, documents), and explicit movement reasons.
* **Schema Modifications:**
  * Add `mrp numeric(12,2)`: Batch Maximum Retail Price (GST-inclusive).
  * Add `purchase_rate numeric(12,2)`: Purchase cost excluding/including tax from supplier.
  * Add `schedule varchar(5)`: Batch-level statutory schedule override (optional).
  * Add `mfg_date date`: Manufacturing date.
  * Add `reference_type varchar(20)`: Type of originating entity (`'dispensation'`, `'stock_document'`, `'bill'`, `'adjustment'`).
  * Add `reference_id uuid`: Foreign key to originating entity.
  * Add `reason varchar(60)`: Operational explanation for the movement.
  * Documented `movement_type` vocabulary:
    * Inward: `grn_in`, `return_in`, `transfer_in`, `adjustment_in`, `quarantine_in`.
    * Outward: `sale_out`, `ipd_issue_out`, `ward_indent_out`, `supplier_return_out`, `transfer_out`, `adjustment_out`, `quarantine_out`, `disposal_out`.
* **SQL DDL:**
  ```sql
  ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS mrp numeric(12,2);
  ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS purchase_rate numeric(12,2);
  ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS schedule varchar(5);
  ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS mfg_date date;
  ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS reference_type varchar(20);
  ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS reference_id uuid;
  ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS reason varchar(60);

  CREATE INDEX IF NOT EXISTS idx_stock_movements_reference
    ON stock_movements (hospital_id, reference_type, reference_id);

  CREATE INDEX IF NOT EXISTS idx_stock_movements_fefo
    ON stock_movements (hospital_id, location_id, item_id, expiry_date, batch_no);
  ```

### 2.8 `locations`
* **Purpose:** Hospital structure, stores, wards, and counters.
* **Why Changes are Needed:** Pharmacy requires a dedicated `'quarantine'` store location to hold expired, damaged, or recalled stock so that it is programmatically separated and cannot be dispensed.
* **Schema Modifications:**
  * Update `location_type` or store attributes to recognize `'quarantine'` stores (`attributes.store_type = 'quarantine'`).

### 2.9 `stock_documents`
* **Purpose:** Formal stock vouchers and transactions.
* **Why Changes are Needed:** Pharmacy introduces purchase requests and reuses stock documents for goods receipts (`grn`), supplier returns (`return_to_supplier`), ward indents (`requisition`), ward returns (`return_to_store`), store transfers (`transfer`), and physical count audits (`stock_audit`).
* **Schema Modifications:**
  * Update `doc_type` CHECK constraint to include: `'purchase_request'`, `'grn'`, `'return_to_supplier'`, `'return_to_store'`, `'transfer'`, `'adjustment'`, `'stock_audit'`.
* **SQL DDL:**
  ```sql
  ALTER TABLE stock_documents DROP CONSTRAINT IF EXISTS stock_documents_doc_type_check;
  ALTER TABLE stock_documents ADD CONSTRAINT stock_documents_doc_type_check
    CHECK (doc_type IN (
      'requisition', 'purchase_order', 'grn', 'issue', 'return_to_store',
      'return_to_supplier', 'adjustment', 'transfer', 'stock_audit', 'purchase_request'
    ));
  ```

### 2.10 `approvals`
* **Purpose:** Multi-level administrative approval workflow.
* **Why Changes are Needed:** Supplier returns and pharmacy discount/refund overrides require supervisor authorization.
* **Schema Modifications:**
  * Update `approval_type` CHECK constraint to include: `'supplier_return'` (alongside existing `'discount'`, `'refund'`, `'bill_cancellation'`, `'stock_adjustment'`).
* **SQL DDL:**
  ```sql
  ALTER TABLE approvals DROP CONSTRAINT IF EXISTS approvals_approval_type_check;
  ALTER TABLE approvals ADD CONSTRAINT approvals_approval_type_check
    CHECK (approval_type IN (
      'discount', 'refund', 'bill_cancellation', 'stock_adjustment',
      'cash_difference', 'mrd_override', 'package_override', 'supplier_return'
    ));
  ```

### 2.11 `controlled_drug_register`
* **Purpose:** Statutory tracking of narcotic and psychotropic substances.
* **Why Changes are Needed:** Originally implemented for ward-level nursing shift registers. The pharmacy store itself maintains the master institutional stock of controlled substances.
* **Schema Modifications:**
  * Add `register_scope varchar(10) NOT NULL DEFAULT 'ward' CHECK (register_scope IN ('ward', 'pharmacy'))`.
  * For pharmacy store rows, `ward_id` points to the pharmacy store `location_id`.
  * Update unique index to incorporate `register_scope`.
* **SQL DDL:**
  ```sql
  ALTER TABLE controlled_drug_register ADD COLUMN IF NOT EXISTS register_scope varchar(10) NOT NULL DEFAULT 'ward'
    CHECK (register_scope IN ('ward', 'pharmacy'));

  ALTER TABLE controlled_drug_register DROP CONSTRAINT IF EXISTS controlled_drug_register_hospital_id_ward_id_item_id_shift_key;
  ALTER TABLE controlled_drug_register ADD CONSTRAINT controlled_drug_register_scope_unique
    UNIQUE (hospital_id, ward_id, item_id, shift_date, shift_name, register_scope);
  ```

### 2.12 `hospital_settings`
* **Purpose:** Tenant configuration parameters.
* **Why Changes are Needed:** The `'pharmacy'` configuration section governs critical hospital-specific dispensing policies:
  * `ipd_supply_hours`: Supply window duration (e.g. 24 or 72 hours).
  * `discharge_meds_billing`: Routing for discharge medicines (`'ipd_final_bill'` or `'pay_at_pharmacy'`).
  * `min_shelf_life_days`: Minimum days of remaining shelf life accepted during goods receipt (e.g. 90 days).
  * `otc_by_non_pharmacist`: Whether non-pharmacist counter staff may sell OTC items (`'yes'` / `'no'`).
  * `staff_sales`: Whether staff sales discount rules are active (`'yes'` / `'no'`).
  * `return_policy_days`: Maximum days after sale within which OPD returns are accepted (e.g. 7 days).
  * `goods_policy_text`: Statutory text printed on bills (e.g. "Goods once sold will only be accepted in sealed condition within 7 days").
  * `round_off`: Rounding algorithm (`'nearest_1'` or `'none'`).
  * `mrp_inclusive_gst`: Boolean flag (`true`).

---

## 3. Exactly 2 New Tables (PART T3.2)

### 3.1 `dispensations`
Represents every physical medication dispensing event across outpatient prescriptions, walk-in sales, OTC counter sales, hospital staff purchases, inpatient ward supply, STAT issues, ward indents, and discharge dispensing.

#### SQL DDL:
```sql
CREATE TABLE dispensations (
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
  customer            jsonb,                          -- Unregistered walk-in / OTC demographics
  prescription_no     varchar(25),                    -- Links to medication_orders.prescription_no
  stock_document_id   uuid REFERENCES stock_documents(id), -- Links to ward indent document
  lines               jsonb NOT NULL,                 -- Detailed dispensation lines array
  bill_id             uuid REFERENCES bills(id),      -- Linked bill for counter sales
  charges_posted      boolean NOT NULL DEFAULT false, -- Set true when IPD charges are posted
  dispensed_by        uuid NOT NULL REFERENCES users(id),
  witness_by          uuid REFERENCES users(id),      -- Mandatory witness for controlled drugs
  status              varchar(12) NOT NULL DEFAULT 'completed' CHECK (status IN (
                        'draft', 'completed', 'partly', 'cancelled'
                      )),
  cancel_reason       text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, dispense_no)
);

-- Indexes for performance
CREATE INDEX idx_dispensations_patient ON dispensations (hospital_id, patient_id, created_at DESC);
CREATE INDEX idx_dispensations_encounter ON dispensations (hospital_id, encounter_id);
CREATE INDEX idx_dispensations_prescription_no ON dispensations (hospital_id, prescription_no);
CREATE INDEX idx_dispensations_lines ON dispensations USING gin (lines jsonb_path_ops);

-- Row-Level Security
ALTER TABLE dispensations ENABLE ROW LEVEL SECURITY;
ALTER TABLE dispensations FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_dispensations ON dispensations
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

-- Add foreign key constraint from bills to dispensations
ALTER TABLE bills DROP CONSTRAINT IF EXISTS bills_dispensation_fk;
ALTER TABLE bills ADD CONSTRAINT bills_dispensation_fk
  FOREIGN KEY (dispensation_id) REFERENCES dispensations(id);
```

#### Detailed `lines` JSON Schema:
```json
[
  {
    "line": 1,
    "medication_order_id": "uuid | null",
    "item_id": "uuid",
    "name": "Paracetamol 500mg Tab",
    "brand": "Calpol 500",
    "batch_no": "BAT-2026-X1",
    "expiry_date": "2027-12-31",
    "qty": 10,
    "mrp": 35.00,
    "rate": 35.00,
    "discount": 0.00,
    "gst_percent": 12.00,
    "taxable": 31.25,
    "cgst": 1.88,
    "sgst": 1.87,
    "amount": 35.00,
    "substituted_from_item_id": "uuid | null",
    "status": "dispensed", // dispensed | out_of_stock | not_taken | buy_outside
    "reason": "optional reason for status or substitution",
    "schedule": "H", // H | H1 | X | G | S | OTC
    "prescriber": {
      "name": "Dr. Ramesh Sharma",
      "registration_no": "MCI-48192"
    }
  }
]
```

---

### 3.2 `drug_recalls`
Manages formal batch recall events issued by pharmaceutical manufacturers, regulatory drug controllers, or internal hospital quality audits.

#### SQL DDL:
```sql
CREATE TABLE drug_recalls (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id         uuid NOT NULL REFERENCES hospitals(id),
  recall_no           varchar(20) NOT NULL,
  item_id             uuid NOT NULL REFERENCES items(id),
  batch_nos           text[] NOT NULL,
  source              varchar(30) NOT NULL,           -- manufacturer, regulator, internal
  notice_file         jsonb,                          -- Attachment metadata (S3 key, filename)
  reason              text NOT NULL,
  recalled_at         date NOT NULL,
  blocked_by          uuid NOT NULL REFERENCES users(id),
  quantity_blocked    numeric(12,2) NOT NULL DEFAULT 0,
  affected            jsonb NOT NULL DEFAULT '[]',    -- Traceability list of affected dispensations
  doctors_informed_at timestamptz,
  status              varchar(10) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, recall_no)
);

-- Indexes for performance
CREATE INDEX idx_drug_recalls_item ON drug_recalls (hospital_id, item_id, status);

-- Row-Level Security
ALTER TABLE drug_recalls ENABLE ROW LEVEL SECURITY;
ALTER TABLE drug_recalls FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_drug_recalls ON drug_recalls
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);
```

#### Detailed `affected` JSON Schema:
```json
[
  {
    "dispensation_id": "uuid",
    "dispense_no": "DISP-2026-00012",
    "patient_id": "uuid",
    "patient_name": "Sita Devi",
    "patient_mobile": "9876543210",
    "encounter_id": "uuid",
    "batch_no": "BAT-2026-X1",
    "qty": 10,
    "dispensed_at": "2026-11-01T10:30:00Z",
    "doctor_user_id": "uuid",
    "doctor_name": "Dr. Anita Rao"
  }
]
```

---

## 4. Allowed Database Views (PART T3.2 Notes)

These views are calculated projections over `stock_movements`, `dispensations`, and `bills`. They do not create shadow tables and provide optimal query performance.

### 4.1 `stock_balances_view`
Aggregates live available stock by store, item, batch, expiry date, MRP, and schedule.
```sql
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
```

### 4.2 `near_expiry_view`
Filters available inventory expiring within 90 days or already expired for rapid risk mitigation.
```sql
CREATE OR REPLACE VIEW near_expiry_view AS
SELECT *
FROM stock_balances_view
WHERE expiry_status IN ('expired', 'expiring_30', 'expiring_60', 'expiring_90');
```

### 4.3 `h1_x_register_view`
Statutory register extracted from dispensation lines carrying Schedule H1 or Schedule X drugs.
```sql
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
```

### 4.4 `pharmacy_sales_view`
Aggregated sales view joining bills and dispensations for fast operational dashboards and tax reporting.
```sql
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
```

---

## 5. Prisma Schema Additions & Modifications

Below are the exact Prisma model changes and new model definitions to be merged into `prisma/schema.prisma`.

```prisma
// ─── 46. dispensations (NEW TABLE 1) ─────────────────────────────────────────
model Dispensation {
  id              String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId      String    @map("hospital_id") @db.Uuid
  branchId        String?   @map("branch_id") @db.Uuid
  dispenseNo      String    @map("dispense_no") @db.VarChar(25)
  kind            String    @db.VarChar(15) // opd_rx, walkin, otc, staff, ipd_supply, stat, ward_indent, discharge
  storeId         String    @map("store_id") @db.Uuid
  patientId       String?   @map("patient_id") @db.Uuid
  encounterId     String?   @map("encounter_id") @db.Uuid
  customer        Json?     // unregistered walk-in / OTC
  prescriptionNo  String?   @map("prescription_no") @db.VarChar(25)
  stockDocumentId String?   @map("stock_document_id") @db.Uuid
  lines           Json
  billId          String?   @map("bill_id") @db.Uuid
  chargesPosted   Boolean   @default(false) @map("charges_posted")
  dispensedBy     String    @map("dispensed_by") @db.Uuid
  witnessBy       String?   @map("witness_by") @db.Uuid
  status          String    @default("completed") @db.VarChar(12) // draft, completed, partly, cancelled
  cancelReason    String?   @map("cancel_reason") @db.Text
  createdAt       DateTime  @default(now()) @map("created_at") @db.Timestamptz

  hospital      Hospital       @relation(fields: [hospitalId], references: [id])
  branch        Location?      @relation("DispensationBranch", fields: [branchId], references: [id])
  store         Location       @relation("DispensationStore", fields: [storeId], references: [id])
  patient       Patient?       @relation(fields: [patientId], references: [id])
  encounter     Encounter?     @relation(fields: [encounterId], references: [id])
  stockDocument StockDocument? @relation(fields: [stockDocumentId], references: [id])
  bill          Bill?          @relation("DispensationBill", fields: [billId], references: [id])
  dispensedUser User           @relation("DispensationDispensedBy", fields: [dispensedBy], references: [id])
  witnessUser   User?          @relation("DispensationWitnessBy", fields: [witnessBy], references: [id])

  billsOriginating Bill[]      @relation("BillOriginatingDispensation")

  @@unique([hospitalId, dispenseNo])
  @@index([hospitalId, patientId, createdAt])
  @@map("dispensations")
}

// ─── 47. drug_recalls (NEW TABLE 2) ──────────────────────────────────────────
model DrugRecall {
  id                String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId        String    @map("hospital_id") @db.Uuid
  recallNo          String    @map("recall_no") @db.VarChar(20)
  itemId            String    @map("item_id") @db.Uuid
  batchNos          String[]  @map("batch_nos")
  source            String    @db.VarChar(30) // manufacturer, regulator, internal
  noticeFile        Json?     @map("notice_file")
  reason            String    @db.Text
  recalledAt        DateTime  @map("recalled_at") @db.Date
  blockedBy         String    @map("blocked_by") @db.Uuid
  quantityBlocked   Decimal   @default(0) @map("quantity_blocked") @db.Decimal(12, 2)
  affected          Json      @default("[]")
  doctorsInformedAt DateTime? @map("doctors_informed_at") @db.Timestamptz
  status            String    @default("open") @db.VarChar(10) // open, closed
  createdAt         DateTime  @default(now()) @map("created_at") @db.Timestamptz

  hospital    Hospital @relation(fields: [hospitalId], references: [id])
  item        Item     @relation(fields: [itemId], references: [id])
  blockedUser User     @relation("DrugRecallBlockedBy", fields: [blockedBy], references: [id])

  @@unique([hospitalId, recallNo])
  @@index([hospitalId, itemId, status])
  @@map("drug_recalls")
}
```

---

## 6. Verification & Migration Strategy

1. **Safety & Zero Data Loss:** All alterations to existing tables use `ADD COLUMN IF NOT EXISTS`, nullable column additions, and non-destructive constraint replacements. Existing data remains 100% valid.
2. **Atomic DDL Migration:** Executed via Prisma migration `20261106000000_pharmacy_portal` containing the complete SQL DDL script.
3. **Trigger Implementation:** Replaces physical deletions with soft updates and logs modifications into `audit_logs`.
