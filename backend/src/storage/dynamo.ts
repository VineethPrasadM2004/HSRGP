import { DynamoDBClient, PutItemCommand } from '@aws-sdk/client-dynamodb';
import type { UserRole } from '../types';
import { parseS3Url } from './s3';

function getEnv(name: string, fallback: string): string {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : fallback;
}

const dynamo = new DynamoDBClient({
  region: getEnv('DYNAMO_REGION', getEnv('S3_REGION', 'us-east-1')),
  endpoint: getEnv('DYNAMO_ENDPOINT', 'http://localhost:4566'),
  credentials: {
    accessKeyId: getEnv('DYNAMO_ACCESS_KEY_ID', getEnv('S3_ACCESS_KEY_ID', 'test')),
    secretAccessKey: getEnv('DYNAMO_SECRET_ACCESS_KEY', getEnv('S3_SECRET_ACCESS_KEY', 'test')),
  },
});

function normalizeRequesterRole(role: string | null | undefined): UserRole | 'unknown' {
  if (!role) return 'unknown';
  const r = role.toLowerCase();
  if (r === 'admin' || r === 'hr' || r === 'finance' || r === 'sde') return r;
  return 'unknown';
}

/** Human-friendly role label for DynamoDB Admin columns. */
function roleLabel(role: UserRole | 'unknown'): string {
  switch (role) {
    case 'admin':
      return 'Admin';
    case 'sde':
      return 'Sde';
    case 'hr':
      return 'HR';
    case 'finance':
      return 'Finance';
    default:
      return 'Unknown';
  }
}

function slugifyReportType(name: string | null | undefined): string {
  if (!name) return 'report';
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function ymdFromDate(d: Date): { year: string; month: string; day: string } {
  return {
    year: String(d.getUTCFullYear()),
    month: String(d.getUTCMonth() + 1).padStart(2, '0'),
    day: String(d.getUTCDate()).padStart(2, '0'),
  };
}

/**
 * Single-table design **HSRGP** (configurable via `DYNAMO_HSRGP_TABLE`, default `HSRGP`).
 *
 * - **pk** — partition key: `USER#<user_id>`
 * - **sk** — sort key: `REPORT#<timestamp>#<reportType>#<reportId>` (timestamp = UTC ms; reportType = slug;
 *   reportId = job UUID)
 *
 * Attributes: role, user_id, report_type, year, month, day, report_id, plus URLs.
 *
 * Create the table in LocalStack (once):
 *
 * `awslocal dynamodb create-table --table-name HSRGP --attribute-definitions
 *   AttributeName=pk,AttributeType=S AttributeName=sk,AttributeType=S
 *   --key-schema AttributeName=pk,KeyType=HASH AttributeName=sk,KeyType=RANGE --billing-mode PAY_PER_REQUEST`
 */
export async function upsertHsrgpReportRow(params: {
  s3Url: string;
  presignedUrl: string;
  jobId: string;
  artifactId: string;
  requestedBy: string | null | undefined;
  requesterRole?: string | null;
  templateName: string | null | undefined;
  fileFormat: string;
  fileSize: string | number | null;
  generatedAt: string | Date;
}): Promise<void> {
  const tableName = getEnv('DYNAMO_HSRGP_TABLE', 'HSRGP');
  const parsed = parseS3Url(params.s3Url);
  if (!parsed) return;

  const rr = normalizeRequesterRole(params.requesterRole);
  const userId = params.requestedBy && params.requestedBy.trim() ? params.requestedBy.trim() : 'unknown';

  const gen = params.generatedAt instanceof Date ? params.generatedAt : new Date(params.generatedAt);
  const { year, month, day } = ymdFromDate(gen);
  const reportTypeSlug = slugifyReportType(params.templateName);
  const reportId = params.jobId;
  const timestampMs = String(gen.getTime());

  const pk = `USER#${userId}`;
  const sk = `REPORT#${timestampMs}#${reportTypeSlug}#${reportId}`;

  const generatedAtIso = gen.toISOString();

  await dynamo.send(
    new PutItemCommand({
      TableName: tableName,
      Item: {
        pk: { S: pk },
        sk: { S: sk },
        role: { S: roleLabel(rr) },
        user_id: { S: userId },
        report_type: { S: params.templateName?.trim() || reportTypeSlug },
        year: { S: year },
        month: { S: month },
        day: { S: day },
        report_id: { S: reportId },
        artifactId: { S: params.artifactId },
        fileFormat: { S: params.fileFormat },
        generatedAt: { S: generatedAtIso },
        downloadUrl: { S: params.presignedUrl },
        s3Url: { S: params.s3Url },
        bucket: { S: parsed.bucket },
        s3Key: { S: parsed.key },
        ...(params.fileSize !== null && params.fileSize !== undefined
          ? { fileSize: { N: String(params.fileSize) } }
          : {}),
        lastDownloadAt: { S: new Date().toISOString() },
      },
    })
  );
}
