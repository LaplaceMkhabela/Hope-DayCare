/**
 * Seed the database with development data:
 *   - 3 parent accounts and 2 staff accounts
 *   - 8 children (5 enrolled, 2 pending applications, 1 withdrawn)
 *   - weekday attendance for November 2026 and December 2026 to date
 *   - one payment per parent for November and December 2026
 *
 * Run inside Docker:  docker compose exec app node db/seed.js
 * Run locally:        npm run seed   (needs DATABASE_URL in .env)
 *
 * Safe to run repeatedly: users, children, guardians and payments are upserted,
 * and existing attendance rows are left untouched.
 */
import 'dotenv/config';
import { pool } from '../config/db.js';
import { hashPassword } from '../modules/users/password.js';
import { normalizePhone } from '../modules/users/phone.js';

const DEFAULT_PASSWORD = 'Password123';

const ATTENDANCE_START = '2026-11-01';
const ATTENDANCE_END = '2026-12-07';
const BILLING_MONTHS = ['2026-11-01', '2026-12-01'];

const seedUsers = [
  // Parents
  {
    key: 'thandi',
    firstName: 'Thandi',
    surname: 'Mokoena',
    phone: '081 456 5643',
    email: 'thandi.mokoena@example.com',
    portalRole: 'parent',
    address: '12 Protea Street, Soweto, 1804',
    emergencyName: 'Sibusiso Mokoena',
    emergencyPhone: '082 111 2222',
  },
  {
    key: 'sipho',
    firstName: 'Sipho',
    surname: 'Ndlovu',
    phone: '082 345 6789',
    email: 'sipho.ndlovu@example.com',
    portalRole: 'parent',
    address: '48 Acacia Road, Orlando East, 1804',
    emergencyName: 'Nomvula Ndlovu',
    emergencyPhone: '083 222 3333',
  },
  {
    key: 'lerato',
    firstName: 'Lerato',
    surname: 'Dlamini',
    phone: '083 456 7890',
    email: 'lerato.dlamini@example.com',
    portalRole: 'parent',
    address: '7 Sunflower Close, Diepkloof, 1862',
    emergencyName: 'Bongani Dlamini',
    emergencyPhone: '084 333 4444',
  },
  // Staff
  {
    key: 'nomsa',
    firstName: 'Nomsa',
    surname: 'Khumalo',
    phone: '084 567 8901',
    email: 'nomsa.khumalo@example.com',
    portalRole: 'staff',
  },
  {
    key: 'james',
    firstName: 'James',
    surname: 'van Wyk',
    phone: '085 678 9012',
    email: 'james.vanwyk@example.com',
    portalRole: 'staff',
  },
];

const seedChildren = [
  {
    key: 'lethabo',
    firstName: 'Lethabo',
    surname: 'Mokoena',
    dob: '2022-03-14',
    sex: 'female',
    allergies: null,
    status: 'enrolled',
    enrolledOn: '2023-02-01',
    parent: 'thandi',
    relation: 'mother',
  },
  {
    key: 'naledi',
    firstName: 'Naledi',
    surname: 'Mokoena',
    dob: '2024-06-03',
    sex: 'female',
    allergies: 'Peanuts',
    status: 'enrolled',
    enrolledOn: '2025-01-15',
    parent: 'thandi',
    relation: 'mother',
  },
  {
    key: 'bongani',
    firstName: 'Bongani',
    surname: 'Ndlovu',
    dob: '2021-09-21',
    sex: 'male',
    allergies: null,
    status: 'enrolled',
    enrolledOn: '2022-11-07',
    parent: 'sipho',
    relation: 'father',
  },
  {
    key: 'amahle',
    firstName: 'Amahle',
    surname: 'Dlamini',
    dob: '2023-11-30',
    sex: 'female',
    allergies: 'Dairy',
    status: 'enrolled',
    enrolledOn: '2024-02-05',
    parent: 'lerato',
    relation: 'mother',
  },
  {
    key: 'siyabonga',
    firstName: 'Siyabonga',
    surname: 'Dlamini',
    dob: '2025-01-12',
    sex: 'male',
    allergies: null,
    status: 'enrolled',
    enrolledOn: '2025-03-03',
    parent: 'lerato',
    relation: 'mother',
  },
  {
    key: 'kagiso',
    firstName: 'Kagiso',
    surname: 'Mokoena',
    dob: '2025-08-19',
    sex: 'male',
    allergies: 'Eggs',
    status: 'pending',
    enrolledOn: null,
    parent: 'thandi',
    relation: 'mother',
  },
  {
    key: 'lindiwe',
    firstName: 'Lindiwe',
    surname: 'Dlamini',
    dob: '2025-10-02',
    sex: 'female',
    allergies: null,
    status: 'pending',
    enrolledOn: null,
    parent: 'lerato',
    relation: 'guardian',
  },
  {
    key: 'tshepo',
    firstName: 'Tshepo',
    surname: 'Ndlovu',
    dob: '2022-07-08',
    sex: 'male',
    allergies: null,
    status: 'withdrawn',
    enrolledOn: '2024-01-10',
    parent: 'sipho',
    relation: 'father',
  },
];

// Per-month payment outcome per parent key. Amounts are calculated from the
// enrolled children and the fee settings.
const paymentPlan = {
  '2026-11-01': {
    thandi: { paid: true, paidOn: '2026-11-03', method: 'EFT' },
    sipho: { paid: true, paidOn: '2026-11-05', method: 'card' },
    lerato: { paid: true, paidOn: '2026-11-04', method: 'EFT' },
  },
  '2026-12-01': {
    thandi: { paid: false },
    sipho: { paid: true, paidOn: '2026-12-02', method: 'EFT' },
    lerato: { paid: true, paidOn: '2026-12-03', method: 'card' },
  },
};

const isoDate = (date) => date.toISOString().slice(0, 10);

/** Every weekday between two ISO dates, inclusive. */
function weekdaysBetween(start, end) {
  const out = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);

  while (cursor <= last) {
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) out.push(isoDate(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return out;
}

/** Fee for `count` children: each additional child gets the configured discount. */
function monthlyFee(count, baseFee, discountPct) {
  let total = 0;
  let fee = baseFee;

  for (let i = 0; i < count; i += 1) {
    total += fee;
    fee *= 1 - discountPct / 100;
  }

  return Math.round(total * 100) / 100;
}

async function seed() {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // ---- users ----------------------------------------------------------
    const userIds = {};
    const passwordHash = await hashPassword(DEFAULT_PASSWORD);

    for (const user of seedUsers) {
      const phone = normalizePhone(user.phone);
      const { rows } = await client.query(
        `INSERT INTO users
           (phone, email, password_hash, portal_role, first_name, surname,
            address, emergency_name, emergency_phone)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (phone) DO UPDATE SET
           email            = EXCLUDED.email,
           portal_role      = EXCLUDED.portal_role,
           first_name       = EXCLUDED.first_name,
           surname          = EXCLUDED.surname,
           address          = EXCLUDED.address,
           emergency_name   = EXCLUDED.emergency_name,
           emergency_phone  = EXCLUDED.emergency_phone
         RETURNING id;`,
        [
          phone,
          user.email.toLowerCase(),
          passwordHash,
          user.portalRole,
          user.firstName,
          user.surname,
          user.address ?? null,
          user.emergencyName ?? null,
          user.emergencyPhone ?? null,
        ]
      );

      userIds[user.key] = rows[0].id;
    }

    // ---- fee settings ---------------------------------------------------
    const { rows: feeRows } = await client.query(
      `SELECT base_fee, discount_pct FROM fee_settings WHERE id = 1;`
    );
    const baseFee = Number(feeRows[0].base_fee);
    const discountPct = Number(feeRows[0].discount_pct);

    // ---- children + guardians ------------------------------------------
    const childIds = {};

    for (const child of seedChildren) {
      const { rows } = await client.query(
        `INSERT INTO children
           (first_name, surname, dob, sex, allergies, status, enrolled_on)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (lower(first_name), lower(surname), dob) DO UPDATE SET
           sex         = EXCLUDED.sex,
           allergies   = EXCLUDED.allergies,
           status      = EXCLUDED.status,
           enrolled_on = EXCLUDED.enrolled_on
         RETURNING id;`,
        [
          child.firstName,
          child.surname,
          child.dob,
          child.sex,
          child.allergies ?? null,
          child.status,
          child.enrolledOn ?? null,
        ]
      );

      const childId = rows[0].id;
      childIds[child.key] = childId;

      await client.query(
        `INSERT INTO child_guardians (child_id, user_id, relation, is_primary)
         VALUES ($1, $2, $3, true)
         ON CONFLICT (child_id, user_id) DO UPDATE SET
           relation   = EXCLUDED.relation,
           is_primary = EXCLUDED.is_primary;`,
        [childId, userIds[child.parent], child.relation]
      );
    }

    // ---- attendance -----------------------------------------------------
    const dates = weekdaysBetween(ATTENDANCE_START, ATTENDANCE_END);
    const enrolled = seedChildren.filter((child) => child.status === 'enrolled');
    let attendanceInserted = 0;

    for (const [dayIndex, date] of dates.entries()) {
      for (const [childIndex, child] of enrolled.entries()) {
        // Deterministic pattern: roughly one absence per child every nine days.
        const present = (dayIndex + childIndex * 2) % 9 !== 0;
        const minutes = 20 + ((dayIndex * 3 + childIndex * 7) % 40);
        const checkedInAt = present ? `07:${String(minutes).padStart(2, '0')}:00` : null;

        const result = await client.query(
          `INSERT INTO attendance (child_id, attendance_date, present, checked_in_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (child_id, attendance_date) DO NOTHING;`,
          [childIds[child.key], date, present, checkedInAt]
        );

        attendanceInserted += result.rowCount;
      }
    }

    // ---- payments -------------------------------------------------------
    const enrolledCount = {};
    for (const child of enrolled) {
      enrolledCount[child.parent] = (enrolledCount[child.parent] || 0) + 1;
    }

    let paymentsUpserted = 0;

    for (const month of BILLING_MONTHS) {
      for (const [parentKey, plan] of Object.entries(paymentPlan[month])) {
        const amount = monthlyFee(enrolledCount[parentKey] || 0, baseFee, discountPct);

        await client.query(
          `INSERT INTO payments
             (parent_id, billing_month, amount, status, method, due_on, paid_on)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (parent_id, billing_month) DO UPDATE SET
             amount  = EXCLUDED.amount,
             status  = EXCLUDED.status,
             method  = EXCLUDED.method,
             due_on  = EXCLUDED.due_on,
             paid_on = EXCLUDED.paid_on;`,
          [
            userIds[parentKey],
            month,
            amount,
            plan.paid ? 'paid' : 'unpaid',
            plan.paid ? plan.method : null,
            month,
            plan.paid ? plan.paidOn : null,
          ]
        );

        paymentsUpserted += 1;
      }
    }

    await client.query('COMMIT');

    const { rows: counts } = await client.query(
      `SELECT
         (SELECT count(*) FROM users)::int      AS users,
         (SELECT count(*) FROM children)::int   AS children,
         (SELECT count(*) FROM attendance)::int AS attendance,
         (SELECT count(*) FROM payments)::int   AS payments;`
    );

    console.log('Seed complete.');
    console.log(`  users       : ${counts[0].users} (${seedUsers.length} seeded)`);
    console.log(`  children    : ${counts[0].children} (${seedChildren.length} seeded)`);
    console.log(`  attendance  : ${counts[0].attendance} rows (+${attendanceInserted} this run)`);
    console.log(`  payments    : ${counts[0].payments} rows (${paymentsUpserted} upserted)`);
    console.log(`  fee settings: R${baseFee.toFixed(2)} base, ${discountPct}% additional-child discount`);
    console.log(`  password    : ${DEFAULT_PASSWORD} (all seeded accounts)`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

seed()
  .catch((error) => {
    console.error('\nSeed failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
