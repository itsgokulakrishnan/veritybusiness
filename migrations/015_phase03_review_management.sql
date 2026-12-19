CREATE UNIQUE INDEX IF NOT EXISTS business_products_workspace_id_id_uidx
  ON business_products(workspace_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS business_services_workspace_id_id_uidx
  ON business_services(workspace_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS business_reviews_workspace_id_id_uidx
  ON business_reviews(workspace_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS review_responses_workspace_id_id_uidx
  ON review_responses(workspace_id, id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'review_responses_workspace_business_review_fk') THEN
    ALTER TABLE review_responses
      ADD CONSTRAINT review_responses_workspace_business_review_fk
      FOREIGN KEY (workspace_id, business_review_id) REFERENCES business_reviews(workspace_id, id);
  END IF;
END $$;

ALTER TABLE business_reviews
  ADD COLUMN IF NOT EXISTS product_id bigint,
  ADD COLUMN IF NOT EXISTS service_id bigint,
  ADD COLUMN IF NOT EXISTS assigned_user_id text,
  ADD COLUMN IF NOT EXISTS assigned_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_reviews_workspace_product_fk') THEN
    ALTER TABLE business_reviews
      ADD CONSTRAINT business_reviews_workspace_product_fk
      FOREIGN KEY (workspace_id, product_id) REFERENCES business_products(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_reviews_workspace_service_fk') THEN
    ALTER TABLE business_reviews
      ADD CONSTRAINT business_reviews_workspace_service_fk
      FOREIGN KEY (workspace_id, service_id) REFERENCES business_services(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_reviews_single_subject_check') THEN
    ALTER TABLE business_reviews
      ADD CONSTRAINT business_reviews_single_subject_check
      CHECK (product_id IS NULL OR service_id IS NULL);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS review_user_state (
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  review_id bigint NOT NULL REFERENCES business_reviews(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  read_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, review_id, user_id),
  FOREIGN KEY (workspace_id, review_id) REFERENCES business_reviews(workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS review_tags (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name),
  UNIQUE (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS review_tag_links (
  workspace_id bigint NOT NULL,
  review_id bigint NOT NULL,
  tag_id bigint NOT NULL,
  added_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, review_id, tag_id),
  FOREIGN KEY (workspace_id, review_id) REFERENCES business_reviews(workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, tag_id) REFERENCES review_tags(workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS review_internal_notes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL,
  review_id bigint NOT NULL,
  author_user_id text NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, review_id) REFERENCES business_reviews(workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS review_media (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL,
  review_id bigint NOT NULL,
  storage_ref text,
  public_url text,
  media_type text NOT NULL CHECK (media_type IN ('image', 'video')),
  visibility text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (storage_ref IS NOT NULL OR public_url IS NOT NULL),
  FOREIGN KEY (workspace_id, review_id) REFERENCES business_reviews(workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS review_living_updates (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL,
  review_id bigint NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  source text NOT NULL DEFAULT 'consumer',
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, review_id) REFERENCES business_reviews(workspace_id, id) ON DELETE CASCADE
);

ALTER TABLE purchase_verifications
  ADD COLUMN IF NOT EXISTS business_review_id bigint;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_verifications_workspace_review_fk') THEN
    ALTER TABLE purchase_verifications
      ADD CONSTRAINT purchase_verifications_workspace_review_fk
      FOREIGN KEY (workspace_id, business_review_id) REFERENCES business_reviews(workspace_id, id) ON DELETE CASCADE;
  END IF;
END $$;

UPDATE purchase_verifications pv
SET business_review_id = br.id
FROM business_reviews br
WHERE pv.review_record_id = br.legacy_record_id
  AND pv.workspace_id = br.workspace_id
  AND pv.business_review_id IS NULL;

ALTER TABLE customer_issues
  ADD COLUMN IF NOT EXISTS business_review_id bigint,
  ADD COLUMN IF NOT EXISTS business_resolved_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_issues_workspace_review_fk') THEN
    ALTER TABLE customer_issues
      ADD CONSTRAINT customer_issues_workspace_review_fk
      FOREIGN KEY (workspace_id, business_review_id) REFERENCES business_reviews(workspace_id, id);
  END IF;
END $$;

UPDATE customer_issues ci
SET business_review_id = br.id
FROM business_reviews br
WHERE ci.review_record_id = br.legacy_record_id
  AND ci.workspace_id = br.workspace_id
  AND ci.business_review_id IS NULL;

CREATE TABLE IF NOT EXISTS review_response_templates (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name)
);

CREATE TABLE IF NOT EXISTS review_response_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL,
  response_id bigint NOT NULL REFERENCES review_responses(id) ON DELETE CASCADE,
  actor_user_id text NOT NULL,
  body text NOT NULL,
  status text NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, response_id) REFERENCES review_responses(workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS review_disputes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL,
  review_id bigint NOT NULL,
  reporter_user_id text NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 2 AND 80),
  details text NOT NULL CHECK (char_length(details) BETWEEN 10 AND 5000),
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'under_review', 'decision_upheld', 'decision_removed', 'appeal_submitted')),
  appeal_details text,
  moderation_decision text CHECK (moderation_decision IN ('upheld', 'removed')),
  moderation_reason text,
  moderator_user_id text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, review_id) REFERENCES business_reviews(workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS business_questions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  product_id bigint,
  service_id bigint,
  customer_name text NOT NULL DEFAULT '',
  question text NOT NULL CHECK (char_length(question) BETWEEN 5 AND 5000),
  status text NOT NULL DEFAULT 'unanswered' CHECK (status IN ('unanswered', 'answered', 'hidden')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (product_id IS NULL OR service_id IS NULL),
  FOREIGN KEY (workspace_id, product_id) REFERENCES business_products(workspace_id, id),
  FOREIGN KEY (workspace_id, service_id) REFERENCES business_services(workspace_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS business_questions_workspace_id_id_uidx
  ON business_questions(workspace_id, id);

CREATE TABLE IF NOT EXISTS business_question_answers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL,
  question_id bigint NOT NULL,
  author_user_id text NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id) REFERENCES business_workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, question_id) REFERENCES business_questions(workspace_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS business_question_answers_workspace_question_id_id_uidx
  ON business_question_answers(workspace_id, question_id, id);

CREATE TABLE IF NOT EXISTS business_question_answer_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL,
  question_id bigint NOT NULL,
  answer_id bigint NOT NULL,
  actor_user_id text NOT NULL,
  body text NOT NULL,
  status text NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, question_id) REFERENCES business_questions(workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, question_id, answer_id)
    REFERENCES business_question_answers(workspace_id, question_id, id) ON DELETE CASCADE
);

ALTER TABLE workspace_notifications
  ADD COLUMN IF NOT EXISTS href text;

CREATE INDEX IF NOT EXISTS review_user_state_workspace_user_idx
  ON review_user_state(workspace_id, user_id, read_at);
CREATE INDEX IF NOT EXISTS review_internal_notes_workspace_review_idx
  ON review_internal_notes(workspace_id, review_id, created_at DESC);
CREATE INDEX IF NOT EXISTS review_media_workspace_review_idx
  ON review_media(workspace_id, review_id, visibility);
CREATE INDEX IF NOT EXISTS review_living_updates_workspace_review_idx
  ON review_living_updates(workspace_id, review_id, created_at DESC);
CREATE INDEX IF NOT EXISTS review_disputes_workspace_status_idx
  ON review_disputes(workspace_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS business_questions_workspace_status_idx
  ON business_questions(workspace_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS business_question_answers_question_idx
  ON business_question_answers(workspace_id, question_id, created_at DESC);

CREATE TABLE IF NOT EXISTS workspace_notification_reads (
  notification_id bigint NOT NULL REFERENCES workspace_notifications(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (notification_id, user_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS review_disputes_one_open_per_review_uidx
  ON review_disputes(workspace_id, review_id)
  WHERE status IN ('submitted', 'under_review', 'appeal_submitted');
