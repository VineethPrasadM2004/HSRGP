import { dbPool } from '../db';

export interface ReportTemplateSummary {
  id: string;
  name: string;
  version: number;
  config: unknown;
  is_active: boolean;
  created_at: string;
}

export async function listActiveReportTemplates(limit = 50): Promise<ReportTemplateSummary[]> {
  const safeLimit = Math.min(Math.max(1, limit), 200);
  const result = await dbPool.query<ReportTemplateSummary>(
    `SELECT id, name, version, config, is_active, created_at
     FROM report_templates
     WHERE is_active = true
     ORDER BY name ASC
     LIMIT $1`,
    [safeLimit]
  );
  return result.rows;
}

