BEGIN;

DO $$
DECLARE
  evidence_rows bigint;
  media_rows bigint;
  token_rows bigint;
  access_rows bigint;
BEGIN
  SELECT count(*) INTO evidence_rows FROM public.platform_evidence_objects;
  SELECT count(*) INTO media_rows FROM public.platform_public_review_media;
  SELECT count(*) INTO token_rows FROM public.platform_review_upload_tokens;
  SELECT count(*) INTO access_rows FROM public.platform_evidence_access_logs;

  IF evidence_rows > 0 OR media_rows > 0 OR token_rows > 0 OR access_rows > 0 THEN
    RAISE EXCEPTION
      'Rollback refused: secure evidence tables contain data. Export and review it before a separately planned migration.';
  END IF;
END $$;

DELETE FROM public.platform_admin_schema_migrations
WHERE version = '003_secure_evidence_backfill.sql';
DELETE FROM public.portal_schema_migrations
WHERE version = '026_secure_evidence_storage.sql';

DROP TABLE public.platform_review_upload_tokens;
DROP TABLE public.platform_public_review_media;
DROP TABLE public.platform_evidence_access_logs;
DROP TABLE public.platform_evidence_objects;

COMMIT;
