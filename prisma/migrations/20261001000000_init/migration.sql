-- HMS Super Admin Portal — Initial migration
-- PostgreSQL 16 | Exactly the 11 tables from spec section 14.1

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ─── 3. plans ────────────────────────────────────────────────────────────────
CREATE TABLE plans (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          VARCHAR(80)     NOT NULL UNIQUE,
  code          VARCHAR(20)     NOT NULL UNIQUE,
  description   TEXT,
  price_monthly NUMERIC(12,2)   NOT NULL CHECK (price_monthly >= 0),
  price_yearly  NUMERIC(12,2)   NOT NULL CHECK (price_yearly >= 0),
  trial_days    INT             NOT NULL DEFAULT 14 CHECK (trial_days >= 0),
  modules       TEXT[]          NOT NULL,
  max_users     INT             NOT NULL,
  max_beds      INT             NOT NULL,
  max_branches  INT             NOT NULL CHECK (max_branches >= 1),
  storage_gb    INT             NOT NULL,
  sms_credits   INT             NOT NULL DEFAULT 0,
  status        VARCHAR(10)     NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_by    UUID,
  updated_by    UUID,
  created_at    TIMESTAMPTZ     NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ     NOT NULL DEFAULT now()
);

-- ─── 4. hospitals ────────────────────────────────────────────────────────────
CREATE TABLE hospitals (
  id                     UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  code                   VARCHAR(12)  NOT NULL UNIQUE,
  name                   VARCHAR(150) NOT NULL,
  legal_name             VARCHAR(200) NOT NULL,
  hospital_type          VARCHAR(30)  NOT NULL CHECK (hospital_type IN ('clinic','single_speciality','multi_speciality','diagnostic_centre')),
  registration_no        VARCHAR(60),
  gstin                  VARCHAR(15),
  pan                    VARCHAR(10),
  email                  VARCHAR(160) NOT NULL UNIQUE,
  phone                  VARCHAR(15)  NOT NULL,
  address_line1          VARCHAR(200) NOT NULL,
  address_line2          VARCHAR(200),
  city                   VARCHAR(80)  NOT NULL,
  district               VARCHAR(80),
  state                  VARCHAR(80)  NOT NULL,
  pincode                CHAR(6)      NOT NULL,
  logo_url               TEXT,
  subdomain              VARCHAR(63)  NOT NULL UNIQUE CHECK (subdomain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$'),
  plan_id                UUID         NOT NULL REFERENCES plans(id),
  billing_cycle          VARCHAR(10)  NOT NULL CHECK (billing_cycle IN ('monthly','yearly')),
  enabled_modules        TEXT[]       NOT NULL,
  limits                 JSONB        NOT NULL,
  status                 VARCHAR(12)  NOT NULL CHECK (status IN ('trial','active','grace','suspended','terminated')),
  status_reason          TEXT,
  trial_ends_at          DATE,
  subscription_starts_at DATE,
  subscription_ends_at   DATE,
  suspended_at           TIMESTAMPTZ,
  terminated_at          TIMESTAMPTZ,
  created_by             UUID,
  updated_by             UUID,
  created_at             TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_hospitals_status ON hospitals(status);
CREATE INDEX idx_hospitals_plan   ON hospitals(plan_id);

-- ─── 1. users ────────────────────────────────────────────────────────────────
CREATE TABLE users (
  id                       UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id              UUID        REFERENCES hospitals(id),
  name                     VARCHAR(120) NOT NULL,
  email                    VARCHAR(160) NOT NULL,
  mobile                   VARCHAR(15)  NOT NULL,
  role                     VARCHAR(30)  NOT NULL CHECK (role IN ('super_admin','support_engineer','platform_finance','hospital_admin')),
  password_hash            TEXT         NOT NULL,
  temp_password_hash       TEXT,
  temp_password_expires_at TIMESTAMPTZ,
  must_change_password     BOOLEAN      NOT NULL DEFAULT true,
  password_changed_at      TIMESTAMPTZ,
  status                   VARCHAR(10)  NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  failed_login_count       INT          NOT NULL DEFAULT 0,
  locked_until             TIMESTAMPTZ,
  last_login_at            TIMESTAMPTZ,
  created_by               UUID,
  updated_by               UUID,
  created_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CHECK ((role = 'hospital_admin') = (hospital_id IS NOT NULL))
);
CREATE UNIQUE INDEX uq_users_email  ON users (lower(email));
CREATE UNIQUE INDEX uq_users_mobile ON users (mobile);
CREATE INDEX idx_users_hospital     ON users(hospital_id);

-- ─── 2. refresh_tokens ───────────────────────────────────────────────────────
CREATE TABLE refresh_tokens (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  CHAR(64)    NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  replaced_by UUID,
  ip          VARCHAR(45),
  user_agent  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_refresh_user ON refresh_tokens(user_id);

-- ─── 5. invoices ─────────────────────────────────────────────────────────────
CREATE TABLE invoices (
  id                UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_no        VARCHAR(30)  NOT NULL UNIQUE,
  hospital_id       UUID         NOT NULL REFERENCES hospitals(id),
  plan_id           UUID         NOT NULL REFERENCES plans(id),
  billing_cycle     VARCHAR(10)  NOT NULL CHECK (billing_cycle IN ('monthly','yearly')),
  period_from       DATE         NOT NULL,
  period_to         DATE         NOT NULL CHECK (period_to >= period_from),
  amount            NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  discount          NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  discount_reason   TEXT,
  taxable_amount    NUMERIC(12,2) NOT NULL,
  gst_percent       NUMERIC(5,2)  NOT NULL,
  cgst              NUMERIC(12,2) NOT NULL DEFAULT 0,
  sgst              NUMERIC(12,2) NOT NULL DEFAULT 0,
  igst              NUMERIC(12,2) NOT NULL DEFAULT 0,
  total             NUMERIC(12,2) NOT NULL,
  status            VARCHAR(10)   NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','issued','paid','overdue','cancelled')),
  issue_date        DATE,
  due_date          DATE,
  notes             TEXT,
  paid_at           TIMESTAMPTZ,
  payment_mode      VARCHAR(20)   CHECK (payment_mode IN ('upi','bank_transfer','cheque','card','cash','gateway')),
  payment_reference VARCHAR(100),
  payment_remarks   TEXT,
  gateway_order_id  VARCHAR(100),
  cancelled_reason  TEXT,
  reminders_sent    INT           NOT NULL DEFAULT 0,
  last_reminder_at  TIMESTAMPTZ,
  created_by        UUID,
  updated_by        UUID,
  created_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX idx_invoices_hospital   ON invoices(hospital_id);
CREATE INDEX idx_invoices_status_due ON invoices(status, due_date);

-- ─── 6. master_items ─────────────────────────────────────────────────────────
CREATE TABLE master_items (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  master_type VARCHAR(20) NOT NULL CHECK (master_type IN ('diagnosis','drug','lab_test','radiology','speciality','department')),
  code        VARCHAR(30) NOT NULL,
  name        VARCHAR(250) NOT NULL,
  data        JSONB        NOT NULL DEFAULT '{}',
  status      VARCHAR(10)  NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_by  UUID,
  updated_by  UUID,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (master_type, code)
);
CREATE INDEX idx_master_type_name ON master_items(master_type, name);

-- ─── 7. templates ────────────────────────────────────────────────────────────
CREATE TABLE templates (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  type            VARCHAR(10) NOT NULL CHECK (type IN ('email','sms','whatsapp','print','role')),
  code            VARCHAR(50) NOT NULL UNIQUE,
  name            VARCHAR(120) NOT NULL,
  subject         VARCHAR(200),
  body            TEXT         NOT NULL,
  variables       TEXT[]       NOT NULL DEFAULT '{}',
  dlt_template_id VARCHAR(50),
  is_system       BOOLEAN      NOT NULL DEFAULT false,
  status          VARCHAR(10)  NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_by      UUID,
  updated_by      UUID,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ─── 8. support_tickets ──────────────────────────────────────────────────────
CREATE TABLE support_tickets (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_no           VARCHAR(20) NOT NULL UNIQUE,
  hospital_id         UUID        NOT NULL REFERENCES hospitals(id),
  subject             VARCHAR(200) NOT NULL,
  description         TEXT         NOT NULL,
  category            VARCHAR(20)  NOT NULL CHECK (category IN ('login','billing','bug','data','training','feature_request','other')),
  priority            VARCHAR(10)  NOT NULL CHECK (priority IN ('low','medium','high','critical')),
  status              VARCHAR(25)  NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','waiting_on_hospital','resolved','closed')),
  assigned_to         UUID         REFERENCES users(id),
  raised_by_name      VARCHAR(120),
  raised_by_contact   VARCHAR(160),
  attachments         JSONB        NOT NULL DEFAULT '[]',
  messages            JSONB        NOT NULL DEFAULT '[]',
  sla_due_at          TIMESTAMPTZ  NOT NULL,
  resolved_at         TIMESTAMPTZ,
  closed_at           TIMESTAMPTZ,
  access_status       VARCHAR(10)  NOT NULL DEFAULT 'none' CHECK (access_status IN ('none','requested','approved','rejected','expired','revoked')),
  access_reason       TEXT,
  access_hours        INT          CHECK (access_hours BETWEEN 1 AND 8),
  access_requested_by UUID,
  access_requested_at TIMESTAMPTZ,
  access_decided_by   UUID,
  access_decided_at   TIMESTAMPTZ,
  access_expires_at   TIMESTAMPTZ,
  created_by          UUID,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_tickets_hospital ON support_tickets(hospital_id);
CREATE INDEX idx_tickets_status   ON support_tickets(status, priority);

-- ─── 9. data_imports ─────────────────────────────────────────────────────────
CREATE TABLE data_imports (
  id             UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  import_no      VARCHAR(20)  NOT NULL UNIQUE,
  hospital_id    UUID         NOT NULL REFERENCES hospitals(id),
  import_type    VARCHAR(20)  NOT NULL CHECK (import_type IN ('patients','staff','price_list','drug_stock')),
  file_name      VARCHAR(255) NOT NULL,
  file_url       TEXT         NOT NULL,
  total_rows     INT          NOT NULL DEFAULT 0,
  valid_rows     INT          NOT NULL DEFAULT 0,
  failed_rows    INT          NOT NULL DEFAULT 0,
  imported_rows  INT          NOT NULL DEFAULT 0,
  error_file_url TEXT,
  status         VARCHAR(12)  NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded','validated','importing','completed','failed','cancelled')),
  created_by     UUID         NOT NULL,
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  completed_at   TIMESTAMPTZ
);

-- ─── 10. platform_settings ───────────────────────────────────────────────────
-- keys: smtp, sms, whatsapp, payment_gateway, abdm, company, billing, security, platform, counters
CREATE TABLE platform_settings (
  key        VARCHAR(40) PRIMARY KEY,
  value      JSONB        NOT NULL,
  updated_by UUID,
  updated_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ─── 11. audit_logs ──────────────────────────────────────────────────────────
CREATE TABLE audit_logs (
  id          BIGSERIAL    PRIMARY KEY,
  user_id     UUID,
  user_role   VARCHAR(30),
  hospital_id UUID,
  action      VARCHAR(60)  NOT NULL,
  module      VARCHAR(40)  NOT NULL,
  entity_id   VARCHAR(60),
  old_values  JSONB,
  new_values  JSONB,
  ip          VARCHAR(45),
  user_agent  TEXT,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_created  ON audit_logs(created_at DESC);
CREATE INDEX idx_audit_user     ON audit_logs(user_id);
CREATE INDEX idx_audit_hospital ON audit_logs(hospital_id);
CREATE INDEX idx_audit_action   ON audit_logs(action);
