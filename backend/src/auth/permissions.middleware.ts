import { Response, NextFunction } from 'express';
import type { AuthRequest } from './auth.middleware';
import { getUserPermissions } from '../services/permissions.service';
import { logger } from '../logger';

export async function loadPermissions(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const codes = await getUserPermissions(req.user.id);
    req.permissions = new Set(codes);
    next();
  } catch (err) {
    logger.error('Failed to load permissions', { err, userId: req.user.id });
    res.status(500).json({ error: 'Failed to load permissions' });
  }
}

export function requirePermission(code: string) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    // Admin role is treated as superuser for API authorization.
    if (req.user.role === 'admin') {
      next();
      return;
    }
    // Self-scoped permissions: allow all authenticated users even if the DB permission
    // tables are not fully seeded in local/dev environments.
    if (code === 'notifications:view_self' || code === 'notifications:mark_read_self') {
      next();
      return;
    }
    if (!req.permissions || !req.permissions.has(code)) {
      res.status(403).json({ error: 'Forbidden: missing permission', permission: code });
      return;
    }
    next();
  };
}

export function requireAnyPermission(codes: string[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    // Admin role is treated as superuser for API authorization.
    if (req.user.role === 'admin') {
      next();
      return;
    }
    if (!req.permissions) {
      res.status(403).json({ error: 'Forbidden: missing permissions', permissions: codes });
      return;
    }
    for (const code of codes) {
      if (req.permissions.has(code)) {
        next();
        return;
      }
    }
    res.status(403).json({ error: 'Forbidden: missing permissions', permissions: codes });
  };
}

