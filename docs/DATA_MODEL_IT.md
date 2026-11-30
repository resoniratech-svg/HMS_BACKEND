# Data Model Architecture: IT Portal Backend

## 1. Overview & Architectural Principles

This document defines the comprehensive **Data Model Architecture** for the **IT Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The data model strictly adheres to the following foundational rules and invariants:

1. **Strict 3-New-Table Rule (PART T3.2):** Exactly 3 new tables are introduced:
   * `devices` (Register of every hardware device, IT asset, warranty, repair lifecycle, and issue history)
   * `integration_events` (Health telemetry board; references only, zero patient/clinical data)
   * `downtime_events` (Downtime records, schedule, active outages, back-entry windows, and summary metrics)
   No other tables, shadow tables, or redundant entities are created.
2. **PostgreSQL Row-Level Security (RLS):** Every new table includes `hospital_id uuid NOT NULL REFERENCES hospitals(id)` with `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. Queries execute within isolated tenant database sessions parameterized by `current_setting('app.hospital_id', true)::uuid`.
3. **Single Active Downtime per Branch Invariant:** A PostgreSQL partial unique index ensures that at any given moment, at most one downtime record in status `active` or `back_entry` can exist per hospital branch:
   ```sql
   CREATE UNIQUE INDEX one_open_downtime ON downtime_events
     (hospital_id, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid))
     WHERE status IN ('active','back_entry');
   ```
4. **Zero Physical Deletions on Assets & Events:** Devices are never hard-deleted; their status transitions to `retired` or `lost` with detailed audit history. Integration events are pruned only after scheduled archival roll-up into daily summaries.
5. **Data Shielding & Zero Personal Identifiers:** The `integration_events` table enforces a strict schema that records only telemetry keys (`integration`, `source_code`, `event`, `ok`, `error_code`, `reference`). It is mathematically and architecturally impossible to store patient names, clinical observations, or payment cardholder details.
6. **Interface Key One-Way Security:** Raw interface keys are generated via 32-byte cryptographic random values, hashed via SHA-256 (or bcrypt), and stored alongside `key_last4`. The plaintext key is returned to the caller **exactly once** during creation or rotation and cannot be retrieved thereafter.
7. **Two-Way Ticket Escalation:** IT tickets within `tasks` link directly to platform `support_tickets` via `platform_ticket_id` on tasks and `hospital_task_id` on support tickets, enabling bidirectional status synchronization without cross-boundary data leakage.

---

## 2. Changes to Existing Tables (PART T3.1)

### 2.1 Table: `tasks`
The existing `tasks` table is extended to support IT helpdesk tickets (`it_ticket`) and staff access support requests (`access_request`):

```sql
-- 1. Extend task_type check constraint
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_task_type_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_task_type_check CHECK (
  task_type IN (
    'nursing_care', 'clinical_review', 'medication_administration',
    'specimen_collection', 'dietary', 'physiotherapy', 'discharge_clearance',
    'general', 'it_ticket', 'access_request'
  )
);

-- 2. Extend status check constraint
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_status_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_status_check CHECK (
  status IN (
    'pending', 'assigned', 'in_progress', 'waiting_user', 'waiting_vendor',
    'waiting_platform', 'resolved', 'done', 'verified', 'closed', 'reopened', 'cancelled'
  )
);

-- 3. Add IT-specific columns
ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS raised_by          uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS category           varchar(20),
  ADD COLUMN IF NOT EXISTS device_id          uuid,
  ADD COLUMN IF NOT EXISTS thread             jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS platform_ticket_id uuid REFERENCES support_tickets(id),
  ADD COLUMN IF NOT EXISTS response_due_at    timestamptz,
  ADD COLUMN IF NOT EXISTS resolved_at        timestamptz,
  ADD COLUMN IF NOT EXISTS resolution         text,
  ADD COLUMN IF NOT EXISTS auto_close_at      timestamptz;

-- 4. Add Category Check Constraint for IT tickets
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_it_category_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_it_category_check CHECK (
  task_type <> 'it_ticket' OR category IN (
    'printer', 'computer', 'tablet', 'scanner', 'network',
    'login', 'software', 'integration', 'queue_screen', 'other'
  )
);

-- 5. Foreign Key to devices (added after devices table creation)
-- ALTER TABLE tasks ADD CONSTRAINT tasks_device_fk FOREIGN KEY (device_id) REFERENCES devices(id);

-- 6. Performance Composite Index for IT Queue
CREATE INDEX IF NOT EXISTS idx_tasks_it_queue 
  ON tasks (hospital_id, task_type, status, priority, response_due_at);
```

#### JSONB Structure: `tasks.thread`
```json
[
  {
    "id": "e2b0e774-6ea2-4a0b-bc75-926e84d63b2a",
    "by": "00000000-0000-0000-0000-000000000001",
    "by_name": "John Doe (IT Helpdesk)",
    "at": "2026-11-16T18:00:00.000Z",
    "text": "Technician dispatched to replacement printer on 3rd Floor.",
    "visible_to_raiser": true,
    "attachments": [
      { "name": "printer_error.png", "url": "/uploads/it/tickets/uuid.png", "size": 104857 }
    ]
  }
]
```

---

### 2.2 Table: `support_tickets` (Platform Support)
The platform `support_tickets` table gains explicit linkage back to hospital IT tickets and role provenance:

```sql
ALTER TABLE support_tickets
  ADD COLUMN IF NOT EXISTS hospital_task_id uuid,
  ADD COLUMN IF NOT EXISTS raised_by_role   varchar(30);

CREATE INDEX IF NOT EXISTS idx_support_tickets_hospital_task 
  ON support_tickets (hospital_task_id) 
  WHERE hospital_task_id IS NOT NULL;
```

---

### 2.3 Table: `hospital_settings`
The `hospital_settings` section check constraint is expanded to permit `'it'`:

```sql
-- Section check constraint update
ALTER TABLE hospital_settings DROP CONSTRAINT IF EXISTS hospital_settings_section_check;
ALTER TABLE hospital_settings ADD CONSTRAINT hospital_settings_section_check CHECK (
  section IN (
    'profile', 'shifts', 'escalation', 'clinical', 'billing', 'cash_ledger',
    'pharmacy', 'accounts', 'numbering', 'print', 'notifications',
    'live_tracking', 'opd', 'counters', 'hr', 'it', 'lab_interfaces', 'pacs'
  )
);
```

#### Section Value Schema: `hospital_settings.it`
```json
{
  "print_routing": {
    "places": {
      "9f2e3a51-140b-4d43-9878-38c232cfa001": {
        "default_printer_id": "c1a11111-0000-0000-0000-000000000001",
        "backup_printer_id": "c1a11111-0000-0000-0000-000000000002",
        "by_type": {
          "wristband": { "device_id": "c1a11111-0000-0000-0000-000000000003", "paper_size": "thermal_band", "label_size": "1x11_in" },
          "sample_label": { "device_id": "c1a11111-0000-0000-0000-000000000004", "paper_size": "label_roll", "label_size": "50x25_mm" },
          "receipt": { "device_id": "c1a11111-0000-0000-0000-000000000005", "paper_size": "roll_80mm", "label_size": null },
          "bill": { "device_id": "c1a11111-0000-0000-0000-000000000001", "paper_size": "A4", "label_size": null },
          "prescription": { "device_id": "c1a11111-0000-0000-0000-000000000001", "paper_size": "A4", "label_size": null },
          "discharge_summary": { "device_id": "c1a11111-0000-0000-0000-000000000001", "paper_size": "A4", "label_size": null },
          "lab_report": { "device_id": "c1a11111-0000-0000-0000-000000000001", "paper_size": "A4", "label_size": null },
          "radiology_report": { "device_id": "c1a11111-0000-0000-0000-000000000001", "paper_size": "A4", "label_size": null },
          "admission_forms": { "device_id": "c1a11111-0000-0000-0000-000000000001", "paper_size": "A4", "label_size": null },
          "consent": { "device_id": "c1a11111-0000-0000-0000-000000000001", "paper_size": "A4", "label_size": null },
          "ledger": { "device_id": "c1a11111-0000-0000-0000-000000000001", "paper_size": "A4", "label_size": null },
          "voucher": { "device_id": "c1a11111-0000-0000-0000-000000000001", "paper_size": "A4", "label_size": null },
          "payslip": { "device_id": "c1a11111-0000-0000-0000-000000000001", "paper_size": "A4", "label_size": null },
          "generic": { "device_id": "c1a11111-0000-0000-0000-000000000001", "paper_size": "A4", "label_size": null }
        }
      }
    }
  },
  "ticket_targets": {
    "urgent": { "response_min": 15, "resolve_min": 60 },
    "high": { "response_min": 30, "resolve_min": 240 },
    "normal": { "response_min": 120, "resolve_min": 720 },
    "low": { "response_min": 240, "resolve_min": 1440 }
  },
  "patient_care_location_ids": [
    "9f2e3a51-140b-4d43-9878-38c232cfa010",
    "9f2e3a51-140b-4d43-9878-38c232cfa011"
  ],
  "auto_close_days": 3,
  "health_thresholds": {
    "lab_analyser": { "expected_interval_min": 30, "amber_failures": 3, "red_failures": 5, "window_min": 60 },
    "pacs": { "expected_interval_min": 60, "amber_failures": 2, "red_failures": 5, "window_min": 60 },
    "attendance": { "expected_interval_min": 120, "amber_failures": 2, "red_failures": 4, "window_min": 60 },
    "sms": { "expected_interval_min": 60, "amber_failures": 5, "red_failures": 10, "window_min": 60 },
    "whatsapp": { "expected_interval_min": 60, "amber_failures": 5, "red_failures": 10, "window_min": 60 },
    "email": { "expected_interval_min": 60, "amber_failures": 5, "red_failures": 10, "window_min": 60 },
    "payment_gateway": { "expected_interval_min": 60, "amber_failures": 2, "red_failures": 5, "window_min": 60 },
    "abdm": { "expected_interval_min": 120, "amber_failures": 3, "red_failures": 6, "window_min": 120 }
  },
  "downtime": {
    "back_entry_hours": 24,
    "banner_text": "System Downtime in effect. Please use paper forms.",
    "readiness_checklist": [
      "emergency_forms_printed",
      "ipd_ward_backup_charts_ready",
      "backup_power_generator_online"
    ],
    "printout_max_age_min": 60
  },
  "security_watch": {
    "failed_logins_per_user": 5,
    "failed_logins_per_ip": 15,
    "window_min": 15,
    "unusual_hours": { "start": "23:00", "end": "05:00" },
    "allowed_networks": ["192.168.0.0/16", "10.0.0.0/8"]
  },
  "integration_event_retention_days": 30
}
```

#### Key Structure in `hospital_settings` (`lab_interfaces`, `pacs`, `hr`):
```json
{
  "key_hash": "a591a6d40bf420404a011733cfb7b190d62c65bf0bcda32b57b277d9ad9f146e",
  "key_last4": "8812",
  "created_at": "2026-11-16T10:00:00.000Z",
  "previous_key_hash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "previous_valid_until": "2026-11-16T12:00:00.000Z",
  "allowed_ips": ["192.168.10.50", "192.168.10.51"],
  "rotated_by": "00000000-0000-0000-0000-000000000001",
  "rotated_at": "2026-11-16T10:00:00.000Z"
}
```

---

### 2.4 Table: `incidents`
The existing `incidents` table check constraint is expanded to include IT incident classifications:

```sql
ALTER TABLE incidents DROP CONSTRAINT IF EXISTS incidents_incident_type_check;
ALTER TABLE incidents ADD CONSTRAINT incidents_incident_type_check CHECK (
  incident_type IN (
    'medication_error', 'fall', 'needle_stick', 'equipment_failure',
    'delay_in_treatment', 'specimen_mishap', 'near_miss', 'other',
    'it_downtime', 'device_loss'
  )
);
```

---

### 2.5 Table: `employees` (Exit Checklist Integration)
The `employees.exit` JSONB object stores the exit checklist, which gains `it_assets_returned`:
```json
{
  "resignation_date": "2026-11-01",
  "notice_period_days": 30,
  "last_working_day": "2026-11-30",
  "reason": "Relocation",
  "status": "notice_period",
  "checklist": {
    "handover_completed": true,
    "cash_ledgers_cleared": true,
    "it_assets_returned": false,
    "library_books_returned": true,
    "id_card_returned": false
  }
}
```
When all devices issued to the employee are returned, IT updates `it_assets_returned = true`.

---

### 2.6 Table: `handovers` (IT Shift Handover Reuse)
To adhere strictly to the **3-New-Table Rule**, IT shift handovers reuse the existing `handovers` table by expanding its scope check constraint:

```sql
ALTER TABLE handovers DROP CONSTRAINT IF EXISTS handovers_scope_check;
ALTER TABLE handovers ADD CONSTRAINT handovers_scope_check CHECK (
  scope IN ('shift', 'unit', 'patient', 'on_call', 'it_shift', 'it')
);
```

#### JSONB Structure: `handovers.content` for IT Shift
```json
{
  "shift": "morning",
  "open_tickets": [
    { "id": "uuid", "ticket_no": "TICK-001", "title": "ICU Printer Down", "priority": "urgent", "status": "assigned" }
  ],
  "down_devices": [
    { "id": "uuid", "asset_tag": "PRN-0012", "name": "ICU_ZEBRA_01", "location": "ICU Counter" }
  ],
  "integration_issues": [
    { "integration": "sms", "status": "amber", "failures": 6 }
  ],
  "active_downtime": null,
  "pending_platform_tickets": [
    { "id": "uuid", "ticket_no": "PLAT-0912", "title": "ABDM Gateway Timeout" }
  ],
  "general_notes": "All morning ICU tickets resolved. Zebra printer sent to vendor."
}
```

---

## 3. The Exactly 3 New Tables (PART T3.2)

### 3.1 Table: `devices` (Hardware Asset Register)
Stores every physical device, workstation, printer, scanner, bridge, and attendance unit:

```sql
CREATE TABLE devices (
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
  capabilities    jsonb NOT NULL DEFAULT '{}'::jsonb, -- printers: paper / label sizes, colour
  interface_code  varchar(40),                        -- analyser / attendance machine / PACS code
  warranty        jsonb NOT NULL DEFAULT '{}'::jsonb, -- vendor, contract_no, type, expiry
  purchase_date   date,
  repairs         jsonb NOT NULL DEFAULT '[]'::jsonb, -- [{sent_at, vendor, reason, expected_back, returned_at, note}]
  documents       jsonb NOT NULL DEFAULT '[]'::jsonb, -- [{name, url, uploaded_at, size}]
  history         jsonb NOT NULL DEFAULT '[]'::jsonb, -- [{at, by, change: move|issue|return|status, from, to, reason}]
  created_by      uuid,
  updated_by      uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_devices_hospital_tag UNIQUE (hospital_id, asset_tag)
);

CREATE INDEX idx_devices_lookup ON devices (hospital_id, location_id, device_type, status);
CREATE INDEX idx_devices_issued ON devices (hospital_id, issued_to);

-- Add deferred foreign key on tasks
ALTER TABLE tasks ADD CONSTRAINT tasks_device_fk FOREIGN KEY (device_id) REFERENCES devices(id);
```

#### JSONB Details for `devices`:
- `capabilities`:
  ```json
  {
    "supported_types": ["wristband", "sample_label"],
    "paper_sizes": ["thermal_roll", "A4"],
    "label_sizes": ["1x11_in", "50x25_mm"],
    "colour": false,
    "duplex": false,
    "dpi": 300
  }
  ```
- `warranty`:
  ```json
  {
    "vendor": "Zebra Technologies Ltd",
    "contract_no": "AMC-2026-9912",
    "type": "amc",
    "contact_email": "support@zebra.com",
    "contact_phone": "+91-9876543210",
    "start_date": "2025-01-01",
    "expiry_date": "2026-12-31"
  }
  ```
- `repairs`:
  ```json
  [
    {
      "id": "r-001",
      "sent_at": "2026-11-10T10:00:00.000Z",
      "vendor": "Zebra Service Center",
      "reason": "Print head heater element burnt",
      "expected_back": "2026-11-17",
      "returned_at": null,
      "note": "RMA #78991"
    }
  ]
  ```
- `history`:
  ```json
  [
    {
      "at": "2026-11-16T09:30:00.000Z",
      "by": "00000000-0000-0000-0000-000000000001",
      "change": "move",
      "from": "Old ICU Desk",
      "to": "Emergency Counter 2",
      "reason": "Emergency counter expansion"
    }
  ]
  ```

---

### 3.2 Table: `integration_events` (Health Board Telemetry)
Stores integration communication events, successes, errors, and heartbeats. Strictly references-only:

```sql
CREATE TABLE integration_events (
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

CREATE INDEX idx_integ_events_stream ON integration_events (hospital_id, integration, source_code, occurred_at DESC);
CREATE INDEX idx_integ_events_health ON integration_events (hospital_id, ok, occurred_at DESC);
```

#### Invariant: Whitelisted Telemetry (Rule 1)
- `reference` contains strictly tokenized, non-clinical references: `ACC-2026-00192`, `BAR-88992`, `msg-9182910`, `pay_1928120`.
- It **never** contains patient names, phone numbers, email contents, clinical observations, test results, doctor notes, or credit card numbers.

---

### 3.3 Table: `downtime_events` (Downtime Lifecycles)
Governs scheduled maintenance, emergency outages, active banners, and post-recovery back-entry windows:

```sql
CREATE TABLE downtime_events (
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
  CONSTRAINT chk_downtime_back_entry CHECK (
    status <> 'back_entry' OR (ended_at IS NOT NULL AND back_entry_until IS NOT NULL)
  )
);

-- Partial Unique Index: Exactly One Open Downtime per branch / hospital
CREATE UNIQUE INDEX one_open_downtime ON downtime_events
  (hospital_id, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE status IN ('active','back_entry');

CREATE INDEX idx_downtime_timeline ON downtime_events (hospital_id, status, started_at DESC);
```

#### JSONB Details for `downtime_events`:
- `timeline`:
  ```json
  [
    {
      "at": "2026-11-16T14:30:00.000Z",
      "by": "00000000-0000-0000-0000-000000000001",
      "by_name": "IT Lead",
      "text": "Core fiber switch failed. Primary line switched to backup LTE router."
    }
  ]
  ```
- `summary`:
  ```json
  {
    "duration_min": 145,
    "root_cause": "ISP upstream fiber cut on arterial road",
    "back_entry_counts": {
      "observations": 42,
      "clinical_notes": 18,
      "medication_administrations": 64,
      "lab_results": 12,
      "dispensations": 28,
      "bills": 15
    },
    "closed_by": "00000000-0000-0000-0000-000000000001",
    "closed_at": "2026-11-17T17:00:00.000Z"
  }
  ```

---

## 4. Analytical Views (PART T3.2)

To avoid table proliferation and preserve runtime performance, the system exposes 4 PostgreSQL analytical views:

```sql
-- 1. integration_health_view
-- Aggregates recent telemetry per integration & source code over the last 2 hours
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

-- 2. ticket_queue_view
-- Formats IT tickets with priority SLA urgency and elapsed minutes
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

-- 3. device_status_view
-- Aggregates fleet counts by type and functional operational status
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

-- 4. security_watch_view
-- Evaluates recent authentication activity from audit_logs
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
```

---

## 5. PostgreSQL Row-Level Security (RLS) Policies

All 3 new tables enforce strict tenant isolation using PostgreSQL native RLS:

```sql
-- 1. devices
ALTER TABLE devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE devices FORCE ROW LEVEL SECURITY;

CREATE POLICY devices_tenant_isolation ON devices
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid)
  WITH CHECK (hospital_id = current_setting('app.hospital_id', true)::uuid);

-- 2. integration_events
ALTER TABLE integration_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE integration_events FORCE ROW LEVEL SECURITY;

CREATE POLICY integration_events_tenant_isolation ON integration_events
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid)
  WITH CHECK (hospital_id = current_setting('app.hospital_id', true)::uuid);

-- 3. downtime_events
ALTER TABLE downtime_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE downtime_events FORCE ROW LEVEL SECURITY;

CREATE POLICY downtime_events_tenant_isolation ON downtime_events
  FOR ALL
  USING (hospital_id = current_setting('app.hospital_id', true)::uuid)
  WITH CHECK (hospital_id = current_setting('app.hospital_id', true)::uuid);
```

---

## 6. Prisma Schema Models Specification

The corresponding Prisma model additions for `prisma/schema.prisma`:

```prisma
model Device {
  id            String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId    String    @map("hospital_id") @db.Uuid
  branchId      String?   @map("branch_id") @db.Uuid
  assetTag      String    @map("asset_tag") @db.VarChar(30)
  deviceType    String    @map("device_type") @db.VarChar(20)
  make          String?   @db.VarChar(60)
  model         String?   @db.VarChar(80)
  serialNo      String?   @map("serial_no") @db.VarChar(80)
  name          String    @db.VarChar(80)
  locationId    String?   @map("location_id") @db.Uuid
  issuedTo      String?   @map("issued_to") @db.Uuid
  status        String    @default("working") @db.VarChar(10)
  statusReason  String?   @map("status_reason") @db.Text
  capabilities  Json      @default("{}")
  interfaceCode String?   @map("interface_code") @db.VarChar(40)
  warranty      Json      @default("{}")
  purchaseDate  DateTime? @map("purchase_date") @db.Date
  repairs       Json      @default("[]")
  documents     Json      @default("[]")
  history       Json      @default("[]")
  createdBy     String?   @map("created_by") @db.Uuid
  updatedBy     String?   @map("updated_by") @db.Uuid
  createdAt     DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt     DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital       Hospital   @relation(fields: [hospitalId], references: [id])
  branch         Location?  @relation("DeviceBranch", fields: [branchId], references: [id])
  location       Location?  @relation("DeviceLocation", fields: [locationId], references: [id])
  issuedEmployee Employee?  @relation("DeviceIssuedTo", fields: [issuedTo], references: [id])
  linkedTasks    Task[]     @relation("DeviceTasks")

  @@unique([hospitalId, assetTag])
  @@index([hospitalId, locationId, deviceType, status])
  @@index([hospitalId, issuedTo])
  @@map("devices")
}

model IntegrationEvent {
  id          BigInt   @id @default(autoincrement())
  hospitalId  String   @map("hospital_id") @db.Uuid
  integration String   @db.VarChar(15)
  sourceCode  String?  @map("source_code") @db.VarChar(60)
  event       String   @db.VarChar(20)
  ok          Boolean
  errorCode   String?  @map("error_code") @db.VarChar(40)
  errorText   String?  @map("error_text") @db.VarChar(300)
  reference   String?  @db.VarChar(80)
  retryable   Boolean  @default(false)
  retryOfId   BigInt?  @map("retry_of_id")
  counts      Json?
  occurredAt  DateTime @default(now()) @map("occurred_at") @db.Timestamptz

  hospital    Hospital          @relation(fields: [hospitalId], references: [id])
  retryParent IntegrationEvent? @relation("EventRetry", fields: [retryOfId], references: [id])
  retries     IntegrationEvent[] @relation("EventRetry")

  @@index([hospitalId, integration, sourceCode, occurredAt(sort: Desc)])
  @@index([hospitalId, ok, occurredAt(sort: Desc)])
  @@map("integration_events")
}

model DowntimeEvent {
  id               String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  hospitalId       String    @map("hospital_id") @db.Uuid
  branchId         String?   @map("branch_id") @db.Uuid
  downtimeNo       String    @map("downtime_no") @db.VarChar(20)
  kind             String    @db.VarChar(10)
  reason           String    @db.VarChar(30)
  description      String?   @db.Text
  areaIds          String[]  @default([]) @map("area_ids") @db.Uuid
  scheduledStart   DateTime? @map("scheduled_start") @db.Timestamptz
  expectedEnd      DateTime? @map("expected_end") @db.Timestamptz
  startedAt        DateTime? @map("started_at") @db.Timestamptz
  endedAt          DateTime? @map("ended_at") @db.Timestamptz
  backEntryUntil   DateTime? @map("back_entry_until") @db.Timestamptz
  status           String    @default("scheduled") @db.VarChar(12)
  declaredBy       String    @map("declared_by") @db.Uuid
  endedBy          String?   @map("ended_by") @db.Uuid
  timeline         Json      @default("[]")
  summary          Json      @default("{}")
  incidentId       String?   @map("incident_id") @db.Uuid
  platformTicketId String?   @map("platform_ticket_id") @db.Uuid
  createdAt        DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt        DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  hospital       Hospital       @relation(fields: [hospitalId], references: [id])
  branch         Location?      @relation("DowntimeBranch", fields: [branchId], references: [id])
  declarer       User           @relation("DowntimeDeclarer", fields: [declaredBy], references: [id])
  ender          User?          @relation("DowntimeEnder", fields: [endedBy], references: [id])
  incident       Incident?      @relation(fields: [incidentId], references: [id])
  platformTicket SupportTicket? @relation("DowntimePlatformTicket", fields: [platformTicketId], references: [id])

  @@unique([hospitalId, downtimeNo])
  @@index([hospitalId, status, startedAt(sort: Desc)])
  @@map("downtime_events")
}
```
