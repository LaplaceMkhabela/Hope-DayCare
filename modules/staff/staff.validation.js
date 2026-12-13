/**
 * Pure validation for the staff-management endpoints. Kept separate from the
 * router so the rules can be unit-tested without a database.
 */
import { asTrimmedString } from '../common/validation.js';
import { normalizePhone } from '../users/phone.js';

export const MIN_PASSWORD_LENGTH = 8;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SA_PHONE_PATTERN = /^0\d{9}$/;

function cleanEmail(value) {
  return asTrimmedString(value).toLowerCase();
}

export function validateStaffCreate(input = {}) {
  const errors = [];

  const firstName = asTrimmedString(input.firstName);
  const surname = asTrimmedString(input.surname);
  const phone = normalizePhone(input.phone);
  const email = cleanEmail(input.email);
  const jobTitle = asTrimmedString(input.jobTitle);
  const password = typeof input.password === 'string' ? input.password : '';

  if (!firstName) errors.push('First name is required.');
  if (!surname) errors.push('Surname is required.');
  if (!SA_PHONE_PATTERN.test(phone)) {
    errors.push('Enter a South African phone number, e.g. 081 456 5643.');
  }
  if (!password) {
    errors.push('Password is required.');
  } else if (password.length < MIN_PASSWORD_LENGTH) {
    errors.push(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (email && !EMAIL_PATTERN.test(email)) errors.push('Enter a valid email address.');
  if (input.isActive !== undefined && typeof input.isActive !== 'boolean') {
    errors.push('isActive must be true or false.');
  }

  return {
    errors,
    values: {
      firstName,
      surname,
      phone,
      email: email || null,
      jobTitle: jobTitle || null,
      password,
      isActive: input.isActive === undefined ? true : input.isActive,
    },
  };
}

export function validateStaffUpdate(input = {}) {
  const errors = [];
  const updates = {};
  const has = (key) => Object.hasOwn(input, key) && input[key] !== undefined;

  if (has('firstName')) {
    const firstName = asTrimmedString(input.firstName);
    if (!firstName) errors.push('First name cannot be blank.');
    else updates.firstName = firstName;
  }

  if (has('surname')) {
    const surname = asTrimmedString(input.surname);
    if (!surname) errors.push('Surname cannot be blank.');
    else updates.surname = surname;
  }

  if (has('phone')) {
    const phone = normalizePhone(input.phone);
    if (!SA_PHONE_PATTERN.test(phone)) {
      errors.push('Enter a South African phone number, e.g. 081 456 5643.');
    } else {
      updates.phone = phone;
    }
  }

  if (has('email')) {
    const email = cleanEmail(input.email);
    if (email && !EMAIL_PATTERN.test(email)) errors.push('Enter a valid email address.');
    else updates.email = email || null;
  }

  if (has('jobTitle')) {
    updates.jobTitle = asTrimmedString(input.jobTitle) || null;
  }

  if (has('isActive')) {
    if (typeof input.isActive !== 'boolean') errors.push('isActive must be true or false.');
    else updates.isActive = input.isActive;
  }

  if (has('password')) {
    const password = typeof input.password === 'string' ? input.password : '';
    // An empty password on edit means "keep the current one".
    if (password && password.length < MIN_PASSWORD_LENGTH) {
      errors.push(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    } else if (password) {
      updates.password = password;
    }
  }

  return { errors, updates };
}
