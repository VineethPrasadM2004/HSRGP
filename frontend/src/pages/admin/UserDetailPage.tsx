import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Mail,
  Shield,
  Calendar,
  Clock,
  User,
  AlertCircle,
  Loader2,
  Briefcase,
  Building2,
  Phone,
  Cake,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { getAdminUserFullById, type UserRole } from "@/lib/api";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import AdminPageFrame from "@/components/admin/AdminPageFrame";

function toRole(value: unknown): UserRole {
  const s = String(value ?? "").toLowerCase();
  if (s === "admin" || s === "hr" || s === "finance" || s === "sde") return s;
  return "sde";
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString(undefined, { dateStyle: "medium" });
}

function formatCurrency(
  amount: number | null,
  currency: string | null
): string {
  if (amount == null) return "—";
  const code = currency || "USD";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: code,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

function RoleBadge({ role }: { role: UserRole }) {
  const label = role.charAt(0).toUpperCase() + role.slice(1);
  return (
    <Badge
      variant="secondary"
      className={cn(
        "font-medium",
        role === "hr" &&
          "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
        role === "finance" &&
          "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
        role === "sde" &&
          "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30"
      )}
    >
      {label}
    </Badge>
  );
}

export default function AdminUserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { token } = useAuth();

  const { data: user, isLoading, error } = useQuery({
    queryKey: ["admin", "user", "full", id],
    queryFn: () => getAdminUserFullById(token, id!),
    enabled: !!token && !!id,
  });

  if (!id) {
    navigate("/admin/users", { replace: true });
    return null;
  }

  if (isLoading) {
    return (
      <AdminPageFrame containerClassName="p-4 sm:p-6">
        <div className="flex items-center justify-center min-h-[200px]">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </AdminPageFrame>
    );
  }

  if (error || !user) {
    return (
      <AdminPageFrame containerClassName="p-3 sm:p-4">
        <div className="max-w-2xl mx-auto space-y-4 px-2 sm:px-0">
          <Button variant="ghost" size="sm" onClick={() => navigate("/admin/users")}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Users
          </Button>
          <Card className="border-destructive/50 bg-destructive/5">
            <CardContent className="flex items-center gap-3 p-6">
              <AlertCircle className="h-8 w-8 shrink-0 text-destructive" />
              <div>
                <p className="font-medium text-destructive">User not found</p>
                <p className="text-sm text-muted-foreground">
                  {error instanceof Error
                    ? error.message
                    : "This user may not exist or you don't have access."}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </AdminPageFrame>
    );
  }

  const displayName =
    user.employee
      ? `${user.employee.first_name} ${user.employee.last_name}`
      : user.display_name || user.email?.split("@")[0] || "User";
  const role = toRole(user.role);

  return (
    <AdminPageFrame containerClassName="p-3 sm:p-4">
      <div className="w-full max-w-4xl mx-auto space-y-6 px-2 sm:px-0 min-w-0 pb-8">
      <Button
        variant="ghost"
        size="sm"
        className="mb-2 -ml-1"
        onClick={() => navigate("/admin/users")}
      >
        <ArrowLeft className="h-4 w-4 mr-2" />
        Back to Users
      </Button>

      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <Avatar className="h-20 w-20 border-2 border-border shrink-0">
              {user.avatar_url ? (
                <AvatarImage src={user.avatar_url} alt="" className="object-cover" />
              ) : null}
              <AvatarFallback className="text-2xl font-semibold text-muted-foreground bg-muted">
                {displayName[0]?.toUpperCase() ?? "?"}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <CardTitle className="text-xl flex items-center gap-2 flex-wrap">
                <User className="h-5 w-5 shrink-0 text-muted-foreground" />
                {displayName}
              </CardTitle>
              <p className="text-sm text-muted-foreground mt-0.5 truncate" title={user.email}>
                {user.email}
              </p>
              <div className="flex flex-wrap gap-2 mt-2">
                <RoleBadge role={role} />
                <Badge
                  variant={user.is_active ? "secondary" : "destructive"}
                  className={
                    user.is_active
                      ? "bg-green-500/15 text-green-700 dark:text-green-400 border-green-500/30"
                      : ""
                  }
                >
                  {user.is_active ? "Active" : "Inactive"}
                </Badge>
                {user.employee && (
                  <Badge variant="outline" className="font-mono text-xs">
                    {user.employee.employee_code}
                  </Badge>
                )}
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-8 pt-0">
          <Section title="Account details">
            <DetailRow icon={Mail} label="Email" value={user.email} />
            <DetailRow
              icon={Shield}
              label="Role"
              value={role.charAt(0).toUpperCase() + role.slice(1)}
            />
            <DetailRow
              icon={Shield}
              label="Status"
              value={user.is_active ? "Active" : "Inactive"}
            />
          </Section>

          <Section title="Activity & timestamps">
            <DetailRow icon={Calendar} label="Created" value={formatDateTime(user.created_at)} />
            <DetailRow icon={Clock} label="Last updated" value={formatDateTime(user.updated_at)} />
            <DetailRow icon={Clock} label="Last active" value={formatDateTime(user.last_active_at)} />
            <DetailRow icon={Clock} label="Last login" value={formatDateTime(user.last_login_at)} />
          </Section>

          {user.employee && (
            <Section title="Employee information">
              <DetailRow icon={User} label="Employee code" value={user.employee.employee_code} />
              <DetailRow icon={User} label="First name" value={user.employee.first_name} />
              <DetailRow icon={User} label="Last name" value={user.employee.last_name} />
              <DetailRow icon={Phone} label="Phone" value={user.employee.phone ?? "—"} />
              <DetailRow icon={Cake} label="Date of birth" value={formatDate(user.employee.date_of_birth)} />
              <DetailRow icon={User} label="Gender" value={user.employee.gender ?? "—"} />
            </Section>
          )}

          {user.employment && (
            <Section title="Current employment">
              <DetailRow icon={Building2} label="Team" value={user.employment.team_name ?? "—"} />
              <DetailRow icon={Briefcase} label="Designation" value={user.employment.designation ?? "—"} />
              <DetailRow icon={Building2} label="Department" value={user.employment.department ?? "—"} />
              <DetailRow icon={Briefcase} label="Employment type" value={user.employment.employment_type ?? "—"} />
              <DetailRow icon={Briefcase} label="Status" value={user.employment.employment_status ?? "—"} />
              <DetailRow icon={Calendar} label="Effective from" value={formatDate(user.employment.effective_from)} />
              <DetailRow icon={Calendar} label="Effective to" value={formatDate(user.employment.effective_to)} />
            </Section>
          )}

          {user.salary_history.length > 0 && (
            <Section title="Salary history">
              <div className="overflow-x-auto -mx-2 sm:mx-0">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/60">
                      <TableHead className="font-semibold">Base salary</TableHead>
                      <TableHead className="font-semibold">Bonus</TableHead>
                      <TableHead className="font-semibold">Allowances</TableHead>
                      <TableHead className="font-semibold">Tax deduction</TableHead>
                      <TableHead className="font-semibold">From</TableHead>
                      <TableHead className="font-semibold">To</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {user.salary_history.map((row, i) => (
                      <TableRow key={i}>
                        <TableCell>{formatCurrency(row.base_salary, row.currency)}</TableCell>
                        <TableCell>{formatCurrency(row.bonus, row.currency)}</TableCell>
                        <TableCell>{formatCurrency(row.allowances, row.currency)}</TableCell>
                        <TableCell>{formatCurrency(row.tax_deduction, row.currency)}</TableCell>
                        <TableCell>{formatDate(row.effective_from)}</TableCell>
                        <TableCell>{formatDate(row.effective_to)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Section>
          )}

          {user.performance_history.length > 0 && (
            <Section title="Performance history">
              <div className="overflow-x-auto -mx-2 sm:mx-0">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/60">
                      <TableHead className="font-semibold">Rating</TableHead>
                      <TableHead className="font-semibold">KPI score</TableHead>
                      <TableHead className="font-semibold">Review date</TableHead>
                      <TableHead className="font-semibold">Promotion</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {user.performance_history.map((row, i) => (
                      <TableRow key={i}>
                        <TableCell>{row.performance_rating ?? "—"}</TableCell>
                        <TableCell>{row.kpi_score ?? "—"}</TableCell>
                        <TableCell>{formatDate(row.review_date)}</TableCell>
                        <TableCell>{row.promotion_flag ? "Yes" : "No"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Section>
          )}

          {user.leave_records.length > 0 && (
            <Section title="Leave records">
              <div className="overflow-x-auto -mx-2 sm:mx-0">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/60">
                      <TableHead className="font-semibold">Type</TableHead>
                      <TableHead className="font-semibold">Start</TableHead>
                      <TableHead className="font-semibold">End</TableHead>
                      <TableHead className="font-semibold">Days</TableHead>
                      <TableHead className="font-semibold">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {user.leave_records.map((row, i) => (
                      <TableRow key={i}>
                        <TableCell>{row.leave_type ?? "—"}</TableCell>
                        <TableCell>{formatDate(row.start_date)}</TableCell>
                        <TableCell>{formatDate(row.end_date)}</TableCell>
                        <TableCell>{row.leave_days ?? "—"}</TableCell>
                        <TableCell>{row.approval_status ?? "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Section>
          )}

          {user.bank_details.length > 0 && (
            <Section title="Bank details">
              <div className="overflow-x-auto -mx-2 sm:mx-0">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/60">
                      <TableHead className="font-semibold">Bank</TableHead>
                      <TableHead className="font-semibold">Account number</TableHead>
                      <TableHead className="font-semibold">IFSC</TableHead>
                      <TableHead className="font-semibold">UPI ID</TableHead>
                      <TableHead className="font-semibold">Active</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {user.bank_details.map((row, i) => (
                      <TableRow key={i}>
                        <TableCell>{row.bank_name ?? "—"}</TableCell>
                        <TableCell className="font-mono text-xs">
                          {row.account_number ?? "—"}
                        </TableCell>
                        <TableCell>{row.ifsc_code ?? "—"}</TableCell>
                        <TableCell>{row.upi_id ?? "—"}</TableCell>
                        <TableCell>{row.is_active ? "Yes" : "No"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Section>
          )}

          {user.employee &&
            user.salary_history.length === 0 &&
            user.performance_history.length === 0 &&
            user.leave_records.length === 0 &&
            user.bank_details.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No salary, performance, leave, or bank records for this employee yet.
              </p>
            )}
        </CardContent>
      </Card>
      </div>
    </AdminPageFrame>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-3">
        {title}
      </h3>
      <div className="rounded-lg border border-border/60 bg-muted/20 p-3 sm:p-4">
        {children}
      </div>
    </section>
  );
}

function DetailRow({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-3 py-2 border-b border-border/50 last:border-0">
      <Icon className="h-4 w-4 shrink-0 text-muted-foreground mt-0.5" />
      <div className="min-w-0 flex-1">
        <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </dt>
        <dd className="text-sm font-medium text-foreground mt-0.5 break-all">
          {value}
        </dd>
      </div>
    </div>
  );
}
