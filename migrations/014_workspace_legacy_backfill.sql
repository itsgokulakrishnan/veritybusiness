INSERT INTO business_locations_phase4 (workspace_id, name, address, status, created_at, updated_at)
SELECT
  pr.workspace_id,
  left(COALESCE(NULLIF(pr.data->>'name', ''), NULLIF(pr.data->>'locationName', ''), 'Business location'), 160),
  CASE
    WHEN jsonb_typeof(pr.data->'address') = 'object' THEN pr.data->'address'
    ELSE jsonb_build_object('street', COALESCE(pr.data->>'address', ''))
  END,
  CASE WHEN lower(COALESCE(pr.data->>'status', '')) IN ('inactive', 'closed') THEN 'inactive' ELSE 'active' END,
  pr.created_at,
  pr.updated_at
FROM portal_records pr
WHERE pr.resource = 'business_locations'
  AND pr.workspace_id IS NOT NULL
  AND pr.is_demo = false
  AND char_length(COALESCE(NULLIF(pr.data->>'name', ''), NULLIF(pr.data->>'locationName', ''), '')) BETWEEN 2 AND 160
  AND NOT EXISTS (
    SELECT 1
    FROM business_locations_phase4 bl
    WHERE bl.workspace_id = pr.workspace_id
      AND bl.name = left(COALESCE(NULLIF(pr.data->>'name', ''), NULLIF(pr.data->>'locationName', ''), 'Business location'), 160)
      AND bl.created_at = pr.created_at
  );

INSERT INTO review_invitations (
  workspace_id, customer_name, email, phone, status, created_at, updated_at
)
SELECT
  pr.workspace_id,
  left(COALESCE(pr.data->>'customerName', ''), 160),
  CASE WHEN position('@' IN COALESCE(pr.data->>'contact', '')) > 0
    THEN left(pr.data->>'contact', 254) ELSE NULL END,
  CASE WHEN position('@' IN COALESCE(pr.data->>'contact', '')) = 0
    THEN left(NULLIF(pr.data->>'contact', ''), 40) ELSE NULL END,
  'draft',
  pr.created_at,
  pr.updated_at
FROM portal_records pr
WHERE pr.resource = 'review_invitations'
  AND pr.workspace_id IS NOT NULL
  AND pr.is_demo = false
  AND NULLIF(pr.data->>'contact', '') IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM review_invitations ri
    WHERE ri.workspace_id = pr.workspace_id
      AND ri.customer_name = left(COALESCE(pr.data->>'customerName', ''), 160)
      AND COALESCE(ri.email, '') = CASE
        WHEN position('@' IN COALESCE(pr.data->>'contact', '')) > 0 THEN left(pr.data->>'contact', 254)
        ELSE ''
      END
      AND COALESCE(ri.phone, '') = CASE
        WHEN position('@' IN COALESCE(pr.data->>'contact', '')) = 0 THEN left(COALESCE(pr.data->>'contact', ''), 40)
        ELSE ''
      END
      AND ri.created_at = pr.created_at
  );

INSERT INTO review_responses (
  workspace_id, review_record_id, business_review_id, author_user_id,
  body, status, published_at, created_at, updated_at
)
SELECT
  pr.workspace_id,
  br.legacy_record_id,
  br.id,
  pr.owner_user_id,
  left(COALESCE(NULLIF(pr.data->>'response', ''), NULLIF(pr.data->>'body', '')), 5000),
  CASE lower(COALESCE(pr.data->>'status', ''))
    WHEN 'published' THEN 'published'
    WHEN 'archived' THEN 'archived'
    ELSE 'draft'
  END,
  CASE WHEN lower(COALESCE(pr.data->>'status', '')) = 'published' THEN pr.created_at ELSE NULL END,
  pr.created_at,
  pr.updated_at
FROM portal_records pr
JOIN business_reviews br
  ON br.workspace_id = pr.workspace_id
 AND br.legacy_record_id = CASE
   WHEN COALESCE(pr.data->>'reviewRecordId', '') ~ '^[0-9]+$'
     THEN (pr.data->>'reviewRecordId')::bigint
   ELSE NULL
 END
WHERE pr.resource = 'review_responses'
  AND pr.workspace_id IS NOT NULL
  AND pr.is_demo = false
  AND char_length(COALESCE(NULLIF(pr.data->>'response', ''), NULLIF(pr.data->>'body', ''))) BETWEEN 1 AND 5000
  AND pr.owner_user_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM review_responses rr
    WHERE rr.workspace_id = pr.workspace_id
      AND rr.business_review_id = br.id
      AND rr.author_user_id = pr.owner_user_id
      AND rr.body = left(COALESCE(NULLIF(pr.data->>'response', ''), NULLIF(pr.data->>'body', '')), 5000)
      AND rr.created_at = pr.created_at
  );

CREATE INDEX IF NOT EXISTS business_locations_workspace_updated_idx
  ON business_locations_phase4(workspace_id, updated_at DESC);
