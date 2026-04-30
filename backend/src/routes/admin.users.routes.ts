import { Router, Request, Response } from 'express';
import { authenticate } from '../auth/auth.middleware';
import { loadPermissions, requirePermission } from '../auth/permissions.middleware';
import {
  listUsers,
  getUserByIdAdmin,
  getUserDetailByIdAdmin,
  getFullUserDetailByIdAdmin,
  createUser,
  updateUser,
  deleteUser,
  getUsersCountByRole,
} from '../services/admin-users.service';

const router = Router();

router.use(authenticate, loadPermissions);

router.get(
  '/',
  requirePermission('users:view'),
  async (req: Request, res: Response): Promise<void> => {
    const page = Math.max(1, parseInt(String(req.query.page ?? 1), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? 20), 10) || 20));
    const roleParam = req.query.role;
    const role =
      roleParam === 'hr' || roleParam === 'finance' || roleParam === 'sde' ? roleParam : 'all';
    const { users, total } = await listUsers({ page, limit, role });
    res.json({ users, total });
  }
);

router.get(
  '/stats',
  requirePermission('users:view'),
  async (_req: Request, res: Response): Promise<void> => {
    const counts = await getUsersCountByRole();
    res.json(counts);
  }
);

router.get(
  '/:id/full',
  requirePermission('users:view'),
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const user = await getFullUserDetailByIdAdmin(id);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    res.json({ user });
  }
);

router.get(
  '/:id',
  requirePermission('users:view'),
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const user = await getUserDetailByIdAdmin(id);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    res.json({ user });
  }
);

router.post(
  '/',
  requirePermission('users:create'),
  async (req: Request, res: Response): Promise<void> => {
    const { name, email, password, role, isActive } = req.body as {
      name?: string;
      email?: string;
      password?: string;
      role?: 'admin' | 'hr' | 'finance' | 'sde';
      isActive?: boolean;
    };

    if (!email || !password || !role) {
      res.status(400).json({ error: 'email, password and role are required' });
      return;
    }

    try {
      const user = await createUser({ name, email, password, role, isActive });
      res.status(201).json({ user });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create user';
      res.status(400).json({ error: message });
    }
  }
);

router.put(
  '/:id',
  requirePermission('users:update'),
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const { email, password, role, isActive } = req.body as {
      email?: string;
      password?: string;
      role?: 'admin' | 'hr' | 'finance' | 'sde';
      isActive?: boolean;
    };

    try {
      const user = await updateUser(id, { email, password, role, isActive });
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      res.json({ user });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update user';
      res.status(400).json({ error: message });
    }
  }
);

router.delete(
  '/:id',
  requirePermission('users:delete'),
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    await deleteUser(id);
    res.status(204).send();
  }
);

export default router;

