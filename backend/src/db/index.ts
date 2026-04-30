import { Pool } from 'pg';
import { config } from '../config';

export const dbPool = new Pool({
  host: config.db.host,
  port: config.db.port,
  database: config.db.database,
  user: config.db.user,
  password: config.db.password,
});

export async function checkDb(): Promise<boolean> {
  const client = await dbPool.connect();
  try {
    await client.query('SELECT 1');
    return true;
  } finally {
    client.release();
  }
}

export async function closeDb(): Promise<void> {
  await dbPool.end();
}

