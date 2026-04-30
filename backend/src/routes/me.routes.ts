import { Router, Request, Response } from 'express';
import type { AuthRequest } from '../auth/auth.middleware';
import { authenticate } from '../auth/auth.middleware';
import { loadPermissions, requirePermission } from '../auth/permissions.middleware';
import {
  getEmployeeByUserId,
  updateProfile,
  getMyReportJobs,
  deleteMyReportJob,
  getMyLeaves,
  createLeave,
  getMySalaryCurrent,
  getMySalaryHistory,
  getMeProfileOverview,
  getMeMetrics,
} from '../services/me.service';
import { updateUserAvatar, updateMeProfile, getMeProfile, changePassword } from '../services/auth.service';
import { listDevices, revokeDevice } from '../services/devices.service';
import { listLoginHistory } from '../services/login-audit.service';
import { getUserPermissions } from '../services/permissions.service';
import { uploadAvatar, presignDownloadUrl } from '../storage/s3';

const router = Router();

router.use(authenticate, loadPermissions);

router.post('/avatar', async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user!.id;
  const { image } = req.body as { image?: string };
  if (!image || typeof image !== 'string') {
    res.status(400).json({ error: 'Missing image (data URL or base64)' });
    return;
  }
  let buffer: Buffer;
  let contentType = 'image/jpeg';
  if (image.startsWith('data:')) {
    const match = image.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      res.status(400).json({ error: 'Invalid data URL format' });
      return;
    }
    contentType = match[1].trim();
    const b64 = match[2];
    buffer = Buffer.from(b64, 'base64');
  } else {
    buffer = Buffer.from(image, 'base64');
  }
  if (buffer.length > 5 * 1024 * 1024) {
    res.status(400).json({ error: 'Image too large (max 5MB)' });
    return;
  }
  try {
    const s3Url = await uploadAvatar({ userId, body: buffer, contentType });
    await updateUserAvatar(userId, s3Url);
    const avatarUrl = await presignDownloadUrl({ s3Url, expiresInSeconds: 3600 });
    res.json({ avatar_url: s3Url, avatarUrl: avatarUrl ?? undefined });
  } catch (err) {
    res.status(500).json({ error: 'Failed to upload avatar' });
  }
});

router.get('/account', async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user!.id;
  const profile = await getMeProfile(userId);
  if (!profile) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  let avatarUrl: string | null = null;
  if (profile.avatar_url != null) {
    try {
      avatarUrl = await presignDownloadUrl({ s3Url: profile.avatar_url, expiresInSeconds: 3600 });
    } catch {
      // S3/LocalStack may be unavailable; still return profile without avatar URL
    }
  }
  res.json({
    user: {
      id: profile.id,
      email: profile.email,
      role: profile.role,
      display_name: profile.display_name,
      last_active_at: profile.last_active_at,
      avatar_url: profile.avatar_url,
      avatarUrl: avatarUrl ?? undefined,
      created_at: profile.created_at,
      is_active: profile.is_active,
    },
  });
});

router.patch('/account', async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user!.id;
  const { display_name, email } = req.body as { display_name?: string | null; email?: string };
  const profile = await updateMeProfile(userId, { display_name, email });
  if (!profile) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  let avatarUrl: string | null = null;
  if (profile.avatar_url != null) {
    try {
      avatarUrl = await presignDownloadUrl({ s3Url: profile.avatar_url, expiresInSeconds: 3600 });
    } catch {
      // S3/LocalStack may be unavailable
    }
  }
  res.json({
    user: {
      ...profile,
      avatarUrl: avatarUrl ?? undefined,
    },
  });
});

router.post('/change-password', async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user!.id;
  const { current_password, new_password } = req.body as {
    current_password?: string;
    new_password?: string;
  };
  if (!current_password || !new_password) {
    res.status(400).json({ error: 'current_password and new_password are required' });
    return;
  }
  const result = await changePassword(userId, current_password, new_password);
  if (!result.ok) {
    res.status(400).json({ error: result.error ?? 'Failed to change password' });
    return;
  }
  res.json({ message: 'Password updated' });
});

router.get('/devices', async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user!.id;
  const devices = await listDevices(userId);
  res.json({ devices });
});

router.post('/devices/:id/logout', async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user!.id;
  const deviceRowId = req.params.id;
  const revoked = await revokeDevice(userId, deviceRowId);
  if (!revoked) {
    res.status(404).json({ error: 'Device not found or already revoked' });
    return;
  }
  res.json({ message: 'Device logged out' });
});

router.get('/login-history', async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user!.id;
  const limit = req.query.limit !== undefined ? Number(req.query.limit) : 20;
  const history = await listLoginHistory(userId, limit);
  res.json({ history });
});

router.get('/permissions', async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user!.id;
  const permissions = await getUserPermissions(userId);
  res.json({ permissions });
});

router.get(
  '/profile',
  requirePermission('profile:view_self'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const profile = await getEmployeeByUserId(userId);
    if (!profile) {
      res.status(404).json({ error: 'Profile not found. You may not have an employee record.' });
      return;
    }
    res.json({ profile });
  }
);

/** Full profile dashboard: employment, bank (masked), salary snapshot, performance, leaves, attendance. */
router.get(
  '/profile/overview',
  requirePermission('profile:view_self'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const overview = await getMeProfileOverview(userId);
    if (!overview) {
      res.status(404).json({ error: 'Profile not found. You may not have an employee record.' });
      return;
    }
    res.json({ overview });
  }
);

router.get(
  '/metrics',
  requirePermission('profile:view_self'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const metrics = await getMeMetrics(userId);
    if (!metrics) {
      res.status(404).json({ error: 'Profile not found. You may not have an employee record.' });
      return;
    }
    res.json({ metrics });
  }
);

router.put(
  '/profile',
  requirePermission('profile:update_self'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const { first_name, last_name, phone } = req.body as {
      first_name?: string;
      last_name?: string;
      phone?: string;
    };
    const profile = await updateProfile(userId, { first_name, last_name, phone });
    if (!profile) {
      res.status(404).json({ error: 'Profile not found' });
      return;
    }
    res.json({ profile });
  }
);

router.get(
  '/reports',
  requirePermission('reports:view'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const offset = req.query.offset !== undefined ? Number(req.query.offset) : undefined;
    const reports = await getMyReportJobs(userId, { limit, offset });
    res.json({ reports });
  }
);

router.delete(
  '/reports/:id',
  requirePermission('reports:view'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const id = req.params.id;
    const ok = await deleteMyReportJob(userId, id);
    if (!ok) {
      res.status(404).json({ error: 'Report job not found' });
      return;
    }
    res.json({ message: 'Deleted' });
  }
);

router.get(
  '/leaves',
  requirePermission('leaves:view'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const offset = req.query.offset !== undefined ? Number(req.query.offset) : undefined;
    const leaves = await getMyLeaves(userId, { limit, offset });
    res.json({ leaves });
  }
);

router.post(
  '/leaves',
  requirePermission('leaves:create'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const { leave_type, start_date, end_date, leave_days } = req.body as {
      leave_type?: string;
      start_date?: string;
      end_date?: string;
      leave_days?: number;
    };
    if (!leave_type || !start_date || !end_date) {
      res.status(400).json({
        error: 'Missing required fields',
        required: ['leave_type', 'start_date', 'end_date'],
      });
      return;
    }
    const leave = await createLeave(userId, {
      leave_type,
      start_date,
      end_date,
      leave_days,
    });
    if (!leave) {
      res.status(404).json({ error: 'Profile not found. You must have an employee record to submit leave.' });
      return;
    }
    res.status(201).json({ leave });
  }
);

router.get(
  '/attendance',
  requirePermission('attendance:view_self'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const offset = req.query.offset !== undefined ? Number(req.query.offset) : undefined;
    const leaves = await getMyLeaves(userId, { limit, offset });
    res.json({ attendance: leaves });
  }
);

router.get(
  '/salary',
  requirePermission('salary:view'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const asOfDate = typeof req.query.asOfDate === 'string' ? req.query.asOfDate : undefined;
    const salary = await getMySalaryCurrent(userId, asOfDate);
    if (!salary) {
      res.status(404).json({ error: 'Salary not found' });
      return;
    }
    res.json({ salary });
  }
);

router.get(
  '/salary/history',
  requirePermission('salary:history_view'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const offset = req.query.offset !== undefined ? Number(req.query.offset) : undefined;
    const history = await getMySalaryHistory(userId, { limit, offset });
    res.json({ history });
  }
);

export default router;
