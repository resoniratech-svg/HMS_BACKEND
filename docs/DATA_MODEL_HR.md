# Data Model Architecture: HR Portal Backend

## 1. Overview & Architectural Principles

This document defines the comprehensive **Data Model Architecture** for the **HR Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The data model strictly complies with the following foundational architectural mandates:

1. **Strict 7-New-Table Rule (PART T3.2):** Exactly 7 new tables are created:
   * `employees` (Master employee records, encrypted personal/bank/statutory data, job profiles, salary history, credentials, documents)
   * `job_openings` (Recruitment positions, posts, requirements, salary ranges, approval states)
   * `candidates` (Applicants, resumes, interview evaluation rounds, offers, candidate-to-employee onboarding)
   * `leave_requests` (Leave applications, approval chains, roster conflict links, clinical handover delegation)
   * `attendance` (Daily attendance records, raw punch logs, late/overtime minutes, regularisation, month locking)
   * `payroll_runs` (Monthly payroll cycles, totals, approval states, Accounts disbursement linkage)
   * `payslips` (Immutable payslips, earnings/deductions breakdown, YTD figures, bank snapshots, release status)
   No other tables, shadow entities, or redundant tracking tables are permitted. All other HR capabilities leverage targeted non-breaking enhancements to existing tables.
2. **PostgreSQL Row-Level Security (RLS):** Every new table includes `hospital_id uuid NOT NULL REFERENCES hospitals(id)` with `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. Queries execute within isolated tenant database sessions parameterized by `current_setting('app.hospital_id', true)::uuid`. Application-level filtering (`where: { hospitalId }`) is enforced as defense-in-depth.
3. **Temporal Shift Overlap Prevention via Exclusion Constraints:**
   * PostgreSQL `btree_gist` extension is enabled.
   * The legacy `UNIQUE (user_id, starts_at)` constraint on `duty_roster` is replaced with an exclusion constraint per employee:
     ```sql
     EXCLUDE USING gist (
       employee_id WITH =,
       tstzrange(starts_at, ends_at) WITH &&
     ) WHERE (status IN ('draft', 'published') AND absent = false);
     ```
   * Guarantees at the database level that an employee cannot be rostered into overlapping active shifts.
4. **Single Source of Truth for Clinical Credentials:**
   * Clinical council registrations (medical, nursing, pharmacy) are tracked in `employees.credentials`.
   * Upon verification by HR, `users.profile.clinical` (`registration_no`, `registration_expiry`) is synchronized automatically for linked user accounts.
   * If a registration expires, the daily job updates `users.profile.clinical`, automatically suspending clinical write actions across doctor and nurse portals (HTTP 403 `CREDENTIAL_INVALID`).
5. **Decoupled Workforce Identity:**
   * Staff without system logins (e.g. housekeeping, ward attendants, security, drivers) are first-class `employees` records (`user_id` is nullable).
   * They can be rostered across shifts, have attendance recorded via biometric devices, and receive monthly payroll with full statutory compliance.
6. **Zero Physical Deletions:**
   * No employees, roster entries, leave requests, attendance logs, or payroll runs are physically deleted.
   * All mutations record versioned audit entries in JSONB `history` arrays containing timestamps, actor IDs, and business justifications.
7. **Exact Decimal Precision (Zero Floating Point):**
   * All monetary amounts (earnings, deductions, gross, net pay, advances, CTC) use PostgreSQL `numeric(12,2)`.
   * Attendance and leave day quantities use PostgreSQL `numeric(5,1)`.
   * All runtime calculations use exact Decimal arithmetic (`Prisma.Decimal` / `decimal.js`).
8. **Field-Level Encryption at Rest:**
   * Sensitive statutory numbers (PAN, Aadhaar, UAN, PF number, ESI number) are stored in `employees.statutory_enc` encrypted using AES-256-GCM.
   * Bank account details (account number, IFSC, bank name, branch) are stored in `employees.bank_enc` encrypted using AES-256-GCM.
   * Salary component amounts can be encrypted per component value if configured.
   * Unencrypted values are returned masked (`••••••••`), decrypted exclusively for authorized HR roles / the employee themself, and every unmasking event is logged in `audit_logs`.

---

## 2. Changes to Existing Tables (PART T3.1)

### 2.1 `duty_roster` (Shared Clinical & Operational Table)
* **Purpose:** Hospital-wide shift assignments determining who is on duty across all areas at any hour.
* **Why Changes are Needed:** Takes over from temporary Hospital Admin roster editing; enables non-login staff rostering, exclusion constraints, absence tracking, replacement linking, on-call rota, and multi-department area types, while keeping existing clinical readers working without interruption.
* **Schema Modifications:**
  * Add `employee_id uuid REFERENCES employees(id)` (made mandatory once backfill completes).
  * Alter `user_id uuid DROP NOT NULL` to allow staff without login accounts.
  * Add table constraint: `CHECK (user_id IS NOT NULL OR employee_id IS NOT NULL)`.
  * Add `area_type varchar(15) NOT NULL DEFAULT 'ward' CHECK (area_type IN ('ward','icu','nicu','ot','emergency','opd','reception','pharmacy','lab','radiology','accounts','mod','it','housekeeping','other'))`.
  * Add `area_ids uuid[] NOT NULL DEFAULT '{}'` (references `locations.id` or `departments.id`; existing `ward_ids` is preserved for backward compatibility and synchronized for ward types).
  * Add `speciality_code varchar(30)` (for clinical on-call rotas, e.g. `surgery`, `pediatrics`, `anesthesia`).
  * Add `duty_kind varchar(10) NOT NULL DEFAULT 'shift' CHECK (duty_kind IN ('shift','on_call','backup_on_call'))`.
  * Add `period_key varchar(10)` (e.g. `'2026-11'`, `'2026-W45'`).
  * Add `published_at timestamptz`, `published_by uuid REFERENCES users(id)`.
  * Add `absent boolean NOT NULL DEFAULT false`, `absent_reason varchar(60)`.
  * Add `replaced_by_id uuid REFERENCES duty_roster(id)`.
  * Add `override_reason text`.
  * Add `history jsonb NOT NULL DEFAULT '[]'`.
  * Update `status` CHECK constraint from legacy `('planned','completed','cancelled')` to `('draft','published','swapped','cancelled')`. Migrate existing `'planned'` records to `'published'`.
  * Drop legacy `UNIQUE (user_id, starts_at)` constraint.
  * Add GiST index and exclusion constraint:
    `EXCLUDE USING gist (employee_id WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE (status IN ('draft','published') AND absent = false)`
* **SQL DDL:**
  ```sql
  CREATE EXTENSION IF NOT EXISTS btree_gist;

  ALTER TABLE duty_roster
    ADD COLUMN IF NOT EXISTS employee_id uuid,
    ADD COLUMN IF NOT EXISTS area_type varchar(15) NOT NULL DEFAULT 'ward',
    ADD COLUMN IF NOT EXISTS area_ids uuid[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS speciality_code varchar(30),
    ADD COLUMN IF NOT EXISTS duty_kind varchar(10) NOT NULL DEFAULT 'shift',
    ADD COLUMN IF NOT EXISTS period_key varchar(10),
    ADD COLUMN IF NOT EXISTS published_at timestamptz,
    ADD COLUMN IF NOT EXISTS published_by uuid REFERENCES users(id),
    ADD COLUMN IF NOT EXISTS absent boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS absent_reason varchar(60),
    ADD COLUMN IF NOT EXISTS replaced_by_id uuid REFERENCES duty_roster(id),
    ADD COLUMN IF NOT EXISTS override_reason text,
    ADD COLUMN IF NOT EXISTS history jsonb NOT NULL DEFAULT '[]';

  ALTER TABLE duty_roster ALTER COLUMN user_id DROP NOT NULL;

  ALTER TABLE duty_roster DROP CONSTRAINT IF EXISTS duty_roster_user_or_employee_check;
  ALTER TABLE duty_roster ADD CONSTRAINT duty_roster_user_or_employee_check
    CHECK (user_id IS NOT NULL OR employee_id IS NOT NULL);

  ALTER TABLE duty_roster DROP CONSTRAINT IF EXISTS duty_roster_area_type_check;
  ALTER TABLE duty_roster ADD CONSTRAINT duty_roster_area_type_check
    CHECK (area_type IN ('ward','icu','nicu','ot','emergency','opd','reception','pharmacy','lab','radiology','accounts','mod','it','housekeeping','other'));

  ALTER TABLE duty_roster DROP CONSTRAINT IF EXISTS duty_roster_duty_kind_check;
  ALTER TABLE duty_roster ADD CONSTRAINT duty_roster_duty_kind_check
    CHECK (duty_kind IN ('shift','on_call','backup_on_call'));

  -- Migrate legacy status 'planned' -> 'published'
  UPDATE duty_roster SET status = 'published' WHERE status = 'planned';

  ALTER TABLE duty_roster DROP CONSTRAINT IF EXISTS duty_roster_status_check;
  ALTER TABLE duty_roster ADD CONSTRAINT duty_roster_status_check
    CHECK (status IN ('draft','published','swapped','cancelled'));

  -- Drop legacy unique constraint
  ALTER TABLE duty_roster DROP CONSTRAINT IF EXISTS duty_roster_user_id_starts_at_key;

  -- Add exclusion constraint (applied after employee backfill)
  CREATE INDEX IF NOT EXISTS idx_duty_roster_coverage
    ON duty_roster (hospital_id, status, starts_at, ends_at)
    WHERE absent = false;
  ```

### 2.2 `users` (System Users)
* **Purpose:** System authentication, credentials, and login governance.
* **Why Changes are Needed:** Keep `profile.clinical` synchronized from verified credentials in `employees.credentials` as the single source of truth, and record automated exit deactivation.
* **Schema Modifications:**
  * Existing fields `profile`, `exit_date`, `status` are utilized directly.
  * Verification/expiry of clinical credentials updates `users.profile.clinical` directly:
    `{ registration_no: string, registration_expiry: string, council_name: string, verified_at: string }`
  * Exit workflow sets `users.exit_date` and the daily exit job transitions `users.status = 'inactive'`.

### 2.3 `approvals` (Hospital Shared Workflow Approvals)
* **Purpose:** Multi-level administrative approvals.
* **Why Changes are Needed:** Support HR-specific approval chains for roster swaps, overrides, salary advances, payroll runs, exit settlements, and long leave requests.
* **Schema Modifications:**
  * Expand `approval_type` check constraint to include:
    `'roster_swap'`, `'roster_override'`, `'salary_advance'`, `'payroll_run'`, `'exit_settlement'`, `'leave_long'`.
* **SQL DDL:**
  ```sql
  ALTER TABLE approvals DROP CONSTRAINT IF EXISTS approvals_approval_type_check;
  ALTER TABLE approvals ADD CONSTRAINT approvals_approval_type_check
    CHECK (approval_type IN (
      'discount','refund','bill_cancellation','credit_discharge','rate_override','write_off',
      'roster_swap','roster_override','salary_advance','payroll_run','exit_settlement','leave_long'
    ));
  ```

### 2.4 `payments_out` (Accounts Disbursements)
* **Purpose:** Accounts Payable vouchers and financial disbursements.
* **Why Changes are Needed:** Accounts disburses staff payroll batches and exit settlements. Foreign key links to `payroll_runs` and `employees` ensure traceability.
* **Schema Modifications:**
  * Expand `payee_type` column length and check constraint to include:
    `'employee_settlement'`, `'salary_advance'`.
    *(Note: `payee_type` column widened from `varchar(15)` to `varchar(30)` to accommodate `employee_settlement` which is 19 chars).*
  * Add `payroll_run_id uuid REFERENCES payroll_runs(id)` (applied after `payroll_runs` table creation).
  * Add `employee_id uuid REFERENCES employees(id)` (applied after `employees` table creation).
* **SQL DDL:**
  ```sql
  -- Widen column type to varchar(30) to accommodate 'employee_settlement' (19 chars)
  ALTER TABLE payments_out ALTER COLUMN payee_type TYPE varchar(30);

  ALTER TABLE payments_out DROP CONSTRAINT IF EXISTS payments_out_payee_type_check;
  ALTER TABLE payments_out ADD CONSTRAINT payments_out_payee_type_check
    CHECK (payee_type IN (
      'supplier','salary_batch','doctor','referral_partner','partner','patient_refund',
      'statutory','other','employee_settlement','salary_advance'
    ));

  ALTER TABLE payments_out
    ADD COLUMN IF NOT EXISTS payroll_run_id uuid,
    ADD COLUMN IF NOT EXISTS employee_id uuid;
  ```

### 2.5 `hospital_settings` (Hospital Configuration)
* **Purpose:** Tenant configuration store.
* **Why Changes are Needed:** Houses HR section parameters: leave types, holiday calendars, roster rules, approval hierarchies, salary components, statutory slabs, and biometric device keys.
* **Schema Modifications:**
  * Add section `'hr'` to `hospital_settings`.
  * Structure of `hospital_settings.value` where `section = 'hr'`:
    ```json
    {
      "leave_types": [
        { "code": "CL", "name": "Casual Leave", "annual_entitlement": 12, "carry_forward_max": 0, "encashable": false },
        { "code": "SL", "name": "Sick Leave", "annual_entitlement": 12, "carry_forward_max": 0, "encashable": false },
        { "code": "EL", "name": "Earned Leave", "annual_entitlement": 15, "carry_forward_max": 30, "encashable": true },
        { "code": "ML", "name": "Maternity Leave", "annual_entitlement": 182, "carry_forward_max": 0, "encashable": false },
        { "code": "PL", "name": "Paternity Leave", "annual_entitlement": 15, "carry_forward_max": 0, "encashable": false },
        { "code": "CO", "name": "Compensatory Off", "annual_entitlement": 0, "carry_forward_max": 5, "encashable": false },
        { "code": "LWP", "name": "Leave Without Pay", "annual_entitlement": 0, "carry_forward_max": 0, "encashable": false },
        { "code": "DL", "name": "Duty Leave", "annual_entitlement": 10, "carry_forward_max": 0, "encashable": false }
      ],
      "holiday_calendars": {
        "2026": [
          { "date": "2026-01-26", "name": "Republic Day", "branch_ids": [] },
          { "date": "2026-08-15", "name": "Independence Day", "branch_ids": [] },
          { "date": "2026-10-02", "name": "Gandhi Jayanti", "branch_ids": [] }
        ]
      },
      "roster_rules": {
        "min_rest_hours_between_shifts": 11,
        "max_consecutive_nights": 3,
        "max_weekly_hours": 48,
        "occupancy_nurse_ratio_rule": "occupancy",
        "default_ward_nurse_ratio": 6,
        "icu_nurse_ratio": 1,
        "nicu_nurse_ratio": 2
      },
      "rotation_templates": [],
      "approval_chains": {
        "leave": { "levels": 1, "approver_role": "hod" },
        "roster_swap": { "levels": 1, "approver_role": "roster_manager" },
        "salary_advance": { "levels": 2, "approver_roles": ["hr_executive", "finance_manager"] },
        "payroll_run": { "levels": 2, "approver_roles": ["payroll_officer", "hospital_admin"] }
      },
      "salary_components": [
        { "code": "BASIC", "name": "Basic Salary", "type": "earning", "pf_applicable": true, "esi_applicable": true },
        { "code": "HRA", "name": "House Rent Allowance", "type": "earning", "pf_applicable": false, "esi_applicable": true },
        { "code": "CONV", "name": "Conveyance Allowance", "type": "earning", "pf_applicable": false, "esi_applicable": true },
        { "code": "SPEC", "name": "Special Allowance", "type": "earning", "pf_applicable": false, "esi_applicable": true },
        { "code": "OT", "name": "Overtime Pay", "type": "earning", "pf_applicable": false, "esi_applicable": true },
        { "code": "NIGHT", "name": "Night Shift Allowance", "type": "earning", "pf_applicable": false, "esi_applicable": true },
        { "code": "ONCALL", "name": "On-Call Allowance", "type": "earning", "pf_applicable": false, "esi_applicable": true }
      ],
      "statutory_settings": {
        "pf_enabled": true,
        "pf_employee_percent": 12.0,
        "pf_employer_percent": 12.0,
        "pf_wage_ceiling": 15000,
        "esi_enabled": true,
        "esi_employee_percent": 0.75,
        "esi_employer_percent": 3.25,
        "esi_wage_ceiling": 21000,
        "pt_enabled": true,
        "pt_state": "Telangana",
        "tds_method": "declared_monthly",
        "gratuity_eligible_years": 5
      },
      "notice_periods_days": {
        "permanent": 60,
        "probation": 30,
        "contract": 30,
        "consultant": 60,
        "visiting": 0,
        "trainee": 15
      },
      "exit_checklist_items": [
        "id_card_returned",
        "uniform_scrubs_returned",
        "access_keys_fobs_returned",
        "hospital_devices_returned",
        "department_handover_signed",
        "pharmacy_narcotics_cleared",
        "accounts_cash_cleared",
        "it_credentials_cleared"
      ],
      "attendance_rules": {
        "late_grace_minutes": 15,
        "half_day_minimum_hours": 4,
        "full_day_minimum_hours": 8,
        "overtime_threshold_minutes": 60,
        "night_shift_allowance_rate": 250.00,
        "on_call_allowance_rate": 500.00,
        "device_keys": []
      }
    }
    ```

### 2.6 `templates` (Hospital Document Templates)
* **Purpose:** System-wide document formatting templates.
* **Why Changes are Needed:** Support HR letters generated from templates.
* **Additions:** Add hospital template types:
  * `OFFER_LETTER` (Candidate job offer)
  * `APPOINTMENT_LETTER` (Staff formal appointment)
  * `RELIEVING_LETTER` (Exit formal relieving letter)
  * `EXPERIENCE_LETTER` (Service experience certificate)
  *(Note: `PAYSLIP` template already exists).*

---

## 3. The Exactly 7 New Tables (PART T3.2)

### 3.1 `employees`
Master employee records tracking clinical and non-clinical workforce. Encrypts sensitive personal, statutory, and banking data at field level.
```sql
CREATE TABLE employees (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id         uuid NOT NULL REFERENCES hospitals(id),
  branch_id           uuid REFERENCES locations(id),
  employee_code       varchar(20) NOT NULL,
  user_id             uuid UNIQUE REFERENCES users(id),
  full_name           varchar(150) NOT NULL,
  gender              varchar(10),
  dob                 date,
  mobile              varchar(15),
  email               varchar(160),
  personal            jsonb NOT NULL DEFAULT '{}',
  job                 jsonb NOT NULL DEFAULT '{}',
  joining_date        date,
  statutory_enc       text,
  bank_enc            text,
  salary              jsonb NOT NULL DEFAULT '[]',
  advances            jsonb NOT NULL DEFAULT '[]',
  credentials         jsonb NOT NULL DEFAULT '[]',
  trainings           jsonb NOT NULL DEFAULT '[]',
  documents           jsonb NOT NULL DEFAULT '[]',
  leave_entitlements  jsonb NOT NULL DEFAULT '{}',
  status              varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','on_notice','exited')),
  exit                jsonb NOT NULL DEFAULT '{}',
  history             jsonb NOT NULL DEFAULT '[]',
  created_by          uuid,
  updated_by          uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, employee_code)
);

CREATE INDEX idx_employees_hospital_status ON employees (hospital_id, status);
CREATE INDEX idx_employees_hospital_branch ON employees (hospital_id, branch_id);
CREATE INDEX idx_employees_user_id ON employees (user_id);
```

#### JSONB Structure Specifications:
* `personal`:
  ```json
  {
    "photo_file": "uploads/employees/photo.jpg",
    "blood_group": "O+",
    "current_address": { "line1": "...", "city": "Hyderabad", "state": "Telangana", "pincode": "500034" },
    "permanent_address": { "line1": "...", "city": "...", "state": "...", "pincode": "..." },
    "emergency_contact": { "name": "...", "relation": "Spouse", "mobile": "9876543210" }
  }
  ```
* `job`:
  ```json
  {
    "role_code": "nurse",
    "sub_role": "icu_nurse",
    "department_id": "uuid",
    "designation": "Senior Staff Nurse",
    "reporting_to": "employee_uuid",
    "employment_type": "permanent",
    "probation_end": "2026-05-01",
    "weekly_off_pattern": "sunday",
    "eligible_areas": ["ward_uuid", "icu_uuid"],
    "skills": ["icu_trained", "bls_certified", "ventilator_competent"]
  }
  ```
* `salary`: Array of versioned compensation revisions:
  ```json
  [
    {
      "effective_from": "2026-04-01",
      "ctc": 450000.00,
      "components": [
        { "code": "BASIC", "type": "earning", "amount": 20000.00, "basis": "monthly" },
        { "code": "HRA", "type": "earning", "amount": 10000.00, "basis": "monthly" },
        { "code": "SPEC", "type": "earning", "amount": 7500.00, "basis": "monthly" }
      ],
      "reason": "Annual Increment",
      "by": "user_uuid",
      "created_at": "2026-03-25T10:00:00Z"
    }
  ]
  ```
* `advances`:
  ```json
  [
    {
      "id": "uuid",
      "amount": 30000.00,
      "approval_id": "approval_uuid",
      "paid_ref": "VCH-000123",
      "recovery_per_month": 5000.00,
      "balance": 15000.00
    }
  ]
  ```
* `credentials`: Single source for council registrations:
  ```json
  [
    {
      "id": "uuid",
      "type": "medical_council",
      "number": "TSMC/2018/12345",
      "body": "Telangana State Medical Council",
      "issue_date": "2018-05-15",
      "expiry_date": "2028-05-14",
      "document": "uploads/credentials/tsmc.pdf",
      "verified_by": "user_uuid",
      "verified_at": "2026-01-10T11:00:00Z",
      "status": "valid"
    }
  ]
  ```
* `leave_entitlements`:
  ```json
  {
    "2026": {
      "CL": { "entitled": 12, "carried": 0, "taken": 3, "balance": 9 },
      "SL": { "entitled": 12, "carried": 0, "taken": 1, "balance": 11 },
      "EL": { "entitled": 15, "carried": 5, "taken": 0, "balance": 20 }
    }
  }
  ```

---

### 3.2 `job_openings`
Recruitment vacancies and staffing requisitions.
```sql
CREATE TABLE job_openings (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  opening_no      varchar(20) NOT NULL,
  position        varchar(120) NOT NULL,
  role_code       varchar(30),
  department_id   uuid REFERENCES departments(id),
  branch_id       uuid REFERENCES locations(id),
  posts           int NOT NULL CHECK (posts > 0),
  employment_type varchar(15) NOT NULL,
  requirements    jsonb NOT NULL DEFAULT '{}',
  salary_range    jsonb,
  status          varchar(10) NOT NULL DEFAULT 'open' CHECK (status IN ('open','on_hold','filled','closed')),
  requested_by    uuid REFERENCES users(id),
  approved_by     uuid REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, opening_no)
);

CREATE INDEX idx_job_openings_hospital_status ON job_openings (hospital_id, status);
CREATE INDEX idx_job_openings_dept ON job_openings (hospital_id, department_id);
```

---

### 3.3 `candidates`
Applicants across recruitment pipeline stages.
```sql
CREATE TABLE candidates (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id    uuid NOT NULL REFERENCES hospitals(id),
  opening_id     uuid NOT NULL REFERENCES job_openings(id),
  full_name      varchar(150) NOT NULL,
  mobile         varchar(15),
  email          varchar(160),
  source         varchar(15) CHECK (source IN ('advertisement','referral','agency','walk_in','other')),
  resume         jsonb,
  details        jsonb NOT NULL DEFAULT '{}',
  stage          varchar(20) NOT NULL DEFAULT 'applied' CHECK (stage IN
                 ('applied','shortlisted','interview_scheduled','interviewed','selected',
                  'offered','offer_accepted','joined','rejected','withdrawn','offer_declined')),
  interviews     jsonb NOT NULL DEFAULT '[]',
  offer          jsonb,
  employee_id    uuid REFERENCES employees(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_candidates_pipeline ON candidates (hospital_id, opening_id, stage);
CREATE INDEX idx_candidates_employee_id ON candidates (employee_id);
```

---

### 3.4 `leave_requests`
Leave applications, multi-tier approvals, roster conflict mapping, and doctor clinical handover delegations.
```sql
CREATE TABLE leave_requests (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id      uuid NOT NULL REFERENCES hospitals(id),
  request_no       varchar(20) NOT NULL,
  employee_id      uuid NOT NULL REFERENCES employees(id),
  leave_type       varchar(20) NOT NULL,
  from_date        date NOT NULL,
  to_date          date NOT NULL CHECK (to_date >= from_date),
  half_day         varchar(10) CHECK (half_day IN ('first_half','second_half')),
  days             numeric(5,1) NOT NULL,
  reason           text,
  document         jsonb,
  handover_to      uuid REFERENCES employees(id),
  status           varchar(12) NOT NULL DEFAULT 'pending' CHECK (status IN
                   ('pending','approved','rejected','cancelled','shortened')),
  approval_chain   jsonb NOT NULL DEFAULT '[]',
  roster_conflicts jsonb NOT NULL DEFAULT '[]',
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, request_no)
);

CREATE INDEX idx_leave_requests_employee_dates ON leave_requests (hospital_id, employee_id, from_date, to_date);
CREATE INDEX idx_leave_requests_status ON leave_requests (hospital_id, status);
```

---

### 3.5 `attendance`
Daily attendance records matched against published roster shifts, capturing raw punch logs, calculated exceptions, and month-lock state.
```sql
CREATE TABLE attendance (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id      uuid NOT NULL REFERENCES hospitals(id),
  employee_id      uuid NOT NULL REFERENCES employees(id),
  work_date        date NOT NULL,
  roster_ids       uuid[] NOT NULL DEFAULT '{}',
  punches          jsonb NOT NULL DEFAULT '[]',
  first_in         timestamptz,
  last_out         timestamptz,
  status           varchar(12) NOT NULL CHECK (status IN
                   ('present','late','early_leave','absent','leave','weekly_off',
                    'holiday','on_duty','half_day')),
  late_minutes     int NOT NULL DEFAULT 0,
  overtime_minutes int NOT NULL DEFAULT 0,
  night_shift      boolean NOT NULL DEFAULT false,
  on_call_count    int NOT NULL DEFAULT 0,
  regularisation   jsonb,
  locked           boolean NOT NULL DEFAULT false,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, employee_id, work_date)
);

CREATE INDEX idx_attendance_hospital_date ON attendance (hospital_id, work_date, status);
CREATE INDEX idx_attendance_employee_date ON attendance (hospital_id, employee_id, work_date);
CREATE INDEX idx_attendance_locked ON attendance (hospital_id, work_date, locked);
```

---

### 3.6 `payroll_runs`
Monthly payroll calculation cycles, departmental cost summaries, approval status, and Accounts disbursement voucher linkage.
```sql
CREATE TABLE payroll_runs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  branch_id       uuid REFERENCES locations(id),
  month           date NOT NULL,
  run_no          int NOT NULL DEFAULT 1,
  status          varchar(20) NOT NULL DEFAULT 'draft' CHECK (status IN
                  ('draft','approved','sent_to_accounts','paid','payslips_released','superseded')),
  totals          jsonb NOT NULL DEFAULT '{}',
  approvals       jsonb NOT NULL DEFAULT '[]',
  rerun_reason    text,
  payment_out_id  uuid REFERENCES payments_out(id),
  created_by      uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, branch_id, month, run_no)
);

CREATE UNIQUE INDEX one_active_payroll_per_month ON payroll_runs (hospital_id, branch_id, month)
  WHERE status <> 'superseded';
CREATE INDEX idx_payroll_runs_status ON payroll_runs (hospital_id, status);
```

---

### 3.7 `payslips`
Employee monthly payslips generated from approved payroll runs. Payslips of a paid/released run are immutable.
```sql
CREATE TABLE payslips (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id       uuid NOT NULL REFERENCES hospitals(id),
  payroll_run_id    uuid NOT NULL REFERENCES payroll_runs(id),
  employee_id       uuid NOT NULL REFERENCES employees(id),
  days_in_month     numeric(5,1) NOT NULL,
  payable_days      numeric(5,1) NOT NULL,
  lop_days          numeric(5,1) NOT NULL DEFAULT 0,
  earnings          jsonb NOT NULL,
  deductions        jsonb NOT NULL,
  employer_contrib  jsonb NOT NULL DEFAULT '[]',
  gross             numeric(12,2) NOT NULL,
  total_deductions  numeric(12,2) NOT NULL,
  net_pay           numeric(12,2) NOT NULL,
  ytd               jsonb NOT NULL DEFAULT '{}',
  bank_snapshot_enc text,
  released_at       timestamptz,
  file              jsonb,
  UNIQUE (payroll_run_id, employee_id)
);

CREATE INDEX idx_payslips_employee ON payslips (hospital_id, employee_id);
CREATE INDEX idx_payslips_run ON payslips (hospital_id, payroll_run_id);
```

---

## 4. Analytical Views (PART T3.2)

To maintain database cleanliness without adding non-essential tables, the following 5 analytical views are permitted:

### 4.1 `on_duty_now_view`
Used across every portal (doctor rounds, nurse assignments, alerts escalation, bed-flow) to determine who is actively on duty right now:
```sql
CREATE OR REPLACE VIEW on_duty_now_view AS
SELECT
  dr.id AS roster_id,
  dr.hospital_id,
  dr.employee_id,
  dr.user_id,
  e.full_name AS employee_name,
  e.job->>'role_code' AS role_code,
  e.job->>'sub_role' AS sub_role,
  dr.area_type,
  dr.area_ids,
  dr.ward_ids,
  dr.shift_name,
  dr.starts_at,
  dr.ends_at,
  dr.duty_kind,
  dr.speciality_code
FROM duty_roster dr
JOIN employees e ON dr.employee_id = e.id
WHERE dr.status = 'published'
  AND dr.absent = false
  AND now() >= dr.starts_at
  AND now() <= dr.ends_at;
```

### 4.2 `roster_coverage_view`
Compares required vs assigned vs absent staffing per area and shift:
```sql
CREATE OR REPLACE VIEW roster_coverage_view AS
SELECT
  dr.hospital_id,
  dr.duty_date,
  dr.area_type,
  dr.shift_name,
  COUNT(dr.id) FILTER (WHERE dr.status = 'published' AND dr.absent = false) AS assigned_count,
  COUNT(dr.id) FILTER (WHERE dr.absent = true) AS absent_count,
  COUNT(dr.replaced_by_id) AS replaced_count
FROM duty_roster dr
GROUP BY dr.hospital_id, dr.duty_date, dr.area_type, dr.shift_name;
```

### 4.3 `leave_balance_view`
Consolidates leave entitlements and taken balances per employee per calendar year:
```sql
CREATE OR REPLACE VIEW leave_balance_view AS
SELECT
  e.id AS employee_id,
  e.hospital_id,
  e.employee_code,
  e.full_name,
  e.leave_entitlements
FROM employees e;
```

### 4.4 `headcount_view`
Workforce aggregation by role, department, branch, and status:
```sql
CREATE OR REPLACE VIEW headcount_view AS
SELECT
  e.hospital_id,
  e.branch_id,
  e.job->>'department_id' AS department_id,
  e.job->>'role_code' AS role_code,
  e.job->>'employment_type' AS employment_type,
  e.status,
  COUNT(e.id) AS count
FROM employees e
GROUP BY e.hospital_id, e.branch_id, e.job->>'department_id', e.job->>'role_code', e.job->>'employment_type', e.status;
```

### 4.5 `payroll_cost_view`
Monthly payroll expenditure breakdown by department and salary components:
```sql
CREATE OR REPLACE VIEW payroll_cost_view AS
SELECT
  pr.hospital_id,
  pr.branch_id,
  pr.month,
  pr.status,
  pr.totals->>'gross' AS total_gross,
  pr.totals->>'net' AS total_net,
  pr.totals->>'employer_pf' AS total_employer_pf,
  pr.totals->>'employer_esi' AS total_employer_esi
FROM payroll_runs pr
WHERE pr.status IN ('approved', 'sent_to_accounts', 'paid', 'payslips_released');
```

---

## 5. PostgreSQL Row-Level Security (RLS) Policies

All 7 new tables enforce PostgreSQL Row-Level Security:
```sql
ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE employees FORCE ROW LEVEL SECURITY;
CREATE POLICY employees_tenant_isolation ON employees
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE job_openings ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_openings FORCE ROW LEVEL SECURITY;
CREATE POLICY job_openings_tenant_isolation ON job_openings
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE candidates FORCE ROW LEVEL SECURITY;
CREATE POLICY candidates_tenant_isolation ON candidates
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE leave_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY leave_requests_tenant_isolation ON leave_requests
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance FORCE ROW LEVEL SECURITY;
CREATE POLICY attendance_tenant_isolation ON attendance
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE payroll_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY payroll_runs_tenant_isolation ON payroll_runs
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE payslips ENABLE ROW LEVEL SECURITY;
ALTER TABLE payslips FORCE ROW LEVEL SECURITY;
CREATE POLICY payslips_tenant_isolation ON payslips
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);
```

---

## 6. Prisma Schema Models Specification

```prisma
// ─── 61. employees ────────────────────────────────────────────────────────────
model Employee {
  id                String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId        String    @map("hospital_id") @db.Uuid
  branchId          String?   @map("branch_id") @db.Uuid
  employeeCode      String    @map("employee_code") @db.VarChar(20)
  userId            String?   @unique @map("user_id") @db.Uuid
  fullName          String    @map("full_name") @db.VarChar(150)
  gender            String?   @db.VarChar(10)
  dob               DateTime? @db.Date
  mobile            String?   @db.VarChar(15)
  email             String?   @db.VarChar(160)
  personal          Json      @default("{}")
  job               Json      @default("{}")
  joiningDate       DateTime? @map("joining_date") @db.Date
  statutoryEnc      String?   @map("statutory_enc") @db.Text
  bankEnc           String?   @map("bank_enc") @db.Text
  salary            Json      @default("[]")
  advances          Json      @default("[]")
  credentials       Json      @default("[]")
  trainings         Json      @default("[]")
  documents         Json      @default("[]")
  leaveEntitlements Json      @default("{}") @map("leave_entitlements")
  status            String    @default("active") @db.VarChar(10)
  exit              Json      @default("{}")
  history           Json      @default("[]")
  createdBy         String?   @map("created_by") @db.Uuid
  updatedBy         String?   @map("updated_by") @db.Uuid
  createdAt         DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt         DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital          Hospital       @relation(fields: [hospitalId], references: [id])
  branch            Location?      @relation(fields: [branchId], references: [id])
  user              User?          @relation(fields: [userId], references: [id])
  dutyRosters       DutyRoster[]   @relation("DutyRosterEmployee")
  leaveRequests     LeaveRequest[] @relation("LeaveRequestEmployee")
  handoverLeaves    LeaveRequest[] @relation("LeaveRequestHandover")
  attendances       Attendance[]   @relation("AttendanceEmployee")
  payslips          Payslip[]      @relation("PayslipEmployee")
  candidates        Candidate[]    @relation("CandidateEmployee")
  paymentsOut       PaymentOut[]   @relation("PaymentOutEmployee")

  @@unique([hospitalId, employeeCode])
  @@index([hospitalId, status])
  @@index([hospitalId, branchId])
  @@map("employees")
}

// ─── 62. job_openings ─────────────────────────────────────────────────────────
model JobOpening {
  id             String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId     String    @map("hospital_id") @db.Uuid
  openingNo      String    @map("opening_no") @db.VarChar(20)
  position       String    @db.VarChar(120)
  roleCode       String?   @map("role_code") @db.VarChar(30)
  departmentId   String?   @map("department_id") @db.Uuid
  branchId       String?   @map("branch_id") @db.Uuid
  posts          Int
  employmentType String    @map("employment_type") @db.VarChar(15)
  requirements   Json      @default("{}")
  salaryRange    Json?     @map("salary_range")
  status         String    @default("open") @db.VarChar(10)
  requestedBy    String?   @map("requested_by") @db.Uuid
  approvedBy     String?   @map("approved_by") @db.Uuid
  createdAt      DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt      DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital       Hospital    @relation(fields: [hospitalId], references: [id])
  department     Department? @relation(fields: [departmentId], references: [id])
  branch         Location?   @relation(fields: [branchId], references: [id])
  requester      User?       @relation("JobOpeningRequester", fields: [requestedBy], references: [id])
  approver       User?       @relation("JobOpeningApprover", fields: [approvedBy], references: [id])
  candidates     Candidate[]

  @@unique([hospitalId, openingNo])
  @@index([hospitalId, status])
  @@map("job_openings")
}

// ─── 63. candidates ───────────────────────────────────────────────────────────
model Candidate {
  id          String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId  String    @map("hospital_id") @db.Uuid
  openingId   String    @map("opening_id") @db.Uuid
  fullName    String    @map("full_name") @db.VarChar(150)
  mobile      String?   @db.VarChar(15)
  email       String?   @db.VarChar(160)
  source      String?   @db.VarChar(15)
  resume      Json?
  details     Json      @default("{}")
  stage       String    @default("applied") @db.VarChar(20)
  interviews  Json      @default("[]")
  offer       Json?
  employeeId  String?   @map("employee_id") @db.Uuid
  createdAt   DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt   DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital    Hospital    @relation(fields: [hospitalId], references: [id])
  opening     JobOpening  @relation(fields: [openingId], references: [id])
  employee    Employee?   @relation("CandidateEmployee", fields: [employeeId], references: [id])

  @@index([hospitalId, openingId, stage])
  @@map("candidates")
}

// ─── 64. leave_requests ───────────────────────────────────────────────────────
model LeaveRequest {
  id              String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId      String    @map("hospital_id") @db.Uuid
  requestNo       String    @map("request_no") @db.VarChar(20)
  employeeId      String    @map("employee_id") @db.Uuid
  leaveType       String    @map("leave_type") @db.VarChar(20)
  fromDate        DateTime  @map("from_date") @db.Date
  toDate          DateTime  @map("to_date") @db.Date
  halfDay         String?   @map("half_day") @db.VarChar(10)
  days            Decimal   @db.Decimal(5, 1)
  reason          String?   @db.Text
  document        Json?
  handoverTo      String?   @map("handover_to") @db.Uuid
  status          String    @default("pending") @db.VarChar(12)
  approvalChain   Json      @default("[]") @map("approval_chain")
  rosterConflicts Json      @default("[]") @map("roster_conflicts")
  createdAt       DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt       DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital        Hospital  @relation(fields: [hospitalId], references: [id])
  employee        Employee  @relation("LeaveRequestEmployee", fields: [employeeId], references: [id])
  handover        Employee? @relation("LeaveRequestHandover", fields: [handoverTo], references: [id])

  @@unique([hospitalId, requestNo])
  @@index([hospitalId, employeeId, fromDate])
  @@map("leave_requests")
}

// ─── 65. attendance ───────────────────────────────────────────────────────────
model Attendance {
  id              String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId      String    @map("hospital_id") @db.Uuid
  employeeId      String    @map("employee_id") @db.Uuid
  workDate        DateTime  @map("work_date") @db.Date
  rosterIds       String[]  @default([]) @map("roster_ids") @db.Uuid
  punches         Json      @default("[]")
  firstIn         DateTime? @map("first_in") @db.Timestamptz
  lastOut         DateTime? @map("last_out") @db.Timestamptz
  status          String    @db.VarChar(12)
  lateMinutes     Int       @default(0) @map("late_minutes")
  overtimeMinutes Int       @default(0) @map("overtime_minutes")
  nightShift      Boolean   @default(false) @map("night_shift")
  onCallCount     Int       @default(0) @map("on_call_count")
  regularisation  Json?
  locked          Boolean   @default(false)
  updatedAt       DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital        Hospital  @relation(fields: [hospitalId], references: [id])
  employee        Employee  @relation("AttendanceEmployee", fields: [employeeId], references: [id])

  @@unique([hospitalId, employeeId, workDate])
  @@index([hospitalId, workDate, status])
  @@map("attendance")
}

// ─── 66. payroll_runs ─────────────────────────────────────────────────────────
model PayrollRun {
  id             String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId     String    @map("hospital_id") @db.Uuid
  branchId       String?   @map("branch_id") @db.Uuid
  month          DateTime  @db.Date
  runNo          Int       @default(1) @map("run_no")
  status         String    @default("draft") @db.VarChar(20)
  totals         Json      @default("{}")
  approvals      Json      @default("[]")
  rerunReason    String?   @map("rerun_reason") @db.Text
  paymentOutId   String?   @map("payment_out_id") @db.Uuid
  createdBy      String?   @map("created_by") @db.Uuid
  createdAt      DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt      DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital       Hospital    @relation(fields: [hospitalId], references: [id])
  branch         Location?   @relation(fields: [branchId], references: [id])
  paymentOut     PaymentOut? @relation("PayrollPaymentOut", fields: [paymentOutId], references: [id])
  payslips       Payslip[]
  paymentsOut    PaymentOut[] @relation("PaymentOutPayrollRun")

  @@unique([hospitalId, branchId, month, runNo])
  @@index([hospitalId, status])
  @@map("payroll_runs")
}

// ─── 67. payslips ─────────────────────────────────────────────────────────────
model Payslip {
  id              String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId      String    @map("hospital_id") @db.Uuid
  payrollRunId    String    @map("payroll_run_id") @db.Uuid
  employeeId      String    @map("employee_id") @db.Uuid
  daysInMonth     Decimal   @map("days_in_month") @db.Decimal(5, 1)
  payableDays     Decimal   @map("payable_days") @db.Decimal(5, 1)
  lopDays         Decimal   @default(0) @map("lop_days") @db.Decimal(5, 1)
  earnings        Json
  deductions      Json
  employerContrib Json      @default("[]") @map("employer_contrib")
  gross           Decimal   @db.Decimal(12, 2)
  totalDeductions Decimal   @map("total_deductions") @db.Decimal(12, 2)
  netPay          Decimal   @map("net_pay") @db.Decimal(12, 2)
  ytd             Json      @default("{}")
  bankSnapshotEnc String?   @map("bank_snapshot_enc") @db.Text
  releasedAt      DateTime? @map("released_at") @db.Timestamptz
  file            Json?

  hospital        Hospital   @relation(fields: [hospitalId], references: [id])
  payrollRun      PayrollRun @relation(fields: [payrollRunId], references: [id])
  employee        Employee   @relation("PayslipEmployee", fields: [employeeId], references: [id])

  @@unique([payrollRunId, employeeId])
  @@index([hospitalId, employeeId])
  @@map("payslips")
}
```
