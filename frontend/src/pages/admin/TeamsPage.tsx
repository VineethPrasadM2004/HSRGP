import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Users,
  AlertCircle,
  Briefcase,
  Building2,
  UserCircle,
  ChevronDown,
  UserMinus,
  Loader2,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import {
  listAdminTeams,
  getAdminTeamsCount,
  getAdminTeamMembers,
  addAdminTeamMember,
  removeAdminTeamMember,
  listAdminTeamCandidates,
  type AdminTeam,
  type TeamMember,
  type EmployeeSummary,
} from "@/lib/api";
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
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;

/** Display "Team 81" instead of "Team 081" in the dropdown. */
function formatTeamDisplayName(name: string): string {
  const m = name.match(/^Team\s+(\d+)$/i);
  if (m) return "Team " + parseInt(m[1], 10);
  return name;
}

/** Display status with consistent capitalization (Active, Inactive, Terminated). */
function formatEmploymentStatus(status: string | null | undefined): string {
  if (status == null || status === "") return "—";
  const s = status.toLowerCase();
  if (s === "active") return "Active";
  if (s === "inactive") return "Inactive";
  if (s === "terminated") return "Terminated";
  return status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
}

export default function AdminTeamsPage() {
  const { token } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [debouncedEmployeeSearch, setDebouncedEmployeeSearch] = useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>("");
  const [removingId, setRemovingId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedEmployeeSearch(employeeSearch);
    }, 500);
    return () => clearTimeout(t);
  }, [employeeSearch]);

  const { data: teamsData, isLoading: teamsLoading, error: teamsError } = useQuery({
    queryKey: ["admin", "teams"],
    queryFn: () => listAdminTeams(token),
    enabled: !!token,
  });

  const { data: countData } = useQuery({
    queryKey: ["admin", "teams", "stats"],
    queryFn: () => getAdminTeamsCount(token),
    enabled: !!token,
  });

  const {
    data: membersData,
    isLoading: membersLoading,
    error: membersError,
  } = useQuery({
    queryKey: ["admin", "teams", selectedTeamId, page],
    queryFn: () =>
      getAdminTeamMembers(token, selectedTeamId!, { page, limit: PAGE_SIZE }),
    enabled: !!token && !!selectedTeamId,
  });

  const {
    data: employeesData,
    isLoading: employeesLoading,
  } = useQuery({
    queryKey: ["admin", "teams", selectedTeamId, "candidates", debouncedEmployeeSearch],
    queryFn: () =>
      listAdminTeamCandidates(token, selectedTeamId!, {
        search: debouncedEmployeeSearch,
        limit: 50,
      }),
    enabled: !!token && !!selectedTeamId,
  });

  const teams = teamsData?.teams ?? [];
  const totalTeams = countData?.total ?? 0;
  const team = membersData?.team;
  const members = membersData?.members ?? [];
  const totalMembers = membersData?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalMembers / PAGE_SIZE));

  const employees = employeesData?.employees ?? [];

  const addMemberMutation = useMutation({
    mutationFn: async () => {
      if (!selectedTeamId || !selectedEmployeeId) return;
      await addAdminTeamMember(token, selectedTeamId, selectedEmployeeId);
    },
    onSuccess: () => {
      setAddMemberOpen(false);
      setSelectedEmployeeId("");
      setEmployeeSearch("");
      queryClient.invalidateQueries({
        queryKey: ["admin", "teams", selectedTeamId, page],
      });
      toast({ title: "Member added to team" });
    },
    onError: (err: unknown) => {
      toast({
        title: "Failed to add member",
        description: err instanceof Error ? err.message : "Something went wrong.",
        variant: "destructive",
      });
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: async (employeeId: string) => {
      if (!selectedTeamId) return;
      await removeAdminTeamMember(token, selectedTeamId, employeeId);
    },
    onMutate: async (employeeId: string) => {
      if (!selectedTeamId) return;
      const queryKey = ["admin", "teams", selectedTeamId, page] as const;
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<{ team?: unknown; members: TeamMember[]; total: number }>(queryKey);
      queryClient.setQueryData(queryKey, (old: typeof previous) => {
        if (!old?.members) return old;
        return {
          ...old,
          members: old.members.map((m) =>
            m.id === employeeId ? { ...m, employment_status: "inactive" } : m
          ),
        };
      });
      return { previous };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["admin", "teams", selectedTeamId],
        exact: false,
      });
      toast({ title: "Status set to Inactive" });
    },
    onSettled: () => {
      setRemovingId(null);
    },
    onError: (err: unknown, _employeeId, context) => {
      if (context?.previous) {
        queryClient.setQueryData(
          ["admin", "teams", selectedTeamId, page],
          context.previous
        );
      }
      toast({
        title: "Failed to update status",
        description: err instanceof Error ? err.message : "Something went wrong.",
        variant: "destructive",
      });
    },
  });

  const error = teamsError || membersError;

  if (error) {
    return (
      <div className="w-full max-w-4xl mx-auto space-y-6 px-2 sm:px-0 min-w-0">
        <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-foreground flex items-center gap-2">
          <Users className="h-6 w-6 sm:h-8 sm:w-8 shrink-0" aria-hidden />
          Teams
        </h1>
        <Card className="border-destructive/50 bg-destructive/5">
          <CardContent className="flex items-center gap-3 p-4 sm:p-6">
            <AlertCircle className="h-8 w-8 shrink-0 text-destructive" />
            <div>
              <p className="font-medium text-destructive">Failed to load</p>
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
    <div className="w-full max-w-5xl mx-auto space-y-4 sm:space-y-6 px-2 sm:px-0 min-w-0">
      <div className="flex flex-col gap-3 sm:gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-foreground flex items-center gap-2 truncate">
            <Users className="h-6 w-6 sm:h-8 sm:w-8 shrink-0" aria-hidden />
            Teams
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            View teams and their members. Select a team to see members.
          </p>
          {totalTeams > 0 && (
            <p className="text-sm text-muted-foreground mt-0.5">
              <strong className="text-foreground">{totalTeams}</strong> team{totalTeams !== 1 ? "s" : ""} in total
            </p>
          )}
        </div>
        <div className="w-full sm:w-56 sm:shrink-0">
          <Select
            value={selectedTeamId ?? ""}
            onValueChange={(v) => {
              setSelectedTeamId(v || null);
              setPage(1);
            }}
            disabled={teamsLoading || teams.length === 0}
          >
            <SelectTrigger
              className="w-full min-h-11 touch-manipulation"
              aria-label="Select team"
            >
              <SelectValue placeholder="Select a team" />
            </SelectTrigger>
            <SelectContent>
              {teams.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {formatTeamDisplayName(t.name)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {teamsLoading ? (
        <TeamsSkeleton />
      ) : teams.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <Building2 className="h-12 w-12 text-muted-foreground/50 mb-4" />
            <p className="font-medium text-foreground">No teams yet</p>
            <p className="text-sm text-muted-foreground mt-1">
              There are no teams in the system.
            </p>
          </CardContent>
        </Card>
      ) : !selectedTeamId ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <ChevronDown className="h-12 w-12 text-muted-foreground/50 mb-4" />
            <p className="font-medium text-foreground">Select a team</p>
            <p className="text-sm text-muted-foreground mt-1">
              Use the dropdown above to choose a team and view its members.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          {team && (
            <Card className="shadow-sm border-border/80">
              <CardHeader className="pb-2 p-4 sm:p-6">
                <CardTitle className="text-lg flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-muted-foreground shrink-0" />
                  {formatTeamDisplayName(team.name)}
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  {totalMembers} member{totalMembers !== 1 ? "s" : ""}
                </p>
                <div className="mt-3">
                  <Popover open={addMemberOpen} onOpenChange={setAddMemberOpen}>
                    <PopoverTrigger asChild>
                      <Button type="button" variant="outline" size="sm" className="min-h-9">
                        Add member
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="p-0 w-[--radix-popover-trigger-width] max-w-sm">
                      <Command shouldFilter={false}>
                        <CommandInput
                          placeholder="Search employees…"
                          value={employeeSearch}
                          onValueChange={setEmployeeSearch}
                        />
                        <CommandList>
                          <CommandEmpty>
                            {employeesLoading ? "Loading…" : "No employees found."}
                          </CommandEmpty>
                          <CommandGroup>
                            {employees.map((e: EmployeeSummary) => {
                              const isSelected = selectedEmployeeId === e.id;
                              return (
                                <CommandItem
                                  key={e.id}
                                  value={e.id}
                                  onSelect={() => setSelectedEmployeeId(e.id)}
                                >
                                  <span className="truncate">
                                    {e.employee_code} — {e.first_name} {e.last_name}
                                  </span>
                                  {isSelected && (
                                    <span className="ml-2 text-xs text-muted-foreground">
                                      Selected
                                    </span>
                                  )}
                                </CommandItem>
                              );
                            })}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                      <div className="flex justify-end gap-2 border-t px-3 py-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setAddMemberOpen(false);
                            setSelectedEmployeeId("");
                          }}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={!selectedEmployeeId || addMemberMutation.isPending}
                          onClick={() => addMemberMutation.mutate()}
                        >
                          Add
                        </Button>
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              </CardHeader>
            </Card>
          )}

          {membersLoading ? (
            <MembersSkeleton />
          ) : members.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <UserCircle className="h-12 w-12 text-muted-foreground/50 mx-auto mb-4" />
                <p className="font-medium text-foreground">No members</p>
                <p className="text-sm text-muted-foreground mt-1">
                  This team has no members.
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="hidden md:block rounded-lg border bg-card overflow-x-auto shadow-sm">
                <Table className="min-w-[32rem]">
                  <TableHeader>
                    <TableRow className="border-b-2 border-border bg-muted/60 hover:bg-muted/60">
                      <TableHead className="font-semibold text-foreground uppercase tracking-wide py-4">
                        Code
                      </TableHead>
                      <TableHead className="font-semibold text-foreground uppercase tracking-wide py-4">
                        Name
                      </TableHead>
                      <TableHead className="font-semibold text-foreground uppercase tracking-wide py-4">
                        Designation
                      </TableHead>
                      <TableHead className="font-semibold text-foreground uppercase tracking-wide py-4">
                        Department
                      </TableHead>
                      <TableHead className="font-semibold text-foreground uppercase tracking-wide py-4">
                        Status
                      </TableHead>
                      <TableHead className="w-10 py-4" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {members.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell className="font-medium">{m.employee_code}</TableCell>
                        <TableCell>
                          {m.first_name} {m.last_name}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {m.designation ?? "—"}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {m.department ?? "—"}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {removingId === m.id ? (
                            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                              Updating…
                            </span>
                          ) : (
                            formatEmploymentStatus(m.employment_status)
                          )}
                        </TableCell>
                        <TableCell className="w-10 text-right">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            onClick={() => {
                              setRemovingId(m.id);
                              removeMemberMutation.mutate(m.id);
                            }}
                            disabled={
                              removeMemberMutation.isPending ||
                              (m.employment_status?.toLowerCase() === "inactive")
                            }
                          >
                            {removingId === m.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                            ) : (
                              <UserMinus className="h-4 w-4" aria-hidden />
                            )}
                            <span className="sr-only">
                              {m.employment_status?.toLowerCase() === "inactive"
                                ? "Already inactive"
                                : "Set status to inactive"}
                            </span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="md:hidden space-y-3 pb-2">
                {members.map((m) => (
                  <MemberCard
                    key={m.id}
                    member={m}
                    onRemove={() => {
                      setRemovingId(m.id);
                      removeMemberMutation.mutate(m.id);
                    }}
                    removing={removingId === m.id && removeMemberMutation.isPending}
                    removeDisabled={
                      removeMemberMutation.isPending ||
                      m.employment_status?.toLowerCase() === "inactive"
                    }
                  />
                ))}
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between flex-wrap">
                <p className="text-sm text-muted-foreground order-2 sm:order-1">
                  Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, totalMembers)} of{" "}
                  {totalMembers}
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
        </>
      )}
    </div>
  );
}

function MemberCard({
  member,
  onRemove,
  removing,
  removeDisabled,
}: {
  member: TeamMember;
  onRemove?: () => void;
  removing?: boolean;
  removeDisabled?: boolean;
}) {
  return (
    <Card className="touch-manipulation shadow-sm border-border/80">
      <CardHeader className="pb-2 p-4 sm:p-6">
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base font-medium">
              {member.first_name} {member.last_name}
            </CardTitle>
            <span className="text-sm font-mono text-muted-foreground">
              {member.employee_code}
            </span>
          </div>
          {onRemove && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8 text-muted-foreground hover:text-destructive"
              onClick={onRemove}
              disabled={removeDisabled}
            >
              {removing ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <UserMinus className="h-4 w-4" aria-hidden />
              )}
              <span className="sr-only">
                {member.employment_status?.toLowerCase() === "inactive"
                  ? "Already inactive"
                  : "Set status to inactive"}
              </span>
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="pt-0 space-y-2 px-4 pb-4 sm:px-6 sm:pb-6">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Briefcase className="h-4 w-4 shrink-0" />
          <span>{member.designation ?? "—"}</span>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Building2 className="h-4 w-4 shrink-0" />
          <span>{member.department ?? "—"}</span>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <UserCircle className="h-4 w-4 shrink-0" />
          {removing ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Updating…
            </span>
          ) : (
            <span>{formatEmploymentStatus(member.employment_status)}</span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function TeamsSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-11 w-full max-w-xs rounded-md" />
      <Skeleton className="h-32 w-full rounded-lg" />
    </div>
  );
}

function MembersSkeleton() {
  return (
    <div className="space-y-4">
      <div className="hidden md:block rounded-lg border bg-card overflow-hidden">
        <div className="p-4 space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center gap-4">
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-5 flex-1 max-w-[160px]" />
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-5 w-28" />
            </div>
          ))}
        </div>
      </div>
      <div className="md:hidden space-y-3">
        {[1, 2, 3].map((i) => (
          <Card key={i}>
            <CardHeader>
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-20 mt-2" />
            </CardHeader>
            <CardContent className="pt-0 space-y-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
