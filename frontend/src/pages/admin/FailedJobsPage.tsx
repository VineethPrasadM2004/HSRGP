import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertCircle, Loader2, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import {
  deleteAdminReportJob,
  listAdminFailedReportJobs,
  retryAdminReportJob,
  type ReportJobSummary,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/components/ui/use-toast";

function formatCreatedAtIST(value: string): string {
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

function truncate(s: string, max = 160): string {
  if (s.length <= max) return s;
  return s.slice(0, max - 1) + "…";
}

export default function AdminFailedJobsPage() {
  const { token } = useAuth();
  const { toast } = useToast();
  const [limit] = useState(100);

  const { data, isLoading, isFetching, error, refetch } = useQuery<{ reports: ReportJobSummary[] }>({
    queryKey: ["admin", "reports", "failed", limit],
    queryFn: () => listAdminFailedReportJobs(token, { limit }),
    enabled: !!token,
  });

  const reports = data?.reports ?? [];

  const retryMutation = useMutation({
    mutationFn: async (id: string) => retryAdminReportJob(token, id),
    onSuccess: () => {
      toast({ title: "Retry queued", description: "Job moved back to queued." });
      void refetch();
    },
    onError: (err: unknown) => {
      toast({
        title: "Retry failed",
        description: err instanceof Error ? err.message : "Could not retry job.",
        variant: "destructive",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => deleteAdminReportJob(token, id),
    onSuccess: () => {
      toast({ title: "Deleted", description: "Failed job deleted." });
      void refetch();
    },
    onError: (err: unknown) => {
      toast({
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Could not delete job.",
        variant: "destructive",
      });
    },
  });

  const byIdBusy = useMemo(() => {
    const m = new Map<string, "retry" | "delete">();
    // best-effort: only track last action if multiple are pending
    // (react-query mutation has one pending at a time anyway)
    return m;
  }, []);

  return (
    <div className="w-full max-w-5xl mx-auto space-y-4 sm:space-y-6 px-2 sm:px-0 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-foreground flex items-center gap-2">
            <AlertCircle className="h-6 w-6 sm:h-7 sm:w-7 text-muted-foreground" />
            Failed jobs
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Review failed report jobs, retry them, or delete if they’re no longer needed.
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

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base sm:text-lg">Recent failed jobs</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {error ? (
            <div className="flex items-start gap-3 p-4 rounded-md border border-destructive/30 bg-destructive/5">
              <AlertCircle className="h-5 w-5 text-destructive mt-0.5" />
              <div>
                <p className="font-medium text-destructive">Failed to load</p>
                <p className="text-sm text-muted-foreground">
                  {error instanceof Error ? error.message : "Something went wrong."}
                </p>
              </div>
            </div>
          ) : isLoading && reports.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading failed jobs…
            </div>
          ) : reports.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">No failed jobs right now.</p>
          ) : (
            <>
              <div className="hidden md:block -mx-2 sm:mx-0">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/60">
                      <TableHead className="font-semibold text-xs sm:text-sm uppercase tracking-wide">
                        Template
                      </TableHead>
                      <TableHead className="font-semibold text-xs sm:text-sm uppercase tracking-wide">
                        Entity
                      </TableHead>
                      <TableHead className="font-semibold text-xs sm:text-sm uppercase tracking-wide">
                        Retries
                      </TableHead>
                      <TableHead className="font-semibold text-xs sm:text-sm uppercase tracking-wide">
                        Updated
                      </TableHead>
                      <TableHead className="font-semibold text-xs sm:text-sm uppercase tracking-wide">
                        Error
                      </TableHead>
                      <TableHead className="font-semibold text-xs sm:text-sm uppercase tracking-wide text-right">
                        Retry
                      </TableHead>
                      <TableHead className="font-semibold text-xs sm:text-sm uppercase tracking-wide text-right" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {reports.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="text-sm break-words">
                          {r.template_name ?? r.template_id ?? "—"}
                        </TableCell>
                        <TableCell className="font-mono text-[11px] sm:text-xs break-all">
                          {r.entity_type}:{r.entity_id}
                        </TableCell>
                        <TableCell className="text-sm">
                          {r.retry_count}/{r.max_retries}
                        </TableCell>
                        <TableCell className="text-xs sm:text-sm whitespace-nowrap">
                          {formatCreatedAtIST(r.updated_at)}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground whitespace-pre-wrap break-words max-w-[32rem]">
                          {r.error_message ? truncate(r.error_message) : "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="min-h-8 text-xs"
                            disabled={retryMutation.isPending || r.retry_count >= r.max_retries}
                            onClick={() => retryMutation.mutate(r.id)}
                          >
                            {retryMutation.isPending ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" />
                                Retrying
                              </>
                            ) : (
                              <>
                                <RotateCcw className="h-3.5 w-3.5 mr-2" />
                                Retry
                              </>
                            )}
                          </Button>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-destructive hover:text-destructive"
                            disabled={deleteMutation.isPending}
                            onClick={() => deleteMutation.mutate(r.id)}
                          >
                            {deleteMutation.isPending ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="md:hidden space-y-3 pt-2">
                {reports.map((r) => (
                  <Card key={r.id} className="border-border/70 shadow-sm">
                    <CardContent className="p-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-muted-foreground">Template</p>
                          <p className="text-sm font-semibold break-words">
                            {r.template_name ?? r.template_id ?? "—"}
                          </p>
                          <p className="text-[11px] text-muted-foreground mt-1 font-mono break-all">
                            {r.entity_type}:{r.entity_id}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[11px] text-muted-foreground">Retries</p>
                          <p className="text-sm font-medium">
                            {r.retry_count}/{r.max_retries}
                          </p>
                        </div>
                      </div>

                      <div className="text-[11px] text-muted-foreground">
                        Updated {formatCreatedAtIST(r.updated_at)}
                      </div>

                      {r.error_message && (
                        <div className="rounded-md border bg-muted/30 p-2">
                          <p className="text-xs text-muted-foreground whitespace-pre-wrap break-words">
                            {r.error_message}
                          </p>
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="min-h-9"
                          disabled={retryMutation.isPending || r.retry_count >= r.max_retries}
                          onClick={() => retryMutation.mutate(r.id)}
                        >
                          {retryMutation.isPending ? (
                            <>
                              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                              Retrying
                            </>
                          ) : (
                            <>
                              <RotateCcw className="h-4 w-4 mr-2" />
                              Retry
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-9 w-9 text-destructive hover:text-destructive"
                          disabled={deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(r.id)}
                        >
                          {deleteMutation.isPending ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

