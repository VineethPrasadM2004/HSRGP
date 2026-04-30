import amqp from 'amqplib';
import { Pool } from 'pg';
import Redis from 'ioredis';
import { config } from './config';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import ExcelJS from 'exceljs';

const WORKER_ID = `worker-${Math.random().toString(36).slice(2, 8)}`;

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

/** S3 prefix segment from the user who queued the job (users.role). */
function roleFolder(role: string | null | undefined): string {
  if (!role) return 'unknown';
  const r = role.toLowerCase();
  if (r === 'admin' || r === 'hr' || r === 'finance' || r === 'sde') return r;
  return 'unknown';
}

/**
 * S3 folder layout under the bucket:
 *   env=<dev|prod|…>/user_id=<uuid>/role=<role>/report_type=<slug>/year=<yyyy>/month=<mm>/day=<dd>/
 */
function buildReportPathBase(params: {
  requesterRole: string | null | undefined;
  requestedBy: string | null | undefined;
  reportTypeSlug: string;
  at: Date;
}): string {
  const envTag = config.reportS3Env;
  const uid = params.requestedBy ?? 'unknown';
  const r = roleFolder(params.requesterRole);
  const typeSlug = params.reportTypeSlug || 'report';
  const y = params.at.getUTCFullYear();
  const m = String(params.at.getUTCMonth() + 1).padStart(2, '0');
  const d = String(params.at.getUTCDate()).padStart(2, '0');
  return `env=${envTag}/user_id=${uid}/role=${r}/report_type=${typeSlug}/year=${y}/month=${m}/day=${d}`;
}

function styleHeaderRow(row: ExcelJS.Row) {
  row.font = { bold: true };
  row.alignment = { vertical: 'middle' };
  row.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF4F4F5' },
    };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FFD4D4D8' } },
    };
  });
}

function selectRetryQueueName(nextRetryCount: number): string {
  // nextRetryCount starts at 1
  if (nextRetryCount <= 1) return config.rabbitmq.retryQueues[0].name; // 5s
  if (nextRetryCount === 2) return config.rabbitmq.retryQueues[1].name; // 30s
  return config.rabbitmq.retryQueues[2].name; // 2m
}

const pool = new Pool({
  host: config.db.host,
  port: config.db.port,
  database: config.db.database,
  user: config.db.user,
  password: config.db.password,
});

const redis = new Redis(config.redis.url);
// Separate connection for pub/sub if needed later; for now, reuse one for publish.

const s3 = new S3Client({
  region: config.s3.region,
  endpoint: config.s3.endpoint,
  credentials: {
    accessKeyId: config.s3.accessKeyId,
    secretAccessKey: config.s3.secretAccessKey,
  },
  forcePathStyle: config.s3.forcePathStyle,
});

async function uploadReportToS3(params: {
  jobId: string;
  fileFormat: string;
  body: Buffer;
  objectKey?: string;
  reportPathBase: string;
}): Promise<string> {
  const key = params.objectKey ?? `${params.reportPathBase}/${params.jobId}.${params.fileFormat}`;
  await s3.send(
    new PutObjectCommand({
      Bucket: config.s3.bucket,
      Key: key,
      Body: params.body,
      ContentType:
        params.fileFormat === 'xlsx'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'application/octet-stream',
    })
  );
  return `s3://${config.s3.bucket}/${key}`;
}

async function updateStatusInRedis(jobId: string, status: string, errorMessage: string | null) {
  const statusKey = `report:status:${jobId}`;
  const payload = {
    status,
    errorMessage,
    updatedAt: new Date().toISOString(),
  };
  await redis.set(statusKey, JSON.stringify(payload));
}

async function updateFileInRedis(jobId: string, fileUrl: string, fileFormat: string, fileSize: number) {
  const fileKey = `report:file:${jobId}`;
  const payload = {
    url: fileUrl,
    format: fileFormat,
    size: fileSize,
    updatedAt: new Date().toISOString(),
  };
  await redis.set(fileKey, JSON.stringify(payload));
}

type ReportEvent = {
  jobId: string;
  status: string;
  timestamp: string;
  errorMessage?: string | null;
  fileUrl?: string | null; // legacy field (kept for compatibility)
  file?: { url: string; format: string; size: number } | null;
};

async function publishEvent(event: Omit<ReportEvent, 'timestamp'> & { timestamp?: string }) {
  const payload: ReportEvent = {
    timestamp: event.timestamp ?? new Date().toISOString(),
    jobId: event.jobId,
    status: event.status,
    errorMessage: event.errorMessage ?? null,
    file: event.file ?? null,
    fileUrl: event.fileUrl ?? (event.file ? event.file.url : null),
  };
  await redis.publish('report:events', JSON.stringify(payload));
}

async function scheduleRetry(params: {
  jobId: string;
  channel: amqp.Channel;
  originalPayload: any;
  errorMessage: string;
}): Promise<boolean> {
  const { jobId, channel, originalPayload, errorMessage } = params;

  const result = await pool.query<{ retry_count: number; max_retries: number }>(
    `SELECT retry_count, max_retries
     FROM report_jobs
     WHERE id = $1`,
    [jobId]
  );
  const row = result.rows[0];
  if (!row) return false;

  const nextRetryCount = row.retry_count + 1;
  if (nextRetryCount > row.max_retries) {
    return false;
  }

  await pool.query(
    `UPDATE report_jobs
     SET status = 'queued',
         retry_count = $2,
         error_message = $3,
         locked_by = NULL,
         locked_at = NULL,
         updated_at = NOW()
     WHERE id = $1`,
    [jobId, nextRetryCount, errorMessage]
  );

  await updateStatusInRedis(jobId, 'queued', errorMessage);
  await publishEvent({ jobId, status: 'queued', errorMessage });

  const retryQueue = selectRetryQueueName(nextRetryCount);
  const payload = Buffer.from(JSON.stringify(originalPayload));
  channel.sendToQueue(retryQueue, payload, { persistent: true });

  return true;
}

async function processJob(msg: amqp.ConsumeMessage, channel: amqp.Channel) {
  const content = msg.content.toString();
  let payload: any;
  try {
    payload = JSON.parse(content);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Invalid message JSON, acking and discarding:', err);
    channel.ack(msg);
    return;
  }

  const jobId: string | undefined = payload.jobId;
  if (!jobId) {
    // eslint-disable-next-line no-console
    console.error('Missing jobId in message, acking and discarding');
    channel.ack(msg);
    return;
  }

  try {
    // 1. Mark job as processing (optimistic lock on current status = queued)
    const processingResult = await pool.query(
      `UPDATE report_jobs
       SET status = 'processing',
           locked_by = $2,
           locked_at = NOW(),
           updated_at = NOW()
       WHERE id = $1 AND status = 'queued'
       RETURNING id`,
      [jobId, WORKER_ID]
    );

    if (processingResult.rowCount === 0) {
      // Someone else already processed or job is not queued.
      channel.ack(msg);
      return;
    }

    await updateStatusInRedis(jobId, 'processing', null);
    await publishEvent({ jobId, status: 'processing', errorMessage: null });

    // 2. Generate Excel report (XLSX only for now)
    const jobRow = await pool.query<{
      id: string;
      entity_id: string;
      entity_type: 'employee' | 'team';
      template_id: string;
      report_mode: string;
      report_period: string | null;
      data_last_modified: string | null;
      requested_by: string | null;
      requester_role: string | null;
    }>(
      `SELECT rj.id,
              rj.entity_id,
              rj.entity_type,
              rj.template_id,
              rj.report_mode,
              rj.report_period,
              rj.data_last_modified,
              rj.requested_by,
              u.role::text AS requester_role
       FROM report_jobs rj
       LEFT JOIN users u ON u.id = rj.requested_by
       WHERE rj.id = $1`,
      [jobId]
    );
    const jobCtx = jobRow.rows[0];
    if (!jobCtx) throw new Error('Job not found in DB');

    const tplRow = await pool.query<{ id: string; name: string; version: number; config: any }>(
      `SELECT id, name, version, config FROM report_templates WHERE id = $1`,
      [jobCtx.template_id]
    );
    const template = tplRow.rows[0];
    if (!template) throw new Error('Template not found');

    const reportTypeSlug = slugify(template.name);
    const reportPathBase = buildReportPathBase({
      requesterRole: jobCtx.requester_role,
      requestedBy: jobCtx.requested_by,
      reportTypeSlug,
      at: new Date(),
    });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Report Platform Worker';
    workbook.created = new Date();

    const tplName = template.name.toLowerCase();
    let objectKey: string | undefined;

    if (jobCtx.entity_type === 'employee') {
      const empRow = await pool.query<{
        id: string;
        employee_code: string;
        first_name: string;
        last_name: string;
        phone: string | null;
        date_of_birth: Date | null;
        gender: string | null;
      }>(
        `SELECT id, employee_code, first_name, last_name, phone, date_of_birth, gender
         FROM employees WHERE id = $1`,
        [jobCtx.entity_id]
      );
      const emp = empRow.rows[0];
      if (!emp) throw new Error('Employee not found');

      const baseNameSlug = slugify(template.name);
      const empNameSlugEarly = slugify(`${emp.first_name}-${emp.last_name}`);
      let employeeReportEarlyExit = false;

      if (tplName === 'employment history report') {
        const hist = await pool.query<{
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
           ORDER BY e.effective_from ASC`,
          [emp.id]
        );
        const wsEmp = workbook.addWorksheet('Employee');
        styleHeaderRow(wsEmp.addRow(['Code', 'First Name', 'Last Name', 'Email on file']));
        wsEmp.addRow([emp.employee_code, emp.first_name, emp.last_name, '—']);
        const wsHist = workbook.addWorksheet('Employment History');
        styleHeaderRow(
          wsHist.addRow([
            'Team',
            'Designation',
            'Department',
            'Type',
            'Status',
            'Effective From',
            'Effective To',
          ])
        );
        wsHist.columns = [
          { width: 18 },
          { width: 18 },
          { width: 18 },
          { width: 14 },
          { width: 14 },
          { width: 14 },
          { width: 14 },
        ];
        for (const r of hist.rows) {
          wsHist.addRow([
            r.team_name ?? '—',
            r.designation ?? '—',
            r.department ?? '—',
            r.employment_type ?? '—',
            r.employment_status ?? '—',
            r.effective_from ? r.effective_from.toISOString().slice(0, 10) : '—',
            r.effective_to ? r.effective_to.toISOString().slice(0, 10) : '—',
          ]);
        }
        objectKey = `${reportPathBase}/${baseNameSlug}_${empNameSlugEarly}_${jobId}.xlsx`;
        employeeReportEarlyExit = true;
      } else if (tplName === 'leave balance report') {
        const POLICY: Record<string, number> = {
          annual: 20,
          sick: 10,
          personal: 5,
          parental: 30,
          unpaid: 0,
        };
        const usedApproved = await pool.query<{ leave_type: string; days: string }>(
          `SELECT COALESCE(leave_type, 'other') AS leave_type, COALESCE(SUM(leave_days), 0)::text AS days
           FROM employee_leave_records
           WHERE employee_id = $1 AND approval_status = 'approved'
             AND start_date >= date_trunc('year', CURRENT_DATE)::date
           GROUP BY leave_type`,
          [emp.id]
        );
        const usedPending = await pool.query<{ leave_type: string; days: string }>(
          `SELECT COALESCE(leave_type, 'other') AS leave_type, COALESCE(SUM(leave_days), 0)::text AS days
           FROM employee_leave_records
           WHERE employee_id = $1 AND approval_status = 'pending'
             AND start_date >= date_trunc('year', CURRENT_DATE)::date
           GROUP BY leave_type`,
          [emp.id]
        );
        const apprMap = new Map<string, number>();
        for (const r of usedApproved.rows) apprMap.set(r.leave_type.toLowerCase(), parseFloat(r.days) || 0);
        const pendMap = new Map<string, number>();
        for (const r of usedPending.rows) pendMap.set(r.leave_type.toLowerCase(), parseFloat(r.days) || 0);
        const wsEmp = workbook.addWorksheet('Employee');
        styleHeaderRow(wsEmp.addRow(['Code', 'Name']));
        wsEmp.addRow([emp.employee_code, `${emp.first_name} ${emp.last_name}`]);
        const wsBal = workbook.addWorksheet('Leave Balance');
        styleHeaderRow(
          wsBal.addRow(['Leave Type', 'Allocated (policy)', 'Approved used (YTD)', 'Pending', 'Balance'])
        );
        wsBal.columns = [{ width: 16 }, { width: 18 }, { width: 18 }, { width: 12 }, { width: 12 }];
        const types = new Set([...Object.keys(POLICY), ...apprMap.keys(), ...pendMap.keys()]);
        for (const lt of [...types].sort()) {
          const key = lt.toLowerCase();
          const alloc = POLICY[key] ?? 0;
          const ap = apprMap.get(key) ?? 0;
          const pe = pendMap.get(key) ?? 0;
          const bal = alloc === 0 && key === 'unpaid' ? '—' : String(Math.max(0, alloc - ap - pe));
          wsBal.addRow([lt, alloc || '—', ap, pe, bal]);
        }
        objectKey = `${reportPathBase}/${baseNameSlug}_${empNameSlugEarly}_${jobId}.xlsx`;
        employeeReportEarlyExit = true;
      }

      if (!employeeReportEarlyExit) {
      // Employment (latest)
      const employment = await pool.query<{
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
         ORDER BY e.effective_from DESC
         LIMIT 1`,
        [emp.id]
      );
      const er = employment.rows[0];

      // Salary history
      const salaries = await pool.query<{
        base_salary: string | null;
        bonus: string | null;
        allowances: string | null;
        tax_deduction: string | null;
        currency: string | null;
        effective_from: Date;
        effective_to: Date | null;
      }>(
        `SELECT base_salary, bonus, allowances, tax_deduction, currency, effective_from, effective_to
         FROM employee_salary_history
         WHERE employee_id = $1
         ORDER BY effective_from DESC`,
        [emp.id]
      );

      // Leave records
      const leaves = await pool.query<{
        leave_type: string | null;
        start_date: Date | null;
        end_date: Date | null;
        leave_days: number | null;
        approval_status: string | null;
      }>(
        `SELECT leave_type, start_date, end_date, leave_days, approval_status
         FROM employee_leave_records
         WHERE employee_id = $1
         ORDER BY start_date DESC NULLS LAST`,
        [emp.id]
      );

      // Performance
      const perf = await pool.query<{
        performance_rating: number | null;
        kpi_score: string | null;
        review_date: Date | null;
        promotion_flag: boolean;
      }>(
        `SELECT performance_rating, kpi_score, review_date, promotion_flag
         FROM employee_performance_history
         WHERE employee_id = $1
         ORDER BY review_date DESC NULLS LAST`,
        [emp.id]
      );

      // Attendance
      const attendance = await pool.query<{
        attendance_date: Date;
        status: string;
        check_in_time: string | null;
        check_out_time: string | null;
      }>(
        `SELECT attendance_date, status, check_in_time, check_out_time
         FROM employee_attendance_records
         WHERE employee_id = $1
         ORDER BY attendance_date DESC`,
        [emp.id]
      );

      // Decide which sheets to include based on template name
      const isProfile =
        tplName === 'employee profile report' || tplName === 'new joiners report';
      const isSalary =
        tplName === 'salary slip' ||
        tplName === 'payroll summary' ||
        tplName === 'payroll bank transfer' ||
        tplName === 'payroll tax report' ||
        tplName === 'payroll department report';
      const isAttendance =
        tplName === 'attendance summary' || tplName === 'team attendance';
      const isPerformance =
        tplName === 'performance report' ||
        tplName === 'worker performance report' ||
        tplName === 'employee promotion report';
      const isLeaves = tplName === 'employee leave summary';

      if (isProfile || (!isSalary && !isAttendance && !isPerformance && !isLeaves)) {
        const wsEmployment = workbook.addWorksheet('Employment');
        styleHeaderRow(
          wsEmployment.addRow([
            'Team',
            'Designation',
            'Department',
            'Type',
            'Status',
            'Effective From',
            'Effective To',
          ])
        );
        wsEmployment.columns = [
          { width: 18 },
          { width: 18 },
          { width: 18 },
          { width: 14 },
          { width: 14 },
          { width: 14 },
          { width: 14 },
        ];
        wsEmployment.addRow([
          er?.team_name ?? '—',
          er?.designation ?? '—',
          er?.department ?? '—',
          er?.employment_type ?? '—',
          er?.employment_status ?? '—',
          er?.effective_from ? er.effective_from.toISOString().slice(0, 10) : '—',
          er?.effective_to ? er.effective_to.toISOString().slice(0, 10) : '—',
        ]);
      }

      if (isSalary || (!isProfile && !isAttendance && !isPerformance && !isLeaves)) {
        const wsSalary = workbook.addWorksheet('Salary');
        styleHeaderRow(wsSalary.addRow(['Base', 'Bonus', 'Allowances', 'Tax', 'Currency', 'From', 'To']));
        wsSalary.columns = [
          { width: 14 },
          { width: 12 },
          { width: 14 },
          { width: 12 },
          { width: 10 },
          { width: 14 },
          { width: 14 },
        ];
        for (const s of salaries.rows) {
          wsSalary.addRow([
            s.base_salary ? Number(s.base_salary) : null,
            s.bonus ? Number(s.bonus) : null,
            s.allowances ? Number(s.allowances) : null,
            s.tax_deduction ? Number(s.tax_deduction) : null,
            s.currency ?? '—',
            s.effective_from.toISOString().slice(0, 10),
            s.effective_to ? s.effective_to.toISOString().slice(0, 10) : null,
          ]);
        }
      }

      if (isLeaves || (!isProfile && !isSalary && !isAttendance && !isPerformance)) {
        const wsLeaves = workbook.addWorksheet('Leaves');
        styleHeaderRow(wsLeaves.addRow(['Type', 'Start', 'End', 'Days', 'Status']));
        wsLeaves.columns = [
          { width: 18 },
          { width: 14 },
          { width: 14 },
          { width: 10 },
          { width: 14 },
        ];
        for (const l of leaves.rows) {
          wsLeaves.addRow([
            l.leave_type ?? '—',
            l.start_date ? l.start_date.toISOString().slice(0, 10) : null,
            l.end_date ? l.end_date.toISOString().slice(0, 10) : null,
            l.leave_days ?? null,
            l.approval_status ?? '—',
          ]);
        }
      }

      if (isPerformance) {
        const wsPerf = workbook.addWorksheet('Performance');
        styleHeaderRow(wsPerf.addRow(['Review Date', 'Rating', 'KPI Score', 'Promotion']));
        wsPerf.columns = [
          { width: 14 },
          { width: 10 },
          { width: 12 },
          { width: 12 },
        ];
        for (const p of perf.rows) {
          // For Employee Promotion Report, only include promotion rows
          if (tplName === 'employee promotion report' && !p.promotion_flag) continue;
          wsPerf.addRow([
            p.review_date ? p.review_date.toISOString().slice(0, 10) : null,
            p.performance_rating ?? null,
            p.kpi_score != null ? Number(p.kpi_score) : null,
            p.promotion_flag ? 'Yes' : 'No',
          ]);
        }
      }

      if (isAttendance) {
        const wsAtt = workbook.addWorksheet('Attendance');
        styleHeaderRow(wsAtt.addRow(['Date', 'Status', 'Check-in', 'Check-out']));
        wsAtt.columns = [
          { width: 14 },
          { width: 12 },
          { width: 12 },
          { width: 12 },
        ];
        for (const a of attendance.rows) {
          wsAtt.addRow([
            a.attendance_date.toISOString().slice(0, 10),
            a.status,
            a.check_in_time,
            a.check_out_time,
          ]);
        }
      }

      // For employee reports, name file based on template and employee
      const baseName = slugify(template.name);
      const empNameSlug = slugify(`${emp.first_name}-${emp.last_name}`);
      objectKey = `${reportPathBase}/${baseName}_${empNameSlug}_${jobId}.xlsx`;
      }
    } else {
      // TEAM ENTITY REPORTS
      const teamRow = await pool.query<{ id: string; name: string }>(
        `SELECT id, name FROM teams WHERE id = $1`,
        [jobCtx.entity_id]
      );
      const team = teamRow.rows[0];
      if (!team) throw new Error('Team not found');

      const tplNameTeam = template.name.toLowerCase();

      // Common: team members (latest employment in this team)
      const members = await pool.query<{
        id: string;
        employee_code: string;
        first_name: string;
        last_name: string;
        designation: string | null;
        department: string | null;
        employment_status: string | null;
      }>(
        `WITH latest AS (
           SELECT DISTINCT ON (employee_id) employee_id, designation, department, employment_status
           FROM employee_employment_details
           WHERE team_id = $1
           ORDER BY employee_id, effective_from DESC
         )
         SELECT e.id, e.employee_code, e.first_name, e.last_name,
                l.designation, l.department, l.employment_status
         FROM employees e
         JOIN latest l ON l.employee_id = e.id
         ORDER BY e.employee_code`,
        [team.id]
      );

      // Team sheet
      const wsTeam = workbook.addWorksheet('Team');
      styleHeaderRow(wsTeam.addRow(['Team Name']));
      wsTeam.columns = [{ width: 28 }];
      wsTeam.addRow([team.name]);

      const isTeamPerf = tplNameTeam.includes('performance');
      const isTeamAtt = tplNameTeam.includes('attendance');
      const isTeamSalary = tplNameTeam.includes('salary');
      const isTeamList = tplNameTeam.includes('employee') || tplNameTeam.includes('member');

      // TEAM EMPLOYEE LIST (or fallback)
      const needMembersSheet = isTeamList || (!isTeamPerf && !isTeamAtt && !isTeamSalary);
      if (needMembersSheet) {
        const wsMembers = workbook.addWorksheet('Members');
        styleHeaderRow(wsMembers.addRow(['Code', 'Name', 'Designation', 'Department', 'Status']));
        wsMembers.columns = [
          { width: 12 },
          { width: 24 },
          { width: 18 },
          { width: 18 },
          { width: 14 },
        ];
        for (const m of members.rows) {
          wsMembers.addRow([
            m.employee_code,
            `${m.first_name} ${m.last_name}`,
            m.designation ?? '—',
            m.department ?? '—',
            m.employment_status ?? '—',
          ]);
        }
      }

      // TEAM PERFORMANCE
      if (isTeamPerf) {
        const wsPerf = workbook.addWorksheet('Performance');
        styleHeaderRow(
          wsPerf.addRow(['Employee Code', 'Name', 'Review Date', 'Rating', 'KPI Score', 'Promotion'])
        );
        wsPerf.columns = [
          { width: 12 },
          { width: 24 },
          { width: 14 },
          { width: 10 },
          { width: 12 },
          { width: 12 },
        ];

        const perf = await pool.query<{
          employee_id: string;
          employee_code: string;
          first_name: string;
          last_name: string;
          performance_rating: number | null;
          kpi_score: string | null;
          review_date: Date | null;
          promotion_flag: boolean;
        }>(
          `SELECT e.id AS employee_id, e.employee_code, e.first_name, e.last_name,
                  p.performance_rating, p.kpi_score, p.review_date, p.promotion_flag
           FROM employees e
           JOIN employee_performance_history p ON p.employee_id = e.id
           JOIN employee_employment_details d ON d.employee_id = e.id
           WHERE d.team_id = $1
           ORDER BY p.review_date DESC NULLS LAST`,
          [team.id]
        );

        for (const r of perf.rows) {
          wsPerf.addRow([
            r.employee_code,
            `${r.first_name} ${r.last_name}`,
            r.review_date ? r.review_date.toISOString().slice(0, 10) : null,
            r.performance_rating ?? null,
            r.kpi_score != null ? Number(r.kpi_score) : null,
            r.promotion_flag ? 'Yes' : 'No',
          ]);
        }
      }

      // TEAM ATTENDANCE
      if (isTeamAtt) {
        const wsAtt = workbook.addWorksheet('Attendance');
        styleHeaderRow(
          wsAtt.addRow(['Date', 'Employee Code', 'Name', 'Status', 'Check-in', 'Check-out'])
        );
        wsAtt.columns = [
          { width: 14 },
          { width: 12 },
          { width: 24 },
          { width: 12 },
          { width: 12 },
          { width: 12 },
        ];

        const attendance = await pool.query<{
          attendance_date: Date;
          status: string;
          check_in_time: string | null;
          check_out_time: string | null;
          employee_code: string;
          first_name: string;
          last_name: string;
        }>(
          `SELECT a.attendance_date, a.status, a.check_in_time, a.check_out_time,
                  e.employee_code, e.first_name, e.last_name
           FROM employee_attendance_records a
           JOIN employees e ON e.id = a.employee_id
           JOIN employee_employment_details d ON d.employee_id = e.id
           WHERE d.team_id = $1
           ORDER BY a.attendance_date DESC`,
          [team.id]
        );

        for (const a of attendance.rows) {
          wsAtt.addRow([
            a.attendance_date.toISOString().slice(0, 10),
            a.employee_code,
            `${a.first_name} ${a.last_name}`,
            a.status,
            a.check_in_time,
            a.check_out_time,
          ]);
        }
      }

      // TEAM SALARY DISTRIBUTION
      if (isTeamSalary) {
        const wsSalaryTeam = workbook.addWorksheet('Salary Distribution');
        styleHeaderRow(
          wsSalaryTeam.addRow([
            'Employee Code',
            'Name',
            'Base',
            'Bonus',
            'Allowances',
            'Tax',
            'Currency',
            'From',
            'To',
          ])
        );
        wsSalaryTeam.columns = [
          { width: 12 },
          { width: 24 },
          { width: 14 },
          { width: 12 },
          { width: 14 },
          { width: 12 },
          { width: 10 },
          { width: 14 },
          { width: 14 },
        ];

        const salariesTeam = await pool.query<{
          employee_code: string;
          first_name: string;
          last_name: string;
          base_salary: string | null;
          bonus: string | null;
          allowances: string | null;
          tax_deduction: string | null;
          currency: string | null;
          effective_from: Date;
          effective_to: Date | null;
        }>(
          `SELECT e.employee_code, e.first_name, e.last_name,
                  s.base_salary, s.bonus, s.allowances, s.tax_deduction,
                  s.currency, s.effective_from, s.effective_to
           FROM employee_salary_history s
           JOIN employees e ON e.id = s.employee_id
           JOIN employee_employment_details d ON d.employee_id = e.id
           WHERE d.team_id = $1
           ORDER BY s.effective_from DESC`,
          [team.id]
        );

        for (const s of salariesTeam.rows) {
          wsSalaryTeam.addRow([
            s.employee_code,
            `${s.first_name} ${s.last_name}`,
            s.base_salary ? Number(s.base_salary) : null,
            s.bonus ? Number(s.bonus) : null,
            s.allowances ? Number(s.allowances) : null,
            s.tax_deduction ? Number(s.tax_deduction) : null,
            s.currency ?? '—',
            s.effective_from.toISOString().slice(0, 10),
            s.effective_to ? s.effective_to.toISOString().slice(0, 10) : null,
          ]);
        }
      }

      if (!objectKey) {
        const teamSlug = slugify(team.name);
        const baseTeam = slugify(template.name);
        objectKey = `${reportPathBase}/${baseTeam}_${teamSlug}_${jobId}.xlsx`;
      }
    }

    const buffer = (await workbook.xlsx.writeBuffer()) as ArrayBuffer;
    const body = Buffer.from(buffer);
    const fileFormat = 'xlsx';
    const fileSize = body.length;
    const fileUrl = await uploadReportToS3({ jobId, fileFormat, body, objectKey, reportPathBase });

    // 3. Insert generated_report record
    const insertArtifact = await pool.query(
      `INSERT INTO generated_reports (id, job_id, file_url, file_format, file_size)
       VALUES (uuid_generate_v4(), $1, $2, $3, $4)
       RETURNING id`,
      [jobId, fileUrl, fileFormat, fileSize]
    );

    if (insertArtifact.rowCount === 0) {
      throw new Error('Failed to insert generated_report');
    }

    // 4. Mark job as done
    await pool.query(
      `UPDATE report_jobs
       SET status = 'done',
           error_message = NULL,
           updated_at = NOW()
       WHERE id = $1`,
      [jobId]
    );

    await updateStatusInRedis(jobId, 'done', null);
    await updateFileInRedis(jobId, fileUrl, fileFormat, fileSize);
    await publishEvent({
      jobId,
      status: 'done',
      errorMessage: null,
      file: { url: fileUrl, format: fileFormat, size: fileSize },
    });

    channel.ack(msg);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Error processing job', jobId, err);
    // Try to mark as failed
    const message =
      err instanceof Error ? err.message.slice(0, 500) : 'Unknown worker error';
    try {
      const didSchedule = await scheduleRetry({
        jobId,
        channel,
        originalPayload: payload,
        errorMessage: message,
      });

      if (didSchedule) {
        channel.ack(msg);
        return;
      }

      await pool.query(
        `UPDATE report_jobs
         SET status = 'failed',
             error_message = $2,
             locked_by = NULL,
             locked_at = NULL,
             updated_at = NOW()
         WHERE id = $1`,
        [jobId, message]
      );
      await updateStatusInRedis(jobId, 'failed', message);
      await publishEvent({ jobId, status: 'failed', errorMessage: message });
    } catch (innerErr) {
      // eslint-disable-next-line no-console
      console.error('Failed to mark job as failed', innerErr);
    }

    // Move to DLQ by rejecting without requeue
    channel.nack(msg, false, false);
  }
}

async function recoverStuckJobs(channel: amqp.Channel): Promise<void> {
  const cutoffSeconds = config.recovery.stuckJobAfterSeconds;
  const limit = config.recovery.maxRecoveredPerScan;

  const result = await pool.query<{ id: string }>(
    `WITH stuck AS (
       SELECT id
       FROM report_jobs
       WHERE status = 'processing'
         AND locked_at IS NOT NULL
         AND locked_at < NOW() - ($1 || ' seconds')::interval
       ORDER BY locked_at ASC
       LIMIT $2
     )
     UPDATE report_jobs
     SET status = 'queued',
         locked_by = NULL,
         locked_at = NULL,
         updated_at = NOW(),
         error_message = COALESCE(error_message, 'Recovered from stuck processing state')
     WHERE id IN (SELECT id FROM stuck)
     RETURNING id`,
    [cutoffSeconds, limit]
  );

  for (const row of result.rows) {
    const jobId = row.id;
    await updateStatusInRedis(jobId, 'queued', 'Recovered from stuck processing state');
    await publishEvent({
      jobId,
      status: 'queued',
      errorMessage: 'Recovered from stuck processing state',
    });
    channel.sendToQueue(config.rabbitmq.reportQueue, Buffer.from(JSON.stringify({ jobId })), {
      persistent: true,
    });
  }
}

async function start() {
  // eslint-disable-next-line no-console
  console.log(`Worker ${WORKER_ID} starting...`);

  const connection = await amqp.connect(config.rabbitmq.url);
  const channel = await connection.createChannel();

  await channel.assertQueue(config.rabbitmq.reportQueue, {
    durable: true,
    deadLetterExchange: '',
    deadLetterRoutingKey: config.rabbitmq.deadLetterQueue,
  });
  await channel.assertQueue(config.rabbitmq.deadLetterQueue, {
    durable: true,
  });

  // Retry queues: TTL → dead-letter back to reportQueue
  for (const q of config.rabbitmq.retryQueues) {
    await channel.assertQueue(q.name, {
      durable: true,
      arguments: {
        'x-message-ttl': q.delayMs,
        'x-dead-letter-exchange': '',
        'x-dead-letter-routing-key': config.rabbitmq.reportQueue,
      },
    });
  }

  channel.prefetch(config.rabbitmq.prefetch);

  await channel.consume(
    config.rabbitmq.reportQueue,
    (msg) => {
      if (!msg) return;
      void processJob(msg, channel);
    },
    { noAck: false }
  );

  // eslint-disable-next-line no-console
  console.log(
    `Worker ${WORKER_ID} consuming from ${config.rabbitmq.reportQueue} (prefetch=${config.rabbitmq.prefetch})`
  );

  // Stuck-job recovery loop
  const scanMs = config.recovery.scanEverySeconds * 1000;
  const timer = setInterval(() => {
    void recoverStuckJobs(channel).catch((err) => {
      // eslint-disable-next-line no-console
      console.error('Stuck-job recovery scan failed', err);
    });
  }, scanMs);
  timer.unref?.();

  const handleExit = async (signal: string) => {
    // eslint-disable-next-line no-console
    console.log(`${signal} received, shutting down worker...`);
    clearInterval(timer);
    await channel.close();
    await connection.close();
    await pool.end();
    await redis.quit();
    process.exit(0);
  };

  process.on('SIGINT', () => void handleExit('SIGINT'));
  process.on('SIGTERM', () => void handleExit('SIGTERM'));
}

start().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Worker failed to start', err);
  process.exit(1);
});

