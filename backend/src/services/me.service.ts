import { dbPool } from '../db';

export interface ProfileSummary {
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

export interface MyReportJobSummary {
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

export interface MyLeaveSummary {
  id: string;
  employee_id: string;
  leave_type: string | null;
  start_date: string | null;
  end_date: string | null;
  leave_days: number | null;
  approval_status: string | null;
  created_at: string;
}

export interface MySalaryRow {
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
}

export async function getEmployeeByUserId(userId: string): Promise<ProfileSummary | null> {
  const result = await dbPool.query<ProfileSummary>(
    `SELECT id, user_id, employee_code, first_name, last_name, phone, date_of_birth, gender, created_at, updated_at
     FROM employees
     WHERE user_id = $1`,
    [userId]
  );
  return result.rows[0] ?? null;
}

export async function updateProfile(
  userId: string,
  data: { first_name?: string; last_name?: string; phone?: string }
): Promise<ProfileSummary | null> {
  const emp = await getEmployeeByUserId(userId);
  if (!emp) return null;

  const updates: string[] = [];
  const values: unknown[] = [];
  let i = 1;
  if (data.first_name !== undefined) {
    updates.push(`first_name = $${i++}`);
    values.push(data.first_name);
  }
  if (data.last_name !== undefined) {
    updates.push(`last_name = $${i++}`);
    values.push(data.last_name);
  }
  if (data.phone !== undefined) {
    updates.push(`phone = $${i++}`);
    values.push(data.phone);
  }
  if (updates.length === 0) return emp;

  updates.push('updated_at = NOW()');
  values.push(emp.id);
  const idParam = values.length;

  const result = await dbPool.query<ProfileSummary>(
    `UPDATE employees SET ${updates.join(', ')} WHERE id = $${idParam} RETURNING id, user_id, employee_code, first_name, last_name, phone, date_of_birth, gender, created_at, updated_at`,
    values
  );
  return result.rows[0] ?? null;
}

export async function getMyReportJobs(
  userId: string,
  options?: { limit?: number; offset?: number }
): Promise<MyReportJobSummary[]> {
  const limit = Math.min(options?.limit ?? 50, 200);
  const offset = options?.offset ?? 0;

  const result = await dbPool.query<MyReportJobSummary>(
    `SELECT rj.id,
            rj.entity_id,
            rj.entity_type,
            rj.template_id,
            rt.name AS template_name,
            rj.report_mode,
            rj.report_period,
            rj.status,
            rj.checksum,
            rj.created_at,
            rj.updated_at
     FROM report_jobs rj
     LEFT JOIN report_templates rt ON rt.id = rj.template_id
     WHERE rj.requested_by = $1
     ORDER BY rj.created_at DESC
     LIMIT $2 OFFSET $3`,
    [userId, limit, offset]
  );
  return result.rows;
}

export async function deleteMyReportJob(userId: string, jobId: string): Promise<boolean> {
  const client = await dbPool.connect();
  try {
    await client.query("BEGIN");

    // Ensure job belongs to requesting user before removing dependents.
    const owned = await client.query<{ id: string }>(
      `SELECT id FROM report_jobs WHERE id = $1 AND requested_by = $2`,
      [jobId, userId]
    );
    if (!owned.rows[0]) {
      await client.query("ROLLBACK");
      return false;
    }

    // Some tables do not have ON DELETE CASCADE, so clear them explicitly.
    await client.query(`DELETE FROM generated_reports WHERE job_id = $1`, [jobId]);
    await client.query(`DELETE FROM report_dependencies WHERE parent_job_id = $1 OR child_job_id = $1`, [
      jobId,
    ]);

    const result = await client.query<{ id: string }>(
      `DELETE FROM report_jobs
       WHERE id = $1 AND requested_by = $2
       RETURNING id`,
      [jobId, userId]
    );

    await client.query("COMMIT");
    return !!result.rows[0];
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export interface MeAttendanceMonthly {
  month: string; // YYYY-MM
  present: number;
  wfh: number;
  absent: number;
  leave: number;
}

export interface MeLeaveMonthly {
  month: string; // YYYY-MM
  approved_days: number;
  pending_days: number;
  rejected_days: number;
  requests: number;
}

export interface MePerformancePoint {
  review_date: string | null;
  performance_rating: number | null;
  kpi_score: number | null;
  promotion_flag: boolean;
}

export interface MeMetrics {
  employee_id: string;
  attendance_last_6_months: MeAttendanceMonthly[];
  leaves_last_6_months: MeLeaveMonthly[];
  salary_history: MySalaryRow[];
  performance_last_6: MePerformancePoint[];
}

export async function getMeMetrics(userId: string): Promise<MeMetrics | null> {
  const emp = await getEmployeeByUserId(userId);
  if (!emp) return null;
  const empId = emp.id;

  const months = await dbPool.query<{ month: string }>(
    `SELECT to_char(m, 'YYYY-MM') AS month
     FROM generate_series(
       date_trunc('month', CURRENT_DATE) - INTERVAL '5 months',
       date_trunc('month', CURRENT_DATE),
       INTERVAL '1 month'
     ) m
     ORDER BY m ASC`
  );
  const monthKeys = months.rows.map((r) => r.month);

  const att = await dbPool.query<{ month: string; status: string; c: string }>(
    `SELECT to_char(date_trunc('month', attendance_date), 'YYYY-MM') AS month,
            status,
            COUNT(*)::text AS c
     FROM employee_attendance_records
     WHERE employee_id = $1
       AND attendance_date >= (date_trunc('month', CURRENT_DATE) - INTERVAL '5 months')::date
       AND attendance_date < (date_trunc('month', CURRENT_DATE) + INTERVAL '1 month')::date
     GROUP BY 1, 2
     ORDER BY 1 ASC`,
    [empId]
  );
  const attMap = new Map<string, Partial<Record<'present' | 'wfh' | 'absent' | 'leave', number>>>();
  for (const r of att.rows) {
    const m = r.month;
    const s = r.status as 'present' | 'wfh' | 'absent' | 'leave';
    if (!attMap.has(m)) attMap.set(m, {});
    const obj = attMap.get(m)!;
    if (s === 'present' || s === 'wfh' || s === 'absent' || s === 'leave') {
      obj[s] = (obj[s] ?? 0) + (parseInt(r.c, 10) || 0);
    }
  }
  const attendance_last_6_months: MeAttendanceMonthly[] = monthKeys.map((m) => {
    const v = attMap.get(m) ?? {};
    return {
      month: m,
      present: v.present ?? 0,
      wfh: v.wfh ?? 0,
      absent: v.absent ?? 0,
      leave: v.leave ?? 0,
    };
  });

  const leaves = await dbPool.query<{ month: string; approval_status: string; days: string; requests: string }>(
    `SELECT to_char(date_trunc('month', COALESCE(start_date, created_at::date)), 'YYYY-MM') AS month,
            COALESCE(approval_status, 'pending') AS approval_status,
            COALESCE(SUM(leave_days), 0)::text AS days,
            COUNT(*)::text AS requests
     FROM employee_leave_records
     WHERE employee_id = $1
       AND COALESCE(start_date, created_at::date) >= (date_trunc('month', CURRENT_DATE) - INTERVAL '5 months')::date
       AND COALESCE(start_date, created_at::date) < (date_trunc('month', CURRENT_DATE) + INTERVAL '1 month')::date
     GROUP BY 1, 2
     ORDER BY 1 ASC`,
    [empId]
  );
  const leaveAgg = new Map<string, { approved_days: number; pending_days: number; rejected_days: number; requests: number }>();
  for (const r of leaves.rows) {
    if (!leaveAgg.has(r.month)) leaveAgg.set(r.month, { approved_days: 0, pending_days: 0, rejected_days: 0, requests: 0 });
    const obj = leaveAgg.get(r.month)!;
    const d = parseFloat(r.days) || 0;
    const req = parseInt(r.requests, 10) || 0;
    obj.requests += req;
    if (r.approval_status === 'approved') obj.approved_days += d;
    else if (r.approval_status === 'rejected') obj.rejected_days += d;
    else obj.pending_days += d;
  }
  const leaves_last_6_months: MeLeaveMonthly[] = monthKeys.map((m) => ({
    month: m,
    ...(leaveAgg.get(m) ?? { approved_days: 0, pending_days: 0, rejected_days: 0, requests: 0 }),
  }));

  const salary_history = await getMySalaryHistory(userId, { limit: 24, offset: 0 });

  const perf = await dbPool.query<{
    review_date: string | null;
    performance_rating: number | null;
    kpi_score: string | null;
    promotion_flag: boolean;
  }>(
    `SELECT review_date::text AS review_date,
            performance_rating,
            kpi_score::text AS kpi_score,
            promotion_flag
     FROM employee_performance_history
     WHERE employee_id = $1
     ORDER BY review_date DESC NULLS LAST
     LIMIT 6`,
    [empId]
  );
  const performance_last_6: MePerformancePoint[] = perf.rows.map((r) => ({
    review_date: r.review_date,
    performance_rating: r.performance_rating,
    kpi_score: r.kpi_score != null ? Number(r.kpi_score) : null,
    promotion_flag: r.promotion_flag,
  }));

  return {
    employee_id: empId,
    attendance_last_6_months,
    leaves_last_6_months,
    salary_history,
    performance_last_6,
  };
}

export async function getMyLeaves(
  userId: string,
  options?: { limit?: number; offset?: number }
): Promise<MyLeaveSummary[]> {
  const limit = Math.min(options?.limit ?? 50, 200);
  const offset = options?.offset ?? 0;

  const result = await dbPool.query<MyLeaveSummary>(
    `SELECT l.id, l.employee_id, l.leave_type, l.start_date, l.end_date, l.leave_days, l.approval_status, l.created_at
     FROM employee_leave_records l
     INNER JOIN employees e ON e.id = l.employee_id
     WHERE e.user_id = $1
     ORDER BY l.start_date DESC NULLS LAST
     LIMIT $2 OFFSET $3`,
    [userId, limit, offset]
  );
  return result.rows;
}

function daysBetween(startDate: string, endDate: string): number {
  const start = new Date(startDate);
  const end = new Date(endDate);
  const diff = end.getTime() - start.getTime();
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24))) + 1;
}

export interface CreateLeaveInput {
  leave_type: string;
  start_date: string;
  end_date: string;
  leave_days?: number;
}

export async function createLeave(userId: string, input: CreateLeaveInput): Promise<MyLeaveSummary | null> {
  const emp = await getEmployeeByUserId(userId);
  if (!emp) return null;

  const leaveDays = input.leave_days ?? daysBetween(input.start_date, input.end_date);
  const result = await dbPool.query<MyLeaveSummary>(
    `INSERT INTO employee_leave_records (employee_id, leave_type, start_date, end_date, leave_days, approval_status)
     VALUES ($1, $2, $3, $4, $5, 'pending')
     RETURNING id, employee_id, leave_type, start_date, end_date, leave_days, approval_status, created_at`,
    [emp.id, input.leave_type, input.start_date, input.end_date, leaveDays]
  );
  return result.rows[0] ?? null;
}

export async function getMySalaryCurrent(userId: string, asOfDate?: string): Promise<MySalaryRow | null> {
  const date = asOfDate ?? new Date().toISOString().slice(0, 10);
  const result = await dbPool.query<MySalaryRow>(
    `SELECT
       s.id,
       s.employee_id,
       s.base_salary,
       s.bonus,
       s.allowances,
       s.tax_deduction,
       s.currency,
       s.effective_from::text,
       s.effective_to::text AS effective_to,
       s.last_modified::text AS last_modified,
       s.created_at::text AS created_at
     FROM employee_salary_history s
     INNER JOIN employees e ON e.id = s.employee_id
     WHERE e.user_id = $1
       AND s.effective_from <= $2::date
       AND (s.effective_to IS NULL OR s.effective_to >= $2::date)
     ORDER BY s.effective_from DESC
     LIMIT 1`,
    [userId, date]
  );
  return result.rows[0] ?? null;
}

export async function getMySalaryHistory(
  userId: string,
  options?: { limit?: number; offset?: number }
): Promise<MySalaryRow[]> {
  const limit = Math.min(options?.limit ?? 50, 200);
  const offset = options?.offset ?? 0;

  const result = await dbPool.query<MySalaryRow>(
    `SELECT
       s.id,
       s.employee_id,
       s.base_salary,
       s.bonus,
       s.allowances,
       s.tax_deduction,
       s.currency,
       s.effective_from::text,
       s.effective_to::text AS effective_to,
       s.last_modified::text AS last_modified,
       s.created_at::text AS created_at
     FROM employee_salary_history s
     INNER JOIN employees e ON e.id = s.employee_id
     WHERE e.user_id = $1
     ORDER BY s.effective_from DESC, s.created_at DESC
     LIMIT $2 OFFSET $3`,
    [userId, limit, offset]
  );
  return result.rows;
}

export interface EmploymentRow {
  team_name: string | null;
  designation: string | null;
  department: string | null;
  employment_type: string | null;
  employment_status: string | null;
  effective_from: string;
  effective_to: string | null;
}

export interface BankMasked {
  bank_name: string | null;
  account_last4: string | null;
  ifsc_code: string | null;
  upi_id: string | null;
}

export interface PerformanceLatest {
  review_date: string | null;
  performance_rating: number | null;
  kpi_score: string | null;
  promotion_flag: boolean | null;
}

export interface ProfileOverview {
  employee: ProfileSummary | null;
  employment_current: EmploymentRow | null;
  employment_history: EmploymentRow[];
  bank: BankMasked | null;
  salary_current: MySalaryRow | null;
  performance_latest: PerformanceLatest | null;
  leave_pending_count: number;
  leave_approved_days_ytd: number;
  attendance_month: {
    year: number;
    month: number;
    present: number;
    wfh: number;
    absent: number;
    on_leave: number;
    holiday_weekend_skipped: boolean;
  };
}

export async function getMeProfileOverview(userId: string): Promise<ProfileOverview | null> {
  const emp = await getEmployeeByUserId(userId);
  if (!emp) return null;

  const empId = emp.id;

  const employment = await dbPool.query<EmploymentRow>(
    `SELECT t.name AS team_name, e.designation, e.department, e.employment_type, e.employment_status,
            e.effective_from::text AS effective_from, e.effective_to::text AS effective_to
     FROM employee_employment_details e
     LEFT JOIN teams t ON t.id = e.team_id
     WHERE e.employee_id = $1
     ORDER BY e.effective_from DESC`,
    [empId]
  );
  const employment_history = employment.rows;
  const employment_current = employment_history[0] ?? null;

  const bankRes = await dbPool.query<{
    bank_name: string | null;
    account_number: string | null;
    ifsc_code: string | null;
    upi_id: string | null;
  }>(
    `SELECT bank_name, account_number, ifsc_code, upi_id
     FROM employee_bank_details
     WHERE employee_id = $1 AND is_active = true
     LIMIT 1`,
    [empId]
  );
  const b = bankRes.rows[0];
  const bank: BankMasked | null = b
    ? {
        bank_name: b.bank_name,
        account_last4:
          b.account_number && b.account_number.length >= 4
            ? b.account_number.slice(-4)
            : b.account_number,
        ifsc_code: b.ifsc_code,
        upi_id: b.upi_id,
      }
    : null;

  const salary = await getMySalaryCurrent(userId);

  const perfRes = await dbPool.query<PerformanceLatest>(
    `SELECT review_date::text AS review_date, performance_rating, kpi_score::text AS kpi_score, promotion_flag
     FROM employee_performance_history
     WHERE employee_id = $1
     ORDER BY review_date DESC NULLS LAST
     LIMIT 1`,
    [empId]
  );

  const leaveAgg = await dbPool.query<{ pending: string; approved_days: string }>(
    `SELECT
       COUNT(*) FILTER (WHERE approval_status = 'pending')::text AS pending,
       COALESCE(SUM(leave_days) FILTER (
         WHERE approval_status = 'approved'
         AND start_date >= date_trunc('year', CURRENT_DATE)::date
       ), 0)::text AS approved_days
     FROM employee_leave_records
     WHERE employee_id = $1`,
    [empId]
  );
  const lr = leaveAgg.rows[0];

  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const start = `${y}-${String(m).padStart(2, '0')}-01`;
  const attRes = await dbPool.query<{ status: string; c: string }>(
    `SELECT status, COUNT(*)::text AS c
     FROM employee_attendance_records
     WHERE employee_id = $1 AND attendance_date >= $2::date
       AND attendance_date < ($2::date + INTERVAL '1 month')::date
     GROUP BY status`,
    [empId, start]
  );
  const counts = { present: 0, wfh: 0, absent: 0, on_leave: 0 };
  for (const row of attRes.rows) {
    const n = parseInt(row.c, 10) || 0;
    if (row.status === 'present') counts.present += n;
    else if (row.status === 'wfh') counts.wfh += n;
    else if (row.status === 'absent') counts.absent += n;
    else if (row.status === 'leave') counts.on_leave += n;
  }

  return {
    employee: emp,
    employment_current,
    employment_history,
    bank,
    salary_current: salary,
    performance_latest: perfRes.rows[0] ?? null,
    leave_pending_count: parseInt(lr?.pending ?? '0', 10) || 0,
    leave_approved_days_ytd: parseFloat(lr?.approved_days ?? '0') || 0,
    attendance_month: {
      year: y,
      month: m,
      ...counts,
      holiday_weekend_skipped: true,
    },
  };
}
