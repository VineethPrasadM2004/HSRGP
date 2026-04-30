import bcrypt from 'bcrypt';
import type { PoolClient } from 'pg';
import { dbPool } from '../db';
import type { UserRole } from '../types';

export interface AdminUser {
  id: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** Full user profile for admin detail view (excludes admin users). */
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

/** Employee record linked to user (employees.user_id). */
export interface AdminUserEmployee {
  id: string;
  employee_code: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  date_of_birth: string | null;
  gender: string | null;
}

/** Latest employment for an employee. */
export interface AdminUserEmployment {
  team_name: string | null;
  designation: string | null;
  department: string | null;
  employment_type: string | null;
  employment_status: string | null;
  effective_from: string;
  effective_to: string | null;
}

/** One salary history row. */
export interface AdminUserSalaryRow {
  base_salary: number | null;
  bonus: number | null;
  allowances: number | null;
  tax_deduction: number | null;
  currency: string | null;
  effective_from: string;
  effective_to: string | null;
}

/** One performance history row. */
export interface AdminUserPerformanceRow {
  performance_rating: number | null;
  kpi_score: number | null;
  review_date: string | null;
  promotion_flag: boolean;
}

/** One leave record. */
export interface AdminUserLeaveRow {
  leave_type: string | null;
  start_date: string | null;
  end_date: string | null;
  leave_days: number | null;
  approval_status: string | null;
}

/** One bank detail row. */
export interface AdminUserBankRow {
  bank_name: string | null;
  account_number: string | null;
  ifsc_code: string | null;
  upi_id: string | null;
  is_active: boolean;
}

/** Full user detail including employee and all related DB data. */
export interface AdminFullUserDetail extends AdminUserDetail {
  employee: AdminUserEmployee | null;
  employment: AdminUserEmployment | null;
  salary_history: AdminUserSalaryRow[];
  performance_history: AdminUserPerformanceRow[];
  leave_records: AdminUserLeaveRow[];
  bank_details: AdminUserBankRow[];
}

type RoleName = 'admin' | 'hr' | 'finance' | 'sde';

function mapRoleNameToUserRole(role: RoleName): UserRole {
  return role;
}

async function getRoleIdByName(client: PoolClient, roleName: RoleName): Promise<string> {
  const result = await client.query<{ id: string }>(
    `SELECT id FROM roles WHERE name = $1`,
    [roleName]
  );
  if (!result.rows[0]) {
    throw new Error(`Role not found: ${roleName}`);
  }
  return result.rows[0].id;
}

const USERS_CTE = `
  WITH user_display_role AS (
    SELECT u.id, u.email, u.is_active, u.created_at, u.updated_at,
           COALESCE(
             (SELECT r.name FROM user_roles ur
              JOIN roles r ON r.id = ur.role_id
              WHERE ur.user_id = u.id
              LIMIT 1),
             u.role
           )::text AS role
    FROM users u
  )`;

export interface ListUsersOptions {
  page?: number;
  limit?: number;
  role?: UserRole | 'all';
}

export interface ListUsersResult {
  users: AdminUser[];
  total: number;
}

/** List users with role from RBAC; supports pagination and optional role filter. Excludes admin users (admins see only HR, Finance, SDE). */
export async function listUsers(options: ListUsersOptions = {}): Promise<ListUsersResult> {
  const page = Math.max(1, options.page ?? 1);
  const limit = Math.min(100, Math.max(1, options.limit ?? 20));
  const role = options.role === 'all' || !options.role ? null : options.role;
  const offset = (page - 1) * limit;

  const excludeAdmin = "LOWER(role) != 'admin'";
  const roleCondition = role ? `AND LOWER(role) = LOWER($1)` : '';
  const countParams = role ? [role] : [];
  const countResult = await dbPool.query<{ count: string }>(
    `${USERS_CTE}
     SELECT COUNT(*)::text AS count FROM user_display_role
     WHERE ${excludeAdmin} ${roleCondition}`,
    countParams
  );
  const total = parseInt(countResult.rows[0]?.count ?? '0', 10) || 0;

  const dataParams = role ? [role, offset, limit] : [offset, limit];
  const offsetParam = role ? 2 : 1;
  const limitParam = role ? 3 : 2;
  const result = await dbPool.query<AdminUser>(
    `${USERS_CTE}
     SELECT id, email, role, is_active, created_at, updated_at
     FROM user_display_role
     WHERE ${excludeAdmin} ${roleCondition}
     ORDER BY created_at DESC
     OFFSET $${offsetParam} LIMIT $${limitParam}`,
    dataParams
  );

  return { users: result.rows, total };
}

/** Count users by role using same RBAC-derived role as listUsers. */
export interface UsersCountByRole {
  admin: number;
  hr: number;
  finance: number;
  sde: number;
  total: number;
}

export async function getUsersCountByRole(): Promise<UsersCountByRole> {
  const result = await dbPool.query<{ role: string; count: string }>(
    `WITH user_display_role AS (
       SELECT u.id,
              COALESCE(
                (SELECT r.name FROM user_roles ur
                 JOIN roles r ON r.id = ur.role_id
                 WHERE ur.user_id = u.id
                 LIMIT 1),
                u.role
              )::text AS role
       FROM users u
     )
     SELECT role, COUNT(*)::text AS count FROM user_display_role GROUP BY role`
  );
  const counts: UsersCountByRole = { admin: 0, hr: 0, finance: 0, sde: 0, total: 0 };
  const roleKeys: UserRole[] = ['admin', 'hr', 'finance', 'sde'];
  for (const row of result.rows) {
    const n = parseInt(row.count, 10) || 0;
    const key = row.role?.toLowerCase();
    if (roleKeys.includes(key as UserRole)) {
      counts[key as UserRole] = n;
    }
    counts.total += n;
  }
  return counts;
}

export async function getUserByIdAdmin(id: string): Promise<AdminUser | null> {
  const result = await dbPool.query<AdminUser>(
    `SELECT id, email, role, is_active, created_at, updated_at
     FROM users
     WHERE id = $1`,
    [id]
  );
  return result.rows[0] ?? null;
}

/** Get full user detail for admin view. Returns null if user not found or is an admin (admins cannot view other admins). */
export async function getUserDetailByIdAdmin(id: string): Promise<AdminUserDetail | null> {
  const result = await dbPool.query<
    Omit<AdminUserDetail, 'last_active_at' | 'last_login_at'> & {
      last_active_at: Date | null;
      last_login_at: Date | null;
    }
  >(
    `WITH u AS (
       SELECT id, email, role, is_active, display_name, avatar_url,
              created_at, updated_at, last_active_at, last_login_at
       FROM users WHERE id = $1
     ),
     dr AS (
       SELECT u.id,
              COALESCE(
                (SELECT r.name FROM user_roles ur
                 JOIN roles r ON r.id = ur.role_id
                 WHERE ur.user_id = u.id LIMIT 1),
                u.role
              )::text AS role
       FROM u
     )
     SELECT u.id, u.email, dr.role, u.is_active, u.display_name, u.avatar_url,
            u.created_at, u.updated_at,
            (u.last_active_at AT TIME ZONE 'UTC')::timestamptz AS last_active_at,
            (u.last_login_at AT TIME ZONE 'UTC')::timestamptz AS last_login_at
     FROM u
     JOIN dr ON dr.id = u.id
     WHERE LOWER(dr.role) != 'admin'`
  ,
    [id]
  );
  const row = result.rows[0];
  if (!row) return null;
  const toIso = (v: unknown): string =>
    v instanceof Date ? v.toISOString() : typeof v === 'string' ? v : '';
  return {
    id: row.id,
    email: row.email,
    role: row.role as UserRole,
    is_active: row.is_active,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
    last_active_at: row.last_active_at ? row.last_active_at.toISOString() : null,
    last_login_at: row.last_login_at ? row.last_login_at.toISOString() : null,
  };
}

const toDateStr = (v: unknown): string | null =>
  v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v);

/** Get full user detail including employee, employment, salary, performance, leaves, bank. Returns null if user not found or is admin. */
export async function getFullUserDetailByIdAdmin(userId: string): Promise<AdminFullUserDetail | null> {
  const user = await getUserDetailByIdAdmin(userId);
  if (!user) return null;

  const employeeRow = await dbPool.query<{
    id: string;
    employee_code: string;
    first_name: string;
    last_name: string;
    phone: string | null;
    date_of_birth: Date | null;
    gender: string | null;
  }>(
    `SELECT id, employee_code, first_name, last_name, phone, date_of_birth, gender
     FROM employees WHERE user_id = $1`,
    [userId]
  );
  const emp = employeeRow.rows[0];
  let employee: AdminUserEmployee | null = null;
  let employment: AdminUserEmployment | null = null;
  let salary_history: AdminUserSalaryRow[] = [];
  let performance_history: AdminUserPerformanceRow[] = [];
  let leave_records: AdminUserLeaveRow[] = [];
  let bank_details: AdminUserBankRow[] = [];

  if (emp) {
    employee = {
      id: emp.id,
      employee_code: emp.employee_code,
      first_name: emp.first_name,
      last_name: emp.last_name,
      phone: emp.phone,
      date_of_birth: emp.date_of_birth ? emp.date_of_birth.toISOString().slice(0, 10) : null,
      gender: emp.gender,
    };

    const empId = emp.id;

    const employmentRow = await dbPool.query<{
      team_name: string | null;
      designation: string | null;
      department: string | null;
      employment_type: string | null;
      employment_status: string | null;
      effective_from: Date;
      effective_to: Date | null;
    }>(
      `SELECT t.name AS team_name, e.designation, e.department, e.employment_type, e.employment_status,
              e.effective_from, e.effective_to
       FROM employee_employment_details e
       LEFT JOIN teams t ON t.id = e.team_id
       WHERE e.employee_id = $1
       ORDER BY e.effective_from DESC LIMIT 1`,
      [empId]
    );
    const er = employmentRow.rows[0];
    if (er) {
      employment = {
        team_name: er.team_name,
        designation: er.designation,
        department: er.department,
        employment_type: er.employment_type,
        employment_status: er.employment_status,
        effective_from: er.effective_from.toISOString().slice(0, 10),
        effective_to: er.effective_to ? er.effective_to.toISOString().slice(0, 10) : null,
      };
    }

    const salaryRows = await dbPool.query<{
      base_salary: string | null;
      bonus: string | null;
      allowances: string | null;
      tax_deduction: string | null;
      currency: string | null;
      effective_from: Date;
      effective_to: Date | null;
    }>(
      `SELECT base_salary, bonus, allowances, tax_deduction, currency, effective_from, effective_to
       FROM employee_salary_history WHERE employee_id = $1 ORDER BY effective_from DESC`,
      [empId]
    );
    salary_history = salaryRows.rows.map((r) => ({
      base_salary: r.base_salary != null ? parseFloat(r.base_salary) : null,
      bonus: r.bonus != null ? parseFloat(r.bonus) : null,
      allowances: r.allowances != null ? parseFloat(r.allowances) : null,
      tax_deduction: r.tax_deduction != null ? parseFloat(r.tax_deduction) : null,
      currency: r.currency,
      effective_from: r.effective_from.toISOString().slice(0, 10),
      effective_to: r.effective_to ? r.effective_to.toISOString().slice(0, 10) : null,
    }));

    const perfRows = await dbPool.query<{
      performance_rating: number | null;
      kpi_score: string | null;
      review_date: Date | null;
      promotion_flag: boolean;
    }>(
      `SELECT performance_rating, kpi_score, review_date, promotion_flag
       FROM employee_performance_history WHERE employee_id = $1 ORDER BY review_date DESC NULLS LAST`,
      [empId]
    );
    performance_history = perfRows.rows.map((r) => ({
      performance_rating: r.performance_rating,
      kpi_score: r.kpi_score != null ? parseFloat(r.kpi_score) : null,
      review_date: toDateStr(r.review_date),
      promotion_flag: r.promotion_flag ?? false,
    }));

    const leaveRows = await dbPool.query<{
      leave_type: string | null;
      start_date: Date | null;
      end_date: Date | null;
      leave_days: number | null;
      approval_status: string | null;
    }>(
      `SELECT leave_type, start_date, end_date, leave_days, approval_status
       FROM employee_leave_records WHERE employee_id = $1 ORDER BY start_date DESC NULLS LAST`,
      [empId]
    );
    leave_records = leaveRows.rows.map((r) => ({
      leave_type: r.leave_type,
      start_date: toDateStr(r.start_date),
      end_date: toDateStr(r.end_date),
      leave_days: r.leave_days,
      approval_status: r.approval_status,
    }));

    const bankRows = await dbPool.query<{
      bank_name: string | null;
      account_number: string | null;
      ifsc_code: string | null;
      upi_id: string | null;
      is_active: boolean;
    }>(
      `SELECT bank_name, account_number, ifsc_code, upi_id, is_active
       FROM employee_bank_details WHERE employee_id = $1`,
      [empId]
    );
    bank_details = bankRows.rows.map((r) => ({
      bank_name: r.bank_name,
      account_number: r.account_number,
      ifsc_code: r.ifsc_code,
      upi_id: r.upi_id,
      is_active: r.is_active ?? true,
    }));
  }

  return {
    ...user,
    employee,
    employment,
    salary_history,
    performance_history,
    leave_records,
    bank_details,
  };
}

interface CreateUserInput {
  name?: string;
  email: string;
  password: string;
  role: RoleName;
  isActive?: boolean;
}

export async function createUser(input: CreateUserInput): Promise<AdminUser> {
  const { name, email, password, role, isActive = true } = input;
  const client = await dbPool.connect();
  try {
    await client.query('BEGIN');
    const passwordHash = await bcrypt.hash(password, 10);

    const dbRole = mapRoleNameToUserRole(role);

    const userResult = await client.query<AdminUser>(
      `INSERT INTO users (id, email, password_hash, role, is_active, display_name)
       VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5)
       RETURNING id, email, role, is_active, created_at, updated_at`,
      [email.toLowerCase().trim(), passwordHash, dbRole, isActive, name ?? null]
    );

    const user = userResult.rows[0];
    const roleId = await getRoleIdByName(client, role);

    await client.query(
      `INSERT INTO user_roles (id, user_id, role_id)
       VALUES (uuid_generate_v4(), $1, $2)`,
      [user.id, roleId]
    );

    await client.query('COMMIT');
    return user;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

interface UpdateUserInput {
  email?: string;
  password?: string;
  role?: RoleName;
  isActive?: boolean;
}

export async function updateUser(id: string, input: UpdateUserInput): Promise<AdminUser | null> {
  const client = await dbPool.connect();
  try {
    await client.query('BEGIN');

    const fields: string[] = [];
    const values: any[] = [];
    let idx = 1;

    if (input.email) {
      fields.push(`email = $${idx++}`);
      values.push(input.email.toLowerCase().trim());
    }
    if (input.password) {
      const hash = await bcrypt.hash(input.password, 10);
      fields.push(`password_hash = $${idx++}`);
      values.push(hash);
    }
    let newDbRole: UserRole | undefined;
    let newRoleName: RoleName | undefined;
    if (input.role) {
      newRoleName = input.role;
      newDbRole = mapRoleNameToUserRole(input.role);
      fields.push(`role = $${idx++}`);
      values.push(newDbRole);
    }
    if (typeof input.isActive === 'boolean') {
      fields.push(`is_active = $${idx++}`);
      values.push(input.isActive);
    }

    if (fields.length > 0) {
      values.push(id);
      await client.query(
        `UPDATE users
         SET ${fields.join(', ')}, updated_at = NOW()
         WHERE id = $${idx}`,
        values
      );
    }

    if (newRoleName) {
      const roleId = await getRoleIdByName(client, newRoleName);
      await client.query(
        `DELETE FROM user_roles WHERE user_id = $1`,
        [id]
      );
      await client.query(
        `INSERT INTO user_roles (id, user_id, role_id)
         VALUES (uuid_generate_v4(), $1, $2)`,
        [id, roleId]
      );
    }

    const result = await client.query<AdminUser>(
      `SELECT id, email, role, is_active, created_at, updated_at
       FROM users
       WHERE id = $1`,
      [id]
    );

    await client.query('COMMIT');
    return result.rows[0] ?? null;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteUser(id: string): Promise<void> {
  const client = await dbPool.connect();
  try {
    await client.query('BEGIN');

    // 1) Mark user as inactive instead of hard delete
    await client.query(
      `UPDATE users
       SET is_active = false,
           updated_at = NOW()
       WHERE id = $1`,
      [id]
    );

    // 2) If there is an employee linked to this user, insert a new employment
    //    row with status "terminated" so Teams tab can display that state.
    const empResult = await client.query<{ id: string }>(
      `SELECT id FROM employees WHERE user_id = $1`,
      [id]
    );
    const emp = empResult.rows[0];

    if (emp) {
      // Find the latest employment to reuse the last team_id, if any
      const lastEmployment = await client.query<{ team_id: string | null }>(
        `SELECT team_id
         FROM employee_employment_details
         WHERE employee_id = $1
         ORDER BY effective_from DESC
         LIMIT 1`,
        [emp.id]
      );
      const teamId = lastEmployment.rows[0]?.team_id ?? null;

      await client.query(
        `INSERT INTO employee_employment_details (
           id, employee_id, team_id, employment_status, effective_from
         )
         VALUES (uuid_generate_v4(), $1, $2, 'terminated', CURRENT_DATE)`,
        [emp.id, teamId]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

