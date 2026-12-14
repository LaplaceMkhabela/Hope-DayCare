import { Router } from 'express';
import { pool, query } from '../../config/db.js';
import { loadSession, requireRole } from '../auth/session.js';
import { isUuid } from '../common/validation.js';
import { validateChildCreate, validateChildUpdate } from './child.validation.js';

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
    const [items, counts, parents] = await Promise.all([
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
      query(
        `SELECT id,
                first_name || ' ' || surname AS name,
                phone
         FROM users
         WHERE portal_role = 'parent' AND is_active = true
         ORDER BY first_name, surname;`
      ),
    ]);

    const totals = { enrolled: 0, pending: 0, withdrawn: 0 };
    for (const row of counts.rows) totals[row.status] = row.count;

    res.json({ items: items.rows, counts: totals, parents: parents.rows });
  } catch (error) {
    next(error);
  }
});

// POST /api/children — add a child and optionally link an existing parent
router.post('/', async (req, res, next) => {
  const { errors, values } = validateChildCreate(req.body ?? {});
  if (errors.length) return res.status(400).json({ error: errors[0] });

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    let parent = null;

    if (values.parentId) {
      const { rows } = await client.query(
        `SELECT id, first_name || ' ' || surname AS name
         FROM users
         WHERE id = $1 AND portal_role = 'parent' AND is_active = true;`,
        [values.parentId]
      );

      if (!rows[0]) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Select an active parent account.' });
      }

      parent = rows[0];
    }

    const { rows } = await client.query(
      `INSERT INTO children (first_name, surname, dob, sex, allergies, status, enrolled_on)
       VALUES ($1, $2, $3, $4, $5, $6,
               CASE WHEN $6::varchar = 'enrolled' THEN CURRENT_DATE ELSE NULL END)
       RETURNING id, first_name || ' ' || surname AS name, status;`,
      [values.firstName, values.surname, values.dob, values.sex, values.allergies, values.status]
    );

    if (parent) {
      await client.query(
        `INSERT INTO child_guardians (child_id, user_id, relation, is_primary)
         VALUES ($1, $2, $3, true);`,
        [rows[0].id, parent.id, values.relation]
      );
    }

    await client.query('COMMIT');

    res.status(201).json({
      ...rows[0],
      parent: parent ? parent.name : null,
      relation: parent ? values.relation : null,
    });
  } catch (error) {
    await client.query('ROLLBACK');

    if (error.code === '23505') {
      return res.status(409).json({ error: 'A child with that name and date of birth already exists.' });
    }

    next(error);
  } finally {
    client.release();
  }
});

// PATCH /api/children/:id — change enrollment status
router.patch('/:id', async (req, res, next) => {
  if (!isUuid(req.params.id)) {
    return res.status(400).json({ error: 'Invalid child id.' });
  }

  const { errors, values } = validateChildUpdate(req.body ?? {});
  if (errors.length) return res.status(400).json({ error: errors[0] });

  try {
    const { rows } = await query(
      `UPDATE children
       SET status = $2::varchar,
           enrolled_on = CASE
             WHEN $2::varchar = 'enrolled' THEN COALESCE(enrolled_on, CURRENT_DATE)
             ELSE enrolled_on
           END
       WHERE id = $1
       RETURNING id,
                 first_name || ' ' || surname AS name,
                 status,
                 to_char(enrolled_on, 'YYYY-MM-DD') AS "enrolledOn";`,
      [req.params.id, values.status]
    );

    if (!rows[0]) {
      return res.status(404).json({ error: 'Child not found.' });
    }

    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

export default router;
