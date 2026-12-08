import { Router } from 'express';
import { pool, query } from '../../config/db.js';
import { loadSession, requireRole } from '../auth/session.js';
import {
  ageLabel,
  currentMonthStart,
  formatDate,
  formatMonth,
  isValidDate,
} from '../common/dates.js';
import { asTrimmedString, isBlank, isUuid } from '../common/validation.js';
import { hashPassword, verifyPassword } from '../users/password.js';
import { feeBreakdown } from '../payments/fees.js';

const router = Router();
router.use(loadSession, requireRole('parent'));

const PROFILE_SELECT = `
  SELECT first_name AS "firstName",
         surname,
         email,
         phone,
         address,
         emergency_name AS "emergencyName",
         emergency_phone AS "emergencyPhone"
  FROM users
  WHERE id = $1;
`;

const RELATIONS = ['guardian', 'mother', 'father', 'grandparent', 'other'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function childNote(child) {
  const age = ageLabel(child.dob);

  if (child.status === 'enrolled') {
    return `${age} · enrolled ${formatDate(child.enrolled_on)}`;
  }

  if (child.status === 'pending') {
    return `${age} · application received ${formatDate(child.created_at)}`;
  }

  return `${age} · withdrawn`;
}

function startOfWeek(dateText) {
  const [year, month, day] = String(dateText).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

// GET /api/parent/dashboard
router.get('/dashboard', async (req, res, next) => {
  try {
    const month = currentMonthStart();

    const [children, payments, fees] = await Promise.all([
      query(
        `SELECT
           count(*) FILTER (WHERE c.status = 'enrolled')::int AS enrolled,
           count(*) FILTER (WHERE c.status = 'pending')::int  AS pending
         FROM child_guardians g
         JOIN children c ON c.id = g.child_id
         WHERE g.user_id = $1;`,
        [req.user.id]
      ),
      query(
        `SELECT billing_month::text AS month,
                amount::float8 AS amount,
                status,
                to_char(due_on, 'DD Mon YYYY') AS due
         FROM payments
         WHERE parent_id = $1
           AND billing_month >= date_trunc('year', CURRENT_DATE)::date
           AND billing_month < (date_trunc('year', CURRENT_DATE) + interval '1 year')::date
         ORDER BY billing_month;`,
        [req.user.id]
      ),
      query(
        `SELECT base_fee::float8 AS base_fee, discount_pct::float8 AS discount_pct
         FROM fee_settings WHERE id = 1;`
      ),
    ]);

    const totals = children.rows[0];
    const rows = payments.rows;
    const unpaid = rows.filter((row) => row.status === 'unpaid');
    const paid = rows.filter((row) => row.status === 'paid');

    const balance = unpaid.length
      ? {
          amount: unpaid.reduce((sum, row) => sum + Number(row.amount), 0),
          due: unpaid[0].due,
        }
      : null;

    const byMonth = new Map(rows.map((row) => [row.month.slice(0, 10), row]));
    const months = [];
    const now = new Date();

    for (let index = 0; index < 12; index += 1) {
      const key = `${now.getUTCFullYear()}-${String(index + 1).padStart(2, '0')}-01`;
      const payment = byMonth.get(key);
      months.push({
        label: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][index],
        status: !payment ? 'none' : payment.status === 'paid' ? 'paid' : 'due',
      });
    }

    res.json({
      enrolled: totals.enrolled,
      pending: totals.pending,
      balance,
      ytdPaid: paid.reduce((sum, row) => sum + Number(row.amount), 0),
      paidMonths: paid.length,
      months,
      baseFee: fees.rows[0].base_fee,
      discountPct: fees.rows[0].discount_pct,
      month,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/parent/profile
router.get('/profile', async (req, res, next) => {
  try {
    const { rows } = await query(PROFILE_SELECT, [req.user.id]);
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

// PATCH /api/parent/profile
router.patch('/profile', async (req, res, next) => {
  const body = req.body ?? {};
  const firstName = asTrimmedString(body.firstName);
  const surname = asTrimmedString(body.surname);
  const email = isBlank(body.email) ? null : String(body.email).trim().toLowerCase();

  if (!firstName || !surname) {
    return res.status(400).json({ error: 'First name and surname are required.' });
  }

  if (email && !EMAIL_PATTERN.test(email)) {
    return res.status(400).json({ error: 'Enter a valid email address.' });
  }

  try {
    await query(
      `UPDATE users
       SET first_name = $2,
           surname = $3,
           email = $4,
           address = $5,
           emergency_name = $6,
           emergency_phone = $7
       WHERE id = $1;`,
      [
        req.user.id,
        firstName,
        surname,
        email,
        isBlank(body.address) ? null : String(body.address).trim(),
        isBlank(body.emergencyName) ? null : String(body.emergencyName).trim(),
        isBlank(body.emergencyPhone) ? null : String(body.emergencyPhone).trim(),
      ]
    );

    const { rows } = await query(PROFILE_SELECT, [req.user.id]);
    res.json(rows[0]);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'That email address is already in use.' });
    }
    next(error);
  }
});

// PUT /api/parent/password  { currentPassword, newPassword }
router.put('/password', async (req, res, next) => {
  const { currentPassword, newPassword } = req.body ?? {};

  if (isBlank(currentPassword) || isBlank(newPassword)) {
    return res.status(400).json({ error: 'Current and new password are required.' });
  }

  if (String(newPassword).length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  }

  try {
    const { rows } = await query(
      `SELECT password_hash FROM users WHERE id = $1;`,
      [req.user.id]
    );

    const valid = await verifyPassword(String(currentPassword), rows[0].password_hash);

    if (!valid) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }

    await query(
      `UPDATE users SET password_hash = $2 WHERE id = $1;`,
      [req.user.id, await hashPassword(String(newPassword))]
    );

    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

// GET /api/parent/children
router.get('/children', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT c.id,
              c.first_name || ' ' || c.surname AS name,
              c.dob,
              c.status,
              c.enrolled_on,
              c.created_at,
              g.relation
       FROM child_guardians g
       JOIN children c ON c.id = g.child_id
       WHERE g.user_id = $1
       ORDER BY CASE c.status
                  WHEN 'enrolled' THEN 0
                  WHEN 'pending'  THEN 1
                  ELSE 2
                END,
                c.first_name, c.surname;`,
      [req.user.id]
    );

    res.json({
      items: rows.map((child) => ({
        id: child.id,
        name: child.name,
        note: childNote(child),
        status: child.status,
        relation: child.relation,
      })),
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/parent/children/:id
router.get('/children/:id', async (req, res, next) => {
  const { id } = req.params;

  if (!isUuid(id)) {
    return res.status(400).json({ error: 'Invalid child id.' });
  }

  try {
    const { rows } = await query(
      `SELECT c.id,
              c.first_name || ' ' || c.surname AS name,
              c.dob,
              c.sex,
              c.status,
              c.allergies,
              c.enrolled_on,
              g.relation,
              u.emergency_name,
              u.emergency_phone,
              date_trunc('week', CURRENT_DATE)::date::text AS week_start,
              COALESCE(a.present, false) AS present,
              to_char(a.checked_in_at, 'HH24:MI') AS check_in
       FROM children c
       JOIN child_guardians g ON g.child_id = c.id AND g.user_id = $2
       JOIN users u ON u.id = g.user_id
       LEFT JOIN attendance a
         ON a.child_id = c.id AND a.attendance_date = CURRENT_DATE
       WHERE c.id = $1;`,
      [id, req.user.id]
    );

    const child = rows[0];

    if (!child) {
      return res.status(404).json({ error: 'Child not found.' });
    }

    const [attendance, week] = await Promise.all([
      query(
        `SELECT count(*)::int AS total,
                count(*) FILTER (WHERE present)::int AS present
         FROM attendance
         WHERE child_id = $1
           AND attendance_date BETWEEN CURRENT_DATE - 29 AND CURRENT_DATE;`,
        [id]
      ),
      query(
        `SELECT attendance_date::text AS date
         FROM attendance
         WHERE child_id = $1
           AND present = true
           AND attendance_date >= date_trunc('week', CURRENT_DATE)::date
           AND attendance_date < (date_trunc('week', CURRENT_DATE) + interval '7 days')::date;`,
        [id]
      ),
    ]);

    const totals = attendance.rows[0];
    const attendance30 = totals.total
      ? Math.round((totals.present / totals.total) * 100)
      : 0;

    const presentDays = new Set(week.rows.map((row) => row.date));
    const monday = startOfWeek(child.week_start);
    const weekMap = [];

    for (let index = 0; index < 7; index += 1) {
      const day = new Date(monday);
      day.setUTCDate(monday.getUTCDate() + index);
      weekMap.push(presentDays.has(day.toISOString().slice(0, 10)));
    }

    res.json({
      id: child.id,
      name: child.name,
      ageLabel: ageLabel(child.dob),
      sex: child.sex,
      status: child.status,
      dob: formatDate(child.dob),
      enrolledSince: formatDate(child.enrolled_on),
      allergies: child.allergies,
      relation: child.relation,
      emergencyContact: child.emergency_name
        ? `${child.emergency_name} · ${child.emergency_phone}`
        : null,
      present: child.present,
      checkIn: child.check_in,
      attendance30,
      week: weekMap,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/parent/payments
router.get('/payments', async (req, res, next) => {
  try {
    const month = currentMonthStart();

    const [current, history, children, fees] = await Promise.all([
      query(
        `SELECT amount::float8 AS amount,
                status,
                to_char(due_on, 'DD Mon YYYY') AS due,
                to_char(paid_on, 'DD Mon YYYY') AS paid_on
         FROM payments
         WHERE parent_id = $1 AND billing_month = $2;`,
        [req.user.id, month]
      ),
      query(
        `SELECT billing_month::text AS month,
                amount::float8 AS amount,
                status,
                to_char(paid_on, 'DD Mon YYYY') AS paid_on
         FROM payments
         WHERE parent_id = $1
         ORDER BY billing_month DESC;`,
        [req.user.id]
      ),
      query(
        `SELECT count(*)::int AS count
         FROM child_guardians g
         JOIN children c ON c.id = g.child_id AND c.status = 'enrolled'
         WHERE g.user_id = $1;`,
        [req.user.id]
      ),
      query(
        `SELECT base_fee::float8 AS base_fee, discount_pct::float8 AS discount_pct
         FROM fee_settings WHERE id = 1;`
      ),
    ]);

    const row = current.rows[0];
    let currentPayment;

    if (!row) {
      currentPayment = {
        month: formatMonth(month),
        status: 'unbilled',
        due: null,
        amount: 0,
        note: 'No bill has been generated for this month yet.',
      };
    } else if (row.status === 'paid') {
      currentPayment = {
        month: formatMonth(month),
        status: 'paid',
        due: row.due,
        amount: row.amount,
        note: `Paid on ${row.paid_on}.`,
      };
    } else {
      currentPayment = {
        month: formatMonth(month),
        status: 'unpaid',
        due: row.due,
        amount: row.amount,
        note: `Payment is due by ${row.due}.`,
      };
    }

    res.json({
      current: currentPayment,
      breakdown: feeBreakdown(
        children.rows[0].count,
        fees.rows[0].base_fee,
        fees.rows[0].discount_pct
      ),
      history: history.rows.map((payment) => ({
        month: formatMonth(payment.month),
        paidOn: payment.paid_on,
        amount: payment.amount,
        status: payment.status,
      })),
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/parent/applications
router.post('/applications', async (req, res, next) => {
  const body = req.body ?? {};
  const firstName = asTrimmedString(body.firstName);
  const surname = asTrimmedString(body.surname);
  const dob = asTrimmedString(body.dob);
  const sex = asTrimmedString(body.sex).toLowerCase();
  const relation = asTrimmedString(body.relation, 'guardian').toLowerCase();

  if (!firstName || !surname || !dob || !sex) {
    return res.status(400).json({ error: 'First name, surname, date of birth and sex are required.' });
  }

  if (!isValidDate(dob)) {
    return res.status(400).json({ error: 'Date of birth must be a valid YYYY-MM-DD date.' });
  }

  if (!['male', 'female'].includes(sex)) {
    return res.status(400).json({ error: 'sex must be male or female.' });
  }

  if (!RELATIONS.includes(relation)) {
    return res.status(400).json({ error: `relation must be one of: ${RELATIONS.join(', ')}` });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `INSERT INTO children (first_name, surname, dob, sex, allergies, status)
       VALUES ($1, $2, $3, $4, $5, 'pending')
       RETURNING id, first_name || ' ' || surname AS name, status;`,
      [
        firstName,
        surname,
        dob,
        sex,
        isBlank(body.allergies) ? null : String(body.allergies).trim(),
      ]
    );

    await client.query(
      `INSERT INTO child_guardians (child_id, user_id, relation, is_primary)
       VALUES ($1, $2, $3, true);`,
      [rows[0].id, req.user.id, relation]
    );

    await client.query('COMMIT');
    res.status(201).json(rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');

    if (error.code === '23505') {
      return res.status(409).json({ error: 'An application for this child already exists.' });
    }

    next(error);
  } finally {
    client.release();
  }
});

export default router;
