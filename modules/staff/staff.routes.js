import { Router } from 'express';
import { query } from '../../config/db.js';
import { loadSession, requireRole } from '../auth/session.js';

const router = Router();
router.use(loadSession, requireRole('staff'));

// GET /api/staff
router.get('/', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT id,
              first_name || ' ' || surname AS name,
              COALESCE(job_title, 'Staff') AS "jobTitle",
              phone,
              portal_role AS role
       FROM users
       WHERE portal_role = 'staff' AND is_active = true
       ORDER BY first_name, surname;`
    );

    res.json({ items: rows, counts: { staff: rows.length } });
  } catch (error) {
    next(error);
  }
});

export default router;
