import { Response, NextFunction } from 'express';
import type { UserRole } from '../types';
import type { AuthRequest } from './auth.middleware';

export function requireRole(allowedRole: UserRole) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!req.user.is_active) {
      res.status(403).json({ error: 'Account is deactivated' });
      return;
    }
    if (req.user.role !== allowedRole) {
      res.status(403).json({ error: 'Forbidden: insufficient role' });
      return;
    }
    next();
  };
}

export function requireAnyRole(allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!req.user.is_active) {
      res.status(403).json({ error: 'Account is deactivated' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'Forbidden: insufficient role' });
      return;
    }
    next();
  };
}
