/**
 * List users from the database (email, role).
 * Passwords are hashed and cannot be retrieved.
 *
 * Run from backend folder: node scripts/list-users.js
 * Or with explicit env: PGHOST=... PGPORT=... node scripts/list-users.js
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.PGHOST || 'localhost',
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE || 'reportdb',
  user: process.env.PGUSER || 'reportuser',
  password: process.env.PGPASSWORD || 'reportpass',
});

async function main() {
  const res = await pool.query(
    `SELECT id, email, role, is_active FROM users ORDER BY email LIMIT 100`
  );
  console.log('Users in database (email, role, is_active):');
  console.log('-------------------------------------------');
  for (const row of res.rows) {
    console.log(`${row.email}  |  ${row.role}  |  active: ${row.is_active}`);
  }
  console.log(`\nTotal shown: ${res.rows.length}`);
}

main()
  .catch((err) => {
    console.error('Failed to connect or query:', err.message);
    process.exit(1);
  })
  .finally(() => pool.end());
