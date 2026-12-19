ALTER TABLE review_invitations
  ADD COLUMN IF NOT EXISTS order_id bigint;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'review_invitations_workspace_order_fk') THEN
    ALTER TABLE review_invitations
      ADD CONSTRAINT review_invitations_workspace_order_fk
      FOREIGN KEY (workspace_id, order_id) REFERENCES business_orders(workspace_id, id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS review_invitations_workspace_order_idx
  ON review_invitations(workspace_id, order_id, created_at DESC)
  WHERE order_id IS NOT NULL;
