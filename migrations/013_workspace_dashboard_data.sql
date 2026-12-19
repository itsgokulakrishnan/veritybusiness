CREATE TABLE IF NOT EXISTS business_profiles (
  workspace_id bigint PRIMARY KEY REFERENCES business_workspaces(id) ON DELETE CASCADE,
  business_name text NOT NULL CHECK (char_length(business_name) BETWEEN 2 AND 160),
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT '',
  website text NOT NULL DEFAULT '',
  public_email text NOT NULL DEFAULT '',
  public_phone text NOT NULL DEFAULT '',
  address jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(address) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workspace_preferences (
  workspace_id bigint PRIMARY KEY REFERENCES business_workspaces(id) ON DELETE CASCADE,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(settings) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS business_reviews (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  legacy_record_id bigint UNIQUE REFERENCES portal_records(id) ON DELETE SET NULL,
  customer_name text NOT NULL DEFAULT '',
  rating numeric(2, 1) NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT '',
  is_verified boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('pending', 'published', 'hidden')),
  source text NOT NULL DEFAULT 'business_portal',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS business_competitors (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 160),
  website text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'tracked' CHECK (status IN ('tracked', 'paused')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE review_responses
  ADD COLUMN IF NOT EXISTS business_review_id bigint;

ALTER TABLE review_responses
  ALTER COLUMN review_record_id DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'review_responses'::regclass
      AND conname = 'review_responses_business_review_fk'
  ) THEN
    ALTER TABLE review_responses
      ADD CONSTRAINT review_responses_business_review_fk
      FOREIGN KEY (business_review_id) REFERENCES business_reviews(id) ON DELETE CASCADE;
  END IF;
END $$;

INSERT INTO business_reviews (
  workspace_id, legacy_record_id, customer_name, rating, title, body, category,
  is_verified, status, source, created_at, updated_at
)
SELECT
  pr.workspace_id,
  pr.id,
  COALESCE(pr.data->>'customerName', pr.data->>'customer', ''),
  (pr.data->>'rating')::numeric(2, 1),
  COALESCE(pr.data->>'title', pr.data->>'reviewTitle', ''),
  COALESCE(pr.data->>'reviewText', pr.data->>'body', pr.data->>'text', ''),
  COALESCE(pr.data->>'category', ''),
  lower(COALESCE(pr.data->>'verified', pr.data->>'isVerified', 'false')) IN ('true', 'yes', 'verified'),
  CASE
    WHEN lower(COALESCE(pr.data->>'status', '')) IN ('pending', 'pending business review', 'submitted') THEN 'pending'
    WHEN lower(COALESCE(pr.data->>'status', '')) IN ('hidden', 'removed', 'rejected') THEN 'hidden'
    ELSE 'published'
  END,
  COALESCE(NULLIF(pr.data->>'source', ''), 'legacy_portal'),
  pr.created_at,
  pr.updated_at
FROM portal_records pr
WHERE pr.resource = 'reviews'
  AND pr.workspace_id IS NOT NULL
  AND pr.is_demo = false
  AND COALESCE(pr.data->>'rating', '') ~ '^[1-5](\\.[0-9])?$'
ON CONFLICT (legacy_record_id) DO NOTHING;

UPDATE review_responses rr
SET business_review_id = br.id
FROM business_reviews br
WHERE rr.review_record_id = br.legacy_record_id
  AND rr.workspace_id = br.workspace_id
  AND rr.business_review_id IS NULL;

INSERT INTO business_profiles (
  workspace_id, business_name, description, category, website, public_email,
  public_phone, address, updated_at
)
SELECT DISTINCT ON (pr.workspace_id)
  pr.workspace_id,
  left(COALESCE(NULLIF(pr.data->>'businessName', ''), NULLIF(pr.data->>'name', ''), 'My Business'), 160),
  COALESCE(pr.data->>'description', ''),
  COALESCE(pr.data->>'category', pr.data->>'industry', ''),
  COALESCE(pr.data->>'website', ''),
  COALESCE(pr.data->>'email', pr.data->>'publicEmail', ''),
  COALESCE(pr.data->>'phone', pr.data->>'publicPhone', ''),
  CASE WHEN jsonb_typeof(pr.data->'address') = 'object' THEN pr.data->'address' ELSE '{}'::jsonb END,
  pr.updated_at
FROM portal_records pr
WHERE pr.resource = 'business_profile'
  AND pr.workspace_id IS NOT NULL
  AND pr.is_demo = false
  AND char_length(COALESCE(NULLIF(pr.data->>'businessName', ''), NULLIF(pr.data->>'name', ''), '')) BETWEEN 2 AND 160
ORDER BY pr.workspace_id, pr.updated_at DESC, pr.id DESC
ON CONFLICT (workspace_id) DO NOTHING;

INSERT INTO workspace_preferences (workspace_id, settings, updated_at)
SELECT DISTINCT ON (pr.workspace_id)
  pr.workspace_id, pr.data, pr.updated_at
FROM portal_records pr
WHERE pr.resource = 'workspace_settings'
  AND pr.workspace_id IS NOT NULL
  AND pr.is_demo = false
ORDER BY pr.workspace_id, pr.updated_at DESC, pr.id DESC
ON CONFLICT (workspace_id) DO NOTHING;

INSERT INTO business_competitors (workspace_id, name, website, status, created_at, updated_at)
SELECT
  pr.workspace_id,
  left(COALESCE(NULLIF(pr.data->>'name', ''), 'Unnamed competitor'), 160),
  COALESCE(pr.data->>'website', pr.data->>'domain', ''),
  CASE WHEN lower(COALESCE(pr.data->>'status', '')) = 'paused' THEN 'paused' ELSE 'tracked' END,
  pr.created_at,
  pr.updated_at
FROM portal_records pr
WHERE pr.resource = 'competitors'
  AND pr.workspace_id IS NOT NULL
  AND pr.is_demo = false
  AND char_length(COALESCE(pr.data->>'name', '')) BETWEEN 2 AND 160;

CREATE INDEX IF NOT EXISTS business_reviews_workspace_created_idx
  ON business_reviews(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS business_reviews_workspace_rating_idx
  ON business_reviews(workspace_id, rating, created_at DESC);
CREATE INDEX IF NOT EXISTS business_competitors_workspace_updated_idx
  ON business_competitors(workspace_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS review_responses_workspace_business_review_idx
  ON review_responses(workspace_id, business_review_id, created_at DESC);
