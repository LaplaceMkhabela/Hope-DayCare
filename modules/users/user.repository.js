import { query } from '../../config/db.js';
import { normalizePhone } from './phone.js';

// Public columns returned to callers — password_hash is never exposed.
const PUBLIC_COLUMNS = `
  id, phone, email, portal_role, first_name, surname,
  avatar_url, is_active, must_change_password,
  last_login_at, created_at, updated_at
`;

// CREATE
export async function createUser({
  phone,
  email = null,
  passwordHash,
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
}) {
  const sql = `
    INSERT INTO users
      (phone, email, password_hash, portal_role, first_name, surname,
       job_title, address, emergency_name, emergency_phone,
       avatar_url, is_active, must_change_password)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
    RETURNING ${PUBLIC_COLUMNS};
  `;
  const { rows } = await query(sql, [
    normalizePhone(phone),
    email,
    passwordHash,
    portalRole,
    firstName,
    surname,
    jobTitle,
    address,
    emergencyName,
    emergencyPhone ? normalizePhone(emergencyPhone) : null,
    avatarUrl,
    isActive,
    mustChangePassword,
  ]);
  return rows[0];
}

// READ (Single & All)
export async function getUserById(id) {
  const { rows } = await query(
    `SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = $1;`,
    [id]
  );
  return rows[0] || null;
}

export async function getAllUsers() {
  const { rows } = await query(
    `SELECT ${PUBLIC_COLUMNS} FROM users ORDER BY created_at DESC;`
  );
  return rows;
}

// Login only: returns password_hash so the route can verify it. Never expose this.
export async function findUserByPhone(phone) {
  const { rows } = await query(
    `SELECT id, password_hash, is_active FROM users WHERE phone = $1;`,
    [normalizePhone(phone)]
  );
  return rows[0] || null;
}

export async function recordLogin(id) {
  const { rows } = await query(
    `UPDATE users SET last_login_at = now() WHERE id = $1 RETURNING ${PUBLIC_COLUMNS};`,
    [id]
  );
  return rows[0] || null;
}

// Password recovery only: match the phone and the email on file.
export async function findUserForReset(phone, email) {
  const { rows } = await query(
    `SELECT id
     FROM users
     WHERE phone = $1
       AND lower(email) = lower($2)
       AND is_active = true;`,
    [normalizePhone(phone), String(email).trim()]
  );
  return rows[0] || null;
}

export async function updatePassword(id, passwordHash) {
  await query(`UPDATE users SET password_hash = $2 WHERE id = $1;`, [id, passwordHash]);
}

// UPDATE
const UPDATABLE_COLUMNS = {
  phone: 'phone',
  email: 'email',
  passwordHash: 'password_hash',
  portalRole: 'portal_role',
  firstName: 'first_name',
  surname: 'surname',
  jobTitle: 'job_title',
  address: 'address',
  emergencyName: 'emergency_name',
  emergencyPhone: 'emergency_phone',
  avatarUrl: 'avatar_url',
  isActive: 'is_active',
  mustChangePassword: 'must_change_password',
};

export async function updateUser(id, updates = {}) {
  const entries = Object.entries(updates).filter(
    ([key, value]) => Object.hasOwn(UPDATABLE_COLUMNS, key) && value !== undefined
  );

  if (entries.length === 0) return getUserById(id);

  const assignments = entries.map(
    ([key], index) => `${UPDATABLE_COLUMNS[key]} = $${index + 1}`
  );
  const values = entries.map(([, value]) => value);
  values.push(id);

  const sql = `
    UPDATE users
    SET ${assignments.join(', ')}
    WHERE id = $${values.length}
    RETURNING ${PUBLIC_COLUMNS};
  `;
  const { rows } = await query(sql, values);
  return rows[0] || null;
}

// DELETE
export async function deleteUser(id) {
  const { rows } = await query(
    'DELETE FROM users WHERE id = $1 RETURNING id;',
    [id]
  );
  return rows[0] || null;
}
