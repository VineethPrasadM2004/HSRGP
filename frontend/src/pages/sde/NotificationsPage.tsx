import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCircle2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { listMyNotifications, markMyNotificationRead, type MyNotification } from "@/lib/api";
import { useNotificationsRealtime } from "@/contexts/NotificationsRealtimeContext";
import AdminPageFrame from "@/components/admin/AdminPageFrame";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export default function SdeNotificationsPage() {
  const { token } = useAuth();
  const qc = useQueryClient();
  const rt = useNotificationsRealtime();

  const { data, isLoading, error } = useQuery({
    queryKey: ["me", "notifications"],
    queryFn: () => listMyNotifications(token, { limit: 100 }),
    enabled: !!token,
  });

  const notifications = data?.notifications ?? [];
  const unreadCount = useMemo(() => notifications.filter((n) => !n.read_at).length, [notifications]);

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      // Prefer WS, fall back to HTTP.
      if (rt.isConnected) {
        rt.markRead(id);
        return;
      }
      await markMyNotificationRead(token, id);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["me", "notifications"] });
    },
  });

  return (
    <AdminPageFrame className="overflow-y-auto" containerClassName="pb-90 sm:pb-40">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-foreground">Notifications</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {unreadCount > 0 ? `${unreadCount} unread` : "All caught up."}
          </p>
        </div>
        <div className="shrink-0 rounded-md border border-border/80 p-2 text-muted-foreground">
          <Bell className="h-5 w-5" />
        </div>
      </div>

      <div className="mt-4">
        <Card className="border-border/80 shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Inbox</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {isLoading ? (
              <div className="px-1 py-8 text-sm text-muted-foreground">Loading…</div>
            ) : error ? (
              <div className="px-1 py-8 text-sm text-destructive">
                {(error as Error)?.message ?? "Failed to load notifications"}
              </div>
            ) : notifications.length === 0 ? (
              <div className="px-1 py-8 text-sm text-muted-foreground">No notifications.</div>
            ) : (
              <div className="divide-y divide-border/80 rounded-md border border-border/80 overflow-hidden">
                {notifications.map((n) => (
                  <NotificationRow
                    key={n.id}
                    n={n}
                    onMarkRead={() => markRead.mutate(n.id)}
                    markReadBusy={markRead.isPending}
                  />
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminPageFrame>
  );
}

function NotificationRow(props: {
  n: MyNotification;
  onMarkRead: () => void;
  markReadBusy: boolean;
}) {
  const n = props.n;
  const isUnread = !n.read_at;

  return (
    <div className={cn("px-3 py-3 text-sm", isUnread ? "bg-muted/30" : "bg-background")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={cn("font-medium truncate", isUnread && "text-foreground")}>{n.title}</span>
            <SeverityPill severity={n.severity} />
            {isUnread ? <span className="text-[11px] text-muted-foreground">Unread</span> : null}
          </div>
          <div className="text-muted-foreground mt-1 whitespace-pre-wrap break-words">{n.body}</div>
          <div className="mt-2 text-xs text-muted-foreground">
            {new Date(n.created_at).toLocaleString()}
          </div>
        </div>
        <div className="shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-9"
            disabled={!isUnread || props.markReadBusy}
            onClick={props.onMarkRead}
          >
            <CheckCircle2 className="h-4 w-4 mr-2" />
            Mark read
          </Button>
        </div>
      </div>
    </div>
  );
}

function SeverityPill(props: { severity: "info" | "success" | "warning" | "critical" }) {
  const cls =
    props.severity === "success"
      ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
      : props.severity === "warning"
        ? "bg-amber-500/10 text-amber-600 border-amber-500/20"
        : props.severity === "critical"
          ? "bg-destructive/10 text-destructive border-destructive/20"
          : "bg-sky-500/10 text-sky-600 border-sky-500/20";

  return (
    <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize", cls)}>
      {props.severity}
    </span>
  );
}

