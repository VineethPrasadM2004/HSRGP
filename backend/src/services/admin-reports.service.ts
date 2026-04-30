import { dbPool } from '../db';
import { publishReportJob } from '../rabbitmq';
import type { EntityType, ReportMode, ReportStatus } from '../types';

export interface AdminReportSummary {
  id: string;
  entity_id: string;
  entity_type: EntityType;
  requested_by: string | null;
  template_id: string | null;
  template_name: string | null;
  audience_roles: Array<'hr' | 'finance' | 'sde'>;
  report_mode: ReportMode;
  report_period: string | null;
  status: ReportStatus;
  retry_count: number;
  max_retries: number;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export async function listReports(limit = 100): Promise<AdminReportSummary[]> {
  const result = await dbPool.query<AdminReportSummary>(
    `SELECT
       rj.id,
       rj.entity_id,
       rj.entity_type,
       rj.requested_by,
       rj.template_id,
       t.name AS template_name,
       COALESCE(array_agg(ar.role ORDER BY ar.role) FILTER (WHERE ar.role IS NOT NULL), '{}'::text[]) AS audience_roles,
       rj.report_mode,
       rj.report_period,
       rj.status,
       rj.retry_count,
       rj.max_retries,
       rj.error_message,
       rj.created_at,
       rj.updated_at
     FROM report_jobs rj
     LEFT JOIN report_templates t ON t.id = rj.template_id
     LEFT JOIN report_job_audience_roles ar ON ar.job_id = rj.id
     GROUP BY rj.id, t.name
     ORDER BY rj.created_at DESC
     LIMIT $1`,
    [limit]
  );
  return result.rows;
}

export async function listFailedReports(limit = 100): Promise<AdminReportSummary[]> {
  const result = await dbPool.query<AdminReportSummary>(
    `SELECT
       rj.id,
       rj.entity_id,
       rj.entity_type,
       rj.requested_by,
       rj.template_id,
       t.name AS template_name,
       COALESCE(array_agg(ar.role ORDER BY ar.role) FILTER (WHERE ar.role IS NOT NULL), '{}'::text[]) AS audience_roles,
       rj.report_mode,
       rj.report_period,
       rj.status,
       rj.retry_count,
       rj.max_retries,
       rj.error_message,
       rj.created_at,
       rj.updated_at
     FROM report_jobs rj
     LEFT JOIN report_templates t ON t.id = rj.template_id
     LEFT JOIN report_job_audience_roles ar ON ar.job_id = rj.id
     WHERE rj.status = 'failed'
     GROUP BY rj.id, t.name
     ORDER BY rj.updated_at DESC
     LIMIT $1`,
    [limit]
  );
  return result.rows;
}

export async function addAudienceRolesToJob(jobId: string, roles: Array<'hr' | 'finance' | 'sde'>): Promise<void> {
  const clean = Array.from(new Set(roles)).filter((r) => r === 'hr' || r === 'finance' || r === 'sde');
  if (!clean.length) return;

  for (const role of clean) {
    await dbPool.query(
      `INSERT INTO report_job_audience_roles (id, job_id, role)
       VALUES (uuid_generate_v4(), $1, $2)
       ON CONFLICT (job_id, role) DO NOTHING`,
      [jobId, role]
    );
  }
}

export async function retryReportJob(id: string): Promise<void> {
  const result = await dbPool.query<
    {
      id: string;
      entity_id: string;
      entity_type: EntityType;
      requested_by: string | null;
      template_id: string | null;
      report_mode: ReportMode;
      report_period: string | null;
      data_last_modified: string | null;
      status: ReportStatus;
      retry_count: number;
      max_retries: number;
    }
  >(
    `SELECT
       id,
       entity_id,
       entity_type,
       requested_by,
       template_id,
       report_mode,
       report_period,
       data_last_modified,
       status,
       retry_count,
       max_retries
     FROM report_jobs
     WHERE id = $1`,
    [id]
  );

  const job = result.rows[0];
  if (!job) {
    throw new Error('Job not found');
  }

  if (job.status !== 'failed' && job.status !== 'queued') {
    throw new Error('Only failed or queued jobs can be retried');
  }

  if (job.retry_count >= job.max_retries) {
    throw new Error('Max retries reached for this job');
  }

  await dbPool.query(
    `UPDATE report_jobs
     SET status = 'queued',
         error_message = NULL,
         retry_count = retry_count + 1,
         updated_at = NOW()
     WHERE id = $1`,
    [id]
  );

  await publishReportJob({
    jobId: job.id,
    templateId: job.template_id,
    entityType: job.entity_type,
    entityId: job.entity_id,
    reportMode: job.report_mode,
    reportPeriod: job.report_period,
    dataLastModified: job.data_last_modified,
    requestedBy: job.requested_by,
  });
}

export async function getSystemMetrics() {
  const result = await dbPool.query<{
    status: ReportStatus;
    count: string;
  }>(
    `SELECT status, COUNT(*)::text as count
     FROM report_jobs
     GROUP BY status`
  );

  const metrics: Record<ReportStatus, number> = {
    queued: 0,
    processing: 0,
    waiting_dependencies: 0,
    done: 0,
    failed: 0,
  };

  for (const row of result.rows) {
    metrics[row.status] = Number(row.count);
  }

  return {
    reportJobsByStatus: metrics,
  };
}

export async function deleteReportJob(id: string): Promise<void> {
  await dbPool.query('DELETE FROM generated_reports WHERE job_id = $1', [id]);
  await dbPool.query(
    `DELETE FROM report_dependencies
     WHERE parent_job_id = $1 OR child_job_id = $1`,
    [id]
  );
  await dbPool.query('DELETE FROM report_jobs WHERE id = $1', [id]);
}

