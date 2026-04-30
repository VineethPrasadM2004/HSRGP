import { Router, Request, Response } from 'express';
import { authenticate } from '../auth/auth.middleware';
import { loadPermissions, requirePermission } from '../auth/permissions.middleware';
import {
  listTeams,
  getTeamById,
  getTeamsCount,
  listTeamMembers,
  createTeam,
  updateTeam,
  deleteTeam,
  addTeamMember,
  removeTeamMember,
  listTeamEmployeeCandidates,
} from '../services/admin-teams.service';

const router = Router();

router.use(authenticate, loadPermissions);

router.get(
  '/',
  requirePermission('teams:view'),
  async (_req: Request, res: Response): Promise<void> => {
    const teams = await listTeams();
    res.json({ teams });
  }
);

router.get(
  '/stats',
  requirePermission('teams:view'),
  async (_req: Request, res: Response): Promise<void> => {
    const total = await getTeamsCount();
    res.json({ total });
  }
);

router.get(
  '/:id/members',
  requirePermission('teams:view'),
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const page = Math.max(1, parseInt(String(req.query.page ?? 1), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? 20), 10) || 20));
    const team = await getTeamById(id);
    if (!team) {
      res.status(404).json({ error: 'Team not found' });
      return;
    }
    const result = await listTeamMembers(id, page, limit);
    res.json({ team, ...result });
  }
);

router.post(
  '/:id/members',
  requirePermission('teams:update'),
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const { employeeId } = req.body as { employeeId?: string };

    if (!employeeId) {
      res.status(400).json({ error: 'employeeId is required' });
      return;
    }

    const team = await getTeamById(id);
    if (!team) {
      res.status(404).json({ error: 'Team not found' });
      return;
    }

    try {
      await addTeamMember(id, employeeId);
      res.status(204).send();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to add team member';
      res.status(400).json({ error: message });
    }
  }
);

router.get(
  '/:id/candidates',
  requirePermission('teams:update'),
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const search = String(req.query.search ?? '');
    const limit = Math.min(
      100,
      Math.max(1, parseInt(String(req.query.limit ?? 50), 10) || 50)
    );

    const team = await getTeamById(id);
    if (!team) {
      res.status(404).json({ error: 'Team not found' });
      return;
    }

    const employees = await listTeamEmployeeCandidates(search, limit);
    res.json({ employees });
  }
);

router.delete(
  '/:id/members/:employeeId',
  requirePermission('teams:update'),
  async (req: Request, res: Response): Promise<void> => {
    const { id, employeeId } = req.params;

    const team = await getTeamById(id);
    if (!team) {
      res.status(404).json({ error: 'Team not found' });
      return;
    }

    try {
      await removeTeamMember(id, employeeId);
      res.status(204).send();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to remove team member';
      res.status(400).json({ error: message });
    }
  }
);

router.get(
  '/:id',
  requirePermission('teams:view'),
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const team = await getTeamById(id);
    if (!team) {
      res.status(404).json({ error: 'Team not found' });
      return;
    }
    res.json({ team });
  }
);

router.post(
  '/',
  requirePermission('teams:create'),
  async (req: Request, res: Response): Promise<void> => {
    const { name } = req.body as { name?: string };
    if (!name) {
      res.status(400).json({ error: 'name is required' });
      return;
    }
    const team = await createTeam(name);
    res.status(201).json({ team });
  }
);

router.put(
  '/:id',
  requirePermission('teams:update'),
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const { name } = req.body as { name?: string };
    if (!name) {
      res.status(400).json({ error: 'name is required' });
      return;
    }
    const team = await updateTeam(id, name);
    if (!team) {
      res.status(404).json({ error: 'Team not found' });
      return;
    }
    res.json({ team });
  }
);

router.delete(
  '/:id',
  requirePermission('teams:delete'),
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    await deleteTeam(id);
    res.status(204).send();
  }
);

export default router;

