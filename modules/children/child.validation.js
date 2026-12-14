import { asTrimmedString, isBlank, isUuid } from '../common/validation.js';
import { isValidDate } from '../common/dates.js';

const SEXES = ['male', 'female'];
const STATUSES = ['pending', 'enrolled'];
const UPDATE_STATUSES = ['pending', 'enrolled', 'withdrawn'];
const RELATIONS = ['guardian', 'mother', 'father', 'grandparent', 'other'];

/** Validate a staff-created child and its optional parent link. */
export function validateChildCreate(body = {}) {
  const errors = [];

  const firstName = asTrimmedString(body.firstName);
  const surname = asTrimmedString(body.surname);
  const dob = asTrimmedString(body.dob);
  const sex = asTrimmedString(body.sex).toLowerCase();
  const status = asTrimmedString(body.status, 'enrolled').toLowerCase();
  const allergies = isBlank(body.allergies) ? null : String(body.allergies).trim();
  const parentId = isBlank(body.parentId) ? null : String(body.parentId).trim();
  const relation = asTrimmedString(body.relation, 'guardian').toLowerCase();

  if (!firstName) errors.push('First name is required.');
  else if (firstName.length > 100) errors.push('First name must be 100 characters or fewer.');

  if (!surname) errors.push('Surname is required.');
  else if (surname.length > 100) errors.push('Surname must be 100 characters or fewer.');

  if (!dob) errors.push('Date of birth is required.');
  else if (!isValidDate(dob)) errors.push('Date of birth must be a valid YYYY-MM-DD date.');

  if (!SEXES.includes(sex)) errors.push('sex must be male or female.');

  if (!STATUSES.includes(status)) errors.push('status must be pending or enrolled.');

  if (parentId && !isUuid(parentId)) errors.push('Invalid parent id.');

  if (parentId && !RELATIONS.includes(relation)) {
    errors.push(`relation must be one of: ${RELATIONS.join(', ')}`);
  }

  return {
    errors,
    values: {
      firstName,
      surname,
      dob,
      sex,
      status,
      allergies,
      parentId,
      relation: parentId ? relation : null,
    },
  };
}

/** Validate a child status change (for example pending -> enrolled). */
export function validateChildUpdate(body = {}) {
  const errors = [];
  const status = asTrimmedString(body.status).toLowerCase();

  if (!UPDATE_STATUSES.includes(status)) {
    errors.push(`status must be one of: ${UPDATE_STATUSES.join(', ')}`);
  }

  return { errors, values: { status } };
}
