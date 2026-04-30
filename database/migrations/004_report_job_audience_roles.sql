-- Deliver report jobs to role audiences (hr/finance/sde)
CREATE TABLE IF NOT EXISTS report_job_audience_roles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  job_id UUID REFERENCES report_jobs(id) ON DELETE CASCADE,
  role VARCHAR(20) CHECK (role IN ('hr','finance','sde')) NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE (job_id, role)
);
CREATE INDEX IF NOT EXISTS idx_report_job_audience_job ON report_job_audience_roles(job_id);
CREATE INDEX IF NOT EXISTS idx_report_job_audience_role ON report_job_audience_roles(role);

