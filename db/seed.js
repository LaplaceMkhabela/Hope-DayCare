/**
 * Seed the users table with development accounts.
 *
 * Run inside Docker:  docker compose exec app node db/seed.js
 * Run locally:        npm run seed   (needs DATABASE_URL in .env)
 *
 * Safe to run repeatedly: existing phone numbers/emails are skipped.
 */
import 'dotenv/config';
import { pool, query } from '../config/db.js';
import { hashPassword } from '../modules/users/password.js';
import { normalizePhone } from '../modules/users/phone.js';

const DEFAULT_PASSWORD = 'Password123';

const seedUsers = [
  // Parents
  {
    firstName: 'Thandi',
    surname: 'Mokoena',
    phone: '081 456 5643',
    email: 'thandi.mokoena@example.com',
    portalRole: 'parent',
  },
  {
    firstName: 'Sipho',
    surname: 'Ndlovu',
    phone: '082 345 6789',
    email: 'sipho.ndlovu@example.com',
    portalRole: 'parent',
  },
  {
    firstName: 'Lerato',
    surname: 'Dlamini',
    phone: '083 456 7890',
    email: 'lerato.dlamini@example.com',
    portalRole: 'parent',
  },
  // Staff
  {
    firstName: 'Nomsa',
    surname: 'Khumalo',
    phone: '084 567 8901',
    email: 'nomsa.khumalo@example.com',
    portalRole: 'staff',
  },
  {
    firstName: 'James',
    surname: 'van Wyk',
    phone: '085 678 9012',
    email: 'james.vanwyk@example.com',
    portalRole: 'staff',
  },
];

async function seed() {
  console.log(`Seeding ${seedUsers.length} users...\n`);

  let inserted = 0;

  for (const user of seedUsers) {
    const phone = normalizePhone(user.phone);
    const passwordHash = await hashPassword(DEFAULT_PASSWORD);

    const { rows } = await query(
      `INSERT INTO users (phone, email, password_hash, portal_role, first_name, surname)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT DO NOTHING
       RETURNING phone;`,
      [
        phone,
        user.email.toLowerCase(),
        passwordHash,
        user.portalRole,
        user.firstName,
        user.surname,
      ]
    );

    if (rows.length > 0) {
      inserted += 1;
      console.log(`  + ${user.portalRole.padEnd(6)} ${user.firstName} ${user.surname} (${phone})`);
    } else {
      console.log(`  = ${user.portalRole.padEnd(6)} ${user.firstName} ${user.surname} (${phone}) already exists`);
    }
  }

  console.log(`\nDone: ${inserted} inserted, ${seedUsers.length - inserted} already present.`);
  console.log(`All seeded accounts use the password: ${DEFAULT_PASSWORD}`);
}

seed()
  .catch((err) => {
    console.error('\nSeed failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
