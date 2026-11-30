# Data Model Architecture: Radiology Portal Backend

## 1. Overview & Architectural Principles

This document defines the comprehensive **Data Model Architecture** for the **Radiology Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The data model strictly complies with the following foundational architectural mandates:

1. **Strict 4-New-Table Rule (PART T3.2):** Exactly 4 new tables are created:
   * `imaging_studies`
   * `radiology_reports`
   * `obstetric_forms`
   * `staff_dose_records`
   No other tables, shadow entities, or redundant tracking tables are permitted. All imaging worklists, slot scheduling, safety checks, scan metrics, image links, reporting versions, critical call logs, PC-PNDT Form F compliance, radiation badge doses, teleradiology records, and consumables map directly into these 4 tables and targeted non-breaking enhancements to existing tables.
2. **PostgreSQL Row-Level Security (RLS):** Every new table includes `hospital_id uuid NOT NULL REFERENCES hospitals(id)` with `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. Queries execute within isolated tenant database sessions parameterized by `current_setting('app.hospital_id', true)::uuid`. Application-level filtering (`where: { hospitalId }`) is enforced as defense-in-depth.
3. **Double-Booking Prevention with `btree_gist` Exclusion:** Machine slots are protected against concurrent double-booking at the PostgreSQL engine level using a GiST exclusion constraint:
   ```sql
   ALTER TABLE imaging_studies ADD CONSTRAINT no_slot_overlap
     EXCLUDE USING gist (room_id WITH =, machine_code WITH =,
       tstzrange(scheduled_start, scheduled_end) WITH &&)
     WHERE (status IN ('scheduled','checked_in','in_progress') AND scheduled_start IS NOT NULL);
   ```
4. **Report Immutability & Multi-Version Reporting:**
   * Signed and superseded `radiology_reports` are immutable.
   * A PostgreSQL trigger blocks modifications to signed reports (except appending to `addenda`, updating release flags, and incrementing `print_count`).
   * Corrections and amendments create a new report version (`version + 1`) linking back via `previous_version_id`. The old version transitions to `'superseded'` upon signing of the amendment and remains permanently readable for historical clinical audits.
5. **Strict Statutory PC-PNDT Foetal Sex Concealment:**
   * No column or JSON key for foetal sex exists anywhere in the database schema or JSON schemas.
   * Service and database layers reject any JSON payload or free-text field matching statutory prohibited keywords.
6. **Zero Physical Deletions:** No imaging studies, reports, PC-PNDT declarations, or dose records are physically deleted from the database. Cancellations and no-shows use explicit status transitions with mandatory reasons.
7. **Complete Auditing:** Every accession, safety hold/clearance, scan start/end, image receipt, report draft/sign/amend, critical call log, media issue, and shift handover generates an entry in `audit_logs`.

---

## 2. Changes to Existing Tables (PART T3.1)

### 2.1 `service_orders`
* **Purpose:** Represents clinical orders placed by doctors.
* **Why Changes are Needed:** Needs to track radiology-specific lifecycle stages, turnaround deadlines, restricted flags, and add-on study recommendations.
* **Schema Modifications:**
  * Add `rad_status varchar(15)` with CHECK constraint:
    `CHECK (rad_status IN ('awaiting_payment','to_schedule','scheduled','checked_in','on_hold','in_progress','scanned','images_received','preliminary','signed','released','no_show','cancelled'))` (NULL for non-radiology orders).
  * Composite Index: `(hospital_id, order_type, rad_status, priority)` for fast worklist and STAT board queries.
  * Reused existing fields: `details` (side, contrast), `tat_due_at`, `result_status`, `is_critical`, `critical_ack_by / at`, `reviewed_by / at`, `addon_of_order_id`, `addon_status`, `restricted`.
* **SQL DDL:**
  ```sql
  ALTER TABLE service_orders
    ADD COLUMN IF NOT EXISTS rad_status varchar(15)
      CHECK (rad_status IN (
        'awaiting_payment','to_schedule','scheduled','checked_in',
        'on_hold','in_progress','scanned','images_received',
        'preliminary','signed','released','no_show','cancelled'
      ));

  CREATE INDEX IF NOT EXISTS idx_service_orders_rad_worklist
    ON service_orders (hospital_id, order_type, rad_status, priority);
  ```

### 2.2 `master_items`
* **Purpose:** Stores the hospital's radiology procedure catalog (copies of platform items via `hospital_id`).
* **Why Changes are Needed:** Radiology procedures require procedure-specific metadata (modality, contrast defaults, fasting/preparation rules, slot duration, turnaround targets, critical finding alerts, radiation and obstetric flags).
* **Schema Modifications:**
  * Validate `data` JSON for items with `master_type = 'radiology_procedure'`:
    ```json
    {
      "modality": "ct",
      "body_part": "abdomen",
      "contrast_default": "required",
      "contrast_type": "iodinated",
      "preparation_text": "Fasting for 4 hours prior. Drink 1L water 1 hour before scan.",
      "fasting_hours": 4,
      "slot_minutes": 20,
      "tat_minutes": {
        "scan_routine": 120,
        "scan_stat": 30,
        "report_routine": 240,
        "report_stat": 60
      },
      "critical_findings": ["free_air", "active_extravasation", "aortic_dissection"],
      "consent_required": true,
      "radiologist_present": false,
      "ionising": true,
      "obstetric": false,
      "safety_checklist_code": "CT_CONTRAST_V1",
      "default_template_id": "uuid-of-template",
      "version": 1
    }
    ```

### 2.3 `locations`
* **Purpose:** Represents hospital rooms and physical facilities.
* **Why Changes are Needed:** Imaging rooms hold specific diagnostic machines (e.g. 128-slice CT, 1.5T MRI) with operational hours, maintenance status, and emergency reservations.
* **Schema Modifications:**
  * Update `location_type` CHECK constraint to include `'imaging_room'`.
  * Define `attributes` JSON structure for imaging rooms:
    ```json
    {
      "modality": "ct",
      "working_hours": { "start": "08:00", "end": "20:00" },
      "breaks": [{ "start": "13:00", "end": "14:00", "label": "Lunch" }],
      "emergency_slots": 2,
      "machines": [
        {
          "code": "CT-01",
          "make": "Siemens",
          "model": "Somatom go.Top",
          "licence_record_id": "uuid-of-aerb-compliance-record",
          "pacs_ae_title": "SOMATOM_CT1",
          "status": "working",
          "down_since": null,
          "down_reason": null
        }
      ]
    }
    ```
* **SQL DDL:**
  ```sql
  ALTER TABLE locations DROP CONSTRAINT IF EXISTS locations_location_type_check;
  ALTER TABLE locations ADD CONSTRAINT locations_location_type_check
    CHECK (location_type IN ('branch', 'building', 'floor', 'ward', 'room', 'bed', 'counter', 'store', 'ot', 'queue_screen', 'imaging_room'));
  ```

### 2.4 `qc_runs`
* **Purpose:** Shared equipment quality control and maintenance log.
* **Why Changes are Needed:** Used by radiology for daily equipment start-up checks, phantom test quality runs, calibration logs, and daily contrast reaction kit checks.
* **Schema Modifications:**
  * Add `department varchar(12) NOT NULL DEFAULT 'lab' CHECK (department IN ('lab','radiology'))`.
  * Extend `entry_type` CHECK constraint to add `'startup_check'`, `'quality_check'`, `'kit_check'`.
* **SQL DDL:**
  ```sql
  ALTER TABLE qc_runs
    ADD COLUMN IF NOT EXISTS department varchar(12) NOT NULL DEFAULT 'lab'
      CHECK (department IN ('lab','radiology'));

  ALTER TABLE qc_runs DROP CONSTRAINT IF EXISTS qc_runs_entry_type_check;
  ALTER TABLE qc_runs ADD CONSTRAINT qc_runs_entry_type_check
    CHECK (entry_type IN ('internal_qc','eqas','calibration','maintenance','breakdown','startup_check','quality_check','kit_check'));
  ```

### 2.5 `parties`
* **Purpose:** External vendors and reading partners.
* **Why Changes are Needed:** Teleradiology companies and outsourced reading centres need to be registered as reading partners.
* **Schema Modifications:**
  * Extend `party_type` CHECK constraint to include `'reading_partner'`.
* **SQL DDL:**
  ```sql
  ALTER TABLE parties DROP CONSTRAINT IF EXISTS parties_party_type_check;
  ALTER TABLE parties ADD CONSTRAINT parties_party_type_check
    CHECK (party_type IN ('insurer', 'tpa', 'supplier', 'corporate', 'referral_partner', 'lab_partner', 'reading_partner'));
  ```

### 2.6 `tasks`
* **Purpose:** Cross-departmental task management.
* **Why Changes are Needed:** Radiology dispatches preparation/transport instructions to ward nurses (`imaging_prep`) and tracks portable X-ray/ultrasound assignments (`portable_request`).
* **Schema Modifications:**
  * Extend `task_type` CHECK constraint to include `'imaging_prep'` and `'portable_request'`.
* **SQL DDL:**
  ```sql
  ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_task_type_check;
  ALTER TABLE tasks ADD CONSTRAINT tasks_task_type_check
    CHECK (task_type IN ('housekeeping','mrd_deficiency','inspection_action','maintenance','repair','nursing','sample_collection','recollection','home_collection','imaging_prep','portable_request','other'));
  ```

### 2.7 `handovers`
* **Purpose:** Clinical and operational shift handover logging.
* **Why Changes are Needed:** Radiology staff hand over pending patients, unreported scans, open critical alerts, and downed machines at shift change.
* **Schema Modifications:**
  * Extend `scope` CHECK constraint to include `'radiology_shift'`.
* **SQL DDL:**
  ```sql
  ALTER TABLE handovers DROP CONSTRAINT IF EXISTS handovers_scope_check;
  ALTER TABLE handovers ADD CONSTRAINT handovers_scope_check
    CHECK (scope IN ('doctor_shift','doctor_cross_cover','nurse_shift','lab_shift','radiology_shift'));
  ```

### 2.8 `favourites`
* **Purpose:** Reusable clinical presets and templates.
* **Why Changes are Needed:** Radiologists use personal and department-shared report templates with structured findings and macros.
* **Schema Modifications:**
  * Extend `kind` CHECK constraint to include `'radiology_template'`.
  * `content` JSON schema: `procedure_codes[]`, `sections: { technique, findings, impression, recommendations }`, `macros: {}`, `approved_by: uuid`, `approved_at: timestamptz`.
* **SQL DDL:**
  ```sql
  ALTER TABLE favourites DROP CONSTRAINT IF EXISTS favourites_kind_check;
  ALTER TABLE favourites ADD CONSTRAINT favourites_kind_check
    CHECK (kind IN ('prescription','order_set','clinical_note','lab_template','radiology_template'));
  ```

### 2.9 `incidents`
* **Purpose:** Clinical safety incident reporting.
* **Why Changes are Needed:** Severe adverse reactions to iodinated or gadolinium contrast agents require clinical incident logging.
* **Schema Modifications:**
  * Extend `incident_type` CHECK constraint to include `'contrast_reaction'`.
* **SQL DDL:**
  ```sql
  ALTER TABLE incidents DROP CONSTRAINT IF EXISTS incidents_incident_type_check;
  ALTER TABLE incidents ADD CONSTRAINT incidents_incident_type_check
    CHECK (incident_type IN ('fall','medication_error','equipment_failure','sentinel_event','transfusion_reaction','contrast_reaction','other'));
  ```

### 2.10 `hospital_settings`
* **Purpose:** Tenant configuration storage.
* **Why Changes are Needed:** Stores radiology departmental policies, safety checklists, thresholds, and PACS integration parameters.
* **Schema Modifications:**
  * Extend `section` CHECK constraint to include `'radiology'` and `'pacs'`.
  * `section = 'radiology'` schema:
    ```json
    {
      "shifts": [{ "name": "Morning", "start": "08:00", "end": "16:00" }, { "name": "Evening", "start": "16:00", "end": "22:00" }, { "name": "Night", "start": "22:00", "end": "08:00" }],
      "egfr_threshold": 30.0,
      "egfr_lookback_days": 30,
      "pregnancy_check_min_age": 12,
      "pregnancy_check_max_age": 55,
      "preliminary_reports_allowed": true,
      "teleradiology_cosign_required": true,
      "foetal_sex_keywords": ["boy", "girl", "male", "female", "gender", "sex", "son", "daughter"],
      "pcpndt_authorised_user_ids": ["uuid-user-1", "uuid-user-2"],
      "walk_in_modalities": ["xray", "usg"],
      "media_charges": { "cd_code": "RAD-CD-01", "film_code": "RAD-FILM-01" },
      "critical_escalation_mins": { "step1": 15, "step2": 30, "step3": 60 }
    }
    ```
  * `section = 'pacs'` schema:
    ```json
    {
      "enabled": true,
      "worklist_mode": "feed",
      "pacs_api_key_hash": "$2b$10$...",
      "ip_allowlist": ["192.168.1.100", "10.0.0.5"],
      "viewer_url_pattern": "https://pacs.hospital.org/viewer?studyUID={StudyInstanceUID}",
      "signed_link_secret": "secure_random_token"
    }
    ```

---

## 3. The 4 New Tables (PART T3.2)

### 3.1 `imaging_studies`
* **Purpose:** Central entity governing the imaging execution lifecycle, from accession creation and slot scheduling to safety checks, scan acquisition, radiation dose, consumables usage, and image links.
* **SQL DDL:**
  ```sql
  CREATE TABLE imaging_studies (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    hospital_id        uuid NOT NULL REFERENCES hospitals(id),
    branch_id          uuid REFERENCES locations(id),
    accession_no       varchar(25) NOT NULL,
    order_ids          uuid[] NOT NULL,
    patient_id         uuid NOT NULL REFERENCES patients(id),
    encounter_id       uuid NOT NULL REFERENCES encounters(id),
    procedure_code     varchar(40) NOT NULL,
    procedure_name     varchar(200) NOT NULL,
    modality           varchar(15) NOT NULL CHECK (modality IN
                       ('xray','ct','mri','usg','mammography','fluoroscopy','dexa','other')),
    body_part          varchar(60),
    side               varchar(10) CHECK (side IN ('left','right','bilateral','na')),
    room_id            uuid REFERENCES locations(id),
    machine_code       varchar(40),
    scheduled_start    timestamptz,
    scheduled_end      timestamptz,
    walk_in            boolean NOT NULL DEFAULT false,
    preparation        jsonb NOT NULL DEFAULT '{}',
    checked_in_at      timestamptz,
    checked_in_by      uuid REFERENCES users(id),
    identity_method    varchar(6) CHECK (identity_method IN ('scan','manual')),
    weight_kg          numeric(6,2),
    safety             jsonb NOT NULL DEFAULT '{}',
    consents           jsonb NOT NULL DEFAULT '[]',
    protocol           varchar(200),
    protocolled_by     uuid REFERENCES users(id),
    technician_id      uuid REFERENCES users(id),
    started_at         timestamptz,
    ended_at           timestamptz,
    contrast           jsonb,
    sedation_given     jsonb,
    radiation_dose     jsonb,
    repeats            jsonb NOT NULL DEFAULT '[]',
    images             jsonb NOT NULL DEFAULT '{}',
    portable           jsonb,
    teleradiology      jsonb,
    media_issues       jsonb NOT NULL DEFAULT '[]',
    status             varchar(16) NOT NULL DEFAULT 'to_schedule' CHECK (status IN
                       ('to_schedule','scheduled','checked_in','on_hold','in_progress',
                        'scanned','images_received','reported','cancelled','no_show')),
    cancel_reason      text,
    created_by         uuid,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    UNIQUE (hospital_id, accession_no)
  );

  CREATE INDEX idx_imaging_studies_status_sched
    ON imaging_studies (hospital_id, status, scheduled_start);

  CREATE INDEX idx_imaging_studies_order_ids
    ON imaging_studies USING gin (order_ids);

  -- Double-booking prevention via btree_gist exclusion
  CREATE EXTENSION IF NOT EXISTS btree_gist;
  ALTER TABLE imaging_studies ADD CONSTRAINT no_slot_overlap
    EXCLUDE USING gist (room_id WITH =, machine_code WITH =,
      tstzrange(scheduled_start, scheduled_end) WITH &&)
    WHERE (status IN ('scheduled','checked_in','in_progress') AND scheduled_start IS NOT NULL);
  ```

### 3.2 `radiology_reports`
* **Purpose:** Stores versioned, structured diagnostic radiology reports, preliminary and digital signing metadata, addenda, amendments, second opinions, and critical call logs.
* **SQL DDL:**
  ```sql
  CREATE TABLE radiology_reports (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    hospital_id          uuid NOT NULL REFERENCES hospitals(id),
    report_no            varchar(25) NOT NULL,
    study_id             uuid NOT NULL REFERENCES imaging_studies(id),
    patient_id           uuid NOT NULL REFERENCES patients(id),
    encounter_id         uuid NOT NULL REFERENCES encounters(id),
    version              int NOT NULL DEFAULT 1,
    status               varchar(12) NOT NULL DEFAULT 'draft' CHECK (status IN
                         ('draft','preliminary','signed','amended','superseded')),
    technique            text,
    comparison           text,
    comparison_study_ids uuid[] NOT NULL DEFAULT '{}',
    findings             text,
    impression           text NOT NULL DEFAULT '',
    recommendations      text,
    measurements         jsonb NOT NULL DEFAULT '{}',
    template_id          uuid REFERENCES favourites(id),
    is_critical          boolean NOT NULL DEFAULT false,
    critical_calls       jsonb NOT NULL DEFAULT '[]',
    author_id            uuid REFERENCES users(id),
    partner_author       jsonb,
    signed_by            uuid REFERENCES users(id),
    signed_at            timestamptz,
    addenda              jsonb NOT NULL DEFAULT '[]',
    previous_version_id  uuid REFERENCES radiology_reports(id),
    amend_reason         text,
    second_opinion       jsonb,
    released             jsonb NOT NULL DEFAULT '{}',
    print_count          int NOT NULL DEFAULT 0,
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now(),
    UNIQUE (hospital_id, report_no, version)
  );

  CREATE INDEX idx_radiology_reports_study_version
    ON radiology_reports (hospital_id, study_id, version DESC);

  CREATE INDEX idx_radiology_reports_status
    ON radiology_reports (hospital_id, status);

  -- Immutability trigger for signed/superseded reports
  CREATE OR REPLACE FUNCTION enforce_radiology_report_immutability()
  RETURNS TRIGGER AS $$
  BEGIN
    IF OLD.status IN ('signed', 'superseded') THEN
      -- Allow appending to addenda
      IF NEW.addenda IS DISTINCT FROM OLD.addenda AND
         jsonb_array_length(NEW.addenda) > jsonb_array_length(OLD.addenda) AND
         NEW.technique = OLD.technique AND
         NEW.findings = OLD.findings AND
         NEW.impression = OLD.impression THEN
        RETURN NEW;
      END IF;

      -- Allow updating released metadata or print_count
      IF (NEW.released IS DISTINCT FROM OLD.released OR NEW.print_count IS DISTINCT FROM OLD.print_count) AND
         NEW.technique = OLD.technique AND
         NEW.findings = OLD.findings AND
         NEW.impression = OLD.impression THEN
        RETURN NEW;
      END IF;

      -- Allow transition from signed to superseded when amendment signed
      IF OLD.status = 'signed' AND NEW.status = 'superseded' THEN
        RETURN NEW;
      END IF;

      RAISE EXCEPTION 'ALREADY_SIGNED: Signed radiology reports are immutable. Use addendum or amendment.';
    END IF;
    RETURN NEW;
  END;
  $$ LANGUAGE plpgsql;

  CREATE TRIGGER trg_radiology_report_immutability
    BEFORE UPDATE ON radiology_reports
    FOR EACH ROW
    EXECUTE FUNCTION enforce_radiology_report_immutability();
  ```

### 3.3 `obstetric_forms`
* **Purpose:** Statutory record mandated by the Pre-Conception and Pre-Natal Diagnostic Techniques (PC-PNDT) Act (Form F). Strictly prohibits any foetal sex recording or communication.
* **SQL DDL:**
  ```sql
  CREATE TABLE obstetric_forms (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    hospital_id         uuid NOT NULL REFERENCES hospitals(id),
    register_no         varchar(25) NOT NULL,
    study_id            uuid NOT NULL UNIQUE REFERENCES imaging_studies(id),
    patient_id          uuid NOT NULL REFERENCES patients(id),
    machine_code        varchar(40) NOT NULL,
    form_data           jsonb NOT NULL,
    patient_declaration jsonb,
    doctor_declaration  jsonb,
    status              varchar(10) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','complete')),
    completed_at        timestamptz,
    completed_by        uuid REFERENCES users(id),
    created_at          timestamptz NOT NULL DEFAULT now(),
    UNIQUE (hospital_id, register_no)
  );

  CREATE INDEX idx_obstetric_forms_patient
    ON obstetric_forms (hospital_id, patient_id);
  ```

### 3.4 `staff_dose_records`
* **Purpose:** Personnel radiation monitoring register (TLD badges) under AERB compliance rules. Tracks cumulative millisievert (mSv) exposure and over-limit notifications.
* **SQL DDL:**
  ```sql
  CREATE TABLE staff_dose_records (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    hospital_id   uuid NOT NULL REFERENCES hospitals(id),
    user_id       uuid NOT NULL REFERENCES users(id),
    badge_no      varchar(30) NOT NULL,
    period_from   date NOT NULL,
    period_to     date NOT NULL,
    dose_msv      numeric(8,3),
    over_limit    boolean NOT NULL DEFAULT false,
    report_file   jsonb,
    notes         text,
    created_by    uuid,
    created_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (hospital_id, user_id, period_from)
  );

  CREATE INDEX idx_staff_dose_records_user
    ON staff_dose_records (hospital_id, user_id, period_from DESC);
  ```

---

## 4. Row-Level Security (RLS) Policies

All 4 tables will enforce multi-tenant isolation through PostgreSQL Row-Level Security:

```sql
-- Enable and force RLS on all 4 new tables
ALTER TABLE imaging_studies ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_studies FORCE ROW LEVEL SECURITY;
CREATE POLICY imaging_studies_tenant_isolation ON imaging_studies
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE radiology_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE radiology_reports FORCE ROW LEVEL SECURITY;
CREATE POLICY radiology_reports_tenant_isolation ON radiology_reports
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE obstetric_forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE obstetric_forms FORCE ROW LEVEL SECURITY;
CREATE POLICY obstetric_forms_tenant_isolation ON obstetric_forms
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE staff_dose_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_dose_records FORCE ROW LEVEL SECURITY;
CREATE POLICY staff_dose_records_tenant_isolation ON staff_dose_records
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);
```

---

## 5. Allowed PostgreSQL Views (PART T3.2)

To facilitate ultra-fast querying without introducing extra tables, exactly 5 database views are authorized:

1. **`radiology_worklist_view`:** Unifies released `service_orders`, `imaging_studies`, patient demographic details, and current bench status.
2. **`stat_board_view`:** Filters orders with `priority = 'stat'` or critical flags across all modalities with elapsed turnaround minutes.
3. **`reporting_queue_view`:** Lists studies with status `'scanned'` or `'images_received'` awaiting radiologist drafting or signing, prioritized by urgency and scan completion timestamp.
4. **`tat_view`:** Compiles turnaround metrics across stages: order placed -> paid/released -> scheduled -> checked in -> scanned -> reported -> signed.
5. **`room_calendar_view`:** Aggregates machine bookings by room, date, and status for calendar displays.

---

## 6. Prisma ORM Models

Below are the Prisma definitions to be appended into `prisma/schema.prisma` in Phase 1:

```prisma
// ─── 50. imaging_studies ──────────────────────────────────────────────────────
model ImagingStudy {
  id              String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId      String    @map("hospital_id") @db.Uuid
  branchId        String?   @map("branch_id") @db.Uuid
  accessionNo     String    @map("accession_no") @db.VarChar(25)
  orderIds        String[]  @map("order_ids") @db.Uuid
  patientId       String    @map("patient_id") @db.Uuid
  encounterId     String    @map("encounter_id") @db.Uuid
  procedureCode   String    @map("procedure_code") @db.VarChar(40)
  procedureName   String    @map("procedure_name") @db.VarChar(200)
  modality        String    @db.VarChar(15)
  bodyPart        String?   @map("body_part") @db.VarChar(60)
  side            String?   @db.VarChar(10)
  roomId          String?   @map("room_id") @db.Uuid
  machineCode     String?   @map("machine_code") @db.VarChar(40)
  scheduledStart  DateTime? @map("scheduled_start") @db.Timestamptz
  scheduledEnd    DateTime? @map("scheduled_end") @db.Timestamptz
  walkIn          Boolean   @default(false) @map("walk_in")
  preparation     Json      @default("{}")
  checkedInAt     DateTime? @map("checked_in_at") @db.Timestamptz
  checkedInBy     String?   @map("checked_in_by") @db.Uuid
  identityMethod  String?   @map("identity_method") @db.VarChar(6)
  weightKg        Decimal?  @map("weight_kg") @db.Decimal(6, 2)
  safety          Json      @default("{}")
  consents        Json      @default("[]")
  protocol        String?   @db.VarChar(200)
  protocolledBy   String?   @map("protocolled_by") @db.Uuid
  technicianId    String?   @map("technician_id") @db.Uuid
  startedAt       DateTime? @map("started_at") @db.Timestamptz
  endedAt         DateTime? @map("ended_at") @db.Timestamptz
  contrast        Json?
  sedationGiven   Json?     @map("sedation_given")
  radiationDose   Json?     @map("radiation_dose")
  repeats         Json      @default("[]")
  images          Json      @default("{}")
  portable        Json?
  teleradiology   Json?
  mediaIssues     Json      @default("[]") @map("media_issues")
  status          String    @default("to_schedule") @db.VarChar(16)
  cancelReason    String?   @map("cancel_reason") @db.Text
  createdBy       String?   @map("created_by") @db.Uuid
  createdAt       DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt       DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital       Hospital          @relation(fields: [hospitalId], references: [id])
  branch         Location?         @relation("ImagingStudyBranch", fields: [branchId], references: [id])
  room           Location?         @relation("ImagingStudyRoom", fields: [roomId], references: [id])
  patient        Patient           @relation(fields: [patientId], references: [id])
  encounter      Encounter         @relation(fields: [encounterId], references: [id])
  checkedInUser  User?             @relation("ImagingStudyCheckedIn", fields: [checkedInBy], references: [id])
  protocolUser   User?             @relation("ImagingStudyProtocol", fields: [protocolledBy], references: [id])
  technicianUser User?             @relation("ImagingStudyTechnician", fields: [technicianId], references: [id])
  reports        RadiologyReport[]
  obstetricForm  ObstetricForm?

  @@unique([hospitalId, accessionNo])
  @@index([hospitalId, status, scheduledStart])
  @@map("imaging_studies")
}

// ─── 51. radiology_reports ───────────────────────────────────────────────────
model RadiologyReport {
  id                 String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId         String    @map("hospital_id") @db.Uuid
  reportNo           String    @map("report_no") @db.VarChar(25)
  studyId            String    @map("study_id") @db.Uuid
  patientId          String    @map("patient_id") @db.Uuid
  encounterId        String    @map("encounter_id") @db.Uuid
  version            Int       @default(1)
  status             String    @default("draft") @db.VarChar(12)
  technique          String?   @db.Text
  comparison         String?   @db.Text
  comparisonStudyIds String[]  @default([]) @map("comparison_study_ids") @db.Uuid
  findings           String?   @db.Text
  impression         String    @default("") @db.Text
  recommendations    String?   @db.Text
  measurements       Json      @default("{}")
  templateId         String?   @map("template_id") @db.Uuid
  isCritical         Boolean   @default(false) @map("is_critical")
  criticalCalls      Json      @default("[]") @map("critical_calls")
  authorId           String?   @map("author_id") @db.Uuid
  partnerAuthor      Json?     @map("partner_author")
  signedBy           String?   @map("signed_by") @db.Uuid
  signedAt           DateTime? @map("signed_at") @db.Timestamptz
  addenda            Json      @default("[]")
  previousVersionId  String?   @map("previous_version_id") @db.Uuid
  amendReason        String?   @map("amend_reason") @db.Text
  secondOpinion      Json?     @map("second_opinion")
  released           Json      @default("{}")
  printCount         Int       @default(0) @map("print_count")
  createdAt          DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt          DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital        Hospital          @relation(fields: [hospitalId], references: [id])
  study           ImagingStudy      @relation(fields: [studyId], references: [id])
  patient         Patient           @relation(fields: [patientId], references: [id])
  encounter       Encounter         @relation(fields: [encounterId], references: [id])
  template        Favourite?        @relation(fields: [templateId], references: [id])
  author          User?             @relation("RadiologyReportAuthor", fields: [authorId], references: [id])
  signedByUser    User?             @relation("RadiologyReportSignedBy", fields: [signedBy], references: [id])
  previousVersion RadiologyReport?  @relation("ReportVersions", fields: [previousVersionId], references: [id])
  nextVersions    RadiologyReport[] @relation("ReportVersions")

  @@unique([hospitalId, reportNo, version])
  @@index([hospitalId, studyId, version(sort: Desc)])
  @@index([hospitalId, status])
  @@map("radiology_reports")
}

// ─── 52. obstetric_forms ─────────────────────────────────────────────────────
model ObstetricForm {
  id                 String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId         String    @map("hospital_id") @db.Uuid
  registerNo         String    @map("register_no") @db.VarChar(25)
  studyId            String    @unique @map("study_id") @db.Uuid
  patientId          String    @map("patient_id") @db.Uuid
  machineCode        String    @map("machine_code") @db.VarChar(40)
  formData           Json      @map("form_data")
  patientDeclaration Json?     @map("patient_declaration")
  doctorDeclaration  Json?     @map("doctor_declaration")
  status             String    @default("draft") @db.VarChar(10)
  completedAt        DateTime? @map("completed_at") @db.Timestamptz
  completedBy        String?   @map("completed_by") @db.Uuid
  createdAt          DateTime  @default(now()) @map("created_at") @db.Timestamptz

  hospital    Hospital     @relation(fields: [hospitalId], references: [id])
  study       ImagingStudy @relation(fields: [studyId], references: [id])
  patient     Patient      @relation(fields: [patientId], references: [id])
  completedUser User?      @relation(fields: [completedBy], references: [id])

  @@unique([hospitalId, registerNo])
  @@map("obstetric_forms")
}

// ─── 53. staff_dose_records ──────────────────────────────────────────────────
model StaffDoseRecord {
  id          String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId  String   @map("hospital_id") @db.Uuid
  userId      String   @map("user_id") @db.Uuid
  badgeNo     String   @map("badge_no") @db.VarChar(30)
  periodFrom  DateTime @map("period_from") @db.Date
  periodTo    DateTime @map("period_to") @db.Date
  doseMsv     Decimal? @map("dose_msv") @db.Decimal(8, 3)
  overLimit   Boolean  @default(false) @map("over_limit")
  reportFile  Json?    @map("report_file")
  notes       String?  @db.Text
  createdBy   String?  @map("created_by") @db.Uuid
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz

  hospital    Hospital @relation(fields: [hospitalId], references: [id])
  user        User     @relation(fields: [userId], references: [id])

  @@unique([hospitalId, userId, periodFrom])
  @@map("staff_dose_records")
}
```
