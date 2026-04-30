-- SDE-specific report templates (Employment History, Leave Balance).
-- Run: psql -U reportuser -d reportdb -f database/migrations/006_sde_report_templates.sql

INSERT INTO report_templates (id, name, version, config, is_active)
SELECT uuid_generate_v4(), 'Employment History Report', 1, '{"outputs":["xlsx"]}'::jsonb, true
WHERE NOT EXISTS (SELECT 1 FROM report_templates WHERE LOWER(name) = 'employment history report');

INSERT INTO report_templates (id, name, version, config, is_active)
SELECT uuid_generate_v4(), 'Leave Balance Report', 1, '{"outputs":["xlsx"]}'::jsonb, true
WHERE NOT EXISTS (SELECT 1 FROM report_templates WHERE LOWER(name) = 'leave balance report');
