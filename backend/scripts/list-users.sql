-- Run this in your DB client (pgAdmin, DBeaver, psql, etc.) to list users.
-- Passwords are hashed and cannot be read; use set-test-password or set-admin-password.sql to set a known password.
SELECT email, role, is_active
FROM users
ORDER BY role, email
LIMIT 200;
