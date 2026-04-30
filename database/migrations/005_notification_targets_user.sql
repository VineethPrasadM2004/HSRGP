-- Allow notifications to target a specific user (user_id) in addition to role targets.
ALTER TABLE notification_targets
  ADD COLUMN IF NOT EXISTS user_id UUID NULL REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE notification_targets
  ALTER COLUMN role DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'notification_targets_role_or_user'
  ) THEN
    ALTER TABLE notification_targets
      ADD CONSTRAINT notification_targets_role_or_user
      CHECK (
        (role IS NOT NULL AND user_id IS NULL) OR
        (role IS NULL AND user_id IS NOT NULL)
      );
  END IF;
END $$;

