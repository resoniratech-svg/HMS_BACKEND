# Data Model Architecture: Receptionist Portal & Shared Clinical Core

## 1. Overview & Architectural Principles

The Receptionist Portal introduces the **Shared Clinical-Operations Data Model** for the hospital side of the multi-tenant SaaS HMS. This schema acts as the single source of truth for all subsequent clinical portals (Doctor, Nurse, Lab, Radiology, Pharmacy, Accounts, MOD, and Marketing).

To maintain absolute data integrity, auditability, multi-tenant isolation, and high performance, the data model strictly adheres to the following foundational rules:

1. **Strict 9-Table Rule (PART R9):** Exactly 9 new tables are introduced. No extra domain tables, redundant tracking tables, or temporary holding tables are created. Future clinical portals will extend these core tables through typed relations and structured JSONB payloads without duplicating data models.
2. **PostgreSQL Row-Level Security (RLS):** Every new table includes `hospital_id uuid NOT NULL REFERENCES hospitals(id)` with `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. Queries execute within tenant database sessions isolated by `current_setting('app.hospital_id', true)::uuid`. Application-level filtering (`where: { hospitalId }`) is maintained as defense-in-depth.
3. **Branch Scoping:** Where `branch_id uuid REFERENCES locations(id)` exists (`encounters`, `bills`), operations and listings are automatically scoped to the operator's branch when configured.
4. **Trigram Search Performance:** Trigram indexing (`pg_trgm`) is enabled on `patients.full_name` to power fast fuzzy name searches and duplicate detection across millions of records.
5. **Zero Deletions (Financial & Clinical):** Financial records (`bills`, `payments`, `charges`, `cash_ledgers`) and operational encounters are never deleted. Record reversals, cancellations, and credit discharges occur exclusively via explicit status transitions with recorded reasons and mandatory approval references (`approvals` table).
6. **Audit Completeness:** Every create, update, merge, discount, refund, and shift handover generates an immutable entry in `audit_logs` capturing actor, role, counter, old values, new values, client IP, and timestamp.
7. **Numeric Precision & Time:** All monetary amounts use `numeric(12,2)` representing Indian Rupees (INR). All timestamps are stored in UTC (`timestamptz`) with client presentation converted to Indian Standard Time (`Asia/Kolkata`).

---

## 2. Changes to Existing Tables (PART R8)

Four existing tables receive targeted enhancements to support front-desk referral partners, bulk migrations, counter configurations, and approval workflows:

### 2.1 `parties` Table Enhancement
* **Modification:** Expand the `party_type` CHECK constraint to include `'referral_partner'`. Increase column length to `varchar(20)`.
* **Attributes JSON Schema for Referral Partners:**
  ```json
  {
    "partner_type": "rmp" | "sarpanch" | "clinic" | "other",
    "village": "string",
    "mobile": "string",
    "referral_code": "string",
    "commission_rate": "number"
  }
  ```
* **Constraint:** A hospital-unique partial index on `(hospital_id, (attributes->>'referral_code'))` ensures referral codes never collide within the same hospital.

### 2.2 `data_imports` Table Enhancement
* **Modification:** Expand the `import_type` CHECK constraint to include `'patients_hospital'` to facilitate legacy patient data onboarding by Hospital Admins.

### 2.3 `hospital_settings` Configuration Keys (No Schema Change)
* The `counters` JSON section of `hospital_settings` is expanded to manage autonomous atomic sequences for front-desk and billing operations:
  * `patient` (UHID sequence, e.g., `UHID-000001`)
  * `opd` (OPD encounter sequence, e.g., `OPD-2026-000001`)
  * `ipd` (IPD admission sequence, e.g., `IPD-2026-00001`)
  * `emergency` (Emergency admission sequence, e.g., `ER-2026-00001`)
  * `daycare` (Day-care session sequence, e.g., `DC-2026-00001`)
  * `bill` (Patient invoice sequence, e.g., `BILL-2026-000001`)
  * `receipt` (Payment receipt sequence, e.g., `REC-2026-000001`)
  * `deposit` (IPD advance deposit sequence, e.g., `DEP-2026-00001`)
  * `refund` (Discharge/cancellation refund sequence, e.g., `REF-2026-00001`)
  * `ledger` (Counter shift cash ledger sequence, e.g., `CSH-000001`)
  * `order` (Diagnostic service order sequence, e.g., `ORD-2026-000001`)

### 2.4 `approvals` Table Integration
* The existing `approval_type` CHECK constraint already supports:
  * `discount` – Bill discounts exceeding receptionist limit.
  * `refund` – Inpatient or billing refunds exceeding receptionist refund limit.
  * `bill_cancellation` – Cancellation of finalized bills.
  * `credit_discharge` – Discharge of IPD patients with unsettled balance.
  * `write_off` – Compassionate or bad-debt balance write-offs.
  * `expenditure` – Counter petty cash expenses exceeding threshold.
  * `cash_difference` – Shift drawer closing cash discrepancies exceeding tolerance.

---

## 3. The 9 New Core Tables (PART R9)

### 3.1 `patients`
Enterprise Master Patient Index (EMPI) storing permanent demographic, identity, insurance, and contact information.

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE patients (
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

CREATE INDEX idx_patients_hospital_mobile ON patients (hospital_id, mobile);
CREATE INDEX idx_patients_hospital_abha ON patients (hospital_id, abha_number);
CREATE INDEX idx_patients_full_name_trgm ON patients USING gin (full_name gin_trgm_ops);
```

#### Detailed Column & JSONB Specifications for `patients`:
* `id_proof`: `{"type": "aadhaar"|"pan"|"passport"|"voter_id"|"driving_licence", "number": "string (masked)", "verified": boolean}`
* `address`: `{"line1": "string", "line2": "string", "district": "string", "state": "string", "pincode": "string", "country": "India"}`
* `guardian`: `{"name": "string", "relation": "father"|"mother"|"spouse"|"son"|"daughter"|"other", "mobile": "string"}`
* `profile`: `{"occupation": "string", "marital_status": "single"|"married"|"widowed"|"divorced", "language": "string", "photo_url": "string", "known_allergies_text": "string", "existing_conditions_text": "string"}`
* `payer`:
  * Default: `{"type": "cash"}`
  * Corporate: `{"type": "corporate", "party_id": "uuid", "company_name": "string", "employee_id": "string", "auth_letter_url": "string"}`
  * Insurance: `{"type": "insurance", "party_id": "uuid", "tpa_name": "string", "policy_no": "string", "member_id": "string", "card_url": "string", "validity": "date"}`
  * Scheme: `{"type": "aarogyasri", "scheme_name": "string", "card_no": "string", "family_id": "string", "card_url": "string"}`
* `referral`:
  * `{"type": "self"}`
  * `{"type": "employee", "ref_id": "uuid", "name": "string"}`
  * `{"type": "patient", "ref_id": "uuid", "name": "string"}`
  * `{"type": "partner", "ref_id": "uuid", "code": "string", "name": "string"}`
  * `{"type": "outside_doctor", "name": "string", "clinic": "string"}`
* `consents`: `[{"kind": "data_sharing"|"marketing", "given": boolean, "at": "timestamptz", "by": "uuid"}]`
* `flags`: Array containing `'vip'`, `'mlc'`, `'unknown'`, `'staff'`, `'restricted'`.
* `documents`: `[{"id": "uuid", "type": "id_proof"|"insurance_card"|"old_record"|"consent", "name": "string", "url": "string", "uploaded_at": "timestamptz", "uploaded_by": "uuid"}]`

---

### 3.2 `encounters`
Unified operational encounter model consolidating OPD visits, Doctor Appointments, Emergency intakes, Inpatient Admissions, Day-Care sessions, Tele-consultations, and Walk-in Diagnostic visits.

```sql
CREATE TABLE encounters (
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
  -- Appointment and Queue
  scheduled_at        timestamptz,
  slot_minutes        int,
  channel             varchar(15),
  arrived_at          timestamptz,
  token_no            int,
  priority            varchar(15),
  queue_status        varchar(20) CHECK (queue_status IN
                      ('booked','arrived','waiting','vitals_done','with_doctor',
                       'awaiting_results','completed','skipped','no_show','cancelled')),
  -- Emergency
  triage_level        varchar(10),
  mlc                 boolean NOT NULL DEFAULT false,
  mlc_no              varchar(30),
  pre_alert           jsonb,
  -- Payer and Referral for this encounter
  payer               jsonb NOT NULL DEFAULT '{"type":"cash"}',
  referral            jsonb NOT NULL DEFAULT '{}',
  -- Admission
  admission           jsonb NOT NULL DEFAULT '{}',
  current_bed_id      uuid REFERENCES locations(id),
  admitted_at         timestamptz,
  -- Discharge
  discharge           jsonb NOT NULL DEFAULT '{}',
  discharged_at       timestamptz,
  status              varchar(15) NOT NULL DEFAULT 'open' CHECK (status IN
                      ('booked','open','admitted','discharge_advised',
                       'closed','cancelled','merged')),
  cancel_reason       text,
  created_by          uuid,
  updated_by          uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, encounter_no)
);

CREATE INDEX idx_encounters_hospital_patient ON encounters (hospital_id, patient_id);
CREATE INDEX idx_encounters_doctor_scheduled ON encounters (hospital_id, doctor_user_id, scheduled_at);
CREATE INDEX idx_encounters_type_status ON encounters (hospital_id, encounter_type, status);
CREATE INDEX idx_encounters_parent ON encounters (parent_encounter_id);
```

#### Detailed Column & JSONB Specifications for `encounters`:
* `care_team`: `[{"user_id": "uuid", "care_role": "primary_consultant"|"treating_doctor"|"duty_doctor"|"nurse", "from": "timestamptz", "to": "timestamptz"}]`
* `pre_alert`: `{"caller": "string", "expected_at": "timestamptz", "reason": "string", "age_gender": "string"}`
* `admission`:
  ```json
  {
    "admission_type": "planned" | "emergency" | "daycare",
    "requested_by": "uuid (doctor)",
    "requested_at": "timestamptz",
    "verbal": boolean,
    "expected_los_days": number,
    "attendant": {
      "name": "string",
      "relation": "string",
      "mobile": "string"
    },
    "consents": [
      { "template_code": "GENERAL_CONSENT", "signed": boolean, "document_url": "string" }
    ],
    "estimate": {
      "amount": number,
      "inclusions": "string",
      "exclusions": "string",
      "valid_till": "date"
    },
    "deposit_rule": {
      "type": "percentage" | "fixed",
      "required_amount": number,
      "collected_amount": number
    }
  }
  ```
* `discharge`:
  ```json
  {
    "type": "normal" | "on_request" | "lama" | "transferred_out" | "absconded" | "expired",
    "advised_at": "timestamptz",
    "advised_by": "uuid",
    "tracker": {
      "discharge_advised": { "done_at": "timestamptz", "by": "uuid" },
      "summary_signed": { "done_at": "timestamptz", "by": "uuid" },
      "pharmacy_returns": { "done_at": "timestamptz", "by": "uuid" },
      "final_bill_prepared": { "done_at": "timestamptz", "by": "uuid" },
      "payer_approval": { "done_at": "timestamptz", "by": "uuid" },
      "settled": { "done_at": "timestamptz", "by": "uuid" },
      "patient_left": { "done_at": "timestamptz", "by": "uuid" },
      "bed_released": { "done_at": "timestamptz", "by": "uuid" }
    },
    "lama_form_url": "string",
    "notes": "string"
  }
  ```

---

### 3.3 `encounter_locations`
Audit trail of physical bed allocations, reservations, nurse occupancy handovers, transfers, and bed releases.

```sql
CREATE TABLE encounter_locations (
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
  reason        varchar(30),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_encounter_locations_encounter ON encounter_locations (hospital_id, encounter_id);
CREATE UNIQUE INDEX one_active_per_bed ON encounter_locations (bed_id)
  WHERE status IN ('reserved','occupied');
```

* **Transition Integrity:**
  * When `status = 'reserved'`: Location `bed_status` becomes `'reserved'`.
  * When `status = 'occupied'`: Nurse confirms check-in, `occupied_at` is stamped; Location `bed_status` becomes `'occupied'`.
  * When transferred: Existing row is stamped `released_at`, new row is created with `status = 'reserved'`. Old location becomes `'cleaning'`.
  * Unique Partial Index `one_active_per_bed` strictly guarantees that no two patients can hold or reserve the same physical bed simultaneously.

---

### 3.4 `service_orders`
Diagnostic tests (Pathology, Microbiology, Biochemistry, Radiology, Ultrasound, CT, MRI) and procedure orders.

```sql
CREATE TABLE service_orders (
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

CREATE INDEX idx_service_orders_payment_status ON service_orders (hospital_id, encounter_id, payment_status);
CREATE INDEX idx_service_orders_status ON service_orders (hospital_id, order_type, status);
```

* **Statutory Clinical Safeguard (Rule 2):** The `clinical` JSONB column stores medical notes, indications, and test parameters populated by Doctors or Labs. It is strictly filtered out and never exposed via receptionist endpoints.
* **`outside_doctor` JSON Schema:** `{"name": "string", "clinic": "string", "prescription_file_url": "string"}`
* **Order Release Gate (Rule 11):** An order moves from `status = 'placed'` to `released` only when `payment_status` becomes `'paid'` or if the encounter type is `'ipd'`, `'emergency'`, or approved credit.

---

### 3.5 `charges`
Universal billing line item capturing all charges generated across the hospital stay.

```sql
CREATE TABLE charges (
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

CREATE INDEX idx_charges_encounter_status ON charges (hospital_id, encounter_id, status);
CREATE INDEX idx_charges_bill_id ON charges (bill_id);
```

* **Financial Integrity Formula:**
  $$\text{gross} = \text{qty} \times \text{rate}$$
  $$\text{net} = (\text{gross} - \text{discount}) \times \left(1 + \frac{\text{gst\_percent}}{100}\right)$$
  $$\text{net} = \text{payer\_share} + \text{patient\_share}$$
* **Aarogyasri Rule (Rule 12):** When a patient is under Aarogyasri or state scheme packages, package charges have `payer_share = net`, `patient_share = 0.00`. Collection of patient share is blocked at the API level.

---

### 3.6 `bills`
Invoices grouping one or more charges with tax, discount approvals, payer splits, and Accounts verification.

```sql
CREATE TABLE bills (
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

CREATE INDEX idx_bills_encounter ON bills (hospital_id, encounter_id);
CREATE INDEX idx_bills_creator_date ON bills (hospital_id, created_by, created_at);
CREATE INDEX idx_bills_status ON bills (hospital_id, status);
```

#### Detailed Column & JSONB Specifications for `bills`:
* `totals`:
  ```json
  {
    "gross": number,
    "discount": number,
    "coupon": number,
    "gst": number,
    "net": number,
    "payer_share": number,
    "patient_share": number,
    "deposits_applied": number,
    "paid": number,
    "balance": number,
    "refund_due": number
  }
  ```
* `payer`: `{"type": "cash"|"insurance"|"corporate"|"aarogyasri", "party_id": "uuid", "approved_amount": number, "claim_ref": "string"}`
* `verification`:
  ```json
  {
    "verified": boolean,
    "verified_by": "uuid (accounts)",
    "verified_at": "timestamptz",
    "flag": {
      "flagged": boolean,
      "reason": "string",
      "flagged_at": "timestamptz",
      "response": "string",
      "responded_at": "timestamptz",
      "responded_by": "uuid"
    }
  }
  ```
* **Bill Locking (Rule 14):** When `status` reaches `'paid'`, `'credit'`, or `'refunded'`, `locked` is set to `true`. Edits or cancellations can only occur through an approved `cancel_approval_id`.

---

### 3.7 `payments`
Unified receipts, advance deposits, refunds, and deposit allocations.

```sql
CREATE TABLE payments (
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

CREATE INDEX idx_payments_encounter ON payments (hospital_id, encounter_id);
CREATE INDEX idx_payments_ledger ON payments (hospital_id, ledger_id);
CREATE INDEX idx_payments_bill ON payments (bill_id);
```

#### Detailed Column & JSONB Specifications for `payments`:
* `splits`: Array of payment modes with audit metadata:
  ```json
  [
    {
      "mode": "cash" | "card" | "upi" | "cheque" | "bank_transfer",
      "amount": number,
      "reference": "string (e.g. UTR / transaction ID / Cheque No)"
    }
  ]
  ```
* `cash_amount`: Computed sum of all splits where `mode = 'cash'`. Must exactly match the physical cash impact on `ledger_id`.
* **Refund Approval Gate (Rule 4):** If `payment_type IN ('refund', 'deposit_refund')` and `amount` exceeds the receptionist's refund threshold, an `approval_id` from `approvals` is mandatory.

---

### 3.8 `cash_ledgers`
Shift- and counter-specific cash drawers enforcing double-entry drawer balancing and handover verification.

```sql
CREATE TABLE cash_ledgers (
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

CREATE UNIQUE INDEX one_open_ledger_per_user_counter ON cash_ledgers (user_id, counter_id)
  WHERE status = 'open';

ALTER TABLE payments ADD CONSTRAINT payments_ledger_fk FOREIGN KEY (ledger_id) REFERENCES cash_ledgers(id);
```

#### Detailed Column & JSONB Specifications for `cash_ledgers`:
* `opening_denoms` / `closing_denoms`:
  ```json
  {
    "500": 10,
    "200": 5,
    "100": 20,
    "50": 10,
    "20": 0,
    "10": 0,
    "coins": 50
  }
  ```
* `handover`:
  ```json
  {
    "to_accounts": number,
    "float_kept": number,
    "next_ledger_id": "uuid",
    "received_by": "uuid",
    "received_at": "timestamptz"
  }
  ```
* `non_cash_summary`: `{"card": number, "upi": number, "cheque": number, "bank_transfer": number}`
* **Arithmetic Balancing Formula (Rule 7):**
  $$\text{expected\_closing} = \text{opening\_balance} + \text{cash\_collections} - \text{cash\_refunds} - \text{petty\_expenses} + \text{float\_in} - \text{float\_out}$$
  $$\text{difference} = \text{counted\_closing} - \text{expected\_closing}$$
  If $|\text{difference}| > \text{allowed\_discrepancy}$, `difference_approval_id` is required.

---

### 3.9 `cash_ledger_entries`
Shift petty cash expenditures, float additions, and manual drawer corrections.

```sql
CREATE TABLE cash_ledger_entries (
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

CREATE INDEX idx_cash_ledger_entries_ledger ON cash_ledger_entries (hospital_id, ledger_id);
```

* Collections and refunds are derived directly from `payments` using `payments.ledger_id`. `cash_ledger_entries` is reserved solely for non-invoice movements (tea/water petty cash, float additions, bank deposits).

---

## 4. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    hospitals ||--o{ patients : owns
    hospitals ||--o{ encounters : owns
    hospitals ||--o{ encounter_locations : tracks
    hospitals ||--o{ service_orders : issues
    hospitals ||--o{ charges : records
    hospitals ||--o{ bills : invoices
    hospitals ||--o{ payments : collects
    hospitals ||--o{ cash_ledgers : audits
    hospitals ||--o{ cash_ledger_entries : audits

    patients ||--o{ encounters : attends
    patients ||--o{ service_orders : receives
    patients ||--o{ charges : incurs
    patients ||--o{ bills : billed
    patients ||--o{ payments : pays
    patients ||--o{ patients : "mother / merge alias"

    encounters ||--o{ encounter_locations : assigns
    encounters ||--o{ service_orders : orders
    encounters ||--o{ charges : posts
    encounters ||--o{ bills : consolidates
    encounters ||--o{ payments : settles
    encounters ||--o{ encounters : "parent (OPD to IPD)"

    locations ||--o{ encounter_locations : allocates
    locations ||--o{ cash_ledgers : counter

    bills ||--o{ charges : contains
    bills ||--o{ payments : receives
    cash_ledgers ||--o{ payments : records_cash
    cash_ledgers ||--o{ cash_ledger_entries : contains_expenses

    approvals ||--o{ charges : discount_auth
    approvals ||--o{ bills : cancel_auth
    approvals ||--o{ payments : refund_auth
    approvals ||--o{ cash_ledgers : discrepancy_auth
    approvals ||--o{ cash_ledger_entries : expense_auth
```

---

## 5. State Machine Diagrams

### 5.1 Bed Lifecycle State Machine (Rule 8)

```mermaid
stateDiagram-v2
    [*] --> available : Master Setup
    available --> reserved : Receptionist Admits / Reserves
    reserved --> available : Reservation Cancelled
    reserved --> occupied : Ward Nurse Confirms Check-In
    occupied --> cleaning : Bed Released (Discharge Settled)
    cleaning --> available : Housekeeping Task Verified
    available --> blocked : Maintenance / Out of Order
    blocked --> available : Maintenance Cleared
```

### 5.2 Bill Lifecycle State Machine (Rules 4, 14)

```mermaid
stateDiagram-v2
    [*] --> draft : Initial Item Aggregation
    draft --> pending_approval : Discount Exceeds User Limit
    pending_approval --> unpaid : Discount Approved
    pending_approval --> draft : Discount Rejected
    draft --> unpaid : Bill Finalized Within Limit
    unpaid --> partially_paid : Partial Payment Received
    partially_paid --> paid : Balance Fully Paid
    unpaid --> paid : Single Full Payment
    unpaid --> credit : Credit Discharge Approved
    paid --> refunded : Full / Partial Refund Processed
    paid --> cancelled : Cancellation Approved
    unpaid --> cancelled : Cancellation Approved
```

### 5.3 Cash Drawer Shift Lifecycle (Rules 6, 7)

```mermaid
stateDiagram-v2
    [*] --> open : Cashier Enters Opening Denominations & Float
    open --> open : Process Payments, Refunds & Petty Cash
    open --> closed : Cashier Counts Denominations & Closes Shift
    closed --> handed_over : Handover to Next Cashier or Accounts
    handed_over --> received : Incoming Cashier / Accounts Acknowledges
```

This data model architecture provides a robust, compliant foundation for the Receptionist Portal and all future clinical portals.
