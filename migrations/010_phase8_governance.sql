CREATE TABLE IF NOT EXISTS workspace_subscriptions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  plan_code text NOT NULL CHECK (char_length(plan_code) BETWEEN 2 AND 80),
  status text NOT NULL DEFAULT 'inactive'
    CHECK (status IN ('inactive', 'trialing', 'active', 'past_due', 'cancelled')),
  external_customer_ref text,
  current_period_end timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing_records_phase8 (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('invoice', 'payment', 'refund', 'credit')),
  amount_minor bigint,
  currency char(3),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'completed', 'failed', 'cancelled')),
  provider_reference text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workspace_notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  recipient_user_id text,
  category text NOT NULL CHECK (char_length(category) BETWEEN 2 AND 80),
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 160),
  body text,
  status text NOT NULL DEFAULT 'unread' CHECK (status IN ('unread', 'read', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS consent_records (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  subject_ref text NOT NULL,
  purpose text NOT NULL CHECK (char_length(purpose) BETWEEN 2 AND 160),
  granted boolean NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object')
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint REFERENCES business_workspaces(id) ON DELETE CASCADE,
  actor_user_id text,
  action text NOT NULL CHECK (char_length(action) BETWEEN 2 AND 160),
  resource text,
  resource_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS workspace_notifications_workspace_idx
  ON workspace_notifications(workspace_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_workspace_idx
  ON audit_logs(workspace_id, created_at DESC);
