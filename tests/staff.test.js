import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateStaffCreate,
  validateStaffUpdate,
} from '../modules/staff/staff.validation.js';

test('validateStaffCreate trims and normalises input', () => {
  const { errors, values } = validateStaffCreate({
    firstName: '  Lerato ',
    surname: 'Dlamini ',
    phone: '+27 82 123 4567',
    email: ' LERATO@Example.com ',
    jobTitle: ' Teacher ',
    password: 'Password123',
  });

  assert.deepEqual(errors, []);
  assert.equal(values.firstName, 'Lerato');
  assert.equal(values.surname, 'Dlamini');
  assert.equal(values.phone, '0821234567');
  assert.equal(values.email, 'lerato@example.com');
  assert.equal(values.jobTitle, 'Teacher');
  assert.equal(values.isActive, true);
});

test('validateStaffCreate reports missing or invalid fields', () => {
  const { errors } = validateStaffCreate({
    firstName: ' ',
    phone: '123',
    email: 'not-an-email',
    password: 'short',
  });

  assert.ok(errors.some((error) => /First name/.test(error)));
  assert.ok(errors.some((error) => /Surname/.test(error)));
  assert.ok(errors.some((error) => /phone/.test(error)));
  assert.ok(errors.some((error) => /email/.test(error)));
  assert.ok(errors.some((error) => /at least 8/.test(error)));
});

test('validateStaffUpdate only returns supplied fields', () => {
  const { errors, updates } = validateStaffUpdate({
    phone: '082 555 1234',
    jobTitle: '  ',
    isActive: false,
  });

  assert.deepEqual(errors, []);
  assert.deepEqual(updates, {
    phone: '0825551234',
    jobTitle: null,
    isActive: false,
  });
});

test('validateStaffUpdate treats a blank password as "keep current"', () => {
  assert.deepEqual(validateStaffUpdate({ password: '' }).updates, {});

  const { errors } = validateStaffUpdate({ password: 'short' });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /at least 8/);
});

test('validateStaffUpdate rejects blank names and non-boolean status', () => {
  const { errors } = validateStaffUpdate({ firstName: ' ', isActive: 'yes' });
  assert.ok(errors.some((error) => /First name/.test(error)));
  assert.ok(errors.some((error) => /true or false/.test(error)));
});
