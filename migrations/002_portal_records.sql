ALTER TABLE business_support_requests
  ADD COLUMN IF NOT EXISTS owner_user_id text;

CREATE TABLE IF NOT EXISTS portal_records (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_user_id text NOT NULL,
  resource text NOT NULL CHECK (
    resource IN (
      'business_profile',
      'business_locations',
      'reviews',
      'review_responses',
      'review_invitations',
      'qr_codes',
      'feedback',
      'issues',
      'competitors',
      'reputation_tools',
      'widgets',
      'automations',
      'team_members',
      'billing_records',
      'notifications',
      'workspace_settings',
      'verification',
      'onboarding'
    )
  ),
  data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS portal_records_owner_resource_updated_idx
  ON portal_records (owner_user_id, resource, updated_at DESC);
