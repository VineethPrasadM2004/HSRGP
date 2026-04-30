/**
 * Seed script for Report Generation Platform
 * Target sizes: users 10k, teams 100, report_templates 10-20, report_jobs 50k, generated_reports 40k
 * Employees: 9.9k (all non-admin: HR 200, Finance 200, SDE 9.5k) with employment, salary, performance, leave, bank.
 */

import { Pool } from 'pg';
import * as crypto from 'crypto';

const BATCH = 500;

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

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

// Checksum: Periodic = SHA256(template_id + entity_type + entity_id + report_period)
function checksumPeriodic(
  templateId: string,
  entityType: string,
  entityId: string,
  reportPeriod: string
): string {
  return sha256(`${templateId}|${entityType}|${entityId}|${reportPeriod}`);
}

// Live = SHA256(template_id + entity_type + entity_id + data_last_modified)
function checksumLive(
  templateId: string,
  entityType: string,
  entityId: string,
  dataLastModified: string
): string {
  return sha256(`${templateId}|${entityType}|${entityId}|${dataLastModified}`);
}

const ROLES = ['admin', 'hr', 'finance', 'sde'] as const;
const GENDERS = ['male', 'female', 'other'];
const EMPLOYMENT_TYPES = ['full_time', 'part_time', 'contract'];
const EMPLOYMENT_STATUSES = ['active', 'inactive', 'terminated'];
const DEPARTMENTS = ['Engineering', 'HR', 'Finance', 'Sales', 'Marketing', 'Operations', 'Support'];
const DESIGNATIONS = ['Software Engineer', 'Senior Engineer', 'Manager', 'Director', 'Analyst', 'Specialist', 'Lead'];
const LEAVE_TYPES = ['annual', 'sick', 'personal', 'parental', 'unpaid'];
const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'];
const REPORT_PERIODS = ['2024-01', '2024-02', '2024-03', '2024-04', '2024-05', '2024-06', '2024-07', '2024-08', '2024-09', '2024-10', '2024-11', '2024-12'];
const STATUSES = ['queued', 'processing', 'done', 'failed'] as const;
const FORMATS = ['pdf', 'xlsx'];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

type RoleName = 'admin' | 'hr' | 'finance' | 'sde';

type PermissionDef = {
  resource: string;
  action: string;
  description: string;
};

const ROLE_DEFS: { name: RoleName; description: string }[] = [
  { name: 'admin', description: 'Administrator' },
  { name: 'hr', description: 'Human Resources' },
  { name: 'finance', description: 'Finance' },
  { name: 'sde', description: 'Software Development Engineer' },
];

const PERMISSIONS: PermissionDef[] = [
  // Admin - users
  { resource: 'users', action: 'create', description: 'Create users' },
  { resource: 'users', action: 'view', description: 'View users' },
  { resource: 'users', action: 'update', description: 'Update users' },
  { resource: 'users', action: 'delete', description: 'Delete users' },
  // Admin - teams
  { resource: 'teams', action: 'create', description: 'Create teams' },
  { resource: 'teams', action: 'view', description: 'View teams' },
  { resource: 'teams', action: 'update', description: 'Update teams' },
  { resource: 'teams', action: 'delete', description: 'Delete teams' },
  // Employees
  { resource: 'employees', action: 'create', description: 'Create employees' },
  { resource: 'employees', action: 'view', description: 'View employees' },
  { resource: 'employees', action: 'update', description: 'Update employees' },
  { resource: 'employees', action: 'search', description: 'Search employees' },
  { resource: 'employees', action: 'view_sensitive', description: 'View sensitive employee data' },
  // Employment
  { resource: 'employment', action: 'view', description: 'View employment details' },
  { resource: 'employment', action: 'update', description: 'Update employment details' },
  { resource: 'employment', action: 'history_view', description: 'View employment history' },
  // Salary
  { resource: 'salary', action: 'view', description: 'View salary' },
  { resource: 'salary', action: 'update', description: 'Update salary' },
  { resource: 'salary', action: 'history_view', description: 'View salary history' },
  // Performance
  { resource: 'performance', action: 'view', description: 'View performance' },
  { resource: 'performance', action: 'update', description: 'Update performance' },
  { resource: 'performance', action: 'history_view', description: 'View performance history' },
  // Leaves
  { resource: 'leaves', action: 'view', description: 'View leaves' },
  { resource: 'leaves', action: 'create', description: 'Create leave requests' },
  { resource: 'leaves', action: 'update', description: 'Update leave requests' },
  { resource: 'leaves', action: 'approve', description: 'Approve leave requests' },
  { resource: 'leaves', action: 'reject', description: 'Reject leave requests' },
  // Bank details
  { resource: 'bank_details', action: 'view', description: 'View bank details' },
  { resource: 'bank_details', action: 'update', description: 'Update bank details' },
  // Attendance
  { resource: 'attendance', action: 'view_all', description: 'View all attendance' },
  { resource: 'attendance', action: 'view_team', description: 'View team attendance' },
  { resource: 'attendance', action: 'view_self', description: 'View own attendance' },
  // Reports
  { resource: 'reports', action: 'view', description: 'View reports' },
  { resource: 'reports', action: 'view_all', description: 'View all reports' },
  { resource: 'reports', action: 'download', description: 'Download reports' },
  { resource: 'reports', action: 'retry', description: 'Retry failed reports' },
  { resource: 'reports', action: 'view_failed', description: 'View failed reports' },
  { resource: 'reports', action: 'create_team', description: 'Create team reports' },
  { resource: 'reports', action: 'create_finance', description: 'Create finance reports' },
  { resource: 'reports', action: 'create', description: 'Create personal reports' },
  // Payroll
  { resource: 'payroll', action: 'generate', description: 'Generate payroll reports' },
  { resource: 'payroll', action: 'view', description: 'View payroll reports' },
  { resource: 'payroll', action: 'export', description: 'Export payroll data' },
  // System
  { resource: 'system', action: 'view_metrics', description: 'View system metrics' },
  { resource: 'system', action: 'view_jobs', description: 'View system jobs' },
  { resource: 'system', action: 'view_failed_jobs', description: 'View failed system jobs' },
  // Notifications (in-app)
  { resource: 'notifications', action: 'send', description: 'Send notifications to roles' },
  { resource: 'notifications', action: 'view_sent', description: 'View sent notifications' },
  { resource: 'notifications', action: 'view_self', description: 'View my notifications' },
  { resource: 'notifications', action: 'mark_read_self', description: 'Mark my notifications as read' },
  // Profile (SDE)
  { resource: 'profile', action: 'view_self', description: 'View own profile' },
  { resource: 'profile', action: 'update_self', description: 'Update own profile' },
];

const ROLE_PERMISSIONS: Record<string, string[]> = {
  admin: [
    'users:create',
    'users:view',
    'users:update',
    'users:delete',
    'teams:create',
    'teams:view',
    'teams:update',
    'teams:delete',
    'employees:create',
    'employees:view',
    'employees:update',
    'employees:search',
    'employees:view_sensitive',
    'employment:view',
    'employment:update',
    'employment:history_view',
    'salary:view',
    'salary:update',
    'salary:history_view',
    'performance:view',
    'performance:update',
    'performance:history_view',
    'leaves:view',
    'leaves:create',
    'leaves:update',
    'leaves:approve',
    'leaves:reject',
    'bank_details:view',
    'bank_details:update',
    'attendance:view_all',
    'reports:create',
    'reports:create_team',
    'reports:create_finance',
    'reports:view',
    'reports:view_all',
    'reports:download',
    'reports:retry',
    'reports:view_failed',
    'payroll:generate',
    'payroll:view',
    'payroll:export',
    'system:view_metrics',
    'system:view_jobs',
    'system:view_failed_jobs',
    'notifications:send',
    'notifications:view_sent',
  ],
  hr: [
    'employees:view',
    'employees:search',
    'employment:view',
    'employment:update',
    'employment:history_view',
    'performance:view',
    'performance:update',
    'performance:history_view',
    'leaves:view',
    'leaves:create',
    'leaves:update',
    'leaves:approve',
    'leaves:reject',
    'attendance:view_team',
    'attendance:view_self',
    'reports:create_team',
    'reports:view',
    'reports:download',
    'notifications:view_self',
    'notifications:mark_read_self',
  ],
  finance: [
    'salary:view',
    'salary:history_view',
    'bank_details:view',
    'payroll:generate',
    'payroll:view',
    'payroll:export',
    'reports:create_finance',
    'reports:view',
    'reports:download',
    'notifications:view_self',
    'notifications:mark_read_self',
  ],
  sde: [
    'profile:view_self',
    'profile:update_self',
    'attendance:view_self',
    'reports:create',
    'reports:view',
    'reports:download',
    'notifications:view_self',
    'notifications:mark_read_self',
    'leaves:create',
    'leaves:view',
    'salary:view',
    'salary:history_view',
  ],
};

async function run() {
  const client = await pool.connect();
  try {
    console.log('Seeding database...');

    // --- USERS (10,000): admin 100, hr 200, finance 200, sde 9500 ---
    const userIds: string[] = [];
    const userRoles: RoleName[] = [];
    const roleCounts = [100, 200, 200, 9500]; // admin, hr, finance, sde
    const roles = ['admin', 'hr', 'finance', 'sde'];
    let roleIdx = 0;
    let countInRole = 0;
    for (let i = 0; i < 10_000; i++) {
      const id = uuid();
      userIds.push(id);
      if (countInRole >= roleCounts[roleIdx]) {
        roleIdx++;
        countInRole = 0;
      }
      const role = roles[roleIdx] as RoleName;
      userRoles.push(role);
      countInRole++;
      const email = `user${i + 1}@company${(i % 10) + 1}.com`;
      const hash = '$2b$10$' + crypto.randomBytes(31).toString('base64').slice(0, 53);
      await client.query(
        `INSERT INTO users (id, email, password_hash, role, is_active) VALUES ($1, $2, $3, $4, true)`,
        [id, email, hash, role]
      );
      if ((i + 1) % 2000 === 0) console.log(`  users: ${i + 1}`);
    }
    console.log('  users: 10,000');

    // --- ROLES / PERMISSIONS / ROLE PERMISSIONS / USER ROLES ---
    const roleIdByName: Record<string, string> = {};
    for (const def of ROLE_DEFS) {
      const id = uuid();
      roleIdByName[def.name] = id;
      await client.query(
        `INSERT INTO roles (id, name, description) VALUES ($1, $2, $3)`,
        [id, def.name, def.description]
      );
    }
    console.log('  roles seeded');

    const permIdByKey: Record<string, string> = {};
    for (const p of PERMISSIONS) {
      const id = uuid();
      const key = `${p.resource}:${p.action}`;
      permIdByKey[key] = id;
      await client.query(
        `INSERT INTO permissions (id, resource, action, description) VALUES ($1, $2, $3, $4)`,
        [id, p.resource, p.action, p.description]
      );
    }
    console.log('  permissions seeded');

    for (const [roleName, permKeys] of Object.entries(ROLE_PERMISSIONS)) {
      const roleId = roleIdByName[roleName];
      if (!roleId) continue;
      for (const key of permKeys) {
        const permId = permIdByKey[key];
        if (!permId) continue;
        await client.query(
          `INSERT INTO role_permissions (id, role_id, permission_id) VALUES (uuid_generate_v4(), $1, $2)`,
          [roleId, permId]
        );
      }
    }
    console.log('  role_permissions seeded');

    for (let i = 0; i < userIds.length; i++) {
      const role = userRoles[i];
      const roleId = roleIdByName[role];
      if (!roleId) continue;
      await client.query(
        `INSERT INTO user_roles (id, user_id, role_id) VALUES (uuid_generate_v4(), $1, $2)`,
        [userIds[i], roleId]
      );
    }
    console.log('  user_roles seeded');

    // --- DEVICES (one per user: device_id + device_name for profile/sessions) ---
    const deviceNames = ['Chrome - Windows', 'Chrome - Mac', 'Safari - Mac', 'Edge - Windows', 'Firefox - Linux', 'Web Browser'];
    for (let i = 0; i < userIds.length; i++) {
      const deviceId = `seed_${userIds[i].slice(0, 8)}_${i}`;
      const deviceName = deviceNames[i % deviceNames.length];
      const ip = `192.168.${(i >> 8) & 0xff}.${i % 256}`;
      await client.query(
        `INSERT INTO devices (user_id, device_id, device_name, ip_address, user_agent, last_active_at)
         VALUES ($1, $2, $3, $4, $5, NOW() - INTERVAL '${i % 30} days')
         ON CONFLICT (user_id, device_id) DO NOTHING`,
        [userIds[i], deviceId, deviceName, ip, `Mozilla/5.0 (${deviceName})`]
      );
      if ((i + 1) % 2000 === 0) console.log(`  devices: ${i + 1}`);
    }
    console.log(`  devices: ${userIds.length}`);

    // --- TEAMS (100) ---
    const teamIds: string[] = [];
    for (let i = 0; i < 100; i++) {
      const id = uuid();
      teamIds.push(id);
      await client.query(
        `INSERT INTO teams (id, name) VALUES ($1, $2)`,
        [id, `Team ${String(i + 1).padStart(3, '0')}`]
      );
    }
    console.log('  teams: 100');

    // --- EMPLOYEES: all non-admin users (HR, Finance, SDE) so every role has salary/employment/etc. ---
    // User indices: 0-99 admin (no employee), 100-299 HR, 300-499 Finance, 500-9999 SDE
    const additionalUserIndices: number[] = [];
    for (let i = 100; i <= 299; i++) additionalUserIndices.push(i); // HR
    for (let i = 300; i <= 499; i++) additionalUserIndices.push(i); // Finance
    for (let i = 8500; i <= 9999; i++) additionalUserIndices.push(i); // SDE not yet covered
    const employeeUserIds = userIds.slice(500, 8500); // 8000 SDE users (original set)
    const employeeIds: string[] = [];
    let employeeIndex = 0;

    for (let i = 0; i < employeeUserIds.length; i++) {
      const id = uuid();
      employeeIds.push(id);
      employeeIndex++;
      const uid = employeeUserIds[i];
      const code = `EMP${String(employeeIndex).padStart(6, '0')}`;
      const firstName = `First${employeeIndex}`;
      const lastName = `Last${employeeIndex}`;
      const phone = `+1${String(1000000000 + employeeIndex).slice(0, 10)}`;
      const dob = new Date(1980 + (employeeIndex % 25), (employeeIndex % 12), 1 + (employeeIndex % 28));
      await client.query(
        `INSERT INTO employees (id, user_id, employee_code, first_name, last_name, phone, date_of_birth, gender)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [id, uid, code, firstName, lastName, phone, dob.toISOString().slice(0, 10), pick(GENDERS)]
      );
      if (employeeIndex % 2000 === 0) console.log(`  employees: ${employeeIndex}`);
    }

    for (let i = 0; i < additionalUserIndices.length; i++) {
      const id = uuid();
      employeeIds.push(id);
      employeeIndex++;
      const uid = userIds[additionalUserIndices[i]];
      const code = `EMP${String(employeeIndex).padStart(6, '0')}`;
      const firstName = `First${employeeIndex}`;
      const lastName = `Last${employeeIndex}`;
      const phone = `+1${String(1000000000 + employeeIndex).slice(0, 10)}`;
      const dob = new Date(1980 + (employeeIndex % 25), (employeeIndex % 12), 1 + (employeeIndex % 28));
      await client.query(
        `INSERT INTO employees (id, user_id, employee_code, first_name, last_name, phone, date_of_birth, gender)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [id, uid, code, firstName, lastName, phone, dob.toISOString().slice(0, 10), pick(GENDERS)]
      );
      if ((i + 1) % 500 === 0) console.log(`  employees (HR/Finance/SDE): ${employeeIndex}`);
    }
    console.log(`  employees: ${employeeIds.length} (all non-admin roles)`);

    // --- EMPLOYMENT DETAILS (~25,000) ---
    let employmentCount = 0;
    for (let e = 0; e < employeeIds.length; e++) {
      const numRecords = 2 + Math.floor(Math.random() * 2);
      for (let r = 0; r < numRecords; r++) {
        // Use recent years so reports have 2025–2026 data.
        const effectiveFrom = new Date(2024 + r, (e + r) % 12, 1);
        const effectiveTo = r < numRecords - 1 ? new Date(2025 + r, (e + r) % 12, 1) : null;
        const teamId = pick(teamIds);
        const managerId = e > 0 ? pick(employeeIds.slice(0, Math.min(e, 500))) : null;
        await client.query(
          `INSERT INTO employee_employment_details (id, employee_id, team_id, manager_id, designation, department, employment_type, employment_status, effective_from, effective_to)
           VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [employeeIds[e], teamId, managerId, pick(DESIGNATIONS), pick(DEPARTMENTS), pick(EMPLOYMENT_TYPES), pick(EMPLOYMENT_STATUSES), effectiveFrom.toISOString().slice(0, 10), effectiveTo?.toISOString().slice(0, 10) ?? null]
        );
        employmentCount++;
      }
      if ((e + 1) % 2000 === 0) console.log(`  employment_details: ${employmentCount}`);
    }
    console.log(`  employee_employment_details: ${employmentCount}`);

    // --- SALARY HISTORY (~24,000) ---
    let salaryCount = 0;
    for (let e = 0; e < employeeIds.length; e++) {
      const n = 2 + Math.floor(Math.random() * 2);
      for (let r = 0; r < n; r++) {
        const effectiveFrom = new Date(2025, r * 4, 1);
        const effectiveTo = r < n - 1 ? new Date(2025, (r + 1) * 4 - 1, 28) : null;
        const base = 50000 + Math.floor(Math.random() * 150000);
        const bonus = Math.floor(base * 0.1 * Math.random());
        const allowances = Math.floor(base * 0.05 * Math.random());
        const tax = Math.floor((base + bonus) * 0.2 * Math.random());
        await client.query(
          `INSERT INTO employee_salary_history (id, employee_id, base_salary, bonus, allowances, tax_deduction, currency, effective_from, effective_to)
           VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, 'USD', $6, $7)`,
          [employeeIds[e], base, bonus, allowances, tax, effectiveFrom.toISOString().slice(0, 10), effectiveTo?.toISOString().slice(0, 10) ?? null]
        );
        salaryCount++;
      }
      if ((e + 1) % 2000 === 0) console.log(`  salary_history: ${salaryCount}`);
    }
    console.log(`  employee_salary_history: ${salaryCount}`);

    // --- PERFORMANCE HISTORY (~40,000) ---
    let perfCount = 0;
    for (let e = 0; e < employeeIds.length; e++) {
      const n = 4 + Math.floor(Math.random() * 4);
      for (let r = 0; r < n; r++) {
        const reviewDate = new Date(2025, (r * 3) % 12, 15);
        await client.query(
          `INSERT INTO employee_performance_history (id, employee_id, performance_rating, kpi_score, review_date, promotion_flag)
           VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5)`,
          [employeeIds[e], 1 + Math.floor(Math.random() * 5), (3 + Math.random() * 2).toFixed(2), reviewDate.toISOString().slice(0, 10), Math.random() > 0.9]
        );
        perfCount++;
      }
      if ((e + 1) % 2000 === 0) console.log(`  performance_history: ${perfCount}`);
    }
    console.log(`  employee_performance_history: ${perfCount}`);

    // --- LEAVE RECORDS (~80,000) ---
    let leaveCount = 0;
    for (let e = 0; e < employeeIds.length; e++) {
      const n = 8 + Math.floor(Math.random() * 4);
      for (let r = 0; r < n; r++) {
        const start = new Date(2025, (r * 2) % 12, 1 + (r % 20));
        const days = 1 + Math.floor(Math.random() * 5);
        const end = new Date(start);
        end.setDate(end.getDate() + days);
        await client.query(
          `INSERT INTO employee_leave_records (id, employee_id, leave_type, start_date, end_date, leave_days, approval_status)
           VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, $6)`,
          [employeeIds[e], pick(LEAVE_TYPES), start.toISOString().slice(0, 10), end.toISOString().slice(0, 10), days, pick(APPROVAL_STATUSES)]
        );
        leaveCount++;
      }
      if ((e + 1) % 2000 === 0) console.log(`  leave_records: ${leaveCount}`);
    }
    console.log(`  employee_leave_records: ${leaveCount}`);

    // --- BANK DETAILS (~8,000, one per employee) ---
    for (let e = 0; e < employeeIds.length; e++) {
      await client.query(
        `INSERT INTO employee_bank_details (id, employee_id, bank_name, account_number, ifsc_code, upi_id, is_active)
         VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, true)`,
        [employeeIds[e], `Bank${(e % 5) + 1}`, `ACC${String(e + 1).padStart(10, '0')}`, `IFSC${(e % 100).toString().padStart(4, '0')}`, `user${e + 1}@pay`]
      );
      if ((e + 1) % 2000 === 0) console.log(`  bank_details: ${e + 1}`);
    }
    console.log(`  employee_bank_details: ${employeeIds.length}`);

    // --- ATTENDANCE RECORDS (~250 days per employee for 2025) ---
    // Needed for Attendance Summary and Team Attendance templates.
    // Keep it light enough for local dev but representative.
    let attendanceCount = 0;
    for (let e = 0; e < employeeIds.length; e++) {
      // generate weekday attendance from Jan–Dec 2025, skipping weekends
      const start = new Date(2025, 0, 1);
      const end = new Date(2025, 11, 31);
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const day = d.getDay(); // 0 Sun, 6 Sat
        if (day === 0 || day === 6) continue;
        const r = Math.random();
        const status = r < 0.86 ? 'present' : r < 0.92 ? 'wfh' : r < 0.97 ? 'leave' : 'absent';
        const dateStr = d.toISOString().slice(0, 10);
        const checkIn = status === 'present' || status === 'wfh' ? '09:15:00' : null;
        const checkOut = status === 'present' || status === 'wfh' ? '18:10:00' : null;
        await client.query(
          `INSERT INTO employee_attendance_records (id, employee_id, attendance_date, status, check_in_time, check_out_time)
           VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5)
           ON CONFLICT (employee_id, attendance_date) DO NOTHING`,
          [employeeIds[e], dateStr, status, checkIn, checkOut]
        );
        attendanceCount++;
      }
      if ((e + 1) % 250 === 0) console.log(`  attendance: employees ${e + 1}/${employeeIds.length}`);
    }
    console.log(`  employee_attendance_records: ${attendanceCount}`);

    // --- REPORT TEMPLATES (~20) ---
    const templateIds: string[] = [];
    const templateNames = [
      'Employee Profile Report',
      'Salary Slip',
      'Attendance Summary',
      'Performance Report',
      'Team Employee List',
      'Team Performance',
      'Team Attendance',
      'Employee Leave Summary',
      'New Joiners Report',
      'Employee Promotion Report',
      'Payroll Summary',
      'Payroll Bank Transfer',
      'Payroll Tax Report',
      'Payroll Department Report',
      'System Report Jobs',
      'Failed Report Jobs',
      'Report Generation Metrics',
      'Worker Performance Report',
      'Team Salary Distribution',
      'Department Performance Analytics',
    ];
    for (let i = 0; i < templateNames.length; i++) {
      const id = uuid();
      templateIds.push(id);
      await client.query(
        `INSERT INTO report_templates (id, name, version, config, is_active)
         VALUES ($1, $2, 1, $3::jsonb, true)`,
        [
          id,
          templateNames[i],
          JSON.stringify({
            outputs: ['pdf', 'xlsx'],
            params: [{ key: 'from', type: 'date' }, { key: 'to', type: 'date' }],
          }),
        ]
      );
    }
    console.log(`  report_templates: ${templateNames.length}`);

    // --- REPORT JOBS (50,000) with unique checksums (batched) ---
    const jobIds: string[] = [];
    const jobsWithArtifacts: string[] = [];
    const usedChecksums = new Set<string>();
    let jobCount = 0;
    const jobBatch: Array<[string, string, string, string, string, string, string | null, string, string | null, string]> = [];
    while (jobCount < 50_000) {
      const templateId = pick(templateIds);
      const isTeam = Math.random() < 0.2;
      const entityType = isTeam ? 'team' : 'employee';
      const entityId = isTeam ? pick(teamIds) : pick(employeeIds);
      const requestedBy = pick(userIds);
      const mode = Math.random() < 0.6 ? 'periodic' : 'live';
      let checksum: string;
      let reportPeriod: string | null = null;
      let dataLastModified: string | null = null;
      if (mode === 'periodic') {
        reportPeriod = pick(REPORT_PERIODS);
        checksum = checksumPeriodic(templateId, entityType, entityId, reportPeriod);
      } else {
        dataLastModified = new Date(2024, jobCount % 12, 1 + (jobCount % 28)).toISOString();
        checksum = checksumLive(templateId, entityType, entityId, dataLastModified);
      }
      if (usedChecksums.has(checksum)) continue;
      usedChecksums.add(checksum);
      const status = jobCount < 40_000 ? 'done' : pick(['queued', 'processing', 'failed']);
      const id = uuid();
      jobIds.push(id);
      if (status === 'done') jobsWithArtifacts.push(id);
      jobBatch.push([id, entityId, entityType, requestedBy, templateId, mode, reportPeriod ?? '', status, checksum, dataLastModified ?? '']);
      jobCount++;
      if (jobBatch.length >= BATCH) {
        for (const row of jobBatch) {
          await client.query(
            `INSERT INTO report_jobs (id, entity_id, entity_type, requested_by, template_id, report_mode, report_period, status, checksum, data_last_modified, retry_count, max_retries)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 0, 3)`,
            [row[0], row[1], row[2], row[3], row[4], row[5], row[6] || null, row[7], row[8], row[9] || null]
          );
        }
        jobBatch.length = 0;
        if (jobCount % 5000 === 0) console.log(`  report_jobs: ${jobCount}`);
      }
    }
    for (const row of jobBatch) {
      await client.query(
        `INSERT INTO report_jobs (id, entity_id, entity_type, requested_by, template_id, report_mode, report_period, status, checksum, data_last_modified, retry_count, max_retries)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 0, 3)`,
        [row[0], row[1], row[2], row[3], row[4], row[5], row[6] || null, row[7], row[8], row[9] || null]
      );
    }
    console.log('  report_jobs: 50,000');

    // --- GENERATED REPORTS (40,000) batched ---
    for (let i = 0; i < jobsWithArtifacts.length; i += BATCH) {
      const chunk = jobsWithArtifacts.slice(i, i + BATCH);
      for (const jobId of chunk) {
        const format = pick(FORMATS);
        const fileSize = 50000 + Math.floor(Math.random() * 500000);
        const fileUrl = `s3://reports-bucket/${jobId}.${format}`;
        await client.query(
          `INSERT INTO generated_reports (id, job_id, file_url, file_format, file_size) VALUES (uuid_generate_v4(), $1, $2, $3, $4)`,
          [jobId, fileUrl, format, fileSize]
        );
      }
      if ((i + chunk.length) % 5000 === 0) console.log(`  generated_reports: ${i + chunk.length}`);
    }
    console.log('  generated_reports: 40,000');

    // --- REPORT DEPENDENCIES (optional, 2000) ---
    for (let i = 0; i < 2000; i++) {
      const parent = pick(jobsWithArtifacts);
      let child = pick(jobIds);
      if (parent === child) child = jobIds[(jobIds.indexOf(parent) + 1) % jobIds.length];
      await client.query(
        `INSERT INTO report_dependencies (id, parent_job_id, child_job_id) VALUES (uuid_generate_v4(), $1, $2)`,
        [parent, child]
      );
    }
    console.log('  report_dependencies: 2,000');

    console.log('Seed completed successfully.');
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
