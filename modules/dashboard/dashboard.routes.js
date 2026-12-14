import { Router } from 'express';
import { query } from '../../config/db.js';
import { loadSession, requireRole } from '../auth/session.js';

const router = Router();
router.use(loadSession, requireRole('staff'));

// GET /api/dashboard/summary
router.get('/summary', async (req, res, next) => {
  try {
    const [counts, revenue, best, daily, monthly] = await Promise.all([
      query(
        `SELECT
           count(*) FILTER (WHERE status = 'enrolled')::int AS enrolled,
           count(*) FILTER (WHERE status = 'pending')::int  AS pending,
           count(*) FILTER (WHERE status = 'enrolled' AND sex = 'male')::int   AS boys,
           count(*) FILTER (WHERE status = 'enrolled' AND sex = 'female')::int AS girls
         FROM children;`
      ),
      query(
        `SELECT
           COALESCE(sum(amount) FILTER (WHERE status = 'paid'), 0)::float8 AS revenue,
           COALESCE(sum(amount), 0)::float8                               AS expected,
           count(DISTINCT billing_month) FILTER (WHERE status = 'paid')::int AS months
         FROM payments
         WHERE billing_month >= date_trunc('year', CURRENT_DATE)::date
           AND billing_month < (date_trunc('year', CURRENT_DATE) + interval '1 year')::date;`
      ),
      query(
        `SELECT COALESCE(max(total), 0)::float8 AS best
         FROM (
           SELECT sum(amount) AS total
           FROM payments
           WHERE status = 'paid'
             AND billing_month >= date_trunc('year', CURRENT_DATE)::date
             AND billing_month < (date_trunc('year', CURRENT_DATE) + interval '1 year')::date
           GROUP BY billing_month
         ) monthly;`
      ),
      query(
        `WITH weekdays(dow, label) AS (
           VALUES (1, 'Mon'), (2, 'Tue'), (3, 'Wed'), (4, 'Thu'), (5, 'Fri')
         )
         SELECT w.label,
                COALESCE(round(100.0 * count(*) FILTER (WHERE a.present) / NULLIF(count(a.child_id), 0)), 0)::int AS pct
         FROM weekdays w
         LEFT JOIN attendance a ON extract(isodow FROM a.attendance_date) = w.dow
         GROUP BY w.dow, w.label
         ORDER BY w.dow;`
      ),
      query(
        `WITH months(m, label) AS (
           VALUES (1, 'Jan'), (2, 'Feb'), (3, 'Mar'), (4, 'Apr'), (5, 'May'), (6, 'Jun'),
                  (7, 'Jul'), (8, 'Aug'), (9, 'Sep'), (10, 'Oct'), (11, 'Nov'), (12, 'Dec')
         )
         SELECT m.label,
                COALESCE(round(100.0 * count(*) FILTER (WHERE a.present) / NULLIF(count(a.child_id), 0)), 0)::int AS pct
         FROM months m
         LEFT JOIN attendance a
           ON extract(month FROM a.attendance_date) = m.m
          AND extract(year FROM a.attendance_date) = extract(year FROM CURRENT_DATE)
         GROUP BY m.m, m.label
         ORDER BY m.m;`
      ),
    ]);

    const totals = counts.rows[0];
    const money = revenue.rows[0];
    const revenueYtd = Number(money.revenue);
    const expectedYtd = Number(money.expected);
    const billedMonths = Number(money.months);

    res.json({
      enrolled: totals.enrolled,
      pending: totals.pending,
      boys: totals.boys,
      girls: totals.girls,
      revenueYtd,
      expectedYtd,
      bestMonth: Number(best.rows[0].best),
      avgMonthly: billedMonths ? Math.round((revenueYtd / billedMonths) * 100) / 100 : 0,
      attendanceDaily: daily.rows,
      attendanceMonthly: monthly.rows,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
