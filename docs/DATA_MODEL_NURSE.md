# Data Model Architecture: Nurse Portal Backend

## 1. Overview & Architectural Principles

This document defines the comprehensive **Data Model Architecture** for the **Nurse Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The data model strictly complies with the following foundational architectural mandates:

1. **Strict 5-New-Table Rule (PART T3.2):** Exactly 5 new tables are created:
   * `medication_administrations`
   * `nurse_assignments`
   * `patient_devices`
   * `incidents`
   * `controlled_drug_register`
   No other tables, shadow entities, or redundant tracking tables are permitted. All nursing workflows map directly into these 5 tables and targeted non-breaking enhancements to existing tables.
2. **PostgreSQL Row-Level Security (RLS):** Every new table includes `hospital_id uuid NOT NULL REFERENCES hospitals(id)` with `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. Queries execute within isolated tenant database sessions parameterized by `current_setting('app.hospital_id', true)::uuid`. Application-level filtering (`where: { hospitalId }`) is enforced as defense-in-depth.
3. **Execution Immutability & Strike-Through Corrections:**
   * Administrations and observations are never updated after save except for status transitions from `'due'` (e.g. to `'given'`, `'not_given'`, `'held'`, `'refused'`).
   * Mistakes are corrected with strike-through and reason (`correction_of_id`); the original remains permanently visible with an immutable audit trail.
   * A PostgreSQL trigger blocks modifications to executed administrations and valid observations.
4. **Zero Physical Deletions:** No clinical observations, administrations, devices, incidents, or shift assignments are physically deleted from the database. Status transitions (`ended`, `cancelled`, `removed`, `closed`) preserve full historical visibility.
5. **Auditing Completeness:** Every patient record open, break-glass event, dose administration, vitals recording, controlled drug count, incident report, and shift handover generates an immutable entry in `audit_logs`.
6. **Time & Precision:** All timestamps are stored in UTC (`timestamptz`) with client presentation converted to Indian Standard Time (`Asia/Kolkata`). Medication quantities and balance counts use appropriate numeric precision (`numeric(10,2)`).

---

## 2. Changes to Existing Tables (PART T3.1)

### 2.1 `observations`
* **Purpose:** Stores vital signs, clinical scores, and nursing monitoring values.
* **Schema Modifications:**
  * Adjust `obs_type` length to `varchar(30)` to accommodate documented types:
    `temp`, `pulse`, `bp_sys`, `bp_dia`, `rr`, `spo2`, `o2_support`, `o2_flow`, `avpu`, `gcs`, `pain`, `sugar`, `weight`, `height`, `bmi`, `ews`, `sedation`, `vent_mode`, `fio2`, `peep`, `vent_rate`, `tidal_volume`, `intake`, `output`, `contractions`, `fetal_hr`, `cervix_cm`, `liquor`, `feed`, `phototherapy`, `apgar`, `dialysis_fluid_removed`, `recovery_score`.
  * Add `sub_type varchar(30)`:
    * For `intake`: `'oral'`, `'iv'`, `'feed'`, `'blood'`.
    * For `output`: `'urine'`, `'drain'`, `'vomit'`, `'stool'`, `'ng'`, `'other'`.
  * Add `note varchar(200)`: Contextual remarks (e.g., site of temperature, urine colour, wound drain character).
  * Add `downtime_entry boolean NOT NULL DEFAULT false`: Flags entries back-entered after an IT downtime period.
* **SQL DDL:**
  ```sql
  ALTER TABLE observations ALTER COLUMN obs_type TYPE varchar(30);
  ALTER TABLE observations ADD COLUMN IF NOT EXISTS sub_type varchar(30);
  ALTER TABLE observations ADD COLUMN IF NOT EXISTS note varchar(200);
  ALTER TABLE observations ADD COLUMN IF NOT EXISTS downtime_entry boolean NOT NULL DEFAULT false;
  ```

### 2.2 `clinical_notes`
* **Purpose:** Stores multidisciplinary clinical notes and structured nursing documentation.
* **Schema Modifications:**
  * Expand `note_type` column length to `varchar(40)` and update CHECK constraint to include:
    `'nursing_note'`, `'nursing_admission_assessment'`, `'risk_assessment'`, `'care_plan'`, `'care_plan_evaluation'`, `'preop_checklist'`, `'ot_safety_checklist'`, `'ot_counts'`, `'recovery_record'`, `'transfusion_record'`, `'transfer_handover'`, `'discharge_education'`, `'last_offices'`, `'body_handover'`, `'belongings'`, `'partograph_summary'`, `'delivery_nursing'`, `'dialysis_session'`, `'triage'`.
  * Add `downtime_entry boolean NOT NULL DEFAULT false`.
* **SQL DDL:**
  ```sql
  ALTER TABLE clinical_notes ALTER COLUMN note_type TYPE varchar(40);
  ALTER TABLE clinical_notes ADD COLUMN IF NOT EXISTS downtime_entry boolean NOT NULL DEFAULT false;
  ```

### 2.3 `tasks`
* **Purpose:** Unified task queue for hospital operations. Extended from housekeeping/maintenance to clinical and nursing tasks.
* **Schema Modifications:**
  * Expand `task_type` CHECK constraint to include `'nursing'`, `'sample_collection'`.
  * Add columns:
    * `patient_id uuid REFERENCES patients(id)`: Links task to patient.
    * `encounter_id uuid REFERENCES encounters(id)`: Links task to clinical encounter.
    * `service_order_id uuid REFERENCES service_orders(id)`: Links task to nursing task or lab order.
    * `care_plan_note_id uuid REFERENCES clinical_notes(id)`: Links task to originating care plan.
    * `not_done_reason text`: Recorded when task is marked not-done.
    * `carried_over_count int NOT NULL DEFAULT 0`: Tracks number of shifts task has rolled over.
    * `delegated_from uuid REFERENCES users(id)`: Previous nurse who delegated the task.
  * Add composite index on `(hospital_id, encounter_id, status, due_at)`.
* **SQL DDL:**
  ```sql
  ALTER TABLE tasks ADD COLUMN IF NOT EXISTS patient_id uuid REFERENCES patients(id);
  ALTER TABLE tasks ADD COLUMN IF NOT EXISTS encounter_id uuid REFERENCES encounters(id);
  ALTER TABLE tasks ADD COLUMN IF NOT EXISTS service_order_id uuid REFERENCES service_orders(id);
  ALTER TABLE tasks ADD COLUMN IF NOT EXISTS care_plan_note_id uuid REFERENCES clinical_notes(id);
  ALTER TABLE tasks ADD COLUMN IF NOT EXISTS not_done_reason text;
  ALTER TABLE tasks ADD COLUMN IF NOT EXISTS carried_over_count int NOT NULL DEFAULT 0;
  ALTER TABLE tasks ADD COLUMN IF NOT EXISTS delegated_from uuid REFERENCES users(id);

  CREATE INDEX IF NOT EXISTS idx_tasks_nurse_encounter ON tasks (hospital_id, encounter_id, status, due_at);
  ```

### 2.4 `handovers`
* **Purpose:** Clinical shift and transfer handovers.
* **Schema Modifications:**
  * Expand `scope` CHECK constraint to include `'break_cover'`.
  * Standardize `content` JSON schema per patient:
    ```json
    {
      "patients": [
        {
          "encounter_id": "uuid",
          "patient_id": "uuid",
          "bed_code": "string",
          "sbar": {
            "situation": "string",
            "background": "string",
            "assessment": "string",
            "recommendation": "string"
          },
          "pending_tasks": ["string"],
          "doses_due": ["string"],
          "pending_results": ["string"],
          "family_concerns": "string",
          "acknowledged": false,
          "acknowledged_at": "timestamptz | null"
        }
      ]
    }
    ```

### 2.5 `service_orders`
* **Purpose:** Diagnostic, procedure, and clinical orders.
* **Nurse Usage:**
  * Sample collection metadata in `details` JSON:
    ```json
    {
      "specimen_barcode": "string",
      "collected_at": "timestamptz",
      "collected_by": "uuid",
      "sent_to_lab_at": "timestamptz",
      "collection_assigned_to": "nurse | phlebotomist"
    }
    ```

### 2.6 `surgeries`
* **Purpose:** Operating theatre procedures.
* **Nurse Usage:**
  * `readiness.checklist_done` set to `true` upon completion of pre-op checklist note.
  * `actual` JSON updated by OT nurse: `{"in_room": "timestamptz", "anaesthesia_start": "timestamptz", "incision": "timestamptz", "closure": "timestamptz", "out_room": "timestamptz"}`.
  * `implants` JSON array appended with serial number, batch number, manufacturer, and expiry.

### 2.7 `encounters`
* **Purpose:** Inpatient, outpatient, and emergency episodes.
* **Nurse Usage:**
  * `discharge.tracker` JSON updated by nurse:
    ```json
    {
      "nursing_ready": {
        "done_at": "timestamptz",
        "by": "uuid"
      }
    }
    ```

### 2.8 `stock_documents`
* **Purpose:** Store and pharmacy stock movement requisitions.
* **Nurse Usage:**
  * Ward pharmacy indents: `doc_type = 'requisition'`, `from_location_id = ward_store_id`, `to_location_id = pharmacy_store_id`, `totals.priority IN ('routine', 'urgent', 'stat')`. Lines link `medication_order_id` and `encounter_id`.
  * Ward returns: `doc_type = 'return_to_store'`, returning unadministered patient medications for billing credit.

### 2.9 `charges`
* **Purpose:** Universal financial ledger line items.
* **Nurse Usage:**
  * Patient consumable charges: `source_type = 'consumable'`, `source_id = stock_movement_id`. Deducts stock from ward/OT store and charges the encounter ledger.

---

## 3. Exactly 5 New Tables (PART T3.2)

### 3.1 Table 1: `medication_administrations`
* **Purpose:** Records every individual medication administration event (scheduled doses, PRN administrations, STAT doses, continuous infusion adjustments, and blood transfusions). Provides legal proof of medication delivery, nurse double-checks, and controlled drug witnessing.
* **SQL DDL:**
  ```sql
  CREATE TABLE medication_administrations (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    hospital_id          uuid NOT NULL REFERENCES hospitals(id),
    patient_id           uuid NOT NULL REFERENCES patients(id),
    encounter_id         uuid NOT NULL REFERENCES encounters(id),
    medication_order_id  uuid REFERENCES medication_orders(id),   -- NULL only for blood transfusion
    service_order_id     uuid REFERENCES service_orders(id),      -- blood orders
    kind                 varchar(15) NOT NULL CHECK (kind IN
                         ('scheduled','prn','stat','infusion_event','transfusion')),
    due_at               timestamptz,                             -- scheduled doses
    status               varchar(15) NOT NULL DEFAULT 'due' CHECK (status IN
                         ('due','given','not_given','held','refused','late','cancelled','in_progress','completed')),
    given_at             timestamptz,
    given_by             uuid REFERENCES users(id),
    dose_given           varchar(40),
    dose_unit            varchar(15),
    route                varchar(20),
    site                 varchar(40),
    batch_no             varchar(40),
    reason               varchar(200),                            -- not given / held / refused / late / PRN reason
    prn_effect           varchar(200),
    prn_effect_at        timestamptz,
    double_checked_by    uuid REFERENCES users(id),               -- high-alert double-checker
    witnessed_by         uuid REFERENCES users(id),               -- controlled drug witness
    identity_method      varchar(6) CHECK (identity_method IN ('scan','manual')),
    infusion             jsonb,                                   -- {event: start|rate_change|bag_change|stop, rate, unit, volume}
    transfusion          jsonb,                                   -- {unit_no, checkers[2], start, end, volume, vitals[], reaction}
    change_flag          boolean NOT NULL DEFAULT false,          -- schedule changed by doctor (needs nurse ack)
    change_ack_by        uuid REFERENCES users(id),
    change_ack_at        timestamptz,
    correction_of_id     uuid REFERENCES medication_administrations(id),
    correction_reason    text,
    downtime_entry       boolean NOT NULL DEFAULT false,
    created_at           timestamptz NOT NULL DEFAULT now(),
    CHECK (double_checked_by IS NULL OR double_checked_by <> given_by),
    CHECK (witnessed_by IS NULL OR witnessed_by <> given_by)
  );

  CREATE INDEX idx_med_admin_encounter_due ON medication_administrations (hospital_id, encounter_id, due_at);
  CREATE INDEX idx_med_admin_status_due ON medication_administrations (hospital_id, status, due_at);
  ```
* **Prisma Model:**
  ```prisma
  model MedicationAdministration {
    id                 String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
    hospitalId         String    @map("hospital_id") @db.Uuid
    patientId          String    @map("patient_id") @db.Uuid
    encounterId        String    @map("encounter_id") @db.Uuid
    medicationOrderId  String?   @map("medication_order_id") @db.Uuid
    serviceOrderId     String?   @map("service_order_id") @db.Uuid
    kind               String    @db.VarChar(15)
    dueAt              DateTime? @map("due_at") @db.Timestamptz
    status             String    @default("due") @db.VarChar(15)
    givenAt            DateTime? @map("given_at") @db.Timestamptz
    givenBy            String?   @map("given_by") @db.Uuid
    doseGiven          String?   @map("dose_given") @db.VarChar(40)
    doseUnit           String?   @map("dose_unit") @db.VarChar(15)
    route              String?   @db.VarChar(20)
    site               String?   @db.VarChar(40)
    batchNo            String?   @map("batch_no") @db.VarChar(40)
    reason             String?   @db.VarChar(200)
    prnEffect          String?   @map("prn_effect") @db.VarChar(200)
    prnEffectAt        DateTime? @map("prn_effect_at") @db.Timestamptz
    doubleCheckedBy    String?   @map("double_checked_by") @db.Uuid
    witnessedBy        String?   @map("witnessed_by") @db.Uuid
    identityMethod     String?   @map("identity_method") @db.VarChar(6)
    infusion           Json?
    transfusion        Json?
    changeFlag         Boolean   @default(false) @map("change_flag")
    changeAckBy        String?   @map("change_ack_by") @db.Uuid
    changeAckAt        DateTime? @map("change_ack_at") @db.Timestamptz
    correctionOfId     String?   @map("correction_of_id") @db.Uuid
    correctionReason   String?   @map("correction_reason") @db.Text
    downtimeEntry      Boolean   @default(false) @map("downtime_entry")
    createdAt          DateTime  @default(now()) @map("created_at") @db.Timestamptz

    hospital           Hospital                  @relation(fields: [hospitalId], references: [id])
    patient            Patient                   @relation(fields: [patientId], references: [id])
    encounter          Encounter                 @relation(fields: [encounterId], references: [id])
    medicationOrder    MedicationOrder?          @relation(fields: [medicationOrderId], references: [id])
    serviceOrder       ServiceOrder?             @relation(fields: [serviceOrderId], references: [id])
    adminUser          User?                     @relation("MedAdminGivenBy", fields: [givenBy], references: [id])
    doubleChecker      User?                     @relation("MedAdminDoubleCheck", fields: [doubleCheckedBy], references: [id])
    witness            User?                     @relation("MedAdminWitness", fields: [witnessedBy], references: [id])
    changeAckUser      User?                     @relation("MedAdminChangeAck", fields: [changeAckBy], references: [id])
    correctionOf       MedicationAdministration? @relation("MedAdminCorrection", fields: [correctionOfId], references: [id])
    correctedBy        MedicationAdministration[] @relation("MedAdminCorrection")

    @@index([hospitalId, encounterId, dueAt])
    @@index([hospitalId, status, dueAt])
    @@map("medication_administrations")
  }
  ```

---

### 3.2 Table 2: `nurse_assignments`
* **Purpose:** Maps nurses to specific beds within a ward during a shift. Governs the nurse's patient list, dashboard cards, task visibility, and access control boundaries.
* **SQL DDL:**
  ```sql
  CREATE TABLE nurse_assignments (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    hospital_id     uuid NOT NULL REFERENCES hospitals(id),
    ward_id         uuid NOT NULL REFERENCES locations(id),
    nurse_user_id   uuid NOT NULL REFERENCES users(id),
    bed_ids         uuid[] NOT NULL,
    shift_date      date NOT NULL,
    shift_name      varchar(30) NOT NULL,
    valid_from      timestamptz NOT NULL,
    valid_to        timestamptz NOT NULL,
    assignment_type varchar(15) NOT NULL DEFAULT 'primary' CHECK (assignment_type IN
                    ('primary','break_cover','reassignment')),
    assigned_by     uuid NOT NULL REFERENCES users(id),
    status          varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended','cancelled')),
    created_at      timestamptz NOT NULL DEFAULT now()
  );

  CREATE INDEX idx_nurse_assign_nurse_valid ON nurse_assignments (hospital_id, nurse_user_id, valid_from, valid_to);
  CREATE INDEX idx_nurse_assign_beds_gin ON nurse_assignments USING gin (bed_ids);
  ```
* **Prisma Model:**
  ```prisma
  model NurseAssignment {
    id             String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
    hospitalId     String    @map("hospital_id") @db.Uuid
    wardId         String    @map("ward_id") @db.Uuid
    nurseUserId    String    @map("nurse_user_id") @db.Uuid
    bedIds         String[]  @map("bed_ids") @db.Uuid
    shiftDate      DateTime  @map("shift_date") @db.Date
    shiftName      String    @map("shift_name") @db.VarChar(30)
    validFrom      DateTime  @map("valid_from") @db.Timestamptz
    validTo        DateTime  @map("valid_to") @db.Timestamptz
    assignmentType String    @default("primary") @map("assignment_type") @db.VarChar(15)
    assignedBy     String    @map("assigned_by") @db.Uuid
    status         String    @default("active") @db.VarChar(10)
    createdAt      DateTime  @default(now()) @map("created_at") @db.Timestamptz

    hospital       Hospital  @relation(fields: [hospitalId], references: [id])
    ward           Location  @relation("NurseAssignmentWard", fields: [wardId], references: [id])
    nurse          User      @relation("NurseAssigned", fields: [nurseUserId], references: [id])
    assigner       User      @relation("NurseAssigner", fields: [assignedBy], references: [id])

    @@index([hospitalId, nurseUserId, validFrom, validTo])
    @@map("nurse_assignments")
  }
  ```

---

### 3.3 Table 3: `patient_devices`
* **Purpose:** Clinical register of invasive lines, cannulas, surgical drains, urinary catheters, endotracheal tubes, wounds, and pressure sores. Tracks insertion, condition checks, and scheduled reviews/changes.
* **SQL DDL:**
  ```sql
  CREATE TABLE patient_devices (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    hospital_id    uuid NOT NULL REFERENCES hospitals(id),
    patient_id     uuid NOT NULL REFERENCES patients(id),
    encounter_id   uuid NOT NULL REFERENCES encounters(id),
    device_type    varchar(20) NOT NULL CHECK (device_type IN
                   ('iv_cannula','central_line','urinary_catheter','ng_tube',
                    'drain','tracheostomy','wound','pressure_sore','other')),
    site           varchar(80),
    size           varchar(30),
    inserted_at    timestamptz,
    inserted_by    uuid REFERENCES users(id),
    review_due_at  timestamptz,
    details        jsonb NOT NULL DEFAULT '{}',   -- wound stage, size cm, dressing
    checks         jsonb NOT NULL DEFAULT '[]',   -- [{at, by, condition, output_ml, photo}]
    removed_at     timestamptz,
    removed_by     uuid REFERENCES users(id),
    removal_reason varchar(200),
    status         varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','removed')),
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
  );

  CREATE INDEX idx_patient_devices_status_review ON patient_devices (hospital_id, encounter_id, status, review_due_at);
  ```
* **Prisma Model:**
  ```prisma
  model PatientDevice {
    id            String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
    hospitalId    String    @map("hospital_id") @db.Uuid
    patientId     String    @map("patient_id") @db.Uuid
    encounterId   String    @map("encounter_id") @db.Uuid
    deviceType    String    @map("device_type") @db.VarChar(20)
    site          String?   @db.VarChar(80)
    size          String?   @db.VarChar(30)
    insertedAt    DateTime? @map("inserted_at") @db.Timestamptz
    insertedBy    String?   @map("inserted_by") @db.Uuid
    reviewDueAt   DateTime? @map("review_due_at") @db.Timestamptz
    details       Json      @default("{}")
    checks        Json      @default("[]")
    removedAt     DateTime? @map("removed_at") @db.Timestamptz
    removedBy     String?   @map("removed_by") @db.Uuid
    removalReason String?   @map("removal_reason") @db.VarChar(200)
    status        String    @default("active") @db.VarChar(10)
    createdAt     DateTime  @default(now()) @map("created_at") @db.Timestamptz
    updatedAt     DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

    hospital      Hospital  @relation(fields: [hospitalId], references: [id])
    patient       Patient   @relation(fields: [patientId], references: [id])
    encounter     Encounter @relation(fields: [encounterId], references: [id])
    inserter      User?     @relation("DeviceInsertedBy", fields: [insertedBy], references: [id])
    remover       User?     @relation("DeviceRemovedBy", fields: [removedBy], references: [id])

    @@index([hospitalId, encounterId, status, reviewDueAt])
    @@map("patient_devices")
  }
  ```

---

### 3.4 Table 4: `incidents`
* **Purpose:** Clinical safety incident reporting, severity classification, and multidisciplinary review (shared across Nurse, Medical Officer of the Day / MOD, and Quality Committee).
* **SQL DDL:**
  ```sql
  CREATE TABLE incidents (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    hospital_id     uuid NOT NULL REFERENCES hospitals(id),
    branch_id       uuid REFERENCES locations(id),
    incident_no     varchar(20) NOT NULL,
    incident_type   varchar(25) NOT NULL CHECK (incident_type IN
                    ('fall','medication_error','wrong_patient','needle_stick',
                     'pressure_sore','transfusion_reaction','equipment_failure',
                     'violence','complaint','other')),
    patient_id      uuid REFERENCES patients(id),
    encounter_id    uuid REFERENCES encounters(id),
    occurred_at     timestamptz NOT NULL,
    location_id     uuid REFERENCES locations(id),
    description     text NOT NULL,
    harm_level      varchar(10) NOT NULL CHECK (harm_level IN ('none','minor','moderate','severe','death')),
    immediate_action text,
    informed        jsonb NOT NULL DEFAULT '[]',     -- [{role, user_id, at}]
    reported_by     uuid NOT NULL REFERENCES users(id),
    status          varchar(15) NOT NULL DEFAULT 'reported' CHECK (status IN ('reported','under_review','closed')),
    review          jsonb NOT NULL DEFAULT '{}',     -- findings, actions, reviewed_by, closed_at
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (hospital_id, incident_no)
  );
  ```
* **Prisma Model:**
  ```prisma
  model Incident {
    id              String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
    hospitalId      String    @map("hospital_id") @db.Uuid
    branchId        String?   @map("branch_id") @db.Uuid
    incidentNo      String    @map("incident_no") @db.VarChar(20)
    incidentType    String    @map("incident_type") @db.VarChar(25)
    patientId       String?   @map("patient_id") @db.Uuid
    encounterId     String?   @map("encounter_id") @db.Uuid
    occurredAt      DateTime  @map("occurred_at") @db.Timestamptz
    locationId      String?   @map("location_id") @db.Uuid
    description     String    @db.Text
    harmLevel       String    @map("harm_level") @db.VarChar(10)
    immediateAction String?   @map("immediate_action") @db.Text
    informed        Json      @default("[]")
    reportedBy      String    @map("reported_by") @db.Uuid
    status          String    @default("reported") @db.VarChar(15)
    review          Json      @default("{}")
    createdAt       DateTime  @default(now()) @map("created_at") @db.Timestamptz
    updatedAt       DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

    hospital        Hospital   @relation(fields: [hospitalId], references: [id])
    branch          Location?  @relation("IncidentBranch", fields: [branchId], references: [id])
    location        Location?  @relation("IncidentLocation", fields: [locationId], references: [id])
    patient         Patient?   @relation(fields: [patientId], references: [id])
    encounter       Encounter? @relation(fields: [encounterId], references: [id])
    reporter        User       @relation("IncidentReportedBy", fields: [reportedBy], references: [id])

    @@unique([hospitalId, incidentNo])
    @@map("incidents")
  }
  ```

---

### 3.5 Table 5: `controlled_drug_register`
* **Purpose:** Ward-level statutory register for narcotics and controlled drugs. Enforces shift balance verification, double-nurse counts at shift handover, and audit logs of each administration or wastage.
* **SQL DDL:**
  ```sql
  CREATE TABLE controlled_drug_register (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    hospital_id      uuid NOT NULL REFERENCES hospitals(id),
    ward_id          uuid NOT NULL REFERENCES locations(id),
    item_id          uuid NOT NULL REFERENCES items(id),
    shift_date       date NOT NULL,
    shift_name       varchar(30) NOT NULL,
    opening_balance  numeric(10,2) NOT NULL,
    received         numeric(10,2) NOT NULL DEFAULT 0,
    given            numeric(10,2) NOT NULL DEFAULT 0,   -- from administrations
    wasted           numeric(10,2) NOT NULL DEFAULT 0,
    returned         numeric(10,2) NOT NULL DEFAULT 0,
    closing_balance  numeric(10,2),
    counted_balance  numeric(10,2),
    checked_by       uuid[] NOT NULL DEFAULT '{}',        -- two nurses
    discrepancy      numeric(10,2),
    discrepancy_action text,
    entries          jsonb NOT NULL DEFAULT '[]',          -- [{type: receive|give|waste|return, qty, admin_id, witness, at}]
    status           varchar(15) NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','discrepancy')),
    created_at       timestamptz NOT NULL DEFAULT now(),
    UNIQUE (hospital_id, ward_id, item_id, shift_date, shift_name)
  );
  ```
* **Prisma Model:**
  ```prisma
  model ControlledDrugRegister {
    id                String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
    hospitalId        String    @map("hospital_id") @db.Uuid
    wardId            String    @map("ward_id") @db.Uuid
    itemId            String    @map("item_id") @db.Uuid
    shiftDate         DateTime  @map("shift_date") @db.Date
    shiftName         String    @map("shift_name") @db.VarChar(30)
    openingBalance    Decimal   @map("opening_balance") @db.Decimal(10, 2)
    received          Decimal   @default(0) @db.Decimal(10, 2)
    given             Decimal   @default(0) @db.Decimal(10, 2)
    wasted            Decimal   @default(0) @db.Decimal(10, 2)
    returned          Decimal   @default(0) @db.Decimal(10, 2)
    closingBalance    Decimal?  @map("closing_balance") @db.Decimal(10, 2)
    countedBalance    Decimal?  @map("counted_balance") @db.Decimal(10, 2)
    checkedBy         String[]  @default([]) @map("checked_by") @db.Uuid
    discrepancy       Decimal?  @db.Decimal(10, 2)
    discrepancyAction String?   @map("discrepancy_action") @db.Text
    entries           Json      @default("[]")
    status            String    @default("open") @db.VarChar(15)
    createdAt         DateTime  @default(now()) @map("created_at") @db.Timestamptz

    hospital          Hospital  @relation(fields: [hospitalId], references: [id])
    ward              Location  @relation("ControlledDrugWard", fields: [wardId], references: [id])
    item              Item      @relation(fields: [itemId], references: [id])

    @@unique([hospitalId, wardId, itemId, shiftDate, shiftName])
    @@map("controlled_drug_register")
  }
  ```

---

## 4. PostgreSQL Row-Level Security (RLS)

All 5 new tables enforce tenant data isolation via PostgreSQL RLS policies:
```sql
ALTER TABLE medication_administrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_administrations FORCE ROW LEVEL SECURITY;
CREATE POLICY med_admin_tenant_isolation ON medication_administrations
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE nurse_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE nurse_assignments FORCE ROW LEVEL SECURITY;
CREATE POLICY nurse_assign_tenant_isolation ON nurse_assignments
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE patient_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_devices FORCE ROW LEVEL SECURITY;
CREATE POLICY patient_devices_tenant_isolation ON patient_devices
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE incidents FORCE ROW LEVEL SECURITY;
CREATE POLICY incidents_tenant_isolation ON incidents
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE controlled_drug_register ENABLE ROW LEVEL SECURITY;
ALTER TABLE controlled_drug_register FORCE ROW LEVEL SECURITY;
CREATE POLICY controlled_drug_tenant_isolation ON controlled_drug_register
  FOR ALL USING (hospital_id = current_setting('app.hospital_id', true)::uuid);
```

---

## 5. Triggers for Immutability and Corrections

To comply with the strict rule that administrations and observations are never updated after save except for initial status transitions:

```sql
CREATE OR REPLACE FUNCTION trg_block_immutable_administration()
RETURNS TRIGGER AS $$
BEGIN
  -- Allow transitions from 'due' to execution statuses
  IF OLD.status = 'due' AND NEW.status IN ('given', 'not_given', 'held', 'refused', 'late', 'cancelled', 'in_progress') THEN
    RETURN NEW;
  END IF;

  -- Allow setting PRN effect on given dose
  IF OLD.status = 'given' AND OLD.prn_effect IS NULL AND NEW.prn_effect IS NOT NULL THEN
    RETURN NEW;
  END IF;

  -- Allow acknowledging doctor schedule changes
  IF OLD.change_flag = true AND NEW.change_ack_by IS NOT NULL THEN
    RETURN NEW;
  END IF;

  -- Allow updating transfusion reaction or vitals in transfusion JSON
  IF OLD.kind = 'transfusion' AND OLD.status IN ('in_progress', 'completed') THEN
    RETURN NEW;
  END IF;

  -- Otherwise, block any update to executed rows
  RAISE EXCEPTION 'Executed medication administration record is permanently immutable. Use strike-through correction.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER check_medication_administration_immutability
BEFORE UPDATE ON medication_administrations
FOR EACH ROW EXECUTE FUNCTION trg_block_immutable_administration();
```

---

## 6. Allowed Database Views

The following 4 views are explicitly authorized to optimize query performance without introducing shadow tables:

1. **`mar_view`**:
   Joins active `medication_orders` with corresponding `medication_administrations` for a given encounter and date, projecting scheduled administration slots, PRN records, and administration status.
2. **`ward_board_view`**:
   Aggregates ward beds (`locations`), current occupied encounters (`encounters`, `patients`), active `nurse_assignments`, latest EWS score (`observations`), and pending task/dose counts.
3. **`my_patients_view`**:
   Filters patients in beds assigned to the authenticated user for the current active shift, joined with allergies, care team, and pending orders.
4. **`io_balance_view`**:
   Aggregates intake observations and output observations grouped by shift and 24-hour periods, computing cumulative net fluid balance.

---

## 7. Audit & Concurrency Model

* **Concurrent Dose Safeguard:** Row-level locking (`SELECT ... FOR UPDATE`) is applied when transitioning an administration from `'due'` to `'given'`, preventing duplicate administration records when two nurses attempt to record simultaneously.
* **Controlled Drug Arithmetic:** Updating `controlled_drug_register` occurs in the same database transaction as the dose administration.
* **Incident Sequence Numbering:** Atomic generation uses `getNextSequenceNumber(hospitalId, 'incident')` with row-level locks on `hospital_settings.counters`.
