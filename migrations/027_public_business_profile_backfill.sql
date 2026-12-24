WITH profile_sources AS (
  SELECT
    workspace.id AS workspace_id,
    profile.business_name AS name,
    profile.website,
    profile.category,
    profile.address,
    profile.description,
    left(
      COALESCE(
        NULLIF(
          trim(BOTH '-' FROM regexp_replace(lower(COALESCE(NULLIF(workspace.slug, ''), profile.business_name)), '[^a-z0-9]+', '-', 'g')),
          ''
        ),
        'business'
      ),
      80
    ) AS base_slug
  FROM public.business_workspaces workspace
  JOIN public.business_profiles profile ON profile.workspace_id = workspace.id
  WHERE workspace.status = 'active'
    AND NOT EXISTS (
      SELECT 1
      FROM public.companies company
      WHERE company.workspace_id = workspace.id
        AND company.is_sample = false
    )
),
profile_slugs AS (
  SELECT
    source.*,
    CASE
      WHEN EXISTS (
        SELECT 1 FROM public.companies company WHERE company.slug = source.base_slug
      ) OR count(*) OVER (PARTITION BY source.base_slug) > 1
      THEN source.base_slug || '-' || source.workspace_id
      ELSE source.base_slug
    END AS public_slug
  FROM profile_sources source
)
INSERT INTO public.companies (
  name, slug, domain, category, location, city, claimed, verified, mark,
  description, is_sample, workspace_id, listing_status
)
SELECT
  source.name,
  source.public_slug,
  CASE
    WHEN trim(source.website) ~* '^(https?://)?[a-z0-9.-]+(:[0-9]+)?([/?#]|$)'
      THEN lower((regexp_match(trim(source.website), '^(https?://)?([^/:?#[:space:]]+)', 'i'))[2])
    ELSE ''
  END,
  left(trim(source.category), 160),
  left(trim(COALESCE(source.address->>'street', '')), 500),
  left(trim(COALESCE(source.address->>'city', '')), 160),
  true,
  false,
  upper(
    left(trim(source.name), 1) ||
    CASE
      WHEN strpos(trim(source.name), ' ') > 0
        THEN left(split_part(trim(source.name), ' ', 2), 1)
      ELSE ''
    END
  ),
  left(trim(source.description), 5000),
  false,
  source.workspace_id,
  'published'
FROM profile_slugs source
ON CONFLICT (slug) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.business_workspaces workspace
    JOIN public.business_profiles profile ON profile.workspace_id = workspace.id
    WHERE workspace.status = 'active'
      AND NOT EXISTS (
        SELECT 1
        FROM public.companies company
        WHERE company.workspace_id = workspace.id
          AND company.is_sample = false
      )
  ) THEN
    RAISE EXCEPTION 'One or more active business profiles could not be published to the public directory.';
  END IF;
END $$;
