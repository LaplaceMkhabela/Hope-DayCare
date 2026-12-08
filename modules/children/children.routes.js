import { Router } from 'express';
import { query } from '../../config/db.js';
import { loadSession, requireRole } from '../auth/session.js';

const router = Router();
router.use(loadSession, requireRole('staff'));

const STATUSES = ['enrolled', 'pending', 'withdrawn'];

// GET /api/children?status=enrolled&q=name
router.get('/', async (req, res, next) => {
  const status = String(req.query.status || 'enrolled');
  const search = String(req.query.q || '').trim();

  if (!STATUSES.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${STATUSES.join(', ')}` });
  }

  try {
    const [items, counts] = await Promise.all([
      query(
        `SELECT c.id,
                c.first_name || ' ' || c.surname AS name,
                u.first_name || ' ' || u.surname AS parent,
                g.relation
         FROM children c
         LEFT JOIN LATERAL (
           SELECT user_id, relation
           FROM child_guardians
           WHERE child_id = c.id
           ORDER BY is_primary DESC, relation
           LIMIT 1
         ) g ON true
         LEFT JOIN users u ON u.id = g.user_id
         WHERE c.status = $1
           AND ($2 = '' OR c.first_name ILIKE '%' || $2 || '%' OR c.surname ILIKE '%' || $2 || '%')
         ORDER BY c.first_name, c.surname
         LIMIT 200;`,
        [status, search]
      ),
      query(`SELECT status, count(*)::int AS count FROM children GROUP BY status;`),
    ]);

    const totals = { enrolled: 0, pending: 0, withdrawn: 0 };
    for (const row of counts.rows) totals[row.status] = row.count;

    res.json({ items: items.rows, counts: totals });
  } catch (error) {
    next(error);
  }
});

export default router;
