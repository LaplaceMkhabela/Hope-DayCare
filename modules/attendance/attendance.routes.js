import { Router } from 'express';
import { pool, query } from '../../config/db.js';
import { loadSession, requireRole } from '../auth/session.js';
import { isValidDate } from '../common/dates.js';
import { isUuid } from '../common/validation.js';

const router = Router();
router.use(loadSession, requireRole('staff'));

// GET /api/attendance?date=YYYY-MM-DD
router.get('/', async (req, res, next) => {
  const date = String(req.query.date || '');

  if (!isValidDate(date)) {
    return res.status(400).json({ error: 'date must be a valid YYYY-MM-DD date.' });
  }

  try {
    const { rows } = await query(
      `SELECT c.id AS "childId",
              c.first_name || ' ' || c.surname AS name,
              COALESCE(a.present, false) AS present,
              to_char(a.checked_in_at, 'HH24:MI') AS "checkedInAt"
       FROM children c
       LEFT JOIN attendance a
         ON a.child_id = c.id AND a.attendance_date = $1
       WHERE c.status = 'enrolled'
       ORDER BY c.first_name, c.surname;`,
      [date]
    );

    res.json({ date, items: rows });
  } catch (error) {
    next(error);
  }
});

// PUT /api/attendance?date=YYYY-MM-DD  { records: [{ childId, present }] }
router.put('/', async (req, res, next) => {
  const date = String(req.query.date || '');
  const records = req.body?.records;

  if (!isValidDate(date)) {
    return res.status(400).json({ error: 'date must be a valid YYYY-MM-DD date.' });
  }

  if (!Array.isArray(records)) {
    return res.status(400).json({ error: 'records must be an array.' });
  }

  if (records.some((record) => !isUuid(record?.childId) || typeof record?.present !== 'boolean')) {
    return res.status(400).json({ error: 'Each record needs a childId and a boolean present value.' });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    let updated = 0;

    for (const record of records) {
      const result = await client.query(
        `INSERT INTO attendance (child_id, attendance_date, present, checked_in_at)
         SELECT id, $2, $3, CASE WHEN $3 THEN LOCALTIME(0) ELSE NULL END
         FROM children
         WHERE id = $1 AND status = 'enrolled'
         ON CONFLICT (child_id, attendance_date) DO UPDATE SET
           present = EXCLUDED.present,
           checked_in_at = CASE
             WHEN EXCLUDED.present THEN COALESCE(attendance.checked_in_at, LOCALTIME(0))
             ELSE NULL
           END;`,
        [record.childId, date, record.present]
      );

      updated += result.rowCount;
    }

    await client.query('COMMIT');
    res.json({ date, updated });
  } catch (error) {
    await client.query('ROLLBACK');
    next(error);
  } finally {
    client.release();
  }
});

export default router;
