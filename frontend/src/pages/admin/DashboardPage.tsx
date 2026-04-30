import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AlertTriangle, Bell, FileText, Users, UsersRound } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import {
  getAdminTeamsCount,
  getAdminUsersStats,
  listAdminFailedReportJobs,
  listAdminReportJobs,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import AdminPageFrame from "@/components/admin/AdminPageFrame";

export default function AdminDashboardPage() {
  const { token } = useAuth();

  const { data: userStats } = useQuery({
    queryKey: ["admin", "dashboard", "users-stats"],
    queryFn: () => getAdminUsersStats(token),
    enabled: !!token,
  });

  const { data: teamsCount } = useQuery({
    queryKey: ["admin", "dashboard", "teams-count"],
    queryFn: () => getAdminTeamsCount(token),
    enabled: !!token,
  });

  const { data: recentJobs } = useQuery({
    queryKey: ["admin", "dashboard", "recent-report-jobs"],
    queryFn: () => listAdminReportJobs(token, { limit: 8 }),
    enabled: !!token,
  });

  const { data: failedJobs } = useQuery({
    queryKey: ["admin", "dashboard", "failed-report-jobs"],
    queryFn: () => listAdminFailedReportJobs(token, { limit: 5 }),
    enabled: !!token,
  });

  const kpis = useMemo(() => {
    const hr = userStats?.hr ?? 0;
    const finance = userStats?.finance ?? 0;
    const sde = userStats?.sde ?? 0;
    const usersTotal = hr + finance + sde;
    return {
      usersTotal,
      hr,
      finance,
      sde,
      teams: teamsCount?.total ?? 0,
      failed: failedJobs?.reports?.length ?? 0,
    };
  }, [userStats, teamsCount?.total, failedJobs?.reports]);

  return (
    <AdminPageFrame className="overflow-y-auto">
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-foreground">Admin dashboard</h1>
              <p className="text-sm text-muted-foreground mt-1">
                Users, teams, reports, and notifications at a glance.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm" className="min-h-10">
                <Link to="/admin/reports">
                  <FileText className="h-4 w-4 mr-2" />
                  Generate report
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="min-h-10">
                <Link to="/admin/notifications">
                  <Bell className="h-4 w-4 mr-2" />
                  Send notification
                </Link>
              </Button>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
            <KpiCard
              title="Users (HR/Finance/SDE)"
              value={kpis.usersTotal}
              icon={<Users className="h-4 w-4" />}
            />
            <KpiCard title="Teams" value={kpis.teams} icon={<UsersRound className="h-4 w-4" />} />
            <KpiCard title="Failed jobs" value={kpis.failed} icon={<AlertTriangle className="h-4 w-4" />} tone="danger" />
            <KpiCard title="HR users" value={kpis.hr} icon={<Users className="h-4 w-4" />} />
            <KpiCard title="Finance users" value={kpis.finance} icon={<Users className="h-4 w-4" />} />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2 min-w-0">
              <Card className="border-border/80 shadow-none">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-3">
                    <CardTitle className="text-base">Recent report jobs</CardTitle>
                    <Button asChild variant="ghost" size="sm" className="min-h-9">
                      <Link to="/admin/reports/history">View all</Link>
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="divide-y divide-border/80 rounded-md border border-border/80 overflow-hidden">
                    {(recentJobs?.reports ?? []).slice(0, 8).map((r) => (
                      <div key={r.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 text-sm">
                        <div className="min-w-0">
                          <div className="font-medium truncate">
                            {r.template_name ?? "Template"}{" "}
                            <span className="text-muted-foreground">
                              • {r.entity_type} • {r.entity_id}
                            </span>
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
                  <div className="flex items-center justify-between gap-3">
                    <CardTitle className="text-base">Quick links</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="pt-0 grid gap-2">
                  <QuickLink to="/admin/users" label="Manage users" />
                  <QuickLink to="/admin/teams" label="Manage teams" />
                  <QuickLink to="/admin/reports" label="Reports" />
                  <QuickLink to="/admin/reports/history" label="Report history" />
                  <QuickLink to="/admin/failed-jobs" label="Failed jobs" />
                  <QuickLink to="/admin/notifications" label="Notifications" />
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
          <div className={cn("shrink-0 rounded-md border border-border/80 p-2 text-muted-foreground", props.tone === "danger" && "border-destructive/30 text-destructive")}>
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

function QuickLink(props: { to: string; label: string }) {
  return (
    <Button asChild variant="outline" className="justify-start min-h-10">
      <Link to={props.to}>{props.label}</Link>
    </Button>
  );
}
