# Data Model Architecture: Hospital Marketing & Partnerships Portal Backend

## 1. Overview & Architectural Principles

This document defines the comprehensive **Data Model Architecture** for the **Marketing & Partnerships Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The data model strictly adheres to the following foundational invariants:

1. **Strict 7-New-Table Rule (PART T3.2):** Exactly 7 new tables are created:
   - `field_duty_sessions`: Tracks field duty shift lifecycles, tracking consent, start/end timestamps, start/end coordinates, checkout modes, travel distance, stationary stops, and visit statistics.
   - `location_points`: High-frequency breadcrumb location updates tied to an active duty session, including GPS coordinates, accuracy, battery status, and speed outlier detection. Purged based on retention policy.
   - `field_visits`: Planned and executed executive visits to referral partners or villages, recording check-in coordinates, completion details, photos, and offline sync idempotency tokens (`client_ref`).
   - `health_camps`: Outpatient medical screening camps, venue, team roster, screening services, budget approvals, participant screenings, QR slips, follow-ups, conversion tracking, and expense vouchers.
   - `leads`: Prospective patient enquiries across multi-channel sources, contact preferences, follow-up timeline, receptionist appointment requests, and patient conversion attribution.
   - `campaigns`: Marketing outreach campaigns via SMS, WhatsApp, or email, template linkage, non-clinical audience criteria, frozen recipient snapshots, quiet hours scheduling, manager sign-offs, and delivery analytics.
   - `feedback`: Patient post-encounter feedback collection, single-use token hashing, departmental rating breakdowns, comments, contact consent, automatic MOD complaint escalation, and signed testimonial curation.
   No other tables, shadow tables, or redundant entities are introduced.

2. **PostgreSQL Row-Level Security (RLS):** All 7 new tables include `hospital_id uuid NOT NULL REFERENCES hospitals(id)` with `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. All application queries execute within isolated tenant database sessions parameterized by `current_setting('app.hospital_id', true)::uuid`.

3. **Single Open Field Duty Session Invariant:** A PostgreSQL partial unique index ensures that an executive can have at most one open (`status = 'on_duty'`) field duty session at any given point in time:
   ```sql
   CREATE UNIQUE INDEX one_open_duty_per_user ON field_duty_sessions (user_id) WHERE status = 'on_duty';
   ```

4. **Unique Referral Code per Hospital:** Partner referral codes must be strictly unique within the hospital tenant:
   ```sql
   CREATE UNIQUE INDEX unique_partner_referral_code ON parties (hospital_id, (attributes->>'referral_code'))
     WHERE party_type = 'referral_partner';
   ```

5. **Financial Data Encryption at Rest:** Referral partner bank accounts, IFSC codes, UPI IDs, and PAN numbers are encrypted using AES-256-GCM (`payment_enc`) with an unencrypted last-4 suffix (`payment_last4`) for masked UI display. Decrypted data is exposed solely to the Accounts portal during voucher settlement.

6. **Statutory Clinical Isolation & Serializer Whitelisting:** The marketing database schema maintains zero relations with clinical diagnosis, progress notes, investigation findings, or prescription tables. Referral tracking views expose strictly whitelisted operational milestones (registration date, encounter type, admitted boolean, completed surgery boolean, discharge date, and optional bill total).

7. **Zero Hard Deletions:** All entities utilize status flags (`inactive`, `cancelled`, `closed`, `lost`). Field location points are the sole entity subject to statutory retention purging.

---

## 2. Changes to Existing Tables (PART T3.1)

### 2.1 Table: `parties`

```sql
-- 1. Add encrypted payment fields
ALTER TABLE parties
  ADD COLUMN IF NOT EXISTS payment_enc text,
  ADD COLUMN IF NOT EXISTS payment_last4 varchar(4);

-- 2. Extend party_type check constraint (if not already present)
ALTER TABLE parties DROP CONSTRAINT IF EXISTS parties_party_type_check;
ALTER TABLE parties ADD CONSTRAINT parties_party_type_check
  CHECK (party_type IN (
    'insurer', 'tpa', 'scheme', 'corporate', 'supplier',
    'referral_partner', 'lab_partner', 'reading_partner'
  ));

-- 3. Extend status check constraint to permit corporate prospect and lost stages
ALTER TABLE parties DROP CONSTRAINT IF EXISTS parties_status_check;
ALTER TABLE parties ADD CONSTRAINT parties_status_check
  CHECK (status IN ('active', 'inactive', 'prospect', 'lost'));

-- 4. Unique referral code index per hospital for referral partners
CREATE UNIQUE INDEX IF NOT EXISTS unique_partner_referral_code
  ON parties (hospital_id, (attributes->>'referral_code'))
  WHERE party_type = 'referral_partner';

-- 5. Composite index for rapid directory and pipeline filtering
CREATE INDEX IF NOT EXISTS idx_parties_hospital_type_status
  ON parties (hospital_id, party_type, status);
```

**Operational Justification:**
- `payment_enc` & `payment_last4`: Enables the referral coordinator to safely onboard partner banking details without exposing plaintext credentials to unauthorized staff. Accounts decrypts the payload for TDS and payout calculation.
- `status IN ('prospect', 'lost')`: Allows sales representatives to track corporate tie-up pipelines (`party_type = 'corporate'`) prior to formal contract signing, after which the status flips to `active`.
- `unique_partner_referral_code`: Guarantees deterministic, collision-free lookup when receptionists enter referral codes during patient intake.

---

### 2.2 Table: `patients`

```sql
-- 1. Add top-level marketing consent flag and opt-out timestamp
ALTER TABLE patients
  ADD COLUMN IF NOT EXISTS marketing_consent boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS marketing_opt_out_at timestamptz;

-- 2. Index for campaign audience evaluation and geographical segmentation
CREATE INDEX IF NOT EXISTS idx_patients_marketing_consent_city
  ON patients (hospital_id, marketing_consent, city);

-- 3. Backfill marketing_consent from existing consents JSON array
UPDATE patients
SET marketing_consent = true
WHERE consents @> '[{"kind": "marketing", "consented": true}]'
  AND marketing_consent = false;
```

**Operational Justification:**
- `marketing_consent`: Dedicated boolean column eliminates the need to evaluate slow JSONB array containment queries across large patient databases when computing campaign audiences.
- `marketing_opt_out_at`: Provides legal proof of the exact moment a patient withdrew consent for promotional communications.

---

### 2.3 Table: `encounters`

```sql
-- 1. Expression indexes for referral analytics, funnel tracking, and camp attribution
CREATE INDEX IF NOT EXISTS idx_encounters_referral_type_ref
  ON encounters (hospital_id, (referral->>'type'), (referral->>'ref_id'));

CREATE INDEX IF NOT EXISTS idx_encounters_referral_camp
  ON encounters (hospital_id, (referral->>'camp_id'));

CREATE INDEX IF NOT EXISTS idx_encounters_referral_lead
  ON encounters (hospital_id, (referral->>'lead_id'));
```

**Documented `referral` JSON Schema Keys:**
```json
{
  "type": "partner | employee | patient | outside_doctor | self | camp | lead | campaign",
  "ref_id": "uuid of partner / employee / patient party",
  "code": "PARTNER-1001",
  "name": "Dr. Ramesh Kumar, RMP",
  "camp_id": "uuid of health_camps",
  "lead_id": "uuid of leads",
  "campaign_id": "uuid of campaigns",
  "matched_by": "code | mobile | manual",
  "matched_at": "2026-11-26T10:00:00.000Z"
}
```

---

### 2.4 Table: `tasks`

```sql
-- 1. Expand task_type check constraint with Marketing cross-portal types
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_task_type_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_task_type_check CHECK (
  task_type IN (
    'housekeeping', 'mrd_deficiency', 'inspection_action', 'maintenance', 'repair',
    'nursing', 'sample_collection', 'recollection', 'home_collection', 'imaging_prep',
    'portable_request', 'it_ticket', 'access_request', 'round_issue', 'other',
    'referral_correction', 'appointment_request', 'commission_query', 'corporate_setup'
  )
);

CREATE INDEX IF NOT EXISTS idx_tasks_marketing_routing
  ON tasks (hospital_id, task_type, status);
```

**Operational Justification:**
- `'referral_correction'`: Dispatched to Reception when a referral coordinator requests re-linking an encounter to a partner.
- `'appointment_request'`: Dispatched to Reception when a lead expresses intent to book a consultation.
- `'commission_query'`: Dispatched to Accounts when a partner disputes an item on their monthly statement.
- `'corporate_setup'`: Dispatched to Hospital Admin when a corporate tie-up agreement is signed, prompting tariff and credit line configuration.

---

### 2.5 Table: `templates`

```sql
-- 1. Add provider template ID and category classification
ALTER TABLE templates
  ADD COLUMN IF NOT EXISTS provider_template_id varchar(100),
  ADD COLUMN IF NOT EXISTS category varchar(30) DEFAULT 'system';

ALTER TABLE templates DROP CONSTRAINT IF EXISTS templates_category_check;
ALTER TABLE templates ADD CONSTRAINT templates_category_check CHECK (
  category IN ('system', 'marketing', 'clinical', 'billing', 'notifications')
);
```

**Standard Marketing Template Codes:**
- `FEEDBACK_REQUEST`: Post-visit SMS/WhatsApp with signed feedback link.
- `PARTNER_CARD`: Partner onboarding notification with PDF link and QR code.
- `CAMP_SLIP`: Camp registration acknowledgment and QR referral slip.
- `REFERRAL_PARTNER_STATEMENT`: Monthly commission statement notification.
- `LIVE_TRACKING_CONSENT`: Field duty tracking disclosure and agreement text.

---

### 2.6 Table: `hospital_settings`

```sql
-- 1. Expand hospital settings section check constraint to include 'marketing'
ALTER TABLE hospital_settings DROP CONSTRAINT IF EXISTS hospital_settings_section_check;
ALTER TABLE hospital_settings ADD CONSTRAINT hospital_settings_section_check
  CHECK (section::text = ANY (ARRAY[
    'counters'::text, 'pricing'::text, 'clinical'::text, 'nursing'::text, 'mrd'::text,
    'store'::text, 'notifications'::text, 'inspections'::text, 'subscription'::text,
    'lab'::text, 'lab_interfaces'::text, 'print'::text, 'setup_wizard'::text, 'shifts'::text,
    'live_tracking'::text, 'escalation'::text, 'cash_ledger'::text, 'profile'::text,
    'opd'::text, 'numbering'::text, 'pharmacy'::text, 'billing'::text, 'radiology'::text,
    'pacs'::text, 'accounts'::text, 'hr'::text, 'it'::text, 'mod'::text,
    'marketing'::text
  ]::text[]));
```

---

## 3. The 7 New Marketing Tables (PART T3.2)

### 3.1 Table: `field_duty_sessions`

```sql
CREATE TABLE IF NOT EXISTS field_duty_sessions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  branch_id       uuid REFERENCES locations(id),
  user_id         uuid NOT NULL REFERENCES users(id),
  consent         jsonb NOT NULL,
  started_at      timestamptz NOT NULL DEFAULT now(),
  start_geo       jsonb,
  ended_at        timestamptz,
  end_geo         jsonb,
  end_mode        varchar(10) CHECK (end_mode IN ('manual', 'auto', 'admin')),
  status          varchar(10) NOT NULL DEFAULT 'on_duty' CHECK (status IN ('on_duty', 'ended')),
  summary         jsonb NOT NULL DEFAULT '{}',
  last_point_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Invariants
CREATE UNIQUE INDEX IF NOT EXISTS one_open_duty_per_user 
  ON field_duty_sessions (user_id) WHERE status = 'on_duty';

CREATE INDEX IF NOT EXISTS idx_field_duty_sessions_hospital_started
  ON field_duty_sessions (hospital_id, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_field_duty_sessions_user_status
  ON field_duty_sessions (hospital_id, user_id, status);
```

**JSON Schemas:**
- `consent`:
  ```json
  {
    "accepted_at": "2026-11-26T08:30:00.000Z",
    "template_version": "v1.0",
    "document": "I agree to transmit my live location during active field duty hours for travel reimbursement and route coordination."
  }
  ```
- `start_geo` / `end_geo`:
  ```json
  {
    "lat": 17.385044,
    "lng": 78.486671,
    "accuracy": 12.5
  }
  ```
- `summary`:
  ```json
  {
    "visits_count": 5,
    "distance_km": 28.45,
    "stops": [
      {
        "lat": 17.3912,
        "lng": 78.4901,
        "from": "2026-11-26T09:15:00.000Z",
        "to": "2026-11-26T09:50:00.000Z",
        "duration_minutes": 35
      }
    ],
    "points_count": 142
  }
  ```

---

### 3.2 Table: `location_points`

```sql
CREATE TABLE IF NOT EXISTS location_points (
  id           bigserial PRIMARY KEY,
  hospital_id  uuid NOT NULL REFERENCES hospitals(id),
  session_id   uuid NOT NULL REFERENCES field_duty_sessions(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id),
  recorded_at  timestamptz NOT NULL,
  received_at  timestamptz NOT NULL DEFAULT now(),
  lat          numeric(9,6) NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng          numeric(9,6) NOT NULL CHECK (lng BETWEEN -180 AND 180),
  accuracy_m   numeric(7,1),
  battery_pct  smallint CHECK (battery_pct BETWEEN 0 AND 100),
  is_outlier   boolean NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_location_points_session_recorded
  ON location_points (hospital_id, session_id, recorded_at);

CREATE INDEX IF NOT EXISTS idx_location_points_retention
  ON location_points (hospital_id, received_at);
```

---

### 3.3 Table: `field_visits`

```sql
CREATE TABLE IF NOT EXISTS field_visits (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  visit_no        varchar(20) NOT NULL,
  user_id         uuid NOT NULL REFERENCES users(id),
  session_id      uuid REFERENCES field_duty_sessions(id),
  partner_id      uuid REFERENCES parties(id),
  village         varchar(80),
  planned_date    date,
  planned         boolean NOT NULL DEFAULT true,
  purpose         varchar(20) NOT NULL CHECK (purpose IN (
                  'new_partner', 'relationship', 'camp_planning',
                  'follow_up', 'complaint', 'corporate', 'other'
  )),
  arrived_at      timestamptz,
  left_at         timestamptz,
  geo             jsonb,
  photos          jsonb NOT NULL DEFAULT '[]',
  people_met      text,
  notes           text,
  outcome         text,
  next_visit_date date,
  status          varchar(10) NOT NULL DEFAULT 'planned' CHECK (status IN (
                  'planned', 'in_progress', 'done', 'missed', 'cancelled'
  )),
  client_ref      varchar(64),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, visit_no),
  UNIQUE (hospital_id, user_id, client_ref)
);

CREATE INDEX IF NOT EXISTS idx_field_visits_user_planned
  ON field_visits (hospital_id, user_id, planned_date, status);

CREATE INDEX IF NOT EXISTS idx_field_visits_partner
  ON field_visits (hospital_id, partner_id);
```

**JSON Schemas:**
- `geo`: `{ "lat": 17.3850, "lng": 78.4866, "accuracy": 15.0 }`
- `photos`: `[ { "url": "/uploads/marketing/visits/pic1.jpg", "caption": "Clinic entrance", "taken_at": "2026-11-26T10:15:00.000Z" } ]`

---

### 3.4 Table: `health_camps`

```sql
CREATE TABLE IF NOT EXISTS health_camps (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id            uuid NOT NULL REFERENCES hospitals(id),
  camp_no                varchar(20) NOT NULL,
  camp_code              varchar(12) NOT NULL,
  name                   varchar(150) NOT NULL,
  camp_type              varchar(20) NOT NULL CHECK (camp_type IN (
                         'general', 'eye', 'diabetes_bp', 'gynaecology',
                         'paediatric', 'orthopaedic', 'specialist'
  )),
  camp_date              date NOT NULL,
  venue                  jsonb NOT NULL,
  organised_with         jsonb NOT NULL DEFAULT '{}',
  team                   jsonb NOT NULL DEFAULT '[]',
  services               jsonb NOT NULL DEFAULT '[]',
  target_participants    int,
  budget                 numeric(12,2),
  approval               jsonb NOT NULL DEFAULT '{}',
  status                 varchar(10) NOT NULL DEFAULT 'planned' CHECK (status IN (
                         'planned', 'approved', 'done', 'cancelled'
  )),
  participants           jsonb NOT NULL DEFAULT '[]',
  expenses               jsonb NOT NULL DEFAULT '[]',
  expense_payment_out_id uuid REFERENCES payments_out(id),
  report                 jsonb NOT NULL DEFAULT '{}',
  cancel_reason          text,
  created_by             uuid,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, camp_no),
  UNIQUE (hospital_id, camp_code)
);

CREATE INDEX IF NOT EXISTS idx_health_camps_participants_gin
  ON health_camps USING gin (participants jsonb_path_ops);

CREATE INDEX IF NOT EXISTS idx_health_camps_date_status
  ON health_camps (hospital_id, camp_date, status);
```

**JSON Schemas:**
- `venue`: `{ "village": "Kothapalli", "place": "Gram Panchayat Hall", "address": "Main Road, Kothapalli", "geo": { "lat": 17.412, "lng": 78.521 } }`
- `organised_with`: `{ "party_id": "uuid", "name": "Sri Satya Sai Trust", "type": "partner" }`
- `team`: `[ { "employee_id": "uuid", "name": "Dr. Ananya Rao", "role": "Physician" }, { "employee_id": "uuid", "name": "Nurse Sunita", "role": "Screening Nurse" } ]`
- `services`: `[ { "name": "Random Blood Sugar", "free": true, "charge": 0 }, { "name": "ECG", "free": false, "charge": 100 } ]`
- `approval`: `{ "manager_by": "uuid", "at": "timestamp", "admin_approval_id": "uuid" }`
- `participants`:
  ```json
  [
    {
      "pid": "P-001",
      "name": "Venkat Reddy",
      "age": 54,
      "gender": "male",
      "mobile": "9876543210",
      "village": "Kothapalli",
      "consent": { "follow_up": true, "messages": true },
      "screening": { "bp": "140/90", "sugar": "185 mg/dL", "weight_kg": 72 },
      "advice": "Visit Cardiology OPD for detailed evaluation",
      "slip_code": "CMP-2611-001",
      "followups": [
        { "at": "2026-11-28T10:00:00Z", "mode": "call", "result": "agreed_to_visit", "by": "uuid" }
      ],
      "matched_patient_id": "uuid",
      "matched_at": "2026-11-30T11:20:00Z",
      "admitted": true
    }
  ]
  ```
- `expenses`: `[ { "item": "Banner printing & sound", "amount": 2500.00, "bill_file": "/uploads/camps/bill1.pdf", "paid_by": "uuid" } ]`
- `report`: `{ "total_screened": 120, "abnormal_findings": 42, "hospital_visits": 18, "admissions": 3, "total_cost": 8500.00, "cost_per_visit": 472.22 }`

---

### 3.5 Table: `leads`

```sql
CREATE TABLE IF NOT EXISTS leads (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id          uuid NOT NULL REFERENCES hospitals(id),
  lead_no              varchar(20) NOT NULL,
  name                 varchar(150) NOT NULL,
  mobile               varchar(15) NOT NULL,
  village_city         varchar(80),
  interest             varchar(200),
  source               varchar(15) NOT NULL CHECK (source IN (
                       'phone', 'walk_in', 'website', 'whatsapp',
                       'camp', 'partner', 'corporate', 'social', 'other'
  )),
  source_ref           jsonb,
  consent_messages     boolean NOT NULL DEFAULT false,
  assigned_to          uuid REFERENCES users(id),
  status               varchar(25) NOT NULL DEFAULT 'new' CHECK (status IN (
                       'new', 'contacted', 'interested', 'appointment_requested',
                       'appointment_booked', 'visited', 'not_interested', 'closed'
  )),
  followups            jsonb NOT NULL DEFAULT '[]',
  next_followup_at     timestamptz,
  appointment_task_id  uuid REFERENCES tasks(id),
  matched_patient_id   uuid REFERENCES patients(id),
  matched_encounter_id uuid REFERENCES encounters(id),
  close_reason         text,
  created_by           uuid,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, lead_no)
);

CREATE INDEX IF NOT EXISTS idx_leads_hospital_mobile
  ON leads (hospital_id, mobile);

CREATE INDEX IF NOT EXISTS idx_leads_status_followup
  ON leads (hospital_id, status, next_followup_at);
```

**JSON Schemas:**
- `source_ref`: `{ "camp_id": "uuid", "partner_id": "uuid", "corporate_id": "uuid" }`
- `followups`: `[ { "at": "2026-11-26T12:00:00Z", "mode": "phone", "note": "Enquired about Total Knee Replacement package cost", "by": "uuid" } ]`

---

### 3.6 Table: `campaigns`

```sql
CREATE TABLE IF NOT EXISTS campaigns (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  campaign_no     varchar(20) NOT NULL,
  name            varchar(150) NOT NULL,
  purpose         varchar(20) NOT NULL CHECK (purpose IN (
                  'awareness', 'camp_invite', 'new_service',
                  'package_offer', 'greetings', 'camp_followup'
  )),
  channel         varchar(10) NOT NULL CHECK (channel IN ('sms', 'whatsapp', 'email')),
  template_id     uuid NOT NULL REFERENCES templates(id),
  audience        jsonb NOT NULL,
  audience_count  int,
  recipients      uuid[] NOT NULL DEFAULT '{}',
  recipient_refs  jsonb NOT NULL DEFAULT '[]',
  credits_needed  int,
  scheduled_at    timestamptz,
  approval        jsonb NOT NULL DEFAULT '{}',
  status          varchar(20) NOT NULL DEFAULT 'draft' CHECK (status IN (
                  'draft', 'pending_approval', 'approved',
                  'scheduled', 'sending', 'sent', 'cancelled'
  )),
  results         jsonb NOT NULL DEFAULT '{}',
  created_by      uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, campaign_no)
);

CREATE INDEX IF NOT EXISTS idx_campaigns_recipients_gin
  ON campaigns USING gin (recipients);

CREATE INDEX IF NOT EXISTS idx_campaigns_status_scheduled
  ON campaigns (hospital_id, status, scheduled_at);
```

**JSON Schemas:**
- `audience`:
  ```json
  {
    "kind": "patients | camp_participants | leads",
    "filters": {
      "city": ["Hyderabad", "Secunderabad"],
      "village": ["Kothapalli"],
      "age_from": 40,
      "age_to": 75,
      "gender": "all",
      "last_visit_from": "2026-01-01",
      "last_visit_to": "2026-06-30",
      "payer_type": ["cash"],
      "referral_source": ["partner"],
      "camp_id": "uuid"
    }
  }
  ```
- `recipient_refs`: `[ { "type": "camp_participant", "camp_id": "uuid", "pid": "P-001", "mobile": "9876543210" } ]`
- `approval`: `{ "approved_by": "uuid", "at": "timestamp", "comment": "Approved for dispatch outside quiet hours" }`
- `results`: `{ "sent": 450, "delivered": 435, "failed": 15, "opt_outs": 2, "replies": 18, "bookings": 12 }`

---

### 3.7 Table: `feedback`

```sql
CREATE TABLE IF NOT EXISTS feedback (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id           uuid NOT NULL REFERENCES hospitals(id),
  patient_id            uuid NOT NULL REFERENCES patients(id),
  encounter_id          uuid NOT NULL REFERENCES encounters(id),
  trigger               varchar(15) NOT NULL CHECK (trigger IN ('opd_completed', 'discharge', 'manual')),
  channel               varchar(10) NOT NULL CHECK (channel IN ('sms', 'whatsapp', 'email', 'in_person')),
  requested_at          timestamptz NOT NULL DEFAULT now(),
  token_hash            varchar(64),
  submitted_at          timestamptz,
  ratings               jsonb,
  recommend             boolean,
  comments              text,
  contact_consent       boolean NOT NULL DEFAULT false,
  complaint_incident_id uuid REFERENCES incidents(id),
  testimonial           jsonb,
  department_id         uuid REFERENCES departments(id),
  ward_id               uuid REFERENCES locations(id),
  status                varchar(10) NOT NULL DEFAULT 'requested' CHECK (status IN (
                        'requested', 'submitted', 'expired'
  )),
  UNIQUE (encounter_id, trigger)
);

CREATE INDEX IF NOT EXISTS idx_feedback_hospital_submitted
  ON feedback (hospital_id, submitted_at);

CREATE INDEX IF NOT EXISTS idx_feedback_token_hash
  ON feedback (token_hash) WHERE status = 'requested';
```

**JSON Schemas:**
- `ratings`:
  ```json
  {
    "overall": 4,
    "doctor": 5,
    "nursing": 4,
    "billing": 2,
    "cleanliness": 4,
    "food": 3,
    "waiting_time": 2
  }
  ```
- `testimonial`:
  ```json
  {
    "text": "Exceptional surgical care and very polite nursing staff.",
    "consent_document": "/uploads/marketing/testimonials/consent_doc.pdf",
    "approved_by": "uuid",
    "at": "2026-11-26T15:00:00.000Z"
  }
  ```

---

## 4. Row-Level Security (RLS) Policies

All 7 new tables enforce PostgreSQL Row-Level Security:

```sql
-- Enable and force RLS on all 7 tables
ALTER TABLE field_duty_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE field_duty_sessions FORCE ROW LEVEL SECURITY;

ALTER TABLE location_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE location_points FORCE ROW LEVEL SECURITY;

ALTER TABLE field_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE field_visits FORCE ROW LEVEL SECURITY;

ALTER TABLE health_camps ENABLE ROW LEVEL SECURITY;
ALTER TABLE health_camps FORCE ROW LEVEL SECURITY;

ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads FORCE ROW LEVEL SECURITY;

ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaigns FORCE ROW LEVEL SECURITY;

ALTER TABLE feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE feedback FORCE ROW LEVEL SECURITY;

-- Tenant isolation policies
CREATE POLICY field_duty_sessions_tenant_policy ON field_duty_sessions
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

CREATE POLICY location_points_tenant_policy ON location_points
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

CREATE POLICY field_visits_tenant_policy ON field_visits
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

CREATE POLICY health_camps_tenant_policy ON health_camps
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

CREATE POLICY leads_tenant_policy ON leads
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

CREATE POLICY campaigns_tenant_policy ON campaigns
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

CREATE POLICY feedback_tenant_policy ON feedback
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);
```

---

## 5. Prisma Schema Representations

The corresponding Prisma model additions for `prisma/schema.prisma`:

```prisma
// ─── 64. field_duty_sessions ──────────────────────────────────────────────────
model FieldDutySession {
  id          String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId  String    @map("hospital_id") @db.Uuid
  branchId    String?   @map("branch_id") @db.Uuid
  userId      String    @map("user_id") @db.Uuid
  consent     Json
  startedAt   DateTime  @default(now()) @map("started_at") @db.Timestamptz
  startGeo    Json?     @map("start_geo")
  endedAt     DateTime? @map("ended_at") @db.Timestamptz
  endGeo      Json?     @map("end_geo")
  endMode     String?   @map("end_mode") @db.VarChar(10)
  status      String    @default("on_duty") @db.VarChar(10)
  summary     Json      @default("{}")
  lastPointAt DateTime? @map("last_point_at") @db.Timestamptz
  createdAt   DateTime  @default(now()) @map("created_at") @db.Timestamptz

  hospital       Hospital        @relation(fields: [hospitalId], references: [id])
  branch         Location?       @relation("FieldDutyBranch", fields: [branchId], references: [id])
  user           User            @relation("FieldDutyUser", fields: [userId], references: [id])
  locationPoints LocationPoint[]
  visits         FieldVisit[]

  @@index([hospitalId, startedAt(sort: Desc)])
  @@map("field_duty_sessions")
}

// ─── 65. location_points ──────────────────────────────────────────────────────
model LocationPoint {
  id         BigInt   @id @default(autoincrement())
  hospitalId String   @map("hospital_id") @db.Uuid
  sessionId  String   @map("session_id") @db.Uuid
  userId     String   @map("user_id") @db.Uuid
  recordedAt DateTime @map("recorded_at") @db.Timestamptz
  receivedAt DateTime @default(now()) @map("received_at") @db.Timestamptz
  lat        Decimal  @db.Decimal(9, 6)
  lng        Decimal  @db.Decimal(9, 6)
  accuracyM  Decimal? @map("accuracy_m") @db.Decimal(7, 1)
  batteryPct Int?     @map("battery_pct") @db.SmallInt
  isOutlier  Boolean  @default(false) @map("is_outlier")

  hospital Hospital         @relation(fields: [hospitalId], references: [id])
  session  FieldDutySession @relation(fields: [sessionId], references: [id], onDelete: Cascade)
  user     User             @relation("UserLocationPoints", fields: [userId], references: [id])

  @@index([hospitalId, sessionId, recordedAt])
  @@index([hospitalId, receivedAt])
  @@map("location_points")
}

// ─── 66. field_visits ─────────────────────────────────────────────────────────
model FieldVisit {
  id            String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId    String    @map("hospital_id") @db.Uuid
  visitNo       String    @map("visit_no") @db.VarChar(20)
  userId        String    @map("user_id") @db.Uuid
  sessionId     String?   @map("session_id") @db.Uuid
  partnerId     String?   @map("partner_id") @db.Uuid
  village       String?   @db.VarChar(80)
  plannedDate   DateTime? @map("planned_date") @db.Date
  planned       Boolean   @default(true)
  purpose       String    @db.VarChar(20)
  arrivedAt     DateTime? @map("arrived_at") @db.Timestamptz
  leftAt        DateTime? @map("left_at") @db.Timestamptz
  geo           Json?
  photos        Json      @default("[]")
  peopleMet     String?   @map("people_met") @db.Text
  notes         String?   @db.Text
  outcome       String?   @db.Text
  nextVisitDate DateTime? @map("next_visit_date") @db.Date
  status        String    @default("planned") @db.VarChar(10)
  clientRef     String?   @map("client_ref") @db.VarChar(64)
  createdAt     DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt     DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital Hospital          @relation(fields: [hospitalId], references: [id])
  user     User              @relation("FieldVisitUser", fields: [userId], references: [id])
  session  FieldDutySession? @relation(fields: [sessionId], references: [id])
  partner  Party?            @relation("PartnerFieldVisits", fields: [partnerId], references: [id])

  @@unique([hospitalId, visitNo])
  @@unique([hospitalId, userId, clientRef])
  @@index([hospitalId, userId, plannedDate, status])
  @@index([hospitalId, partnerId])
  @@map("field_visits")
}

// ─── 67. health_camps ─────────────────────────────────────────────────────────
model HealthCamp {
  id                  String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId          String    @map("hospital_id") @db.Uuid
  campNo              String    @map("camp_no") @db.VarChar(20)
  campCode            String    @map("camp_code") @db.VarChar(12)
  name                String    @db.VarChar(150)
  campType            String    @map("camp_type") @db.VarChar(20)
  campDate            DateTime  @map("camp_date") @db.Date
  venue               Json
  organisedWith       Json      @default("{}") @map("organised_with")
  team                Json      @default("[]")
  services            Json      @default("[]")
  targetParticipants Int?      @map("target_participants")
  budget              Decimal?  @db.Decimal(12, 2)
  approval            Json      @default("{}")
  status              String    @default("planned") @db.VarChar(10)
  participants        Json      @default("[]")
  expenses            Json      @default("[]")
  expensePaymentOutId String?   @map("expense_payment_out_id") @db.Uuid
  report              Json      @default("{}")
  cancelReason        String?   @map("cancel_reason") @db.Text
  createdBy           String?   @map("created_by") @db.Uuid
  createdAt           DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt           DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital          Hospital    @relation(fields: [hospitalId], references: [id])
  expensePaymentOut PaymentOut? @relation("CampExpensePaymentOut", fields: [expensePaymentOutId], references: [id])

  @@unique([hospitalId, campNo])
  @@unique([hospitalId, campCode])
  @@map("health_camps")
}

// ─── 68. leads ────────────────────────────────────────────────────────────────
model Lead {
  id                 String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId         String    @map("hospital_id") @db.Uuid
  leadNo             String    @map("lead_no") @db.VarChar(20)
  name               String    @db.VarChar(150)
  mobile             String    @db.VarChar(15)
  villageCity        String?   @map("village_city") @db.VarChar(80)
  interest           String?   @db.VarChar(200)
  source             String    @db.VarChar(15)
  sourceRef          Json?     @map("source_ref")
  consentMessages    Boolean   @default(false) @map("consent_messages")
  assignedTo         String?   @map("assigned_to") @db.Uuid
  status             String    @default("new") @db.VarChar(25)
  followups          Json      @default("[]")
  nextFollowupAt     DateTime? @map("next_followup_at") @db.Timestamptz
  appointmentTaskId  String?   @map("appointment_task_id") @db.Uuid
  matchedPatientId   String?   @map("matched_patient_id") @db.Uuid
  matchedEncounterId String?   @map("matched_encounter_id") @db.Uuid
  closeReason        String?   @map("close_reason") @db.Text
  createdBy          String?   @map("created_by") @db.Uuid
  createdAt          DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt          DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital         Hospital   @relation(fields: [hospitalId], references: [id])
  assignee         User?      @relation("LeadAssignee", fields: [assignedTo], references: [id])
  appointmentTask  Task?      @relation("LeadAppointmentTask", fields: [appointmentTaskId], references: [id])
  matchedPatient   Patient?   @relation("LeadMatchedPatient", fields: [matchedPatientId], references: [id])
  matchedEncounter Encounter? @relation("LeadMatchedEncounter", fields: [matchedEncounterId], references: [id])

  @@unique([hospitalId, leadNo])
  @@index([hospitalId, mobile])
  @@index([hospitalId, status, nextFollowupAt])
  @@map("leads")
}

// ─── 69. campaigns ────────────────────────────────────────────────────────────
model Campaign {
  id            String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId    String    @map("hospital_id") @db.Uuid
  campaignNo    String    @map("campaign_no") @db.VarChar(20)
  name          String    @db.VarChar(150)
  purpose       String    @db.VarChar(20)
  channel       String    @db.VarChar(10)
  templateId    String    @map("template_id") @db.Uuid
  audience      Json
  audienceCount Int?      @map("audience_count")
  recipients    String[]  @default([]) @db.Uuid
  recipientRefs Json      @default("[]") @map("recipient_refs")
  creditsNeeded Int?      @map("credits_needed")
  scheduledAt   DateTime? @map("scheduled_at") @db.Timestamptz
  approval      Json      @default("{}")
  status        String    @default("draft") @db.VarChar(20)
  results       Json      @default("{}")
  createdBy     String?   @map("created_by") @db.Uuid
  createdAt     DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt     DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital Hospital @relation(fields: [hospitalId], references: [id])
  template Template @relation("CampaignTemplate", fields: [templateId], references: [id])

  @@unique([hospitalId, campaignNo])
  @@map("campaigns")
}

// ─── 70. feedback ─────────────────────────────────────────────────────────────
model Feedback {
  id                  String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId          String    @map("hospital_id") @db.Uuid
  patientId           String    @map("patient_id") @db.Uuid
  encounterId         String    @map("encounter_id") @db.Uuid
  trigger             String    @db.VarChar(15)
  channel             String    @db.VarChar(10)
  requestedAt         DateTime  @default(now()) @map("requested_at") @db.Timestamptz
  tokenHash           String?   @map("token_hash") @db.VarChar(64)
  submittedAt         DateTime? @map("submitted_at") @db.Timestamptz
  ratings             Json?
  recommend           Boolean?
  comments            String?   @db.Text
  contactConsent      Boolean   @default(false) @map("contact_consent")
  complaintIncidentId String?   @map("complaint_incident_id") @db.Uuid
  testimonial         Json?
  departmentId        String?   @map("department_id") @db.Uuid
  wardId              String?   @map("ward_id") @db.Uuid
  status              String    @default("requested") @db.VarChar(10)

  hospital          Hospital    @relation(fields: [hospitalId], references: [id])
  patient           Patient     @relation("PatientFeedback", fields: [patientId], references: [id])
  encounter         Encounter   @relation("EncounterFeedback", fields: [encounterId], references: [id])
  complaintIncident Incident?   @relation("FeedbackComplaintIncident", fields: [complaintIncidentId], references: [id])
  department        Department? @relation("FeedbackDepartment", fields: [departmentId], references: [id])
  ward              Location?   @relation("FeedbackWard", fields: [wardId], references: [id])

  @@unique([encounterId, trigger])
  @@index([hospitalId, submittedAt])
  @@map("feedback")
}
```

---

## 6. Allowed Read Views & Query Specifications

To maintain strict performance and zero clinical leakage without creating redundant physical tables, the marketing portal leverages high-performance parameterized query views:

1. **`referral_outcomes_view`:**
   - Joins `encounters` with `patients`, `parties` (`referral_partner`), linked IPD admissions (`parent_encounter_id`), completed `surgeries` records, and discharge metadata.
   - Whitelists: Patient initials, masked patient number (`UHID-***123`), referral partner code/name, visit date, visit type, department name, `admitted` (boolean), `surgery_done` (boolean), discharge date.
   - `procedure_name` is returned only when `hospital_settings.marketing.show_procedure_name = true`.
   - `bill_total` is returned only when `hospital_settings.marketing.show_bill_total = true`.

2. **`partner_stats_view`:**
   - Aggregates referrals count this month, total all-time referrals, last referral date, last visit date, and conversion to IPD/surgery for each active partner.

3. **`live_team_view`:**
   - Retrieves the latest non-outlier `location_point` for each active duty session (`status = 'on_duty'`), joined with executive user name, battery percentage, last updated timestamp, and current field visit check-in.

4. **`camp_conversion_view`:**
   - Aggregates camp participants array matching against `patients` and `encounters` by slip code and mobile number to report registered visits, OPD consultations, admissions, and cost-per-converted-visit.

5. **`campaign_results_view`:**
   - Correlates campaign dispatch timestamps with `integration_events` message delivery status (delivered, failed) and matches patient registrations within N days to compute booking attribution.

6. **`feedback_scores_view`:**
   - Computes Net Promoter Score (NPS) and category average ratings (doctor, nursing, billing, cleanliness, waiting time) grouped by department, inpatient ward, and calendar month.
