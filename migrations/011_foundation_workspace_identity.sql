ALTER TABLE portal_records
  ADD COLUMN IF NOT EXISTS workspace_id bigint;

ALTER TABLE portal_records
  ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;

ALTER TABLE business_support_requests
  ADD COLUMN IF NOT EXISTS workspace_id bigint;

CREATE TABLE IF NOT EXISTS account_active_workspaces (
  user_id text PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES business_workspaces(id) ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workspace_role_permissions (
  role text NOT NULL,
  permission text NOT NULL,
  PRIMARY KEY (role, permission)
);

INSERT INTO workspace_role_permissions (role, permission) VALUES
  ('owner', 'workspace.manage'),
  ('owner', 'members.manage'),
  ('owner', 'records.read'),
  ('owner', 'records.write'),
  ('owner', 'records.delete'),
  ('owner', 'onboarding.write'),
  ('admin', 'workspace.manage'),
  ('admin', 'members.manage'),
  ('admin', 'records.read'),
  ('admin', 'records.write'),
  ('admin', 'records.delete'),
  ('admin', 'onboarding.write'),
  ('review_manager', 'records.read'),
  ('review_manager', 'records.write'),
  ('customer_support', 'records.read'),
  ('customer_support', 'records.write'),
  ('marketing_manager', 'records.read'),
  ('marketing_manager', 'records.write'),
  ('analyst', 'records.read'),
  ('developer', 'records.read'),
  ('developer', 'records.write'),
  ('viewer', 'records.read'),
  ('member', 'records.read'),
  ('member', 'records.write')
ON CONFLICT DO NOTHING;

DO $$
DECLARE
  membership_constraint text;
BEGIN
  SELECT conname INTO membership_constraint
  FROM pg_constraint
  WHERE conrelid = 'workspace_memberships'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%role%';
  IF membership_constraint IS NOT NULL THEN
    EXECUTE format('ALTER TABLE workspace_memberships DROP CONSTRAINT %I', membership_constraint);
  END IF;
  ALTER TABLE workspace_memberships
    ADD CONSTRAINT workspace_memberships_role_check
    CHECK (role IN (
      'owner', 'admin', 'review_manager', 'customer_support',
      'marketing_manager', 'analyst', 'developer', 'member', 'viewer'
    ));
END $$;

DO $$
DECLARE
  owner_id text;
  foundation_workspace_id bigint;
BEGIN
  FOR owner_id IN
    SELECT DISTINCT pr.owner_user_id
    FROM portal_records pr
    WHERE pr.owner_user_id IS NOT NULL
    UNION
    SELECT DISTINCT bsr.owner_user_id
    FROM business_support_requests bsr
    WHERE bsr.owner_user_id IS NOT NULL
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
      VALUES (
        owner_id,
        'My Business',
        'legacy-' || md5(owner_id)
      )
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
      SET role = CASE WHEN workspace_memberships.role = 'owner' THEN 'owner' ELSE EXCLUDED.role END,
          status = 'active',
          updated_at = now();

    INSERT INTO account_active_workspaces (user_id, workspace_id)
    VALUES (owner_id, foundation_workspace_id)
    ON CONFLICT (user_id) DO NOTHING;

    UPDATE portal_records
    SET workspace_id = foundation_workspace_id
    WHERE portal_records.owner_user_id = owner_id AND portal_records.workspace_id IS NULL;

    UPDATE business_support_requests
    SET workspace_id = foundation_workspace_id
    WHERE business_support_requests.owner_user_id = owner_id AND business_support_requests.workspace_id IS NULL;
  END LOOP;
END $$;

-- Owners with no legacy records still need a fallback active workspace.
DO $$
DECLARE
  membership record;
BEGIN
  FOR membership IN
    SELECT wm.user_id, wm.workspace_id
    FROM workspace_memberships wm
    WHERE wm.status = 'active'
      AND NOT EXISTS (
        SELECT 1 FROM account_active_workspaces a WHERE a.user_id = wm.user_id
      )
    ORDER BY wm.workspace_id
  LOOP
    INSERT INTO account_active_workspaces (user_id, workspace_id)
    VALUES (membership.user_id, membership.workspace_id)
    ON CONFLICT (user_id) DO NOTHING;
  END LOOP;
END $$;

ALTER TABLE portal_records
  ADD CONSTRAINT portal_records_workspace_fk
  FOREIGN KEY (workspace_id) REFERENCES business_workspaces(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS portal_records_workspace_resource_updated_idx
  ON portal_records(workspace_id, resource, updated_at DESC);

CREATE INDEX IF NOT EXISTS portal_records_workspace_demo_resource_updated_idx
  ON portal_records(workspace_id, is_demo, resource, updated_at DESC);

ALTER TABLE business_support_requests
  ADD CONSTRAINT business_support_requests_workspace_fk
  FOREIGN KEY (workspace_id) REFERENCES business_workspaces(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS business_support_requests_workspace_created_idx
  ON business_support_requests(workspace_id, created_at DESC);
