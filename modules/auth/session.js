/**
 * Resolve the signed-in user from the `X-User-Id` header.
 *
 * The frontend keeps its session in localStorage, so it sends the user id on
 * every /api request (see public/shared/api.js). This is a development
 * stand-in for real authentication: the header is client-controlled and must
 * be replaced with a server-side session or token before production.
 */
import { query } from '../../config/db.js';
import { isUuid } from '../common/validation.js';

const SESSION_COLUMNS = `
  id, phone, email, portal_role, first_name, surname,
  address, emergency_name, emergency_phone
`;

export async function loadSession(req, res, next) {
  const id = req.get('x-user-id');

  if (!isUuid(id)) {
    return res.status(401).json({ error: 'Sign in to continue.' });
  }

  try {
    const { rows } = await query(
      `SELECT ${SESSION_COLUMNS}
       FROM users
       WHERE id = $1 AND is_active = true;`,
      [id]
    );

    if (!rows[0]) {
      return res.status(401).json({ error: 'Sign in to continue.' });
    }

    req.user = rows[0];
    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireRole(role) {
  return (req, res, next) => {
    if (req.user.portal_role !== role) {
      return res.status(403).json({ error: `This area is for ${role} accounts.` });
    }
    return next();
  };
}
