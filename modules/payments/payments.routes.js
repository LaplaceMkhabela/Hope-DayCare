import { Router } from 'express';
import { query } from '../../config/db.js';
import { loadSession, requireRole } from '../auth/session.js';
import { currentMonthStart, monthStart } from '../common/dates.js';
import { isUuid } from '../common/validation.js';
import { monthlyFee } from './fees.js';

const router = Router();
router.use(loadSession, requireRole('staff'));

const RECORD_SELECT = `
  SELECT p.id,
         p.parent_id AS "parentId",
         u.first_name || ' ' || u.surname AS parent,
         u.phone,
         p.amount::float8 AS amount,
         p.status,
         p.method,
         to_char(p.paid_on, 'DD Mon YYYY') AS "paidOn",
         to_char(p.due_on, 'DD Mon YYYY') AS due
  FROM payments p
  JOIN users u ON u.id = p.parent_id
`;

// GET /api/payments?month=YYYY-MM
router.get('/', async (req, res, next) => {
  const rawMonth = req.query.month ? String(req.query.month) : '';
  const month = rawMonth ? monthStart(rawMonth) : currentMonthStart();

  if (!month) {
    return res.status(400).json({ error: 'month must be in YYYY-MM format.' });
  }

  try {
    const [records, summary, yearly] = await Promise.all([
      query(
        `${RECORD_SELECT}
         WHERE p.billing_month = $1
         ORDER BY u.first_name, u.surname;`,
        [month]
      ),
      query(
        `SELECT COALESCE(sum(amount) FILTER (WHERE status = 'paid'), 0)::float8 AS collected,
                COALESCE(sum(amount), 0)::float8 AS expected
         FROM payments
         WHERE billing_month = $1;`,
        [month]
      ),
      // Twelve months of the selected year, including months with no payments,
      // so the revenue chart always has one column per month.
      query(
        `WITH months AS (
           SELECT generate_series(
                    date_trunc('year', $1::date),
                    date_trunc('year', $1::date) + interval '11 months',
                    interval '1 month'
                  )::date AS month
         )
         SELECT to_char(m.month, 'Mon') AS label,
                to_char(m.month, 'YYYY-MM') AS month,
                COALESCE(sum(p.amount) FILTER (WHERE p.status = 'paid'), 0)::float8 AS collected,
                COALESCE(sum(p.amount), 0)::float8 AS expected
         FROM months m
         LEFT JOIN payments p ON p.billing_month = m.month
         GROUP BY m.month
         ORDER BY m.month;`,
        [month]
      ),
    ]);

    res.json({
      month,
      summary: summary.rows[0],
      yearly: yearly.rows,
      records: records.rows,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/payments/generate  { month: "YYYY-MM" }
router.post('/generate', async (req, res, next) => {
  const rawMonth = req.body?.month ? String(req.body.month) : '';
  const month = rawMonth ? monthStart(rawMonth) : currentMonthStart();

  if (!month) {
    return res.status(400).json({ error: 'month must be in YYYY-MM format.' });
  }

  try {
    const [fees, households] = await Promise.all([
      query(`SELECT base_fee::float8 AS base_fee, discount_pct::float8 AS discount_pct FROM fee_settings WHERE id = 1;`),
      query(
        `SELECT u.id AS parent_id,
                count(DISTINCT c.id)::int AS children
         FROM users u
         JOIN child_guardians g ON g.user_id = u.id
         JOIN children c ON c.id = g.child_id AND c.status = 'enrolled'
         WHERE u.portal_role = 'parent' AND u.is_active = true
         GROUP BY u.id;`
      ),
    ]);

    const { base_fee: baseFee, discount_pct: discountPct } = fees.rows[0];
    let generated = 0;

    for (const household of households.rows) {
      const amount = monthlyFee(household.children, baseFee, discountPct);
      const result = await query(
        `INSERT INTO payments (parent_id, billing_month, amount, status, due_on)
         VALUES ($1, $2, $3, 'unpaid', $2)
         ON CONFLICT (parent_id, billing_month) DO NOTHING;`,
        [household.parent_id, month, amount]
      );
      generated += result.rowCount;
    }

    res.json({ month, generated });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/payments/:id  { status: "paid" | "unpaid", method?: string }
router.patch('/:id', async (req, res, next) => {
  const { id } = req.params;
  const status = String(req.body?.status || '');

  if (!isUuid(id)) {
    return res.status(400).json({ error: 'Invalid payment id.' });
  }

  if (!['paid', 'unpaid'].includes(status)) {
    return res.status(400).json({ error: 'status must be paid or unpaid.' });
  }

  const method =
    status === 'paid'
      ? String(req.body?.method || 'manual').trim() || 'manual'
      : null;

  try {
    const updated = await query(
      `UPDATE payments
       SET status = $2::varchar(8),
           method = $3,
           paid_on = CASE WHEN $2::varchar(8) = 'paid' THEN CURRENT_DATE ELSE NULL END
       WHERE id = $1
       RETURNING id;`,
      [id, status, method]
    );

    if (!updated.rows[0]) {
      return res.status(404).json({ error: 'Payment not found.' });
    }

    const { rows } = await query(`${RECORD_SELECT} WHERE p.id = $1;`, [id]);
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

export default router;
