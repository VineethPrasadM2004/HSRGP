import { Router, Response } from 'express';
import type { AuthRequest } from '../auth/auth.middleware';
import { authenticate } from '../auth/auth.middleware';
import { loadPermissions, requirePermission } from '../auth/permissions.middleware';
import { listMyNotifications, markNotificationRead } from '../services/notifications.service';

const router = Router();

router.use(authenticate, loadPermissions);

router.get(
  '/',
  requirePermission('notifications:view_self'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const role = req.user!.role;
    const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 50) || 50));
    const notifications = await listMyNotifications(userId, role, limit);
    res.json({ notifications });
  }
);

router.post(
  '/:id/read',
  requirePermission('notifications:mark_read_self'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const { id } = req.params;
    await markNotificationRead(userId, id);
    res.status(204).send();
  }
);

export default router;

