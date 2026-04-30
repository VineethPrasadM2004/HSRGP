import path from 'path';
import fs from 'fs';
import { config as loadEnv } from 'dotenv';

// Load backend/.env (relative to this file: backend/src/config or backend/dist/config)
const backendDir = path.resolve(__dirname, '..', '..');
const envPath = path.join(backendDir, '.env');
if (fs.existsSync(envPath)) {
  loadEnv({ path: envPath });
} else {
  loadEnv({ path: path.join(process.cwd(), '.env') });
}

type Env = {
  PORT: number;
  API_PUBLIC_URL: string;
  PGHOST: string;
  PGPORT: number;
  PGDATABASE: string;
  PGUSER: string;
  PGPASSWORD: string;
  REDIS_URL: string;
  RABBITMQ_URL: string;
  JWT_SECRET: string;
  CORS_ORIGIN: string;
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

const port = Number(requireEnv('PORT', '3000'));
const raw: Env = {
  PORT: port,
  /** Default to this server's URL so avatar proxy and other public links point to the API, not the frontend. */
  API_PUBLIC_URL: process.env.API_PUBLIC_URL ?? `http://localhost:${port}`,
  PGHOST: requireEnv('PGHOST', 'localhost'),
  PGPORT: Number(requireEnv('PGPORT', '5432')),
  PGDATABASE: requireEnv('PGDATABASE', 'reportdb'),
  PGUSER: requireEnv('PGUSER', 'reportuser'),
  PGPASSWORD: requireEnv('PGPASSWORD', 'reportpass'),
  REDIS_URL: requireEnv('REDIS_URL', 'redis://localhost:6379'),
  RABBITMQ_URL: requireEnv('RABBITMQ_URL', 'amqp://localhost:5672'),
  JWT_SECRET: requireEnv('JWT_SECRET', 'change-me-in-production'),
  CORS_ORIGIN: process.env.CORS_ORIGIN ?? 'http://localhost:8080,http://localhost:5173',
  S3_ENDPOINT: requireEnv('S3_ENDPOINT', 'http://localhost:4566'),
  S3_REGION: requireEnv('S3_REGION', 'us-east-1'),
  S3_BUCKET: requireEnv('S3_BUCKET', 'report-storage'),
  S3_ACCESS_KEY_ID: requireEnv('S3_ACCESS_KEY_ID', 'test'),
  S3_SECRET_ACCESS_KEY: requireEnv('S3_SECRET_ACCESS_KEY', 'test'),
};

export const config = {
  port: raw.PORT,
  apiPublicUrl: raw.API_PUBLIC_URL.replace(/\/+$/, ''),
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
  },
  jwt: {
    secret: raw.JWT_SECRET,
    expiresIn: '7d',
  },
  cors: {
    /** Comma-separated list of allowed origins; when credentials are used, cannot be '*'. */
    allowedOrigins: raw.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean),
  },
  s3: {
    endpoint: raw.S3_ENDPOINT,
    region: raw.S3_REGION,
    bucket: raw.S3_BUCKET,
    accessKeyId: raw.S3_ACCESS_KEY_ID,
    secretAccessKey: raw.S3_SECRET_ACCESS_KEY,
    forcePathStyle: true,
  },
} as const;

