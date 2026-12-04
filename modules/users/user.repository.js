import { query } from '../../config/db.js';

// CREATE
export async function createUser(email, fullName, role = 'customer') {
  const sql = `
    INSERT INTO users (email, full_name, role)
    VALUES ($1, $2, $3)
    RETURNING *;
  `;
  const { rows } = await query(sql, [email, fullName, role]);
  return rows[0];
}

// READ (Single & All)
export async function getUserById(id) {
  const { rows } = await query('SELECT * FROM users WHERE id = $1;', [id]);
  return rows[0] || null;
}

export async function getAllUsers() {
  const { rows } = await query('SELECT * FROM users ORDER BY created_at DESC;');
  return rows;
}

// UPDATE
export async function updateUser(id, fullName, role) {
  const sql = `
    UPDATE users
    SET full_name = $1, role = $2
    WHERE id = $3
    RETURNING *;
  `;
  const { rows } = await query(sql, [fullName, role, id]);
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
