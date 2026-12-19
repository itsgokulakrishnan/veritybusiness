DO $$
DECLARE
  missing_tables text[];
BEGIN
  SELECT array_agg(required.table_name)
  INTO missing_tables
  FROM unnest(ARRAY[
    'business_workspaces',
    'business_claims',
    'business_verifications',
    'purchase_verifications',
    'billing_records_phase8',
    'reviews',
    'business_reviews'
  ]) AS required(table_name)
  WHERE to_regclass('public.' || required.table_name) IS NULL;

  IF missing_tables IS NOT NULL THEN
    RAISE EXCEPTION
      'Evidence storage migration requires platform tables: %',
      array_to_string(missing_tables, ', ');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.platform_evidence_objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_kind text NOT NULL CHECK (
    evidence_kind IN (
      'business_claim', 'business_verification', 'purchase_evidence',
      'invoice', 'receipt'
    )
  ),
  workspace_id bigint REFERENCES public.business_workspaces(id),
  business_claim_id bigint REFERENCES public.business_claims(id),
  business_verification_id bigint REFERENCES public.business_verifications(id),
  purchase_verification_id bigint REFERENCES public.purchase_verifications(id),
  billing_record_id bigint REFERENCES public.billing_records_phase8(id),
  consumer_review_id integer REFERENCES public.reviews(id),
  object_key text,
  staging_key text,
  upload_url_expires_at timestamptz,
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 180),
  media_type text NOT NULL CHECK (
    media_type IN ('application/pdf', 'image/jpeg', 'image/png')
  ),
  byte_size bigint NOT NULL CHECK (byte_size BETWEEN 0 AND 10485760),
  sha256 text NOT NULL DEFAULT repeat('0', 64) CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  scan_status text NOT NULL DEFAULT 'pending'
    CHECK (scan_status IN ('pending', 'clean', 'infected', 'error')),
  storage_status text NOT NULL DEFAULT 'awaiting_upload'
    CHECK (storage_status IN ('awaiting_upload', 'pending_scan', 'scanning', 'available', 'rejected', 'expired', 'deleted')),
  created_by text,
  reviewed_by text,
  reviewed_at timestamptz,
  retention_expires_at timestamptz,
  legal_hold boolean NOT NULL DEFAULT false,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  scanned_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (evidence_kind = 'business_claim'
      AND business_claim_id IS NOT NULL
      AND business_verification_id IS NULL
      AND purchase_verification_id IS NULL
      AND billing_record_id IS NULL
      AND consumer_review_id IS NULL)
    OR
    (evidence_kind = 'business_verification'
      AND business_claim_id IS NULL
      AND business_verification_id IS NOT NULL
      AND purchase_verification_id IS NULL
      AND billing_record_id IS NULL
      AND consumer_review_id IS NULL)
    OR
    (evidence_kind = 'purchase_evidence'
      AND business_claim_id IS NULL
      AND business_verification_id IS NULL
      AND billing_record_id IS NULL
      AND ((purchase_verification_id IS NOT NULL AND consumer_review_id IS NULL)
        OR (purchase_verification_id IS NULL AND consumer_review_id IS NOT NULL)))
    OR
    (evidence_kind IN ('invoice', 'receipt')
      AND business_claim_id IS NULL
      AND business_verification_id IS NULL
      AND purchase_verification_id IS NULL
      AND billing_record_id IS NOT NULL
      AND consumer_review_id IS NULL)
  ),
  CHECK (object_key IS NOT NULL OR storage_status IN ('awaiting_upload', 'pending_scan', 'scanning', 'rejected', 'expired', 'deleted')),
  CHECK ((staging_key IS NULL) = (upload_url_expires_at IS NULL)),
  CHECK ((reviewed_by IS NULL) = (reviewed_at IS NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS platform_evidence_objects_key_uidx
  ON public.platform_evidence_objects(object_key)
  WHERE object_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS platform_evidence_objects_claim_idx
  ON public.platform_evidence_objects(business_claim_id, storage_status, uploaded_at DESC)
  WHERE business_claim_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS platform_evidence_objects_verification_idx
  ON public.platform_evidence_objects(business_verification_id, storage_status, uploaded_at DESC)
  WHERE business_verification_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS platform_evidence_objects_purchase_idx
  ON public.platform_evidence_objects(purchase_verification_id, storage_status, uploaded_at DESC)
  WHERE purchase_verification_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS platform_evidence_objects_billing_idx
  ON public.platform_evidence_objects(billing_record_id, storage_status, uploaded_at DESC)
  WHERE billing_record_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS platform_evidence_objects_review_idx
  ON public.platform_evidence_objects(consumer_review_id, storage_status, uploaded_at DESC)
  WHERE consumer_review_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS platform_evidence_objects_retention_idx
  ON public.platform_evidence_objects(retention_expires_at)
  WHERE storage_status = 'available' AND legal_hold = false;

CREATE TABLE IF NOT EXISTS public.platform_public_review_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  consumer_review_id integer REFERENCES public.reviews(id),
  business_review_id bigint REFERENCES public.business_reviews(id),
  workspace_id bigint REFERENCES public.business_workspaces(id),
  object_key text UNIQUE,
  staging_key text,
  upload_url_expires_at timestamptz,
  public_url text,
  media_type text NOT NULL CHECK (media_type IN ('image', 'video')),
  content_type text NOT NULL CHECK (
    content_type IN ('image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime')
  ),
  byte_size bigint NOT NULL CHECK (byte_size BETWEEN 1 AND 10485760),
  sha256 text NOT NULL DEFAULT repeat('0', 64) CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  scan_status text NOT NULL DEFAULT 'pending'
    CHECK (scan_status IN ('pending', 'clean', 'infected', 'error')),
  status text NOT NULL DEFAULT 'awaiting_upload'
    CHECK (status IN ('awaiting_upload', 'pending_scan', 'scanning', 'published', 'removed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  CHECK (object_key IS NOT NULL OR status IN ('awaiting_upload', 'pending_scan', 'scanning', 'removed')),
  CHECK ((staging_key IS NULL) = (upload_url_expires_at IS NULL)),
  CHECK ((public_url IS NOT NULL) = (status = 'published')),
  CHECK ((consumer_review_id IS NOT NULL) <> (business_review_id IS NOT NULL)),
  CHECK ((business_review_id IS NULL) = (workspace_id IS NULL)),
  CHECK ((status = 'removed') = (removed_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS platform_public_review_media_consumer_idx
  ON public.platform_public_review_media(consumer_review_id, created_at)
  WHERE status = 'published' AND consumer_review_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS platform_public_review_media_business_idx
  ON public.platform_public_review_media(workspace_id, business_review_id, created_at)
  WHERE status = 'published' AND business_review_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.platform_review_upload_tokens (
  token_hash text PRIMARY KEY CHECK (char_length(token_hash) = 64),
  review_id integer NOT NULL REFERENCES public.reviews(id) ON DELETE CASCADE,
  media_count smallint NOT NULL DEFAULT 0 CHECK (media_count BETWEEN 0 AND 4),
  evidence_count smallint NOT NULL DEFAULT 0 CHECK (evidence_count BETWEEN 0 AND 1),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS platform_review_upload_tokens_expiry_idx
  ON public.platform_review_upload_tokens(expires_at);

CREATE TABLE IF NOT EXISTS public.platform_evidence_access_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  evidence_id uuid,
  actor_kind text NOT NULL CHECK (actor_kind IN ('admin', 'business', 'system')),
  actor_user_id text,
  action text NOT NULL CHECK (
    action IN ('upload', 'scan_clean', 'scan_rejected', 'download_signed_url',
      'review_marked', 'retention_deleted', 'access_denied')
  ),
  outcome text NOT NULL CHECK (outcome IN ('success', 'denied', 'failure')),
  reason text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS platform_evidence_access_logs_evidence_idx
  ON public.platform_evidence_access_logs(evidence_id, created_at DESC);
CREATE INDEX IF NOT EXISTS platform_evidence_access_logs_created_idx
  ON public.platform_evidence_access_logs(created_at);

DO $$
BEGIN
  IF to_regclass('public.review_purchase_evidence') IS NOT NULL THEN
    INSERT INTO public.platform_evidence_objects (
      evidence_kind, workspace_id, purchase_verification_id, object_key,
      file_name, media_type, byte_size, sha256, scan_status, storage_status,
      uploaded_at
    )
    SELECT 'purchase_evidence', legacy.workspace_id, legacy.verification_id,
           legacy.private_object_key, 'legacy-purchase-evidence-' || legacy.id,
           legacy.media_type, 0, lower(legacy.sha256), 'pending', 'pending_scan',
           legacy.submitted_at
    FROM public.review_purchase_evidence legacy
    WHERE NULLIF(legacy.private_object_key, '') IS NOT NULL
      AND legacy.sha256 ~ '^[0-9A-Fa-f]{64}$'
    ON CONFLICT DO NOTHING;
  END IF;

  IF to_regclass('public.business_verification_evidence') IS NOT NULL THEN
    INSERT INTO public.platform_evidence_objects (
      evidence_kind, workspace_id, business_verification_id, object_key,
      file_name, media_type, byte_size, sha256, scan_status, storage_status,
      created_by, uploaded_at
    )
    SELECT 'business_verification', verification.workspace_id, legacy.verification_id,
           legacy.private_object_key, legacy.file_name, legacy.media_type, 0,
           lower(legacy.sha256), 'pending', 'pending_scan', legacy.uploaded_by,
           legacy.uploaded_at
    FROM public.business_verification_evidence legacy
    JOIN public.business_verifications verification ON verification.id = legacy.verification_id
    WHERE NULLIF(legacy.private_object_key, '') IS NOT NULL
      AND legacy.sha256 ~ '^[0-9A-Fa-f]{64}$'
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

COMMENT ON TABLE public.platform_evidence_objects IS
  'Confidential evidence metadata only. Object keys must never be exposed to clients; downloads require a permission-checked short-lived R2 URL.';
COMMENT ON TABLE public.platform_public_review_media IS
  'Public, virus-scanned review media only. Never store confidential evidence in this table or its R2 bucket.';
