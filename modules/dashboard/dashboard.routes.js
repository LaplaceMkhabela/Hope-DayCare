import { Router } from 'express';
import { query } from '../../config/db.js';
import { loadSession, requireRole } from '../auth/session.js';

const router = Router();
router.use(loadSession, requireRole('staff'));

// GET /api/dashboard/summary
router.get('/summary', async (req, res, next) => {
  try {
    const [counts, revenue, daily, monthly] = await Promise.all([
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
           COALESCE(sum(amount), 0)::float8       AS revenue,
           count(DISTINCT billing_month)::int     AS months
         FROM payments
         WHERE status = 'paid'
           AND billing_month >= date_trunc('year', CURRENT_DATE)::date
           AND billing_month < (date_trunc('year', CURRENT_DATE) + interval '1 year')::date;`
      ),
      query(
        `SELECT to_char(attendance_date, 'Dy') AS label,
                round(100.0 * sum(CASE WHEN present THEN 1 ELSE 0 END) / count(*))::int AS pct
         FROM attendance
         GROUP BY attendance_date
         ORDER BY attendance_date DESC
         LIMIT 5;`
      ),
      query(
        `SELECT to_char(date_trunc('month', attendance_date), 'Mon') AS label,
                round(100.0 * sum(CASE WHEN present THEN 1 ELSE 0 END) / count(*))::int AS pct
         FROM attendance
         GROUP BY date_trunc('month', attendance_date)
         ORDER BY date_trunc('month', attendance_date) DESC
         LIMIT 6;`
      ),
    ]);

    const totals = counts.rows[0];
    const money = revenue.rows[0];
    const revenueYtd = Number(money.revenue);
    const billedMonths = Number(money.months);

    res.json({
      enrolled: totals.enrolled,
      pending: totals.pending,
      boys: totals.boys,
      girls: totals.girls,
      revenueYtd,
      avgMonthly: billedMonths ? Math.round((revenueYtd / billedMonths) * 100) / 100 : 0,
      attendanceDaily: daily.rows.reverse(),
      attendanceMonthly: monthly.rows.reverse(),
    });
  } catch (error) {
    next(error);
  }
});

export default router;
