-- 12. password_reset_requests: hospital admin forgot-password requests approved by a super admin
CREATE TABLE password_reset_requests (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hospital_id        uuid NOT NULL REFERENCES hospitals(id),
  status             varchar(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','expired')),
  request_ip         varchar(45),
  request_user_agent text,
  decided_by         uuid,
  decided_at         timestamptz,
  reject_reason      text,
  email_sent         boolean,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_pwreq_status ON password_reset_requests(status, created_at);
CREATE INDEX idx_pwreq_hospital ON password_reset_requests(hospital_id);
-- At most one pending request per admin
CREATE UNIQUE INDEX uq_pwreq_pending ON password_reset_requests(user_id) WHERE status = 'pending';
