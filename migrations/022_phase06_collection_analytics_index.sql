CREATE INDEX IF NOT EXISTS review_invitations_workspace_created_channel_idx
  ON review_invitations(workspace_id, created_at DESC, channel);
