-- Add last_login_at to users so we keep last login time even when login audit is recycled
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMP NULL;
