import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { DateRange } from "react-day-picker";
import {
  Loader2,
  AlertCircle,
  Calendar as CalendarIcon,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { useAuth } from "@/contexts/AuthContext";
import * as api from "@/lib/api";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";

export default function SdeReportsPage() {
  const { token } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [generating, setGenerating] = useState<boolean>(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [range, setRange] = useState<DateRange | undefined>(undefined);
  const [rangeOpen, setRangeOpen] = useState(false);

  const {
    data: overview,
    error: overviewErr,
    isLoading: overviewLoading,
  } = useQuery({
    queryKey: ["me", "profile-overview"],
    queryFn: () => api.getMeProfileOverview(token),
    enabled: !!token,
  });

  const { data: tplData, isLoading: tplLoading } = useQuery({
    queryKey: ["reports", "templates", "sde"],
    queryFn: () => api.listReportTemplates(token, 100),
    enabled: !!token,
  });

  const templates = useMemo(() => (tplData?.templates ?? []).sort((a, b) => a.name.localeCompare(b.name)), [tplData]);
  const employeeId = overview?.employee?.id;

  function yyyymmdd(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${y}${m}${dd}`;
  }

  async function generate() {
    if (!token || !employeeId) {
      toast({ title: "No employee record", variant: "destructive" });
      return;
    }
    const tpl = templates.find((t) => t.id === selectedTemplateId);
    if (!tpl) {
      toast({
        title: "Template missing",
        description: "Select a template from the list.",
        variant: "destructive",
      });
      return;
    }

    const hasRange = !!range?.from && !!range?.to;
    const reportMode: api.ReportMode = hasRange ? "periodic" : "live";
    const reportPeriod = hasRange ? `${yyyymmdd(range!.from!)}..${yyyymmdd(range!.to!)}`
                                  : undefined;
    const dataLastModified = !hasRange ? new Date().toISOString() : undefined;

    setGenerating(true);
    try {
      await api.createReportJobApi(token, {
        templateId: tpl.id,
        entityType: "employee",
        entityId: employeeId,
        reportMode,
        reportPeriod,
        dataLastModified,
      });
      toast({ title: "Report queued", description: "You can track it in Report History." });
      // optional: quick poll to warm cache
      await qc.invalidateQueries({ queryKey: ["me", "my-reports"] });
    } catch (e) {
      toast({
        title: "Failed",
        description: e instanceof Error ? e.message : "Error",
        variant: "destructive",
      });
    } finally {
      setGenerating(false);
    }
  }

  if (overviewLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 space-y-4">
        <div className="h-10 w-64 bg-muted animate-pulse rounded-lg" />
        <div className="h-36 bg-muted animate-pulse rounded-xl" />
      </div>
    );
  }

  if (overviewErr) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-destructive" />
              Cannot load reports
            </CardTitle>
            <CardDescription>
              You need an employee profile. Open Profile or contact HR.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-2 sm:px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Generate report</h1>
        <p className="text-muted-foreground mt-1 text-sm sm:text-base">
          Choose a template and optional date range. The report will appear under Report History.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Report configuration</CardTitle>
          <CardDescription className="text-xs sm:text-sm">
            Select a template and (optionally) a date range. On mobile, fields stack for easier input.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Template</Label>
            <Select
              value={selectedTemplateId}
              onValueChange={(v) => setSelectedTemplateId(v)}
              disabled={tplLoading}
            >
              <SelectTrigger className="min-h-11" aria-label="Select report template">
                <SelectValue placeholder={tplLoading ? "Loading…" : "Select template"} aria-live="polite" />
              </SelectTrigger>
              <SelectContent>
                {templates.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    <span className="block truncate max-w-[70vw] sm:max-w-[28rem]">{t.name}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Template determines the data and layout. Long names are truncated on small screens.
            </p>
          </div>

          <div className="space-y-2">
            <Label>Date range (optional)</Label>
            <Popover open={rangeOpen} onOpenChange={setRangeOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    "justify-start text-left font-normal min-h-11 w-full",
                    !range?.from && "text-muted-foreground"
                  )}
                  aria-label="Open date range picker"
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {range?.from ? (
                    range?.to ? (
                      <>
                        {range.from.toLocaleDateString()} – {range.to.toLocaleDateString()}
                      </>
                    ) : (
                      range.from.toLocaleDateString()
                    )
                  ) : (
                    <span>Pick a date range</span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <div className="p-3">
                  <Calendar
                    mode="range"
                    selected={range}
                    onSelect={(v) => setRange(v)}
                    numberOfMonths={2}
                  />
                  <div className="flex items-center gap-2 pt-3">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setRange(undefined)}
                      className="min-h-9"
                      aria-label="Clear date range"
                    >
                      Clear
                    </Button>
                    <div className="text-xs text-muted-foreground">Optional – leave empty for live snapshot</div>
                  </div>
                </div>
              </PopoverContent>
            </Popover>
            <p className="text-xs text-muted-foreground">
              When a range is selected, we create a periodic report for that window; otherwise we take a live snapshot.
            </p>
          </div>

          <div className="sm:col-span-2 flex gap-2">
            <Button
              className="min-h-11 w-full sm:w-auto touch-manipulation"
              disabled={!employeeId || !selectedTemplateId || generating}
              onClick={() => generate()}
              aria-label="Generate report"
            >
              {generating ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Generate
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
              onClick={() => {
                setSelectedTemplateId("");
                setRange(undefined);
              }}
              aria-label="Reset form"
            >
              Reset
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
