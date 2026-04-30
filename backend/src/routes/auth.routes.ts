import { Router, Request, Response } from 'express';
import {
  getUserByEmail,
  verifyPassword,
  toUser,
  updateUserLastActive,
  updateUserLastLogin,
  getMeProfile,
  updateMeProfile,
  updateUserAvatar,
} from '../services/auth.service';
import { signToken, signAvatarToken, verifyAvatarToken } from '../auth/jwt';
import { authenticate } from '../auth/auth.middleware';
import type { AuthRequest } from '../auth/auth.middleware';
import { recordLoginAudit } from '../services/login-audit.service';
import { upsertDevice } from '../services/devices.service';
import { uploadAvatar, getObjectBuffer } from '../storage/s3';
import { config } from '../config';
import { logger } from '../logger';

const router = Router();

/** Proxy URL for avatar so <img src> works without CORS (token in query). */
function buildAvatarProxyUrl(userId: string): string {
  return `${config.apiPublicUrl}/api/auth/avatar?t=${signAvatarToken(userId)}`;
}

/**
 * Send timestamp as ISO UTC so the frontend can show it in the user's local time.
 * Postgres TIMESTAMP (no TZ) is stored in DB server time (Docker = UTC). node-pg
 * returns it as a plain string (e.g. "2026-03-12 07:31:50.139"). JS parses that as
 * local time, which is wrong — we must treat DB timestamps as UTC by appending "Z".
 */
function toISOUTC(value: string | Date | null | undefined): string | null {
  if (value == null) return null;
  let date: Date;
  if (value instanceof Date) {
    date = value;
  } else {
    const s = String(value).trim();
    const hasTz = /[Zz]$|[+-]\d{2}:?\d{2}$/.test(s);
    const normalized = s.includes(' ') ? s.replace(' ', 'T') : s;
    const asUtc = hasTz ? s : normalized + (normalized.includes('.') ? 'Z' : '.000Z');
    date = new Date(asUtc);
  }
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

// Avatar image proxy – no auth; token in query so <img src> works from frontend
router.get('/avatar', async (req: Request, res: Response): Promise<void> => {
  const t = req.query.t as string | undefined;
  if (!t) {
    res.status(400).json({ error: 'Missing token' });
    return;
  }
  let userId: string;
  try {
    userId = verifyAvatarToken(t);
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
    return;
  }
  const profile = await getMeProfile(userId);
  if (!profile?.avatar_url) {
    res.status(404).send();
    return;
  }
  let obj: { body: Buffer; contentType: string } | null = null;
  try {
    obj = await getObjectBuffer(profile.avatar_url);
  } catch (err) {
    // NoSuchKey or other S3 errors – object missing or bucket reset; return 404
    res.status(404).send();
    return;
  }
  if (!obj) {
    res.status(404).send();
    return;
  }
  res.setHeader('Content-Type', obj.contentType);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.send(obj.body);
});

// Login is POST only; GET returns 405 so the error is clear
router.get('/login', (_req: Request, res: Response): void => {
  res.setHeader('Allow', 'POST');
  res.status(405).json({ error: 'Method not allowed. Use POST to log in.' });
});

function toDbErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    const agg = err as Error & { errors?: unknown[]; cause?: unknown };
    if (agg.errors?.length) return (agg.errors[0] as Error)?.message ?? err.message;
    if (agg.cause instanceof Error) return agg.cause.message;
    return err.message;
  }
  return String(err);
}

router.post('/login', async (req: Request, res: Response): Promise<void> => {
  const { email, password, deviceId, deviceName } = req.body as {
    email?: string;
    password?: string;
    deviceId?: string;
    deviceName?: string;
  };
  // deviceName (e.g. "Chrome - MacBook") stored in audit as device_type for display
  const deviceType = typeof deviceName === 'string' ? deviceName : undefined;
  if (!email || typeof email !== 'string' || !password || typeof password !== 'string') {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }

  let userRow;
  try {
    userRow = await getUserByEmail(email);
  } catch (err) {
    const msg = toDbErrorMessage(err);
    logger.error('Database error during login', { err: msg, email });
    res.status(503).json({ error: 'Service temporarily unavailable. Check that Postgres is running and backend .env PGHOST/PGPORT match the DB (e.g. PGPORT=5433 for Docker).', details: msg });
    return;
  }

  if (!userRow) {
    logger.warn('Login failed: user not found', { email });
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  if (!userRow.is_active) {
    logger.warn('Login blocked: user deactivated', { userId: userRow.id, email: userRow.email });
    res.status(403).json({ error: 'Account is deactivated' });
    return;
  }

  const valid = await verifyPassword(password, userRow.password_hash);
  if (!valid) {
    logger.warn('Login failed: bad password', { userId: userRow.id, email: userRow.email });
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const user = toUser(userRow);
  const token = signToken({ id: user.id, email: user.email, role: user.role });

  await updateUserLastActive(user.id);
  await updateUserLastLogin(user.id);

  const ip =
    (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    null;
  const userAgent = (req.headers['user-agent'] as string | undefined) ?? null;

  const effectiveDeviceId = typeof deviceId === 'string' && deviceId.trim() ? deviceId.trim() : `web_${user.id.slice(0, 8)}_${Date.now()}`;
  recordLoginAudit({
    userId: user.id,
    deviceId: effectiveDeviceId,
    deviceType,
    ipAddress: ip,
    userAgent,
  }).catch((err) => {
    logger.error('Failed to record login audit', { err, userId: user.id });
  });
  upsertDevice({
    userId: user.id,
    deviceId: effectiveDeviceId,
    deviceName: deviceType ?? null,
    ipAddress: ip,
    userAgent,
  }).catch((err) => {
    logger.error('Failed to upsert device', { err, userId: user.id });
  });

  logger.info('User login success', { userId: user.id, email: user.email, role: user.role });

  const profile = await getMeProfile(user.id);
  const avatarUrl = profile?.avatar_url != null ? buildAvatarProxyUrl(user.id) : null;
  res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      display_name: profile?.display_name ?? null,
      last_active_at: toISOUTC(profile?.last_active_at ?? null) ?? null,
      last_login_at: toISOUTC(profile?.last_login_at ?? null) ?? null,
      avatar_url: profile?.avatar_url ?? null,
      avatarUrl: avatarUrl ?? undefined,
      created_at: profile?.created_at ?? null,
      is_active: profile?.is_active ?? true,
    },
  });
});

router.get('/me', authenticate, async (req: AuthRequest, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const profile = await getMeProfile(req.user.id);
  if (!profile) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const avatarUrl = profile.avatar_url != null ? buildAvatarProxyUrl(req.user.id) : null;
  res.json({
    user: {
      id: profile.id,
      email: profile.email,
      role: profile.role,
      display_name: profile.display_name,
      last_active_at: toISOUTC(profile.last_active_at) ?? null,
      last_login_at: toISOUTC(profile.last_login_at) ?? null,
      avatar_url: profile.avatar_url,
      avatarUrl: avatarUrl ?? undefined,
      created_at: profile.created_at,
      is_active: profile.is_active,
    },
  });
});

router.patch('/me', authenticate, async (req: AuthRequest, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const { display_name, email } = req.body as { display_name?: string | null; email?: string };
  const profile = await updateMeProfile(req.user.id, { display_name, email });
  if (!profile) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const avatarUrl = profile.avatar_url != null ? buildAvatarProxyUrl(req.user.id) : null;
  res.json({
    user: {
      ...profile,
      last_active_at: toISOUTC(profile.last_active_at) ?? null,
      last_login_at: toISOUTC(profile.last_login_at) ?? null,
      avatarUrl: avatarUrl ?? undefined,
    },
  });
});

router.post('/avatar', authenticate, async (req: AuthRequest, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const userId = req.user.id;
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
    res.json({ avatar_url: s3Url, avatarUrl: buildAvatarProxyUrl(userId) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to upload avatar' });
  }
});

export default router;
