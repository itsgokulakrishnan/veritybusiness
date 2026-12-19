CREATE TABLE IF NOT EXISTS analytics_snapshots (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  metric_key text NOT NULL CHECK (char_length(metric_key) BETWEEN 2 AND 120),
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  value jsonb NOT NULL CHECK (jsonb_typeof(value) IN ('object', 'array', 'number', 'string')),
  source text NOT NULL DEFAULT 'import'
    CHECK (source IN ('import', 'calculated', 'provider')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (period_end >= period_start)
);

CREATE TABLE IF NOT EXISTS business_reports (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 160),
  report_type text NOT NULL CHECK (char_length(report_type) BETWEEN 2 AND 80),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'queued', 'completed', 'failed', 'archived')),
  parameters jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(parameters) = 'object'),
  output jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_assistant_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  actor_user_id text NOT NULL,
  prompt text NOT NULL CHECK (char_length(prompt) BETWEEN 1 AND 10000),
  response text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'completed', 'failed', 'not_configured')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS analytics_snapshots_workspace_period_idx
  ON analytics_snapshots(workspace_id, metric_key, period_start DESC);
CREATE INDEX IF NOT EXISTS business_reports_workspace_idx
  ON business_reports(workspace_id, status, updated_at DESC);
