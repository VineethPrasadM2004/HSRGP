import http from 'http';
import WebSocket, { WebSocketServer } from 'ws';
import Redis from 'ioredis';
import { verifyToken } from '../auth/jwt';
import { config } from '../config';
import type { UserRole } from '../types';
import { listMyNotifications, markNotificationRead } from '../services/notifications.service';

type Client = {
  socket: WebSocket;
  userId: string;
  role: UserRole;
};

const JOB_SUBSCRIPTIONS = new Map<string, Set<Client>>(); // jobId -> clients
const USER_CONNECTIONS = new Map<string, Set<Client>>(); // userId -> clients
const ROLE_CONNECTIONS = new Map<'hr' | 'finance' | 'sde', Set<Client>>(); // role -> clients

const redisSubscriber = new Redis(config.redis.url);

async function startRedisListener() {
  await redisSubscriber.subscribe('report:events', 'notification:events');
  redisSubscriber.on('message', (channel, message) => {
    try {
      if (channel === 'report:events') {
        const event = JSON.parse(message) as {
          jobId: string;
          status: string;
          timestamp: string;
          fileUrl?: string | null;
          errorMessage?: string | null;
          file?: { url: string; format: string; size: number } | null;
        };
        const clients = JOB_SUBSCRIPTIONS.get(event.jobId);
        if (!clients) return;

        const payload = JSON.stringify({
          type: 'report:update',
          jobId: event.jobId,
          status: event.status,
          fileUrl: event.fileUrl ?? null,
          file: event.file ?? null,
          errorMessage: event.errorMessage ?? null,
          timestamp: event.timestamp,
        });

        for (const client of clients) {
          if (client.socket.readyState === WebSocket.OPEN) {
            client.socket.send(payload);
          }
        }
        return;
      }

      if (channel === 'notification:events') {
        const event = JSON.parse(message) as {
          type: 'notification:new';
          id: string;
          title: string;
          body: string;
          severity: string;
          createdAt: string;
          expiresAt: string | null;
          metadata: unknown;
          targets: Array<'hr' | 'finance' | 'sde'>;
          targetUserIds: string[];
        };

        const delivered = new Set<Client>();

        for (const userId of event.targetUserIds ?? []) {
          const set = USER_CONNECTIONS.get(userId);
          if (!set) continue;
          for (const client of set) delivered.add(client);
        }

        for (const role of event.targets ?? []) {
          const set = ROLE_CONNECTIONS.get(role);
          if (!set) continue;
          for (const client of set) delivered.add(client);
        }

        if (delivered.size === 0) return;
        const payload = JSON.stringify({ ...event });
        for (const client of delivered) {
          if (client.socket.readyState === WebSocket.OPEN) {
            client.socket.send(payload);
          }
        }
      }
    } catch {
      // ignore malformed events
    }
  });
}

export function initWebSocketServer(server: http.Server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  void startRedisListener();

  wss.on('connection', (socket, req) => {
    const url = req.url ?? '';
    const params = new URLSearchParams(url.split('?')[1] ?? '');
    const token = params.get('token');

    if (!token) {
      socket.close(4401, 'Missing token');
      return;
    }

    let userId: string;
    let role: UserRole;
    try {
      const payload = verifyToken(token);
      userId = payload.sub;
      role = payload.role;
    } catch {
      socket.close(4401, 'Invalid token');
      return;
    }

    const client: Client = { socket, userId, role };

    // Register for direct-to-user notifications, plus role-scoped notifications.
    {
      let set = USER_CONNECTIONS.get(userId);
      if (!set) {
        set = new Set();
        USER_CONNECTIONS.set(userId, set);
      }
      set.add(client);

      if (role === 'hr' || role === 'finance' || role === 'sde') {
        let rset = ROLE_CONNECTIONS.get(role);
        if (!rset) {
          rset = new Set();
          ROLE_CONNECTIONS.set(role, rset);
        }
        rset.add(client);
      }
    }

    // Notification sync on connect: push latest notifications immediately over WS,
    // so UIs don't need to poll to populate badges/inbox.
    void (async () => {
      try {
        const notifications = await listMyNotifications(userId, role, 50);
        const payload = JSON.stringify({ type: 'notification:sync', notifications });
        if (socket.readyState === WebSocket.OPEN) socket.send(payload);
      } catch {
        // ignore sync errors (UI can fall back to HTTP)
      }
    })();

    socket.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString()) as { type: string; jobId?: string; notificationId?: string };
        if (msg.type === 'subscribe' && msg.jobId) {
          let set = JOB_SUBSCRIPTIONS.get(msg.jobId);
          if (!set) {
            set = new Set();
            JOB_SUBSCRIPTIONS.set(msg.jobId, set);
          }
          set.add(client);
        } else if (msg.type === 'unsubscribe' && msg.jobId) {
          const set = JOB_SUBSCRIPTIONS.get(msg.jobId);
          if (set) {
            set.delete(client);
            if (set.size === 0) JOB_SUBSCRIPTIONS.delete(msg.jobId);
          }
        } else if (msg.type === 'notification:mark_read' && msg.notificationId) {
          void (async () => {
            try {
              await markNotificationRead(userId, msg.notificationId!);
              const payload = JSON.stringify({
                type: 'notification:read',
                notificationId: msg.notificationId,
                readAt: new Date().toISOString(),
              });
              if (socket.readyState === WebSocket.OPEN) socket.send(payload);
            } catch {
              // ignore
            }
          })();
        }
      } catch {
        // ignore malformed messages
      }
    });

    socket.on('close', () => {
      const userSet = USER_CONNECTIONS.get(userId);
      if (userSet) {
        userSet.delete(client);
        if (userSet.size === 0) USER_CONNECTIONS.delete(userId);
      }
      if (role === 'hr' || role === 'finance' || role === 'sde') {
        const roleSet = ROLE_CONNECTIONS.get(role);
        if (roleSet) {
          roleSet.delete(client);
          if (roleSet.size === 0) ROLE_CONNECTIONS.delete(role);
        }
      }
      for (const [jobId, set] of JOB_SUBSCRIPTIONS.entries()) {
        set.delete(client);
        if (set.size === 0) JOB_SUBSCRIPTIONS.delete(jobId);
      }
    });
  });
}

