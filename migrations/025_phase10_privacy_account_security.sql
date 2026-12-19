CREATE TABLE IF NOT EXISTS data_subject_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  requester_user_id text NOT NULL,
  request_type text NOT NULL CHECK (request_type IN ('export', 'erasure', 'correction')),
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'under_review', 'completed', 'rejected')),
  details text NOT NULL DEFAULT '',
  reviewed_by text,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS data_retention_policies (
  workspace_id bigint PRIMARY KEY REFERENCES business_workspaces(id) ON DELETE CASCADE,
  retention_days integer NOT NULL DEFAULT 2555 CHECK (retention_days BETWEEN 30 AND 3650),
  legal_hold boolean NOT NULL DEFAULT false,
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workspace_closure_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  requester_user_id text NOT NULL,
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'under_review', 'cancelled', 'completed')),
  reason text NOT NULL DEFAULT '',
  effective_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS security_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint REFERENCES business_workspaces(id) ON DELETE CASCADE,
  actor_user_id text,
  event_type text NOT NULL CHECK (char_length(event_type) BETWEEN 2 AND 160),
  ip_hash text,
  user_agent text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS account_session_metadata (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id text NOT NULL,
  session_ref text NOT NULL,
  ip_hash text,
  user_agent text,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'revoked', 'expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz,
  revoked_at timestamptz,
  UNIQUE (user_id, session_ref)
);

CREATE INDEX IF NOT EXISTS data_subject_requests_workspace_status_idx
  ON data_subject_requests(workspace_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS workspace_closure_requests_workspace_status_idx
  ON workspace_closure_requests(workspace_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS security_events_workspace_time_idx
  ON security_events(workspace_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS account_session_metadata_user_status_idx
  ON account_session_metadata(user_id, status, last_seen_at DESC);
