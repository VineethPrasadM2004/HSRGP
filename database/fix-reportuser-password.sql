-- Run inside the Postgres container so backend can connect.
-- From host: Get-Content database/fix-reportuser-password.sql | docker exec -i report-platform-db psql -U reportuser -d reportdb -f -
ALTER USER reportuser WITH PASSWORD 'reportpass';
