// Role labels used by the platform.
export type UserRole = 'admin' | 'hr' | 'finance' | 'sde';

export interface User {
  id: string;
  email: string;
  role: UserRole;
  is_active: boolean;
}

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
  iat?: number;
  exp?: number;
}

export type EntityType = 'employee' | 'team';

export type ReportMode = 'periodic' | 'live';

export type ReportStatus = 'queued' | 'processing' | 'waiting_dependencies' | 'done' | 'failed';

export interface ReportJob {
  id: string;
  entity_id: string;
  entity_type: EntityType;
  requested_by: string | null;
  /** Role of the user who queued the job (from users.role); null if unknown / no requester. */
  requester_role?: UserRole | 'unknown' | null;
  template_id: string;
  /** Report template display name (for DynamoDB / audit). */
  template_name?: string | null;
  report_mode: ReportMode;
  report_period: string | null;
  status: ReportStatus;
  checksum: string;
  data_last_modified: string | null;
  retry_count: number;
  max_retries: number;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReportArtifact {
  id: string;
  job_id: string;
  file_url: string;
  file_format: string | null;
  file_size: number | null;
  generated_at: string;
  created_at: string;
}

