# Data Model Architecture: Hospital Admin Portal Backend

## 1. Overview & Architectural Principles

The Hospital Admin Portal operates on the same PostgreSQL 16 database as the Super Admin platform. To maintain strict multi-tenant isolation, high performance, and seamless extensibility without table bloat, the data model adheres to three foundational architectural rules:

1. **Strict 16-Table Rule (PART T3.2):** Exactly 16 new tables are introduced. No extra placeholder or domain tables are created for future modules (such as patients, visits, admissions, counter ledgers, or pharmacy dispensing). Unconnected modules interact through service interfaces.
2. **PostgreSQL Row-Level Security (RLS):** Every new table has `hospital_id uuid NOT NULL REFERENCES hospitals(id)` and enables PostgreSQL Row-Level Security with `FORCE ROW LEVEL SECURITY`. Queries are isolated at the database engine level via `current_setting('app.hospital_id', true)::uuid`.
3. **Comprehensive Audit Logging:** No sensitive business record is hard-deleted. All creates, updates, status changes, approvals, and price alterations generate immutable entries in the existing `audit_logs` table with secret redaction.

---

## 2. Changes to Existing Tables (PART T3.1)

Three existing tables are enhanced to support hospital-level staff and tenant-specific overrides while preserving all platform data integrity.

### 2.1 `users` Table Modifications

| Column / Constraint | Type / Definition | Rationale |
|---|---|---|
| **Role CHECK Constraint** | `CHECK ( (hospital_id IS NULL AND role IN ('super_admin','support_engineer','platform_finance')) OR (hospital_id IS NOT NULL) )` | Replaces the static platform role restriction. Platform staff remain restricted to platform roles (`hospital_id IS NULL`), while hospital users (`hospital_id IS NOT NULL`) have their role validated dynamically against the `roles` table. |
| `role_id` | `uuid NULL REFERENCES roles(id)` | Foreign key to the tenant's `roles` table defining the user's base permissions and role template ancestry. |
| `sub_role` | `varchar(50) NULL` | Specific sub-role designation (e.g., `branch_admin`, `opd_consultant`, `cashier`, `phlebotomist`). |
| `branch_id` | `uuid NULL REFERENCES locations(id)` | Assigns user to a specific branch location. If set (or if sub-role is `branch_admin`), queries are automatically scoped to this branch. |
| `department_id` | `uuid NULL REFERENCES departments(id)` | Assigns user to their primary operational department. |
| `employee_code` | `varchar(30) NULL` | Hospital employee badge or HR identifier. |
| `profile` | `jsonb NOT NULL DEFAULT '{}'` | Structured JSON holding personal data, clinical credentials (`council`, `registration_no`, `registration_expiry`, `signature_url`), doctor extras (`opd_schedule`, `discount_limits`), and counter limits. |
| `extra_access` | `jsonb NOT NULL DEFAULT '{}'` | Per-user granular permission overrides in format `{"moduleKey": ["view", "create"]}` granting rights beyond their assigned role. |
| `login_channels` | `text[] NOT NULL DEFAULT '{web}'` | Allowed access channels (`web`, `doctor_app`). Enforced against hospital package access features. |
| `exit_date` | `date NULL` | Date of employee separation (from HR). The scheduled exit job automatically deactivates the login on this date. |
| **Indexes** | `CREATE INDEX ON users (hospital_id, role);`<br>`CREATE INDEX ON users (hospital_id, branch_id);` | Accelerates tenant user listings, role cap lookups, and branch-scoped staff queries. |

### 2.2 `templates` Table Modifications

| Modification | Definition | Rationale |
|---|---|---|
| `hospital_id` | `uuid NULL REFERENCES hospitals(id)` | `NULL` represents a global platform template; a non-null UUID represents a hospital's customized copy. |
| **Unique Constraint** | `UNIQUE (code, hospital_id)` | Allows each hospital to maintain its own version of a template code (e.g., `PRINT_OPD_PRESCRIPTION`) while preserving the global platform default. Enforced via a unique index treating `NULL` as distinct or using `COALESCE(hospital_id, '00000000-0000-0000-0000-000000000000'::uuid)`. |

### 2.3 `master_items` Table Modifications

| Modification | Definition | Rationale |
|---|---|---|
| `hospital_id` | `uuid NULL REFERENCES hospitals(id)` | `NULL` indicates a global master item; a non-null UUID indicates a hospital-specific local master item. |
| **Unique Constraint** | `UNIQUE (master_type, code, hospital_id)` | Allows hospitals to define local master entries without colliding with platform masters. |

---

## 3. The 16 New Tables (PART T3.2)

### 3.1 `locations`
Unified location hierarchy managing branches, buildings, floors, wards, rooms, beds, billing counters, stores, operation theatres, and queue screens.
```sql
CREATE TABLE locations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id      uuid NOT NULL REFERENCES hospitals(id),
  parent_id        uuid REFERENCES locations(id),
  branch_id        uuid REFERENCES locations(id),   -- NULL for the branch row itself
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
CREATE INDEX ON locations (hospital_id, location_type, branch_id);
CREATE INDEX ON locations (hospital_id, parent_id);
```

### 3.2 `departments`
Hospital departments categorized into clinical, diagnostic, support, and administrative divisions.
```sql
CREATE TABLE departments (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id      uuid NOT NULL REFERENCES hospitals(id),
  branch_id        uuid REFERENCES locations(id),
  code             varchar(30) NOT NULL,
  name             varchar(120) NOT NULL,
  dept_type        varchar(12) NOT NULL CHECK (dept_type IN ('clinical','diagnostic','support','admin')),
  speciality_code  varchar(30),
  head_user_id     uuid REFERENCES users(id),
  vitals_required  boolean NOT NULL DEFAULT true,
  status           varchar(10) NOT NULL DEFAULT 'active',
  created_by       uuid,
  updated_by       uuid,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, code)
);
```

### 3.3 `hospital_settings`
Section-based versioned operational settings and atomic concurrency counters.
```sql
CREATE TABLE hospital_settings (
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
```
*Note: Section `counters` holds running sequences for documents (patient UHID, IPD, bills, receipts, POs, etc.) and is locked with `SELECT ... FOR UPDATE` inside transactions.*

### 3.4 `roles`
Hospital-level role copies of the 13 platform role templates plus tenant-defined custom roles.
```sql
CREATE TABLE roles (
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
```

### 3.5 `parties`
External entities including corporate clients, insurance providers, TPAs, government schemes, and suppliers.
```sql
CREATE TABLE parties (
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
```

### 3.6 `price_items`
Unified price catalog for all hospital services, beds, consultations, procedures, packages, and diagnostics with effective-date versioning.
```sql
CREATE TABLE price_items (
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
  party_id        uuid REFERENCES parties(id), -- NULL = cash tariff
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
CREATE INDEX ON price_items (hospital_id, price_type, item_code, party_id, doctor_user_id, effective_from);
```

### 3.7 `rules`
Hospital policies for discount limits, doctor payouts, referral commissions, pharmacy pricing markups, coupon rules, doctor monthly targets, and revenue attribution.
```sql
CREATE TABLE rules (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id    uuid NOT NULL REFERENCES hospitals(id),
  rule_type      varchar(20) NOT NULL CHECK (rule_type IN
                 ('discount_limit','doctor_payout','referral_commission',
                  'pharmacy_pricing','coupon_rule','doctor_target',
                  'attribution')),
  subject_type   varchar(15) NOT NULL CHECK (subject_type IN
                 ('hospital','role','user','partner_type','partner','department')),
  subject_id     varchar(60),
  period_month   date,                      -- doctor_target: first day of month
  params         jsonb NOT NULL,
  effective_from date NOT NULL DEFAULT CURRENT_DATE,
  effective_to   date,
  status         varchar(10) NOT NULL DEFAULT 'active',
  created_by     uuid,
  updated_by     uuid,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON rules (hospital_id, rule_type, subject_type, subject_id);
CREATE UNIQUE INDEX ON rules (hospital_id, subject_id, period_month)
  WHERE rule_type = 'doctor_target';
```

### 3.8 `approvals`
Unified inbox handling all organizational approval workflows across billing, accounts, stock, and clinical administration.
```sql
CREATE TABLE approvals (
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
CREATE INDEX ON approvals (hospital_id, status, approval_type);
```

### 3.9 `coupons`
Issued patient coupons tracking discount value, service restrictions, expiration, and multi-use redemption history.
```sql
CREATE TABLE coupons (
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
```

### 3.10 `compliance_records`
External and internal regulatory inspections, checklist scoring, and statutory licenses/certificates register.
```sql
CREATE TABLE compliance_records (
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
```

### 3.11 `tasks`
Work orders and action items spanning housekeeping bed turnaround, MRD deficiency chasing, and inspection remediations.
```sql
CREATE TABLE tasks (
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
CREATE INDEX ON tasks (hospital_id, task_type, status, due_at);
```

### 3.12 `mrd_entries`
Medical Records Department (MRD) files, discharge checklists, statutory birth/death/MLC registers, and patient record copy requests.
```sql
CREATE TABLE mrd_entries (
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
```

### 3.13 `items`
Central store master items and future pharmacy drug catalog.
```sql
CREATE TABLE items (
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
```

### 3.14 `stock_documents`
Store transactions tracking requisitions, purchase orders, goods receipt notes (GRN), issues, returns, adjustments, transfers, and physical audits.
```sql
CREATE TABLE stock_documents (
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
```

### 3.15 `stock_movements`
Immutable inventory movement ledger for stock balance aggregation.
```sql
CREATE TABLE stock_movements (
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
CREATE INDEX ON stock_movements (hospital_id, item_id, location_id, batch_no);
```

### 3.16 `notifications`
In-app user notifications for administrative and operational events.
```sql
CREATE TABLE notifications (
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
CREATE INDEX ON notifications (hospital_id, user_id, read_at);
```

### 3.17 SQL View: `stock_balances`
Allowed non-table view aggregating current stock quantities by item, location, and batch.
```sql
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
```

---

## 4. Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
  HOSPITALS ||--o{ USERS : "has staff"
  HOSPITALS ||--o{ LOCATIONS : "owns"
  HOSPITALS ||--o{ DEPARTMENTS : "operates"
  HOSPITALS ||--o{ HOSPITAL_SETTINGS : "configures"
  HOSPITALS ||--o{ ROLES : "defines"
  HOSPITALS ||--o{ PARTIES : "engages"
  HOSPITALS ||--o{ PRICE_ITEMS : "prices"
  HOSPITALS ||--o{ RULES : "establishes"
  HOSPITALS ||--o{ APPROVALS : "routes"
  HOSPITALS ||--o{ COUPONS : "issues"
  HOSPITALS ||--o{ COMPLIANCE_RECORDS : "tracks"
  HOSPITALS ||--o{ TASKS : "manages"
  HOSPITALS ||--o{ MRD_ENTRIES : "archives"
  HOSPITALS ||--o{ ITEMS : "catalogs"
  HOSPITALS ||--o{ STOCK_DOCUMENTS : "records"
  HOSPITALS ||--o{ STOCK_MOVEMENTS : "tracks"
  HOSPITALS ||--o{ NOTIFICATIONS : "delivers"

  LOCATIONS ||--o{ LOCATIONS : "parent/child"
  DEPARTMENTS ||--o{ USERS : "headed by"
  USERS ||--o{ ROLES : "assigned role"
  USERS ||--o{ NOTIFICATIONS : "receives"
  
  PRICE_ITEMS }o--|| DEPARTMENTS : "department"
  PRICE_ITEMS }o--|| USERS : "doctor"
  PRICE_ITEMS }o--o| PARTIES : "payer tariff"

  RULES ||--o{ COUPONS : "governed by rule"
  
  APPROVALS }o--|| USERS : "requested by"
  APPROVALS }o--o| USERS : "decided by"

  TASKS }o--o| LOCATIONS : "at location"
  TASKS }o--o| USERS : "assigned user"

  STOCK_DOCUMENTS }o--|| LOCATIONS : "from / to location"
  STOCK_DOCUMENTS }o--o| PARTIES : "supplier"
  STOCK_DOCUMENTS ||--o{ STOCK_MOVEMENTS : "generates"
  ITEMS ||--o{ STOCK_MOVEMENTS : "moves"
```

---

## 5. Row-Level Security (RLS) Implementation

To ensure strict tenant boundary enforcement in PostgreSQL, each of the 16 new tables is secured with:
```sql
ALTER TABLE <table_name> ENABLE ROW LEVEL SECURITY;
ALTER TABLE <table_name> FORCE ROW LEVEL SECURITY;

CREATE POLICY <table_name>_isolation_policy ON <table_name>
  AS PERMISSIVE
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid)
  WITH CHECK (hospital_id = current_setting('app.hospital_id', true)::uuid);
```
When a request is processed, the `tenantContext` middleware sets the session context:
```sql
SELECT set_config('app.hospital_id', $1, true);
SELECT set_config('app.user_id', $2, true);
```
Even if an application query omits `hospital_id`, PostgreSQL rejects any attempt to read or manipulate records belonging to another tenant.
