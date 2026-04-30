import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Users, Calendar, Shield, AlertCircle, ChevronRight, Trash2, Plus } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import {
  listAdminUsers,
  createAdminUser,
  deleteAdminUser,
  type AdminUser,
  type UserRole,
} from "@/lib/api";
import AdminPageFrame from "@/components/admin/AdminPageFrame";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
} from "@/components/ui/pagination";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;

/** Admin sees only HR, Finance, SDE — no Admin option. */
const ROLE_OPTIONS: { value: "all" | "hr" | "finance" | "sde"; label: string }[] = [
  { value: "all", label: "All roles" },
  { value: "hr", label: "HR" },
  { value: "finance", label: "Finance" },
  { value: "sde", label: "SDE" },
];

/** Normalize role from API (e.g. DB may return different casing). */
function toRole(value: unknown): UserRole {
  const s = String(value ?? "").toLowerCase();
  if (s === "admin" || s === "hr" || s === "finance" || s === "sde") return s;
  return "sde";
}

function RoleBadge({ role }: { role: UserRole }) {
  const variant = {
    admin: "default" as const,
    hr: "secondary" as const,
    finance: "outline" as const,
    sde: "outline" as const,
  }[role];
  const label = role.charAt(0).toUpperCase() + role.slice(1);
  return (
    <Badge variant={variant} className={cn(
      role === "hr" && "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
      role === "finance" && "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
      role === "sde" && "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30",
    )}>
      {label}
    </Badge>
  );
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function AdminUsersPage() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [roleFilter, setRoleFilter] = useState<"all" | "hr" | "finance" | "sde">("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<"hr" | "finance" | "sde">("sde");

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin", "users", page, roleFilter],
    queryFn: () =>
      listAdminUsers(token, {
        page,
        limit: PAGE_SIZE,
        role: roleFilter,
      }),
    enabled: !!token,
  });

  const users = data?.users ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const createMutation = useMutation({
    mutationFn: async () => {
      await createAdminUser(token, {
        name: newName,
        email: newEmail,
        password: newPassword,
        role: newRole,
        isActive: true,
      });
    },
    onSuccess: () => {
      setCreateOpen(false);
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setNewRole("sde");
      queryClient.invalidateQueries({ queryKey: ["admin", "users"], exact: false });
      toast({ title: "User created" });
    },
    onError: (err: unknown) => {
      toast({
        title: "Failed to create user",
        description: err instanceof Error ? err.message : "Something went wrong.",
        variant: "destructive",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (userId: string) => {
      await deleteAdminUser(token, userId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "users"], exact: false });
      toast({ title: "User deleted" });
    },
    onError: (err: unknown) => {
      toast({
        title: "Failed to delete user",
        description: err instanceof Error ? err.message : "Something went wrong.",
        variant: "destructive",
      });
    },
  });

  function handleRoleChange(value: "all" | "hr" | "finance" | "sde") {
    setRoleFilter(value);
    setPage(1);
  }

  if (error) {
    return (
      <div className="w-full max-w-4xl mx-auto space-y-6 px-2 sm:px-0 min-w-0">
        <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-foreground">Users</h1>
        <Card className="border-destructive/50 bg-destructive/5">
          <CardContent className="flex items-center gap-3 p-4 sm:p-6">
            <AlertCircle className="h-8 w-8 shrink-0 text-destructive" />
            <div>
              <p className="font-medium text-destructive">Failed to load users</p>
              <p className="text-sm text-muted-foreground">
                {error instanceof Error ? error.message : "Something went wrong."}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <AdminPageFrame containerClassName="p-3 sm:p-4">
      <div className="w-full max-w-5xl mx-auto space-y-4 sm:space-y-6 px-2 sm:px-0 min-w-0">
      <div className="flex flex-col gap-3 sm:gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-foreground flex items-center gap-2 truncate">
            <Users className="h-6 w-6 sm:h-8 sm:w-8 shrink-0" aria-hidden />
            Users
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manage HR, Finance, and SDE users across the platform.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 w-full sm:w-auto sm:items-center sm:justify-end">
          <div className="w-full sm:w-44 sm:shrink-0">
            <Select
              value={roleFilter}
              onValueChange={(v) => handleRoleChange(v as "all" | "hr" | "finance" | "sde")}
            >
              <SelectTrigger className="w-full min-h-11 touch-manipulation" aria-label="Filter by role">
                <SelectValue placeholder="Filter by role" />
              </SelectTrigger>
              <SelectContent>
                {ROLE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button
                type="button"
                className="min-h-11 touch-manipulation w-full sm:w-auto"
              >
                <Plus className="h-4 w-4 mr-2" />
                Add user
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create new user</DialogTitle>
              </DialogHeader>
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newEmail || !newPassword) return;
                  createMutation.mutate();
                }}
              >
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                    Name
                  </label>
                  <Input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                    Email
                  </label>
                  <Input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                    Temporary password
                  </label>
                  <Input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                    Role
                  </label>
                  <Select
                    value={newRole}
                    onValueChange={(v) => setNewRole(v as "hr" | "finance" | "sde")}
                  >
                    <SelectTrigger className="min-h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="hr">HR</SelectItem>
                      <SelectItem value="finance">Finance</SelectItem>
                      <SelectItem value="sde">SDE</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <DialogFooter className="mt-4">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setCreateOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={
                      createMutation.isPending || !newName || !newEmail || !newPassword
                    }
                  >
                    Create
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {isLoading ? (
        <UsersSkeleton />
      ) : users.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <Users className="h-12 w-12 text-muted-foreground/50 mb-4" />
            <p className="font-medium text-foreground">No users found</p>
            <p className="text-sm text-muted-foreground mt-1">
              {roleFilter === "all"
                ? "There are no users in the system yet."
                : `No users with role "${ROLE_OPTIONS.find((o) => o.value === roleFilter)?.label}".`}
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Desktop: scrollable table with highlighted headers and clickable rows */}
          <div className="hidden md:block rounded-lg border bg-card overflow-x-auto overflow-y-visible shadow-sm">
            <Table className="min-w-[32rem]">
              <TableHeader>
                <TableRow className="border-b-2 border-border bg-muted/60 hover:bg-muted/60">
                  <TableHead className="font-semibold text-foreground uppercase tracking-wide py-4">
                    Email
                  </TableHead>
                  <TableHead className="font-semibold text-foreground uppercase tracking-wide py-4">
                    Role
                  </TableHead>
                  <TableHead className="font-semibold text-foreground uppercase tracking-wide py-4">
                    Status
                  </TableHead>
                  <TableHead className="text-right font-semibold text-foreground uppercase tracking-wide py-4">
                    Created
                  </TableHead>
                  <TableHead className="w-10 py-4" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user) => (
                  <TableRow
                    key={user.id}
                    className={cn(
                      "cursor-pointer transition-colors hover:bg-muted/50 active:bg-muted/70",
                      "focus-within:bg-muted/50"
                    )}
                    onClick={() => navigate(`/admin/users/${user.id}`)}
                  >
                    <TableCell className="font-medium">
                      <span className="truncate block max-w-[240px]" title={user.email}>
                        {user.email}
                      </span>
                    </TableCell>
                    <TableCell>
                      <RoleBadge role={toRole(user.role)} />
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={user.is_active ? "secondary" : "destructive"}
                        className={user.is_active ? "bg-green-500/15 text-green-700 dark:text-green-400 border-green-500/30" : ""}
                      >
                        {user.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-sm">
                      {formatDate(user.created_at)}
                    </TableCell>
                    <TableCell className="w-10 text-right text-muted-foreground">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteMutation.mutate(user.id);
                          }}
                          disabled={deleteMutation.isPending}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                          <span className="sr-only">Delete user</span>
                        </Button>
                        <ChevronRight className="h-4 w-4" aria-hidden />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Mobile: cards — touch-friendly, clickable */}
          <div className="md:hidden space-y-3 pb-2">
            {users.map((user) => (
              <UserCard
                key={user.id}
                user={user}
                onClick={() => navigate(`/admin/users/${user.id}`)}
                onDelete={() => deleteMutation.mutate(user.id)}
                deleting={deleteMutation.isPending}
              />
            ))}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between flex-wrap">
            <p className="text-sm text-muted-foreground order-2 sm:order-1">
              Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
              {roleFilter !== "all" && ` (${ROLE_OPTIONS.find((o) => o.value === roleFilter)?.label})`}.
            </p>
            {totalPages > 1 && (
              <Pagination className="order-1 sm:order-2">
                <PaginationContent className="flex-wrap gap-2">
                  <PaginationItem>
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-h-11 touch-manipulation"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page <= 1}
                    >
                      Previous
                    </Button>
                  </PaginationItem>
                  <PaginationItem>
                    <span className="px-2 text-sm text-muted-foreground whitespace-nowrap">
                      Page {page} of {totalPages}
                    </span>
                  </PaginationItem>
                  <PaginationItem>
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-h-11 touch-manipulation"
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page >= totalPages}
                    >
                      Next
                    </Button>
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            )}
          </div>
        </>
      )}
      </div>
    </AdminPageFrame>
  );
}

function UserCard({
  user,
  onClick,
  onDelete,
  deleting,
}: {
  user: AdminUser;
  onClick: () => void;
  onDelete?: () => void;
  deleting?: boolean;
}) {
  return (
    <Card
      className="touch-manipulation cursor-pointer transition-colors hover:bg-muted/50 active:bg-muted/70 shadow-sm border-border/80"
      onClick={onClick}
    >
      <CardHeader className="pb-2 p-4 sm:p-6">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <CardTitle className="text-base font-medium truncate" title={user.email}>
              {user.email}
            </CardTitle>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <RoleBadge role={toRole(user.role)} />
            {onDelete && (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete();
                }}
                disabled={deleting}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
                <span className="sr-only">Delete user</span>
              </Button>
            )}
            <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-0 space-y-2 px-4 pb-4 sm:px-6 sm:pb-6">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Shield className="h-4 w-4 shrink-0" />
          <Badge
            variant={user.is_active ? "secondary" : "destructive"}
            className={cn(
              "text-xs",
              user.is_active && "bg-green-500/15 text-green-700 dark:text-green-400 border-green-500/30"
            )}
          >
            {user.is_active ? "Active" : "Inactive"}
          </Badge>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Calendar className="h-4 w-4 shrink-0" />
          <span>Joined {formatDate(user.created_at)}</span>
        </div>
      </CardContent>
    </Card>
  );
}

function UsersSkeleton() {
  return (
    <div className="space-y-4">
      <div className="hidden md:block rounded-lg border bg-card overflow-hidden">
        <div className="p-4 space-y-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="flex items-center gap-4">
              <Skeleton className="h-5 flex-1 max-w-[200px]" />
              <Skeleton className="h-6 w-16 rounded-full" />
              <Skeleton className="h-6 w-14 rounded-full" />
              <Skeleton className="h-4 w-24 ml-auto" />
            </div>
          ))}
        </div>
      </div>
      <div className="md:hidden space-y-3">
        {[1, 2, 3].map((i) => (
          <Card key={i}>
            <CardHeader>
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-6 w-16 rounded-full mt-2" />
            </CardHeader>
            <CardContent className="pt-0 space-y-2">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-4 w-28" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
