import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const KEY_LENGTH = 64;

/**
 * Hash a plaintext password with scrypt.
 * Stored format: scrypt$<salt hex>$<derived key hex>
 */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const derived = await scryptAsync(String(password), salt, KEY_LENGTH);
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

/**
 * Compare a plaintext password against a hash produced by hashPassword().
 * Returns false (rather than throwing) for malformed or legacy values.
 */
export async function verifyPassword(password, storedHash) {
  const parts = String(storedHash ?? '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;

  const salt = Buffer.from(parts[1], 'hex');
  const expected = Buffer.from(parts[2], 'hex');
  if (salt.length === 0 || expected.length !== KEY_LENGTH) return false;

  const derived = await scryptAsync(String(password), salt, KEY_LENGTH);
  return timingSafeEqual(derived, expected);
}
