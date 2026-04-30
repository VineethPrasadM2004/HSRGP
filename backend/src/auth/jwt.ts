import jwt from 'jsonwebtoken';
import { config } from '../config';
import type { JwtPayload, UserRole } from '../types';

export function signToken(payload: { id: string; email: string; role: UserRole }): string {
  return jwt.sign(
    {
      sub: payload.id,
      email: payload.email,
      role: payload.role,
    },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn }
  );
}

export function verifyToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, config.jwt.secret) as JwtPayload;
  return decoded;
}

/** Token for avatar image URL (no auth header needed for <img src>).
 *  We use a longer expiry so avatar URLs remain valid across typical sessions.
 */
export function signAvatarToken(userId: string): string {
  return jwt.sign(
    { sub: userId, purpose: 'avatar' },
    config.jwt.secret,
    { expiresIn: '30d' }
  );
}

export function verifyAvatarToken(token: string): string {
  const decoded = jwt.verify(token, config.jwt.secret) as { sub?: string; purpose?: string };
  if (decoded.purpose !== 'avatar' || !decoded.sub) throw new Error('Invalid avatar token');
  return decoded.sub;
}
