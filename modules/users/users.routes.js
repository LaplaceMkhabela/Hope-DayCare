import { Router } from 'express';
import {
  createUser,
  findUserByPhone,
  findUserForReset,
  getAllUsers,
  recordLogin,
  updatePassword,
} from './user.repository.js';
import { hashPassword, verifyPassword } from './password.js';

const router = Router();

const PORTAL_ROLES = ['parent', 'staff'];
const MIN_PASSWORD_LENGTH = 8;
const INVALID_CREDENTIALS = 'Incorrect phone number or password.';

function isBlank(value) {
  return value === undefined || value === null || String(value).trim() === '';
}

// GET /users — list all users
router.get('/', async (req, res, next) => {
  try {
    const users = await getAllUsers();
    res.json(users);
  } catch (err) {
    next(err);
  }
});

// POST /users/login — verify credentials and return the public user
router.post('/login', async (req, res, next) => {
  const { phone, password } = req.body ?? {};

  if (isBlank(phone) || isBlank(password)) {
    return res.status(400).json({ error: 'Phone and password are required' });
  }

  try {
    const user = await findUserByPhone(phone);
    const valid =
      user &&
      user.is_active &&
      (await verifyPassword(password, user.password_hash));

    if (!valid) {
      return res.status(401).json({ error: INVALID_CREDENTIALS });
    }

    const loggedIn = await recordLogin(user.id);
    res.json(loggedIn);
  } catch (err) {
    next(err);
  }
});

// POST /users/reset-password — recover an account with the phone + email on file
router.post('/reset-password', async (req, res, next) => {
  const { phone, email, newPassword } = req.body ?? {};

  if (isBlank(phone) || isBlank(email) || isBlank(newPassword)) {
    return res.status(400).json({ error: 'Phone, email and new password are required' });
  }

  if (String(newPassword).length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    });
  }

  try {
    const user = await findUserForReset(phone, email);
    // Do not reveal whether the phone/email pair matched an account.
    if (user) {
      await updatePassword(user.id, await hashPassword(newPassword));
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// POST /users — create a user
router.post('/', async (req, res, next) => {
  const {
    phone,
    email = null,
    password,
    portalRole,
    firstName,
    surname,
    jobTitle = null,
    address = null,
    emergencyName = null,
    emergencyPhone = null,
    avatarUrl = null,
    isActive = true,
    mustChangePassword = false,
  } = req.body ?? {};

  const required = { phone, password, portalRole, firstName, surname };
  const missing = Object.entries(required)
    .filter(([, value]) => isBlank(value))
    .map(([field]) => field);

  if (missing.length > 0) {
    return res.status(400).json({ error: `Missing required fields: ${missing.join(', ')}` });
  }

  if (!PORTAL_ROLES.includes(portalRole)) {
    return res.status(400).json({ error: `portalRole must be one of: ${PORTAL_ROLES.join(', ')}` });
  }

  if (String(password).length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    });
  }

  try {
    const user = await createUser({
      phone,
      email: isBlank(email) ? null : String(email).trim().toLowerCase(),
      passwordHash: await hashPassword(password),
      portalRole,
      firstName: String(firstName).trim(),
      surname: String(surname).trim(),
      jobTitle: isBlank(jobTitle) ? null : String(jobTitle).trim(),
      address: isBlank(address) ? null : String(address).trim(),
      emergencyName: isBlank(emergencyName) ? null : String(emergencyName).trim(),
      emergencyPhone: isBlank(emergencyPhone) ? null : String(emergencyPhone).trim(),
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
