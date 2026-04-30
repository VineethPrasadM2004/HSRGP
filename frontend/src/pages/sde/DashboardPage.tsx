import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Activity, BarChart3, Bell, FileText, UserCircle } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { getMeMetrics, listMyNotifications, listMyReportJobs } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import AdminPageFrame from "@/components/admin/AdminPageFrame";

export default function SdeDashboardPage() {
  const { token, user } = useAuth();

  const { data: metrics } = useQuery({
    queryKey: ["sde", "dashboard", "metrics"],
    queryFn: () => getMeMetrics(token),
    enabled: !!token,
  });

  const { data: recentJobs } = useQuery({
    queryKey: ["sde", "dashboard", "recent-report-jobs"],
    queryFn: () => listMyReportJobs(token, { limit: 8, offset: 0 }),
    enabled: !!token,
  });

  const { data: notifData } = useQuery({
    queryKey: ["me", "notifications"],
    queryFn: () => listMyNotifications(token, { limit: 50 }),
    enabled: !!token,
  });

  const unreadCount = useMemo(() => {
    const list = notifData?.notifications ?? [];
    return list.filter((n) => !n.read_at).length;
  }, [notifData?.notifications]);

  const kpis = useMemo(() => {
    const att = metrics?.attendance_last_6_months ?? [];
    const lastMonth = att.length ? att[att.length - 1] : null;
    const leaves = metrics?.leaves_last_6_months ?? [];
    const lastLeaves = leaves.length ? leaves[leaves.length - 1] : null;
    const salary = metrics?.salary_history ?? [];
    const latestSalary = salary.length ? salary[0] : null;
    const perf = metrics?.performance_last_6 ?? [];
    const latestPerf = perf.length ? perf[0] : null;
    const base = latestSalary?.base_salary ?? 0;
    const bonus = latestSalary?.bonus ?? 0;
    const comp = base + bonus;

    return {
      presentThisMonth: lastMonth?.present ?? 0,
      pendingLeaves: lastLeaves?.pending_days ?? 0,
      compensation: comp,
      kpi: latestPerf?.kpi_score ?? null,
      recentJobs: recentJobs?.reports?.length ?? 0,
    };
  }, [metrics, recentJobs?.reports]);

  const displayName = user?.display_name ?? user?.email?.split("@")[0] ?? "SDE";

  return (
    <AdminPageFrame className="overflow-y-auto" containerClassName="pb-90 sm:pb-40">
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-foreground">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Welcome, {displayName}. Your activity and reports at a glance.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm" className="min-h-10">
            <Link to="/sde/notifications" className="relative">
              <Bell className="h-4 w-4 mr-2" />
              Notifications
              {unreadCount > 0 ? (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-destructive text-destructive-foreground text-[11px] h-5 min-w-5 px-1.5">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              ) : null}
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="min-h-10">
            <Link to="/sde/reports">
              <FileText className="h-4 w-4 mr-2" />
              Generate report
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="min-h-10">
            <Link to="/sde/metrics">
              <BarChart3 className="h-4 w-4 mr-2" />
              View metrics
            </Link>
          </Button>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
        <KpiCard title="Present (this month)" value={kpis.presentThisMonth} icon={<Activity className="h-4 w-4" />} />
        <KpiCard
          title="Leave pending (days)"
          value={kpis.pendingLeaves}
          icon={<Activity className="h-4 w-4" />}
          tone={kpis.pendingLeaves > 0 ? "danger" : "default"}
        />
        <KpiCard
          title="Compensation (base+bonus)"
          value={kpis.compensation ? new Intl.NumberFormat("en-IN").format(kpis.compensation) : "—"}
          icon={<BarChart3 className="h-4 w-4" />}
        />
        <KpiCard title="Latest KPI" value={kpis.kpi ?? "—"} icon={<BarChart3 className="h-4 w-4" />} />
        <KpiCard title="Recent jobs" value={kpis.recentJobs} icon={<FileText className="h-4 w-4" />} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 min-w-0">
          <Card className="border-border/80 shadow-none">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="text-base">Recent report jobs</CardTitle>
                <Button asChild variant="ghost" size="sm" className="min-h-9">
                  <Link to="/sde/reports/history">View all</Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="divide-y divide-border/80 rounded-md border border-border/80 overflow-hidden">
                {(recentJobs?.reports ?? []).slice(0, 8).map((r) => (
                  <div key={r.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <div className="font-medium truncate">
                        {r.template_name ?? "Template"}
                        <span className="text-muted-foreground"> • {r.entity_type}</span>
                      </div>
                      <div className="text-xs text-muted-foreground truncate">{r.id}</div>
                    </div>
                    <StatusPill status={r.status} />
                  </div>
                ))}
                {(!recentJobs?.reports || recentJobs.reports.length === 0) && (
                  <div className="px-3 py-6 text-sm text-muted-foreground">No jobs yet.</div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0">
          <Card className="border-border/80 shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Quick links</CardTitle>
            </CardHeader>
            <CardContent className="pt-0 grid gap-2">
              <QuickLink to="/sde/profile" label="My profile" icon={<UserCircle className="h-4 w-4" />} />
              <QuickLink to="/sde/metrics" label="Metrics" icon={<BarChart3 className="h-4 w-4" />} />
              <QuickLink to="/sde/reports" label="Generate report" icon={<FileText className="h-4 w-4" />} />
              <QuickLink to="/sde/reports/history" label="Report history" icon={<BarChart3 className="h-4 w-4" />} />
            </CardContent>
          </Card>
        </div>
      </div>
    </AdminPageFrame>
  );
}

function KpiCard(props: {
  title: string;
  value: number | string;
  icon: React.ReactNode;
  tone?: "default" | "danger";
}) {
  return (
    <Card className={cn("border-border/80 shadow-none", props.tone === "danger" && "border-destructive/30")}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-muted-foreground">{props.title}</div>
            <div className="text-2xl font-semibold text-foreground mt-1">{props.value}</div>
          </div>
          <div
            className={cn(
              "shrink-0 rounded-md border border-border/80 p-2 text-muted-foreground",
              props.tone === "danger" && "border-destructive/30 text-destructive"
            )}
          >
            {props.icon}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function StatusPill(props: { status: string }) {
  const cls =
    props.status === "done"
      ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
      : props.status === "failed"
        ? "bg-destructive/10 text-destructive border-destructive/20"
        : props.status === "processing"
          ? "bg-sky-500/10 text-sky-600 border-sky-500/20"
          : "bg-muted text-muted-foreground border-border/80";
  return (
    <span className={cn("shrink-0 inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium capitalize", cls)}>
      {props.status.replace(/_/g, " ")}
    </span>
  );
}

function QuickLink(props: { to: string; label: string; icon: React.ReactNode }) {
  return (
    <Button asChild variant="outline" className="justify-start min-h-10 gap-2">
      <Link to={props.to}>
        {props.icon}
        {props.label}
      </Link>
    </Button>
  );
}
