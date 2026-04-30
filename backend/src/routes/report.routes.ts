import { Router, Response, Request } from 'express';
import type { AuthRequest } from '../auth/auth.middleware';
import { authenticate } from '../auth/auth.middleware';
import { loadPermissions, requireAnyPermission } from '../auth/permissions.middleware';
import { createReportJob, getReportJobWithArtifactById } from '../services/report-jobs.service';
import { listActiveReportTemplates } from '../services/report-templates.service';
import type { EntityType, ReportMode } from '../types';
import { presignDownloadUrl, s3ObjectExists } from '../storage/s3';
import { upsertHsrgpReportRow } from '../storage/dynamo';
import { redis } from '../redis';

const router = Router();

router.use(authenticate, loadPermissions);

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}

router.get(
  '/templates',
  requireAnyPermission([
    'reports:create',
    'reports:create_team',
    'reports:create_finance',
    'reports:view',
    'reports:view_all',
  ]),
  async (req: Request, res: Response): Promise<void> => {
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : 50;
    const templates = await listActiveReportTemplates(limit);
    res.json({ templates });
  }
);

router.post(
  '/',
  requireAnyPermission(['reports:create', 'reports:create_team', 'reports:create_finance']),
  async (req: AuthRequest, res: Response): Promise<void> => {
  const { templateId, entityType, entityId, reportMode, reportPeriod, dataLastModified } = req.body as {
    templateId?: string;
    entityType?: EntityType;
    entityId?: string;
    reportMode?: ReportMode;
    reportPeriod?: string;
    dataLastModified?: string;
  };

  if (!templateId || !entityType || !entityId || !reportMode) {
    res.status(400).json({
      error: 'templateId, entityType, entityId and reportMode are required',
    });
    return;
  }

  try {
    const job = await createReportJob({
      templateId,
      entityType,
      entityId,
      reportMode,
      reportPeriod: reportPeriod ?? null,
      dataLastModified: dataLastModified ?? null,
      requestedBy: req.user!.id,
    });

    res.status(202).json({
      jobId: job.id,
      status: job.status,
      reportMode: job.report_mode,
      entityType: job.entity_type,
      entityId: job.entity_id,
      templateId: job.template_id,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to create report job',
    });
  }
  }
);

router.get(
  '/jobs/:id',
  requireAnyPermission(['reports:view', 'reports:view_all']),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const { id } = req.params;
    if (!id || !isUuid(id)) {
      res.status(400).json({ error: 'Invalid job id' });
      return;
    }
    const result = await getReportJobWithArtifactById(id);
    if (!result) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }

    const { job, artifact } = result;

    // For now we don't restrict by requested_by; later we can add RBAC rules.
    res.json({
      id: job.id,
      status: job.status,
      entityType: job.entity_type,
      entityId: job.entity_id,
      templateId: job.template_id,
      reportMode: job.report_mode,
      reportPeriod: job.report_period,
      dataLastModified: job.data_last_modified,
      requestedBy: job.requested_by,
      requesterRole: job.requester_role ?? null,
      templateName: job.template_name ?? null,
      createdAt: job.created_at,
      updatedAt: job.updated_at,
      errorMessage: job.error_message,
      file: artifact
        ? {
            id: artifact.id,
            url: artifact.file_url,
            format: artifact.file_format,
            size: artifact.file_size,
            generatedAt: artifact.generated_at,
          }
        : null,
    });
  }
);

router.get(
  '/jobs/:id/download',
  requireAnyPermission(['reports:download', 'reports:view_all']),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const { id } = req.params;
    if (!id || !isUuid(id)) {
      res.status(400).json({ error: 'Invalid job id' });
      return;
    }
    const redirect = req.query.redirect === '1' || req.query.redirect === 'true';

    const result = await getReportJobWithArtifactById(id);
    if (!result) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }

    const { job, artifact } = result;
    if (job.status !== 'done' || !artifact) {
      res.status(409).json({
        error: 'Report not ready',
        status: job.status,
      });
      return;
    }

    const objectExists = await s3ObjectExists(artifact.file_url);
    if (!objectExists) {
      // Most commonly happens when LocalStack was recreated and storage was wiped,
      // but the database still has report artifact rows.
      res.status(409).json({
        error: 'Report file missing in storage (recreate/regenerate report)',
        status: 'missing',
      });
      return;
    }

    const cacheKey = `report:download-url:${artifact.id}`;
    let presigned: string | null = null;
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        presigned = cached;
      }
    } catch {
      // ignore cache errors
    }

    if (!presigned) {
      // Generate a signed URL valid for 1 hour.
      presigned = await presignDownloadUrl({ s3Url: artifact.file_url, expiresInSeconds: 60 * 60 });
      if (presigned) {
        // Cache in Redis for 1 hour to speed up repeated downloads.
        void redis.set(cacheKey, presigned, 'EX', 60 * 60).catch(() => undefined);
      }
    }

    if (redirect) {
      res.redirect(presigned ?? artifact.file_url);
      return;
    }

    if (presigned) {
      void upsertHsrgpReportRow({
        s3Url: artifact.file_url,
        presignedUrl: presigned,
        jobId: job.id,
        artifactId: artifact.id,
        requestedBy: job.requested_by,
        requesterRole: job.requester_role,
        templateName: job.template_name,
        fileFormat: artifact.file_format ?? 'unknown',
        fileSize: artifact.file_size,
        generatedAt: artifact.generated_at,
      }).catch(() => undefined);
    }

    res.json({
      url: presigned ?? artifact.file_url,
      format: artifact.file_format,
      size: artifact.file_size,
      generatedAt: artifact.generated_at,
    });
  }
);

export default router;

