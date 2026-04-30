import bcrypt from 'bcrypt';
import { dbPool } from '../db';
import type { User, UserRole } from '../types';

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  role: UserRole;
  is_active: boolean;
}

export async function getUserByEmail(email: string): Promise<UserRow | null> {
  const result = await dbPool.query<UserRow>(
    `SELECT id, email, password_hash, role, is_active
     FROM users
     WHERE email = $1`,
    [email.toLowerCase().trim()]
  );
  return result.rows[0] ?? null;
}

export async function verifyPassword(plainPassword: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plainPassword, hash);
}

export function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    is_active: row.is_active,
  };
}

export async function updateUserLastActive(userId: string): Promise<void> {
  await dbPool.query(
    `UPDATE users SET last_active_at = NOW(), updated_at = NOW() WHERE id = $1`,
    [userId]
  );
}

export async function updateUserLastLogin(userId: string): Promise<void> {
  await dbPool.query(
    `UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1`,
    [userId]
  );
}

export interface MeProfile {
  id: string;
  email: string;
  role: UserRole;
  display_name: string | null;
  last_active_at: string | null;
  last_login_at: string | null;
  avatar_url: string | null;
  created_at: string;
  is_active: boolean;
}

export async function getMeProfile(userId: string): Promise<MeProfile | null> {
  // Use AT TIME ZONE 'UTC' so Postgres returns timestamptz; node-pg then gives correct Date (no local-time misparse).
  // last_login_at is on users so it survives audit recycling.
  const result = await dbPool.query<
    Omit<MeProfile, 'last_login_at'> & { last_login_at: string | null }
  >(
    `SELECT u.id, u.email, u.role, u.display_name,
            (u.last_active_at AT TIME ZONE 'UTC') AS last_active_at,
            (u.last_login_at AT TIME ZONE 'UTC') AS last_login_at,
            u.avatar_url, u.created_at, u.is_active
     FROM users u
     WHERE u.id = $1`,
    [userId]
  );
  return result.rows[0] ?? null;
}

export async function updateUserAvatar(userId: string, avatarUrl: string): Promise<void> {
  await dbPool.query(
    `UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2`,
    [avatarUrl, userId]
  );
}

export async function updateMeProfile(
  userId: string,
  data: { display_name?: string | null; email?: string }
): Promise<MeProfile | null> {
  const updates: string[] = [];
  const values: unknown[] = [];
  let i = 1;
  if (data.display_name !== undefined) {
    updates.push(`display_name = $${i++}`);
    values.push(data.display_name);
  }
  if (data.email !== undefined) {
    updates.push(`email = $${i++}`);
    values.push(data.email.toLowerCase().trim());
  }
  if (updates.length === 0) return getMeProfile(userId);
  updates.push(`updated_at = NOW()`);
  values.push(userId);
  await dbPool.query(
    `UPDATE users SET ${updates.join(', ')} WHERE id = $${i}`,
    values
  );
  return getMeProfile(userId);
}

export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  const row = await dbPool.query<{ password_hash: string }>(
    'SELECT password_hash FROM users WHERE id = $1',
    [userId]
  );
  if (!row.rows[0]) return { ok: false, error: 'User not found' };
  const valid = await verifyPassword(currentPassword, row.rows[0].password_hash);
  if (!valid) return { ok: false, error: 'Current password is incorrect' };
  const hash = await bcrypt.hash(newPassword, 10);
  await dbPool.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [
    hash,
    userId,
  ]);
  return { ok: true };
}
