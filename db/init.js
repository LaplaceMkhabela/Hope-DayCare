/**
 * Apply db/init.sql to the database configured by DATABASE_URL.
 *
 * The schema is idempotent, so this is safe to run against an existing
 * database. The Docker image still applies db/init.sql automatically when the
 * PostgreSQL volume is first created; this script is for local runs and for
 * replaying schema changes without wiping the volume.
 *
 *   npm run db:init
 */
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../config/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.join(__dirname, 'init.sql');

async function main() {
  const sql = await readFile(schemaPath, 'utf8');
  await pool.query(sql);
  console.log(`Applied schema from ${schemaPath}`);
}

main()
  .catch((error) => {
    console.error('\nSchema init failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
