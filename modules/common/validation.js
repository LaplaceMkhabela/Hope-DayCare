/** Small validators shared by the API routes. */

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export function isBlank(value) {
  return value === undefined || value === null || String(value).trim() === '';
}

export function asTrimmedString(value, fallback = '') {
  return isBlank(value) ? fallback : String(value).trim();
}
