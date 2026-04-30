import { useQuery } from "@tanstack/react-query";
import { BarChart3, Copy, Download, FileText, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { deleteMyReportJobApi, downloadReportJobApi, listMyReportJobs, type MyReportJobRow } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";

function renderStatusBadge(status: string) {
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
    <span className={`${base} border-slate-500/40 bg-slate-500/5 text-slate-700 dark:text-slate-300`}>Queued</span>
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

export default function SdeReportsHistoryPage() {
  const { token } = useAuth();
  const { toast } = useToast();

  const { data, isLoading, isFetching, error, refetch } = useQuery<{ reports: MyReportJobRow[] }>({
    queryKey: ["sde", "reports", "history"],
    queryFn: () => listMyReportJobs(token, { limit: 100, offset: 0 }),
    enabled: !!token,
  });

  const reports = data?.reports ?? [];

  const copyChecksum = async (checksum: string) => {
    try {
      await navigator.clipboard.writeText(checksum);
      toast({ title: "Copied", description: "Checksum copied to clipboard." });
    } catch {
      toast({ title: "Copy failed", description: "Could not copy checksum.", variant: "destructive" });
    }
  };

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

  const handleDelete = async (id: string) => {
    try {
      await deleteMyReportJobApi(token, id);
      void refetch();
    } catch (err) {
      toast({
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Could not delete job.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto space-y-4 sm:space-y-6 px-2 sm:px-0 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-foreground flex items-center gap-2">
            <BarChart3 className="h-6 w-6 sm:h-7 sm:w-7 text-muted-foreground" />
            Report history
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Track your report jobs and download completed Excel reports.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start sm:self-auto min-h-11 touch-manipulation"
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
          <CardTitle className="text-base sm:text-lg flex items-center gap-2">
            <FileText className="h-4 w-4 text-muted-foreground" />
            Recent report jobs
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {error ? (
            <p className="text-sm text-destructive">{error instanceof Error ? error.message : "Failed to load."}</p>
          ) : isLoading && reports.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading…
            </div>
          ) : reports.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">No report jobs yet.</p>
          ) : (
            <>
              {/* Table for tablets/desktops; scrolls horizontally if needed */}
              <div className="hidden sm:block -mx-2 px-2 sm:mx-0 sm:px-0 overflow-x-auto pr-3 pb-1">
                <Table className="table-fixed w-full min-w-[900px]">
                  <TableHeader>
                    <TableRow className="bg-muted/60">
                      <TableHead className="w-[240px] font-semibold text-[11px] uppercase tracking-wide text-muted-foreground">
                        Job
                      </TableHead>
                      <TableHead className="w-[220px] font-semibold text-[11px] uppercase tracking-wide text-muted-foreground">
                        Checksum
                      </TableHead>
                      <TableHead className="w-[120px] font-semibold text-[11px] uppercase tracking-wide text-muted-foreground">
                        Template
                      </TableHead>
                      <TableHead className="w-[120px] font-semibold text-[11px] uppercase tracking-wide text-muted-foreground text-center">
                        Status
                      </TableHead>
                      <TableHead className="w-[150px] font-semibold text-[11px] uppercase tracking-wide text-muted-foreground">
                        Created
                      </TableHead>
                      <TableHead className="w-[160px] font-semibold text-[11px] uppercase tracking-wide text-muted-foreground text-right">
                        Download
                      </TableHead>
                      <TableHead className="w-[56px] font-semibold text-[11px] uppercase tracking-wide text-muted-foreground text-right" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {reports.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="align-middle font-mono text-[11px] leading-5 break-all">
                          <span className="block line-clamp-2">{r.id}</span>
                        </TableCell>
                        <TableCell className="align-middle">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-muted-foreground truncate max-w-[180px]">
                              {r.checksum}
                            </span>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="min-h-8 min-w-8 text-muted-foreground"
                              aria-label="Copy checksum"
                              onClick={() => void copyChecksum(r.checksum)}
                            >
                              <Copy className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                        <TableCell className="align-middle text-xs leading-5 break-words">
                          <span className="block line-clamp-2">{r.template_name ?? r.template_id ?? "—"}</span>
                        </TableCell>
                        <TableCell className="align-middle text-center">{renderStatusBadge(r.status)}</TableCell>
                        <TableCell className="align-middle text-xs text-muted-foreground tabular-nums">
                          {formatCreatedAt(r.created_at)}
                        </TableCell>
                        <TableCell className="align-middle text-right whitespace-nowrap">
                          <Button
                            size="sm"
                            variant="outline"
                            className="min-h-10 whitespace-nowrap"
                            onClick={() => void handleDownload(r.id)}
                            disabled={r.status !== "done"}
                          >
                            <Download className="h-4 w-4 mr-2" />
                            Download
                          </Button>
                        </TableCell>
                        <TableCell className="align-middle text-right">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="min-h-10 min-w-10 text-muted-foreground hover:text-destructive"
                            aria-label="Delete job"
                            onClick={() => void handleDelete(r.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Cards for phones */}
              <div className="sm:hidden space-y-3 py-2">
                {reports.map((r) => (
                  <div key={r.id} className="rounded-xl border border-border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {r.template_name ?? r.template_id ?? "Template"}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">
                          Job created {formatCreatedAt(r.created_at)} IST
                        </p>
                      </div>
                      <div className="shrink-0">{renderStatusBadge(r.status)}</div>
                    </div>
                    <p className="mt-2 text-[11px] font-mono text-muted-foreground break-all">{r.id}</p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <p className="text-[11px] font-mono text-muted-foreground truncate">{r.checksum}</p>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="min-h-9 min-w-9 text-muted-foreground"
                        aria-label="Copy checksum"
                        onClick={() => void copyChecksum(r.checksum)}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">IST</span>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className={cn("min-h-10", "touch-manipulation")}
                          onClick={() => void handleDownload(r.id)}
                          disabled={r.status !== "done"}
                        >
                          <Download className="h-4 w-4 mr-2" />
                          Download
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="min-h-10 min-w-10 text-muted-foreground hover:text-destructive touch-manipulation"
                          aria-label="Delete job"
                          onClick={() => void handleDelete(r.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

