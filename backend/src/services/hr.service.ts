import { dbPool } from '../db';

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

export interface TeamReportSummary {
  id: string;
  entity_id: string;
  entity_type: string;
  requested_by: string | null;
  template_id: string | null;
  report_mode: string;
  report_period: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface LeaveRecordSummary {
  id: string;
  employee_id: string;
  leave_type: string | null;
  start_date: string | null;
  end_date: string | null;
  leave_days: number | null;
  approval_status: string | null;
  created_at: string;
}

export type LeaveDecision = 'approved' | 'rejected';

export async function listEmployees(options?: {
  search?: string;
  limit?: number;
  offset?: number;
  roles?: Array<'hr' | 'finance' | 'sde'>;
}): Promise<EmployeeSummary[]> {
  const limit = Math.min(options?.limit ?? 50, 200);
  const offset = options?.offset ?? 0;
  const search = options?.search?.trim();
  const roles = (options?.roles ?? []).filter((r) => r === 'hr' || r === 'finance' || r === 'sde');

  if (search) {
    const pattern = `%${search}%`;
    if (roles.length) {
      const result = await dbPool.query<EmployeeSummary>(
        `SELECT e.id, e.user_id, e.employee_code, e.first_name, e.last_name, e.phone, e.date_of_birth, e.gender, e.created_at, e.updated_at
         FROM employees e
         JOIN users u ON u.id = e.user_id
         JOIN user_roles ur ON ur.user_id = u.id
         JOIN roles r ON r.id = ur.role_id
         WHERE (e.first_name ILIKE $1 OR e.last_name ILIKE $1 OR e.employee_code ILIKE $1)
           AND r.name = ANY($4::text[])
         ORDER BY e.last_name, e.first_name
         LIMIT $2 OFFSET $3`,
        [pattern, limit, offset, roles]
      );
      return result.rows;
    } else {
      const result = await dbPool.query<EmployeeSummary>(
        `SELECT id, user_id, employee_code, first_name, last_name, phone, date_of_birth, gender, created_at, updated_at
         FROM employees
         WHERE first_name ILIKE $1 OR last_name ILIKE $1 OR employee_code ILIKE $1
         ORDER BY last_name, first_name
         LIMIT $2 OFFSET $3`,
        [pattern, limit, offset]
      );
      return result.rows;
    }
  }

  if (roles.length) {
    const result = await dbPool.query<EmployeeSummary>(
      `SELECT e.id, e.user_id, e.employee_code, e.first_name, e.last_name, e.phone, e.date_of_birth, e.gender, e.created_at, e.updated_at
       FROM employees e
       JOIN users u ON u.id = e.user_id
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       WHERE r.name = ANY($1::text[])
       ORDER BY e.last_name, e.first_name
       LIMIT $2 OFFSET $3`,
      [roles, limit, offset]
    );
    return result.rows;
  }

  const result = await dbPool.query<EmployeeSummary>(
    `SELECT id, user_id, employee_code, first_name, last_name, phone, date_of_birth, gender, created_at, updated_at
     FROM employees
     ORDER BY last_name, first_name
     LIMIT $1 OFFSET $2`,
    [limit, offset]
  );
  return result.rows;
}

export async function getEmployeeById(id: string): Promise<EmployeeSummary | null> {
  const result = await dbPool.query<EmployeeSummary>(
    `SELECT id, user_id, employee_code, first_name, last_name, phone, date_of_birth, gender, created_at, updated_at
     FROM employees
     WHERE id = $1`,
    [id]
  );
  return result.rows[0] ?? null;
}

export async function listTeamReports(
  teamId: string,
  options?: { limit?: number; offset?: number }
): Promise<TeamReportSummary[]> {
  const limit = Math.min(options?.limit ?? 50, 200);
  const offset = options?.offset ?? 0;

  const result = await dbPool.query<TeamReportSummary>(
    `SELECT id, entity_id, entity_type, requested_by, template_id, report_mode, report_period, status, created_at, updated_at
     FROM report_jobs
     WHERE entity_type = 'team' AND entity_id = $1
     ORDER BY created_at DESC
     LIMIT $2 OFFSET $3`,
    [teamId, limit, offset]
  );
  return result.rows;
}

export async function listTeamLeaves(
  teamId: string,
  options?: { from?: string; to?: string; limit?: number; offset?: number }
): Promise<LeaveRecordSummary[]> {
  const limit = Math.min(options?.limit ?? 100, 500);
  const offset = options?.offset ?? 0;

  // Employees currently in this team (active employment); optional date range (leaves overlapping [from, to])
  const fromDate = options?.from ?? null;
  const toDate = options?.to ?? null;
  const result = await dbPool.query<LeaveRecordSummary>(
    `SELECT l.id, l.employee_id, l.leave_type, l.start_date, l.end_date, l.leave_days, l.approval_status, l.created_at
     FROM employee_leave_records l
     INNER JOIN employee_employment_details e ON e.employee_id = l.employee_id
     WHERE e.team_id = $1
       AND (e.effective_to IS NULL OR e.effective_to >= CURRENT_DATE)
       AND ($2::date IS NULL OR l.end_date >= $2)
       AND ($3::date IS NULL OR l.start_date <= $3)
     ORDER BY l.start_date DESC
     LIMIT $4 OFFSET $5`,
    [teamId, fromDate, toDate, limit, offset]
  );
  return result.rows;
}

export async function listTeamPendingLeaves(
  teamId: string,
  options?: { from?: string; to?: string; limit?: number; offset?: number }
): Promise<LeaveRecordSummary[]> {
  const limit = Math.min(options?.limit ?? 100, 500);
  const offset = options?.offset ?? 0;
  const fromDate = options?.from ?? null;
  const toDate = options?.to ?? null;

  const result = await dbPool.query<LeaveRecordSummary>(
    `SELECT l.id, l.employee_id, l.leave_type, l.start_date, l.end_date, l.leave_days, l.approval_status, l.created_at
     FROM employee_leave_records l
     INNER JOIN employee_employment_details e ON e.employee_id = l.employee_id
     WHERE e.team_id = $1
       AND (e.effective_to IS NULL OR e.effective_to >= CURRENT_DATE)
       AND l.approval_status = 'pending'
       AND ($2::date IS NULL OR l.end_date >= $2)
       AND ($3::date IS NULL OR l.start_date <= $3)
     ORDER BY l.start_date DESC
     LIMIT $4 OFFSET $5`,
    [teamId, fromDate, toDate, limit, offset]
  );
  return result.rows;
}

export async function decideTeamLeave(
  teamId: string,
  leaveId: string,
  decision: LeaveDecision
): Promise<LeaveRecordSummary | null> {
  const result = await dbPool.query<LeaveRecordSummary>(
    `UPDATE employee_leave_records l
     SET approval_status = $3
     WHERE l.id = $2
       AND l.approval_status = 'pending'
       AND EXISTS (
         SELECT 1
         FROM employee_employment_details e
         WHERE e.employee_id = l.employee_id
           AND e.team_id = $1
           AND (e.effective_to IS NULL OR e.effective_to >= CURRENT_DATE)
       )
     RETURNING l.id, l.employee_id, l.leave_type, l.start_date, l.end_date, l.leave_days, l.approval_status, l.created_at`,
    [teamId, leaveId, decision]
  );
  return result.rows[0] ?? null;
}
