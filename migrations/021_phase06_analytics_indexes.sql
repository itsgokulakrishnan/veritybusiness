CREATE INDEX IF NOT EXISTS business_reviews_workspace_location_created_idx
  ON business_reviews(workspace_id, location_id, created_at DESC)
  WHERE status = 'published';

CREATE INDEX IF NOT EXISTS business_reviews_workspace_product_created_idx
  ON business_reviews(workspace_id, product_id, created_at DESC)
  WHERE status = 'published' AND product_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS business_reviews_workspace_service_created_idx
  ON business_reviews(workspace_id, service_id, created_at DESC)
  WHERE status = 'published' AND service_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS customer_issues_workspace_created_idx
  ON customer_issues(workspace_id, created_at DESC);

CREATE INDEX IF NOT EXISTS customer_issues_workspace_review_created_idx
  ON customer_issues(workspace_id, business_review_id, created_at DESC)
  WHERE business_review_id IS NOT NULL;
