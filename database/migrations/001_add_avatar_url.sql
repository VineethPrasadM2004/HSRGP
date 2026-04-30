-- Add avatar_url to users for profile avatars (stored in S3)
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT NULL;
