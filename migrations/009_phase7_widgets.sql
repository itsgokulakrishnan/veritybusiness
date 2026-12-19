CREATE TABLE IF NOT EXISTS business_widgets (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 160),
  widget_type text NOT NULL CHECK (char_length(widget_type) BETWEEN 2 AND 80),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'paused', 'archived')),
  configuration jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(configuration) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS widget_installations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  widget_id bigint NOT NULL REFERENCES business_widgets(id) ON DELETE CASCADE,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  domain text NOT NULL CHECK (char_length(domain) BETWEEN 3 AND 253),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'verified', 'active', 'disabled')),
  install_token_ref text,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS business_widgets_workspace_idx
  ON business_widgets(workspace_id, status);
CREATE INDEX IF NOT EXISTS widget_installations_workspace_idx
  ON widget_installations(workspace_id, status);
