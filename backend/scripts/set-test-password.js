require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const bcrypt = require('bcrypt');
const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.PGHOST || 'localhost',
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE || 'reportdb',
  user: process.env.PGUSER || 'reportuser',
  password: process.env.PGPASSWORD || 'reportpass',
});

const email = process.argv[2] || 'user1@company1.com';
const password = process.argv[3] || 'password123';

async function main() {
  const hash = await bcrypt.hash(password, 10);
  await pool.query(
    'UPDATE users SET password_hash = $1 WHERE email = $2',
    [hash, email.toLowerCase()]
  );
  console.log(`Password updated for ${email}`);
}

main()
  .catch((err) => {
    console.error(err);
  })
  .finally(() => {
    pool.end();
  });

