import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown, FileText, Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import {
  listReportTemplates,
  createReportJobApi,
  downloadReportJobApi,
  type ReportTemplateSummary,
  type EntityType,
  listAdminEmployees,
  listAdminTeams,
  type EmployeeSummary,
  type AdminTeam,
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
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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

export default function AdminReportsPage() {
  const { token } = useAuth();
  const { toast } = useToast();

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [entityType, setEntityType] = useState<EntityType>("employee");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>("");
  const [employeeSearch, setEmployeeSearch] = useState<string>("");
  const [debouncedEmployeeSearch, setDebouncedEmployeeSearch] = useState<string>("");
  const [employeeOpen, setEmployeeOpen] = useState(false);
  const [selectedTeamId, setSelectedTeamId] = useState<string>("");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedEmployeeSearch(employeeSearch);
    }, 500);
    return () => clearTimeout(t);
  }, [employeeSearch]);

  const { data: templateData, isLoading: templatesLoading, error: templatesError } = useQuery({
    queryKey: ["reports", "templates"],
    queryFn: () => listReportTemplates(token),
    enabled: !!token,
  });

  const { data: teamsData, isLoading: teamsLoading } = useQuery({
    queryKey: ["admin", "teams", "all"],
    queryFn: () => listAdminTeams(token),
    enabled: !!token && entityType === "team",
  });

  const { data: employeesData, isLoading: employeesLoading } = useQuery({
    queryKey: ["admin", "employees", debouncedEmployeeSearch],
    queryFn: () =>
      listAdminEmployees(token, {
        search: debouncedEmployeeSearch,
        limit: 50,
        offset: 0,
      }),
    enabled: !!token && entityType === "employee",
  });

  const createMutation = useMutation({
    mutationFn: () => {
      const hasFrom = !!fromDate;
      const hasTo = !!toDate;
      const reportMode = hasFrom && hasTo ? "periodic" : "live";
      const reportPeriod =
        hasFrom && hasTo
          ? `${fromDate.replace(/-/g, "")}..${toDate.replace(/-/g, "")}`
          : undefined;
      return createReportJobApi(token, {
        templateId: selectedTemplateId,
        entityType,
        entityId: entityType === "employee" ? selectedEmployeeId : selectedTeamId,
        reportMode,
        reportPeriod,
      });
    },
    onSuccess: () => {
      toast({ title: "Report queued", description: "Worker will generate the Excel shortly." });
    },
    onError: (err: unknown) => {
      toast({
        title: "Failed to create report",
        description: err instanceof Error ? err.message : "Something went wrong.",
        variant: "destructive",
      });
    },
  });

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

  const templates = templateData?.templates ?? [];
  const teams = teamsData?.teams ?? [];
  const employees = employeesData?.employees ?? [];

  useEffect(() => {
    // When entity type changes or templates load, ensure template belongs to that entity
    const matchingTemplates = templates.filter((t) => templateSupportsEntity(t, entityType));
    if (!matchingTemplates.length) {
      setSelectedTemplateId("");
      return;
    }
    if (!selectedTemplateId || !matchingTemplates.some((t) => t.id === selectedTemplateId)) {
      setSelectedTemplateId(matchingTemplates[0]!.id);
    }
  }, [templates, entityType, selectedTemplateId]);

  useEffect(() => {
    // Reset entity selection when switching entity type
    setSelectedEmployeeId("");
    setSelectedTeamId("");
  }, [entityType]);

  const disabled =
    !token ||
    !selectedTemplateId ||
    (entityType === "employee" ? !selectedEmployeeId : !selectedTeamId) ||
    !fromDate ||
    createMutation.isPending ||
    templatesLoading ||
    !!templatesError;

  const error = templatesError;

  const filteredTemplates = useMemo(
    () => templates.filter((t) => templateSupportsEntity(t, entityType)),
    [templates, entityType]
  );

  const employeesById = useMemo(() => {
    const m = new Map<string, EmployeeSummary>();
    for (const e of employees) m.set(e.id, e);
    return m;
  }, [employees]);

  const selectedEmployee = selectedEmployeeId ? employeesById.get(selectedEmployeeId) : undefined;

  function templateSupportsEntity(t: ReportTemplateSummary, entity: EntityType): boolean {
    const name = t.name.toLowerCase();
    const isTeamTemplate = name.startsWith("team ") || name.includes(" team ");
    if (entity === "team") return isTeamTemplate;
    return !isTeamTemplate;
  }

  function formatEmployeeLabel(e: EmployeeSummary): string {
    return `${e.employee_code} — ${e.first_name} ${e.last_name}`;
  }

  function formatTeamNumber(name: string): string {
    const m = name.match(/^Team\\s+(\\d+)$/i);
    if (m) return String(parseInt(m[1], 10));
    return name;
  }

  return (
    <div className="w-full max-w-5xl mx-auto space-y-4 sm:space-y-6 px-2 sm:px-0 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-foreground flex items-center gap-2">
            <FileText className="h-6 w-6 sm:h-7 sm:w-7 text-muted-foreground" />
            Reports
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            First pick an entity (employee or team), then select the specific employee or team and a template to
            generate an Excel report.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base sm:text-lg">Generate report</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 sm:space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {/* 1. Entity type */}
            <div className="sm:col-span-1 lg:col-span-1">
              <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                Entity type
              </label>
              <Select value={entityType} onValueChange={(v: EntityType) => setEntityType(v)}>
                <SelectTrigger className="min-h-10">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="employee">Employee</SelectItem>
                  <SelectItem value="team">Team</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {/* 2. Employee or team selector */}
            {entityType === "employee" ? (
              <div className="sm:col-span-1 lg:col-span-1">
                <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                  Employee
                </label>
                <Popover open={employeeOpen} onOpenChange={setEmployeeOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      role="combobox"
                      aria-expanded={employeeOpen}
                      className="w-full justify-between min-h-10"
                      disabled={employeesLoading}
                    >
                      <span className={cn("truncate", !selectedEmployee && "text-muted-foreground")}>
                        {selectedEmployee ? formatEmployeeLabel(selectedEmployee) : "Select employee"}
                      </span>
                      <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="p-0 w-[--radix-popover-trigger-width]">
                    <Command shouldFilter={false}>
                      <CommandInput
                        placeholder="Search by name or code…"
                        value={employeeSearch}
                        onValueChange={(v) => setEmployeeSearch(v)}
                      />
                      <CommandList>
                        <CommandEmpty>
                          {employeesLoading ? "Loading…" : "No employees found."}
                        </CommandEmpty>
                        <CommandGroup>
                          {employees.map((e) => {
                            const selected = selectedEmployeeId === e.id;
                            return (
                              <CommandItem
                                key={e.id}
                                value={e.id}
                                onSelect={() => {
                                  setSelectedEmployeeId(e.id);
                                  setEmployeeOpen(false);
                                }}
                              >
                                <Check className={cn("mr-2 h-4 w-4", selected ? "opacity-100" : "opacity-0")} />
                                <span className="truncate">{formatEmployeeLabel(e)}</span>
                              </CommandItem>
                            );
                          })}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>
            ) : (
              <div className="sm:col-span-1 lg:col-span-1">
                <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                  Team number
                </label>
                <Select
                  value={selectedTeamId}
                  onValueChange={setSelectedTeamId}
                  disabled={teamsLoading || teams.length === 0}
                >
                  <SelectTrigger className="min-h-10">
                    <SelectValue placeholder={teamsLoading ? "Loading..." : "Select team"} />
                  </SelectTrigger>
                  <SelectContent>
                    {teams.map((t: AdminTeam) => (
                      <SelectItem key={t.id} value={t.id}>
                        {formatTeamNumber(t.name)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {/* 3. Template selector (filtered by entity type) */}
            <div className="sm:col-span-1 lg:col-span-1">
              <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                Template
              </label>
              <Select
                value={selectedTemplateId}
                onValueChange={setSelectedTemplateId}
                disabled={
                  templatesLoading ||
                  !!templatesError ||
                  filteredTemplates.length === 0 ||
                  !entityType
                }
              >
                <SelectTrigger className="min-h-10">
                  <SelectValue
                    placeholder={
                      templatesLoading
                        ? "Loading..."
                        : filteredTemplates.length === 0
                        ? "No templates for this entity"
                        : "Select template"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {filteredTemplates.map((t: ReportTemplateSummary) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-1 lg:col-span-1">
              <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                From date
              </label>
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="min-h-10"
              />
            </div>
            <div className="sm:col-span-1 lg:col-span-1">
              <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                To date (optional)
              </label>
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="min-h-10"
              />
            </div>
          </div>
          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-3 pt-1">
            <p className="text-xs text-muted-foreground max-w-xl">
              If you set both <span className="font-medium">From</span> and <span className="font-medium">To</span>, a
              periodic report is created. If you only set <span className="font-medium">From</span>, a live report is
              generated from that date up to now.
            </p>
            <Button
              type="button"
              className="min-h-10 w-full sm:w-auto"
              disabled={disabled}
              onClick={() => createMutation.mutate()}
            >
              {createMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Queuing…
                </>
              ) : (
                "Queue report"
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

