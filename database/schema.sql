-- High-Scale Report Generation Platform - Full Schema
-- Run this against PostgreSQL after creating the database.

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. USERS (Authentication + RBAC)
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email VARCHAR(150) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(20) CHECK (role IN ('admin','hr','finance','sde')) NOT NULL,
  is_active BOOLEAN DEFAULT true,
  display_name VARCHAR(150) NULL,
  avatar_url TEXT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  last_active_at TIMESTAMP NULL,
  last_login_at TIMESTAMP NULL
);

-- LOGIN AUDIT (per successful login)
CREATE TABLE user_login_audit (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  device_id VARCHAR(100),
  device_type VARCHAR(50),
  ip_address VARCHAR(45),
  user_agent TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_login_audit_user ON user_login_audit(user_id);

-- DEVICES (active sessions / known devices per user)
CREATE TABLE devices (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id VARCHAR(100) NOT NULL,
  device_name VARCHAR(255),
  ip_address VARCHAR(45),
  user_agent TEXT,
  last_active_at TIMESTAMP DEFAULT NOW(),
  created_at TIMESTAMP DEFAULT NOW(),
  revoked_at TIMESTAMP NULL
);
CREATE UNIQUE INDEX idx_devices_user_device ON devices(user_id, device_id);
CREATE INDEX idx_devices_user ON devices(user_id);

-- RBAC: Roles, Permissions, Role-Permissions, User-Roles
CREATE TABLE roles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(50) UNIQUE NOT NULL,
  description TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE permissions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  resource VARCHAR(100) NOT NULL,
  action VARCHAR(50) NOT NULL,
  description TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE (resource, action)
);

CREATE TABLE role_permissions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  role_id UUID REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID REFERENCES permissions(id) ON DELETE CASCADE,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE (role_id, permission_id)
);

CREATE TABLE user_roles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  role_id UUID REFERENCES roles(id) ON DELETE CASCADE,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE (user_id, role_id)
);

CREATE INDEX idx_role_permissions_role ON role_permissions(role_id);
CREATE INDEX idx_role_permissions_permission ON role_permissions(permission_id);
CREATE INDEX idx_user_roles_user ON user_roles(user_id);
CREATE INDEX idx_permissions_resource_action ON permissions(resource, action);

-- 2. TEAMS
CREATE TABLE teams (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(150) NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- 3. EMPLOYEES (HR Domain Model)
CREATE TABLE employees (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID UNIQUE REFERENCES users(id),
  employee_code VARCHAR(20) UNIQUE NOT NULL,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  phone VARCHAR(20),
  date_of_birth DATE,
  gender VARCHAR(20),
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_employee_user ON employees(user_id);
CREATE INDEX idx_employee_code ON employees(employee_code);

-- 4. EMPLOYEE EMPLOYMENT HISTORY (Snapshot-Safe)
CREATE TABLE employee_employment_details (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_id UUID REFERENCES employees(id),
  team_id UUID REFERENCES teams(id),
  manager_id UUID REFERENCES employees(id),
  designation VARCHAR(100),
  department VARCHAR(100),
  employment_type VARCHAR(20),
  employment_status VARCHAR(20),
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_employment_active ON employee_employment_details(employee_id, effective_from, effective_to);

-- 5. EMPLOYEE SALARY HISTORY
CREATE TABLE employee_salary_history (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_id UUID REFERENCES employees(id),
  base_salary NUMERIC(12,2),
  bonus NUMERIC(12,2),
  allowances NUMERIC(12,2),
  tax_deduction NUMERIC(12,2),
  currency VARCHAR(10),
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  last_modified TIMESTAMP DEFAULT NOW(),
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_salary_lookup ON employee_salary_history(employee_id, effective_from, effective_to);
CREATE INDEX idx_salary_modified ON employee_salary_history(last_modified);

-- 6. PERFORMANCE HISTORY
CREATE TABLE employee_performance_history (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_id UUID REFERENCES employees(id),
  performance_rating INT,
  kpi_score NUMERIC(5,2),
  review_date DATE,
  promotion_flag BOOLEAN DEFAULT false,
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_perf_employee ON employee_performance_history(employee_id);

-- 7. LEAVE RECORDS
CREATE TABLE employee_leave_records (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_id UUID REFERENCES employees(id),
  leave_type VARCHAR(50),
  start_date DATE,
  end_date DATE,
  leave_days INT,
  approval_status VARCHAR(20),
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_leave_employee ON employee_leave_records(employee_id);

-- 8. BANK DETAILS
CREATE TABLE employee_bank_details (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_id UUID REFERENCES employees(id),
  bank_name VARCHAR(100),
  account_number VARCHAR(50),
  ifsc_code VARCHAR(20),
  upi_id VARCHAR(100),
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_bank_employee ON employee_bank_details(employee_id);

-- 8b. ATTENDANCE RECORDS (for attendance templates)
CREATE TABLE employee_attendance_records (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_id UUID REFERENCES employees(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  status VARCHAR(20) CHECK (status IN ('present','absent','leave','wfh','holiday')) NOT NULL,
  check_in_time TIME NULL,
  check_out_time TIME NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE (employee_id, attendance_date)
);
CREATE INDEX idx_attendance_employee_date ON employee_attendance_records(employee_id, attendance_date);

-- 9. REPORT TEMPLATES
CREATE TABLE report_templates (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(100) NOT NULL,
  version INT DEFAULT 1,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP DEFAULT NOW()
);

-- 10. REPORT JOBS (Core Engine Table)
CREATE TABLE report_jobs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  entity_id UUID NOT NULL,
  entity_type VARCHAR(20) CHECK (entity_type IN ('employee','team')) NOT NULL,
  requested_by UUID REFERENCES users(id),
  template_id UUID REFERENCES report_templates(id),
  report_mode VARCHAR(20) CHECK (report_mode IN ('periodic','live')) NOT NULL,
  report_period VARCHAR(20) NULL,
  status VARCHAR(20) CHECK (status IN (
    'queued',
    'processing',
    'waiting_dependencies',
    'done',
    'failed'
  )) DEFAULT 'queued',
  checksum VARCHAR(128) NOT NULL,
  data_last_modified TIMESTAMP NULL,
  retry_count INT DEFAULT 0,
  max_retries INT DEFAULT 3,
  error_message TEXT NULL,
  locked_by VARCHAR(100) NULL,
  locked_at TIMESTAMP NULL,
  snapshot_team_id UUID NULL,
  snapshot_manager_id UUID NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
CREATE UNIQUE INDEX unique_checksum_idx ON report_jobs(checksum);
CREATE INDEX idx_report_status ON report_jobs(status);
CREATE INDEX idx_report_entity ON report_jobs(entity_id);
CREATE INDEX idx_report_requested_by ON report_jobs(requested_by);
CREATE INDEX idx_report_created ON report_jobs(created_at);

-- 11. GENERATED REPORTS (Report Artifacts)
CREATE TABLE generated_reports (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  job_id UUID REFERENCES report_jobs(id),
  file_url TEXT NOT NULL,
  file_format VARCHAR(10),
  file_size BIGINT,
  generated_at TIMESTAMP DEFAULT NOW(),
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_generated_reports_job ON generated_reports(job_id);

-- 12. REPORT DEPENDENCIES
CREATE TABLE report_dependencies (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  parent_job_id UUID REFERENCES report_jobs(id),
  child_job_id UUID REFERENCES report_jobs(id),
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_deps_parent ON report_dependencies(parent_job_id);
CREATE INDEX idx_deps_child ON report_dependencies(child_job_id);

-- 13. NOTIFICATIONS (in-app)
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  title VARCHAR(150) NOT NULL,
  body TEXT NOT NULL,
  severity VARCHAR(20) CHECK (severity IN ('info','success','warning','critical')) NOT NULL DEFAULT 'info',
  created_at TIMESTAMP DEFAULT NOW(),
  expires_at TIMESTAMP NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX idx_notifications_created ON notifications(created_at DESC);

CREATE TABLE notification_targets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  notification_id UUID REFERENCES notifications(id) ON DELETE CASCADE,
  role VARCHAR(20) CHECK (role IN ('hr','finance','sde')) NULL,
  user_id UUID NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMP DEFAULT NOW()
);
ALTER TABLE notification_targets
  ADD CONSTRAINT notification_targets_role_or_user
  CHECK (
    (role IS NOT NULL AND user_id IS NULL) OR
    (role IS NULL AND user_id IS NOT NULL)
  );
CREATE INDEX idx_notification_targets_notif ON notification_targets(notification_id);
CREATE INDEX idx_notification_targets_role ON notification_targets(role);

CREATE TABLE notification_reads (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  notification_id UUID REFERENCES notifications(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  read_at TIMESTAMP DEFAULT NOW(),
  UNIQUE (notification_id, user_id)
);
CREATE INDEX idx_notification_reads_user ON notification_reads(user_id, read_at DESC);

-- 14. REPORT JOB AUDIENCES (deliver reports to roles)
CREATE TABLE report_job_audience_roles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  job_id UUID REFERENCES report_jobs(id) ON DELETE CASCADE,
  role VARCHAR(20) CHECK (role IN ('hr','finance','sde')) NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE (job_id, role)
);
CREATE INDEX idx_report_job_audience_job ON report_job_audience_roles(job_id);
CREATE INDEX idx_report_job_audience_role ON report_job_audience_roles(role);
