import { dbPool } from '../db';

export interface DeviceRow {
  id: string;
  user_id: string;
  device_id: string;
  device_name: string | null;
  ip_address: string | null;
  user_agent: string | null;
  last_active_at: string | null;
  created_at: string;
  revoked_at: string | null;
}

export async function listDevices(userId: string): Promise<DeviceRow[]> {
  const result = await dbPool.query<DeviceRow>(
    `SELECT id, user_id, device_id, device_name, ip_address, user_agent, last_active_at, created_at, revoked_at
     FROM devices
     WHERE user_id = $1 AND revoked_at IS NULL
     ORDER BY last_active_at DESC NULLS LAST`,
    [userId]
  );
  return result.rows;
}

export async function revokeDevice(userId: string, deviceId: string): Promise<boolean> {
  const result = await dbPool.query(
    `UPDATE devices SET revoked_at = NOW() WHERE user_id = $1 AND id = $2 AND revoked_at IS NULL`,
    [userId, deviceId]
  );
  return (result.rowCount ?? 0) > 0;
}

export async function upsertDevice(params: {
  userId: string;
  deviceId: string;
  deviceName?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<void> {
  const { userId, deviceId, deviceName, ipAddress, userAgent } = params;
  await dbPool.query(
    `INSERT INTO devices (user_id, device_id, device_name, ip_address, user_agent, last_active_at, revoked_at)
     VALUES ($1, $2, $3, $4, $5, NOW(), NULL)
     ON CONFLICT (user_id, device_id) DO UPDATE SET
       device_name = COALESCE(EXCLUDED.device_name, devices.device_name),
       ip_address = EXCLUDED.ip_address,
       user_agent = EXCLUDED.user_agent,
       last_active_at = NOW(),
       revoked_at = NULL`,
    [userId, deviceId, deviceName ?? null, ipAddress ?? null, userAgent ?? null]
  );
}
