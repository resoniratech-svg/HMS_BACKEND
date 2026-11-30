-- Marketing & Partnerships Portal Backend Migration
-- Exactly 7 New Tables (field_duty_sessions, location_points, field_visits, health_camps, leads, campaigns, feedback)
-- + Schema Alterations (parties, patients, encounters, tasks, templates, hospital_settings)
-- + PostgreSQL RLS Policies on hospital_id

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Create the 7 New Tables (PART T3.2)
-- ─────────────────────────────────────────────────────────────────────────────

-- 1.1 field_duty_sessions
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
  summary         jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_point_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS one_open_duty_per_user
  ON field_duty_sessions (user_id) WHERE status = 'on_duty';

CREATE INDEX IF NOT EXISTS idx_field_duty_sessions_hospital_started
  ON field_duty_sessions (hospital_id, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_field_duty_sessions_user_status
  ON field_duty_sessions (hospital_id, user_id, status);

-- 1.2 location_points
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

CREATE INDEX IF NOT EXISTS idx_location_points_received
  ON location_points (hospital_id, received_at);

-- 1.3 field_visits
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
  photos          jsonb NOT NULL DEFAULT '[]'::jsonb,
  people_met      text,
  notes           text,
  outcome         text,
  next_visit_date date,
  status          varchar(20) NOT NULL DEFAULT 'planned' CHECK (status IN (
                  'planned', 'in_progress', 'done', 'missed', 'cancelled'
  )),
  client_ref      varchar(64),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_field_visits_hospital_visit_no UNIQUE (hospital_id, visit_no),
  CONSTRAINT uq_field_visits_user_client_ref UNIQUE (hospital_id, user_id, client_ref)
);

CREATE INDEX IF NOT EXISTS idx_field_visits_user_planned
  ON field_visits (hospital_id, user_id, planned_date, status);

CREATE INDEX IF NOT EXISTS idx_field_visits_partner
  ON field_visits (hospital_id, partner_id);

-- 1.4 health_camps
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
  organised_with         jsonb NOT NULL DEFAULT '{}'::jsonb,
  team                   jsonb NOT NULL DEFAULT '[]'::jsonb,
  services               jsonb NOT NULL DEFAULT '[]'::jsonb,
  target_participants    int,
  budget                 numeric(12,2),
  approval               jsonb NOT NULL DEFAULT '{}'::jsonb,
  status                 varchar(10) NOT NULL DEFAULT 'planned' CHECK (status IN (
                         'planned', 'approved', 'done', 'cancelled'
  )),
  participants           jsonb NOT NULL DEFAULT '[]'::jsonb,
  expenses               jsonb NOT NULL DEFAULT '[]'::jsonb,
  expense_payment_out_id uuid REFERENCES payments_out(id),
  report                 jsonb NOT NULL DEFAULT '{}'::jsonb,
  cancel_reason          text,
  created_by             uuid,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_health_camps_hospital_camp_no UNIQUE (hospital_id, camp_no),
  CONSTRAINT uq_health_camps_hospital_camp_code UNIQUE (hospital_id, camp_code)
);

CREATE INDEX IF NOT EXISTS idx_health_camps_participants_gin
  ON health_camps USING gin (participants jsonb_path_ops);

CREATE INDEX IF NOT EXISTS idx_health_camps_date_status
  ON health_camps (hospital_id, camp_date, status);

-- 1.5 leads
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
  followups            jsonb NOT NULL DEFAULT '[]'::jsonb,
  next_followup_at     timestamptz,
  appointment_task_id  uuid REFERENCES tasks(id),
  matched_patient_id   uuid REFERENCES patients(id),
  matched_encounter_id uuid REFERENCES encounters(id),
  close_reason         text,
  created_by           uuid,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_leads_hospital_lead_no UNIQUE (hospital_id, lead_no)
);

CREATE INDEX IF NOT EXISTS idx_leads_hospital_mobile
  ON leads (hospital_id, mobile);

CREATE INDEX IF NOT EXISTS idx_leads_status_followup
  ON leads (hospital_id, status, next_followup_at);

-- 1.6 campaigns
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
  recipient_refs  jsonb NOT NULL DEFAULT '[]'::jsonb,
  credits_needed  int,
  scheduled_at    timestamptz,
  approval        jsonb NOT NULL DEFAULT '{}'::jsonb,
  status          varchar(20) NOT NULL DEFAULT 'draft' CHECK (status IN (
                  'draft', 'pending_approval', 'approved',
                  'scheduled', 'sending', 'sent', 'cancelled'
  )),
  results         jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by      uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_campaigns_hospital_campaign_no UNIQUE (hospital_id, campaign_no)
);

CREATE INDEX IF NOT EXISTS idx_campaigns_recipients_gin
  ON campaigns USING gin (recipients);

CREATE INDEX IF NOT EXISTS idx_campaigns_status_scheduled
  ON campaigns (hospital_id, status, scheduled_at);

-- 1.7 feedback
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
  CONSTRAINT uq_feedback_encounter_trigger UNIQUE (encounter_id, trigger)
);

CREATE INDEX IF NOT EXISTS idx_feedback_hospital_submitted
  ON feedback (hospital_id, submitted_at);

CREATE INDEX IF NOT EXISTS idx_feedback_token_hash
  ON feedback (token_hash) WHERE status = 'requested';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Schema Alterations to Existing Tables (PART T3.1)
-- ─────────────────────────────────────────────────────────────────────────────

-- 2.1 parties
ALTER TABLE parties
  ADD COLUMN IF NOT EXISTS payment_enc text,
  ADD COLUMN IF NOT EXISTS payment_last4 varchar(4);

ALTER TABLE parties DROP CONSTRAINT IF EXISTS parties_status_check;
ALTER TABLE parties ADD CONSTRAINT parties_status_check
  CHECK (status IN ('active', 'inactive', 'prospect', 'lost'));

CREATE UNIQUE INDEX IF NOT EXISTS unique_partner_referral_code
  ON parties (hospital_id, (attributes->>'referral_code'))
  WHERE party_type = 'referral_partner';

CREATE INDEX IF NOT EXISTS idx_parties_hospital_type_status
  ON parties (hospital_id, party_type, status);

-- 2.2 patients
ALTER TABLE patients
  ADD COLUMN IF NOT EXISTS marketing_consent boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS marketing_opt_out_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_patients_marketing_consent_city
  ON patients (hospital_id, marketing_consent, city);

-- Backfill marketing_consent from existing consents JSON array
UPDATE patients
SET marketing_consent = true
WHERE consents @> '[{"kind": "marketing", "consented": true}]'
  AND marketing_consent = false;

-- 2.3 encounters
CREATE INDEX IF NOT EXISTS idx_encounters_referral_type_ref
  ON encounters (hospital_id, (referral->>'type'), (referral->>'ref_id'));

CREATE INDEX IF NOT EXISTS idx_encounters_referral_camp
  ON encounters (hospital_id, (referral->>'camp_id'));

CREATE INDEX IF NOT EXISTS idx_encounters_referral_lead
  ON encounters (hospital_id, (referral->>'lead_id'));

-- 2.4 tasks
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_task_type_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_task_type_check CHECK (
  task_type IN (
    'housekeeping', 'mrd_deficiency', 'inspection_action', 'maintenance', 'repair',
    'nursing', 'sample_collection', 'recollection', 'home_collection', 'imaging_prep',
    'portable_request', 'it_ticket', 'access_request', 'round_issue', 'other',
    'referral_correction', 'appointment_request', 'commission_query', 'corporate_setup'
  )
);

-- 2.5 templates
ALTER TABLE templates
  ADD COLUMN IF NOT EXISTS provider_template_id varchar(100),
  ADD COLUMN IF NOT EXISTS category varchar(30) DEFAULT 'system';

ALTER TABLE templates DROP CONSTRAINT IF EXISTS templates_category_check;
ALTER TABLE templates ADD CONSTRAINT templates_category_check CHECK (
  category IN ('system', 'marketing', 'clinical', 'billing', 'notifications')
);

-- 2.6 hospital_settings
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

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Row-Level Security (RLS) Policies
-- ─────────────────────────────────────────────────────────────────────────────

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

DROP POLICY IF EXISTS field_duty_sessions_tenant_policy ON field_duty_sessions;
CREATE POLICY field_duty_sessions_tenant_policy ON field_duty_sessions
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

DROP POLICY IF EXISTS location_points_tenant_policy ON location_points;
CREATE POLICY location_points_tenant_policy ON location_points
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

DROP POLICY IF EXISTS field_visits_tenant_policy ON field_visits;
CREATE POLICY field_visits_tenant_policy ON field_visits
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

DROP POLICY IF EXISTS health_camps_tenant_policy ON health_camps;
CREATE POLICY health_camps_tenant_policy ON health_camps
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

DROP POLICY IF EXISTS leads_tenant_policy ON leads;
CREATE POLICY leads_tenant_policy ON leads
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

DROP POLICY IF EXISTS campaigns_tenant_policy ON campaigns;
CREATE POLICY campaigns_tenant_policy ON campaigns
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);

DROP POLICY IF EXISTS feedback_tenant_policy ON feedback;
CREATE POLICY feedback_tenant_policy ON feedback
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid);
