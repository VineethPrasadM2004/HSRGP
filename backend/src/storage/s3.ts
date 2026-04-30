import { S3Client, GetObjectCommand, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { config } from '../config';

const s3 = new S3Client({
  region: config.s3.region,
  endpoint: config.s3.endpoint,
  credentials: {
    accessKeyId: config.s3.accessKeyId,
    secretAccessKey: config.s3.secretAccessKey,
  },
  forcePathStyle: config.s3.forcePathStyle,
});

export type ParsedS3Url = { bucket: string; key: string };

export function parseS3Url(url: string): ParsedS3Url | null {
  if (!url.startsWith('s3://')) return null;
  const rest = url.slice('s3://'.length);
  const slash = rest.indexOf('/');
  if (slash <= 0) return null;
  const bucket = rest.slice(0, slash);
  const key = rest.slice(slash + 1);
  if (!bucket || !key) return null;
  return { bucket, key };
}

export async function presignDownloadUrl(params: {
  s3Url: string;
  expiresInSeconds?: number;
}): Promise<string | null> {
  const parsed = parseS3Url(params.s3Url);
  if (!parsed) return null;
  const cmd = new GetObjectCommand({ Bucket: parsed.bucket, Key: parsed.key });
  return await getSignedUrl(s3, cmd, { expiresIn: params.expiresInSeconds ?? 60 * 10 });
}

export async function s3ObjectExists(s3Url: string): Promise<boolean> {
  const parsed = parseS3Url(s3Url);
  if (!parsed) return false;
  try {
    await s3.send(new HeadObjectCommand({ Bucket: parsed.bucket, Key: parsed.key }));
    return true;
  } catch {
    return false;
  }
}

/** Fetch object from S3 for proxying (e.g. avatar); avoids CORS issues in browser. */
export async function getObjectBuffer(s3Url: string): Promise<{ body: Buffer; contentType: string } | null> {
  const parsed = parseS3Url(s3Url);
  if (!parsed) return null;
  const cmd = new GetObjectCommand({ Bucket: parsed.bucket, Key: parsed.key });
  const out = await s3.send(cmd);
  if (!out.Body) return null;
  const body = Buffer.from(await out.Body.transformToByteArray());
  const contentType = out.ContentType ?? 'application/octet-stream';
  return { body, contentType };
}

/** Upload buffer to S3; returns s3://bucket/key */
export async function uploadAvatar(params: {
  userId: string;
  body: Buffer;
  contentType: string;
}): Promise<string> {
  const ext =
    params.contentType === 'image/png'
      ? 'png'
      : params.contentType === 'image/gif'
        ? 'gif'
        : params.contentType === 'image/webp'
          ? 'webp'
          : 'jpg';
  const key = `avatars/${params.userId}/${Date.now()}.${ext}`;
  await s3.send(
    new PutObjectCommand({
      Bucket: config.s3.bucket,
      Key: key,
      Body: params.body,
      ContentType: params.contentType,
    })
  );
  return `s3://${config.s3.bucket}/${key}`;
}

