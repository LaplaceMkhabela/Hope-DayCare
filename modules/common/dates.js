/** Date helpers for API responses and query-parameter validation. */

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function toDate(value) {
  if (value instanceof Date) return value;
  const text = String(value ?? '');
  const datePart = text.length > 10 ? text.slice(0, 10) : text;
  return new Date(`${datePart}T00:00:00Z`);
}

export function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** `2026-12` -> `2026-12-01`; returns null when the month is malformed. */
export function monthStart(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) return null;
  const candidate = `${value}-01`;
  return isValidDate(candidate) ? candidate : null;
}

export function currentMonthStart() {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

export function formatDate(value) {
  if (!value) return null;
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getUTCDate()} ${MONTHS_SHORT[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

export function formatMonth(value) {
  if (!value) return null;
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${MONTHS_LONG[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

export function ageLabel(dob) {
  const birth = toDate(dob);
  if (Number.isNaN(birth.getTime())) return '';

  const now = new Date();
  let months =
    (now.getUTCFullYear() - birth.getUTCFullYear()) * 12 +
    (now.getUTCMonth() - birth.getUTCMonth());
  if (now.getUTCDate() < birth.getUTCDate()) months -= 1;
  if (months < 1) return 'Under 1 month';

  const years = Math.floor(months / 12);
  const remainder = months % 12;
  const yearPart = years ? `${years} year${years === 1 ? '' : 's'}` : '';
  const monthPart = remainder ? `${remainder} month${remainder === 1 ? '' : 's'}` : '';

  return [yearPart, monthPart].filter(Boolean).join(' ');
}
