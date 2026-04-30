/** Backend serves all API routes under /api (e.g. /api/auth/me). */
function getBaseUrl(): string {
  const base = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");
  return base.endsWith("/api") ? base : `${base || "http://localhost:4000"}/api`;
}

/** Public accessor for consistent API base URL (always ends with /api). */
export function apiBaseUrl(): string {
  return getBaseUrl();
}

/** API origin (no /api path) — used so avatar URLs always point to the backend. */
function getApiOrigin(): string {
  const base = getBaseUrl();
  return base.replace(/\/api\/?$/, "") || "http://localhost:4000";
}

/**
 * Use this for avatar image src. Rewrites avatar URLs to the API origin so they load
 * even when the backend returned a wrong origin (e.g. frontend port).
 */
export function avatarUrlForDisplay(url: string | null | undefined): string | null | undefined {
  if (!url || typeof url !== "string") return url;
  try {
    const origin = getApiOrigin();
    const parsed = new URL(url);
    if (parsed.origin === origin) return url;
    return `${origin}${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
}

/** Same key as AuthContext – used so we always send a token when one exists. */
const TOKEN_KEY = "report_platform_token";

function getToken(token?: string | null): string {
  const t = token ?? (typeof localStorage !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null);
  if (!t) throw new Error("Not authenticated");
  return t;
}

/** Backend expects exactly "Bearer <token>". */
function authHeaders(token?: string | null): Record<string, string> {
  return { Authorization: `Bearer ${getToken(token)}` };
}

export type UserRole = "admin" | "hr" | "finance" | "sde";

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  display_name?: string | null;
  last_active_at?: string | null;
  last_login_at?: string | null;
  avatar_url?: string | null;
  avatarUrl?: string | null;
  created_at?: string | null;
  is_active?: boolean;
}

export async function getAccount(token?: string | null): Promise<{ user: AuthUser }> {
  const u = await getMe(token);
  return { user: u };
}

export async function updateAccount(
  token: string | null | undefined,
  data: { display_name?: string | null; email?: string }
): Promise<{ user: AuthUser }> {
  const res = await fetch(`${getBaseUrl()}/auth/me`, {
    method: "PATCH",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new Error(d?.error ?? "Update failed");
  }
  return res.json();
}

export async function changePassword(
  token: string,
  current_password: string,
  new_password: string
): Promise<void> {
  const res = await fetch(`${getBaseUrl()}/me/change-password`, {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ current_password, new_password }),
  });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new Error(d?.error ?? "Failed to change password");
  }
}

export interface Device {
  id: string;
  device_id: string;
  device_name: string | null;
  ip_address: string | null;
  user_agent: string | null;
  last_active_at: string | null;
  created_at: string;
}

export async function getDevices(token: string): Promise<{ devices: Device[] }> {
  const res = await fetch(`${getBaseUrl()}/me/devices`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error("Failed to load devices");
  return res.json();
}

export async function logoutDevice(token: string, deviceRowId: string): Promise<void> {
  const res = await fetch(`${getBaseUrl()}/me/devices/${deviceRowId}/logout`, {
    method: "POST",
    headers: authHeaders(token),
  });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new Error(d?.error ?? "Failed to logout device");
  }
}

export interface LoginHistoryEntry {
  id: string;
  device_id: string | null;
  device_type: string | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export async function getLoginHistory(
  token: string,
  limit?: number
): Promise<{ history: LoginHistoryEntry[] }> {
  const url = limit != null ? `${getBaseUrl()}/me/login-history?limit=${limit}` : `${getBaseUrl()}/me/login-history`;
  const res = await fetch(url, { headers: authHeaders(token) });
  if (!res.ok) throw new Error("Failed to load login history");
  return res.json();
}

export async function getPermissions(token: string): Promise<{ permissions: string[] }> {
  const res = await fetch(`${getBaseUrl()}/me/permissions`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error("Failed to load permissions");
  return res.json();
}

// --- Notifications (in-app) ---

export type NotificationSeverity = "info" | "success" | "warning" | "critical";

export interface MyNotification {
  id: string;
  created_by: string | null;
  title: string;
  body: string;
  severity: NotificationSeverity;
  created_at: string;
  expires_at: string | null;
  metadata: unknown;
  read_at: string | null;
  targets: Array<"hr" | "finance" | "sde">;
}

export async function listMyNotifications(
  token: string | null | undefined,
  params?: { limit?: number }
): Promise<{ notifications: MyNotification[] }> {
  const url = new URL(`${getBaseUrl()}/me/notifications`);
  if (params?.limit != null) url.searchParams.set("limit", String(params.limit));
  const res = await fetch(url.toString(), { headers: authHeaders(token) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error ?? "Failed to load notifications");
  return data;
}

export async function markMyNotificationRead(
  token: string | null | undefined,
  id: string
): Promise<void> {
  const res = await fetch(`${getBaseUrl()}/me/notifications/${encodeURIComponent(id)}/read`, {
    method: "POST",
    headers: authHeaders(token),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error ?? "Failed to mark notification as read");
  }
}

export interface LoginBody {
  email: string;
  password: string;
  deviceId?: string;
  deviceName?: string;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}

export async function login(body: LoginBody): Promise<LoginResponse> {
  const url = `${getBaseUrl()}/auth/login`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: body.email,
      password: body.password,
      deviceId: body.deviceId ?? undefined,
      deviceName: body.deviceName ?? undefined,
    }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const msg = data?.error ?? (res.status === 404 ? "Login endpoint not found. Is the API running at " + url + "?" : "Login failed");
    throw new Error(msg);
  }
  return res.json();
}

export async function getMe(token?: string | null): Promise<AuthUser> {
  const res = await fetch(`${getBaseUrl()}/auth/me`, {
    headers: authHeaders(token),
  });
  if (!res.ok) throw new Error("Unauthorized");
  const data = await res.json();
  return data.user;
}

export async function uploadAvatar(token: string | null | undefined, imageDataUrl: string): Promise<{ avatarUrl?: string }> {
  const res = await fetch(`${getBaseUrl()}/auth/avatar`, {
    method: "POST",
    headers: {
      ...authHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ image: imageDataUrl }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error ?? "Upload failed");
  }
  return res.json();
}

// --- Reports & templates ---

export interface ReportTemplateSummary {
  id: string;
  name: string;
  version: number;
  config: unknown;
  is_active: boolean;
  created_at: string;
}

export type EntityType = "employee" | "team";
export type ReportMode = "periodic" | "live";
export type ReportStatus = "queued" | "processing" | "waiting_dependencies" | "done" | "failed";

export interface ReportJobSummary {
  id: string;
  entity_id: string;
  entity_type: EntityType;
  requested_by: string | null;
  template_id: string | null;
   template_name: string | null;
  audience_roles?: Array<"hr" | "finance" | "sde">;
  report_mode: ReportMode;
  report_period: string | null;
  status: ReportStatus;
  retry_count: number;
  max_retries: number;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export async function listAdminReportJobs(
  token: string | null | undefined,
  params?: { limit?: number }
): Promise<{ reports: ReportJobSummary[] }> {
  const url = new URL(`${getBaseUrl()}/admin/reports`);
  if (params?.limit != null) url.searchParams.set("limit", String(params.limit));
  const res = await fetch(url.toString(), { headers: authHeaders(token) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error ?? "Failed to load report jobs");
  }
  return data;
}

export async function listAdminFailedReportJobs(
  token: string | null | undefined,
  params?: { limit?: number }
): Promise<{ reports: ReportJobSummary[] }> {
  const url = new URL(`${getBaseUrl()}/admin/reports/failed`);
  if (params?.limit != null) url.searchParams.set("limit", String(params.limit));
  const res = await fetch(url.toString(), { headers: authHeaders(token) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error ?? "Failed to load failed jobs");
  }
  return data;
}

export async function retryAdminReportJob(
  token: string | null | undefined,
  id: string
): Promise<void> {
  const res = await fetch(`${getBaseUrl()}/admin/reports/${encodeURIComponent(id)}/retry`, {
    method: "POST",
    headers: authHeaders(token),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error ?? "Failed to retry job");
  }
}

export async function createRoleReportFromAdmin(
  token: string | null | undefined,
  body: {
    targetRoles?: Array<"hr" | "finance" | "sde">;
    targetUserId?: string | null;
    templateId: string;
    entityType: EntityType;
    entityId: string;
    reportMode: ReportMode;
    reportPeriod?: string | null;
  }
): Promise<{ jobId: string; notificationId: string }> {
  const res = await fetch(`${getBaseUrl()}/admin/notifications/reports`, {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error ?? "Failed to generate report");
  }
  return data;
}

export async function deleteAdminReportJob(
  token: string | null | undefined,
  id: string
): Promise<void> {
  const res = await fetch(`${getBaseUrl()}/admin/reports/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error ?? "Failed to delete report job");
  }
}

export async function setAdminReportVisibility(
  token: string | null | undefined,
  id: string,
  roles: Array<"hr" | "finance" | "sde">
): Promise<void> {
  const res = await fetch(`${getBaseUrl()}/admin/reports/${encodeURIComponent(id)}/visible`, {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ roles }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error ?? "Failed to update visibility");
  }
}

export interface ReportJobWithArtifact {
  id: string;
  status: ReportStatus;
  entityType: EntityType;
  entityId: string;
  templateId: string;
  reportMode: ReportMode;
  reportPeriod: string | null;
  dataLastModified: string | null;
  requestedBy: string | null;
  createdAt: string;
  updatedAt: string;
  errorMessage: string | null;
  file: {
    id: string;
    url: string;
    format: string | null;
    size: number | null;
    generatedAt: string;
  } | null;
}

export interface EmployeeSummary {
  id: string;
  user_id: string | null;
  employee_code: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  date_of_birth: string | null;
  gender: string | null;
  created_at: string;
  updated_at: string;
}

export async function listAdminEmployees(
  token: string | null | undefined,
  params?: { search?: string; limit?: number; offset?: number; roles?: Array<"hr" | "finance" | "sde"> }
): Promise<{ employees: EmployeeSummary[] }> {
  const url = new URL(`${getBaseUrl()}/admin/employees`);
  if (params?.search) url.searchParams.set("search", params.search);
  if (params?.roles?.length) url.searchParams.set("roles", params.roles.join(","));
  if (params?.limit != null) url.searchParams.set("limit", String(params.limit));
  if (params?.offset != null) url.searchParams.set("offset", String(params.offset));
  const res = await fetch(url.toString(), { headers: authHeaders(token) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error ?? "Failed to load employees");
  }
  return data;
}

export async function listReportTemplates(token?: string | null, limit = 50): Promise<{
  templates: ReportTemplateSummary[];
}> {
  const url = new URL(`${getBaseUrl()}/reports/templates`);
  if (limit) url.searchParams.set("limit", String(limit));
  const res = await fetch(url.toString(), { headers: authHeaders(token) });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new Error(d?.error ?? "Failed to load report templates");
  }
  return res.json();
}

export async function createReportJobApi(
  token: string | null | undefined,
  body: {
    templateId: string;
    entityType: EntityType;
    entityId: string;
    reportMode: ReportMode;
    reportPeriod?: string | null;
    dataLastModified?: string | null;
  }
): Promise<{ jobId: string; status: ReportStatus }> {
  const payload: typeof body = {
    ...body,
    dataLastModified:
      body.reportMode === "live"
        ? body.dataLastModified ?? new Date().toISOString()
        : body.dataLastModified ?? null,
  };
  const res = await fetch(`${getBaseUrl()}/reports`, {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error ?? "Failed to create report job");
  }
  return {
    jobId: data.jobId,
    status: data.status,
  };
}

export async function getReportJobByIdApi(
  token: string | null | undefined,
  id: string
): Promise<ReportJobWithArtifact> {
  const res = await fetch(`${getBaseUrl()}/reports/jobs/${encodeURIComponent(id)}`, {
    headers: authHeaders(token),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 404) throw new Error("Job not found");
    throw new Error(data?.error ?? "Failed to load report job");
  }
  return data as ReportJobWithArtifact;
}

export async function downloadReportJobApi(
  token: string | null | undefined,
  id: string
): Promise<{ url: string; format: string | null; size: number | null; generatedAt: string }> {
  const res = await fetch(`${getBaseUrl()}/reports/jobs/${encodeURIComponent(id)}/download`, {
    headers: authHeaders(token),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 409) throw new Error(data?.error ?? "Report not ready");
    throw new Error(data?.error ?? "Failed to get download URL");
  }
  return data;
}

// --- SDE: full profile (DB) + my report jobs ---

export interface MeEmploymentRow {
  team_name: string | null;
  designation: string | null;
  department: string | null;
  employment_type: string | null;
  employment_status: string | null;
  effective_from: string;
  effective_to: string | null;
}

export interface MeProfileOverview {
  employee: {
    id: string;
    user_id: string | null;
    employee_code: string;
    first_name: string;
    last_name: string;
    phone: string | null;
    date_of_birth: string | null;
    gender: string | null;
    created_at: string;
    updated_at: string;
  } | null;
  employment_current: MeEmploymentRow | null;
  employment_history: MeEmploymentRow[];
  bank: {
    bank_name: string | null;
    account_last4: string | null;
    ifsc_code: string | null;
    upi_id: string | null;
  } | null;
  salary_current: {
    base_salary: number | null;
    bonus: number | null;
    allowances: number | null;
    tax_deduction: number | null;
    currency: string | null;
    effective_from: string;
    effective_to: string | null;
  } | null;
  performance_latest: {
    review_date: string | null;
    performance_rating: number | null;
    kpi_score: string | null;
    promotion_flag: boolean | null;
  } | null;
  leave_pending_count: number;
  leave_approved_days_ytd: number;
  attendance_month: {
    year: number;
    month: number;
    present: number;
    wfh: number;
    absent: number;
    on_leave: number;
  };
}

export async function getMeProfileOverview(token: string | null | undefined): Promise<MeProfileOverview> {
  const res = await fetch(`${getBaseUrl()}/me/profile/overview`, { headers: authHeaders(token) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error ?? "Failed to load profile");
  }
  return data.overview as MeProfileOverview;
}

export interface MeMetrics {
  employee_id: string;
  attendance_last_6_months: Array<{
    month: string; // YYYY-MM
    present: number;
    wfh: number;
    absent: number;
    leave: number;
  }>;
  leaves_last_6_months: Array<{
    month: string; // YYYY-MM
    approved_days: number;
    pending_days: number;
    rejected_days: number;
    requests: number;
  }>;
  salary_history: Array<{
    id: string;
    employee_id: string;
    base_salary: number | null;
    bonus: number | null;
    allowances: number | null;
    tax_deduction: number | null;
    currency: string | null;
    effective_from: string;
    effective_to: string | null;
    last_modified: string | null;
    created_at: string;
  }>;
  performance_last_6: Array<{
    review_date: string | null;
    performance_rating: number | null;
    kpi_score: number | null;
    promotion_flag: boolean;
  }>;
}

export async function getMeMetrics(token: string | null | undefined): Promise<MeMetrics> {
  const res = await fetch(`${getBaseUrl()}/me/metrics`, { headers: authHeaders(token) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error ?? "Failed to load metrics");
  return data.metrics as MeMetrics;
}

export async function putMeEmployeeProfile(
  token: string | null | undefined,
  body: { first_name?: string; last_name?: string; phone?: string | null }
): Promise<{ profile: MeProfileOverview["employee"] }> {
  const res = await fetch(`${getBaseUrl()}/me/profile`, {
    method: "PUT",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error ?? "Update failed");
  return data;
}

export interface MyReportJobRow {
  id: string;
  entity_id: string;
  entity_type: string;
  template_id: string | null;
  template_name: string | null;
  report_mode: string;
  report_period: string | null;
  status: string;
  checksum: string;
  created_at: string;
  updated_at: string;
}

export async function listMyReportJobs(
  token: string | null | undefined,
  params?: { limit?: number; offset?: number }
): Promise<{ reports: MyReportJobRow[] }> {
  const url = new URL(`${getBaseUrl()}/me/reports`);
  if (params?.limit != null) url.searchParams.set("limit", String(params.limit));
  if (params?.offset != null) url.searchParams.set("offset", String(params.offset));
  const res = await fetch(url.toString(), { headers: authHeaders(token) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error ?? "Failed to load reports");
  return data;
}

export async function deleteMyReportJobApi(
  token: string | null | undefined,
  id: string
): Promise<void> {
  const res = await fetch(`${getBaseUrl()}/me/reports/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error ?? "Failed to delete report");
}

// --- Admin users (requires users:view permission) ---

export interface AdminUser {
  id: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminUserDetail {
  id: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  display_name: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
  last_active_at: string | null;
  last_login_at: string | null;
}

export interface AdminUserEmployee {
  id: string;
  employee_code: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  date_of_birth: string | null;
  gender: string | null;
}

export interface AdminUserEmployment {
  team_name: string | null;
  designation: string | null;
  department: string | null;
  employment_type: string | null;
  employment_status: string | null;
  effective_from: string;
  effective_to: string | null;
}

export interface AdminUserSalaryRow {
  base_salary: number | null;
  bonus: number | null;
  allowances: number | null;
  tax_deduction: number | null;
  currency: string | null;
  effective_from: string;
  effective_to: string | null;
}

export interface AdminUserPerformanceRow {
  performance_rating: number | null;
  kpi_score: number | null;
  review_date: string | null;
  promotion_flag: boolean;
}

export interface AdminUserLeaveRow {
  leave_type: string | null;
  start_date: string | null;
  end_date: string | null;
  leave_days: number | null;
  approval_status: string | null;
}

export interface AdminUserBankRow {
  bank_name: string | null;
  account_number: string | null;
  ifsc_code: string | null;
  upi_id: string | null;
  is_active: boolean;
}

export interface AdminFullUserDetail extends AdminUserDetail {
  employee: AdminUserEmployee | null;
  employment: AdminUserEmployment | null;
  salary_history: AdminUserSalaryRow[];
  performance_history: AdminUserPerformanceRow[];
  leave_records: AdminUserLeaveRow[];
  bank_details: AdminUserBankRow[];
}

export interface ListAdminUsersParams {
  page?: number;
  limit?: number;
  role?: "all" | UserRole;
}

export async function listAdminUsers(
  token?: string | null,
  params?: ListAdminUsersParams
): Promise<{ users: AdminUser[]; total: number }> {
  const page = params?.page ?? 1;
  const limit = params?.limit ?? 20;
  const role = params?.role && params.role !== "all" ? params.role : undefined;
  const url = new URL(`${getBaseUrl()}/admin/users`);
  url.searchParams.set("page", String(page));
  url.searchParams.set("limit", String(limit));
  if (role) url.searchParams.set("role", role);
  const res = await fetch(url.toString(), { headers: authHeaders(token) });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error ?? "Failed to load users");
  }
  return res.json();
}

export interface AdminUsersCounts {
  admin: number;
  hr: number;
  finance: number;
  sde: number;
  total: number;
}

export async function getAdminUsersStats(token?: string | null): Promise<AdminUsersCounts> {
  const res = await fetch(`${getBaseUrl()}/admin/users/stats`, {
    headers: authHeaders(token),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error ?? "Failed to load user stats");
  }
  return res.json();
}

export async function getAdminUserById(
  token: string | null | undefined,
  userId: string
): Promise<AdminUserDetail> {
  const res = await fetch(`${getBaseUrl()}/admin/users/${encodeURIComponent(userId)}`, {
    headers: authHeaders(token),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    if (res.status === 404) throw new Error("User not found");
    throw new Error(data?.error ?? "Failed to load user");
  }
  const json = await res.json();
  return json.user;
}

export async function getAdminUserFullById(
  token: string | null | undefined,
  userId: string
): Promise<AdminFullUserDetail> {
  const res = await fetch(
    `${getBaseUrl()}/admin/users/${encodeURIComponent(userId)}/full`,
    { headers: authHeaders(token) }
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    if (res.status === 404) throw new Error("User not found");
    throw new Error(data?.error ?? "Failed to load user");
  }
  const json = await res.json();
  return json.user;
}

export async function createAdminUser(
  token: string | null | undefined,
  body: {
    name?: string;
    email: string;
    password: string;
    role: "admin" | "hr" | "finance" | "sde";
    isActive?: boolean;
  }
): Promise<{ user: AdminUser }> {
  const res = await fetch(`${getBaseUrl()}/admin/users`, {
    method: "POST",
    headers: {
      ...authHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error ?? "Failed to create user");
  }
  return res.json();
}

export async function deleteAdminUser(
  token: string | null | undefined,
  userId: string
): Promise<void> {
  const res = await fetch(`${getBaseUrl()}/admin/users/${encodeURIComponent(userId)}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error ?? "Failed to delete user");
  }
}

// --- Admin teams (requires teams:view permission) ---

export interface AdminTeam {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface TeamMember {
  id: string;
  employee_code: string;
  first_name: string;
  last_name: string;
  designation: string | null;
  department: string | null;
  employment_status: string | null;
}

export async function listAdminTeams(token?: string | null): Promise<{ teams: AdminTeam[] }> {
  const res = await fetch(`${getBaseUrl()}/admin/teams`, { headers: authHeaders(token) });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error ?? "Failed to load teams");
  }
  return res.json();
}

export async function getAdminTeamsCount(token?: string | null): Promise<{ total: number }> {
  const res = await fetch(`${getBaseUrl()}/admin/teams/stats`, { headers: authHeaders(token) });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error ?? "Failed to load team count");
  }
  return res.json();
}

export async function getAdminTeamMembers(
  token: string | null | undefined,
  teamId: string,
  params?: { page?: number; limit?: number }
): Promise<{
  team: AdminTeam;
  members: TeamMember[];
  total: number;
}> {
  const page = params?.page ?? 1;
  const limit = params?.limit ?? 20;
  const url = `${getBaseUrl()}/admin/teams/${encodeURIComponent(teamId)}/members?page=${page}&limit=${limit}`;
  const res = await fetch(url, { headers: authHeaders(token) });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    if (res.status === 404) throw new Error("Team not found");
    throw new Error(data?.error ?? "Failed to load team members");
  }
  return res.json();
}

export async function listAdminTeamCandidates(
  token: string | null | undefined,
  teamId: string,
  params?: { search?: string; limit?: number }
): Promise<{ employees: EmployeeSummary[] }> {
  const search = params?.search ?? "";
  const limit = params?.limit ?? 50;
  const url = new URL(
    `${getBaseUrl()}/admin/teams/${encodeURIComponent(teamId)}/candidates`
  );
  if (search) url.searchParams.set("search", search);
  url.searchParams.set("limit", String(limit));
  const res = await fetch(url.toString(), { headers: authHeaders(token) });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    if (res.status === 404) throw new Error("Team not found");
    throw new Error(data?.error ?? "Failed to load employees");
  }
  return res.json();
}

export async function addAdminTeamMember(
  token: string | null | undefined,
  teamId: string,
  employeeId: string
): Promise<void> {
  const res = await fetch(
    `${getBaseUrl()}/admin/teams/${encodeURIComponent(teamId)}/members`,
    {
      method: "POST",
      headers: {
        ...authHeaders(token),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ employeeId }),
    }
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error ?? "Failed to add team member");
  }
}

export async function removeAdminTeamMember(
  token: string | null | undefined,
  teamId: string,
  employeeId: string
): Promise<void> {
  const res = await fetch(
    `${getBaseUrl()}/admin/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(
      employeeId
    )}`,
    {
      method: "DELETE",
      headers: authHeaders(token),
    }
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error ?? "Failed to remove team member");
  }
}
