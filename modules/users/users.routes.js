import { Router } from 'express';
import { createUser, getAllUsers } from './user.repository.js';

const router = Router();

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
  const { email, fullName, role } = req.body ?? {};

  if (!email || !fullName) {
    return res.status(400).json({ error: 'email and fullName are required' });
  }

  try {
    const user = await createUser(email, fullName, role);
    res.status(201).json(user);
  } catch (err) {
    // Unique violation on users.email
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A user with that email already exists' });
    }
    next(err);
  }
});

export default router;
