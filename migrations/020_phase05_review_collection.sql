ALTER TABLE review_campaigns
  ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'email',
  ADD COLUMN IF NOT EXISTS template_id bigint,
  ADD COLUMN IF NOT EXISTS audience jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

ALTER TABLE review_campaigns
  DROP CONSTRAINT IF EXISTS review_campaigns_channel_check,
  ADD CONSTRAINT review_campaigns_channel_check
    CHECK (channel IN ('email', 'whatsapp', 'sms')),
  DROP CONSTRAINT IF EXISTS review_campaigns_audience_check,
  ADD CONSTRAINT review_campaigns_audience_check
    CHECK (jsonb_typeof(audience) = 'array');

ALTER TABLE review_campaigns
  DROP CONSTRAINT IF EXISTS review_campaigns_status_check,
  ADD CONSTRAINT review_campaigns_status_check
    CHECK (status IN ('draft', 'scheduled', 'active', 'paused', 'completed', 'cancelled', 'archived'));

ALTER TABLE review_invitations
  ADD COLUMN IF NOT EXISTS customer_id bigint,
  ADD COLUMN IF NOT EXISTS order_id bigint,
  ADD COLUMN IF NOT EXISTS product_id bigint,
  ADD COLUMN IF NOT EXISTS service_id bigint,
  ADD COLUMN IF NOT EXISTS location_id bigint,
  ADD COLUMN IF NOT EXISTS automation_id bigint,
  ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'email',
  ADD COLUMN IF NOT EXISTS template_id bigint,
  ADD COLUMN IF NOT EXISTS token_hash text,
  ADD COLUMN IF NOT EXISTS token_ciphertext text,
  ADD COLUMN IF NOT EXISTS unsubscribe_token_hash text,
  ADD COLUMN IF NOT EXISTS unsubscribe_token_ciphertext text,
  ADD COLUMN IF NOT EXISTS contact_hash text,
  ADD COLUMN IF NOT EXISTS provider_message_id text,
  ADD COLUMN IF NOT EXISTS last_error text,
  ADD COLUMN IF NOT EXISTS opened_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reminder_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS consent_recorded_at timestamptz;

ALTER TABLE review_invitations
  DROP CONSTRAINT IF EXISTS review_invitations_status_check,
  ADD CONSTRAINT review_invitations_status_check
    CHECK (status IN ('draft', 'scheduled', 'queued', 'sending', 'sent', 'delivered', 'opened',
      'completed', 'failed', 'opted_out', 'cancelled')),
  DROP CONSTRAINT IF EXISTS review_invitations_channel_check,
  ADD CONSTRAINT review_invitations_channel_check CHECK (channel IN ('email', 'whatsapp', 'sms')),
  DROP CONSTRAINT IF EXISTS review_invitations_target_check,
  ADD CONSTRAINT review_invitations_target_check CHECK (product_id IS NULL OR service_id IS NULL);

CREATE UNIQUE INDEX IF NOT EXISTS review_campaigns_workspace_id_uidx
  ON review_campaigns(workspace_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS message_templates_workspace_id_uidx
  ON message_templates(workspace_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS review_automations_workspace_id_uidx
  ON review_automations(workspace_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS review_invitations_workspace_token_uidx
  ON review_invitations(workspace_id, token_hash) WHERE token_hash IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS review_invitations_workspace_id_uidx
  ON review_invitations(workspace_id, id);
CREATE INDEX IF NOT EXISTS review_invitations_workspace_contact_idx
  ON review_invitations(workspace_id, contact_hash, channel, created_at DESC)
  WHERE contact_hash IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'review_campaigns_workspace_template_fk') THEN
    ALTER TABLE review_campaigns
      ADD CONSTRAINT review_campaigns_workspace_template_fk
      FOREIGN KEY (workspace_id, template_id) REFERENCES message_templates(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'review_invitations_workspace_campaign_fk') THEN
    ALTER TABLE review_invitations
      ADD CONSTRAINT review_invitations_workspace_campaign_fk
      FOREIGN KEY (workspace_id, campaign_id) REFERENCES review_campaigns(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'review_invitations_workspace_template_fk') THEN
    ALTER TABLE review_invitations
      ADD CONSTRAINT review_invitations_workspace_template_fk
      FOREIGN KEY (workspace_id, template_id) REFERENCES message_templates(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'review_invitations_workspace_customer_fk') THEN
    ALTER TABLE review_invitations
      ADD CONSTRAINT review_invitations_workspace_customer_fk
      FOREIGN KEY (workspace_id, customer_id) REFERENCES business_customers(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'review_invitations_workspace_order_fk') THEN
    ALTER TABLE review_invitations
      ADD CONSTRAINT review_invitations_workspace_order_fk
      FOREIGN KEY (workspace_id, order_id) REFERENCES business_orders(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'review_invitations_workspace_product_fk') THEN
    ALTER TABLE review_invitations
      ADD CONSTRAINT review_invitations_workspace_product_fk
      FOREIGN KEY (workspace_id, product_id) REFERENCES business_products(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'review_invitations_workspace_service_fk') THEN
    ALTER TABLE review_invitations
      ADD CONSTRAINT review_invitations_workspace_service_fk
      FOREIGN KEY (workspace_id, service_id) REFERENCES business_services(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'review_invitations_workspace_location_fk') THEN
    ALTER TABLE review_invitations
      ADD CONSTRAINT review_invitations_workspace_location_fk
      FOREIGN KEY (workspace_id, location_id) REFERENCES business_locations_phase4(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'review_invitations_workspace_automation_fk') THEN
    ALTER TABLE review_invitations
      ADD CONSTRAINT review_invitations_workspace_automation_fk
      FOREIGN KEY (workspace_id, automation_id) REFERENCES review_automations(workspace_id, id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS review_channel_consents (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('email', 'whatsapp', 'sms')),
  contact_hash text NOT NULL,
  consent_status text NOT NULL CHECK (consent_status IN ('opted_in', 'opted_out')),
  consent_source text NOT NULL CHECK (consent_source IN ('customer_record', 'business_confirmation', 'unsubscribe')),
  recorded_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, channel, contact_hash)
);

CREATE TABLE IF NOT EXISTS review_message_jobs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  invitation_id bigint NOT NULL,
  job_type text NOT NULL CHECK (job_type IN ('invitation', 'reminder')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'sent', 'failed', 'blocked', 'cancelled')),
  due_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 10),
  lease_id text,
  provider_message_id text,
  last_error text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, idempotency_key),
  FOREIGN KEY (workspace_id, invitation_id)
    REFERENCES review_invitations(workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS review_message_jobs_due_idx
  ON review_message_jobs(status, due_at, id) WHERE status = 'queued';
CREATE UNIQUE INDEX IF NOT EXISTS review_message_jobs_workspace_id_uidx
  ON review_message_jobs(workspace_id, id);

CREATE TABLE IF NOT EXISTS review_message_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  invitation_id bigint NOT NULL,
  job_id bigint,
  event_type text NOT NULL CHECK (event_type IN ('queued', 'sent', 'delivered', 'opened', 'failed', 'unsubscribed')),
  provider_event_id text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, invitation_id)
    REFERENCES review_invitations(workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, job_id)
    REFERENCES review_message_jobs(workspace_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS review_message_events_provider_uidx
  ON review_message_events(workspace_id, provider_event_id) WHERE provider_event_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS review_forms (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 160),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  dimensions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(dimensions) = 'array'),
  questions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(questions) = 'array'),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS review_forms_one_published_per_workspace_uidx
  ON review_forms(workspace_id) WHERE status = 'published';

ALTER TABLE review_collection_links
  ADD COLUMN IF NOT EXISTS form_id bigint;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'review_collection_links_workspace_form_fk') THEN
    ALTER TABLE review_collection_links
      ADD CONSTRAINT review_collection_links_workspace_form_fk
      FOREIGN KEY (workspace_id, form_id) REFERENCES review_forms(workspace_id, id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS review_qr_codes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  location_id bigint,
  product_id bigint,
  service_id bigint,
  form_id bigint,
  label text NOT NULL CHECK (char_length(label) BETWEEN 2 AND 160),
  headline text NOT NULL DEFAULT 'Share your honest experience' CHECK (char_length(headline) BETWEEN 1 AND 180),
  appearance jsonb NOT NULL DEFAULT '{"dark":"#19243A","light":"#FFFFFF"}'::jsonb
    CHECK (jsonb_typeof(appearance) = 'object'),
  public_url text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  svg text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  scan_count bigint NOT NULL DEFAULT 0 CHECK (scan_count >= 0),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (product_id IS NULL OR service_id IS NULL),
  UNIQUE (workspace_id, id),
  FOREIGN KEY (workspace_id, location_id) REFERENCES business_locations_phase4(workspace_id, id),
  FOREIGN KEY (workspace_id, product_id) REFERENCES business_products(workspace_id, id),
  FOREIGN KEY (workspace_id, service_id) REFERENCES business_services(workspace_id, id),
  FOREIGN KEY (workspace_id, form_id) REFERENCES review_forms(workspace_id, id)
);

ALTER TABLE business_reviews
  ADD COLUMN IF NOT EXISTS campaign_id bigint,
  ADD COLUMN IF NOT EXISTS invitation_id bigint,
  ADD COLUMN IF NOT EXISTS form_id bigint,
  ADD COLUMN IF NOT EXISTS qr_code_id bigint,
  ADD COLUMN IF NOT EXISTS feedback_answers jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_reviews_workspace_campaign_fk') THEN
    ALTER TABLE business_reviews
      ADD CONSTRAINT business_reviews_workspace_campaign_fk
      FOREIGN KEY (workspace_id, campaign_id) REFERENCES review_campaigns(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_reviews_workspace_invitation_fk') THEN
    ALTER TABLE business_reviews
      ADD CONSTRAINT business_reviews_workspace_invitation_fk
      FOREIGN KEY (workspace_id, invitation_id) REFERENCES review_invitations(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_reviews_workspace_form_fk') THEN
    ALTER TABLE business_reviews
      ADD CONSTRAINT business_reviews_workspace_form_fk
      FOREIGN KEY (workspace_id, form_id) REFERENCES review_forms(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_reviews_workspace_qr_fk') THEN
    ALTER TABLE business_reviews
      ADD CONSTRAINT business_reviews_workspace_qr_fk
      FOREIGN KEY (workspace_id, qr_code_id) REFERENCES review_qr_codes(workspace_id, id);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS business_reviews_invitation_uidx
  ON business_reviews(workspace_id, invitation_id) WHERE invitation_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS business_reviews_campaign_idx
  ON business_reviews(workspace_id, campaign_id, created_at DESC) WHERE campaign_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS review_automation_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  automation_id bigint NOT NULL,
  order_id bigint,
  invitation_id bigint,
  status text NOT NULL CHECK (status IN ('queued', 'created', 'skipped', 'failed')),
  detail text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, automation_id, order_id),
  FOREIGN KEY (workspace_id, automation_id) REFERENCES review_automations(workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, order_id) REFERENCES business_orders(workspace_id, id),
  FOREIGN KEY (workspace_id, invitation_id) REFERENCES review_invitations(workspace_id, id)
);

CREATE INDEX IF NOT EXISTS review_automation_runs_history_idx
  ON review_automation_runs(workspace_id, automation_id, created_at DESC);
