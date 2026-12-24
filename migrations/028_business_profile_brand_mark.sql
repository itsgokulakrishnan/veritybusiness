ALTER TABLE public.business_profiles
  ADD COLUMN IF NOT EXISTS brand_mark text NOT NULL DEFAULT ''
  CHECK (brand_mark ~ '^[A-Za-z0-9]{0,3}$');
