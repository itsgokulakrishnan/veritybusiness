CREATE TABLE IF NOT EXISTS review_responses (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  review_record_id bigint NOT NULL REFERENCES portal_records(id) ON DELETE CASCADE,
  author_user_id text NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'archived')),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customer_issues (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  review_record_id bigint REFERENCES portal_records(id) ON DELETE SET NULL,
  reporter_name text,
  summary text NOT NULL CHECK (char_length(summary) BETWEEN 3 AND 5000),
  category text NOT NULL CHECK (char_length(category) BETWEEN 2 AND 80),
  priority text NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'awaiting_customer', 'resolved', 'reopened', 'escalated')),
  assigned_user_id text,
  due_at timestamptz,
  customer_confirmed_at timestamptz,
  reopened_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customer_issue_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  issue_id bigint NOT NULL REFERENCES customer_issues(id) ON DELETE CASCADE,
  actor_user_id text NOT NULL,
  event_type text NOT NULL CHECK (char_length(event_type) BETWEEN 2 AND 80),
  message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 5000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS review_responses_workspace_review_idx
  ON review_responses(workspace_id, review_record_id, created_at DESC);
CREATE INDEX IF NOT EXISTS customer_issues_workspace_status_idx
  ON customer_issues(workspace_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS customer_issue_events_issue_idx
  ON customer_issue_events(issue_id, created_at DESC);
