ALTER TABLE business_customer_interactions
  ADD COLUMN IF NOT EXISTS location_id bigint;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_interactions_workspace_location_fk') THEN
    ALTER TABLE business_customer_interactions
      ADD CONSTRAINT customer_interactions_workspace_location_fk
      FOREIGN KEY (workspace_id, location_id)
      REFERENCES business_locations_phase4(workspace_id, id);
  END IF;
END $$;

INSERT INTO workspace_role_permissions (role, permission) VALUES
  ('owner', 'customers.pii.read'),
  ('admin', 'customers.pii.read'),
  ('customer_support', 'customers.pii.read'),
  ('owner', 'locations.members.manage'),
  ('admin', 'locations.members.manage'),
  ('owner', 'purchase_verification.review'),
  ('admin', 'purchase_verification.review')
ON CONFLICT DO NOTHING;

CREATE UNIQUE INDEX IF NOT EXISTS business_products_workspace_external_uidx
  ON business_products(workspace_id, external_id) WHERE external_id IS NOT NULL AND btrim(external_id) <> '';
CREATE UNIQUE INDEX IF NOT EXISTS business_services_workspace_external_uidx
  ON business_services(workspace_id, external_id) WHERE external_id IS NOT NULL AND btrim(external_id) <> '';
CREATE INDEX IF NOT EXISTS business_customer_interactions_location_idx
  ON business_customer_interactions(workspace_id, location_id, created_at DESC);
