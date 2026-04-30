import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";
import { Activity, IndianRupee, Loader2, TrendingUp } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { useAuth } from "@/contexts/AuthContext";
import * as api from "@/lib/api";

function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, (m ?? 1) - 1, 1);
  return d.toLocaleString("en-IN", { month: "short" });
}

function fmtINR(n: number | null | undefined) {
  if (n == null) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(n));
}

export default function SdeMetricsPage() {
  const { token } = useAuth();

  const { data, isLoading, error } = useQuery({
    queryKey: ["me", "metrics"],
    queryFn: () => api.getMeMetrics(token),
    enabled: !!token,
  });

  const attendance = data?.attendance_last_6_months ?? [];
  const leaves = data?.leaves_last_6_months ?? [];
  const salary = data?.salary_history ?? [];
  const perf = data?.performance_last_6 ?? [];

  const salarySeries = useMemo(() => {
    // oldest -> newest for chart
    const rows = [...salary].sort((a, b) => a.effective_from.localeCompare(b.effective_from));
    return rows.map((r) => ({
      date: r.effective_from.slice(0, 7),
      base: r.base_salary ?? 0,
      bonus: r.bonus ?? 0,
      tax: r.tax_deduction ?? 0,
      currency: r.currency ?? "INR",
    }));
  }, [salary]);

  const latestSalary = salarySeries.length ? salarySeries[salarySeries.length - 1] : null;
  const latestPerf = perf.length ? perf[0] : null;

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-2 sm:px-4 py-10">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading metrics…
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-6xl px-2 sm:px-4 py-10">
        <Card className="border-destructive/30">
          <CardHeader>
            <CardTitle>Metrics unavailable</CardTitle>
            <CardDescription>{error instanceof Error ? error.message : "Failed to load metrics."}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 sm:space-y-8 px-2 sm:px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Metrics</h1>
        <p className="text-muted-foreground mt-1 text-sm sm:text-base">
          Visual insights from your attendance, salary, leave, and performance records.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" /> Attendance (30d approx)
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-2xl font-bold tabular-nums">
                  {attendance.length ? attendance[attendance.length - 1]!.present : 0}
                </p>
                <p className="text-xs text-muted-foreground">Present days (this month)</p>
              </div>
              <Badge variant="outline" className="text-[10px]">
                Last 6 months
              </Badge>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <IndianRupee className="h-4 w-4 text-primary" /> Base salary
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            <p className="text-2xl font-bold tabular-nums">{fmtINR(latestSalary?.base ?? null)}</p>
            <p className="text-xs text-muted-foreground">Current effective base</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-primary" /> KPI
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            <p className="text-2xl font-bold tabular-nums">{latestPerf?.kpi_score ?? "—"}</p>
            <p className="text-xs text-muted-foreground">Latest review</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" /> Leaves
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            <p className="text-2xl font-bold tabular-nums">
              {leaves.length ? leaves[leaves.length - 1]!.requests : 0}
            </p>
            <p className="text-xs text-muted-foreground">Requests (this month)</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="text-base">Attendance trend</CardTitle>
            <CardDescription>Present / WFH / Leave / Absent over the last 6 months.</CardDescription>
          </CardHeader>
          <CardContent className="min-w-0">
            <ChartContainer
              className="h-[260px] w-full"
              config={{
                present: { label: "Present", color: "hsl(var(--chart-1))" },
                wfh: { label: "WFH", color: "hsl(var(--chart-2))" },
                leave: { label: "Leave", color: "hsl(var(--chart-3))" },
                absent: { label: "Absent", color: "hsl(var(--chart-4))" },
              }}
            >
              <AreaChart data={attendance.map((r) => ({ ...r, m: monthLabel(r.month) }))} margin={{ left: 8, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="m" tickLine={false} axisLine={false} />
                <YAxis tickLine={false} axisLine={false} width={32} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Area type="monotone" dataKey="present" stackId="a" stroke="var(--color-present)" fill="var(--color-present)" fillOpacity={0.25} />
                <Area type="monotone" dataKey="wfh" stackId="a" stroke="var(--color-wfh)" fill="var(--color-wfh)" fillOpacity={0.2} />
                <Area type="monotone" dataKey="leave" stackId="a" stroke="var(--color-leave)" fill="var(--color-leave)" fillOpacity={0.2} />
                <Area type="monotone" dataKey="absent" stackId="a" stroke="var(--color-absent)" fill="var(--color-absent)" fillOpacity={0.15} />
                <Legend />
              </AreaChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="text-base">Leave usage</CardTitle>
            <CardDescription>Approved / Pending / Rejected days by month.</CardDescription>
          </CardHeader>
          <CardContent className="min-w-0">
            <ChartContainer
              className="h-[260px] w-full"
              config={{
                approved_days: { label: "Approved", color: "hsl(var(--chart-1))" },
                pending_days: { label: "Pending", color: "hsl(var(--chart-2))" },
                rejected_days: { label: "Rejected", color: "hsl(var(--chart-4))" },
              }}
            >
              <BarChart data={leaves.map((r) => ({ ...r, m: monthLabel(r.month) }))} margin={{ left: 8, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="m" tickLine={false} axisLine={false} />
                <YAxis tickLine={false} axisLine={false} width={32} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar dataKey="approved_days" fill="var(--color-approved_days)" radius={[6, 6, 0, 0]} />
                <Bar dataKey="pending_days" fill="var(--color-pending_days)" radius={[6, 6, 0, 0]} />
                <Bar dataKey="rejected_days" fill="var(--color-rejected_days)" radius={[6, 6, 0, 0]} />
                <Legend />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Salary trend</CardTitle>
            <CardDescription>Base / Bonus / Tax over time (effective dates).</CardDescription>
          </CardHeader>
          <CardContent className="min-w-0">
            <ChartContainer
              className="h-[280px] w-full"
              config={{
                base: { label: "Base", color: "hsl(var(--chart-1))" },
                bonus: { label: "Bonus", color: "hsl(var(--chart-2))" },
                tax: { label: "Tax", color: "hsl(var(--chart-4))" },
              }}
            >
              <LineChart data={salarySeries.map((r) => ({ ...r, m: monthLabel(r.date) }))} margin={{ left: 8, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="m" tickLine={false} axisLine={false} />
                <YAxis tickLine={false} axisLine={false} width={40} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Line type="monotone" dataKey="base" stroke="var(--color-base)" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="bonus" stroke="var(--color-bonus)" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="tax" stroke="var(--color-tax)" strokeWidth={2} dot={false} />
                <Legend />
              </LineChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

