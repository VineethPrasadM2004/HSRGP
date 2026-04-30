import { Router, Request, Response } from 'express';
import type { AuthRequest } from '../auth/auth.middleware';
import { authenticate } from '../auth/auth.middleware';
import { loadPermissions, requirePermission } from '../auth/permissions.middleware';
import {
  listPayrollReports,
  listFinanceReports,
  generatePayrollReport,
  getPayrollExportData,
} from '../services/finance.service';
import type { EntityType, ReportMode } from '../types';

const router = Router();

router.use(authenticate, loadPermissions);

router.get(
  '/reports',
  requirePermission('reports:view'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const offset = req.query.offset !== undefined ? Number(req.query.offset) : undefined;
    const reports = await listFinanceReports(userId, { limit, offset });
    res.json({ reports });
  }
);

router.get(
  '/payroll/reports',
  requirePermission('payroll:view'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const templateId = typeof req.query.templateId === 'string' ? req.query.templateId : undefined;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const offset = req.query.offset !== undefined ? Number(req.query.offset) : undefined;
    const reports = await listPayrollReports(userId, { templateId, limit, offset });
    res.json({ reports });
  }
);

router.post(
  '/payroll/generate',
  requirePermission('payroll:generate'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const {
      templateId,
      entityType,
      entityId,
      reportMode,
      reportPeriod,
      dataLastModified,
    } = req.body as {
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
      const job = await generatePayrollReport({
        templateId,
        entityType,
        entityId,
        reportMode,
        reportPeriod: reportPeriod ?? null,
        dataLastModified: dataLastModified ?? null,
        requestedBy: userId,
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
        error: err instanceof Error ? err.message : 'Failed to create payroll report job',
      });
    }
  }
);

router.get(
  '/payroll/export',
  requirePermission('payroll:export'),
  async (req: Request, res: Response): Promise<void> => {
    const asOfDate = typeof req.query.asOfDate === 'string' ? req.query.asOfDate : undefined;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const offset = req.query.offset !== undefined ? Number(req.query.offset) : undefined;
    const data = await getPayrollExportData({ asOfDate, limit, offset });
    res.json({ data });
  }
);

export default router;
