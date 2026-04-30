import { createContext, useContext, useEffect, useMemo, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiBaseUrl, type MyNotification } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";

type NotificationsRealtimeApi = {
  markRead: (notificationId: string) => void;
  isConnected: boolean;
};

const Ctx = createContext<NotificationsRealtimeApi | null>(null);

export function NotificationsRealtimeProvider(props: { children: React.ReactNode }) {
  const { token } = useAuth();
  const qc = useQueryClient();
  const wsRef = useRef<WebSocket | null>(null);
  const connectedRef = useRef(false);

  useEffect(() => {
    if (!token) return;

    const base = apiBaseUrl().replace(/\/api\/?$/, "");
    const wsOrigin = base.replace(/^http:/, "ws:").replace(/^https:/, "wss:");
    const ws = new WebSocket(`${wsOrigin}/ws?token=${encodeURIComponent(token)}`);
    wsRef.current = ws;

    ws.onopen = () => {
      connectedRef.current = true;
    };
    ws.onclose = () => {
      connectedRef.current = false;
      wsRef.current = null;
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as any;

        if (msg?.type === "notification:sync" && Array.isArray(msg.notifications)) {
          qc.setQueryData(["me", "notifications"], { notifications: msg.notifications as MyNotification[] });
          return;
        }

        if (msg?.type === "notification:new" && msg.id) {
          // Push new notification into cache (best-effort).
          qc.setQueryData(["me", "notifications"], (prev: any) => {
            const existing: MyNotification[] = prev?.notifications ?? [];
            if (existing.some((n) => n.id === msg.id)) return prev;
            const n: MyNotification = {
              id: msg.id,
              created_by: msg.created_by ?? null,
              title: msg.title ?? "Notification",
              body: msg.body ?? "",
              severity: msg.severity ?? "info",
              created_at: msg.createdAt ?? new Date().toISOString(),
              expires_at: msg.expiresAt ?? null,
              metadata: msg.metadata ?? {},
              read_at: null,
              targets: msg.targets ?? [],
            };
            return { notifications: [n, ...existing] };
          });
          return;
        }

        if (msg?.type === "notification:read" && msg.notificationId) {
          qc.setQueryData(["me", "notifications"], (prev: any) => {
            const existing: MyNotification[] = prev?.notifications ?? [];
            const next = existing.map((n) =>
              n.id === msg.notificationId ? { ...n, read_at: msg.readAt ?? new Date().toISOString() } : n
            );
            return { notifications: next };
          });
        }
      } catch {
        // ignore
      }
    };

    return () => {
      ws.close();
    };
  }, [qc, token]);

  const value = useMemo<NotificationsRealtimeApi>(() => {
    return {
      isConnected: connectedRef.current,
      markRead: (notificationId: string) => {
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        ws.send(JSON.stringify({ type: "notification:mark_read", notificationId }));
      },
    };
  }, []);

  return <Ctx.Provider value={value}>{props.children}</Ctx.Provider>;
}

export function useNotificationsRealtime(): NotificationsRealtimeApi {
  const v = useContext(Ctx);
  if (!v) {
    return {
      isConnected: false,
      markRead: () => undefined,
    };
  }
  return v;
}

