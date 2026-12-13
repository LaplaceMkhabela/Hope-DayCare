import { Router } from 'express';
import { query } from '../../config/db.js';
import { loadSession, requireRole } from '../auth/session.js';
import { createUser, updateUser } from '../users/user.repository.js';
import { hashPassword } from '../users/password.js';
import { isUuid } from '../common/validation.js';
import { validateStaffCreate, validateStaffUpdate } from './staff.validation.js';

const router = Router();
router.use(loadSession, requireRole('staff'));

const STAFF_COLUMNS = `
  id,
  first_name AS "firstName",
  surname,
  first_name || ' ' || surname AS name,
  job_title AS "jobTitle",
  phone,
  email,
  is_active AS "isActive",
  created_at AS "createdAt"
`;

async function getStaffById(id) {
  const { rows } = await query(
    `SELECT ${STAFF_COLUMNS}
     FROM users
     WHERE id = $1 AND portal_role = 'staff';`,
    [id]
  );
  return rows[0] || null;
}

// GET /api/staff — active and inactive staff, active first
router.get('/', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT ${STAFF_COLUMNS}
       FROM users
       WHERE portal_role = 'staff'
       ORDER BY is_active DESC, first_name, surname;`
    );

    res.json({
      items: rows,
      counts: {
        staff: rows.filter((row) => row.isActive).length,
        total: rows.length,
      },
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/staff — add a staff account
router.post('/', async (req, res, next) => {
  const { errors, values } = validateStaffCreate(req.body ?? {});
  if (errors.length) return res.status(400).json({ error: errors[0] });

  try {
    const created = await createUser({
      phone: values.phone,
      email: values.email,
      passwordHash: await hashPassword(values.password),
      portalRole: 'staff',
      firstName: values.firstName,
      surname: values.surname,
      jobTitle: values.jobTitle,
      isActive: values.isActive,
    });

    res.status(201).json(await getStaffById(created.id));
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'A user with that phone or email already exists.' });
    }
    next(error);
  }
});

// PATCH /api/staff/:id — edit a staff account or reset its password
router.patch('/:id', async (req, res, next) => {
  const { id } = req.params;

  if (!isUuid(id)) {
    return res.status(400).json({ error: 'Invalid staff id.' });
  }

  const { errors, updates } = validateStaffUpdate(req.body ?? {});
  if (errors.length) return res.status(400).json({ error: errors[0] });

  try {
    const existing = await query(
      `SELECT id FROM users WHERE id = $1 AND portal_role = 'staff';`,
      [id]
    );

    if (!existing.rows[0]) {
      return res.status(404).json({ error: 'Staff member not found.' });
    }

    if (updates.isActive === false && id === req.user.id) {
      return res.status(400).json({ error: 'You cannot deactivate your own account.' });
    }

    if (updates.password) {
      updates.passwordHash = await hashPassword(updates.password);
      delete updates.password;
    }

    if (Object.keys(updates).length > 0) {
      await updateUser(id, updates);
    }

    res.json(await getStaffById(id));
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'A user with that phone or email already exists.' });
    }
    next(error);
  }
});

export default router;
