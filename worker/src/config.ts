import 'dotenv/config';

type Env = {
  PGHOST: string;
  PGPORT: number;
  PGDATABASE: string;
  PGUSER: string;
  PGPASSWORD: string;
  REDIS_URL: string;
  RABBITMQ_URL: string;
  S3_ENDPOINT: string;
  S3_REGION: string;
  S3_BUCKET: string;
  S3_ACCESS_KEY_ID: string;
  S3_SECRET_ACCESS_KEY: string;
};

function requireEnv(name: keyof Env, fallback?: string): string {
  const value = process.env[name];
  if (value == null || value === '') {
    if (fallback !== undefined) return fallback;
    throw new Error(`Missing required env var ${name}`);
  }
  return value;
}

const raw: Env = {
  PGHOST: requireEnv('PGHOST', 'localhost'),
  PGPORT: Number(requireEnv('PGPORT', '5432')),
  PGDATABASE: requireEnv('PGDATABASE', 'reportdb'),
  PGUSER: requireEnv('PGUSER', 'reportuser'),
  PGPASSWORD: requireEnv('PGPASSWORD', 'reportpass'),
  REDIS_URL: requireEnv('REDIS_URL', 'redis://localhost:6379'),
  RABBITMQ_URL: requireEnv('RABBITMQ_URL', 'amqp://localhost:5672'),
  S3_ENDPOINT: requireEnv('S3_ENDPOINT', 'http://localhost:4566'),
  S3_REGION: requireEnv('S3_REGION', 'us-east-1'),
  S3_BUCKET: requireEnv('S3_BUCKET', 'report-storage'),
  S3_ACCESS_KEY_ID: requireEnv('S3_ACCESS_KEY_ID', 'test'),
  S3_SECRET_ACCESS_KEY: requireEnv('S3_SECRET_ACCESS_KEY', 'test'),
};

export const config = {
  db: {
    host: raw.PGHOST,
    port: raw.PGPORT,
    database: raw.PGDATABASE,
    user: raw.PGUSER,
    password: raw.PGPASSWORD,
  },
  redis: {
    url: raw.REDIS_URL,
  },
  rabbitmq: {
    url: raw.RABBITMQ_URL,
    reportQueue: 'report_jobs',
    deadLetterQueue: 'report_jobs_dlq',
    // Number of unacked jobs the worker can process concurrently.
    // Higher values improve throughput for bursty loads (e.g. 10k queued jobs).
    prefetch: Math.max(1, Number(process.env.WORKER_PREFETCH || 8)),
    retryQueues: [
      { name: 'report_jobs_retry_5s', delayMs: 5_000 },
      { name: 'report_jobs_retry_30s', delayMs: 30_000 },
      { name: 'report_jobs_retry_2m', delayMs: 120_000 },
    ],
  },
  s3: {
    endpoint: raw.S3_ENDPOINT,
    region: raw.S3_REGION,
    bucket: raw.S3_BUCKET,
    accessKeyId: raw.S3_ACCESS_KEY_ID,
    secretAccessKey: raw.S3_SECRET_ACCESS_KEY,
    forcePathStyle: true,
  },
  recovery: {
    // If a job is in processing beyond this window, re-queue it.
    stuckJobAfterSeconds: 15 * 60,
    scanEverySeconds: 60,
    maxRecoveredPerScan: 50,
  },
  /** S3 path segment `env=<value>` (see REPORT_S3_ENV). */
  reportS3Env: (() => {
    const raw = process.env.REPORT_S3_ENV?.trim();
    if (raw) return raw.toLowerCase().replace(/[^a-z0-9-]/g, '') || 'dev';
    const node = process.env.NODE_ENV?.trim().toLowerCase();
    if (node === 'production') return 'prod';
    if (node === 'test') return 'test';
    return 'dev';
  })(),
} as const;

