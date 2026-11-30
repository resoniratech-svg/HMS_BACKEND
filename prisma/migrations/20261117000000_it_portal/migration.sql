-- IT Portal Backend Migration
-- Exactly 3 New Tables (devices, integration_events, downtime_events)
-- + Schema Alterations (tasks, support_tickets, hospital_settings, incidents)
-- + Foreign Key tasks.device_id -> devices.id
-- + PostgreSQL RLS Policies + Allowed Analytical Views

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Create the 3 New Tables (PART T3.2)
-- ─────────────────────────────────────────────────────────────────────────────

-- 1.1 devices
CREATE TABLE IF NOT EXISTS devices (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id     uuid NOT NULL REFERENCES hospitals(id),
  branch_id       uuid REFERENCES locations(id),
  asset_tag       varchar(30) NOT NULL,
  device_type     varchar(20) NOT NULL CHECK (device_type IN
                  ('desktop','laptop','tablet','phone','label_printer','wristband_printer',
                   'receipt_printer','laser_printer','barcode_scanner','queue_screen',
                   'attendance_machine','interface_bridge','image_server_link',
                   'network_device','other')),
  make            varchar(60),
  model           varchar(80),
  serial_no       varchar(80),
  name            varchar(80) NOT NULL,          -- printer / queue name used by print agent
  location_id     uuid REFERENCES locations(id), -- current place
  issued_to       uuid REFERENCES employees(id), -- personal devices
  status          varchar(10) NOT NULL DEFAULT 'working' CHECK (status IN
                  ('working','down','in_repair','spare','lost','retired')),
  status_reason   text,
  capabilities    jsonb NOT NULL DEFAULT '{}'::jsonb,   -- printers: paper / label sizes, colour
  interface_code  varchar(40),                   -- analyser / attendance machine / PACS code for health mapping
  warranty        jsonb NOT NULL DEFAULT '{}'::jsonb,   -- vendor, contract_no, type (warranty / amc / cmc), expiry
  purchase_date   date,
  repairs         jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{sent_at, vendor, reason, expected_back, returned_at, note}]
  documents       jsonb NOT NULL DEFAULT '[]'::jsonb,
  history         jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{at, by, change: move|issue|return|status, from, to, reason}]
  created_by      uuid,
  updated_by      uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_devices_hospital_tag UNIQUE (hospital_id, asset_tag)
);
CREATE INDEX IF NOT EXISTS idx_devices_lookup ON devices (hospital_id, location_id, device_type, status);
CREATE INDEX IF NOT EXISTS idx_devices_issued ON devices (hospital_id, issued_to);

-- 1.2 integration_events
CREATE TABLE IF NOT EXISTS integration_events (
  id            bigserial PRIMARY KEY,
  hospital_id   uuid NOT NULL REFERENCES hospitals(id),
  integration   varchar(15) NOT NULL CHECK (integration IN
                ('lab_analyser','pacs','attendance','sms','whatsapp','email',
                 'payment_gateway','abdm')),
  source_code   varchar(60),                   -- analyser code, machine id, provider name
  event         varchar(20) NOT NULL CHECK (event IN
                ('received','worklist_pulled','study_received','imported','sent',
                 'delivered','failed','rejected','retried','heartbeat','daily_summary')),
  ok            boolean NOT NULL,
  error_code    varchar(40),
  error_text    varchar(300),
  reference     varchar(80),                   -- accession / barcode / message id / payment id (no names)
  retryable     boolean NOT NULL DEFAULT false,
  retry_of_id   bigint REFERENCES integration_events(id),
  counts        jsonb,                         -- daily_summary: {received, failed, ...}
  occurred_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_integ_events_stream ON integration_events (hospital_id, integration, source_code, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_integ_events_health ON integration_events (hospital_id, ok, occurred_at DESC);

-- 1.3 downtime_events
CREATE TABLE IF NOT EXISTS downtime_events (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id        uuid NOT NULL REFERENCES hospitals(id),
  branch_id          uuid REFERENCES locations(id),
  downtime_no        varchar(20) NOT NULL,
  kind               varchar(10) NOT NULL CHECK (kind IN ('planned','unplanned')),
  reason             varchar(30) NOT NULL CHECK (reason IN
                     ('internet','power','network','platform','maintenance','device','other')),
  description        text,
  area_ids           uuid[] NOT NULL DEFAULT '{}'::uuid[],   -- empty = whole hospital / branch
  scheduled_start    timestamptz,
  expected_end       timestamptz,
  started_at         timestamptz,
  ended_at           timestamptz,
  back_entry_until   timestamptz,
  status             varchar(12) NOT NULL DEFAULT 'scheduled' CHECK (status IN
                     ('scheduled','active','back_entry','closed','cancelled')),
  declared_by        uuid NOT NULL REFERENCES users(id),
  ended_by           uuid REFERENCES users(id),
  timeline           jsonb NOT NULL DEFAULT '[]'::jsonb,     -- [{at, by, text}]
  summary            jsonb NOT NULL DEFAULT '{}'::jsonb,     -- duration_min, back_entry_counts{observations, notes, administrations, ...}, cause
  incident_id        uuid REFERENCES incidents(id),
  platform_ticket_id uuid REFERENCES support_tickets(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_downtime_hospital_no UNIQUE (hospital_id, downtime_no),
  CONSTRAINT chk_downtime_back_entry CHECK (status <> 'back_entry' OR (ended_at IS NOT NULL AND back_entry_until IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_downtime ON downtime_events
  (hospital_id, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE status IN ('active','back_entry');
CREATE INDEX IF NOT EXISTS idx_downtime_timeline ON downtime_events (hospital_id, status, started_at DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Alterations to Existing Tables (PART T3.1)
-- ─────────────────────────────────────────────────────────────────────────────

-- 2.1 tasks
ALTER TABLE tasks ALTER COLUMN task_type TYPE varchar(30);
ALTER TABLE tasks ALTER COLUMN status TYPE varchar(25);

ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_task_type_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_task_type_check CHECK (
  task_type IN (
    'housekeeping','mrd_deficiency','inspection_action','maintenance','repair','nursing',
    'sample_collection','recollection','home_collection','imaging_prep','portable_request',
    'it_ticket','access_request','other'
  )
);

ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_status_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_status_check CHECK (
  status IN (
    'pending', 'assigned', 'in_progress', 'waiting_user', 'waiting_vendor',
    'waiting_platform', 'resolved', 'done', 'completed', 'verified', 'closed', 'reopened', 'cancelled'
  )
);

ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS raised_by          uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS category           varchar(20),
  ADD COLUMN IF NOT EXISTS device_id          uuid REFERENCES devices(id),
  ADD COLUMN IF NOT EXISTS thread             jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS platform_ticket_id uuid REFERENCES support_tickets(id),
  ADD COLUMN IF NOT EXISTS response_due_at    timestamptz,
  ADD COLUMN IF NOT EXISTS resolved_at        timestamptz,
  ADD COLUMN IF NOT EXISTS resolution         text,
  ADD COLUMN IF NOT EXISTS auto_close_at      timestamptz;

ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_it_category_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_it_category_check CHECK (
  task_type <> 'it_ticket' OR category IN (
    'printer', 'computer', 'tablet', 'scanner', 'network',
    'login', 'software', 'integration', 'queue_screen', 'other'
  )
);

CREATE INDEX IF NOT EXISTS idx_tasks_it_queue 
  ON tasks (hospital_id, task_type, status, priority, response_due_at);

-- 2.2 support_tickets
ALTER TABLE support_tickets
  ADD COLUMN IF NOT EXISTS hospital_task_id uuid,
  ADD COLUMN IF NOT EXISTS raised_by_role   varchar(30);

CREATE INDEX IF NOT EXISTS idx_support_tickets_hospital_task 
  ON support_tickets (hospital_task_id) 
  WHERE hospital_task_id IS NOT NULL;

-- 2.3 hospital_settings
ALTER TABLE hospital_settings DROP CONSTRAINT IF EXISTS hospital_settings_section_check;
ALTER TABLE hospital_settings ADD CONSTRAINT hospital_settings_section_check
  CHECK (section::text = ANY (ARRAY[
    'counters'::text, 'pricing'::text, 'clinical'::text, 'nursing'::text, 'mrd'::text,
    'store'::text, 'notifications'::text, 'inspections'::text, 'subscription'::text,
    'lab'::text, 'lab_interfaces'::text, 'print'::text, 'setup_wizard'::text, 'shifts'::text,
    'live_tracking'::text, 'escalation'::text, 'cash_ledger'::text, 'profile'::text,
    'opd'::text, 'numbering'::text, 'pharmacy'::text, 'billing'::text, 'radiology'::text,
    'pacs'::text, 'accounts'::text, 'hr'::text, 'it'::text
  ]::text[]));

-- 2.4 incidents
ALTER TABLE incidents DROP CONSTRAINT IF EXISTS incidents_incident_type_check;
ALTER TABLE incidents ADD CONSTRAINT incidents_incident_type_check CHECK (
  incident_type::text = ANY (ARRAY[
    'fall'::text, 'medication_error'::text, 'equipment_failure'::text, 'sentinel_event'::text,
    'transfusion_reaction'::text, 'contrast_reaction'::text, 'wrong_patient'::text,
    'needle_stick'::text, 'pressure_sore'::text, 'violence'::text, 'complaint'::text,
    'it_downtime'::text, 'device_loss'::text, 'other'::text
  ]::text[])
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Row-Level Security (RLS) Policies
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE devices FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS devices_tenant_isolation ON devices;
CREATE POLICY devices_tenant_isolation ON devices
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid)
  WITH CHECK (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE integration_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE integration_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS integration_events_tenant_isolation ON integration_events;
CREATE POLICY integration_events_tenant_isolation ON integration_events
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid)
  WITH CHECK (hospital_id = current_setting('app.hospital_id', true)::uuid);

ALTER TABLE downtime_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE downtime_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS downtime_events_tenant_isolation ON downtime_events;
CREATE POLICY downtime_events_tenant_isolation ON downtime_events
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid)
  WITH CHECK (hospital_id = current_setting('app.hospital_id', true)::uuid);

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Analytical Views (PART T3.2)
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE VIEW integration_health_view AS
SELECT
  ie.hospital_id,
  ie.integration,
  ie.source_code,
  MAX(ie.occurred_at) FILTER (WHERE ie.ok = true) AS last_ok_at,
  MAX(ie.occurred_at) AS last_event_at,
  COUNT(*) FILTER (WHERE ie.occurred_at >= now() - interval '60 minutes') AS events_in_window,
  COUNT(*) FILTER (WHERE ie.ok = false AND ie.occurred_at >= now() - interval '60 minutes') AS failures_in_window,
  (ARRAY_AGG(ie.error_text ORDER BY ie.occurred_at DESC) FILTER (WHERE ie.ok = false))[1] AS last_error_text
FROM integration_events ie
WHERE ie.occurred_at >= now() - interval '24 hours'
GROUP BY ie.hospital_id, ie.integration, ie.source_code;

CREATE OR REPLACE VIEW ticket_queue_view AS
SELECT
  t.id,
  t.hospital_id,
  t.branch_id,
  t.task_no AS ticket_no,
  t.category,
  t.title,
  t.priority,
  t.status,
  t.raised_by,
  u_raiser.name AS raiser_name,
  t.assigned_user_id,
  u_assignee.name AS assignee_name,
  t.device_id,
  d.name AS device_name,
  d.asset_tag,
  t.location_id,
  loc.name AS location_name,
  t.response_due_at,
  t.due_at,
  t.platform_ticket_id,
  t.created_at,
  CASE
    WHEN t.status IN ('resolved', 'closed', 'cancelled') THEN false
    WHEN t.response_due_at IS NOT NULL AND t.response_due_at < now() AND t.started_at IS NULL THEN true
    WHEN t.due_at IS NOT NULL AND t.due_at < now() THEN true
    ELSE false
  END AS is_breached
FROM tasks t
LEFT JOIN users u_raiser ON t.raised_by = u_raiser.id
LEFT JOIN users u_assignee ON t.assigned_user_id = u_assignee.id
LEFT JOIN devices d ON t.device_id = d.id
LEFT JOIN locations loc ON t.location_id = loc.id
WHERE t.task_type = 'it_ticket';

CREATE OR REPLACE VIEW device_status_view AS
SELECT
  hospital_id,
  branch_id,
  device_type,
  COUNT(*) AS total_count,
  COUNT(*) FILTER (WHERE status = 'working') AS working_count,
  COUNT(*) FILTER (WHERE status = 'down') AS down_count,
  COUNT(*) FILTER (WHERE status = 'in_repair') AS in_repair_count,
  COUNT(*) FILTER (WHERE status = 'spare') AS spare_count,
  COUNT(*) FILTER (WHERE status = 'lost') AS lost_count,
  COUNT(*) FILTER (WHERE status = 'retired') AS retired_count
FROM devices
GROUP BY hospital_id, branch_id, device_type;

CREATE OR REPLACE VIEW security_watch_view AS
SELECT
  al.hospital_id,
  al.user_id,
  al.ip,
  COUNT(*) FILTER (WHERE al.action = 'auth.login_failed') AS failed_count_15m,
  COUNT(*) FILTER (WHERE al.action = 'auth.lockout') AS lockout_count_24h,
  MAX(al.created_at) AS last_attempt_at
FROM audit_logs al
WHERE al.action IN ('auth.login_failed', 'auth.lockout', 'auth.login')
  AND al.created_at >= now() - interval '24 hours'
GROUP BY al.hospital_id, al.user_id, al.ip;

-- 5. handovers scope check (add 'it_shift', 'it')
ALTER TABLE handovers DROP CONSTRAINT IF EXISTS handovers_scope_check;
ALTER TABLE handovers ADD CONSTRAINT handovers_scope_check 
  CHECK (scope IN ('doctor_shift', 'doctor_cross_cover', 'nurse_shift', 'lab_shift', 'radiology_shift', 'pharmacy_shift', 'accounts_shift', 'cashier_shift', 'accounts', 'it_shift', 'it'));

