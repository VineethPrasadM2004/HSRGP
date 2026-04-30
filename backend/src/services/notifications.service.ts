import { dbPool } from '../db';
import { redis } from '../redis';
import type { UserRole } from '../types';
import { createReportJob } from './report-jobs.service';
import type { EntityType, ReportMode } from '../types';

export type NotificationSeverity = 'info' | 'success' | 'warning' | 'critical';

export interface NotificationRow {
  id: string;
  created_by: string | null;
  title: string;
  body: string;
  severity: NotificationSeverity;
  created_at: string;
  expires_at: string | null;
  metadata: unknown;
}

export interface NotificationWithRead extends NotificationRow {
  read_at: string | null;
  targets: Array<'hr' | 'finance' | 'sde'>;
}

type NotificationRealtimeEvent = {
  type: 'notification:new';
  id: string;
  title: string;
  body: string;
  severity: NotificationSeverity;
  createdAt: string;
  expiresAt: string | null;
  metadata: unknown;
  targets: Array<'hr' | 'finance' | 'sde'>;
  targetUserIds: string[];
};

async function publishNotificationEvent(event: NotificationRealtimeEvent): Promise<void> {
  // Best-effort realtime update; failure must not block the HTTP request.
  try {
    await redis.publish('notification:events', JSON.stringify(event));
  } catch {
    // ignore publish failures
  }
}

function assertRoleTarget(role: string): role is 'hr' | 'finance' | 'sde' {
  return role === 'hr' || role === 'finance' || role === 'sde';
}

export async function createNotification(input: {
  createdBy: string;
  title: string;
  body: string;
  severity?: NotificationSeverity;
  targets?: Array<'hr' | 'finance' | 'sde'>;
  targetUserIds?: string[];
  expiresAt?: string | null;
  metadata?: unknown;
}): Promise<{ id: string }> {
  const title = input.title.trim();
  const body = input.body.trim();
  const severity: NotificationSeverity = input.severity ?? 'info';
  const targets = Array.from(new Set(input.targets ?? [])).filter(assertRoleTarget);
  const userIds = Array.from(new Set((input.targetUserIds ?? []).filter(Boolean)));

  if (!title) throw new Error('title is required');
  if (!body) throw new Error('body is required');
  if (!targets.length && !userIds.length) {
    throw new Error('targets or targetUserIds must be provided');
  }

  const client = await dbPool.connect();
  try {
    await client.query('BEGIN');
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO notifications (id, created_by, title, body, severity, expires_at, metadata)
       VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, $6::jsonb)
       RETURNING id`,
      [
        input.createdBy,
        title,
        body,
        severity,
        input.expiresAt ?? null,
        JSON.stringify(input.metadata ?? {}),
      ]
    );
    const id = inserted.rows[0]?.id;
    if (!id) throw new Error('Failed to create notification');

    for (const role of targets) {
      await client.query(
        `INSERT INTO notification_targets (id, notification_id, role)
         VALUES (uuid_generate_v4(), $1, $2)`,
        [id, role]
      );
    }
    for (const userId of userIds) {
      await client.query(
        `INSERT INTO notification_targets (id, notification_id, user_id)
         VALUES (uuid_generate_v4(), $1, $2)`,
        [id, userId]
      );
    }

    await client.query('COMMIT');
    void publishNotificationEvent({
      type: 'notification:new',
      id,
      title,
      body,
      severity,
      createdAt: new Date().toISOString(),
      expiresAt: input.expiresAt ?? null,
      metadata: input.metadata ?? {},
      targets,
      targetUserIds: userIds,
    });
    return { id };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function listSentNotifications(limit = 100): Promise<NotificationWithRead[]> {
  const result = await dbPool.query<{
    id: string;
    created_by: string | null;
    title: string;
    body: string;
    severity: NotificationSeverity;
    created_at: Date;
    expires_at: Date | null;
    metadata: unknown;
    targets: string[];
  }>(
    `SELECT n.id, n.created_by, n.title, n.body, n.severity, n.created_at, n.expires_at, n.metadata,
            COALESCE(array_agg(nt.role ORDER BY nt.role) FILTER (WHERE nt.role IS NOT NULL), '{}'::text[]) AS targets
     FROM notifications n
     LEFT JOIN notification_targets nt ON nt.notification_id = n.id
     GROUP BY n.id
     ORDER BY n.created_at DESC
     LIMIT $1`,
    [limit]
  );

  return result.rows.map((r) => ({
    id: r.id,
    created_by: r.created_by,
    title: r.title,
    body: r.body,
    severity: r.severity,
    created_at: r.created_at.toISOString(),
    expires_at: r.expires_at ? r.expires_at.toISOString() : null,
    metadata: r.metadata,
    read_at: null,
    targets: (r.targets ?? []).filter(assertRoleTarget),
  }));
}

export async function listMyNotifications(userId: string, role: UserRole, limit = 50): Promise<NotificationWithRead[]> {
  // Admin does not receive admin role notifications; still allow explicit user-target notifications.
  const roleTarget = assertRoleTarget(role) ? role : null;

  const result = await dbPool.query<{
    id: string;
    created_by: string | null;
    title: string;
    body: string;
    severity: NotificationSeverity;
    created_at: Date;
    expires_at: Date | null;
    metadata: unknown;
    read_at: Date | null;
    targets: string[];
  }>(
    `SELECT n.id, n.created_by, n.title, n.body, n.severity, n.created_at, n.expires_at, n.metadata,
            nr.read_at,
            COALESCE(array_agg(nt.role ORDER BY nt.role) FILTER (WHERE nt.role IS NOT NULL), '{}'::text[]) AS targets
     FROM notifications n
     JOIN notification_targets nt
       ON nt.notification_id = n.id
      AND (
        ($2::text IS NOT NULL AND nt.role = $2) OR
        (nt.user_id = $1)
      )
     LEFT JOIN notification_reads nr ON nr.notification_id = n.id AND nr.user_id = $1
     WHERE (n.expires_at IS NULL OR n.expires_at > NOW())
     GROUP BY n.id, nr.read_at
     ORDER BY n.created_at DESC
     LIMIT $3`,
    [userId, roleTarget, limit]
  );

  return result.rows.map((r) => ({
    id: r.id,
    created_by: r.created_by,
    title: r.title,
    body: r.body,
    severity: r.severity,
    created_at: r.created_at.toISOString(),
    expires_at: r.expires_at ? r.expires_at.toISOString() : null,
    metadata: r.metadata,
    read_at: r.read_at ? r.read_at.toISOString() : null,
    targets: (r.targets ?? []).filter(assertRoleTarget),
  }));
}

export async function markNotificationRead(userId: string, notificationId: string): Promise<void> {
  await dbPool.query(
    `INSERT INTO notification_reads (id, notification_id, user_id, read_at)
     VALUES (uuid_generate_v4(), $1, $2, NOW())
     ON CONFLICT (notification_id, user_id) DO UPDATE SET read_at = EXCLUDED.read_at`,
    [notificationId, userId]
  );
}

export async function createRoleReportAndNotify(input: {
  createdBy: string;
  targetRoles?: Array<'hr' | 'finance' | 'sde'>;
  targetUserId?: string | null;
  templateId: string;
  entityType: EntityType;
  entityId: string;
  reportMode: ReportMode;
  reportPeriod?: string | null;
  dataLastModified?: string | null;
}): Promise<{ jobId: string; notificationId: string }> {
  // 1) Create report job (requested by admin) and publish to worker
  const job = await createReportJob({
    templateId: input.templateId,
    entityType: input.entityType,
    entityId: input.entityId,
    reportMode: input.reportMode,
    reportPeriod: input.reportPeriod ?? null,
    dataLastModified: input.dataLastModified ?? new Date().toISOString(),
    requestedBy: input.createdBy,
  });

  // 2) Attach audience role (so the recipient role can see it in their future "Reports" tab)
  const roles = Array.from(new Set(input.targetRoles ?? [])).filter(assertRoleTarget);
  let finalRoles = roles;
  let targetUserIds: string[] = [];

  if (input.targetUserId) {
    targetUserIds = [input.targetUserId];
    const roleRes = await dbPool.query<{ role: string }>(
      `SELECT r.name AS role
       FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       WHERE u.id = $1
       LIMIT 1`,
      [input.targetUserId]
    );
    const r = roleRes.rows[0]?.role;
    if (!r || !assertRoleTarget(r)) {
      throw new Error('targetUserId must belong to hr, finance, or sde');
    }
    finalRoles = [r];
  }

  if (!finalRoles.length) {
    throw new Error('targetRoles or targetUserId must be provided');
  }

  for (const role of finalRoles) {
    await dbPool.query(
      `INSERT INTO report_job_audience_roles (id, job_id, role)
       VALUES (uuid_generate_v4(), $1, $2)
       ON CONFLICT (job_id, role) DO NOTHING`,
      [job.id, role]
    );
  }

  // 3) Create an in-app notification pointing to the report job
  const notif = await createNotification({
    createdBy: input.createdBy,
    title: 'New report generated',
    body: 'A new report has been generated for your role. Open the Reports section to download it.',
    severity: 'info',
    targets: input.targetUserId ? [] : finalRoles,
    targetUserIds,
    metadata: {
      kind: 'report',
      jobId: job.id,
      templateId: input.templateId,
      entityType: input.entityType,
      entityId: input.entityId,
      reportMode: input.reportMode,
      reportPeriod: input.reportPeriod ?? null,
    },
  });

  return { jobId: job.id, notificationId: notif.id };
}

