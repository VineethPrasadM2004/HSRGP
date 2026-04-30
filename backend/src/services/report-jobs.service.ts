import crypto from 'crypto';
import { dbPool } from '../db';
import { redis } from '../redis';
import { publishReportJob } from '../rabbitmq';
import { checksumPeriodic, checksumLive } from '../utils/checksum';
import type { EntityType, ReportArtifact, ReportJob, ReportMode } from '../types';

const CHECKSUM_CACHE_TTL_SECONDS = 60 * 5; // 5 minutes

type CreateReportJobInput = {
  templateId: string;
  entityType: EntityType;
  entityId: string;
  reportMode: ReportMode;
  reportPeriod?: string | null;
  dataLastModified?: string | null;
  requestedBy: string;
};

export async function createReportJob(input: CreateReportJobInput): Promise<ReportJob> {
  const { templateId, entityType, entityId, reportMode, reportPeriod, dataLastModified, requestedBy } = input;

  if (reportMode === 'periodic' && !reportPeriod) {
    throw new Error('reportPeriod is required for periodic reports');
  }

  if (reportMode === 'live' && !dataLastModified) {
    throw new Error('dataLastModified is required for live reports');
  }

  const checksum =
    reportMode === 'periodic'
      ? checksumPeriodic(templateId, entityType, entityId, reportPeriod!)
      : checksumLive(templateId, entityType, entityId, dataLastModified!);

  const checksumKey = `report:checksum:${checksum}`;

  // 1. Fast path: check Redis for existing job id
  try {
    const cachedJobId = await redis.get(checksumKey);
    if (cachedJobId) {
      const existing = await getReportJobById(cachedJobId);
      if (existing) {
        return existing;
      }
    }
  } catch {
    // If Redis is down, we just continue with DB checks.
  }

  // 2. Check DB by checksum (idempotency)
  const existingByChecksum = await getReportJobByChecksum(checksum);
  if (existingByChecksum) {
    // Cache in Redis for next time
    try {
      await redis.set(checksumKey, existingByChecksum.id, 'EX', CHECKSUM_CACHE_TTL_SECONDS);
    } catch {
      // ignore Redis errors
    }
    return existingByChecksum;
  }

  // 3. Create new job
  const id = crypto.randomUUID();
  const status: ReportJob['status'] = 'queued';

  const insertResult = await dbPool.query<ReportJob>(
    `INSERT INTO report_jobs (
       id,
       entity_id,
       entity_type,
       requested_by,
       template_id,
       report_mode,
       report_period,
       status,
       checksum,
       data_last_modified,
       retry_count,
       max_retries
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 0, 3)
     RETURNING
       id,
       entity_id,
       entity_type,
       requested_by,
       template_id,
       report_mode,
       report_period,
       status,
       checksum,
       data_last_modified,
       retry_count,
       max_retries,
       error_message,
       created_at,
       updated_at`,
    [
      id,
      entityId,
      entityType,
      requestedBy,
      templateId,
      reportMode,
      reportPeriod ?? null,
      status,
      checksum,
      dataLastModified ?? null,
    ]
  );

  const job = insertResult.rows[0];

  // 4. Cache checksum → jobId in Redis (best effort)
  try {
    await redis.set(checksumKey, job.id, 'EX', CHECKSUM_CACHE_TTL_SECONDS);
  } catch {
    // ignore Redis errors
  }

  // 5. Publish to RabbitMQ (best effort with error propagation)
  await publishReportJob({
    jobId: job.id,
    templateId,
    entityType,
    entityId,
    reportMode,
    reportPeriod: reportPeriod ?? null,
    dataLastModified: dataLastModified ?? null,
    requestedBy,
  });

  return job;
}

export async function getReportJobById(id: string): Promise<ReportJob | null> {
  const result = await dbPool.query<ReportJob>(
    `SELECT
       id,
       entity_id,
       entity_type,
       requested_by,
       template_id,
       report_mode,
       report_period,
       status,
       checksum,
       data_last_modified,
       retry_count,
       max_retries,
       error_message,
       created_at,
       updated_at
     FROM report_jobs
     WHERE id = $1`,
    [id]
  );
  return result.rows[0] ?? null;
}

export interface ReportJobWithArtifact {
  job: ReportJob;
  artifact: ReportArtifact | null;
}

export async function getReportJobWithArtifactById(id: string): Promise<ReportJobWithArtifact | null> {
  const result = await dbPool.query<
    ReportJob & {
      artifact_id: string | null;
      artifact_file_url: string | null;
      artifact_file_format: string | null;
      artifact_file_size: number | null;
      artifact_generated_at: string | null;
      artifact_created_at: string | null;
    }
  >(
    `SELECT
       rj.id,
       rj.entity_id,
       rj.entity_type,
       rj.requested_by,
       u.role::text        AS requester_role,
       rj.template_id,
       rt.name              AS template_name,
       rj.report_mode,
       rj.report_period,
       rj.status,
       rj.checksum,
       rj.data_last_modified,
       rj.retry_count,
       rj.max_retries,
       rj.error_message,
       rj.created_at,
       rj.updated_at,
       gr.id              AS artifact_id,
       gr.file_url        AS artifact_file_url,
       gr.file_format     AS artifact_file_format,
       gr.file_size       AS artifact_file_size,
       gr.generated_at    AS artifact_generated_at,
       gr.created_at      AS artifact_created_at
     FROM report_jobs rj
     LEFT JOIN users u ON u.id = rj.requested_by
     LEFT JOIN report_templates rt ON rt.id = rj.template_id
     LEFT JOIN generated_reports gr
       ON gr.job_id = rj.id
     WHERE rj.id = $1
     ORDER BY gr.generated_at DESC NULLS LAST
     LIMIT 1`,
    [id]
  );

  const row = result.rows[0];
  if (!row) return null;

  const {
    artifact_id,
    artifact_file_url,
    artifact_file_format,
    artifact_file_size,
    artifact_generated_at,
    artifact_created_at,
    ...job
  } = row;

  const artifact: ReportArtifact | null =
    artifact_id && artifact_file_url
      ? {
          id: artifact_id,
          job_id: job.id,
          file_url: artifact_file_url,
          file_format: artifact_file_format,
          file_size: artifact_file_size,
          generated_at: artifact_generated_at!,
          created_at: artifact_created_at!,
        }
      : null;

  return { job, artifact };
}

async function getReportJobByChecksum(checksum: string): Promise<ReportJob | null> {
  const result = await dbPool.query<ReportJob>(
    `SELECT
       id,
       entity_id,
       entity_type,
       requested_by,
       template_id,
       report_mode,
       report_period,
       status,
       checksum,
       data_last_modified,
       retry_count,
       max_retries,
       error_message,
       created_at,
       updated_at
     FROM report_jobs
     WHERE checksum = $1
     ORDER BY created_at DESC
     LIMIT 1`,
    [checksum]
  );
  return result.rows[0] ?? null;
}

