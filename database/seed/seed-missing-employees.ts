/**
 * Backfill employees and their details for non-admin users that don't have an employee record.
 * Run when you already ran the old seed (8k employees) and want to add HR, Finance, and remaining SDE
 * without re-seeding the whole DB.
 *
 * Usage: from repo root with DB env set:
 *   npx ts-node -r dotenv/config database/seed/seed-missing-employees.ts
 * Or from database/seed: npx ts-node -r dotenv/config seed-missing-employees.ts
 */

import { Pool } from 'pg';
import * as crypto from 'crypto';

const pool = new Pool({
  host: process.env.PGHOST ?? 'localhost',
  port: parseInt(process.env.PGPORT ?? '5432', 10),
  database: process.env.PGDATABASE ?? 'reportdb',
  user: process.env.PGUSER ?? 'reportuser',
  password: process.env.PGPASSWORD ?? 'reportpass',
});

function uuid(): string {
  return crypto.randomUUID();
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

const GENDERS = ['male', 'female', 'other'];
const EMPLOYMENT_TYPES = ['full_time', 'part_time', 'contract'];
const EMPLOYMENT_STATUSES = ['active', 'inactive', 'terminated'];
const DEPARTMENTS = ['Engineering', 'HR', 'Finance', 'Sales', 'Marketing', 'Operations', 'Support'];
const DESIGNATIONS = ['Software Engineer', 'Senior Engineer', 'Manager', 'Director', 'Analyst', 'Specialist', 'Lead'];
const LEAVE_TYPES = ['annual', 'sick', 'personal', 'parental', 'unpaid'];
const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'];

async function run() {
  const client = await pool.connect();
  try {
    const usersWithoutEmployee = await client.query<{ id: string; email: string; role: string }>(
      `WITH u AS (
         SELECT id, email,
                LOWER(COALESCE(
                  (SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = users.id LIMIT 1),
                  users.role
                )) AS role
         FROM users
       )
       SELECT u.id, u.email, u.role
       FROM u
       LEFT JOIN employees e ON e.user_id = u.id
       WHERE e.id IS NULL AND u.role IN ('hr', 'finance', 'sde')`
    );
    const toSeed = usersWithoutEmployee.rows;
    if (toSeed.length === 0) {
      console.log('No users without employee records (all non-admin users already have employees).');
      return;
    }
    console.log(`Found ${toSeed.length} non-admin users without employee. Backfilling...`);

    const nextCodeResult = await client.query<{ next_num: string }>(
      `SELECT COALESCE(MAX(CAST(REGEXP_REPLACE(employee_code, '^EMP0*', '') AS INTEGER)), 0) + 1 AS next_num
       FROM employees`
    );
    let nextCode = parseInt(nextCodeResult.rows[0]?.next_num ?? '1', 10);

    const teamIds = await client.query<{ id: string }>('SELECT id FROM teams');
    const teamIdList = teamIds.rows.map((r) => r.id);
    const existingEmployees = await client.query<{ id: string }>('SELECT id FROM employees LIMIT 500');
    const managerIds = existingEmployees.rows.map((r) => r.id).filter(Boolean);

    let employmentCount = 0;
    let salaryCount = 0;
    let perfCount = 0;
    let leaveCount = 0;
    let bankCount = 0;

    for (let i = 0; i < toSeed.length; i++) {
      const user = toSeed[i];
      const empId = uuid();
      const code = `EMP${String(nextCode).padStart(6, '0')}`;
      nextCode++;
      const firstName = `First${nextCode}`;
      const lastName = `Last${nextCode}`;
      const phone = `+1${String(1000000000 + nextCode).slice(0, 10)}`;
      const dob = new Date(1980 + (nextCode % 25), nextCode % 12, 1 + (nextCode % 28));

      await client.query(
        `INSERT INTO employees (id, user_id, employee_code, first_name, last_name, phone, date_of_birth, gender)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [empId, user.id, code, firstName, lastName, phone, dob.toISOString().slice(0, 10), pick(GENDERS)]
      );

      const teamId = pick(teamIdList);
      const managerId = managerIds.length > 0 ? pick(managerIds) : null;
      const effectiveFrom = new Date(2023, 0, 1);
      await client.query(
        `INSERT INTO employee_employment_details (id, employee_id, team_id, manager_id, designation, department, employment_type, employment_status, effective_from, effective_to)
         VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, $6, $7, $8, NULL)`,
        [empId, teamId, managerId, pick(DESIGNATIONS), pick(DEPARTMENTS), pick(EMPLOYMENT_TYPES), pick(EMPLOYMENT_STATUSES), effectiveFrom.toISOString().slice(0, 10)]
      );
      employmentCount++;

      const base = 50000 + Math.floor(Math.random() * 150000);
      const bonus = Math.floor(base * 0.1 * Math.random());
      const allowances = Math.floor(base * 0.05 * Math.random());
      const tax = Math.floor((base + bonus) * 0.2 * Math.random());
      await client.query(
        `INSERT INTO employee_salary_history (id, employee_id, base_salary, bonus, allowances, tax_deduction, currency, effective_from, effective_to)
         VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, 'USD', $6, NULL)`,
        [empId, base, bonus, allowances, tax, effectiveFrom.toISOString().slice(0, 10)]
      );
      salaryCount++;

      for (let r = 0; r < 3; r++) {
        const reviewDate = new Date(2023, r * 4, 15);
        await client.query(
          `INSERT INTO employee_performance_history (id, employee_id, performance_rating, kpi_score, review_date, promotion_flag)
           VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5)`,
          [empId, 1 + Math.floor(Math.random() * 5), (3 + Math.random() * 2).toFixed(2), reviewDate.toISOString().slice(0, 10), Math.random() > 0.9]
        );
        perfCount++;
      }

      for (let r = 0; r < 2; r++) {
        const start = new Date(2023, r * 5, 1 + (r % 15));
        const days = 1 + Math.floor(Math.random() * 5);
        const end = new Date(start);
        end.setDate(end.getDate() + days);
        await client.query(
          `INSERT INTO employee_leave_records (id, employee_id, leave_type, start_date, end_date, leave_days, approval_status)
           VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, $6)`,
          [empId, pick(LEAVE_TYPES), start.toISOString().slice(0, 10), end.toISOString().slice(0, 10), days, pick(APPROVAL_STATUSES)]
        );
        leaveCount++;
      }

      await client.query(
        `INSERT INTO employee_bank_details (id, employee_id, bank_name, account_number, ifsc_code, upi_id, is_active)
         VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, true)`,
        [empId, `Bank${(nextCode % 5) + 1}`, `ACC${String(nextCode).padStart(10, '0')}`, `IFSC${(nextCode % 100).toString().padStart(4, '0')}`, `user${nextCode}@pay`]
      );
      bankCount++;

      managerIds.push(empId);

      if ((i + 1) % 200 === 0) console.log(`  employees: ${i + 1}/${toSeed.length}`);
    }

    console.log(`Done. Added ${toSeed.length} employees.`);
    console.log(`  employment_details: +${employmentCount}, salary_history: +${salaryCount}, performance_history: +${perfCount}, leave_records: +${leaveCount}, bank_details: +${bankCount}`);
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
