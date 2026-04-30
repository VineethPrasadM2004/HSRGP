import { Router, Request, Response } from 'express';
import { authenticate } from '../auth/auth.middleware';
import { loadPermissions, requirePermission } from '../auth/permissions.middleware';
import { listEmployees } from '../services/hr.service';

const router = Router();

router.use(authenticate, loadPermissions);

/** Admin helper: list employees for dropdown/search in Reports tab. */
router.get(
  '/',
  requirePermission('employees:view'),
  async (req: Request, res: Response): Promise<void> => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : 50;
    const offset = req.query.offset !== undefined ? Number(req.query.offset) : 0;
    const rolesRaw = typeof req.query.roles === 'string' ? req.query.roles : undefined;
    const roles = rolesRaw
      ? rolesRaw
          .split(',')
          .map((r) => r.trim().toLowerCase())
          .filter((r): r is 'hr' | 'finance' | 'sde' => r === 'hr' || r === 'finance' || r === 'sde')
      : undefined;
    const employees = await listEmployees({ search, limit, offset, roles });
    res.json({ employees });
  }
);

export default router;

