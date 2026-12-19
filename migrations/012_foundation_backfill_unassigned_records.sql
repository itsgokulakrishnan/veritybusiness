-- Completes the 011 backfill for records whose owner already belonged to another
-- workspace or whose legacy workspace could not be selected in 011.
DO $$
DECLARE
  owner_id text;
  foundation_workspace_id bigint;
BEGIN
  FOR owner_id IN
    SELECT DISTINCT pr.owner_user_id
    FROM portal_records pr
    WHERE pr.owner_user_id IS NOT NULL AND pr.workspace_id IS NULL
    UNION
    SELECT DISTINCT bsr.owner_user_id
    FROM business_support_requests bsr
    WHERE bsr.owner_user_id IS NOT NULL AND bsr.workspace_id IS NULL
  LOOP
    SELECT wm.workspace_id INTO foundation_workspace_id
    FROM workspace_memberships wm
    JOIN business_workspaces w ON w.id = wm.workspace_id
    WHERE wm.user_id = owner_id
      AND wm.status = 'active'
      AND w.status <> 'deleted'
    ORDER BY wm.workspace_id
    LIMIT 1;

    IF foundation_workspace_id IS NULL THEN
      INSERT INTO business_workspaces (owner_user_id, name, slug)
      VALUES (owner_id, 'My Business', 'legacy-' || md5(owner_id))
      ON CONFLICT (slug) DO NOTHING
      RETURNING id INTO foundation_workspace_id;

      IF foundation_workspace_id IS NULL THEN
        SELECT id INTO foundation_workspace_id
        FROM business_workspaces
        WHERE slug = 'legacy-' || md5(owner_id);
      END IF;
    END IF;

    INSERT INTO workspace_memberships (workspace_id, user_id, role, status)
    VALUES (foundation_workspace_id, owner_id, 'owner', 'active')
    ON CONFLICT (workspace_id, user_id) DO UPDATE
      SET status = 'active', updated_at = now();

    INSERT INTO account_active_workspaces (user_id, workspace_id)
    VALUES (owner_id, foundation_workspace_id)
    ON CONFLICT (user_id) DO NOTHING;

    UPDATE portal_records
    SET workspace_id = foundation_workspace_id
    WHERE portal_records.owner_user_id = owner_id
      AND portal_records.workspace_id IS NULL;

    UPDATE business_support_requests
    SET workspace_id = foundation_workspace_id
    WHERE business_support_requests.owner_user_id = owner_id
      AND business_support_requests.workspace_id IS NULL;
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS portal_records_workspace_resource_updated_idx
  ON portal_records(workspace_id, resource, updated_at DESC);
