import { dbPool } from '../db';

export interface LoginAuditInput {
  userId: string;
  deviceId?: string | null;
  deviceType?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function recordLoginAudit(input: LoginAuditInput): Promise<void> {
  const { userId, deviceId, deviceType, ipAddress, userAgent } = input;
  await dbPool.query(
    `INSERT INTO user_login_audit (user_id, device_id, device_type, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, deviceId ?? null, deviceType ?? null, ipAddress ?? null, userAgent ?? null]
  );
}

export interface LoginHistoryRow {
  id: string;
  user_id: string;
  device_id: string | null;
  device_type: string | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export async function listLoginHistory(
  userId: string,
  limit = 20
): Promise<LoginHistoryRow[]> {
  const result = await dbPool.query<LoginHistoryRow>(
    `SELECT id, user_id, device_id, device_type, ip_address, user_agent, created_at
     FROM user_login_audit
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [userId, limit]
  );
  return result.rows;
}

/** Timestamp of the user's most recent successful login (from user_login_audit). */
export async function getLastLoginAt(userId: string): Promise<string | null> {
  const result = await dbPool.query<{ created_at: string }>(
    `SELECT created_at FROM user_login_audit WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [userId]
  );
  return result.rows[0]?.created_at ?? null;
}

