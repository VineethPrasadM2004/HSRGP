import { dbPool } from '../db';
import { redis } from '../redis';

const PERM_CACHE_TTL_SECONDS = 60 * 10; // 10 minutes

function permsCacheKey(userId: string): string {
  return `auth:perms:${userId}`;
}

export async function getUserPermissions(userId: string): Promise<string[]> {
  const key = permsCacheKey(userId);

  // 1. Try Redis cache
  try {
    const cached = await redis.get(key);
    if (cached) {
      const parsed = JSON.parse(cached) as string[];
      return parsed;
    }
  } catch {
    // Ignore Redis errors; fall back to DB.
  }

  // 2. Load from DB
  const result = await dbPool.query<{ resource: string; action: string }>(
    `SELECT DISTINCT p.resource, p.action
     FROM user_roles ur
     JOIN roles r ON ur.role_id = r.id
     JOIN role_permissions rp ON rp.role_id = r.id
     JOIN permissions p ON p.id = rp.permission_id
     WHERE ur.user_id = $1`,
    [userId]
  );

  const perms = result.rows.map((row) => `${row.resource}:${row.action}`);

  // 3. Store back to Redis for future requests
  try {
    await redis.set(key, JSON.stringify(perms), 'EX', PERM_CACHE_TTL_SECONDS);
  } catch {
    // Best-effort cache; ignore failures.
  }

  return perms;
}

