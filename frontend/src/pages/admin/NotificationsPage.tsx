import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Bell, Loader2, Send, RefreshCw, Check, ChevronsUpDown } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import {
  apiBaseUrl,
  listAdminEmployees,
  type EmployeeSummary,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";
// Sent notifications section intentionally removed (will move to dashboard later)
import { useToast } from "@/components/ui/use-toast";
import AdminPageFrame from "@/components/admin/AdminPageFrame";

type TargetRole = "hr" | "finance" | "sde";

type AdminNotification = {
  id: string;
  title: string;
  body: string;
  created_at: string;
  expires_at: string | null;
  targets: TargetRole[];
};

function formatTargets(targets: TargetRole[]): string {
  const order: TargetRole[] = ["hr", "finance", "sde"];
  const sorted = [...targets].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return sorted.map((t) => t.toUpperCase()).join(", ");
}

async function adminListNotifications(token: string | null | undefined, limit = 100): Promise<{ notifications: AdminNotification[] }> {
  const url = new URL(`${apiBaseUrl()}/admin/notifications`);
  url.searchParams.set("limit", String(limit));
  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error ?? "Failed to load notifications");
  return data;
}

async function adminSendNotification(
  token: string | null | undefined,
  body: { title: string; body: string; targets?: TargetRole[]; targetUserId?: string | null; metadata?: any }
): Promise<{ id: string }> {
  const res = await fetch(`${apiBaseUrl()}/admin/notifications`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error ?? "Failed to send notification");
  return data;
}

export default function AdminNotificationsPage() {
  const { token } = useAuth();
  const { toast } = useToast();

  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [targets, setTargets] = useState<TargetRole[]>(["sde"]);
  const [targetsOpen, setTargetsOpen] = useState(false);
  const [targetUserSearch, setTargetUserSearch] = useState<string>("");
  const [debouncedTargetUserSearch, setDebouncedTargetUserSearch] = useState<string>("");
  const [selectedTargetUser, setSelectedTargetUser] = useState<EmployeeSummary | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedTargetUserSearch(targetUserSearch), 300);
    return () => clearTimeout(t);
  }, [targetUserSearch]);

  const { data: targetUsersData, isLoading: targetUsersLoading } = useQuery({
    queryKey: ["admin", "employees", "notify-target", debouncedTargetUserSearch, targets],
    queryFn: () =>
      listAdminEmployees(token, {
        search: debouncedTargetUserSearch,
        roles: targets,
        limit: 20,
        offset: 0,
      }),
    enabled: !!token && debouncedTargetUserSearch.trim().length >= 2,
  });

  const { isFetching, refetch } = useQuery({
    queryKey: ["admin", "notifications", "sent"],
    queryFn: () => adminListNotifications(token, 100),
    enabled: false,
  });

  const sendMutation = useMutation({
    mutationFn: async () => {
      return adminSendNotification(token, {
        title,
        body: message,
        targets: selectedTargetUser?.user_id ? [] : targets,
        targetUserId: selectedTargetUser?.user_id ?? null,
        metadata: {},
      });
    },
    onSuccess: () => {
      toast({
        title: "Sent",
        description: selectedTargetUser?.user_id ? "Notification sent to the selected user." : "Notification sent to selected roles.",
      });
      setTitle("");
      setMessage("");
      setTargets(["sde"]);
      setSelectedTargetUser(null);
      setTargetUserSearch("");
      void refetch();
    },
    onError: (err: unknown) => {
      toast({
        title: "Send failed",
        description: err instanceof Error ? err.message : "Something went wrong.",
        variant: "destructive",
      });
    },
  });

  const disabledSend =
    !title.trim() || !message.trim() || (!selectedTargetUser?.user_id && targets.length === 0) || sendMutation.isPending;

  const targetLabel = useMemo(() => formatTargets(targets), [targets]);

  useEffect(() => {
    // Ensure we never include admin as a target (product requirement).
    setTargets((t) => t.filter((x) => x === "hr" || x === "finance" || x === "sde"));
  }, []);

  return (
    <AdminPageFrame containerClassName="p-3 sm:p-4">
      <div className="w-full max-w-5xl mx-auto space-y-4 sm:space-y-6 px-2 sm:px-0 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-foreground flex items-center gap-2">
            <Bell className="h-6 w-6 sm:h-7 sm:w-7 text-muted-foreground" />
            Notifications
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Send in-app notifications to HR, Finance, and SDE users.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start sm:self-auto min-h-10"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          {isFetching ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Refreshing
            </>
          ) : (
            <>
              <RefreshCw className="h-4 w-4 mr-2" />
              Refresh
            </>
          )}
        </Button>
      </div>

      <Card className="shadow-sm border-border/80">
        <CardHeader className="pb-3">
          <CardTitle className="text-base sm:text-lg flex items-center gap-2">
            <Send className="h-4 w-4 text-muted-foreground" />
            Compose
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 sm:space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1.5">Target roles</label>
              <Popover open={targetsOpen} onOpenChange={setTargetsOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={targetsOpen}
                    className="w-full justify-between min-h-10"
                  >
                    <span className={cn("truncate", targets.length === 0 && "text-muted-foreground")}>
                      {targets.length ? targetLabel : "Select roles"}
                    </span>
                    <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="p-0 w-[--radix-popover-trigger-width]">
                  <Command shouldFilter={false}>
                    <CommandInput placeholder="Type to filter (hr, finance, sde)..." />
                    <CommandList>
                      <CommandEmpty>No roles.</CommandEmpty>
                      <CommandGroup>
                        {(["hr", "finance", "sde"] as TargetRole[]).map((r) => {
                          const selected = targets.includes(r);
                          return (
                            <CommandItem
                              key={r}
                              value={r}
                              onSelect={() => {
                                setTargets((prev) => {
                                  const next = prev.includes(r)
                                    ? prev.filter((x) => x !== r)
                                    : [...prev, r];
                                  return next.length ? next : prev; // keep at least one
                                });
                              }}
                            >
                              <Check className={cn("mr-2 h-4 w-4", selected ? "opacity-100" : "opacity-0")} />
                              <span className="uppercase">{r}</span>
                            </CommandItem>
                          );
                        })}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              <p className="text-[11px] text-muted-foreground mt-1">
                {selectedTargetUser?.user_id ? "Sending to: selected user" : `Sending to: ${targetLabel}`}
              </p>
            </div>
          </div>

          <>
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1.5">Search user (optional)</label>
              <Input
                value={targetUserSearch}
                onChange={(e) => {
                  setTargetUserSearch(e.target.value);
                  if (!e.target.value.trim()) setSelectedTargetUser(null);
                }}
                placeholder="Search by name or code…"
              />
              {!!selectedTargetUser?.user_id && (
                <div className="mt-2 flex items-center justify-between gap-3 rounded-md border bg-card p-3 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium truncate">
                      {selectedTargetUser.first_name} {selectedTargetUser.last_name}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">
                      <span className="font-mono">{selectedTargetUser.employee_code}</span>
                    </div>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => setSelectedTargetUser(null)}>
                    Clear
                  </Button>
                </div>
              )}
              <div className="mt-2 rounded-md border bg-card max-h-52 overflow-auto">
                {!debouncedTargetUserSearch.trim() || debouncedTargetUserSearch.trim().length < 2 ? (
                  <div className="text-sm text-muted-foreground p-3" />
                ) : targetUsersLoading ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground p-3">
                    <Loader2 className="h-4 w-4 animate-spin" /> Searching…
                  </div>
                ) : (targetUsersData?.employees ?? []).length === 0 ? (
                  <div className="text-sm text-muted-foreground p-3">No users found.</div>
                ) : (
                  (targetUsersData?.employees ?? []).map((e: EmployeeSummary) => (
                    <button
                      key={e.id}
                      type="button"
                      className={`w-full text-left px-3 py-2 text-sm hover:bg-muted/50 ${
                        selectedTargetUser?.id === e.id ? "bg-muted/60" : ""
                      }`}
                      onClick={() => setSelectedTargetUser(e)}
                    >
                      <span className="font-mono text-xs text-muted-foreground mr-2">{e.employee_code}</span>
                      {e.first_name} {e.last_name}
                    </button>
                  ))
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1.5">Title</label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Short title…" />
            </div>

            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1.5">Message</label>
              <Textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write the notification content…"
                className="min-h-[110px]"
              />
            </div>

            <div className="flex items-center justify-end">
              <Button type="button" disabled={disabledSend} onClick={() => sendMutation.mutate()}>
                {sendMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Sending
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4 mr-2" />
                    Send
                  </>
                )}
              </Button>
            </div>
          </>
        </CardContent>
      </Card>
      </div>
    </AdminPageFrame>
  );
}

