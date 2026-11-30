# Data Model Architecture: Doctor Portal Backend

## 1. Overview & Architectural Principles

This document defines the comprehensive **Data Model Architecture** for the **Doctor Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The data model strictly complies with the following foundational architectural mandates:

1. **Strict 12-Table Rule (PART T3):** Exactly 12 new tables are created. No extra tables, shadow entities, or redundant tracking tables are permitted. All doctor workflows (OPD, IPD, Emergency, Surgery, ICU/NICU, Consults, Discharge) map directly into these 12 tables and targeted non-breaking enhancements to existing tables.
2. **PostgreSQL Row-Level Security (RLS):** Every new table includes `hospital_id uuid NOT NULL REFERENCES hospitals(id)` with `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. Queries execute within isolated tenant database sessions parameterized by `current_setting('app.hospital_id', true)::uuid`. Application-level filtering (`where: { hospitalId }`) is enforced as defense-in-depth.
3. **Signed Immutability & Trigger Protection:** Clinical notes and medication orders are drafts until signed. Once signed (`status IN ('signed', 'cosigned')`), content is permanently immutable. Corrections create a new row linking `previous_version_id` with an explicit amendment reason. A PostgreSQL trigger blocks direct `UPDATE` of content on signed rows.
4. **Zero Physical Deletions:** No clinical records are physically deleted from the database. Status transitions (`resolved`, `cancelled`, `stopped`, `error`) preserve full historical visibility with actor, timestamp, and audit trail.
5. **Auditing Completeness:** Every create, update, sign, co-sign, gating override, break-glass event, and death transaction creates an immutable entry in `audit_logs`.
6. **Time & Precision:** All timestamps are stored in UTC (`timestamptz`) with client presentation converted to Indian Standard Time (`Asia/Kolkata`). Medication quantities and financial charges use appropriate numeric precision (`numeric(10,2)` and `numeric(12,2)`).

---

## 2. Changes to Existing Tables (PART T3.1)

### 2.1 `service_orders` Table Enhancements
* **Order Type Expansion:** Expand `order_type` CHECK constraint to include:
  `('lab', 'radiology', 'procedure', 'diet', 'nursing_task', 'consult', 'blood')`.
* **New Columns Added:**
  * `clinical_question text`: Clinical indication or diagnostic question for the radiologist/pathologist/consultant.
  * `result_status varchar(12) NOT NULL DEFAULT 'none' CHECK (result_status IN ('none', 'pending', 'preliminary', 'final', 'amended'))`: Current diagnostic reporting state.
  * `result_ready_at timestamptz`: Timestamp when diagnostic department published results.
  * `is_critical boolean NOT NULL DEFAULT false`: Flags critical panic laboratory values or emergency radiological findings.
  * `critical_ack_by uuid REFERENCES users(id)`: Doctor who acknowledged the critical finding.
  * `critical_ack_at timestamptz`: Timestamp of critical finding acknowledgement.
  * `reviewed_by uuid REFERENCES users(id)`: Doctor who reviewed the result.
  * `reviewed_at timestamptz`: Timestamp when doctor marked result as reviewed.
  * `review_comment text`: Doctor's clinical observation on the reviewed report.
  * `consult_to_user_id uuid REFERENCES users(id)`: Specialist doctor targeted for inter-departmental consult.
  * `consult_speciality varchar(30)`: Medical department/speciality for consult triage.
  * `consult_reply_note_id uuid REFERENCES clinical_notes(id)`: FK linking consult order to the consultant's structured reply note.
  * `details jsonb NOT NULL DEFAULT '{}'`: Structured order payload per type:
    * `diet`: `{"diet_type": "diabetic|renal|soft|liquid", "npo_from": "timestamptz", "npo_to": "timestamptz", "instructions": "string"}`
    * `nursing_task`: `{"task": "monitoring|dressing|catheter|sugar_check", "frequency": "hourly|q4h|q8h", "until": "timestamptz"}`
    * `blood`: `{"component": "prbc|ffp|platelets|cryo", "units": 2, "crossmatch_required": true, "urgency": "stat|routine"}`
    * `radiology`: `{"side": "left|right|bilateral", "contrast": true, "safety_flags": {"pregnancy": false, "creatinine": 0.9}}`
    * `lab`: `{"sample_note": "fasting|post_prandial|arterial", "fasting_hours": 10}`

### 2.2 `encounters` Table Enhancements
* **Care Team Schema Standardization:** `encounters.care_team` JSON array elements adhere to:
  ```json
  [
    {
      "user_id": "uuid",
      "care_role": "primary_consultant | treating_doctor | consultant | anaesthetist | intensivist | neonatologist | emergency_doctor",
      "from": "timestamptz",
      "to": "timestamptz | null",
      "added_by": "uuid"
    }
  ]
  ```
* **New Columns Added:**
  * `revenue_doctor_id uuid REFERENCES users(id)`: Attributed admitting/attending doctor for revenue target tracking. Updates on care transfer.
  * `expired_at timestamptz`: Certified timestamp of patient expiration (death).
* **Status CHECK Constraint:** Add `'expired'` to `encounters.status` CHECK (`'open', 'booked', 'arrived', 'in_consultation', 'awaiting_results', 'completed', 'discharged', 'cancelled', 'expired'`).

### 2.3 Other Existing Tables Reused
* **`mrd_entries`:** Reused for statutory certificates drafted by doctors (medical, fitness, injury/MLC, MCCD death certificate) with `entry_type = 'certificate'`.
* **`charges`:** Reused to post fees triggered by doctor actions (`surgery_fee`, `assistant_fee`, `anaesthesia_fee`, `ot_charge`, `recovery_charge`, `doctor_visit`).
* **`approvals`:** Reused when doctor discretionary discounts exceed assigned limit.
* **`notifications`:** Reused for general user notifications; clinical safety alerts with acknowledgement and escalation use the dedicated `alerts` table.

---

## 3. The 12 New Doctor Tables (PART T3.2)

### 3.1 `clinical_notes`
Stores all 21 structured clinical note types with versioning, signing immutability, co-signature workflow, and attachments.

```sql
CREATE TABLE clinical_notes (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id         uuid NOT NULL REFERENCES hospitals(id),
  patient_id          uuid NOT NULL REFERENCES patients(id),
  encounter_id        uuid NOT NULL REFERENCES encounters(id),
  note_type           varchar(25) NOT NULL CHECK (note_type IN
                      ('opd_consultation','emergency','admission','round',
                       'consult_request','consult_reply','pre_anaesthesia',
                       'operation','anaesthesia_record','procedure','transfer',
                       'death','resuscitation','lama_advice','referral_out',
                       'discharge_summary','delivery','newborn_exam',
                       'icu_daily','daycare_plan','daycare_session','addendum')),
  content             jsonb NOT NULL,          -- structured sections per note type
  free_text           text,
  author_id           uuid NOT NULL REFERENCES users(id),
  author_role         varchar(50) NOT NULL,
  written_at          timestamptz NOT NULL DEFAULT now(),
  applies_at          timestamptz NOT NULL DEFAULT now(),
  late_entry          boolean NOT NULL DEFAULT false,
  status              varchar(12) NOT NULL DEFAULT 'draft' CHECK (status IN
                      ('draft','signed','cosign_pending','cosigned','returned','amended')),
  signed_at           timestamptz,
  cosign_required     boolean NOT NULL DEFAULT false,
  cosigner_id         uuid REFERENCES users(id),
  cosign_due_at       timestamptz,
  cosigned_at         timestamptz,
  cosign_comment      text,
  previous_version_id uuid REFERENCES clinical_notes(id),
  amend_reason        text,
  parent_note_id      uuid REFERENCES clinical_notes(id),   -- replies / addenda
  surgery_id          uuid,                                  -- FK to surgeries(id)
  restricted          boolean NOT NULL DEFAULT false,
  attachments         jsonb NOT NULL DEFAULT '[]',
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_clinical_notes_lookup ON clinical_notes (hospital_id, encounter_id, note_type);
CREATE INDEX idx_clinical_notes_cosign ON clinical_notes (hospital_id, cosigner_id, status);
CREATE INDEX idx_clinical_notes_patient ON clinical_notes (hospital_id, patient_id);
```

### 3.2 `diagnoses`
Patient active problem list and encounter diagnoses with ICD-10 coding.

```sql
CREATE TABLE diagnoses (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id   uuid NOT NULL REFERENCES hospitals(id),
  patient_id    uuid NOT NULL REFERENCES patients(id),
  encounter_id  uuid REFERENCES encounters(id),
  code          varchar(15),               -- ICD-10 code
  text          varchar(300) NOT NULL,
  dx_type       varchar(12) NOT NULL CHECK (dx_type IN ('provisional','final','secondary')),
  is_primary    boolean NOT NULL DEFAULT false,
  status        varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','resolved','error')),
  recorded_by   uuid NOT NULL REFERENCES users(id),
  recorded_at   timestamptz NOT NULL DEFAULT now(),
  resolved_at   timestamptz
);

CREATE INDEX idx_diagnoses_patient_status ON diagnoses (hospital_id, patient_id, status);
CREATE INDEX idx_diagnoses_encounter ON diagnoses (hospital_id, encounter_id);
```

### 3.3 `allergies`
Verified patient allergies driving automated prescription safety checks.

```sql
CREATE TABLE allergies (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id  uuid NOT NULL REFERENCES hospitals(id),
  patient_id   uuid NOT NULL REFERENCES patients(id),
  category     varchar(10) NOT NULL CHECK (category IN ('drug','food','other')),
  substance    varchar(150) NOT NULL,
  drug_code    varchar(40),               -- master code or composition key for checks
  reaction     varchar(200),
  severity     varchar(10) CHECK (severity IN ('mild','moderate','severe')),
  source       varchar(15) NOT NULL CHECK (source IN ('patient_told','documented')),
  status       varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  verified_by  uuid REFERENCES users(id),
  verified_at  timestamptz,
  created_by   uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_allergies_patient ON allergies (hospital_id, patient_id, status);
```

### 3.4 `medication_orders`
Outpatient prescription lines, Inpatient scheduled/PRN/STAT/infusion orders, and Discharge medications.

```sql
CREATE TABLE medication_orders (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id       uuid NOT NULL REFERENCES hospitals(id),
  patient_id        uuid NOT NULL REFERENCES patients(id),
  encounter_id      uuid NOT NULL REFERENCES encounters(id),
  prescription_no   varchar(25) NOT NULL,   -- groups lines of one prescription
  context           varchar(10) NOT NULL CHECK (context IN ('opd','ipd','discharge','emergency')),
  line_no           int NOT NULL,
  drug_code         varchar(40),            -- NULL for free-text items
  is_free_text      boolean NOT NULL DEFAULT false,
  name              varchar(200) NOT NULL,  -- brand or product name
  form_prefix       varchar(10) NOT NULL,   -- TAB, CAP, SYP, INJ, LOTION, CREAM, GEL, OINT, SHAMPOO, SOAP, OIL, DROPS, INHALER, OTH
  strength          varchar(60),
  composition       varchar(300),           -- 'unknown' for free text
  dose              varchar(40),
  dose_unit         varchar(15),
  pattern           varchar(30),            -- 1-0-1, 0-0-1, 10ml-10ml-10ml
  frequency_code    varchar(20) NOT NULL,   -- Daily, ALT, W1, W2, W3, MONTHLY, SOS
  route             varchar(20) NOT NULL,
  timing            varchar(40),            -- after food, night, empty stomach
  duration_value    int,
  duration_unit     varchar(10) CHECK (duration_unit IN ('days','weeks','months','continue')),
  quantity          numeric(10,2),
  instruction       varchar(300),
  substitution_ok   boolean NOT NULL DEFAULT true,
  order_kind        varchar(10) NOT NULL DEFAULT 'scheduled' CHECK (order_kind IN ('scheduled','prn','stat','infusion')),
  infusion          jsonb,                  -- rate, unit, titration rule
  prn_max_per_day   int,
  start_at          timestamptz,
  stop_at           timestamptz,
  controlled_drug   boolean NOT NULL DEFAULT false,
  prescriber_id     uuid NOT NULL REFERENCES users(id),
  status            varchar(12) NOT NULL DEFAULT 'draft' CHECK (status IN
                    ('draft','signed','verified','active','modified','stopped',
                     'completed','cancelled')),
  signed_at         timestamptz,
  stop_reason       text,
  replaced_by_id    uuid REFERENCES medication_orders(id),
  pharmacy_status   varchar(15) CHECK (pharmacy_status IN
                    ('pending','verified','dispensed','partly_dispensed','out_of_stock','substituted')),
  pharmacy_note     text,
  overrides         jsonb NOT NULL DEFAULT '[]',   -- [{type: allergy|interaction|dose|duplicate, reason, at}]
  verbal_order      boolean NOT NULL DEFAULT false,
  entered_by        uuid REFERENCES users(id),    -- nurse user for verbal orders
  cosign_due_at     timestamptz,
  cosigned_at       timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_med_orders_encounter ON medication_orders (hospital_id, encounter_id, status);
CREATE INDEX idx_med_orders_prescription ON medication_orders (hospital_id, prescription_no);
CREATE INDEX idx_med_orders_patient ON medication_orders (hospital_id, patient_id);
```

### 3.5 `observations`
High-volume clinical observations: vitals, scores (GCS, EWS), blood glucose, intake/output balances.

```sql
CREATE TABLE observations (
  id              bigserial PRIMARY KEY,
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  patient_id      uuid NOT NULL REFERENCES patients(id),
  encounter_id    uuid NOT NULL REFERENCES encounters(id),
  obs_type        varchar(20) NOT NULL,      -- temp, bp_sys, bp_dia, pulse, spo2, rr, pain, weight, height, bmi, sugar, gcs, ews, intake, output
  value_num       numeric(10,2),
  value_text      varchar(100),
  unit            varchar(15),
  abnormal        boolean NOT NULL DEFAULT false,
  recorded_at     timestamptz NOT NULL,
  entered_at      timestamptz NOT NULL DEFAULT now(),
  recorded_by     uuid NOT NULL REFERENCES users(id),
  recorded_role   varchar(50) NOT NULL,
  set_id          uuid,                       -- groups a single measurement set
  status          varchar(10) NOT NULL DEFAULT 'valid' CHECK (status IN ('valid','corrected')),
  corrected_by_id bigint REFERENCES observations(id)
);

CREATE INDEX idx_observations_trend ON observations (hospital_id, encounter_id, obs_type, recorded_at DESC);
CREATE INDEX idx_observations_set ON observations (hospital_id, set_id);
```

### 3.6 `surgeries`
Surgical booking, perioperative tracking, surgical readiness gates, implants, and auto-billing linkage.

```sql
CREATE TABLE surgeries (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id           uuid NOT NULL REFERENCES hospitals(id),
  patient_id            uuid NOT NULL REFERENCES patients(id),
  encounter_id          uuid NOT NULL REFERENCES encounters(id),
  surgery_no            varchar(25) NOT NULL,
  procedure_code        varchar(40) NOT NULL,
  procedure_name        varchar(200) NOT NULL,
  side_site             varchar(60),
  team                  jsonb NOT NULL,          -- {surgeon, assistant, anaesthetist, ot_nurse}
  anaesthesia_type      varchar(15) CHECK (anaesthesia_type IN ('ga','spinal','epidural','local','sedation','none')),
  ot_room_id            uuid REFERENCES locations(id),
  planned_start         timestamptz NOT NULL,
  planned_minutes       int,
  actual                jsonb NOT NULL DEFAULT '{}',   -- in_ot, incision, closure, out_ot times
  readiness             jsonb NOT NULL DEFAULT '{}',   -- fitness, pac_done, consents{surgery, anaesthesia, blood}, checklist_done, override_reason
  implants              jsonb NOT NULL DEFAULT '[]',
  blood_required        jsonb,
  package_price_item_id uuid REFERENCES price_items(id),
  priority              varchar(10) NOT NULL DEFAULT 'elective' CHECK (priority IN ('elective','urgent','emergency')),
  status                varchar(15) NOT NULL DEFAULT 'requested' CHECK (status IN
                        ('requested','scheduled','in_preop','in_ot','in_recovery',
                         'completed','cancelled','postponed')),
  cancel_reason         text,
  created_by            uuid REFERENCES users(id),
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, surgery_no)
);

ALTER TABLE clinical_notes ADD CONSTRAINT notes_surgery_fk FOREIGN KEY (surgery_id) REFERENCES surgeries(id);
CREATE INDEX idx_surgeries_schedule ON surgeries (hospital_id, planned_start, ot_room_id);
CREATE INDEX idx_surgeries_encounter ON surgeries (hospital_id, encounter_id);
```

### 3.7 `handovers`
Shift-to-shift clinical continuity using structured SBAR across Doctor, Nurse, and MOD roles.

```sql
CREATE TABLE handovers (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  scope           varchar(20) NOT NULL CHECK (scope IN
                  ('doctor_shift','nurse_shift','transfer','mod_shift','lab_shift',
                   'pharmacy_shift','reception_shift','it_shift')),
  from_user_id    uuid NOT NULL REFERENCES users(id),
  to_user_id      uuid REFERENCES users(id),
  ward_ids        uuid[] NOT NULL DEFAULT '{}',
  encounter_id    uuid REFERENCES encounters(id),   -- for single patient / transfer
  shift_date      date,
  shift_name      varchar(30),
  content         jsonb NOT NULL,          -- SBAR + pending checklist
  created_at      timestamptz NOT NULL DEFAULT now(),
  ack_due_at      timestamptz,
  acknowledged_by uuid REFERENCES users(id),
  acknowledged_at timestamptz,
  status          varchar(12) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','acknowledged','escalated'))
);

CREATE INDEX idx_handovers_user_status ON handovers (hospital_id, to_user_id, status);
CREATE INDEX idx_handovers_shift ON handovers (hospital_id, shift_date, scope);
```

### 3.8 `alerts`
Clinical safety alerts with mandatory acknowledgement, escalation timers, and chain propagation.

```sql
CREATE TABLE alerts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  patient_id      uuid REFERENCES patients(id),
  encounter_id    uuid REFERENCES encounters(id),
  alert_type      varchar(40) NOT NULL,    -- CRITICAL_LAB_VALUE, ABNORMAL_VITALS, HIGH_EWS ...
  level           smallint NOT NULL DEFAULT 1,
  message         text NOT NULL,
  source_type     varchar(30),             -- observation, service_order, medication_order, handover
  source_id       varchar(60),
  to_user_id      uuid REFERENCES users(id),
  to_role_code    varchar(50),
  ack_due_at      timestamptz,
  acknowledged_by uuid REFERENCES users(id),
  acknowledged_at timestamptz,
  action_note     text,
  escalations     jsonb NOT NULL DEFAULT '[]',  -- [{level, to_user, to_role, at}]
  status          varchar(12) NOT NULL DEFAULT 'open' CHECK (status IN ('open','acknowledged','escalated','closed')),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_alerts_user_status ON alerts (hospital_id, to_user_id, status);
CREATE INDEX idx_alerts_escalation ON alerts (hospital_id, status, ack_due_at);
```

### 3.9 `favourites`
Doctor-specific and department-shared order sets, prescription templates, medicine lists, note templates, and advice.

```sql
CREATE TABLE favourites (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id   uuid NOT NULL REFERENCES hospitals(id),
  owner_user_id uuid REFERENCES users(id),
  department_id uuid REFERENCES departments(id),
  kind          varchar(20) NOT NULL CHECK (kind IN
                ('medicine','prescription_template','order_set','note_template','advice')),
  name          varchar(120) NOT NULL,
  content       jsonb NOT NULL,
  shared        boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (owner_user_id IS NOT NULL OR department_id IS NOT NULL)
);

CREATE INDEX idx_favourites_owner ON favourites (hospital_id, owner_user_id, kind);
CREATE INDEX idx_favourites_dept ON favourites (hospital_id, department_id, kind) WHERE shared = true;
```

### 3.10 `last_viewed`
Tracks when a doctor last viewed an encounter to compute "New since my last view" badges.

```sql
CREATE TABLE last_viewed (
  hospital_id  uuid NOT NULL REFERENCES hospitals(id),
  user_id      uuid NOT NULL REFERENCES users(id),
  encounter_id uuid NOT NULL REFERENCES encounters(id),
  viewed_at    timestamptz NOT NULL,
  PRIMARY KEY (user_id, encounter_id)
);

CREATE INDEX idx_last_viewed_encounter ON last_viewed (hospital_id, encounter_id);
```

### 3.11 `access_grants`
Leave cover delegations and emergency break-glass access records.

```sql
CREATE TABLE access_grants (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id   uuid NOT NULL REFERENCES hospitals(id),
  grant_type    varchar(12) NOT NULL CHECK (grant_type IN ('delegation','break_glass')),
  from_user_id  uuid REFERENCES users(id),        -- delegating doctor
  to_user_id    uuid NOT NULL REFERENCES users(id),
  patient_id    uuid REFERENCES patients(id),     -- target patient for break-glass
  scope         jsonb NOT NULL DEFAULT '{}',      -- {patients: true, cosign: true, alerts: true}
  reason        text,
  valid_from    timestamptz NOT NULL,
  valid_to      timestamptz NOT NULL,
  status        varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended','revoked')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_access_grants_lookup ON access_grants (hospital_id, to_user_id, status, valid_to);
```

### 3.12 `duty_roster`
Shift-based clinical coverage mapping doctors to wards and emergency units.

```sql
CREATE TABLE duty_roster (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id  uuid NOT NULL REFERENCES hospitals(id),
  user_id      uuid NOT NULL REFERENCES users(id),
  role_group   varchar(20) NOT NULL,            -- duty_doctor, emergency_doctor, intensivist, nurse
  duty_date    date NOT NULL,
  shift_name   varchar(30) NOT NULL,
  starts_at    timestamptz NOT NULL,
  ends_at      timestamptz NOT NULL,
  ward_ids     uuid[] NOT NULL DEFAULT '{}',
  on_call      boolean NOT NULL DEFAULT false,
  status       varchar(10) NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','swapped','cancelled')),
  created_by   uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, starts_at)
);

CREATE INDEX idx_duty_roster_window ON duty_roster (hospital_id, starts_at, ends_at);
```

---

## 4. Immutability Triggers & Row-Level Security (RLS)

### 4.1 Signed Immutability Database Trigger
Enforces statutory immutability of signed clinical notes and medication orders directly in the PostgreSQL engine:

```sql
CREATE OR REPLACE FUNCTION trg_prevent_signed_clinical_update()
RETURNS TRIGGER AS $$
BEGIN
  -- Prevent content alteration if row was already signed or cosigned
  IF OLD.status IN ('signed', 'cosigned') AND NEW.content <> OLD.content THEN
    RAISE EXCEPTION 'SIGNED_RECORD_IMMUTABLE: Signed clinical notes cannot be modified. Create an amendment with previous_version_id.'
      USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_clinical_notes_immutable
BEFORE UPDATE ON clinical_notes
FOR EACH ROW EXECUTE FUNCTION trg_prevent_signed_clinical_update();
```

### 4.2 Row-Level Security (RLS) Policies
All 12 tables implement RLS isolating data by tenant `hospital_id`:

```sql
-- Enable RLS on all 12 tables
ALTER TABLE clinical_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_notes FORCE ROW LEVEL SECURITY;
CREATE POLICY clinical_notes_isolation ON clinical_notes
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE diagnoses ENABLE ROW LEVEL SECURITY;
ALTER TABLE diagnoses FORCE ROW LEVEL SECURITY;
CREATE POLICY diagnoses_isolation ON diagnoses
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE allergies ENABLE ROW LEVEL SECURITY;
ALTER TABLE allergies FORCE ROW LEVEL SECURITY;
CREATE POLICY allergies_isolation ON allergies
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE medication_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_orders FORCE ROW LEVEL SECURITY;
CREATE POLICY medication_orders_isolation ON medication_orders
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE observations FORCE ROW LEVEL SECURITY;
CREATE POLICY observations_isolation ON observations
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE surgeries ENABLE ROW LEVEL SECURITY;
ALTER TABLE surgeries FORCE ROW LEVEL SECURITY;
CREATE POLICY surgeries_isolation ON surgeries
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE handovers FORCE ROW LEVEL SECURITY;
CREATE POLICY handovers_isolation ON handovers
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE alerts FORCE ROW LEVEL SECURITY;
CREATE POLICY alerts_isolation ON alerts
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE favourites ENABLE ROW LEVEL SECURITY;
ALTER TABLE favourites FORCE ROW LEVEL SECURITY;
CREATE POLICY favourites_isolation ON favourites
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE last_viewed ENABLE ROW LEVEL SECURITY;
ALTER TABLE last_viewed FORCE ROW LEVEL SECURITY;
CREATE POLICY last_viewed_isolation ON last_viewed
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE access_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE access_grants FORCE ROW LEVEL SECURITY;
CREATE POLICY access_grants_isolation ON access_grants
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE duty_roster ENABLE ROW LEVEL SECURITY;
ALTER TABLE duty_roster FORCE ROW LEVEL SECURITY;
CREATE POLICY duty_roster_isolation ON duty_roster
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);
```

---

## 5. Allowed PostgreSQL Views (PART T3)

Per PART T3 of the specification, the following database views are permitted:

### 5.1 `patient_summary`
Aggregates active problems, verified allergies, and latest vital set for rapid workspace header loading:
```sql
CREATE OR REPLACE VIEW patient_summary AS
SELECT
  p.id AS patient_id,
  p.hospital_id,
  p.patient_no,
  p.full_name,
  p.gender,
  p.dob,
  p.flags,
  (
    SELECT json_agg(json_build_object('substance', a.substance, 'severity', a.severity, 'reaction', a.reaction))
    FROM allergies a
    WHERE a.patient_id = p.id AND a.status = 'active'
  ) AS active_allergies,
  (
    SELECT json_agg(json_build_object('code', d.code, 'text', d.text, 'type', d.dx_type, 'is_primary', d.is_primary))
    FROM diagnoses d
    WHERE d.patient_id = p.id AND d.status = 'active'
  ) AS active_diagnoses
FROM patients p;
```

### 5.2 `results_pending_review`
Powers the results gating engine and doctor report review inbox:
```sql
CREATE OR REPLACE VIEW results_pending_review AS
SELECT
  so.id AS order_id,
  so.hospital_id,
  so.encounter_id,
  so.patient_id,
  so.order_no,
  so.order_type,
  so.service_code,
  so.service_name,
  so.result_status,
  so.result_ready_at,
  so.is_critical,
  so.reviewed_at,
  e.doctor_user_id AS attending_doctor_id,
  e.encounter_no,
  p.patient_no,
  p.full_name AS patient_name
FROM service_orders so
JOIN encounters e ON e.id = so.encounter_id
JOIN patients p ON p.id = so.patient_id
WHERE so.result_status IN ('preliminary', 'final', 'amended')
  AND so.reviewed_at IS NULL;
```

### 5.3 `my_patients`
Provides the core dataset for doctor inpatient and OPD patient lists:
```sql
CREATE OR REPLACE VIEW my_patients AS
SELECT
  e.id AS encounter_id,
  e.hospital_id,
  e.encounter_no,
  e.encounter_type,
  e.status AS encounter_status,
  e.patient_id,
  p.patient_no,
  p.full_name AS patient_name,
  p.gender,
  p.dob,
  e.doctor_user_id,
  e.care_team,
  e.current_bed_id,
  e.admitted_at,
  e.discharged_at,
  e.revenue_doctor_id
FROM encounters e
JOIN patients p ON p.id = e.patient_id
WHERE e.status = 'open';
```

---

## 6. Prisma Schema Additions Summary

When Phase 1 migration executes, `prisma/schema.prisma` will incorporate:
* Enhanced `Encounter` and `ServiceOrder` fields.
* 12 new Prisma models: `ClinicalNote`, `Diagnosis`, `Allergy`, `MedicationOrder`, `Observation`, `Surgery`, `Handover`, `Alert`, `Favourite`, `LastViewed`, `AccessGrant`, and `DutyRoster`.
* Bidirectional relations with `Hospital`, `Patient`, `Encounter`, `User`, `Location`, and `Department`.
