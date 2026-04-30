import { dbPool } from '../db';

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

export interface TeamMembersResult {
  members: TeamMember[];
  total: number;
}

export async function getTeamsCount(): Promise<number> {
  const result = await dbPool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM teams`
  );
  return parseInt(result.rows[0]?.count ?? '0', 10) || 0;
}

export async function listTeams(): Promise<AdminTeam[]> {
  const result = await dbPool.query<AdminTeam>(
    `SELECT id, name, created_at, updated_at
     FROM teams
     ORDER BY name ASC
     LIMIT 500`
  );
  return result.rows;
}

export async function listTeamMembers(
  teamId: string,
  page: number,
  limit: number
): Promise<TeamMembersResult> {
  const offset = (page - 1) * limit;
  // Pick the single latest row per employee by effective_from then created_at so
  // that after we insert an "inactive" row it is the one returned.
  const countResult = await dbPool.query<{ count: string }>(
    `WITH ranked AS (
       SELECT employee_id, team_id,
              ROW_NUMBER() OVER (
                PARTITION BY employee_id
                ORDER BY COALESCE(created_at, '1970-01-01'::timestamp) DESC, effective_from DESC
              ) AS rn
       FROM employee_employment_details
     )
     SELECT COUNT(*)::text AS count
     FROM ranked
     WHERE rn = 1 AND team_id = $1`,
    [teamId]
  );
  const total = parseInt(countResult.rows[0]?.count ?? '0', 10) || 0;

  const result = await dbPool.query<TeamMember>(
    `WITH ranked AS (
       SELECT employee_id, team_id, designation, department, employment_status,
              ROW_NUMBER() OVER (
                PARTITION BY employee_id
                ORDER BY COALESCE(created_at, '1970-01-01'::timestamp) DESC, effective_from DESC
              ) AS rn
       FROM employee_employment_details
     )
     SELECT e.id, e.employee_code, e.first_name, e.last_name,
            r.designation, r.department, r.employment_status
     FROM ranked r
     JOIN employees e ON e.id = r.employee_id
     WHERE r.rn = 1 AND r.team_id = $1
     ORDER BY e.employee_code
     OFFSET $2 LIMIT $3`,
    [teamId, offset, limit]
  );

  return { members: result.rows, total };
}

export async function addTeamMember(teamId: string, employeeId: string): Promise<void> {
  await dbPool.query(
    `INSERT INTO employee_employment_details (
       id, employee_id, team_id, employment_status, effective_from
     )
     VALUES (uuid_generate_v4(), $1, $2, 'active', CURRENT_DATE)`,
    [employeeId, teamId]
  );
}

export async function removeTeamMember(teamId: string, employeeId: string): Promise<void> {
  // Insert a new employment row marking the employee as inactive for this team.
  // listTeamMembers picks the latest row per employee (effective_from DESC, created_at DESC),
  // so this new row is returned and the member shows as inactive.
  await dbPool.query(
    `INSERT INTO employee_employment_details (
       id, employee_id, team_id, employment_status, effective_from, created_at
     )
     VALUES (uuid_generate_v4(), $1, $2, 'inactive', CURRENT_DATE, NOW())`,
    [employeeId, teamId]
  );
}

export async function getTeamById(id: string): Promise<AdminTeam | null> {
  const result = await dbPool.query<AdminTeam>(
    `SELECT id, name, created_at, updated_at
     FROM teams
     WHERE id = $1`,
    [id]
  );
  return result.rows[0] ?? null;
}

export async function createTeam(name: string): Promise<AdminTeam> {
  const result = await dbPool.query<AdminTeam>(
    `INSERT INTO teams (id, name)
     VALUES (uuid_generate_v4(), $1)
     RETURNING id, name, created_at, updated_at`,
    [name]
  );
  return result.rows[0];
}

export async function updateTeam(id: string, name: string): Promise<AdminTeam | null> {
  await dbPool.query(
    `UPDATE teams
     SET name = $2,
         updated_at = NOW()
     WHERE id = $1`,
    [id, name]
  );

  const result = await dbPool.query<AdminTeam>(
    `SELECT id, name, created_at, updated_at
     FROM teams
     WHERE id = $1`,
    [id]
  );
  return result.rows[0] ?? null;
}

export async function deleteTeam(id: string): Promise<void> {
  await dbPool.query(
    `DELETE FROM teams WHERE id = $1`,
    [id]
  );
}

export interface TeamEmployeeCandidate {
  id: string;
  employee_code: string;
  first_name: string;
  last_name: string;
}

export async function listTeamEmployeeCandidates(
  search: string | undefined,
  limit: number
): Promise<TeamEmployeeCandidate[]> {
  const term = (search ?? '').trim();
  const like = `%${term}%`;

  const result = await dbPool.query<TeamEmployeeCandidate>(
    `WITH ranked AS (
       SELECT employee_id, employment_status,
              ROW_NUMBER() OVER (
                PARTITION BY employee_id
                ORDER BY COALESCE(created_at, '1970-01-01'::timestamp) DESC, effective_from DESC
              ) AS rn
       FROM employee_employment_details
     ),
     latest AS (
       SELECT employee_id, employment_status
       FROM ranked
       WHERE rn = 1
     )
     SELECT e.id, e.employee_code, e.first_name, e.last_name
     FROM employees e
     LEFT JOIN latest l ON l.employee_id = e.id
     WHERE
       (l.employment_status IS NULL OR LOWER(l.employment_status) != 'terminated')
       AND (
         $1 = '' OR
         e.employee_code ILIKE $2 OR
         e.first_name ILIKE $2 OR
         e.last_name ILIKE $2
       )
     ORDER BY e.employee_code
     LIMIT $3`,
    [term, like, limit]
  );

  return result.rows;
}

