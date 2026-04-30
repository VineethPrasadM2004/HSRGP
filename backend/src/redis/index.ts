import Redis from 'ioredis';
import { config } from '../config';

export const redis = new Redis(config.redis.url);

export async function checkRedis(): Promise<boolean> {
  const res = await redis.ping();
  return res === 'PONG';
}

export async function closeRedis(): Promise<void> {
  await redis.quit();
}

