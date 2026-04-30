-- Set password for admin user user1@company1.com to 'password123'
-- Run inside Postgres: psql -U reportuser -d reportdb -f set-admin-password.sql
-- Or: docker exec -i <postgres_container> psql -U reportuser -d reportdb -f - < this file
UPDATE users
SET password_hash = '$2b$10$bqRobuUROMx.ExniU4QQqeJvLpRtu.4lqCN/9QTj6x9uTypXaCC3a'
WHERE email = 'user1@company1.com';
