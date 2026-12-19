CREATE TABLE IF NOT EXISTS subscription_plans (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code text NOT NULL UNIQUE CHECK (char_length(code) BETWEEN 2 AND 80),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 160),
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  billing_cycles jsonb NOT NULL DEFAULT '["monthly"]'::jsonb,
  currency char(3) NOT NULL DEFAULT 'INR',
  monthly_amount_minor bigint NOT NULL DEFAULT 0 CHECK (monthly_amount_minor >= 0),
  annual_amount_minor bigint NOT NULL DEFAULT 0 CHECK (annual_amount_minor >= 0),
  trial_days integer NOT NULL DEFAULT 0 CHECK (trial_days >= 0 AND trial_days <= 365),
  entitlements jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(entitlements) = 'object'),
  provider_plan_refs jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(provider_plan_refs) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO subscription_plans
  (code, name, description, currency, monthly_amount_minor, annual_amount_minor, trial_days, entitlements)
VALUES
  (
    'free',
    'Free',
    'No-cost workspace plan. Limits are configurable and can be changed by an authorized platform administrator.',
    'INR',
    0,
    0,
    0,
    '{"monthly_review_invitations":100,"locations":1,"team_members":2,"products":25,"services":25,"widgets":2,"campaigns":3,"automations":2,"report_exports":5,"advanced_analytics":false,"integrations":false}'::jsonb
  )
ON CONFLICT (code) DO NOTHING;

ALTER TABLE workspace_subscriptions
  ADD COLUMN IF NOT EXISTS plan_id bigint,
  ADD COLUMN IF NOT EXISTS billing_cycle text NOT NULL DEFAULT 'monthly'
    CHECK (billing_cycle IN ('monthly', 'annual')),
  ADD COLUMN IF NOT EXISTS trial_ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS grace_ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancel_at_period_end boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cancellation_effective_at timestamptz,
  ADD COLUMN IF NOT EXISTS scheduled_plan_id bigint,
  ADD COLUMN IF NOT EXISTS scheduled_billing_cycle text
    CHECK (scheduled_billing_cycle IS NULL OR scheduled_billing_cycle IN ('monthly', 'annual')),
  ADD COLUMN IF NOT EXISTS scheduled_effective_at timestamptz,
  ADD COLUMN IF NOT EXISTS provider_subscription_ref text,
  ADD COLUMN IF NOT EXISTS payment_provider text NOT NULL DEFAULT 'razorpay',
  ADD COLUMN IF NOT EXISTS usage_period_start timestamptz,
  ADD COLUMN IF NOT EXISTS usage_period_end timestamptz,
  ADD COLUMN IF NOT EXISTS updated_by text;

UPDATE workspace_subscriptions ws
SET plan_id = sp.id
FROM subscription_plans sp
WHERE ws.plan_code = sp.code AND ws.plan_id IS NULL;

UPDATE workspace_subscriptions
SET status = 'active'
WHERE plan_code = 'free' AND status = 'inactive';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'workspace_subscriptions'::regclass
      AND conname = 'workspace_subscriptions_plan_fk'
  ) THEN
    ALTER TABLE workspace_subscriptions
      ADD CONSTRAINT workspace_subscriptions_plan_fk
      FOREIGN KEY (plan_id) REFERENCES subscription_plans(id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'workspace_subscriptions'::regclass
      AND conname = 'workspace_subscriptions_scheduled_plan_fk'
  ) THEN
    ALTER TABLE workspace_subscriptions
      ADD CONSTRAINT workspace_subscriptions_scheduled_plan_fk
      FOREIGN KEY (scheduled_plan_id) REFERENCES subscription_plans(id);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS workspace_subscriptions_one_per_workspace_uidx
  ON workspace_subscriptions(workspace_id);

CREATE TABLE IF NOT EXISTS subscription_usage (
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  feature_key text NOT NULL CHECK (char_length(feature_key) BETWEEN 2 AND 80),
  used integer NOT NULL DEFAULT 0 CHECK (used >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, period_start, feature_key),
  CHECK (period_end > period_start)
);

CREATE TABLE IF NOT EXISTS subscription_usage_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  feature_key text NOT NULL CHECK (char_length(feature_key) BETWEEN 2 AND 80),
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  idempotency_key text NOT NULL,
  resource_type text,
  resource_id text,
  actor_user_id text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, feature_key, idempotency_key)
);

CREATE TABLE IF NOT EXISTS billing_profiles (
  workspace_id bigint PRIMARY KEY REFERENCES business_workspaces(id) ON DELETE CASCADE,
  billing_name text NOT NULL DEFAULT '',
  billing_email text NOT NULL DEFAULT '',
  billing_phone text NOT NULL DEFAULT '',
  address jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(address) = 'object'),
  gstin text,
  tax_exempt boolean NOT NULL DEFAULT false,
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE billing_records_phase8
  ADD COLUMN IF NOT EXISTS provider_event_id text,
  ADD COLUMN IF NOT EXISTS invoice_reference text,
  ADD COLUMN IF NOT EXISTS billing_period_start timestamptz,
  ADD COLUMN IF NOT EXISTS billing_period_end timestamptz,
  ADD COLUMN IF NOT EXISTS subtotal_minor bigint CHECK (subtotal_minor >= 0),
  ADD COLUMN IF NOT EXISTS tax_minor bigint CHECK (tax_minor >= 0),
  ADD COLUMN IF NOT EXISTS tax_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS refund_minor bigint CHECK (refund_minor >= 0),
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS billing_records_phase8_provider_event_uidx
  ON billing_records_phase8(workspace_id, provider_event_id)
  WHERE provider_event_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS billing_records_phase8_provider_reference_uidx
  ON billing_records_phase8(workspace_id, provider_reference)
  WHERE provider_reference IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS billing_records_phase8_invoice_reference_uidx
  ON billing_records_phase8(workspace_id, invoice_reference)
  WHERE invoice_reference IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS billing_records_phase8_idempotency_uidx
  ON billing_records_phase8(workspace_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS billing_webhook_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider text NOT NULL CHECK (provider IN ('razorpay')),
  provider_event_id text NOT NULL,
  workspace_id bigint REFERENCES business_workspaces(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  payload_digest text NOT NULL CHECK (char_length(payload_digest) = 64),
  processed boolean NOT NULL DEFAULT false,
  processing_error text,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE (provider, provider_event_id)
);

CREATE TABLE IF NOT EXISTS billing_audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  actor_user_id text,
  action text NOT NULL CHECK (char_length(action) BETWEEN 2 AND 160),
  subscription_id bigint,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS subscription_usage_workspace_feature_idx
  ON subscription_usage(workspace_id, feature_key, period_start DESC);
CREATE INDEX IF NOT EXISTS subscription_usage_events_workspace_feature_idx
  ON subscription_usage_events(workspace_id, feature_key, occurred_at DESC);
CREATE INDEX IF NOT EXISTS billing_records_phase8_workspace_kind_idx
  ON billing_records_phase8(workspace_id, kind, created_at DESC);
CREATE INDEX IF NOT EXISTS billing_webhook_events_pending_idx
  ON billing_webhook_events(processed, received_at);

CREATE TABLE IF NOT EXISTS billing_tax_rules (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  country_code char(2) NOT NULL,
  region_code text NOT NULL DEFAULT '',
  tax_name text NOT NULL CHECK (char_length(tax_name) BETWEEN 2 AND 80),
  tax_rate_bps integer NOT NULL CHECK (tax_rate_bps >= 0 AND tax_rate_bps <= 10000),
  is_inclusive boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  effective_from timestamptz NOT NULL DEFAULT now(),
  effective_to timestamptz,
  CHECK (effective_to IS NULL OR effective_to > effective_from),
  UNIQUE (country_code, region_code, tax_name, effective_from)
);
