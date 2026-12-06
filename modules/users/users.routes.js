import { Router } from 'express';
import { createUser, getAllUsers } from './user.repository.js';

const router = Router();

const PORTAL_ROLES = ['parent', 'staff'];

// GET /users — list all users
router.get('/', async (req, res, next) => {
  try {
    const users = await getAllUsers();
    res.json(users);
  } catch (err) {
    next(err);
  }
});

// POST /users — create a user
router.post('/', async (req, res, next) => {
  const {
    phone,
    email = null,
    passwordHash,
    portalRole,
    firstName,
    surname,
    avatarUrl = null,
    isActive = true,
    mustChangePassword = false,
  } = req.body ?? {};

  const required = { phone, passwordHash, portalRole, firstName, surname };
  const missing = Object.entries(required)
    .filter(([, value]) => value === undefined || value === null || String(value).trim() === '')
    .map(([field]) => field);

  if (missing.length > 0) {
    return res.status(400).json({ error: `Missing required fields: ${missing.join(', ')}` });
  }

  if (!PORTAL_ROLES.includes(portalRole)) {
    return res.status(400).json({ error: `portalRole must be one of: ${PORTAL_ROLES.join(', ')}` });
  }

  try {
    const user = await createUser({
      phone,
      email: email || null,
      passwordHash,
      portalRole,
      firstName,
      surname,
      avatarUrl,
      isActive,
      mustChangePassword,
    });
    res.status(201).json(user);
  } catch (err) {
    // Unique violations on users.phone or users.email
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A user with that phone or email already exists' });
    }
    next(err);
  }
});

export default router;
