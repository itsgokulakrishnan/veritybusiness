ALTER TABLE business_locations_phase4
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS operating_hours jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'UTC';

ALTER TABLE business_products
  ADD COLUMN IF NOT EXISTS brand text,
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS images jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS sku text,
  ADD COLUMN IF NOT EXISTS model text,
  ADD COLUMN IF NOT EXISTS indicative_price numeric(12, 2),
  ADD COLUMN IF NOT EXISTS currency char(3) NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS availability text NOT NULL DEFAULT 'unknown',
  ADD COLUMN IF NOT EXISTS public_slug text,
  ADD COLUMN IF NOT EXISTS external_id text;

ALTER TABLE business_services
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS indicative_price numeric(12, 2),
  ADD COLUMN IF NOT EXISTS currency char(3) NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS public_slug text,
  ADD COLUMN IF NOT EXISTS external_id text;

ALTER TABLE business_customers
  ADD COLUMN IF NOT EXISTS consent_status text NOT NULL DEFAULT 'unknown',
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS erased_at timestamptz;

ALTER TABLE business_orders
  ADD COLUMN IF NOT EXISTS order_date timestamptz,
  ADD COLUMN IF NOT EXISTS fulfilled_at timestamptz,
  ADD COLUMN IF NOT EXISTS location_id bigint,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS currency char(3) NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS external_id text;

ALTER TABLE business_reviews
  ADD COLUMN IF NOT EXISTS customer_id bigint,
  ADD COLUMN IF NOT EXISTS order_id bigint,
  ADD COLUMN IF NOT EXISTS location_id bigint;

ALTER TABLE purchase_verifications
  ADD COLUMN IF NOT EXISTS verification_method text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS reviewed_by text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;

INSERT INTO workspace_role_permissions (role, permission) VALUES
  ('owner', 'customers.pii.read'),
  ('admin', 'customers.pii.read'),
  ('customer_support', 'customers.pii.read'),
  ('owner', 'locations.members.manage'),
  ('admin', 'locations.members.manage'),
  ('owner', 'purchase_verification.review'),
  ('admin', 'purchase_verification.review')
ON CONFLICT DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_products_images_array_check') THEN
    ALTER TABLE business_products
      ADD CONSTRAINT business_products_images_array_check CHECK (jsonb_typeof(images) = 'array');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_products_price_nonnegative_check') THEN
    ALTER TABLE business_products
      ADD CONSTRAINT business_products_price_nonnegative_check CHECK (indicative_price IS NULL OR indicative_price >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_products_availability_check') THEN
    ALTER TABLE business_products
      ADD CONSTRAINT business_products_availability_check
      CHECK (availability IN ('unknown', 'in_stock', 'out_of_stock', 'preorder', 'discontinued'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_services_price_nonnegative_check') THEN
    ALTER TABLE business_services
      ADD CONSTRAINT business_services_price_nonnegative_check CHECK (indicative_price IS NULL OR indicative_price >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_customers_consent_status_check') THEN
    ALTER TABLE business_customers
      ADD CONSTRAINT business_customers_consent_status_check CHECK (consent_status IN ('unknown', 'opted_in', 'opted_out'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_orders_source_check') THEN
    ALTER TABLE business_orders
      ADD CONSTRAINT business_orders_source_check
      CHECK (source IN ('manual', 'csv_import', 'shopify', 'woocommerce', 'custom_api'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_verifications_method_check') THEN
    ALTER TABLE purchase_verifications
      ADD CONSTRAINT purchase_verifications_method_check
      CHECK (verification_method IN ('none', 'merchant_order_match', 'independent', 'manual_review'));
  END IF;
END $$;

ALTER TABLE business_customers DROP CONSTRAINT IF EXISTS business_customers_check;
ALTER TABLE business_customers
  ADD CONSTRAINT business_customers_contact_or_erased_check
  CHECK (email IS NOT NULL OR phone IS NOT NULL OR erased_at IS NOT NULL);

ALTER TABLE business_orders DROP CONSTRAINT IF EXISTS business_orders_status_check;
ALTER TABLE business_orders
  ADD CONSTRAINT business_orders_status_check
  CHECK (status IN ('pending', 'confirmed', 'fulfilled', 'cancelled', 'refunded'));

ALTER TABLE purchase_verifications DROP CONSTRAINT IF EXISTS purchase_verifications_status_check;
ALTER TABLE purchase_verifications
  ADD CONSTRAINT purchase_verifications_status_check
  CHECK (status IN ('pending', 'submitted', 'manual_review', 'verified', 'rejected'));

CREATE UNIQUE INDEX IF NOT EXISTS business_orders_workspace_id_id_uidx
  ON business_orders(workspace_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS business_customers_workspace_id_id_uidx
  ON business_customers(workspace_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS business_locations_workspace_id_id_uidx
  ON business_locations_phase4(workspace_id, id);
ALTER TABLE purchase_verifications
  ADD CONSTRAINT purchase_verifications_workspace_id_id_uidx UNIQUE (workspace_id, id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_orders_workspace_customer_fk') THEN
    ALTER TABLE business_orders
      ADD CONSTRAINT business_orders_workspace_customer_fk
      FOREIGN KEY (workspace_id, customer_id) REFERENCES business_customers(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_orders_workspace_location_fk') THEN
    ALTER TABLE business_orders
      ADD CONSTRAINT business_orders_workspace_location_fk
      FOREIGN KEY (workspace_id, location_id) REFERENCES business_locations_phase4(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_reviews_workspace_customer_fk') THEN
    ALTER TABLE business_reviews
      ADD CONSTRAINT business_reviews_workspace_customer_fk
      FOREIGN KEY (workspace_id, customer_id) REFERENCES business_customers(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_reviews_workspace_order_fk') THEN
    ALTER TABLE business_reviews
      ADD CONSTRAINT business_reviews_workspace_order_fk
      FOREIGN KEY (workspace_id, order_id) REFERENCES business_orders(workspace_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_reviews_workspace_location_fk') THEN
    ALTER TABLE business_reviews
      ADD CONSTRAINT business_reviews_workspace_location_fk
      FOREIGN KEY (workspace_id, location_id) REFERENCES business_locations_phase4(workspace_id, id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS product_locations (
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  product_id bigint NOT NULL,
  location_id bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, product_id, location_id),
  FOREIGN KEY (workspace_id, product_id) REFERENCES business_products(workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, location_id) REFERENCES business_locations_phase4(workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS service_locations (
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  service_id bigint NOT NULL,
  location_id bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, service_id, location_id),
  FOREIGN KEY (workspace_id, service_id) REFERENCES business_services(workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, location_id) REFERENCES business_locations_phase4(workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS order_items (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  order_id bigint NOT NULL,
  product_id bigint,
  service_id bigint,
  item_name text NOT NULL CHECK (char_length(item_name) BETWEEN 1 AND 200),
  sku text,
  quantity numeric(12, 3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price numeric(12, 2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (product_id IS NULL OR service_id IS NULL),
  FOREIGN KEY (workspace_id, order_id) REFERENCES business_orders(workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, product_id) REFERENCES business_products(workspace_id, id),
  FOREIGN KEY (workspace_id, service_id) REFERENCES business_services(workspace_id, id)
);

CREATE TABLE IF NOT EXISTS workspace_location_memberships (
  workspace_id bigint NOT NULL,
  location_id bigint NOT NULL,
  user_id text NOT NULL,
  assigned_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, location_id, user_id),
  FOREIGN KEY (workspace_id, location_id) REFERENCES business_locations_phase4(workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, user_id) REFERENCES workspace_memberships(workspace_id, user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS review_collection_links (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  location_id bigint,
  product_id bigint,
  service_id bigint,
  label text NOT NULL CHECK (char_length(label) BETWEEN 2 AND 160),
  token_hash text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (product_id IS NULL OR service_id IS NULL),
  FOREIGN KEY (workspace_id, location_id) REFERENCES business_locations_phase4(workspace_id, id),
  FOREIGN KEY (workspace_id, product_id) REFERENCES business_products(workspace_id, id),
  FOREIGN KEY (workspace_id, service_id) REFERENCES business_services(workspace_id, id)
);

CREATE TABLE IF NOT EXISTS business_customer_interactions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL,
  customer_id bigint NOT NULL,
  author_user_id text NOT NULL,
  interaction_type text NOT NULL CHECK (interaction_type IN ('note', 'call', 'email', 'meeting', 'other')),
  summary text NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 5000),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, customer_id) REFERENCES business_customers(workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS purchase_verification_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL,
  verification_id bigint NOT NULL REFERENCES purchase_verifications(id) ON DELETE CASCADE,
  actor_user_id text,
  event_type text NOT NULL CHECK (event_type IN ('submitted', 'matched_order', 'manual_review', 'rejected', 'evidence_requested')),
  detail text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, verification_id) REFERENCES purchase_verifications(workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS review_purchase_evidence (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id bigint NOT NULL,
  verification_id bigint NOT NULL,
  private_object_key text NOT NULL,
  media_type text NOT NULL CHECK (media_type IN ('image/jpeg', 'image/png', 'application/pdf')),
  sha256 text NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, verification_id)
    REFERENCES purchase_verifications(workspace_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS business_products_workspace_sku_uidx
  ON business_products(workspace_id, lower(sku)) WHERE sku IS NOT NULL AND btrim(sku) <> '';
CREATE UNIQUE INDEX IF NOT EXISTS business_products_workspace_identity_uidx
  ON business_products(workspace_id, lower(name), lower(COALESCE(brand, '')), lower(COALESCE(model, '')));
CREATE UNIQUE INDEX IF NOT EXISTS product_variants_product_sku_uidx
  ON product_variants(product_id, lower(sku)) WHERE sku IS NOT NULL AND btrim(sku) <> '';
CREATE UNIQUE INDEX IF NOT EXISTS business_products_workspace_slug_uidx
  ON business_products(workspace_id, public_slug) WHERE public_slug IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS business_services_workspace_slug_uidx
  ON business_services(workspace_id, public_slug) WHERE public_slug IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS business_services_workspace_name_uidx
  ON business_services(workspace_id, lower(name));
CREATE UNIQUE INDEX IF NOT EXISTS business_locations_workspace_name_uidx
  ON business_locations_phase4(workspace_id, lower(name));
CREATE UNIQUE INDEX IF NOT EXISTS business_orders_workspace_reference_uidx
  ON business_orders(workspace_id, lower(external_reference))
  WHERE external_reference IS NOT NULL AND btrim(external_reference) <> '';
CREATE UNIQUE INDEX IF NOT EXISTS business_orders_workspace_source_external_uidx
  ON business_orders(workspace_id, source, external_id)
  WHERE external_id IS NOT NULL AND btrim(external_id) <> '';
CREATE UNIQUE INDEX IF NOT EXISTS business_customers_workspace_email_uidx
  ON business_customers(workspace_id, lower(email)) WHERE email IS NOT NULL AND erased_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS business_customers_workspace_phone_uidx
  ON business_customers(workspace_id, regexp_replace(phone, '\D', '', 'g'))
  WHERE phone IS NOT NULL AND erased_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS review_collection_links_active_token_uidx
  ON review_collection_links(token_hash) WHERE status = 'active';

CREATE INDEX IF NOT EXISTS business_orders_workspace_date_idx
  ON business_orders(workspace_id, order_date DESC, id DESC);
CREATE INDEX IF NOT EXISTS order_items_workspace_order_idx
  ON order_items(workspace_id, order_id);
CREATE INDEX IF NOT EXISTS business_customer_interactions_customer_idx
  ON business_customer_interactions(workspace_id, customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS purchase_verification_history_verification_idx
  ON purchase_verification_history(workspace_id, verification_id, created_at DESC);
CREATE INDEX IF NOT EXISTS business_reviews_workspace_order_idx
  ON business_reviews(workspace_id, order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS business_reviews_workspace_location_idx
  ON business_reviews(workspace_id, location_id, created_at DESC) WHERE location_id IS NOT NULL;
