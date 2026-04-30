import { Router, Request, Response } from 'express';
import { authenticate } from '../auth/auth.middleware';
import { loadPermissions, requirePermission } from '../auth/permissions.middleware';
import {
  listEmployees,
  getEmployeeById,
  listTeamReports,
  listTeamLeaves,
} from '../services/hr.service';
import { decideTeamLeave } from '../services/hr.service';
import { listTeamPendingLeaves } from '../services/hr.service';

const router = Router();

router.use(authenticate, loadPermissions);

router.get(
  '/employees',
  requirePermission('employees:view'),
  async (req: Request, res: Response): Promise<void> => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const offset = req.query.offset !== undefined ? Number(req.query.offset) : undefined;
    const employees = await listEmployees({ search, limit, offset });
    res.json({ employees });
  }
);

router.get(
  '/employees/:id',
  requirePermission('employees:view'),
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const employee = await getEmployeeById(id);
    if (!employee) {
      res.status(404).json({ error: 'Employee not found' });
      return;
    }
    res.json({ employee });
  }
);

router.get(
  '/teams/:teamId/reports',
  requirePermission('reports:view'),
  async (req: Request, res: Response): Promise<void> => {
    const { teamId } = req.params;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const offset = req.query.offset !== undefined ? Number(req.query.offset) : undefined;
    const reports = await listTeamReports(teamId, { limit, offset });
    res.json({ reports });
  }
);

router.get(
  '/teams/:teamId/leaves',
  requirePermission('leaves:view'),
  async (req: Request, res: Response): Promise<void> => {
    const { teamId } = req.params;
    const from = typeof req.query.from === 'string' ? req.query.from : undefined;
    const to = typeof req.query.to === 'string' ? req.query.to : undefined;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const offset = req.query.offset !== undefined ? Number(req.query.offset) : undefined;
    const leaves = await listTeamLeaves(teamId, { from, to, limit, offset });
    res.json({ leaves });
  }
);

router.get(
  '/teams/:teamId/leaves/pending',
  requirePermission('leaves:view'),
  async (req: Request, res: Response): Promise<void> => {
    const { teamId } = req.params;
    const from = typeof req.query.from === 'string' ? req.query.from : undefined;
    const to = typeof req.query.to === 'string' ? req.query.to : undefined;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const offset = req.query.offset !== undefined ? Number(req.query.offset) : undefined;
    const leaves = await listTeamPendingLeaves(teamId, { from, to, limit, offset });
    res.json({ leaves });
  }
);

router.post(
  '/teams/:teamId/leaves/:leaveId/approve',
  requirePermission('leaves:approve'),
  async (req: Request, res: Response): Promise<void> => {
    const { teamId, leaveId } = req.params;
    const updated = await decideTeamLeave(teamId, leaveId, 'approved');
    if (!updated) {
      res.status(404).json({ error: 'Leave not found, not pending, or not in this team' });
      return;
    }
    res.json({ leave: updated });
  }
);

router.post(
  '/teams/:teamId/leaves/:leaveId/reject',
  requirePermission('leaves:reject'),
  async (req: Request, res: Response): Promise<void> => {
    const { teamId, leaveId } = req.params;
    const updated = await decideTeamLeave(teamId, leaveId, 'rejected');
    if (!updated) {
      res.status(404).json({ error: 'Leave not found, not pending, or not in this team' });
      return;
    }
    res.json({ leave: updated });
  }
);

export default router;
