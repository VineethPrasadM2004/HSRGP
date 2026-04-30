import { dbPool } from '../db';
import { createReportJob } from './report-jobs.service';
import type { EntityType, ReportMode } from '../types';

export interface PayrollReportJobSummary {
  id: string;
  entity_id: string;
  entity_type: string;
  template_id: string | null;
  report_mode: string;
  report_period: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface FinanceReportSummary {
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

export interface PayrollExportRow {
  employee_id: string;
  employee_code: string;
  first_name: string;
  last_name: string;
  base_salary: number | null;
  bonus: number | null;
  allowances: number | null;
  tax_deduction: number | null;
  currency: string | null;
  effective_from: string;
  effective_to: string | null;
}

export async function listPayrollReports(
  requestedByUserId: string,
  options?: { templateId?: string; limit?: number; offset?: number }
): Promise<PayrollReportJobSummary[]> {
  const limit = Math.min(options?.limit ?? 50, 200);
  const offset = options?.offset ?? 0;

  if (options?.templateId) {
    const result = await dbPool.query<PayrollReportJobSummary>(
      `SELECT rj.id, rj.entity_id, rj.entity_type, rj.template_id, rj.report_mode, rj.report_period, rj.status, rj.created_at, rj.updated_at
       FROM report_jobs rj
       WHERE rj.requested_by = $1 AND rj.template_id = $2
       ORDER BY rj.created_at DESC
       LIMIT $3 OFFSET $4`,
      [requestedByUserId, options.templateId, limit, offset]
    );
    return result.rows;
  }

  const result = await dbPool.query<PayrollReportJobSummary>(
    `SELECT rj.id, rj.entity_id, rj.entity_type, rj.template_id, rj.report_mode, rj.report_period, rj.status, rj.created_at, rj.updated_at
     FROM report_jobs rj
     INNER JOIN report_templates t ON t.id = rj.template_id
     WHERE rj.requested_by = $1 AND t.name ILIKE '%payroll%'
     ORDER BY rj.created_at DESC
     LIMIT $2 OFFSET $3`,
    [requestedByUserId, limit, offset]
  );
  return result.rows;
}

export async function listFinanceReports(
  requestedByUserId: string,
  options?: { limit?: number; offset?: number }
): Promise<FinanceReportSummary[]> {
  const limit = Math.min(options?.limit ?? 50, 200);
  const offset = options?.offset ?? 0;

  const result = await dbPool.query<FinanceReportSummary>(
    `SELECT id, entity_id, entity_type, requested_by, template_id, report_mode, report_period, status, created_at, updated_at
     FROM report_jobs
     WHERE requested_by = $1
     ORDER BY created_at DESC
     LIMIT $2 OFFSET $3`,
    [requestedByUserId, limit, offset]
  );
  return result.rows;
}

export async function generatePayrollReport(params: {
  templateId: string;
  entityType: EntityType;
  entityId: string;
  reportMode: ReportMode;
  reportPeriod?: string | null;
  dataLastModified?: string | null;
  requestedBy: string;
}) {
  return createReportJob({
    templateId: params.templateId,
    entityType: params.entityType,
    entityId: params.entityId,
    reportMode: params.reportMode,
    reportPeriod: params.reportPeriod ?? null,
    dataLastModified: params.dataLastModified ?? null,
    requestedBy: params.requestedBy,
  });
}

export async function getPayrollExportData(options?: {
  asOfDate?: string;
  limit?: number;
  offset?: number;
}): Promise<PayrollExportRow[]> {
  const limit = Math.min(options?.limit ?? 5000, 10000);
  const offset = options?.offset ?? 0;
  const asOfDate = options?.asOfDate ?? new Date().toISOString().slice(0, 10);

  const result = await dbPool.query<PayrollExportRow>(
    `SELECT
       e.id AS employee_id,
       e.employee_code,
       e.first_name,
       e.last_name,
       s.base_salary,
       s.bonus,
       s.allowances,
       s.tax_deduction,
       s.currency,
       s.effective_from::text,
       s.effective_to::text AS effective_to
     FROM employees e
     INNER JOIN employee_salary_history s ON s.employee_id = e.id
     WHERE s.effective_from <= $1::date
       AND (s.effective_to IS NULL OR s.effective_to >= $1::date)
     ORDER BY e.employee_code
     LIMIT $2 OFFSET $3`,
    [asOfDate, limit, offset]
  );
  return result.rows;
}
