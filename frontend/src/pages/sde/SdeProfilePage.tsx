import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Briefcase,
  Building2,
  Camera,
  CreditCard,
  Loader2,
  Mail,
  Pencil,
  Phone,
  User,
  Calendar,
  TrendingUp,
  Palmtree,
  Clock,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/contexts/AuthContext";
import * as api from "@/lib/api";
import { avatarUrlForDisplay } from "@/lib/api";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";

function fmtDate(s: string | null | undefined) {
  if (!s) return "—";
  try {
    return new Date(s + (s.length <= 10 ? "T12:00:00Z" : "")).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return s;
  }
}

function fmtMoney(n: number | null | undefined, cur?: string | null) {
  if (n == null) return "—";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: cur || "USD",
    maximumFractionDigits: 0,
  }).format(Number(n));
}

export default function SdeProfilePage() {
  const { token, user, setUser } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);

  const [editing, setEditing] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [uploading, setUploading] = useState(false);

  const {
    data: overview,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["me", "profile-overview"],
    queryFn: () => api.getMeProfileOverview(token),
    enabled: !!token,
  });

  useEffect(() => {
    if (overview?.employee) {
      setFirstName(overview.employee.first_name);
      setLastName(overview.employee.last_name);
      setPhone(overview.employee.phone ?? "");
    }
  }, [overview?.employee]);

  useEffect(() => {
    if (user?.display_name != null) setDisplayName(user.display_name);
    else if (user?.email) setDisplayName(user.email.split("@")[0] ?? "");
  }, [user]);

  const saveProfile = useMutation({
    mutationFn: async () => {
      await api.putMeEmployeeProfile(token, {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone: phone.trim() || null,
      });
      if (displayName.trim() && token) {
        await api.updateAccount(token, { display_name: displayName.trim() });
      }
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["me", "profile-overview"] });
      const u = await api.getMe(token);
      setUser({ ...u, avatarUrl: u.avatarUrl ?? user?.avatarUrl });
      setEditing(false);
      toast({ title: "Profile saved" });
    },
    onError: (e: Error) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  async function onAvatar(f: File) {
    if (!token || !f.type.startsWith("image/")) return;
    if (f.size > 5 * 1024 * 1024) {
      toast({ title: "Image must be under 5MB", variant: "destructive" });
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result as string);
        r.onerror = reject;
        r.readAsDataURL(f);
      });
      const { avatarUrl } = await api.uploadAvatar(token, dataUrl);
      const u = await api.getMe(token);
      setUser({ ...u, avatarUrl: avatarUrl ?? u.avatarUrl ?? null });
      toast({ title: "Photo updated" });
    } catch (e) {
      toast({
        title: "Upload failed",
        description: e instanceof Error ? e.message : "",
        variant: "destructive",
      });
    } finally {
      setUploading(false);
    }
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 px-2 sm:px-4 pb-8">
        <Skeleton className="h-48 w-full rounded-2xl" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-40 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !overview?.employee) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12 text-center">
        <Card className="border-destructive/30">
          <CardHeader>
            <CardTitle>No employee profile</CardTitle>
            <CardDescription>
              {error instanceof Error
                ? error.message
                : "Your account is not linked to an employee record in HR. Contact your administrator."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={() => refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const emp = overview.employee;
  const ec = overview.employment_current;
  const att = overview.attendance_month;
  const monthLabel = new Date(att.year, att.month - 1).toLocaleString(undefined, {
    month: "long",
    year: "numeric",
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6 sm:space-y-8 px-2 sm:px-4 pb-10">
      {/* Hero */}
      <Card className="overflow-hidden border-0 shadow-lg bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white">
        <CardContent className="p-6 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
              <div className="relative shrink-0">
                <Avatar className="h-24 w-24 sm:h-28 sm:w-28 border-4 border-white/20 shadow-xl">
                  {user?.avatarUrl ? (
                    <AvatarImage
                      src={avatarUrlForDisplay(user.avatarUrl) ?? user.avatarUrl}
                      alt=""
                      className="object-cover"
                    />
                  ) : null}
                  <AvatarFallback className="bg-white/10 text-2xl font-bold text-white">
                    {emp.first_name?.[0]}
                    {emp.last_name?.[0]}
                  </AvatarFallback>
                </Avatar>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void onAvatar(f);
                    e.target.value = "";
                  }}
                />
                <Button
                  size="icon"
                  variant="secondary"
                  className="absolute -bottom-1 -right-1 h-10 w-10 rounded-full shadow-md touch-manipulation"
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                  aria-label="Change photo"
                >
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                </Button>
              </div>
              <div className="text-center sm:text-left min-w-0">
                <p className="text-sm uppercase tracking-widest text-slate-400 font-medium">Employee</p>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight truncate">
                  {emp.first_name} {emp.last_name}
                </h1>
                <div className="mt-2 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <Badge variant="secondary" className="bg-white/15 text-white border-0">
                    {emp.employee_code}
                  </Badge>
                  <Badge variant="outline" className="border-white/30 text-white">
                    SDE
                  </Badge>
                </div>
                <p className="mt-3 flex items-center justify-center sm:justify-start gap-2 text-sm text-slate-300">
                  <Mail className="h-4 w-4 shrink-0" />
                  <span className="truncate">{user?.email}</span>
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              className="w-full sm:w-auto touch-manipulation min-h-11"
              onClick={() => (editing ? saveProfile.mutate() : setEditing(true))}
              disabled={saveProfile.isPending}
            >
              {editing ? (
                saveProfile.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : null
              ) : (
                <Pencil className="h-4 w-4 mr-2" />
              )}
              {editing ? "Save changes" : "Edit profile"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {editing && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Edit details</CardTitle>
            <CardDescription>Updates sync to HR records and your display name.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="fn">First name</Label>
              <Input id="fn" value={firstName} onChange={(e) => setFirstName(e.target.value)} className="min-h-11" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ln">Last name</Label>
              <Input id="ln" value={lastName} onChange={(e) => setLastName(e.target.value)} className="min-h-11" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ph">Phone</Label>
              <Input
                id="ph"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="min-h-11"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dn">Display name</Label>
              <Input
                id="dn"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="min-h-11"
              />
            </div>
            <div className="sm:col-span-2 flex gap-2">
              <Button variant="outline" onClick={() => setEditing(false)} className="min-h-11">
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <User className="h-4 w-4 text-primary" />
              Personal
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between gap-2 border-b border-border/60 pb-2">
              <span className="text-muted-foreground">Date of birth</span>
              <span className="font-medium text-right">{fmtDate(emp.date_of_birth)}</span>
            </div>
            <div className="flex justify-between gap-2 border-b border-border/60 pb-2">
              <span className="text-muted-foreground">Gender</span>
              <span className="font-medium capitalize text-right">{emp.gender ?? "—"}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground flex items-center gap-1">
                <Phone className="h-3.5 w-3.5" /> Phone
              </span>
              <span className="font-medium text-right break-all">{emp.phone ?? "—"}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-1">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-primary" />
              Current role
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {ec ? (
              <>
                <div className="flex items-start gap-2">
                  <Building2 className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                  <div>
                    <p className="font-semibold">{ec.designation ?? "—"}</p>
                    <p className="text-muted-foreground">{ec.department ?? "—"}</p>
                    <p className="text-muted-foreground text-xs mt-1">{ec.team_name ?? "No team"}</p>
                  </div>
                </div>
                <Separator />
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline">{ec.employment_type?.replace("_", " ") ?? "—"}</Badge>
                  <Badge
                    variant={ec.employment_status === "active" ? "default" : "secondary"}
                    className={cn(ec.employment_status === "active" && "bg-emerald-600")}
                  >
                    {ec.employment_status ?? "—"}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  Since {fmtDate(ec.effective_from)}
                  {ec.effective_to ? ` → ${fmtDate(ec.effective_to)}` : ""}
                </p>
              </>
            ) : (
              <p className="text-muted-foreground">No employment record on file.</p>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-1">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-primary" />
              Compensation
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {overview.salary_current ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">Base</p>
                    <p className="font-semibold tabular-nums">
                      {fmtMoney(overview.salary_current.base_salary, overview.salary_current.currency)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">Bonus</p>
                    <p className="font-semibold tabular-nums">
                      {fmtMoney(overview.salary_current.bonus, overview.salary_current.currency)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">Allowances</p>
                    <p className="font-semibold tabular-nums">
                      {fmtMoney(overview.salary_current.allowances, overview.salary_current.currency)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">Tax</p>
                    <p className="font-semibold tabular-nums">
                      {fmtMoney(overview.salary_current.tax_deduction, overview.salary_current.currency)}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground pt-1">
                  Effective {fmtDate(overview.salary_current.effective_from)}
                </p>
              </>
            ) : (
              <p className="text-muted-foreground">No salary band on file.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-primary" />
              Latest review
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {overview.performance_latest?.review_date ? (
              <div className="space-y-2">
                <p className="text-2xl font-bold tabular-nums">
                  {overview.performance_latest.kpi_score ?? "—"}
                  <span className="text-sm font-normal text-muted-foreground ml-2">KPI</span>
                </p>
                <p>
                  Rating:{" "}
                  <strong>{overview.performance_latest.performance_rating ?? "—"}</strong> / 5
                </p>
                <p className="text-muted-foreground text-xs">
                  {fmtDate(overview.performance_latest.review_date)}
                  {overview.performance_latest.promotion_flag ? (
                    <Badge className="ml-2">Promotion</Badge>
                  ) : null}
                </p>
              </div>
            ) : (
              <p className="text-muted-foreground">No performance reviews yet.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Palmtree className="h-4 w-4 text-primary" />
              Leave (YTD)
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm space-y-2">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Approved days</span>
              <span className="font-semibold tabular-nums">{overview.leave_approved_days_ytd}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Pending requests</span>
              <span className="font-semibold">{overview.leave_pending_count}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Clock className="h-4 w-4 text-primary" />
              Attendance
            </CardTitle>
            <CardDescription>{monthLabel} (weekdays recorded)</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              {[
                { label: "Present", v: att.present, className: "text-emerald-600" },
                { label: "WFH", v: att.wfh, className: "text-blue-600" },
                { label: "Leave", v: att.on_leave, className: "text-amber-600" },
                { label: "Absent", v: att.absent, className: "text-red-600" },
              ].map((x) => (
                <div key={x.label} className="rounded-xl bg-muted/40 p-3 text-center">
                  <p className={cn("text-xl font-bold tabular-nums", x.className)}>{x.v}</p>
                  <p className="text-xs text-muted-foreground">{x.label}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {overview.bank && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <CreditCard className="h-5 w-5" />
              Bank (masked)
            </CardTitle>
            <CardDescription>Last digits only for security.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-6 text-sm">
            <div>
              <p className="text-muted-foreground text-xs">Bank</p>
              <p className="font-medium">{overview.bank.bank_name ?? "—"}</p>
            </div>
            <div>
              <p className="text-muted-foreground text-xs">Account</p>
              <p className="font-mono tracking-wider">•••• {overview.bank.account_last4 ?? "—"}</p>
            </div>
            <div>
              <p className="text-muted-foreground text-xs">IFSC</p>
              <p className="font-mono">{overview.bank.ifsc_code ?? "—"}</p>
            </div>
            {overview.bank.upi_id ? (
              <div>
                <p className="text-muted-foreground text-xs">UPI</p>
                <p className="font-medium break-all">{overview.bank.upi_id}</p>
              </div>
            ) : null}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Calendar className="h-5 w-5" />
            Employment history
          </CardTitle>
          <CardDescription>All positions from HR records.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto -mx-2 px-2 sm:mx-0 sm:px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-[100px]">Team</TableHead>
                <TableHead className="min-w-[100px]">Role</TableHead>
                <TableHead className="hidden sm:table-cell">Dept</TableHead>
                <TableHead className="min-w-[90px]">From</TableHead>
                <TableHead className="min-w-[90px]">To</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {overview.employment_history.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground">
                    No history
                  </TableCell>
                </TableRow>
              ) : (
                overview.employment_history.map((row, i) => (
                  <TableRow key={i}>
                    <TableCell className="font-medium">{row.team_name ?? "—"}</TableCell>
                    <TableCell>{row.designation ?? "—"}</TableCell>
                    <TableCell className="hidden sm:table-cell text-muted-foreground">
                      {row.department ?? "—"}
                    </TableCell>
                    <TableCell className="tabular-nums text-sm">{fmtDate(row.effective_from)}</TableCell>
                    <TableCell className="tabular-nums text-sm">{fmtDate(row.effective_to)}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
