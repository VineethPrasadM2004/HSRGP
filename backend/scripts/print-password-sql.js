/**
 * Generates bcrypt hash and prints SQL to set a user password.
 * Use this when set-test-password.js cannot connect (e.g. DB in Docker, auth from host fails).
 *
 * Run: node scripts/print-password-sql.js [email] [password]
 * Then run the printed SQL inside your Postgres (e.g. docker exec report-platform-db psql -U reportuser -d reportdb -f - < sqlfile)
 * Or copy the UPDATE line and run in your DB client.
 */
const bcrypt = require('bcrypt');

const email = process.argv[2] || 'user1@company1.com';
const password = process.argv[3] || 'password123';

async function main() {
  const hash = await bcrypt.hash(password, 10);
  const sql = `UPDATE users SET password_hash = '${hash.replace(/'/g, "''")}' WHERE email = '${email.toLowerCase().replace(/'/g, "''")}';`;
  console.log('-- Run this SQL in your database:');
  console.log(sql);
}

main().catch(console.error);
