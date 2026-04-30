import { useQuery } from "@tanstack/react-query";
import { FileText, Loader2, Clock, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import {
  listAdminReportJobs,
  downloadReportJobApi,
  deleteAdminReportJob,
  setAdminReportVisibility,
  type ReportJobSummary,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/use-toast";
import AdminPageFrame from "@/components/admin/AdminPageFrame";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Check, ChevronsUpDown } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";

export default function AdminReportsHistoryPage() {
  const { token } = useAuth();
  const { toast } = useToast();
  const [visibleOpenFor, setVisibleOpenFor] = useState<string | null>(null);
  const [visibleSelection, setVisibleSelection] = useState<Array<"hr" | "finance" | "sde">>([]);

  const handleDelete = async (id: string) => {
    try {
      await deleteAdminReportJob(token, id);
      void refetch();
    } catch (err) {
      toast({
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Could not delete job.",
        variant: "destructive",
      });
    }
  };

  const {
    data,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery<{ reports: ReportJobSummary[] }>({
    queryKey: ["admin", "reports", "history"],
    queryFn: () => listAdminReportJobs(token, { limit: 100 }),
    enabled: !!token,
  });

  const reports = data?.reports ?? [];

  const currentVisibleLabel = useMemo(() => {
    const order = ["hr", "finance", "sde"] as const;
    return [...visibleSelection].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((r) => r.toUpperCase()).join(", ");
  }, [visibleSelection]);

  const handleDownload = async (id: string) => {
    try {
      const { url } = await downloadReportJobApi(token, id);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err) {
      toast({
        title: "Download failed",
        description: err instanceof Error ? err.message : "Could not get download link.",
        variant: "destructive",
      });
    }
  };

  const applyVisibility = async (jobId: string) => {
    if (!visibleSelection.length) return;
    try {
      await setAdminReportVisibility(token, jobId, visibleSelection);
      toast({ title: "Updated", description: "Visibility updated for selected roles." });
      setVisibleOpenFor(null);
      setVisibleSelection([]);
      void refetch();
    } catch (err) {
      toast({
        title: "Update failed",
        description: err instanceof Error ? err.message : "Could not update visibility.",
        variant: "destructive",
      });
    }
  };

  function renderStatusBadge(status: ReportJobSummary["status"]) {
    const base = "text-xs px-2 py-0.5 rounded-full border";
    if (status === "done") {
      return (
        <span className={`${base} border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400`}>
          Done
        </span>
      );
    }
    if (status === "failed") {
      return (
        <span className={`${base} border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-400`}>
          Failed
        </span>
      );
    }
    if (status === "processing") {
      return (
        <span className={`${base} border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400`}>
          Processing
        </span>
      );
    }
    if (status === "waiting_dependencies") {
      return (
        <span className={`${base} border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400`}>
          Waiting
        </span>
      );
    }
    return (
      <span className={`${base} border-slate-500/40 bg-slate-500/5 text-slate-700 dark:text-slate-300`}>
        Queued
      </span>
    );
  }

  function formatCreatedAt(value: string): string {
    const d = new Date(value);
    return d.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return (
    <AdminPageFrame containerClassName="p-3 sm:p-4">
      <div className="w-full max-w-5xl mx-auto space-y-4 sm:space-y-6 px-2 sm:px-0 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-foreground flex items-center gap-2">
            <FileText className="h-6 w-6 sm:h-7 sm:w-7 text-muted-foreground" />
            Report history
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            View all queued report jobs and download completed Excel reports.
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
            "Refresh"
          )}
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base sm:text-lg flex items-center gap-2">
            <Clock className="h-4 w-4 text-muted-foreground" />
            Recent report jobs
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {error ? (
            <p className="text-sm text-destructive">
              {error instanceof Error ? error.message : "Failed to load reports."}
            </p>
          ) : isLoading && reports.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading reports…
            </div>
          ) : reports.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">No report jobs yet.</p>
          ) : (
            <>
              {/* Desktop / tablet table */}
              <div className="hidden md:block">
                <Table className="table-fixed w-full">
                  <TableHeader>
                    <TableRow className="bg-muted/60">
                      <TableHead className="w-[210px] font-semibold text-[11px] uppercase tracking-wide text-muted-foreground">
                        Job
                      </TableHead>
                      <TableHead className="w-[240px] font-semibold text-[11px] uppercase tracking-wide text-muted-foreground">
                        Template
                      </TableHead>
                      <TableHead className="w-[190px] font-semibold text-[11px] uppercase tracking-wide text-muted-foreground">
                        Entity
                      </TableHead>
                      <TableHead className="w-[90px] font-semibold text-[11px] uppercase tracking-wide text-muted-foreground">
                        Mode
                      </TableHead>
                      <TableHead className="w-[120px] font-semibold text-[11px] uppercase tracking-wide text-muted-foreground">
                        Status
                      </TableHead>
                      <TableHead className="w-[160px] font-semibold text-[11px] uppercase tracking-wide text-muted-foreground">
                        Created
                      </TableHead>
                      <TableHead className="w-[240px] font-semibold text-[11px] uppercase tracking-wide text-muted-foreground">
                        Visible
                      </TableHead>
                      <TableHead className="w-[110px] font-semibold text-[11px] uppercase tracking-wide text-muted-foreground text-right">
                        Download
                      </TableHead>
                      <TableHead className="w-[44px] font-semibold text-[11px] uppercase tracking-wide text-muted-foreground text-right" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {reports.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="align-top font-mono text-[11px] leading-5 break-all">
                          <span className="block line-clamp-2">{r.id}</span>
                        </TableCell>
                        <TableCell className="align-top text-xs leading-5 break-words">
                          <span className="block line-clamp-2">{r.template_name ?? r.template_id ?? "—"}</span>
                        </TableCell>
                        <TableCell className="align-top font-mono text-[11px] leading-5 break-all">
                          <span className="block line-clamp-2">{r.entity_type}:{r.entity_id}</span>
                        </TableCell>
                        <TableCell className="align-top text-xs leading-5 capitalize">
                          {r.report_mode}
                        </TableCell>
                        <TableCell className="align-top text-xs leading-5">
                          {renderStatusBadge(r.status)}
                        </TableCell>
                        <TableCell className="align-top text-xs leading-5 whitespace-nowrap">
                          {formatCreatedAt(r.created_at)}
                        </TableCell>
                        <TableCell className="align-top text-xs leading-5">
                          <div className="flex items-start gap-2">
                            <div className="flex flex-wrap gap-1 min-w-0 pt-0.5">
                              {(r.audience_roles ?? []).length ? (
                                (r.audience_roles ?? []).map((role) => (
                                  <Badge key={role} variant="secondary" className="text-[10px] px-2 py-0.5 uppercase">
                                    {role}
                                  </Badge>
                                ))
                              ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                              )}
                            </div>
                            <Popover
                              open={visibleOpenFor === r.id}
                              onOpenChange={(open) => {
                                setVisibleOpenFor(open ? r.id : null);
                                setVisibleSelection((r.audience_roles ?? []) as Array<"hr" | "finance" | "sde">);
                              }}
                            >
                              <PopoverTrigger asChild>
                                <Button type="button" variant="outline" size="sm" className="min-h-8 h-8 px-2 text-[11px] shrink-0">
                                  Set
                                  <ChevronsUpDown className="h-3.5 w-3.5 ml-2 opacity-60" />
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent className="p-0 w-64" align="end">
                                <div className="p-2 border-b">
                                  <div className="text-xs font-medium">Visible to roles</div>
                                  <div className="text-[11px] text-muted-foreground truncate">
                                    {currentVisibleLabel || "Select roles"}
                                  </div>
                                </div>
                                <Command shouldFilter={false}>
                                  <CommandInput placeholder="Filter roles…" />
                                  <CommandList>
                                    <CommandEmpty>No roles.</CommandEmpty>
                                    <CommandGroup>
                                      {(["hr", "finance", "sde"] as const).map((role) => {
                                        const selected = visibleSelection.includes(role);
                                        return (
                                          <CommandItem
                                            key={role}
                                            value={role}
                                            onSelect={() => {
                                              setVisibleSelection((prev) =>
                                                prev.includes(role) ? prev.filter((x) => x !== role) : [...prev, role]
                                              );
                                            }}
                                          >
                                            <Check className={cn("mr-2 h-4 w-4", selected ? "opacity-100" : "opacity-0")} />
                                            <span className="uppercase">{role}</span>
                                          </CommandItem>
                                        );
                                      })}
                                    </CommandGroup>
                                  </CommandList>
                                </Command>
                                <div className="p-2 border-t flex items-center justify-end gap-2">
                                  <Button type="button" variant="ghost" size="sm" onClick={() => setVisibleOpenFor(null)}>
                                    Cancel
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={!visibleSelection.length}
                                    onClick={() => void applyVisibility(r.id)}
                                  >
                                    Apply
                                  </Button>
                                </div>
                              </PopoverContent>
                            </Popover>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="min-h-8 h-8 text-[11px] px-2"
                            disabled={r.status !== "done"}
                            onClick={() => handleDownload(r.id)}
                          >
                            Download
                          </Button>
                        </TableCell>
                        <TableCell className="text-right align-top">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-destructive hover:text-destructive"
                            onClick={() => handleDelete(r.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile cards */}
              <div className="md:hidden space-y-3 pt-2">
                {reports.map((r) => (
                  <Card key={r.id} className="border-border/70 shadow-sm">
                    <CardContent className="p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-muted-foreground">Template</p>
                          <p className="text-sm font-semibold truncate">
                            {r.template_name ?? r.template_id ?? "—"}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          {renderStatusBadge(r.status)}
                          <p className="text-[11px] text-muted-foreground">
                            {formatCreatedAt(r.created_at)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span className="font-mono truncate">
                          {r.entity_type}:{r.entity_id}
                        </span>
                        <span className="capitalize">{r.report_mode}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1">
                          {(r.audience_roles ?? []).length ? (
                            (r.audience_roles ?? []).map((role) => (
                              <Badge key={role} variant="secondary" className="text-[10px] px-2 py-0.5 uppercase">
                                {role}
                              </Badge>
                            ))
                          ) : (
                            <span className="text-[11px] text-muted-foreground">Visible: —</span>
                          )}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="min-h-8 text-xs"
                          onClick={() => {
                            setVisibleOpenFor(r.id);
                            setVisibleSelection((r.audience_roles ?? []) as Array<"hr" | "finance" | "sde">);
                          }}
                        >
                          Set
                        </Button>
                      </div>
                      <div className="flex justify-end">
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="min-h-8 text-xs"
                            disabled={r.status !== "done"}
                            onClick={() => handleDownload(r.id)}
                          >
                            Download
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-destructive hover:text-destructive"
                            onClick={() => handleDelete(r.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
              <Popover open={!!visibleOpenFor && visibleOpenFor !== null && window.innerWidth < 768} onOpenChange={(open) => !open && setVisibleOpenFor(null)}>
                <PopoverContent className="p-0 w-72" align="center">
                  <div className="p-2 border-b">
                    <div className="text-xs font-medium">Visible to roles</div>
                    <div className="text-[11px] text-muted-foreground truncate">
                      {currentVisibleLabel || "Select roles"}
                    </div>
                  </div>
                  <Command shouldFilter={false}>
                    <CommandInput placeholder="Filter roles…" />
                    <CommandList>
                      <CommandEmpty>No roles.</CommandEmpty>
                      <CommandGroup>
                        {(["hr", "finance", "sde"] as const).map((role) => {
                          const selected = visibleSelection.includes(role);
                          return (
                            <CommandItem
                              key={role}
                              value={role}
                              onSelect={() => {
                                setVisibleSelection((prev) =>
                                  prev.includes(role) ? prev.filter((x) => x !== role) : [...prev, role]
                                );
                              }}
                            >
                              <Check className={cn("mr-2 h-4 w-4", selected ? "opacity-100" : "opacity-0")} />
                              <span className="uppercase">{role}</span>
                            </CommandItem>
                          );
                        })}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                  <div className="p-2 border-t flex items-center justify-end gap-2">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setVisibleOpenFor(null)}>
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={!visibleSelection.length || !visibleOpenFor}
                      onClick={() => visibleOpenFor && void applyVisibility(visibleOpenFor)}
                    >
                      Apply
                    </Button>
                  </div>
                </PopoverContent>
              </Popover>
            </>
          )}
        </CardContent>
      </Card>
      </div>
    </AdminPageFrame>
  );
}

