CREATE UNIQUE INDEX IF NOT EXISTS business_widgets_workspace_id_uidx
  ON business_widgets(workspace_id, id);

ALTER TABLE business_widgets
  ADD COLUMN IF NOT EXISTS published_at timestamptz,
  ADD COLUMN IF NOT EXISTS created_by text,
  ADD COLUMN IF NOT EXISTS updated_by text,
  ADD COLUMN IF NOT EXISTS entitlement_key text NOT NULL DEFAULT 'website_widgets';

UPDATE business_widgets SET status = 'published' WHERE status = 'active';
UPDATE business_widgets SET status = 'disabled' WHERE status = 'paused';
ALTER TABLE business_widgets
  DROP CONSTRAINT IF EXISTS business_widgets_status_check,
  ADD CONSTRAINT business_widgets_status_check
    CHECK (status IN ('draft', 'published', 'disabled', 'archived'));

ALTER TABLE widget_installations
  ADD COLUMN IF NOT EXISTS verification_token_hash text,
  ADD COLUMN IF NOT EXISTS verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS created_by text;

CREATE UNIQUE INDEX IF NOT EXISTS widget_installations_workspace_id_uidx
  ON widget_installations(workspace_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS widget_installations_workspace_widget_domain_uidx
  ON widget_installations(workspace_id, widget_id, lower(domain))
  WHERE status <> 'disabled';
CREATE UNIQUE INDEX IF NOT EXISTS widget_installations_workspace_widget_id_uidx
  ON widget_installations(workspace_id, widget_id, id);

ALTER TABLE widget_installations
  DROP CONSTRAINT IF EXISTS widget_installations_widget_workspace_fk;
ALTER TABLE widget_installations
  ADD CONSTRAINT widget_installations_widget_workspace_fk
  FOREIGN KEY (workspace_id, widget_id)
  REFERENCES business_widgets(workspace_id, id) ON DELETE CASCADE;

CREATE TABLE IF NOT EXISTS widget_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL,
  widget_id bigint NOT NULL,
  installation_id bigint NOT NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'impression', 'review_interaction', 'profile_click',
    'write_review_click', 'review_submission'
  )),
  referrer_domain text NOT NULL CHECK (char_length(referrer_domain) BETWEEN 1 AND 253),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, widget_id, installation_id)
    REFERENCES widget_installations(workspace_id, widget_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS widget_events_workspace_widget_time_idx
  ON widget_events(workspace_id, widget_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS widget_events_installation_type_time_idx
  ON widget_events(installation_id, event_type, occurred_at DESC);

CREATE TABLE IF NOT EXISTS widget_entitlements (
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  entitlement_key text NOT NULL CHECK (char_length(entitlement_key) BETWEEN 2 AND 80),
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, entitlement_key)
);
