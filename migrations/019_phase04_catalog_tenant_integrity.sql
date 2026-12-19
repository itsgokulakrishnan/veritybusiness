UPDATE business_products
SET public_slug = COALESCE(
  NULLIF(trim(both '-' FROM regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g')), ''),
  'listing'
) || '-' || id
WHERE public_slug IS NULL OR btrim(public_slug) = '';

UPDATE business_services
SET public_slug = COALESCE(
  NULLIF(trim(both '-' FROM regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g')), ''),
  'listing'
) || '-' || id
WHERE public_slug IS NULL OR btrim(public_slug) = '';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_services_workspace_location_fk') THEN
    ALTER TABLE business_services
      ADD CONSTRAINT business_services_workspace_location_fk
      FOREIGN KEY (workspace_id, location_id)
      REFERENCES business_locations_phase4(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_verifications_workspace_order_fk') THEN
    ALTER TABLE purchase_verifications
      ADD CONSTRAINT purchase_verifications_workspace_order_fk
      FOREIGN KEY (workspace_id, order_id)
      REFERENCES business_orders(workspace_id, id);
  END IF;
END $$;
