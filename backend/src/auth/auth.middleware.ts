import { Request, Response, NextFunction } from 'express';
import { verifyToken } from './jwt';
import type { User } from '../types';
import { redis } from '../redis';
import { updateUserLastActive } from '../services/auth.service';

export interface AuthRequest extends Request {
  user?: User;
  permissions?: Set<string>;
}

async function touchLastActive(userId: string): Promise<void> {
  // Debounce DB writes: at most once per minute per user.
  // We prefer a slight delay in persistence over hammering Postgres on every API call.
  const key = `auth:lastActiveTouch:${userId}`;
  const ttlSeconds = 60;

  const setRes = await redis.set(key, '1', 'EX', ttlSeconds, 'NX');
  if (setRes !== 'OK') return;
  await updateUserLastActive(userId);
}

export function authenticate(req: AuthRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid Authorization header' });
    return;
  }

  const token = authHeader.slice(7);
  try {
    const payload = verifyToken(token);
    req.user = {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
      is_active: true,
    };
    void touchLastActive(payload.sub).catch(() => {
      // Non-blocking: last_active_at is best-effort and should never fail the request.
    });
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}
