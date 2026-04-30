/**
 * Seed devices for existing users (run after migration 002).
 * Use when you already have users and only need to populate the devices table.
 * From backend (with .env): npx ts-node -r dotenv/config ../database/seed/seed-devices-only.ts
 * Or set PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD and run from repo root.
 */

import { Pool } from 'pg';

const pool = new Pool({
  host: process.env.PGHOST ?? 'localhost',
  port: parseInt(process.env.PGPORT ?? '5432', 10),
  database: process.env.PGDATABASE ?? 'reportdb',
  user: process.env.PGUSER ?? 'reportuser',
  password: process.env.PGPASSWORD ?? 'reportpass',
});

const DEVICE_NAMES = [
  'Chrome - Windows',
  'Chrome - Mac',
  'Safari - Mac',
  'Edge - Windows',
  'Firefox - Linux',
  'Web Browser',
];

async function run() {
  const client = await pool.connect();
  try {
    const users = await client.query<{ id: string }>('SELECT id FROM users');
    console.log(`Found ${users.rows.length} users. Seeding devices...`);
    for (let i = 0; i < users.rows.length; i++) {
      const userId = users.rows[i].id;
      const deviceId = `seed_${userId.slice(0, 8)}_${i}`;
      const deviceName = DEVICE_NAMES[i % DEVICE_NAMES.length];
      const ip = `192.168.${(i >> 8) & 0xff}.${i % 256}`;
      const daysAgo = i % 30;
      await client.query(
        `INSERT INTO devices (user_id, device_id, device_name, ip_address, user_agent, last_active_at)
         VALUES ($1, $2, $3, $4, $5, NOW() - ($6::int * INTERVAL '1 day'))
         ON CONFLICT (user_id, device_id) DO UPDATE SET
           device_name = EXCLUDED.device_name,
           last_active_at = EXCLUDED.last_active_at`,
        [userId, deviceId, deviceName, ip, `Mozilla/5.0 (${deviceName})`, daysAgo]
      );
      if ((i + 1) % 2000 === 0) console.log(`  devices: ${i + 1}`);
    }
    console.log(`Done. Seeded ${users.rows.length} devices.`);
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
