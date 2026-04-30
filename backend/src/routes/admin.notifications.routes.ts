import { Router, Request, Response } from 'express';
import type { AuthRequest } from '../auth/auth.middleware';
import { authenticate } from '../auth/auth.middleware';
import { loadPermissions, requirePermission } from '../auth/permissions.middleware';
import {
  createNotification,
  createRoleReportAndNotify,
  listSentNotifications,
  type NotificationSeverity,
} from '../services/notifications.service';
import type { EntityType, ReportMode } from '../types';

const router = Router();

router.use(authenticate, loadPermissions);

router.get(
  '/',
  requirePermission('notifications:view_sent'),
  async (req: Request, res: Response): Promise<void> => {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 100) || 100));
    const notifications = await listSentNotifications(limit);
    res.json({ notifications });
  }
);

router.post(
  '/',
  requirePermission('notifications:send'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const { title, body, severity, targets, targetUserId, expires_at, metadata } = req.body as {
      title?: string;
      body?: string;
      severity?: NotificationSeverity;
      targets?: Array<'hr' | 'finance' | 'sde' | 'admin'>;
      targetUserId?: string | null;
      expires_at?: string | null;
      metadata?: unknown;
    };

    if (!title || !body) {
      res.status(400).json({ error: 'title and body are required' });
      return;
    }

    const hasTargets = Array.isArray(targets) && targets.length > 0;
    const hasUserTarget = typeof targetUserId === 'string' && targetUserId.length > 0;
    if (!hasTargets && !hasUserTarget) {
      res.status(400).json({ error: 'targets or targetUserId is required' });
      return;
    }

    // Explicitly exclude admin from role recipients by product requirement.
    const cleanTargets = hasTargets ? targets!.filter((t) => t === 'hr' || t === 'finance' || t === 'sde') : [];
    if (hasTargets && cleanTargets.length === 0) {
      res.status(400).json({ error: 'targets must include hr, finance, or sde' });
      return;
    }

    try {
      const createdBy = req.user!.id;
      const created = await createNotification({
        createdBy,
        title,
        body,
        severity,
        targets: cleanTargets,
        targetUserIds: hasUserTarget ? [targetUserId!] : [],
        expiresAt: expires_at ?? null,
        metadata,
      });
      res.status(201).json({ id: created.id });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to send notification' });
    }
  }
);

router.post(
  '/reports',
  requirePermission('notifications:send'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const {
      targetRoles,
      targetUserId,
      templateId,
      entityType,
      entityId,
      reportMode,
      reportPeriod,
    } = req.body as {
      targetRoles?: Array<'hr' | 'finance' | 'sde' | 'admin'>;
      targetUserId?: string | null;
      templateId?: string;
      entityType?: EntityType;
      entityId?: string;
      reportMode?: ReportMode;
      reportPeriod?: string | null;
    };

    const createdBy = req.user!.id;

    const hasRoles = Array.isArray(targetRoles) && targetRoles.length > 0;
    const hasUserTarget = typeof targetUserId === 'string' && targetUserId.length > 0;
    if (!hasRoles && !hasUserTarget) {
      res.status(400).json({ error: 'targetRoles or targetUserId must be provided' });
      return;
    }
    const cleanRoles = hasRoles ? targetRoles!.filter((t) => t === 'hr' || t === 'finance' || t === 'sde') : [];
    if (hasRoles && cleanRoles.length === 0) {
      res.status(400).json({ error: 'targetRoles must include hr, finance, or sde' });
      return;
    }
    if (!templateId || !entityType || !entityId || !reportMode) {
      res.status(400).json({ error: 'templateId, entityType, entityId and reportMode are required' });
      return;
    }

    try {
      const created = await createRoleReportAndNotify({
        createdBy,
        targetRoles: cleanRoles,
        targetUserId: hasUserTarget ? targetUserId! : null,
        templateId,
        entityType,
        entityId,
        reportMode,
        reportPeriod: reportPeriod ?? null,
      });
      res.status(201).json({ jobId: created.jobId, notificationId: created.notificationId });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to generate report notification' });
    }
  }
);

export default router;

