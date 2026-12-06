/**
 * Store and match phone numbers in one canonical form: 0XXXXXXXXX.
 * Accepts local numbers and the +27 / 27 international prefix.
 */
export function normalizePhone(raw) {
  const value = String(raw ?? '').replace(/[\s\-()]/g, '');
  if (value.startsWith('+27')) return `0${value.slice(3)}`;
  if (/^27\d{9}$/.test(value)) return `0${value.slice(2)}`;
  return value;
}
