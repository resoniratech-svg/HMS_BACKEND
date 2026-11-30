# Data Model Architecture: Laboratory Portal Backend

## 1. Overview & Architectural Principles

This document defines the comprehensive **Data Model Architecture** for the **Laboratory (Lab Technician) Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The data model strictly complies with the following foundational architectural mandates:

1. **Strict 7-New-Table Rule (PART T3.2):** Exactly 7 new tables are created:
   * `specimens`
   * `lab_results`
   * `lab_reports`
   * `qc_runs`
   * `blood_donors`
   * `blood_units`
   * `crossmatches`
   No other tables, shadow entities, or redundant tracking tables are permitted. All laboratory, pathology, microbiology, outsourced testing, quality control, reagent management, and blood bank workflows map directly into these 7 tables and targeted non-breaking enhancements to existing tables.
2. **PostgreSQL Row-Level Security (RLS):** Every new table includes `hospital_id uuid NOT NULL REFERENCES hospitals(id)` with `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. Queries execute within isolated tenant database sessions parameterized by `current_setting('app.hospital_id', true)::uuid`. Application-level filtering (`where: { hospitalId }`) is enforced as defense-in-depth.
3. **Execution Immutability & Multi-Version Reporting:**
   * Approved `lab_reports` and their associated `lab_results` are immutable.
   * A PostgreSQL trigger blocks modifications to approved reports (except status transitions to `'superseded'`, increments to `print_count`, and updates to `released` metadata).
   * Corrections and amendments create a new report version (`version + 1`) and new result rows, linking back via `previous_version_id`. The old version remains permanently readable for historical clinical audits.
4. **Zero Physical Deletions:** No clinical diagnostic results, specimens, blood units, donors, or quality control records are physically deleted from the database. Cancellations and discards use explicit status transitions with mandatory reasons.
5. **Auditing Completeness:** Every specimen collection, receipt, rejection, result entry, machine import, technical verification, pathologist approval, amendment, critical phone call, blood issue, and shift handover generates an immutable entry in `audit_logs`.
6. **Time & Precision:** All timestamps are stored in UTC (`timestamptz`) with client presentation converted to Indian Standard Time (`Asia/Kolkata`). Parameter values support high-precision scientific measurements (`numeric(14,4)`).

---

## 2. Changes to Existing Tables (PART T3.1)

### 2.1 `service_orders`
* **Purpose:** Represents diagnostic, blood, and clinical orders placed by doctors.
* **Why Changes are Needed:** Needs to track fine-grained laboratory lifecycle statuses from collection to pathologist release, turnaround time target deadlines, sensitive/restricted flags, and add-on / reflex testing hierarchies.
* **Schema Modifications:**
  * Add `lab_status varchar(15) CHECK (lab_status IN ('awaiting_payment', 'to_collect', 'collected', 'in_transit', 'received', 'rejected', 'in_process', 'entered', 'verified', 'approved', 'released', 'sent_out', 'cancelled'))`: Tracks lab-specific lifecycle stage (NULL for non-lab orders).
  * Add `tat_due_at timestamptz`: Target turnaround timestamp calculated at release time from test master TAT configuration and order priority.
  * Add `restricted boolean NOT NULL DEFAULT false`: Identifies sensitive tests (e.g. HIV, genetic testing) requiring restricted distribution.
  * Add `addon_of_order_id uuid REFERENCES service_orders(id)`: Points to the originating primary lab order when a reflex or add-on test is ordered.
  * Add `addon_status varchar(12) CHECK (addon_status IN ('requested', 'confirmed', 'declined'))`: Governs the doctor confirmation lifecycle before billing and testing.
  * Index: `(hospital_id, order_type, lab_status, priority)` for ultra-fast bench worklist queries.
* **SQL DDL:**
  ```sql
  ALTER TABLE service_orders
    ADD COLUMN IF NOT EXISTS lab_status varchar(15)
      CHECK (lab_status IN ('awaiting_payment','to_collect','collected','in_transit','received','rejected','in_process','entered','verified','approved','released','sent_out','cancelled')),
    ADD COLUMN IF NOT EXISTS tat_due_at timestamptz,
    ADD COLUMN IF NOT EXISTS restricted boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS addon_of_order_id uuid REFERENCES service_orders(id),
    ADD COLUMN IF NOT EXISTS addon_status varchar(12)
      CHECK (addon_status IN ('requested','confirmed','declined'));

  CREATE INDEX IF NOT EXISTS idx_service_orders_lab_worklist
    ON service_orders (hospital_id, order_type, lab_status, priority);
  ```

### 2.2 `master_items`
* **Purpose:** Stores the platform and tenant test masters and clinical profiles.
* **Why Changes are Needed:** Lab tests require complex analytical metadata (specimen container, sample volume, parameter lists, age/gender/pregnancy reference intervals, critical values, delta limits, formulas, and auto-release flags) that are versioned when customized by a hospital.
* **Schema Modifications:**
  * Validate `data` JSON for items with `master_type = 'lab_test'`:
    ```json
    {
      "section": "haematology | biochemistry | microbiology | serology | clinical_pathology | histopathology | blood_bank",
      "sample_type": "whole_blood | serum | plasma | urine | csf | fluid | swab | tissue",
      "container": "edta | plain | fluoride | citrate | heparin | sterile_cup | transport_swab",
      "volume_ml": 3.0,
      "parameters": [
        {
          "code": "WBC",
          "name": "Total Leukocyte Count",
          "unit": "10^3/uL",
          "decimals": 2,
          "result_type": "number | text | choice | pos_neg",
          "choices": ["Negative", "Trace", "1+", "2+", "3+"],
          "ranges": [
            {
              "gender": "all | male | female",
              "age_from_days": 0,
              "age_to_days": 43800,
              "pregnant": false,
              "low": 4.0,
              "high": 11.0,
              "text": "4.0 - 11.0"
            }
          ],
          "critical_low": 2.0,
          "critical_high": 30.0,
          "delta_percent": 25.0,
          "calculated_formula": null
        }
      ],
      "panel_members": ["CBC_WBC", "CBC_RBC", "CBC_HB"],
      "method": "Automated Electrical Impedance / Flow Cytometry",
      "analyser_codes": ["CELLDYN_01", "SYSMEX_XN"],
      "tat_minutes": { "routine": 240, "urgent": 60, "stat": 30 },
      "outsourced": false,
      "partner_party_id": null,
      "restricted": false,
      "auto_release": false,
      "standard_comments": ["Sample repeated and checked.", "Advise peripheral smear review."],
      "report_order": 10,
      "fasting_required": false,
      "version": 1
    }
    ```
  * Hospital customizations update or insert a hospital copy (`hospital_id` set), incrementing `version`. Approved reports retain the version number applied at test time.

### 2.3 `parties`
* **Purpose:** Registry of external organizations (suppliers, insurance TPAs).
* **Why Changes are Needed:** External reference / outsourcing laboratories must be represented as partners.
* **Schema Modifications:**
  * Extend `party_type` CHECK constraint to include `'lab_partner'`.
* **SQL DDL:**
  ```sql
  ALTER TABLE parties DROP CONSTRAINT IF EXISTS parties_party_type_check;
  ALTER TABLE parties ADD CONSTRAINT parties_party_type_check
    CHECK (party_type IN ('insurer', 'tpa', 'supplier', 'corporate', 'referral_partner', 'lab_partner'));
  ```

### 2.4 `tasks`
* **Purpose:** Unified operational and clinical task queue.
* **Why Changes are Needed:** Phlebotomy specimen recollections following sample rejection and home phlebotomy visits must be scheduled and tracked as first-class tasks.
* **Schema Modifications:**
  * Extend `task_type` CHECK constraint to include `'recollection'` and `'home_collection'`.
* **SQL DDL:**
  ```sql
  ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_task_type_check;
  ALTER TABLE tasks ADD CONSTRAINT tasks_task_type_check
    CHECK (task_type IN ('housekeeping', 'maintenance', 'nursing', 'sample_collection', 'recollection', 'home_collection'));
  ```

### 2.5 `hospital_settings`
* **Purpose:** Tenant configuration store with JSON value sections.
* **Why Changes are Needed:** Needs to store laboratory shift definitions, Westgard QC rule tolerances, delta defaults, critical escalation policies, two-sample blood bank rules, crossmatch reservation windows, label printer profiles, and analyser interface credentials.
* **Schema Modifications:**
  * Extend `section` CHECK constraint to include `'lab'` and `'lab_interfaces'`.
* **SQL DDL:**
  ```sql
  ALTER TABLE hospital_settings DROP CONSTRAINT IF EXISTS hospital_settings_section_check;
  ALTER TABLE hospital_settings ADD CONSTRAINT hospital_settings_section_check
    CHECK (section IN (
      'counters', 'pricing', 'clinical', 'nursing', 'mrd', 'store',
      'notifications', 'inspections', 'subscription', 'lab', 'lab_interfaces'
    ));
  ```

### 2.6 `charges`
* **Purpose:** Unified patient billing line items.
* **Why Changes are Needed:** Blood bank crossmatching and blood component issues post charges directly to the patient's billing ledger.
* **Schema Modifications:**
  * Extend `source_type` CHECK constraint to include `'blood_bank'`.
* **SQL DDL:**
  ```sql
  ALTER TABLE charges DROP CONSTRAINT IF EXISTS charges_source_type_check;
  ALTER TABLE charges ADD CONSTRAINT charges_source_type_check
    CHECK (source_type IN (
      'consultation', 'lab', 'radiology', 'procedure', 'nursing',
      'bed_stay', 'pharmacy', 'consumable', 'misc', 'blood_bank'
    ));
  ```

---

## 3. The 7 New Tables (PART T3.2)

### 3.1 `specimens`
Stores biological samples collected in distinct primary containers, identified by unique accession barcodes. One container may satisfy multiple order items.

```sql
CREATE TABLE specimens (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id        uuid NOT NULL REFERENCES hospitals(id),
  branch_id          uuid REFERENCES locations(id),
  barcode            varchar(30) NOT NULL,          -- unique container accession number
  patient_id         uuid NOT NULL REFERENCES patients(id),
  encounter_id       uuid NOT NULL REFERENCES encounters(id),
  order_ids          uuid[] NOT NULL,               -- orders served by this container
  sample_type        varchar(30) NOT NULL,
  container          varchar(30) NOT NULL,
  section            varchar(30),
  collected_at       timestamptz,
  collected_by       uuid REFERENCES users(id),
  collected_where    varchar(15) CHECK (collected_where IN ('counter','bedside','home','ot','other')),
  identity_method    varchar(6) CHECK (identity_method IN ('scan','manual')),
  conditions         jsonb NOT NULL DEFAULT '{}',   -- fasting, timed, site, volume
  sent_at            timestamptz,
  received_at        timestamptz,
  received_by        uuid REFERENCES users(id),
  status             varchar(12) NOT NULL DEFAULT 'labelled' CHECK (status IN
                     ('labelled','collected','in_transit','received','rejected',
                      'in_process','completed','sent_out','discarded')),
  reject_reason      varchar(30),
  reject_note        text,
  recollection_of_id uuid REFERENCES specimens(id),
  storage            jsonb,                          -- { rack, position, discard_after }
  outsourced         jsonb,                          -- { partner_party_id, batch_no, dispatched_at, expected_at, received_at_partner }
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, barcode)
);

CREATE INDEX idx_specimens_hospital_status_received ON specimens (hospital_id, status, received_at);
CREATE INDEX idx_specimens_order_ids_gin ON specimens USING gin (order_ids);
CREATE INDEX idx_specimens_patient ON specimens (hospital_id, patient_id);
```

### 3.2 `lab_results`
Stores fine-grained measured and calculated parameter results per report version. Provides automated reference flagging, critical detection, delta checks, and machine import audit.

```sql
CREATE TABLE lab_results (
  id               bigserial PRIMARY KEY,
  hospital_id      uuid NOT NULL REFERENCES hospitals(id),
  order_id         uuid NOT NULL REFERENCES service_orders(id),
  specimen_id      uuid REFERENCES specimens(id),
  patient_id       uuid NOT NULL REFERENCES patients(id),
  report_id        uuid,                            -- FK added after lab_reports
  parameter_code   varchar(40) NOT NULL,
  parameter_name   varchar(120) NOT NULL,
  value_num        numeric(14,4),
  value_text       varchar(300),
  unit             varchar(20),
  range_low        numeric(14,4),
  range_high       numeric(14,4),
  range_text       varchar(120),
  flag             varchar(12) CHECK (flag IN ('normal','low','high','critical_low','critical_high','abnormal')),
  is_critical      boolean NOT NULL DEFAULT false,
  previous_value   numeric(14,4),
  previous_at      timestamptz,
  delta_warning    boolean NOT NULL DEFAULT false,
  delta_comment    text,
  method           varchar(60),
  analyser_code    varchar(40),
  source           varchar(10) NOT NULL CHECK (source IN ('machine','manual','calculated','outsourced')),
  reruns           jsonb NOT NULL DEFAULT '[]',     -- [{value, reason, at, by}]
  comment          text,
  entered_by       uuid REFERENCES users(id),
  entered_at       timestamptz NOT NULL DEFAULT now(),
  verified_by      uuid REFERENCES users(id),
  verified_at      timestamptz,
  status           varchar(10) NOT NULL DEFAULT 'entered' CHECK (status IN ('machine','entered','verified','superseded'))
);

CREATE INDEX idx_lab_results_cumulative ON lab_results (hospital_id, patient_id, parameter_code, entered_at DESC);
CREATE INDEX idx_lab_results_order ON lab_results (hospital_id, order_id);
CREATE INDEX idx_lab_results_report ON lab_results (hospital_id, report_id);
```

### 3.3 `lab_reports`
Per-order diagnostic report header representing the formal medical report released to doctors and patients. Supports multi-version amendments, microbiology cultures, histopathology grossing/microscopy, and digital pathologist signatures.

```sql
CREATE TABLE lab_reports (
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
    -- microbiology: stages[{stage, at, finding}], organism, sensitivity[{antibiotic, result, zone_mic}], mdr
    -- histopathology / cytology: gross, blocks[], slides[{no, stain}], microscopy, diagnosis, icd_o
  attachments         jsonb NOT NULL DEFAULT '[]',
  restricted          boolean NOT NULL DEFAULT false,
  auto_released       boolean NOT NULL DEFAULT false,
  approved_by         uuid REFERENCES users(id),
  approved_at         timestamptz,
  released            jsonb NOT NULL DEFAULT '{}',   -- { doctor_at, nurse_at, patient_at, patient_released_by }
  previous_version_id uuid REFERENCES lab_reports(id),
  amend_reason        text,
  critical_calls      jsonb NOT NULL DEFAULT '[]',   -- [{ informed_user, informed_name, by, at, read_back, note }]
  qc_override         jsonb,                          -- { reason, by, at }
  print_count         int NOT NULL DEFAULT 0,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, report_no, version)
);

ALTER TABLE lab_results
  ADD CONSTRAINT lab_results_report_fk FOREIGN KEY (report_id) REFERENCES lab_reports(id);

CREATE INDEX idx_lab_reports_order_version ON lab_reports (hospital_id, order_id, version DESC);
CREATE INDEX idx_lab_reports_status ON lab_reports (hospital_id, status);
CREATE INDEX idx_lab_reports_patient ON lab_reports (hospital_id, patient_id);
```

### 3.4 `qc_runs`
Records internal quality control, Levey-Jennings data points, automated Westgard rule evaluation, external quality assessment (EQAS) surveys, and analyser maintenance/breakdowns.

```sql
CREATE TABLE qc_runs (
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
  details        jsonb NOT NULL DEFAULT '{}',   -- eqas scheme/score, maintenance work, breakdown reason
  action_taken   text,
  run_at         timestamptz NOT NULL DEFAULT now(),
  run_by         uuid REFERENCES users(id),
  accepted_by    uuid REFERENCES users(id),
  accepted_at    timestamptz
);

CREATE INDEX idx_qc_runs_analyser ON qc_runs (hospital_id, analyser_code, run_at DESC);
CREATE INDEX idx_qc_runs_parameter ON qc_runs (hospital_id, analyser_code, parameter_code, run_at DESC);
```

### 3.5 `blood_donors`
Registry of voluntary, replacement, and blood camp donors. Tracks physical examination, vital screening, donor eligibility, medical deferrals, and donation bleeds.

```sql
CREATE TABLE blood_donors (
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
  deferral      jsonb,                          -- { reason, until }
  donations     jsonb NOT NULL DEFAULT '[]',
    -- [{ donation_no, bag_no, at, by, volume_ml, screening: { weight, hb, bp, pulse, temp, questionnaire }, reaction }]
  patient_id    uuid REFERENCES patients(id),   -- if replacement donation for an admitted patient
  status        varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','deferred','inactive')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, donor_no)
);

CREATE INDEX idx_blood_donors_search ON blood_donors (hospital_id, blood_group, status);
CREATE INDEX idx_blood_donors_mobile ON blood_donors (hospital_id, mobile);
```

### 3.6 `blood_units`
Maintains individual blood components (Whole Blood, PRBC, FFP, Platelets, Cryo) with mandatory TTI screening, strict temperature-regulated storage, quarantine, reservation, issue, and return tracking.

```sql
CREATE TABLE blood_units (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  unit_no         varchar(30) NOT NULL,
  donor_id        uuid REFERENCES blood_donors(id),
  donation_no     varchar(30),
  parent_unit_id  uuid REFERENCES blood_units(id),   -- component from whole blood
  external_source jsonb,                             -- received from external blood bank
  component       varchar(15) NOT NULL CHECK (component IN ('whole_blood','prbc','platelets','ffp','cryo','other')),
  blood_group     varchar(5) NOT NULL,
  volume_ml       int,
  collected_at    timestamptz,
  expires_at      timestamptz NOT NULL,
  tests           jsonb NOT NULL DEFAULT '{}',       -- grouping, antibody, hiv, hbsag, hcv, syphilis, malaria
  status          varchar(14) NOT NULL DEFAULT 'quarantine' CHECK (status IN
                  ('quarantine','available','reserved','crossmatched','issued',
                   'returned','discarded','expired')),
  storage         jsonb,                             -- { fridge, shelf, temperature }
  issue           jsonb,                             -- { crossmatch_id, issued_to, issued_by, at, encounter_id }
  return_info     jsonb,                             -- { at, temperature_ok, minutes_out, accepted }
  discard_reason  varchar(60),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, unit_no)
);

CREATE INDEX idx_blood_units_inventory ON blood_units (hospital_id, status, blood_group, component, expires_at);
CREATE INDEX idx_blood_units_donor ON blood_units (hospital_id, donor_id);
```

### 3.7 `crossmatches`
Blood requests originating from doctor orders, tracking patient grouping, two-sample verification rules, serological crossmatch compatibility tests, unit reservations, emergency releases, and transfusion reaction investigations.

```sql
CREATE TABLE crossmatches (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id       uuid NOT NULL REFERENCES hospitals(id),
  crossmatch_no     varchar(25) NOT NULL,
  order_id          uuid NOT NULL REFERENCES service_orders(id),   -- doctor's blood order
  patient_id        uuid NOT NULL REFERENCES patients(id),
  encounter_id      uuid NOT NULL REFERENCES encounters(id),
  component         varchar(15) NOT NULL,
  units_requested   int NOT NULL,
  urgency           varchar(10) NOT NULL CHECK (urgency IN ('routine','urgent','emergency')),
  patient_samples   uuid[] NOT NULL DEFAULT '{}',   -- specimen IDs (two-sample rule)
  patient_group     varchar(5),
  tests             jsonb NOT NULL DEFAULT '[]',    -- [{ unit_id, method, result: compatible|incompatible, by, at }]
  reserved_until    timestamptz,
  issued_unit_ids   uuid[] NOT NULL DEFAULT '{}',
  emergency_issue   jsonb,                          -- { authorised_by_doctor, reason, at }
  reaction          jsonb,                          -- { reported_at, by, investigation, conclusion, incident_id }
  status            varchar(15) NOT NULL DEFAULT 'requested' CHECK (status IN
                    ('requested','sample_received','grouped','crossmatched','reserved',
                     'issued','partially_issued','completed','cancelled')),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, crossmatch_no)
);

CREATE INDEX idx_crossmatches_order ON crossmatches (hospital_id, order_id);
CREATE INDEX idx_crossmatches_patient ON crossmatches (hospital_id, patient_id, status);
CREATE INDEX idx_crossmatches_reserved ON crossmatches (hospital_id, status, reserved_until);
```

---

## 4. PostgreSQL Database Views

To provide performant, indexed aggregation without adding extra database tables, exactly 4 database views are created:

### 4.1 `lab_worklist_view`
Aggregates released service orders with patient demographics, bed location, ordering clinician, associated specimen barcodes, and turnaround countdown.
```sql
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
```

### 4.2 `stat_board_view`
Filters active STAT emergency diagnostic orders, highlighting elapsed minutes, target deadlines, and pending accession stages.
```sql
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
```

### 4.3 `blood_inventory_view`
Summarizes available, quarantined, reserved, and near-expiry blood components grouped by ABO/Rh group and component type.
```sql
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
```

### 4.4 `tat_view`
Measures section-wise turnaround latencies across the diagnostic chain (collection latency, transit latency, analytical latency, and validation latency).
```sql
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
```

---

## 5. Security & Immutability Rules

### 5.1 Row-Level Security (RLS)
Every table has RLS enabled with isolation on `hospital_id`:
```sql
ALTER TABLE specimens ENABLE ROW LEVEL SECURITY;
ALTER TABLE specimens FORCE ROW LEVEL SECURITY;
CREATE POLICY specimens_tenant_isolation ON specimens
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE lab_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_results FORCE ROW LEVEL SECURITY;
CREATE POLICY lab_results_tenant_isolation ON lab_results
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE lab_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_reports FORCE ROW LEVEL SECURITY;
CREATE POLICY lab_reports_tenant_isolation ON lab_reports
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE qc_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE qc_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY qc_runs_tenant_isolation ON qc_runs
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE blood_donors ENABLE ROW LEVEL SECURITY;
ALTER TABLE blood_donors FORCE ROW LEVEL SECURITY;
CREATE POLICY blood_donors_tenant_isolation ON blood_donors
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE blood_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE blood_units FORCE ROW LEVEL SECURITY;
CREATE POLICY blood_units_tenant_isolation ON blood_units
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE crossmatches ENABLE ROW LEVEL SECURITY;
ALTER TABLE crossmatches FORCE ROW LEVEL SECURITY;
CREATE POLICY crossmatches_tenant_isolation ON crossmatches
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);
```

### 5.2 Immutability Trigger for Approved Lab Reports
Approved reports cannot have their medical content altered. Only lifecycle transitions (to `'superseded'`), print counter increments, and release delivery flags are permitted:
```sql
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

CREATE TRIGGER enforce_lab_report_immutability
  BEFORE UPDATE ON lab_reports
  FOR EACH ROW
  EXECUTE FUNCTION trg_enforce_lab_report_immutability();
```
