import { Router, Request, Response } from 'express';
import { authenticate } from '../auth/auth.middleware';
import { loadPermissions, requirePermission } from '../auth/permissions.middleware';
import {
  listReports,
  listFailedReports,
  retryReportJob,
  getSystemMetrics,
  deleteReportJob,
  addAudienceRolesToJob,
} from '../services/admin-reports.service';

const router = Router();

router.use(authenticate, loadPermissions);

router.get(
  '/',
  requirePermission('reports:view_all'),
  async (req: Request, res: Response): Promise<void> => {
    const limit = Number(req.query.limit ?? 100);
    const reports = await listReports(limit);
    res.json({ reports });
  }
);

router.get(
  '/failed',
  requirePermission('reports:view_failed'),
  async (req: Request, res: Response): Promise<void> => {
    const limit = Number(req.query.limit ?? 100);
    const reports = await listFailedReports(limit);
    res.json({ reports });
  }
);

router.post(
  '/:id/retry',
  requirePermission('reports:retry'),
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    try {
      await retryReportJob(id);
      res.status(202).json({ ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to retry job';
      res.status(400).json({ error: message });
    }
  }
);

router.post(
  '/:id/visible',
  requirePermission('reports:view_all'),
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const { roles } = req.body as { roles?: Array<string> };
    const clean = Array.isArray(roles)
      ? roles.map((r) => String(r).toLowerCase()).filter((r): r is 'hr' | 'finance' | 'sde' => r === 'hr' || r === 'finance' || r === 'sde')
      : [];
    if (!clean.length) {
      res.status(400).json({ error: 'roles must include hr, finance, or sde' });
      return;
    }
    try {
      await addAudienceRolesToJob(id, clean);
      res.status(200).json({ ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update visibility';
      res.status(400).json({ error: message });
    }
  }
);

router.delete(
  '/:id',
  requirePermission('reports:retry'),
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    try {
      await deleteReportJob(id);
      res.json({ ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to delete job';
      res.status(400).json({ error: message });
    }
  }
);

router.get(
  '/system/metrics',
  requirePermission('system:view_metrics'),
  async (_req: Request, res: Response): Promise<void> => {
    const metrics = await getSystemMetrics();
    res.json(metrics);
  }
);

router.get(
  '/system/jobs',
  requirePermission('system:view_jobs'),
  async (req: Request, res: Response): Promise<void> => {
    const limit = Number(req.query.limit ?? 100);
    const reports = await listReports(limit);
    res.json({ reports });
  }
);

router.get(
  '/system/jobs/failed',
  requirePermission('system:view_failed_jobs'),
  async (req: Request, res: Response): Promise<void> => {
    const limit = Number(req.query.limit ?? 100);
    const reports = await listFailedReports(limit);
    res.json({ reports });
  }
);

export default router;

